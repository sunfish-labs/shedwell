// Look-ahead scheduler. A worker ticks every 25 ms; each tick schedules every event that falls
// within the next LOOKAHEAD seconds at its exact AudioContext time. Timing never depends on the
// tick itself, so a late tick only shrinks the safety margin, it never shifts a note.

import { mod } from '../music/notes';
import { beatsOf, unroll, type Song } from '../music/song';
import { transposeSong } from '../music/transpose';
import { arrangeChorus, countIn, newState, type ArrangeState, type NoteEvent } from './arranger';
import type { AudioEngine } from './engine';
import { getStyle, swingAt } from './styles';
import { soloLine, type ScaleChoice, type SoloLine, type Stage, type StepId } from '../solo/lines';
import { learner } from '../solo/learners';

export const LOOKAHEAD = 0.12; // seconds scheduled ahead of the audio clock
export const TICK_MS = 25;

export interface PlaySettings {
  style: string;
  tempo: number;
  choruses: number; // 0 = endless
  countInBars: number;
  loop: { start: number; end: number } | null; // measure indices, inclusive
  startMeasure: number;
  tempoStep: number; // BPM added each chorus
  keyStep: number; // semitones added each chorus (5 = up a fourth); ignored when allKeys
  allKeys: boolean; // cycle all 12 keys in fourths (12 choruses)
  transpose: number; // sounding transposition of the chart for chorus 1
  swingAdjust?: number; // swing feel offset (negative = straighter)
  solo?: SoloSettings | null;
}

export interface SoloSettings {
  step: StepId;
  stage: Stage;
  callResponse: boolean;
  learner: string;
  seed: number;
  dropBass: boolean; // the learner plays bass: the band's bass sits out
  scale?: ScaleChoice;
}

/** The practice line for one chorus, in the sounding key (pure; the view and the scorer use the same one). */
export function soloLineFor(song: Song, s: PlaySettings, i: number): SoloLine | null {
  if (!s.solo) return null;
  const total = totalChoruses(s);
  const info = chorusInfo(s, i);
  return soloLine(transposeSong(song, info.semis), chorusOrder(song, s, i, total), {
    step: s.solo.step,
    learner: s.solo.learner,
    seed: s.solo.seed + i,
    callResponse: s.solo.callResponse,
    scale: s.solo.scale,
  });
}

export interface Marker {
  time: number; // AudioContext time of the bar's downbeat
  measure: number; // -1 during count-in
  chorus: number;
  semis: number; // transposition of this chorus relative to the chart
  tempo: number;
  beats: number;
  bar: number; // index into the chorus bars (-1 during count-in)
}

interface Scheduled {
  time: number;
  ev: NoteEvent;
  spb: number;
}

export interface ChorusInfo {
  chorus: number;
  semis: number;
  tempo: number;
}

/** Transposition and tempo for each chorus (pure; tested). */
export function chorusInfo(s: PlaySettings, i: number): ChorusInfo {
  const semis = s.allKeys ? mod(s.transpose + i * 5, 12) : mod(s.transpose + i * s.keyStep, 12);
  const tempo = Math.max(30, Math.min(400, s.tempo + i * s.tempoStep));
  return { chorus: i, semis, tempo };
}

export function totalChoruses(s: PlaySettings): number {
  return s.allKeys ? 12 : s.choruses <= 0 ? Infinity : s.choruses;
}

/** Measure order for a chorus (pure; tested). */
export function chorusOrder(song: Song, s: PlaySettings, i: number, total: number): number[] {
  let order: number[];
  if (s.loop) {
    const a = Math.max(0, Math.min(s.loop.start, s.loop.end));
    const b = Math.min(song.measures.length - 1, Math.max(s.loop.start, s.loop.end));
    order = Array.from({ length: b - a + 1 }, (_, k) => a + k);
  } else {
    order = unroll(song, i === total - 1);
    // an intro is played once, on the first chorus
    if (i > 0 && song.measures[0]?.section?.toLowerCase() === 'intro') {
      const end = song.measures.findIndex((m, k) => k > 0 && m.section);
      if (end > 0) order = order.filter((k) => k >= end);
    }
  }
  if (i === 0 && s.startMeasure > 0 && !s.loop) {
    const k = order.indexOf(s.startMeasure);
    if (k > 0) order = order.slice(k);
  }
  return order;
}

export class Player {
  private worker: Worker | null = null;
  private queue: Scheduled[] = [];
  private qi = 0;
  markers: Marker[] = [];
  private chorusIdx = 0;
  private nextChorusTime = 0;
  private arrState: ArrangeState = newState();
  private song: Song | null = null;
  private settings: PlaySettings | null = null;
  playing = false;
  onEnd: (() => void) | null = null;

  constructor(private engine: AudioEngine) {}

  async start(song: Song, settings: PlaySettings): Promise<void> {
    this.stop();
    await this.engine.unlock();
    void this.engine.loadSamples();
    if (settings.solo) void this.engine.loadLead(learner(settings.solo.learner).lead);
    this.song = song;
    this.settings = settings;
    this.queue = [];
    this.qi = 0;
    this.markers = [];
    this.chorusIdx = 0;
    this.arrState = newState((Math.random() * 1e6) | 0);
    const ctx = this.engine.ctx;
    let t = ctx.currentTime + 0.1;
    if (settings.countInBars > 0) {
      const first = chorusInfo(settings, 0);
      const beats = beatsOf(song.measures[settings.startMeasure]?.timeSig ?? song.timeSig);
      const spb = 60 / first.tempo;
      for (let b = 0; b < settings.countInBars; b++)
        this.markers.push({ time: t + b * beats * spb, measure: -1, chorus: 0, semis: first.semis, tempo: first.tempo, beats, bar: -1 });
      for (const ev of countIn(settings.countInBars, beats)) this.queue.push({ time: t + ev.t * spb, ev, spb });
      t += settings.countInBars * beats * spb;
    }
    this.nextChorusTime = t;
    this.generate();
    this.playing = true;
    this.worker = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${TICK_MS})`], { type: 'text/javascript' })));
    this.worker.onmessage = () => this.tick();
    this.tick();
  }

  /** Arrange the next chorus and append its events. */
  private generate(): boolean {
    const s = this.settings!;
    const song = this.song!;
    const total = totalChoruses(s);
    if (this.chorusIdx >= total) return false;
    const info = chorusInfo(s, this.chorusIdx);
    const sounding = transposeSong(song, info.semis);
    const order = chorusOrder(song, s, this.chorusIdx, total);
    const style = getStyle(s.style);
    const arr = arrangeChorus(
      { song: sounding, order, style, tempo: info.tempo, chorus: this.chorusIdx, final: this.chorusIdx === total - 1, swingAdjust: s.swingAdjust },
      this.arrState,
    );
    const spb = 60 / info.tempo;
    const t0 = this.nextChorusTime;
    let events = arr.events;
    if (s.solo) {
      if (s.solo.dropBass) events = events.filter((e) => e.inst !== 'bass');
      if (s.solo.stage === 'hear' || s.solo.callResponse) {
        const line = soloLineFor(song, s, this.chorusIdx)!;
        const sw = swingAt(style, info.tempo, s.swingAdjust);
        const swing = (t: number) => (style.feel === 'swing' && Math.abs(t - Math.floor(t) - 0.5) < 0.01 ? Math.floor(t) + sw : t);
        const lead = learner(s.solo.learner).lead;
        for (const n of line.notes) {
          const a = swing(n.t);
          events = [...events, { t: a, inst: 'lead', note: n.midi, vel: 0.78, dur: (swing(n.t + n.dur) - a) * 0.9, lead }];
        }
        events.sort((x, y) => x.t - y.t);
      }
    }
    for (const ev of events) this.queue.push({ time: t0 + ev.t * spb, ev, spb });
    arr.bars.forEach((bar, bi) =>
      this.markers.push({ time: t0 + bar.t * spb, measure: bar.measure, chorus: this.chorusIdx, semis: info.semis, tempo: info.tempo, beats: bar.beats, bar: bi }),
    );
    this.nextChorusTime = t0 + arr.length * spb;
    this.chorusIdx++;
    return true;
  }

  private tick(): void {
    if (!this.playing) return;
    const now = this.engine.ctx.currentTime;
    // keep at least two seconds of music arranged ahead
    while (this.nextChorusTime - now < 2 && this.generate());
    while (this.qi < this.queue.length && this.queue[this.qi].time < now + LOOKAHEAD) {
      const { time, ev, spb } = this.queue[this.qi++];
      if (time >= now - 0.01) this.engine.play(ev, time, spb); // a slightly past time plays immediately
    }
    // drop played events now and then to keep memory flat
    if (this.qi > 2000) {
      this.queue = this.queue.slice(this.qi);
      this.qi = 0;
    }
    if (this.qi >= this.queue.length && this.chorusIdx >= totalChoruses(this.settings!) && now > this.nextChorusTime + 0.3) {
      this.stop();
      this.onEnd?.();
    }
  }

  stop(): void {
    this.playing = false;
    this.worker?.terminate();
    this.worker = null;
    this.queue = [];
    this.qi = 0;
    this.engine.stopAll();
  }

  /** The bar sounding at the current audio time (accounts for output latency). */
  current(): Marker | null {
    const heard = this.engine.ctx.currentTime - this.engine.latency;
    let cur: Marker | null = null;
    for (const m of this.markers) {
      if (m.time <= heard) cur = m;
      else break;
    }
    return cur;
  }

  /** Beat within the current bar (0-based, fractional) for a pulse indicator. */
  beatIn(m: Marker): number {
    const heard = this.engine.ctx.currentTime - this.engine.latency;
    return Math.max(0, (heard - m.time) / (60 / m.tempo));
  }
}
