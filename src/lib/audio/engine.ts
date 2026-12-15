// Web Audio graph: samplers (with synth fallback while samples load), synth drums, reverb, mixer buses.
import { midiToFreq } from '../music/notes';
import type { DrumVoice, Inst, NoteEvent } from './arranger';
import { DRUM_PAN, renderKit } from './drumsynth';
import { DrumSampler, drumSampleUrls } from './drumkit';

const PIANO_SAMPLES: [string, number][] = [
  ['C2', 36], ['Ds2', 39], ['Fs2', 42], ['A2', 45], ['C3', 48], ['Ds3', 51], ['Fs3', 54], ['A3', 57],
  ['C4', 60], ['Ds4', 63], ['Fs4', 66], ['A4', 69], ['C5', 72], ['Ds5', 75], ['Fs5', 78], ['A5', 81], ['C6', 84],
];
// FluidR3_GM tenor sax, every minor third; plays the practice lines in the solo area
const SAX_SAMPLES: [string, number][] = [
  ['Ab2', 44], ['B2', 47], ['D3', 50], ['F3', 53], ['Ab3', 56], ['B3', 59], ['D4', 62], ['F4', 65], ['Ab4', 68], ['B4', 71], ['D5', 74], ['F5', 77], ['Ab5', 80], ['B5', 83],
];
const BASS_SAMPLES: [string, number][] = [
  ['E1', 28], ['G1', 31], ['Bb1', 34], ['Db2', 37], ['E2', 40], ['G2', 43], ['Bb2', 46], ['Db3', 49], ['E3', 52], ['G3', 55],
];

/** Every sample file, for cache warming. */
export const sampleUrls = () => [
  ...PIANO_SAMPLES.map(([n]) => `${import.meta.env.BASE_URL}samples/piano/${n}.mp3`),
  ...BASS_SAMPLES.map(([n]) => `${import.meta.env.BASE_URL}samples/bass/${n}.mp3`),
  ...drumSampleUrls(import.meta.env.BASE_URL),
];

class Sampler {
  buffers = new Map<number, AudioBuffer>();
  loading: Promise<void> | null = null;
  constructor(
    private ctx: AudioContext,
    private out: AudioNode,
    private dir: string,
    private list: [string, number][],
    private kind: 'piano' | 'bass' | 'lead',
  ) {}

  load(): Promise<void> {
    if (this.loading) return this.loading;
    const base = import.meta.env.BASE_URL + 'samples/' + this.dir + '/';
    // Load the middle of the range first so the common notes switch to samples soonest.
    const mid = this.kind === 'piano' ? 60 : this.kind === 'lead' ? 62 : 40;
    const order = [...this.list].sort((a, b) => Math.abs(a[1] - mid) - Math.abs(b[1] - mid));
    this.loading = Promise.all(
      order.map(async ([name, midi]) => {
        try {
          const res = await fetch(base + name + '.mp3');
          if (!res.ok) return;
          const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(midi, buf);
        } catch {
          /* keep the synth fallback for this range */
        }
      }),
    ).then(() => undefined);
    return this.loading;
  }

  get ready() {
    return this.buffers.size === this.list.length;
  }

  play(note: number, vel: number, time: number, dur: number): AudioScheduledSourceNode[] {
    const ctx = this.ctx;
    let best = -1;
    for (const m of this.buffers.keys()) if (best < 0 || Math.abs(m - note) < Math.abs(best - note)) best = m;
    const g = ctx.createGain();
    g.connect(this.out);
    const release = this.kind === 'piano' ? 0.18 : this.kind === 'lead' ? 0.07 : 0.06;
    const end = time + Math.max(0.05, dur);
    const amp = Math.pow(vel, 1.6) * (this.kind === 'piano' ? 0.55 : this.kind === 'lead' ? 1.1 : 0.9);
    if (best >= 0 && Math.abs(best - note) <= 4) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.get(best)!;
      src.playbackRate.value = Math.pow(2, (note - best) / 12);
      g.gain.setValueAtTime(amp, time);
      g.gain.setTargetAtTime(0, end, release / 3);
      src.connect(g);
      src.start(time);
      src.stop(end + release * 2);
      return [src];
    }
    return this.synth(note, amp, time, end, release, g);
  }

  private synth(note: number, amp: number, time: number, end: number, release: number, g: GainNode): AudioScheduledSourceNode[] {
    const ctx = this.ctx;
    const f = midiToFreq(note);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = this.kind === 'piano' ? Math.min(5000, f * 6) : 700;
    lpf.connect(g);
    const oscs: OscillatorNode[] = [];
    const add = (type: OscillatorType, mult: number, level: number, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      o.detune.value = detune;
      const og = ctx.createGain();
      og.gain.value = level;
      o.connect(og).connect(lpf);
      o.start(time);
      o.stop(end + release * 4);
      oscs.push(o);
    };
    if (this.kind === 'piano') {
      add('triangle', 1, 0.6, -4);
      add('sine', 2, 0.25, 3);
      add('sine', 1, 0.5);
    } else if (this.kind === 'lead') {
      lpf.frequency.value = Math.min(4000, f * 5);
      add('sawtooth', 1, 0.35, -3);
      add('triangle', 1, 0.5, 3);
    } else {
      add('triangle', 1, 0.8);
      add('sine', 1, 0.7);
    }
    const decay = this.kind === 'piano' ? 0.9 : this.kind === 'lead' ? 3 : 0.5;
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(amp * 0.8, time + 0.006);
    g.gain.setTargetAtTime(amp * 0.25, time + 0.006, decay);
    g.gain.setTargetAtTime(0, end, release / 3);
    return oscs;
  }
}

export type MixerChannel = Inst | 'master';

/** Silent WAV (0.5 s) looped on an <audio> element: lets iOS play Web Audio with the ring switch on silent. */
function silentWav(): string {
  const n = 22050;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const s = (o: number, t: string) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  s(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  s(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true);
  v.setUint32(28, 44100, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  s(36, 'data');
  v.setUint32(40, n, true);
  b.fill(128, 44);
  let bin = '';
  b.forEach((x) => (bin += String.fromCharCode(x)));
  return 'data:audio/wav;base64,' + btoa(bin);
}

export class AudioEngine {
  ctx: AudioContext;
  master: GainNode;
  out: AudioNode; // the final mix, as sent to the speakers
  bus: Record<Inst, GainNode>;
  private muted: Record<Inst, boolean> = { piano: false, bass: false, drums: false, lead: false };
  private volume: Record<MixerChannel, number> = { piano: 0.8, bass: 0.9, drums: 0.75, lead: 0.8, master: 0.9 };
  private piano: Sampler;
  private bass: Sampler;
  private sax: Sampler;
  private leadBass: Sampler;
  private kit: Record<DrumVoice, AudioBuffer>; // synth fallback
  private drums: DrumSampler;
  private drumPan = new Map<DrumVoice, AudioNode>();
  private active = new Set<AudioScheduledSourceNode>();
  private silentEl: HTMLAudioElement | null = null;

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.out = comp;
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(1.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    reverb.connect(wet).connect(this.master);
    const mk = (send: number) => {
      const g = ctx.createGain();
      g.connect(this.master);
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s).connect(reverb);
      return g;
    };
    this.bus = { piano: mk(0.5), bass: mk(0.08), drums: mk(0.25), lead: mk(0.3) };
    this.piano = new Sampler(ctx, this.bus.piano, 'piano', PIANO_SAMPLES, 'piano');
    this.bass = new Sampler(ctx, this.bus.bass, 'bass', BASS_SAMPLES, 'bass');
    this.sax = new Sampler(ctx, this.bus.lead, 'sax', SAX_SAMPLES, 'lead');
    this.leadBass = new Sampler(ctx, this.bus.lead, 'bass', BASS_SAMPLES, 'bass');
    this.kit = renderKit(ctx);
    this.drums = new DrumSampler(ctx, import.meta.env.BASE_URL);
    for (const [v, p] of Object.entries(DRUM_PAN)) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = p!;
      pan.connect(this.bus.drums);
      this.drumPan.set(v as DrumVoice, pan);
    }
    this.applyMixer();
  }

  private impulse(sec: number): AudioBuffer {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }

  /** Must run inside a user gesture (iOS/Safari autoplay rules). */
  async unlock(): Promise<void> {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    // Safari 16.4+: play through the ring/silent switch like a music app
    if (nav.audioSession) this.applySession();
    else if (/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document && !this.silentEl) {
      this.silentEl = new Audio(silentWav());
      this.silentEl.loop = true;
      this.silentEl.setAttribute('playsinline', '');
      this.silentEl.play().catch(() => {});
    }
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
    // a one-sample buffer started in the gesture fully unlocks older iOS
    const b = this.ctx.createBuffer(1, 1, 22050);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.connect(this.ctx.destination);
    src.start(0);
  }

  loadSamples(): Promise<void> {
    return Promise.all([this.bass.load(), this.piano.load(), this.drums.load()]).then(() => undefined);
  }

  /** The demo voice for solo lines loads only when the solo area is used. */
  loadLead(kind: 'sax' | 'bass'): Promise<void> {
    return (kind === 'sax' ? this.sax : this.leadBass).load();
  }

  get samplesReady(): boolean {
    return this.piano.ready && this.bass.ready && this.drums.ready;
  }

  play(ev: NoteEvent, time: number, secPerBeat: number): void {
    if (this.muted[ev.inst]) return;
    const dur = ev.dur * secPerBeat;
    let nodes: AudioScheduledSourceNode[];
    if (ev.inst === 'drums') {
      const voice = ev.voice ?? 'snare';
      const src = this.ctx.createBufferSource();
      const hit = this.drums.pick(voice, ev.vel);
      src.buffer = hit ? hit.buffer : this.kit[voice];
      const g = this.ctx.createGain();
      g.gain.value = hit ? hit.gain : Math.pow(ev.vel, 1.4);
      src.connect(g).connect(this.drumPan.get(voice) ?? this.bus.drums);
      src.start(time);
      if (voice === 'brush') {
        // a stir lasts its note length, so back-to-back stirs don't pile up at faster tempos
        g.gain.setTargetAtTime(0, time + dur * 0.75, dur * 0.08);
        src.stop(time + dur * 1.2);
      }
      nodes = [src];
    } else if (ev.inst === 'lead') nodes = (ev.lead === 'bass' ? this.leadBass : this.sax).play(ev.note, ev.vel, time, dur);
    else nodes = (ev.inst === 'piano' ? this.piano : this.bass).play(ev.note, ev.vel, time, dur);
    for (const n of nodes) {
      this.active.add(n);
      n.onended = () => this.active.delete(n);
    }
  }

  /** Audition a chord or note right now (editor / chord help). */
  preview(notes: number[], spacing = 0.012): void {
    const t = this.ctx.currentTime + 0.02;
    const dur = spacing > 0.05 ? spacing * 1.1 : 1.4;
    notes.forEach((n, i) => this.play({ t: 0, inst: 'piano', note: n, vel: 0.6, dur }, t + i * spacing, 1));
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const n of this.active) {
      try {
        n.stop(now + 0.03);
      } catch {
        /* already stopped */
      }
    }
    this.active.clear();
  }

  setVolume(ch: MixerChannel, v: number) {
    this.volume[ch] = v;
    this.applyMixer();
  }
  setMuted(ch: Inst, m: boolean) {
    this.muted[ch] = m;
    this.applyMixer();
  }
  private applyMixer() {
    const t = this.ctx.currentTime;
    for (const k of ['piano', 'bass', 'drums', 'lead'] as Inst[]) this.bus[k].gain.setTargetAtTime(this.muted[k] ? 0 : this.volume[k], t, 0.02);
    this.master.gain.setTargetAtTime(this.volume.master, t, 0.02);
  }

  private captures = 0;
  /** Call with true before opening the mic and false after closing it. iOS refuses the mic under the 'playback'
   * session (which plays through the silent switch), so a capture switches to 'play-and-record' until the last one ends. */
  capture(on: boolean) {
    this.captures = Math.max(0, this.captures + (on ? 1 : -1));
    this.applySession();
  }
  private applySession() {
    const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (s) s.type = this.captures ? 'play-and-record' : 'playback';
  }

  /** Seconds between scheduling a sound and hearing it. */
  get latency(): number {
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
  }
}

let engine: AudioEngine | null = null;
export function getEngine(): AudioEngine {
  return (engine ??= new AudioEngine());
}
