import { describe, expect, it, vi } from 'vitest';
import { Player, chorusInfo, chorusOrder, LOOKAHEAD, type PlaySettings } from './player';
import type { NoteEvent } from './arranger';
import type { AudioEngine } from './engine';
import { parseChartText } from '../music/chartText';

const song = parseChartText('| C7 | F7 | C7 | G7 |]').song;
const base: PlaySettings = {
  style: 'medium-swing', tempo: 120, choruses: 3, countInBars: 1, loop: null, startMeasure: 0, tempoStep: 0, keyStep: 0, allKeys: false, transpose: 0,
};

describe('practice settings', () => {
  it('raises tempo each chorus', () => {
    const s = { ...base, tempoStep: 5 };
    expect([0, 1, 2].map((i) => chorusInfo(s, i).tempo)).toEqual([120, 125, 130]);
  });
  it('steps keys each chorus and cycles all 12 keys in fourths', () => {
    expect([0, 1, 2].map((i) => chorusInfo({ ...base, keyStep: 1 }, i).semis)).toEqual([0, 1, 2]);
    const all = Array.from({ length: 12 }, (_, i) => chorusInfo({ ...base, allKeys: true }, i).semis);
    expect(new Set(all).size).toBe(12);
    expect(all.slice(0, 3)).toEqual([0, 5, 10]);
  });
  it('loops a selection and starts mid-chart', () => {
    expect(chorusOrder(song, { ...base, loop: { start: 2, end: 1 } }, 0, 3)).toEqual([1, 2]);
    expect(chorusOrder(song, { ...base, startMeasure: 2 }, 0, 3)).toEqual([2, 3]);
    expect(chorusOrder(song, { ...base, startMeasure: 2 }, 1, 3)).toEqual([0, 1, 2, 3]);
  });
});

describe('scheduler timing', () => {
  it('schedules every note at its exact audio time, ahead of time, regardless of tick jitter', async () => {
    class FakeWorker {
      onmessage: (() => void) | null = null;
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x' });
    const ctx = { currentTime: 0 };
    const played: { ev: NoteEvent; time: number; at: number }[] = [];
    const engine = {
      ctx,
      latency: 0,
      unlock: async () => {},
      loadSamples: async () => {},
      stopAll: () => {},
      play: (ev: NoteEvent, time: number) => played.push({ ev, time, at: ctx.currentTime }),
    } as unknown as AudioEngine;
    const p = new Player(engine);
    await p.start(song, base);
    const expected = (p as unknown as { queue: { time: number }[] }).queue.map((q) => q.time);
    // irregular ticks: 5-60 ms apart, like a busy main thread or throttled timer
    let seed = 7;
    while (ctx.currentTime < 30 && p.playing) {
      seed = (seed * 16807) % 2147483647;
      ctx.currentTime += 0.005 + (seed / 2147483647) * 0.055;
      (p as unknown as { tick: () => void }).tick();
    }
    expect(played.length).toBeGreaterThan(100);
    // each note keeps its computed time (no drift from when the tick happened)
    for (const x of played.slice(0, expected.length)) expect(expected).toContain(x.time);
    // and was handed to the audio engine before it was due
    const late = played.filter((x) => x.time < x.at);
    expect(late.length).toBe(0);
    expect(Math.max(...played.map((x) => x.time - x.at))).toBeLessThanOrEqual(LOOKAHEAD + 1e-9);
    // three choruses of 4 bars at 120 bpm + 1 bar count-in = 26 s, then the player stops
    expect(p.playing).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('intro handling', () => {
  it('plays the intro only on the first chorus', () => {
    const s = parseChartText('[Intro] C | G7 || [A] C | F | G7 | C |]').song;
    expect(chorusOrder(s, base, 0, 3)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(chorusOrder(s, base, 1, 3)).toEqual([2, 3, 4, 5]);
  });
});
