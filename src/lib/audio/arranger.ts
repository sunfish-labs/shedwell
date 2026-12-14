// Pure accompaniment generator: (song, measure order, style, tempo, state) -> note events in beats.
// No audio here; the scheduler plays the events, and MIDI export writes them.

import { chordPitchClasses, intervals, parseChord, type Chord } from '../music/chord';
import { mod, pitchClass } from '../music/notes';
import { suggestScales } from '../music/scales';
import { NC, resolveSlots, type Song } from '../music/song';
import { voiceLead } from '../music/voicing';
import { swingAt, type DrumPattern, type StyleDef, type Weighted } from './styles';

export type Inst = 'piano' | 'bass' | 'drums' | 'lead';
export type DrumVoice = 'ride' | 'hhFoot' | 'hhClosed' | 'hhOpen' | 'kick' | 'snare' | 'rim' | 'brush' | 'brushTap' | 'tom' | 'crash' | 'shaker' | 'stick';

export interface NoteEvent {
  t: number; // beats from the start of the chorus
  inst: Inst;
  note: number; // midi note (drums: GM drum note, see DRUM_NOTE)
  vel: number; // 0..1
  dur: number; // beats
  voice?: DrumVoice;
  lead?: 'sax' | 'bass'; // demo voice for solo lines
}

export interface BarMarker {
  t: number;
  beats: number;
  measure: number; // index into song.measures
}

export interface Segment {
  t: number;
  dur: number;
  chord: string; // symbol or NC
  bar: number;
  continued: boolean; // same chord carried over from the previous bar
}

export interface ArrangeState {
  voicing: number[] | null;
  bassNote: number | null;
  barCount: number;
  lastPianoPattern: number;
  seed: number;
}

export const newState = (seed = 1): ArrangeState => ({ voicing: null, bassNote: null, barCount: 0, lastPianoPattern: -1, seed });

/** General MIDI percussion notes, used for MIDI export. */
export const DRUM_NOTE: Record<DrumVoice, number> = {
  kick: 36, snare: 38, rim: 37, stick: 37, hhClosed: 42, hhFoot: 44, hhOpen: 46, ride: 51, crash: 49, tom: 45, brush: 40, brushTap: 38, shaker: 70,
};

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T extends { w: number }>(items: T[], r: () => number, avoid = -1): number {
  const total = items.reduce((s, x, i) => s + (i === avoid && items.length > 1 ? x.w * 0.25 : x.w), 0);
  let x = r() * total;
  for (let i = 0; i < items.length; i++) {
    x -= i === avoid && items.length > 1 ? items[i].w * 0.25 : items[i].w;
    if (x <= 0) return i;
  }
  return items.length - 1;
}

const chordCache = new Map<string, Chord | null>();
function chordOf(sym: string): Chord | null {
  if (sym === NC) return null;
  if (!chordCache.has(sym)) chordCache.set(sym, parseChord(sym));
  return chordCache.get(sym)!;
}

export interface ArrangeInput {
  song: Song; // already transposed to the sounding key
  order: number[]; // measure indices for this chorus
  style: StyleDef;
  tempo: number;
  chorus: number;
  final: boolean;
  swingAdjust?: number; // user's swing feel offset, see swingAt
}

export interface Arrangement {
  events: NoteEvent[];
  bars: BarMarker[];
  segments: Segment[];
  length: number; // beats
}

export function buildSegments(song: Song, order: number[]): { bars: BarMarker[]; segments: Segment[]; length: number } {
  const slots = resolveSlots(song);
  const bars: BarMarker[] = [];
  const segments: Segment[] = [];
  let t = 0;
  order.forEach((mi, b) => {
    const beats = slots[mi].length;
    bars.push({ t, beats, measure: mi });
    slots[mi].forEach((sym, k) => {
      const last = segments[segments.length - 1];
      if (k > 0 && last && last.chord === sym) last.dur += 1;
      else segments.push({ t: t + k, dur: 1, chord: sym, bar: b, continued: k === 0 && !!last && last.chord === sym });
    });
    t += beats;
  });
  return { bars, segments, length: t };
}

export function arrangeChorus(input: ArrangeInput, state: ArrangeState): Arrangement {
  const { style, tempo } = input;
  const r = rng(state.seed * 7919 + input.chorus * 104729 + 17);
  const { bars, segments, length } = buildSegments(input.song, input.order);
  const sw = swingAt(style, tempo, input.swingAdjust);
  const swingT = (t: number) => {
    const f = t - Math.floor(t);
    if (style.feel === 'swing' && (Math.abs(f - 0.5) < 0.01 || Math.abs(f - 2 / 3) < 0.01)) return Math.floor(t) + sw;
    return t;
  };
  const jitter = (sec: number) => (r() - 0.5) * 2 * sec * (tempo / 60);
  const events: NoteEvent[] = [];
  const segAt = (t: number) => {
    let lo = 0;
    for (let i = 0; i < segments.length; i++) if (segments[i].t <= t + 1e-6) lo = i;
    return lo;
  };

  // ----- bass -----
  const LOW = 28;
  const HIGH = 52;
  const nearest = (pc: number, ref: number, lo = LOW, hi = HIGH) => {
    let best = -1;
    for (let n = lo; n <= hi; n++) if (mod(n, 12) === mod(pc, 12) && (best < 0 || Math.abs(n - ref) < Math.abs(best - ref))) best = n;
    return best < 0 ? lo + mod(pc - lo, 12) : best;
  };
  let bass = state.bassNote ?? 40;
  const bassVel = () => 0.78 + (r() - 0.5) * 0.12;
  const rootPc = (c: Chord) => pitchClass(c.bass ?? c.root);
  const pushBass = (t: number, note: number, dur: number, vel = bassVel()) => {
    events.push({ t: Math.max(0, t + jitter(0.004)), inst: 'bass', note, vel, dur });
    bass = note;
  };

  const approachTo = (target: number, c: Chord | null, nextC: Chord | null): number => {
    const opts: [number, number][] = [
      [target - 1, 3],
      [target + 1, 3],
      [target + 7 <= HIGH ? target + 7 : target - 5, 1.5],
    ];
    if (c) {
      const sc = suggestScales(c, nextC)[0]?.scale.steps ?? [];
      const r0 = pitchClass(c.root);
      for (const d of [-2, -1, 1, 2]) if (sc.includes(mod(target + d - r0, 12))) opts.push([target + d, 2]);
    }
    const valid = opts.filter(([n]) => n >= LOW && n <= HIGH && n !== bass);
    const total = valid.reduce((s, [, w]) => s + w, 0);
    let x = r() * total;
    for (const [n, w] of valid) if ((x -= w) <= 0) return n;
    return target - 1;
  };

  if (style.bass.mode === 'walk' || style.bass.mode === 'two') {
    segments.forEach((seg, si) => {
      const c = chordOf(seg.chord);
      if (!c) return;
      const next = segments.slice(si + 1).find((s) => s.chord !== NC);
      const nextC = next ? chordOf(next.chord) : null;
      const tones = chordPitchClasses(c).slice(0, 4);
      const scale = (suggestScales(c, nextC)[0]?.scale.steps ?? [0, 2, 4, 5, 7, 9, 10]).map((s) => mod(pitchClass(c.root) + s, 12));
      // first beat
      let first: number;
      if (seg.continued) {
        const choices = [tones[0], tones[1], tones[2]].filter((p) => p !== undefined && mod(bass, 12) !== p);
        first = nearest(choices[Math.floor(r() * choices.length)] ?? rootPc(c), bass);
      } else first = nearest(rootPc(c), bass);
      if (style.bass.mode === 'two') {
        pushBass(seg.t, first, Math.min(seg.dur, 2) - 0.1);
        for (let k = 2; k < seg.dur; k += 2) {
          const isLast = k + 2 >= seg.dur && next && next.t === seg.t + seg.dur;
          if (isLast && nextC && r() < (style.bass.pickupChance ?? 0.2)) {
            pushBass(seg.t + k, nearest(tones[2] ?? tones[0], bass), 0.95);
            pushBass(seg.t + k + 1, approachTo(nearest(rootPc(nextC), bass), c, nextC), 0.9);
          } else pushBass(seg.t + k, nearest(r() < 0.6 ? (tones[2] ?? tones[0]) : tones[0], bass), Math.min(2, seg.dur - k) - 0.1);
        }
        return;
      }
      for (let j = 0; j < seg.dur; j++) {
        const t = seg.t + j;
        let note: number;
        if (j === 0) note = first;
        else if (j === seg.dur - 1 && nextC && next && next.t === seg.t + seg.dur) {
          note = approachTo(nearest(rootPc(nextC), bass), c, nextC);
        } else {
          const target = nextC ? nearest(rootPc(nextC), bass) : first;
          const beatInBar = t - bars[seg.bar].t;
          const cands: [number, number][] = [];
          for (let n = Math.max(LOW, bass - 5); n <= Math.min(HIGH, bass + 5); n++) {
            if (n === bass || !scale.includes(mod(n, 12))) continue;
            let w = 1 / (1 + Math.abs(n - bass) * 0.35);
            if (tones.includes(mod(n, 12))) w *= beatInBar === 2 ? 3 : 1.8;
            if (Math.sign(target - bass) === Math.sign(n - bass)) w *= 1.8;
            if (mod(n, 12) === mod(target, 12)) w *= 0.3;
            cands.push([n, w]);
          }
          const total = cands.reduce((s, [, w]) => s + w, 0);
          let x = r() * total;
          note = cands.length ? cands[0][0] : first;
          for (const [n, w] of cands) if ((x -= w) <= 0) {
            note = n;
            break;
          }
        }
        if (j > 0 && r() < (style.bass.skipChance ?? 0)) {
          events.push({ t: t - (1 - sw), inst: 'bass', note: bass, vel: 0.4, dur: 0.2 });
        }
        pushBass(t, note, 0.92);
      }
    });
  } else {
    const pats = style.bass.patterns ?? [];
    bars.forEach((bar) => {
      if (!pats.length) return;
      const p = pats[pick(pats, r)];
      let lastRoot = bass;
      for (const h of p.hits) {
        if (h.t >= bar.beats) continue;
        const t = bar.t + swingT(h.t);
        const si = segAt(t);
        const c = chordOf(segments[si].chord);
        if (!c) continue;
        const ints = intervals(c.q);
        const root = nearest(rootPc(c), h.deg === 'R' ? Math.min(bass, 43) : bass, LOW, 47);
        let note: number;
        switch (h.deg) {
          case 'R':
            note = root;
            lastRoot = root;
            break;
          case '8':
            note = lastRoot + 12 <= HIGH + 3 ? lastRoot + 12 : lastRoot;
            break;
          case '5': {
            const f = ints.find((i) => i >= 6 && i <= 8) ?? 7;
            note = Math.abs(lastRoot + f - bass) < Math.abs(lastRoot + f - 12 - bass) ? lastRoot + f : lastRoot + f - 12;
            if (note < LOW) note += 12;
            break;
          }
          case '-5':
            note = lastRoot - 5 >= LOW ? lastRoot - 5 : lastRoot + 7;
            break;
          case '3':
            note = lastRoot + (ints[1] ?? 4);
            break;
          case '7': {
            const sev = ints.find((i) => i >= 9 && i <= 11) ?? 10;
            note = lastRoot + sev - 12 >= LOW ? lastRoot + sev - 12 : lastRoot + sev;
            break;
          }
          case 'A': {
            const nx = segments.find((s) => s.t > t && s.chord !== NC);
            const nc = nx ? chordOf(nx.chord) : c;
            const target = nearest(rootPc(nc ?? c), bass, LOW, 47);
            note = target - 1 >= LOW ? target - 1 : target + 1;
            break;
          }
        }
        pushBass(t, note, h.d);
      }
    });
  }

  // ----- piano -----
  const pats = style.piano.patterns;
  let voicing = state.voicing;
  let lastSym = '';
  const opts = { low: style.piano.register[0], high: style.piano.register[1], center: (style.piano.register[0] + style.piano.register[1]) / 2 - 2, colorize: style.piano.colorize ?? true };
  const rollBeats = (style.piano.roll ?? 0) * (tempo / 60);
  bars.forEach((bar, b) => {
    const pi = pick(pats, r, state.lastPianoPattern);
    state.lastPianoPattern = pi;
    const hits = pats[pi].hits
      .filter((h) => h.t < bar.beats)
      .map((h) => ({ ...h, at: bar.t + swingT(h.t) }));
    // make sure every chord change in this bar gets voiced
    for (const seg of segments.filter((s) => s.bar === b && s.chord !== NC && !s.continued)) {
      const covered = hits.some((h) => {
        const eff = h.ant ? Math.ceil(h.at + 0.01) : h.at; // when the voiced chord is sounding
        return eff >= seg.t - 0.01 && eff < seg.t + seg.dur;
      });
      if (!covered) hits.push({ t: seg.t - bar.t, d: Math.min(seg.dur, 1.5) * 0.8, v: 0.6, at: seg.t });
    }
    // an anticipation at the end of the previous bar already voiced the downbeat chord
    for (const h of hits) {
      const sym = h.ant ? segments[segAt(Math.min(length - 0.01, Math.ceil(h.at + 0.01)))].chord : segments[segAt(h.at)].chord;
      const c = chordOf(sym);
      if (!c) continue;
      if (sym !== lastSym || !voicing) voicing = voiceLead(c, voicing, opts);
      lastSym = sym;
      const v0 = h.v + (r() - 0.5) * 0.1;
      const at = h.at + jitter(0.006);
      voicing.forEach((n, k) => {
        events.push({ t: Math.max(0, at + k * rollBeats), inst: 'piano', note: n, vel: Math.max(0.15, v0 + (k === voicing!.length - 1 ? 0.05 : 0)), dur: h.d });
      });
    }
  });

  // ----- drums -----
  const dr = style.drums;
  const styleBeats = parseInt(style.meter, 10) || 4;
  let groove: DrumPattern | null = null;
  const charVel = (ch: string): number => (ch === 'X' ? 1 : ch === 'x' ? 0.76 : ch === 'o' ? 0.42 : ch === 'f' ? 0.14 : ch === '?' ? (r() < 0.3 ? 0.45 : 0) : 0);
  bars.forEach((bar, b) => {
    const nextBar = bars[b + 1];
    const m = input.song.measures[bar.measure];
    const nextM = nextBar ? input.song.measures[nextBar.measure] : null;
    const endOfChorus = b === bars.length - 1;
    const sectionEnds = !!nextM && (!!nextM.section || m.barEnd === ':|' || m.barEnd === '||');
    const periodic = (state.barCount + 1) % dr.fillEvery === 0 && r() < 0.5;
    const isFill = !!dr.fills.length && (sectionEnds || endOfChorus || periodic) && bar.beats >= styleBeats;
    const barsPer = dr.bars ?? 1;
    if (!groove || state.barCount % barsPer === 0) groove = dr.grooves[pick(dr.grooves, r)];
    const pat = isFill ? dr.fills[pick(dr.fills, r)] : groove;
    const patBars = isFill ? 1 : barsPer;
    const slice = (state.barCount % patBars) * dr.grid;
    for (const [lane, str] of Object.entries(pat)) {
      if (lane === 'w' || typeof str !== 'string') continue;
      // with brushes, the snare lane is played as brush taps
      const voice = (dr.brushes && lane === 'snare' ? 'brushTap' : lane) as DrumVoice;
      for (let rep = 0; rep * styleBeats < bar.beats; rep++) {
        for (let p = 0; p < dr.grid; p++) {
          const ch = str[slice + p];
          const v = ch ? charVel(ch) : 0;
          if (!v) continue;
          const beat = rep * styleBeats + (p * styleBeats) / dr.grid;
          if (beat >= bar.beats - 1e-6) continue;
          const vel = Math.min(1, v + (r() - 0.5) * 0.12);
          const dur = voice === 'brush' ? 0.9 : 0.25;
          events.push({ t: Math.max(0, bar.t + swingT(beat) + jitter(0.003)), inst: 'drums', note: DRUM_NOTE[voice], vel, dur, voice });
        }
      }
    }
    const sectionStart = !!m.section && (b > 0 || input.chorus > 0);
    if (dr.crashOnSection && (sectionStart || (b === 0 && input.chorus > 0))) {
      events.push({ t: bar.t, inst: 'drums', note: DRUM_NOTE.crash, vel: 0.7, dur: 2, voice: 'crash' });
    }
    state.barCount++;
  });

  state.voicing = voicing;
  state.bassNote = bass;
  events.sort((a, b) => a.t - b.t);
  return { events, bars, segments, length };
}

/** Count-in clicks: `bars` bars of the given meter. */
export function countIn(bars: number, beats: number): NoteEvent[] {
  const out: NoteEvent[] = [];
  for (let i = 0; i < bars * beats; i++) out.push({ t: i, inst: 'drums', note: DRUM_NOTE.stick, vel: i % beats === 0 ? 0.95 : 0.7, dur: 0.2, voice: 'stick' });
  return out;
}

export type { Weighted };
