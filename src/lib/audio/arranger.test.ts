import { describe, expect, it } from 'vitest';
import { arrangeChorus, newState } from './arranger';
import { STYLE_LIST, getStyle } from './styles';
import { parseChartText } from '../music/chartText';
import { unroll } from '../music/song';
import { chordPitchClasses, parseChord } from '../music/chord';
import { mod, pitchClass } from '../music/notes';

const blues = parseChartText(`Key: F
| F7 | Bb7 | F7 | Cm7 F7 |
| Bb7 | Bdim7 | F7 | Am7 D7 |
| Gm7 | C7 | F7 D7 | Gm7 C7 |]`).song;

function run(styleId: string, seed = 3, song = blues) {
  const style = getStyle(styleId);
  return arrangeChorus({ song, order: unroll(song), style, tempo: style.tempo, chorus: 0, final: true }, newState(seed));
}

describe('style data', () => {
  it('loads all eight styles', () => {
    expect(STYLE_LIST.map((s) => s.id)).toEqual([
      'medium-swing', 'up-tempo-swing', 'ballad', 'bossa-nova', 'latin-samba', 'jazz-waltz', 'funk', 'even-8ths',
    ]);
  });
  it('every drum lane string is grid * bars long', () => {
    for (const s of STYLE_LIST) {
      const n = s.drums.grid * (s.drums.bars ?? 1);
      for (const g of s.drums.grooves) for (const [k, v] of Object.entries(g)) if (k !== 'w') expect((v as string).length, `${s.id} ${k}`).toBe(n);
      for (const g of s.drums.fills) for (const [k, v] of Object.entries(g)) if (k !== 'w') expect((v as string).length, `${s.id} fill ${k}`).toBe(s.drums.grid);
    }
  });
  it.each(STYLE_LIST.map((s) => s.id))('%s produces all three instruments in time order', (id) => {
    const a = run(id);
    const insts = new Set(a.events.map((e) => e.inst));
    expect([...insts].sort()).toEqual(['bass', 'drums', 'piano']);
    for (let i = 1; i < a.events.length; i++) expect(a.events[i].t).toBeGreaterThanOrEqual(a.events[i - 1].t);
    expect(a.events.every((e) => e.t >= 0 && e.t < a.length + 0.5)).toBe(true);
    expect(a.events.every((e) => e.vel > 0 && e.vel <= 1)).toBe(true);
  });
});

describe('walking bass', () => {
  const a = run('medium-swing', 11);
  const bass = a.events.filter((e) => e.inst === 'bass' && e.vel > 0.5);
  const at = (t: number) => bass.find((e) => Math.abs(e.t - t) < 0.02);
  it('plays one note per beat', () => {
    expect(bass.length).toBe(48);
  });
  it('stays in the bass register', () => {
    expect(bass.every((e) => e.note >= 28 && e.note <= 52)).toBe(true);
  });
  it('lands on the root when the chord changes', () => {
    for (const s of a.segments.filter((s) => !s.continued)) {
      expect(mod(at(s.t)!.note, 12), `${s.chord} at ${s.t}`).toBe(pitchClass(parseChord(s.chord)!.root));
    }
  });
  it('approaches the next chord by half step, step, or fifth', () => {
    for (let i = 0; i < a.segments.length - 1; i++) {
      const s = a.segments[i];
      if (s.dur < 2) continue;
      const before = at(s.t + s.dur - 1)!.note;
      const target = at(s.t + s.dur)!.note;
      const d = Math.abs(before - target);
      expect([1, 2, 5, 7]).toContain(d);
    }
  });
  it('mostly uses chord tones on beat 3 and never repeats a pitch on consecutive beats', () => {
    for (let i = 1; i < bass.length; i++) expect(bass[i].note).not.toBe(bass[i - 1].note);
    let tones = 0;
    let total = 0;
    for (const bar of a.bars) {
      const s = a.segments.find((x) => x.t <= bar.t + 2 && bar.t + 2 < x.t + x.dur)!;
      if (s.t === bar.t + 2 || s.t + s.dur - 1 === bar.t + 2) continue; // chord change or approach beat
      total++;
      if (chordPitchClasses(parseChord(s.chord)!).includes(mod(at(bar.t + 2)!.note, 12))) tones++;
    }
    expect(total).toBeGreaterThan(4);
    expect(tones / total).toBeGreaterThanOrEqual(0.6);
  });
  it('is deterministic for a seed and varies between seeds', () => {
    const notes = (seed: number) => run('medium-swing', seed).events.filter((e) => e.inst === 'bass').map((e) => e.note);
    expect(notes(11)).toEqual(notes(11));
    expect(notes(11)).not.toEqual(notes(12));
  });
});

describe('piano comping', () => {
  it('voices every chord change with its guide tones', () => {
    const a = run('medium-swing', 5);
    const piano = a.events.filter((e) => e.inst === 'piano');
    for (const s of a.segments.filter((x) => !x.continued)) {
      const c = parseChord(s.chord)!;
      const pcs = chordPitchClasses(c);
      // notes sounding from just before the change (anticipation) through the segment
      const notes = piano.filter((e) => e.t >= s.t - 0.6 && e.t < s.t + s.dur).map((e) => mod(e.note, 12));
      expect(notes, s.chord).toContain(pcs[1]);
    }
  });
  it('comping rhythm differs by style', () => {
    const onsets = (id: string) => new Set(run(id).events.filter((e) => e.inst === 'piano').map((e) => Math.round((e.t % 1) * 100)));
    expect(onsets('funk')).not.toEqual(onsets('ballad'));
  });
});

describe('drums', () => {
  it('plays a fill before the end of the chorus and a swung ride', () => {
    const a = run('medium-swing', 2);
    const ride = a.events.filter((e) => e.voice === 'ride');
    const offbeats = ride.map((e) => e.t % 1).filter((f) => f > 0.4 && f < 0.95); // ignore humanized downbeats
    expect(offbeats.filter((f) => !(f > 0.55 && f < 0.75))).toEqual([]);
    const last = a.bars[a.bars.length - 1];
    const lastBar = a.events.filter((e) => e.inst === 'drums' && e.t >= last.t);
    expect(lastBar.some((e) => e.voice === 'snare' || e.voice === 'tom')).toBe(true);
  });
  it('handles 3/4 for the waltz', () => {
    const waltz = parseChartText('Time: 3/4\n| Dm7 | G7 | Cmaj7 | Cmaj7 |]').song;
    const a = run('jazz-waltz', 1, waltz);
    expect(a.length).toBe(12);
    expect(a.events.filter((e) => e.inst === 'bass' && e.vel > 0.5).length).toBe(12);
  });
});

describe('brushes', () => {
  it('ballad plays the snare lane as brush taps; swing keeps sticks', () => {
    const voices = (id: string) => new Set(run(id).events.filter((e) => e.inst === 'drums').map((e) => e.voice));
    expect(voices('ballad').has('brushTap')).toBe(true);
    expect(voices('ballad').has('snare')).toBe(false);
    expect(voices('medium-swing').has('brushTap')).toBe(false);
  });
});

describe('swing feel control', () => {
  const offbeats = (adjust: number) => {
    const style = getStyle('medium-swing');
    const a = arrangeChorus({ song: blues, order: unroll(blues), style, tempo: style.tempo, chorus: 0, final: true, swingAdjust: adjust }, newState(3));
    const rides = a.events.filter((e) => e.voice === 'ride').map((e) => e.t - Math.floor(e.t)).filter((f) => f > 0.4 && f < 0.95);
    return rides.reduce((x, y) => x + y, 0) / rides.length;
  };
  it('moves swung 8ths later for heavier and earlier for straighter feel', () => {
    expect(offbeats(0.06)).toBeGreaterThan(offbeats(0));
    expect(offbeats(-0.2)).toBeLessThan(offbeats(0));
    expect(offbeats(-0.2)).toBeCloseTo(0.5, 2);
    expect(offbeats(0.2)).toBeCloseTo(0.7, 2); // clamped
  });
});
