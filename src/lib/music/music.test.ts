import { describe, expect, it } from 'vitest';
import { chordPitchClasses, displayString, intervals, normalizeChord, parseChord, parseQuality, qualityText } from './chord';
import { parseChartText, toChartText } from './chartText';
import { exportIreal, importIreal, decodeMusic, parseIrealMusic, scramble, songToIrealMusic, encodeMusic } from './ireal';
import { resolveSlots, unroll } from './song';
import { forInstrument, transposeChord, transposeSong, transposeToKey, keyShift } from './transpose';
import { parseKey } from './notes';
import { candidates, movement, voiceLead } from './voicing';
import { spellScale, SCALES, suggestFor } from './scales';

describe('chord symbols', () => {
  const cases: [string, string][] = [
    ['C', 'C'],
    ['Cmaj7', 'Cmaj7'],
    ['C^7', 'Cmaj7'],
    ['CΔ7', 'Cmaj7'],
    ['D-7', 'Dm7'],
    ['Dmin7', 'Dm7'],
    ['Bh7', 'Bm7b5'],
    ['Bø', 'Bm7b5'],
    ['B-7b5', 'Bm7b5'],
    ['Co7', 'Cdim7'],
    ['Co^7', 'CmMaj7b5'],
    ['C°', 'Cdim'],
    ['G7b9', 'G7b9'],
    ['G7(b9,13)', 'G13b9'],
    ['G7#9b13', 'G7#9b13'],
    ['G7alt', 'G7alt'],
    ['Eb-^7', 'EbmMaj7'],
    ['F69', 'F69'],
    ['F6/9', 'F69'],
    ['C7sus', 'C7sus4'],
    ['C9sus4', 'C9sus4'],
    ['C+', 'Caug'],
    ['C+7', 'C7#5'],
    ['C^7#11', 'Cmaj7#11'],
    ['Bb13#11', 'Bb13#11'],
    ['C-6', 'Cm6'],
    ['C/E', 'C/E'],
    ['D-7/G', 'Dm7/G'],
    ['F#m11', 'F#m11'],
    ['Cadd9', 'Cadd9'],
    ['C5', 'C5'],
  ];
  it.each(cases)('normalizes %s -> %s', (input, out) => {
    expect(normalizeChord(input)).toBe(out);
  });
  it('rejects garbage', () => {
    expect(parseChord('H7')).toBeNull();
    expect(parseChord('Cxyz')).toBeNull();
  });
  it('round-trips canonical text', () => {
    for (const [input] of cases) {
      const c = parseChord(input);
      if (!c) continue;
      const t = qualityText(c.q);
      expect(parseQuality(t)).toEqual(c.q);
    }
  });
  it('computes pitch content', () => {
    expect(intervals(parseQuality('7')!)).toEqual([0, 4, 7, 10]);
    expect(intervals(parseQuality('m7b5')!)).toEqual([0, 3, 6, 10]);
    expect(intervals(parseQuality('13')!)).toEqual([0, 4, 7, 10, 14, 21]);
    expect(intervals(parseQuality('7alt')!)).toEqual([0, 4, 10, 13, 15, 18, 20]);
    expect(chordPitchClasses(parseChord('Bbmaj7')!)).toEqual([10, 2, 5, 9]);
  });
  it('typesets with jazz symbols', () => {
    expect(displayString(parseChord('Bbmaj7')!)).toBe('B♭△7');
    expect(displayString(parseChord('D-7')!)).toBe('D−7');
    expect(displayString(parseChord('Bm7b5')!)).toBe('Bø');
    expect(displayString(parseChord('G7b9#11')!)).toBe('G7♭9♯11');
    expect(displayString(parseChord('C+7')!)).toBe('C+7');
    expect(displayString(parseChord('F#7/A#')!)).toBe('F♯7/A♯');
  });
});

describe('chart text parser', () => {
  const text = `Title: Test Blues
Style: medium-swing
Key: F
Tempo: 140

[A] |: F7 | Bb7 | F7 | Cm7 F7 |
Bb7 | Bdim7 | F7 | Am7 D7 |
1. Gm7 | C7 :| 2. Gm7 C7 | F7 . . C7 |]
`;
  it('parses header and measures', () => {
    const { song, errors } = parseChartText(text);
    expect(errors).toEqual([]);
    expect(song.title).toBe('Test Blues');
    expect(song.tempo).toBe(140);
    expect(song.measures.length).toBe(12);
    expect(song.measures[0]).toMatchObject({ section: 'A', barStart: '|:', chords: ['F7', null, null, null] });
    expect(song.measures[3].chords).toEqual(['Cm7', null, 'F7', null]);
    expect(song.measures[8]).toMatchObject({ ending: 1 });
    expect(song.measures[9]).toMatchObject({ barEnd: ':|' });
    expect(song.measures[10]).toMatchObject({ ending: 2 });
    expect(song.measures[11].chords).toEqual(['F7', null, null, 'C7']);
    expect(song.measures[11].barEnd).toBe('|]');
  });
  it('spreads three chords 2+1+1 and handles 3/4', () => {
    const { song } = parseChartText('| C Am7 G7 | 3/4 F G | Dm |');
    expect(song.measures[0].chords).toEqual(['C', null, 'Am7', 'G7']);
    expect(song.measures[1].chords).toEqual(['F', null, 'G']);
    expect(song.measures[1].timeSig).toBe('3/4');
    expect(song.measures[2].chords).toEqual(['Dm', null, null]);
  });
  it('reports bad chords', () => {
    const { errors } = parseChartText('| C | Hx7 |');
    expect(errors.map((e) => e.token)).toEqual(['Hx7']);
  });
  it('round-trips through text', () => {
    const a = parseChartText(text).song;
    const b = parseChartText(toChartText(a)).song;
    expect(b.measures).toEqual(a.measures);
    expect(b.title).toBe(a.title);
  });
  it('supports simile, N.C., marks and text', () => {
    const { song } = parseChartText('| @segno C7 | % | N.C. | "D.S. al Coda" @coda F |');
    expect(song.measures[0].segno).toBe(true);
    expect(song.measures[1].simile).toBe(true);
    expect(song.measures[2].nc).toBe(true);
    expect(song.measures[3]).toMatchObject({ text: 'D.S. al Coda', coda: true });
    expect(resolveSlots(song)[1]).toEqual(['C7', 'C7', 'C7', 'C7']);
  });
});

describe('form unrolling', () => {
  it('takes repeats with first and second endings', () => {
    const { song } = parseChartText('|: A | B | 1. C :| 2. D | E |]');
    const names = unroll(song).map((i) => song.measures[i].chords[0]);
    expect(names).toEqual(['A', 'B', 'C', 'A', 'B', 'D', 'E']);
  });
  it('plays D.S. al Coda only on the final chorus', () => {
    const { song } = parseChartText('| A | @segno B | @coda C | D "D.S. al Coda" | @coda E | F |]');
    const name = (ix: number[]) => ix.map((i) => song.measures[i].chords[0]);
    expect(name(unroll(song, false))).toEqual(['A', 'B', 'C', 'D']);
    expect(name(unroll(song, true))).toEqual(['A', 'B', 'C', 'D', 'B', 'C', 'E', 'F']);
  });
  it('honors three endings', () => {
    const { song } = parseChartText('|: A | 1. B :| 2. C :| 3. D |]');
    expect(unroll(song).map((i) => song.measures[i].chords[0])).toEqual(['A', 'B', 'A', 'C', 'A', 'D']);
  });
});

describe('transposition', () => {
  const k = (s: string) => parseKey(s);
  it('spells diatonically', () => {
    const { shift } = keyShift('C', 4); // C -> E
    expect(transposeChord('Ab7', shift, k('E'))).toBe('C7');
    expect(transposeChord('Bb7', shift, k('E'))).toBe('D7');
    expect(transposeChord('F#m7b5', shift, k('E'))).toBe('A#m7b5');
    expect(transposeChord('Dm7/G', shift, k('E'))).toBe('F#m7/B');
  });
  it('chooses sensible keys', () => {
    expect(keyShift('C', 1).key).toBe('Db');
    expect(keyShift('C', 6).key).toBe('Gb');
    expect(keyShift('A-', 1).key).toBe('Bb-');
    expect(keyShift('A-', 9).key).toBe('F#-');
  });
  it('transposes a song and keeps chosen spelling', () => {
    const { song } = parseChartText('Key: F\n| F7 | Bb7 | C7 | Gm7 C7 |');
    const t = transposeToKey(song, 'F#');
    expect(t.key).toBe('F#');
    expect(t.measures.map((m) => m.chords[0])).toEqual(['F#7', 'B7', 'C#7', 'G#m7']);
    const g = transposeToKey(song, 'Gb');
    expect(g.measures.map((m) => m.chords[0])).toEqual(['Gb7', 'Cb7', 'Db7', 'Abm7']);
  });
  it('shows transposing-instrument parts', () => {
    const { song } = parseChartText('Key: C\n| Cmaj7 | Dm7 G7 |');
    expect(forInstrument(song, 'Bb').key).toBe('D');
    expect(forInstrument(song, 'Bb').measures[1].chords).toEqual(['Em7', null, 'A7', null]);
    expect(forInstrument(song, 'Eb').key).toBe('A');
    expect(forInstrument(song, 'F').key).toBe('G');
    expect(transposeSong(transposeSong(song, 5), 7).measures).toEqual(song.measures);
  });
});

describe('irealb interop', () => {
  it('scramble is an involution', () => {
    const s = 'abcdefghijklmnopqrstuvwxyz'.repeat(5);
    expect(scramble(scramble(s))).toBe(s);
    expect(scramble(s)).not.toBe(s);
  });
  it('decodes an independently encoded vector', () => {
    // Original progression, scrambled by a separate Python implementation of the format.
    const field = '1r34LbKcu77^D 7-7 A7E 7-B| 9b7#F 7#hC| 11#7G 7^D| 7 |A^E44T[As,hEBb-7 1-G|  sus7bA  11#9^bA|  G/7bE 1,  s| #F/7b9 Z ';
    expect(decodeMusic(field)).toBe(
      '[T44E-7 A7 |D^7 G7#11 |C#h7 F#7b9 |B-7 E7 |A^7 D^7/F# |Bb-7  Eb7/G  |Ab^9#11  Ab7sus  |G-11,  sEh,sA7b9 Z ',
    );
    const { measures } = parseIrealMusic(decodeMusic(field));
    expect(measures.length).toBe(8);
    expect(measures[0].chords).toEqual(['Em7', null, 'A7', null]);
    expect(measures[4].chords).toEqual(['Amaj7', null, 'Dmaj7/F#', null]);
    expect(measures[7].chords.filter(Boolean)).toEqual(['Gm11', 'Em7b5', 'A7b9']);
    expect(measures[7].barEnd).toBe('|]');
  });
  it('imports a full link with fields', () => {
    const rec = `Night Shift=Doe Jane==Ballad=C-==${encodeMusic('[T44C-7 F7 |D/Bb Bb^7 Z')}==0=0`;
    const r = importIreal('irealb://' + encodeURIComponent(rec));
    expect(r.songs.length).toBe(1);
    expect(r.songs[0]).toMatchObject({ title: 'Night Shift', composer: 'Jane Doe', key: 'C-', style: 'ballad' });
  });
  it('reads repeats, endings, sections, codas, simile', () => {
    const { measures } = parseIrealMusic('{*AT44C^7 |A-7 |N1D-7 G7 }N2D-7 G7 ][*BS Q C | x |r|   |n   Z');
    expect(measures[0]).toMatchObject({ section: 'A', barStart: '|:' });
    expect(measures[2]).toMatchObject({ ending: 1, barEnd: ':|' });
    expect(measures[3]).toMatchObject({ ending: 2, barEnd: '||' });
    expect(measures[4]).toMatchObject({ section: 'B', segno: true, coda: true });
    expect(measures[5].simile).toBe(true);
    expect(measures[6].chords).toEqual(measures[4].chords);
    expect(measures[8].nc).toBe(true);
  });
  it('round-trips export -> import', () => {
    const { song } = parseChartText(`Title: The Drill
Composer: Ada Lovelace
Style: bossa-nova
Key: Eb
Tempo: 160
[A] |: Ebmaj7 | Fm7 Bb7 | Gm7 C7b9 | 1. Fm7 Bb7 :| 2. Fm7 Bb7 | Ebmaj7 ||
[B] Abm7 Db7 | Gbmaj7 | Bm7b5 E7alt | @coda Am7 D7 . G7 |]`);
    const link = exportIreal([song]);
    expect(link.startsWith('irealb://')).toBe(true);
    const back = importIreal(link).songs[0];
    expect(back.title).toBe('The Drill');
    expect(back.composer).toBe('Ada Lovelace');
    expect(back.key).toBe('Eb');
    expect(back.tempo).toBe(160);
    expect(back.style).toBe('bossa-nova');
    expect(back.measures).toEqual(song.measures);
  });
  it('round-trips a playlist and degrades exotic qualities', () => {
    const a = parseChartText("Title: Ain't Over\n| C7b9b13#11 | Dm7 |]").song;
    const b = parseChartText('Title: Two\n| F | G |]').song;
    const r = importIreal(exportIreal([a, b], 'Drills'));
    expect(r.playlist).toBe('Drills');
    expect(r.songs.map((s) => s.title)).toEqual(["Ain't Over", 'Two']);
    expect(importIreal(`<a href="${exportIreal([a])}">x</a>`).songs[0].title).toBe("Ain't Over");
    expect(normalizeChord(r.songs[0].measures[0].chords[0]!)).toMatch(/^C7b9/);
    expect(songToIrealMusic(b)).toContain('T44');
  });
  it('imports old irealbook:// links', () => {
    const r = importIreal('irealbook://Song Title=LastName FirstName=Style=Ab=n=T44*A{C^7 |A-7 |D-9 |G7#5 }');
    expect(r.songs[0].measures.map((m) => m.chords[0])).toEqual(['Cmaj7', 'Am7', 'Dm9', 'G7#5']);
  });
});

describe('voice leading', () => {
  const C = (s: string) => parseChord(s)!;
  it('rootless voicings contain guide tones and no root', () => {
    for (const s of ['Dm7', 'G7', 'Cmaj7', 'F7', 'Bbmaj7', 'Ebm7', 'Ab13']) {
      const c = C(s);
      const pcs = chordPitchClasses(c);
      const third = pcs[1];
      const seventh = pcs[3];
      const v = voiceLead(c, null);
      const vp = v.map((n) => n % 12);
      expect(vp).toContain(third);
      expect(vp).toContain(seventh);
      expect(vp).not.toContain(pcs[0]);
    }
  });
  it('stays in register', () => {
    for (const s of ['C7', 'F#m7', 'Bmaj7', 'Ebm7b5', 'Gdim7', 'Aaug']) {
      for (const v of candidates(C(s))) {
        expect(v[0]).toBeGreaterThanOrEqual(48);
        expect(v[v.length - 1]).toBeLessThanOrEqual(77);
      }
    }
  });
  it('moves smoothly through ii-V-I in all keys', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']) {
      const semis = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'].indexOf(root);
      const { shift } = keyShift('C', semis);
      const prog = ['Dm7', 'G7', 'Cmaj7'].map((x) => C(transposeChord(x, shift, parseKey(root))));
      let prev: number[] | null = null;
      let total = 0;
      for (const c of prog) {
        const v = voiceLead(c, prev);
        if (prev) total += movement(prev, v);
        prev = v;
      }
      expect(total).toBeLessThanOrEqual(6);
    }
  });
  it('alternates A/B forms by step on a cycle of dominants', () => {
    let prev: number[] | null = null;
    for (const s of ['E7', 'A7', 'D7', 'G7', 'C7', 'F7']) {
      const v = voiceLead(C(s), prev);
      if (prev) expect(movement(prev, v)).toBeLessThanOrEqual(4);
      prev = v;
    }
  });
});

describe('scales', () => {
  it('spells modes with one letter per degree', () => {
    expect(spellScale('Bb', SCALES.dorian)).toEqual(['Bb', 'C', 'Db', 'Eb', 'F', 'G', 'Ab']);
    expect(spellScale('F#', SCALES.lydian)).toEqual(['F#', 'G#', 'A#', 'B#', 'C#', 'D#', 'E#']);
  });
  it('uses context for dominants', () => {
    expect(suggestFor('G7', 'Cm7')[0].scale.name).toMatch(/Phrygian dominant/);
    expect(suggestFor('G7', 'Cmaj7')[0].scale.name).toBe('Mixolydian');
    expect(suggestFor('G7alt')[0].scale.name).toBe('Altered');
  });
});

import { spellChordTone } from './chord';
describe('chord tone spelling for diagram labels', () => {
  const sp = (sym: string, pcs: number[]) => pcs.map((p) => spellChordTone(parseChord(sym)!, p)).join(' ');
  it('spells by chord degree, not by a fixed sharp/flat table', () => {
    expect(sp('C7', [0, 4, 7, 10])).toBe('C E G Bb');
    expect(sp('F#o7', [6, 9, 0, 3])).toBe('F# A C Eb');
    expect(sp('D7#9', [2, 6, 5, 0])).toBe('D F# E# C');
    expect(sp('A7b9', [9, 1, 4, 7, 10])).toBe('A C# E G Bb');
    expect(sp('Bbm7b5', [10, 1, 4, 8])).toBe('Bb Db Fb Ab');
    expect(sp('E7#11', [4, 8, 11, 2, 10])).toBe('E G# B D A#');
  });
});
