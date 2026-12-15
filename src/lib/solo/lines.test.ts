import { describe, expect, it } from 'vitest';
import { parseChartText } from '../music/chartText';
import { parseChord, chordPitchClasses } from '../music/chord';
import { mod, pitchClass } from '../music/notes';
import { suggestScales } from '../music/scales';
import { unroll } from '../music/song';
import { LEARNERS, window } from './learners';
import { LICKS } from './licks';
import { guideTones, soloLine, STEPS, type StepId } from './lines';

const blues = parseChartText(`Key: F
| F7 | Bb7 | F7 | Cm7 F7 |
| Bb7 | Bdim7 | F7 | Am7 D7 |
| Gm7 | C7 | F7 D7 | Gm7 C7 |]`).song;
const twoFive = parseChartText(`Key: C
| Dm7 | G7 | C^7 | C^7 |
| Dm7 G7 | C^7 A7 | Dm7 G7 | C^7 |]`).song;
const waltz = parseChartText(`Key: Bb
Time: 3/4
| Bb^7 | Gm7 | Cm7 | F7 |]`).song;

const line = (step: StepId, song = blues, learnerId = 'tenor', seed = 1, callResponse = false) => soloLine(song, unroll(song), { step, learner: learnerId, seed, callResponse });
const rel = (sym: string, midi: number) => mod(midi - pitchClass(parseChord(sym)!.root), 12);

describe('solo lines', () => {
  it('every step stays in the learner range and inside the chorus', () => {
    for (const [id, l] of Object.entries(LEARNERS)) {
      const { lo, hi } = window(l);
      for (const s of STEPS)
        for (const song of [blues, twoFive, waltz]) {
          const ln = line(s.id, song, id, 3);
          for (const n of ln.notes) {
            expect(n.midi, `${id} ${s.id} ${n.name}`).toBeGreaterThanOrEqual(lo);
            expect(n.midi, `${id} ${s.id}`).toBeLessThanOrEqual(hi);
            expect(n.t + n.dur).toBeLessThanOrEqual(ln.length + 1e-9);
            expect([0.5, 1, 1.5, 2, 3, 4]).toContain(n.dur);
          }
        }
    }
  });
  it('notes do not overlap', () => {
    for (const s of STEPS)
      for (let seed = 1; seed < 6; seed++) {
        const ns = line(s.id, blues, 'alto', seed).notes;
        for (let i = 1; i < ns.length; i++) expect(ns[i].t, s.id).toBeGreaterThanOrEqual(ns[i - 1].t + ns[i - 1].dur - 1e-9);
      }
  });
  it('roots: one root per chord, on the chord', () => {
    const ns = line('roots').notes;
    expect(ns.every((n) => rel(n.chord, n.midi) === 0)).toBe(true);
    expect(ns[0]).toMatchObject({ t: 0, dur: 4, name: 'F' });
  });
  it('guide tones are 3rds and 7ths and move smoothly', () => {
    const ns = line('guide').notes;
    for (const n of ns) expect(guideTones(parseChord(n.chord)!)).toContain(rel(n.chord, n.midi));
    for (let i = 1; i < ns.length; i++) expect(Math.abs(ns[i].midi - ns[i - 1].midi)).toBeLessThanOrEqual(6);
    // F7 to Bb7: the 3rd (A) moves down a half step to the 7th (Ab)
    const f7 = ns.filter((n) => n.chord === 'F7' && n.bar === 0).pop()!;
    const bb7 = ns.find((n) => n.chord === 'Bb7')!;
    expect(Math.abs(bb7.midi - f7.midi)).toBeLessThanOrEqual(2);
  });
  it('guide tone names are spelled for the chord', () => {
    const ns = line('guide', twoFive).notes;
    const g7 = ns.filter((n) => n.chord === 'G7').map((n) => n.name);
    for (const nm of g7) expect(['B', 'F']).toContain(nm);
  });
  it('arpeggios use only chord tones', () => {
    for (const n of line('arp').notes) expect(chordPitchClasses(parseChord(n.chord)!)).toContain(mod(n.midi, 12));
  });
  it('approach notes are a half step from the next note, which is a chord tone', () => {
    const ns = line('approach', blues, 'tenor', 4).notes;
    const approaches = ns.filter((n) => n.role === 'approach');
    expect(approaches.length).toBeGreaterThan(5);
    for (const a of approaches) {
      const nx = ns[ns.indexOf(a) + 1];
      expect(Math.abs(nx.midi - a.midi)).toBe(1);
      expect(chordPitchClasses(parseChord(nx.chord)!)).toContain(mod(nx.midi, 12));
    }
  });
  it('enclosures surround the target from both sides', () => {
    const ns = line('enclose', twoFive, 'trumpet', 2).notes;
    let found = 0;
    for (let i = 0; i + 2 < ns.length; i++) {
      const [a, b, c] = ns.slice(i, i + 3);
      if (a.dur === 0.5 && b.dur === 0.5 && b.t === a.t + 0.5 && c.t === b.t + 0.5) {
        found++;
        expect(Math.sign(a.midi - c.midi)).toBe(-Math.sign(b.midi - c.midi));
        expect(Math.min(Math.abs(a.midi - c.midi), Math.abs(b.midi - c.midi))).toBe(1);
      }
    }
    expect(found).toBeGreaterThan(3);
  });
  it('licks leave space between phrases', () => {
    const ln = line('licks', blues, 'tenor', 5);
    const busy = new Set(ln.notes.map((n) => n.bar));
    expect(busy.size).toBeLessThan(ln.bars.length);
    expect(ln.notes.length).toBeGreaterThan(10);
  });
  it('call and response: the line plays two bars, then leaves two bars for you', () => {
    const ln = line('guide', blues, 'tenor', 1, true);
    expect(ln.respond.slice(0, 8)).toEqual([false, false, true, true, false, false, true, true]);
    for (const n of ln.notes) {
      expect(ln.respond[n.bar]).toBe(false);
      const firstResp = ln.bars.find((b, i) => i > n.bar && ln.respond[i]);
      if (firstResp) expect(n.t + n.dur).toBeLessThanOrEqual(firstResp.t + 1e-9);
    }
  });
  it('free: no line, one rule per chorus; with call and response the calls are licks', () => {
    const ln = line('free');
    expect(ln.notes).toEqual([]);
    expect(ln.rule?.text).toBeTruthy();
    expect(line('free', blues, 'tenor', 1, true).notes.length).toBeGreaterThan(0);
  });
  it('bass lines sit in the bass range', () => {
    const ns = line('guide', blues, 'bass').notes;
    expect(Math.max(...ns.map((n) => n.midi))).toBeLessThan(55);
  });
  it('the same seed gives the same line', () => {
    expect(line('licks', blues, 'alto', 9)).toEqual(line('licks', blues, 'alto', 9));
  });
});

describe('licks', () => {
  const chordFor = { dom: 'G7', min: 'Dm7', maj: 'C^7', hdim: 'Dh7' } as const;
  it('on-beat notes are chord or scale tones; chromatic notes only off the beat', () => {
    for (const l of LICKS) {
      const syms = l.kind === 'iiV' ? ['Dm7', 'G7', 'C^7'] : l.kind === 'iiVmin' ? ['Dh7', 'G7b9', 'C-7'] : [chordFor[l.kind]];
      for (const [t, , s, ref] of l.notes) {
        const c = parseChord(syms[ref])!;
        const next = parseChord(syms[ref + 1] ?? '') ?? null;
        const root = pitchClass(parseChord(syms[0])!.root) + (ref ? 5 : 0);
        const p = mod(root + s, 12);
        const scale = suggestScales(c, next)[0].scale.steps.map((x) => mod(pitchClass(c.root) + x, 12));
        if (Number.isInteger(t)) expect(scale, `${l.id} beat ${t}`).toContain(p);
      }
    }
  });
});

describe('spelling', () => {
  it('passing notes are spelled toward their target, without E#, B#, Cb or Fb', () => {
    for (let seed = 1; seed < 8; seed++)
      for (const step of ['approach', 'enclose'] as StepId[])
        for (const n of line(step, blues, 'tenor', seed).notes) {
          expect(n.name, `${step} ${seed}`).not.toMatch(/^(E#|B#|Cb|Fb)$|##|bb/);
          expect(mod(pitchClass(n.name), 12)).toBe(mod(n.midi, 12));
        }
  });
});

import { writtenLine, staffStep } from './written';
import { writtenOffset } from './learners';
describe('written parts', () => {
  it('tenor reads a major ninth up, alto a major sixth, bari a sixth plus an octave, bass an octave up', () => {
    const ln = line('roots');
    const first = ln.notes[0]; // concert F
    const tenor = writtenLine(ln, LEARNERS.tenor);
    expect(tenor.notes[0]).toMatchObject({ wName: 'G', wMidi: first.midi + 14 });
    expect(tenor.key).toBe('G');
    expect(tenor.chords[0].sym).toBe('G7');
    const alto = writtenLine(line('roots', blues, 'alto'), LEARNERS.alto);
    expect(alto.notes[0]).toMatchObject({ wName: 'D', wMidi: alto.notes[0].midi + 9 });
    expect(alto.chords[0].sym).toBe('D7');
    const bass = writtenLine(line('roots', blues, 'bass'), LEARNERS.bass);
    expect(bass.notes[0].wMidi - bass.notes[0].midi).toBe(12);
    expect(bass.chords[0].sym).toBe('F7');
  });
  it('every sax reads the same written range, low B♭3 to palm-key F6', () => {
    for (const id of ['alto', 'tenor', 'soprano', 'bari'] as const) {
      const l = LEARNERS[id], off = writtenOffset(l);
      expect([l.range[0] + off, l.range[1] + off], id).toEqual([58, 89]);
    }
  });
  it('staff steps follow the spelling, not just the pitch', () => {
    expect(staffStep('C', 60).step).toBe(28);
    expect(staffStep('B#', 60).step).toBe(27);
    expect(staffStep('Cb', 71).step).toBe(35);
    expect(staffStep('E', 64)).toEqual({ step: 30, acc: 0 });
  });
});

import { keyScale } from './lines';
import { checkRule } from './score';
describe('scales step', () => {
  const sc = (step: StepId, song: typeof blues, scale: 'chord' | 'blues' | 'minPent' | 'majPent', seed = 1, learnerId = 'tenor') =>
    soloLine(song, unroll(song), { step, learner: learnerId, seed, scale });
  it('spells key scales readably', () => {
    expect(keyScale('F', 'blues').names).toEqual(['F', 'Ab', 'Bb', 'B', 'C', 'Eb']);
    expect(keyScale('Bb', 'blues').names).toEqual(['Bb', 'Db', 'Eb', 'E', 'F', 'Ab']);
    expect(keyScale('F#', 'blues').names).toEqual(['F#', 'A', 'B', 'C', 'C#', 'E']);
    expect(keyScale('C-', 'majPent').names).toEqual(['Eb', 'F', 'G', 'Bb', 'C']);
    expect(keyScale('F', 'majPent').names).toEqual(['F', 'G', 'A', 'C', 'D']);
  });
  it('key-scale runs stay in the scale, step through it, and land on chord tones', () => {
    for (const choice of ['blues', 'minPent', 'majPent'] as const)
      for (const seed of [1, 2, 3])
        for (const l of ['tenor', 'alto', 'bass', 'trombone']) {
          const ln = sc('scales', blues, choice, seed, l);
          const pcs = keyScale('F', choice).pcs;
          const names = keyScale('F', choice).names;
          for (const n of ln.notes) {
            expect(pcs).toContain(mod(n.midi, 12));
            expect(names).toContain(n.name);
          }
          for (const c of ln.chords) {
            const first = ln.notes.find((n) => Math.abs(n.t - c.t) < 1e-9);
            if (!first) continue; // resting
            const tones = chordPitchClasses(parseChord(c.sym)!).filter((pc) => pcs.includes(pc));
            if (tones.length) expect(tones, `${choice} ${c.sym}`).toContain(mod(first.midi, 12));
          }
          // within a chord, consecutive notes are scale neighbours: no leap bigger than a 4th
          for (let i = 1; i < ln.notes.length; i++)
            if (ln.notes[i].chord === ln.notes[i - 1].chord && ln.notes[i].dur === 0.5) expect(Math.abs(ln.notes[i].midi - ln.notes[i - 1].midi)).toBeLessThanOrEqual(5);
        }
  });
  it('per-chord runs use each chord’s scale, and the strip lists it', () => {
    const ln = sc('scales', twoFive, 'chord');
    for (const n of ln.notes) expect(ln.scales.find((s) => n.t >= s.t && n.t < s.t + s.dur)!.pcs).toContain(mod(n.midi, 12));
    expect(ln.scales.find((s) => s.sym === 'A7')!.name).toMatch(/Phrygian dominant/); // A7 going to Dm7
    expect(ln.scales[0]).toMatchObject({ sym: 'Dm7', name: 'Dorian', names: ['D', 'E', 'F', 'G', 'A', 'B', 'C'] });
    expect(ln.scales[1]).toMatchObject({ sym: 'G7', name: 'Mixolydian' });
  });
  it('leaves a breath at the end of each four-bar phrase', () => {
    const ln = sc('scales', blues, 'blues');
    for (const b of [3, 7, 11]) expect(ln.notes.filter((n) => n.bar === b).map((n) => n.dur)).toEqual([2]);
  });
  it('judges the scale rules', () => {
    let ln = sc('free', blues, 'chord', 1);
    let seed = 1;
    while (ln.rule?.id !== 'bluesOnly') ln = sc('free', blues, 'chord', ++seed);
    expect(ln.scales[0].name).toBe('Blues scale');
    const play = (midis: number[]) => midis.map((m, i) => ({ on: i, off: i + 0.9, midi: m, cents: 0 }));
    expect(checkRule(ln, play([65, 68, 70, 71, 72, 75, 77])).ok).toBe(true); // F blues
    expect(checkRule(ln, play([65, 67, 69, 71, 73, 74, 76])).ok).toBe(false);
    seed = 1;
    while (ln.rule?.id !== 'pent') ln = sc('free', blues, 'chord', ++seed);
    expect(ln.scales.find((s) => s.sym === 'Cm7')!.name).toBe('Minor pentatonic');
    expect(ln.scales[0].names).toEqual(['F', 'G', 'A', 'C', 'D']);
  });
});

import { learnerFor } from './learners';
it('keeps the solo learner on the chart instrument', () => {
  expect(learnerFor('Eb', 'tenor')).toBe('alto');
  expect(learnerFor('Eb', 'bari')).toBe('bari');
  expect(learnerFor('C', 'bass')).toBe('bass');
  expect(learnerFor('Bb', 'alto')).toBe('tenor');
  expect(learnerFor('F', 'trumpet')).toBe('trumpet');
});
