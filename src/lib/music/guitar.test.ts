import { describe, expect, it } from 'vitest';
import { guitarShapes, TUNING } from './guitar';
import { chordPitchClasses, parseChord } from './chord';
import { pitchClass } from './notes';

describe('guitar shapes', () => {
  it.each(['C', 'G7', 'Dm7', 'Bbmaj7', 'F#m7b5', 'E7#9', 'Ab13', 'Cdim7', 'D7alt', 'Am6', 'C/E', 'Gsus4', 'Ebm(maj7)'])('%s has playable shapes', (sym) => {
    const c = parseChord(sym)!;
    const shapes = guitarShapes(c);
    expect(shapes.length).toBeGreaterThan(0);
    for (const s of shapes) {
      const notes = s.frets.map((f, i) => (f === null ? null : TUNING[i] + f)).filter((x): x is number => x !== null);
      expect(Math.min(...notes) % 12).toBe(pitchClass(c.bass ?? c.root));
      const allowed = new Set([...chordPitchClasses(c), pitchClass(c.bass ?? c.root)]);
      expect(notes.every((n) => allowed.has(n % 12))).toBe(true);
      const pressed = s.frets.filter((f): f is number => f !== null && f > 0);
      if (pressed.length) expect(Math.max(...pressed) - Math.min(...pressed)).toBeLessThanOrEqual(3);
    }
  });
  it('finds the open C shape', () => {
    expect(guitarShapes(parseChord('C')!).map((s) => s.frets.join(','))).toContain(',3,2,0,1,0');
  });
});
