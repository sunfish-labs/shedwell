import { describe, expect, it } from 'vitest';
import { parseChartText } from '../music/chartText';
import { unroll } from '../music/song';
import { soloLine } from './lines';
import { detectPitch, hzToMidi, Segmenter, type Frame } from './pitch';
import { scoreChorus, summarize, type Played } from './score';

const SR = 48000;
function tone(hz: number, n: number, harmonics = [1], noise = 0, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((a, k) => (v += a * Math.sin((2 * Math.PI * hz * (k + 1) * i) / SR + k)));
    b[i] = v * 0.3 + noise * rnd();
  }
  return b;
}
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('pitch detection', () => {
  it('finds sine and reed-like tones within a few cents', () => {
    for (const hz of [110, 196, 233.08, 440, 587.33, 932.33]) {
      for (const h of [[1], [1, 0.8, 0.6, 0.5, 0.3, 0.2]]) {
        const r = detectPitch(tone(hz, 2048, h), SR, 70, 1500);
        expect(r, `${hz}`).not.toBeNull();
        expect(Math.abs(cents(r!.hz, hz))).toBeLessThan(5);
      }
    }
  });
  it('a weak fundamental (bass, low brass) does not fool it into the octave', () => {
    const r = detectPitch(tone(98, 2048, [0.25, 1, 0.6, 0.3]), SR, 70, 1500);
    expect(Math.abs(cents(r!.hz, 98))).toBeLessThan(10);
  });
  it('reads a low E on bass (41 Hz) with the 4096 window', () => {
    const r = detectPitch(tone(41.2, 4096, [1, 0.7, 0.4]), SR, 38, 450);
    expect(Math.abs(cents(r!.hz, 41.2))).toBeLessThan(10);
  });
  it('survives some noise, and says nothing for pure noise', () => {
    const r = detectPitch(tone(330, 2048, [1, 0.5], 0.05), SR, 70, 1500);
    expect(Math.abs(cents(r!.hz, 330))).toBeLessThan(10);
    const n = detectPitch(tone(330, 2048, [0], 0.3), SR, 70, 1500);
    expect(n).toBeNull();
  });
  it('hzToMidi', () => {
    expect(hzToMidi(440)).toBe(69);
    expect(Math.round(hzToMidi(261.63))).toBe(60);
  });
});

describe('note segmentation', () => {
  const hop = 0.025;
  const run = (seq: (number | null)[], rms?: number[]) => {
    const s = new Segmenter(hop);
    seq.forEach((m, i) => s.push({ t: i * hop, midi: m, rms: rms?.[i] ?? 0.1 } as Frame));
    s.flush(seq.length * hop);
    return s.notes;
  };
  it('joins frames into notes and measures tuning', () => {
    const ns = run([60.1, 60.1, 60.1, 60.1, null, null, 62, 62, 62, 62, 62]);
    expect(ns.map((n) => n.midi)).toEqual([60, 62]);
    expect(ns[0].cents).toBeCloseTo(10, 0);
    expect(ns[0].on).toBe(0);
    expect(ns[1].on).toBeCloseTo(6 * hop, 6);
  });
  it('ignores a one-frame scoop or octave slip, but follows a real leap', () => {
    expect(run([58, 60, 60, 60, 60, 72, 60, 60, 60]).map((n) => n.midi)).toEqual([60]);
    expect(run([60, 60, 60, 60, 72, 72, 72, 72]).map((n) => n.midi)).toEqual([60, 72]);
  });
  it('splits tongued repeats of the same note', () => {
    const ns = run([60, 60, 60, 60, 60, 60, 60, 60], [0.2, 0.2, 0.2, 0.05, 0.2, 0.2, 0.2, 0.2]);
    expect(ns.length).toBe(2);
  });
  it('drops blips shorter than 60 ms', () => {
    expect(run([null, 64, 64, null, null]).length).toBe(0);
  });
});

describe('scoring', () => {
  const blues = parseChartText(`Key: F
| F7 | Bb7 | F7 | Cm7 F7 |
| Bb7 | Bdim7 | F7 | Am7 D7 |
| Gm7 | C7 | F7 D7 | Gm7 C7 |]`).song;
  const guide = soloLine(blues, unroll(blues), { step: 'guide', learner: 'alto', seed: 1 });
  const perfect: Played[] = guide.notes.map((n) => ({ on: n.t + 0.05, off: n.t + n.dur - 0.1, midi: n.midi + 12, cents: 4 }));

  it('playing the line (in any octave, a little late) hits every note', () => {
    const s = scoreChorus(guide, perfect, 0.5);
    expect(s.hits.every(Boolean)).toBe(true);
    const sum = summarize([s]);
    expect(sum.hitRate).toBe(1);
    expect(sum.timingMs).toBeCloseTo(25, 5);
    expect(sum.cents).toBeCloseTo(4, 5);
    expect(sum.toneRate).toBe(1);
  });
  it('wrong notes and silence count against you, and show up per chord', () => {
    const half = perfect.filter((_, i) => i % 2 === 0).map((p, i) => (i % 3 === 0 ? { ...p, midi: p.midi + 1 } : p));
    const sum = summarize([scoreChorus(guide, half, 0.5)]);
    expect(sum.hitRate!).toBeLessThan(0.5);
    expect(sum.toneRate!).toBeLessThan(1);
  });
  it('names the chords you go quiet on', () => {
    const notD7 = perfect.filter((p) => !['D7', 'Bdim7'].includes(guide.chords.find((c) => p.on >= c.t && p.on < c.t + c.dur)!.sym));
    const sum = summarize([scoreChorus(guide, notD7, 0.5), scoreChorus(guide, notD7, 0.5)]);
    expect(sum.weak.map((w) => w.sym)).toEqual(expect.arrayContaining(['D7', 'Bdim7']));
  });
  it('call and response counts the turns you answered', () => {
    const cr = soloLine(blues, unroll(blues), { step: 'licks', learner: 'alto', seed: 1, callResponse: true });
    const answer: Played[] = cr.bars.filter((_, i) => cr.respond[i]).slice(0, 2).flatMap((b) => [0, 1].map((k) => ({ on: b.t + k, off: b.t + k + 0.8, midi: 65, cents: 0 })));
    expect(summarize([scoreChorus(cr, answer, 0.5)]).answered).toBe('1 of 3');
  });
  it('checks free-playing rules', () => {
    const free = (id: string) => {
      const ln = soloLine(blues, unroll(blues), { step: 'free', learner: 'alto', seed: 1 });
      return { ...ln, rule: { id, text: id } };
    };
    const three: Played[] = [60, 62, 64, 60, 62].map((m, i) => ({ on: i * 2, off: i * 2 + 1, midi: m, cents: 0 }));
    expect(scoreChorus(free('three'), three, 0.5).rule!.ok).toBe(true);
    expect(scoreChorus(free('three'), [...three, { on: 20, off: 21, midi: 66, cents: 0 }], 0.5).rule!.ok).toBe(false);
    const ln = free('rest4');
    const noBar4: Played[] = ln.bars.filter((_, i) => i % 4 !== 3).map((b) => ({ on: b.t, off: b.t + 1, midi: 65, cents: 0 }));
    expect(scoreChorus(ln, noBar4, 0.5).rule!.ok).toBe(true);
    expect(scoreChorus(free('octave'), [{ on: 0, off: 1, midi: 60, cents: 0 }, { on: 2, off: 3, midi: 75, cents: 0 }], 0.5).rule!.ok).toBe(false);
    expect(scoreChorus(free('echo'), three, 0.5).rule!.ok).toBeNull();
  });
});
