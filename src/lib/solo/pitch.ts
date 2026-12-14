// Monophonic pitch detection (YIN, de Cheveigné & Kawahara 2002) and note segmentation. Pure, so tested
// with synthetic signals; the microphone code feeds it analyser frames.

export interface PitchResult {
  hz: number;
  clarity: number; // 0..1, 1 = perfectly periodic
}

/**
 * Estimate the fundamental of a frame. `buf` must hold at least two periods of the lowest note;
 * low notes (minHz under 60, e.g. bass) are decimated by 2 first to keep the cost down.
 */
export function detectPitch(input: Float32Array, sampleRate: number, minHz = 60, maxHz = 1500, threshold = 0.12): PitchResult | null {
  let buf = input;
  let sr = sampleRate;
  if (minHz < 60 && maxHz <= sampleRate / 8) {
    buf = new Float32Array(input.length >> 1);
    for (let i = 0; i < buf.length; i++) buf[i] = (input[2 * i] + input[2 * i + 1]) / 2;
    sr = sampleRate / 2;
  }
  const W = buf.length >> 1;
  const tauMin = Math.max(2, Math.floor(sr / maxHz));
  const tauMax = Math.min(W, Math.ceil(sr / minHz));
  if (tauMax <= tauMin + 2) return null;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) {
      const x = buf[j] - buf[j + tau];
      s += x * x;
    }
    d[tau] = s;
  }
  // cumulative mean normalized difference
  const dn = new Float32Array(tauMax + 1);
  dn[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    run += d[tau];
    dn[tau] = run > 0 ? (d[tau] * tau) / run : 1;
  }
  let tau = -1;
  for (let t = tauMin; t < tauMax; t++) {
    if (dn[t] < threshold) {
      while (t + 1 < tauMax && dn[t + 1] < dn[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) {
    // no dip under the threshold: accept the global minimum only if it is still fairly clear
    let best = tauMin;
    for (let t = tauMin; t < tauMax; t++) if (dn[t] < dn[best]) best = t;
    if (dn[best] > 0.3) return null;
    tau = best;
  }
  // parabolic interpolation around the dip
  const a = dn[tau - 1] ?? dn[tau];
  const b = dn[tau];
  const c = dn[tau + 1] ?? dn[tau];
  const den = a - 2 * b + c;
  const shift = den ? (a - c) / (2 * den) : 0;
  const hz = sr / (tau + Math.max(-1, Math.min(1, shift)));
  return hz >= minHz * 0.97 && hz <= maxHz * 1.03 ? { hz, clarity: Math.max(0, Math.min(1, 1 - b)) } : null;
}

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

export interface Frame {
  t: number; // seconds (AudioContext time the frame describes)
  midi: number | null; // fractional midi, null when unvoiced
  rms: number;
}

export interface Heard {
  on: number;
  off: number;
  midi: number; // nearest note
  cents: number; // average deviation from it
}

/**
 * Turn a stream of frames into notes. A pitch must hold for `confirm` frames to start a note (this rejects
 * the scoop at the start of a wind attack); a one-frame octave slip does not split a note; a sharp rise in
 * level on the same pitch starts a new note (tongued repeats).
 */
export class Segmenter {
  notes: Heard[] = [];
  private cur: { on: number; last: number; midi: number; cents: number[]; peak: number; dipped: boolean } | null = null;
  private cand: { midi: number; on: number; n: number } | null = null;
  constructor(
    private hop: number,
    private confirm = 2,
    private minLen = 0.06,
  ) {}

  push(f: Frame): Heard | null {
    let done: Heard | null = null;
    const voiced = f.midi !== null;
    const m = voiced ? Math.round(f.midi!) : -1;
    if (this.cur && voiced) {
      if (Math.abs(m - this.cur.midi) === 12 && this.cand?.midi !== m) {
        // a single frame an octave off is a detector slip; a second one in a row is a real leap
        this.cand = { midi: m, on: f.t, n: 1 };
        this.cur.last = f.t;
        return null;
      }
      if (m === this.cur.midi) {
        if (this.cur.dipped && f.rms > this.cur.peak * 0.7 && f.rms > 0) {
          // re-articulated on the same pitch
          done = this.close(f.t);
          this.open(m, f.t, f.rms);
        } else {
          this.cur.cents.push((f.midi! - m) * 100);
          this.cur.last = f.t;
          if (f.rms < this.cur.peak * 0.35) this.cur.dipped = true;
          this.cur.peak = this.cur.dipped ? this.cur.peak : Math.max(this.cur.peak, f.rms);
        }
        this.cand = null;
        return done;
      }
    }
    if (!voiced) {
      this.cand = null;
      if (this.cur && f.t - this.cur.last > this.hop * 1.5) done = this.close(this.cur.last + this.hop);
      return done;
    }
    // a different pitch: confirm it before switching
    if (this.cand && this.cand.midi === m) this.cand.n++;
    else this.cand = { midi: m, on: f.t, n: 1 };
    if (this.cand.n >= this.confirm) {
      if (this.cur) done = this.close(this.cand.on);
      this.open(m, this.cand.on, f.rms);
      this.cand = null;
    }
    return done;
  }

  flush(t: number): Heard | null {
    return this.cur ? this.close(Math.min(t, this.cur.last + this.hop)) : null;
  }

  private open(midi: number, on: number, rms: number) {
    this.cur = { on, last: on, midi, cents: [], peak: rms, dipped: false };
  }

  private close(off: number): Heard | null {
    const c = this.cur!;
    this.cur = null;
    if (off - c.on < this.minLen) return null;
    const cents = c.cents.length ? c.cents.reduce((a, b) => a + b, 0) / c.cents.length : 0;
    const h = { on: c.on, off, midi: c.midi, cents };
    this.notes.push(h);
    return h;
  }
}
