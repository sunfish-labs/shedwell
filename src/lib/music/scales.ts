import { chordPitchClasses, family, parseChord, type Chord } from './chord';
import { noteName, parseNote, pc, pcName, pitchClass, shiftSpelled } from './notes';

export interface ScaleDef {
  name: string;
  steps: number[]; // semitones from root
}

const S = (name: string, ...steps: number[]): ScaleDef => ({ name, steps });

export const SCALES = {
  ionian: S('Ionian (major)', 0, 2, 4, 5, 7, 9, 11),
  lydian: S('Lydian', 0, 2, 4, 6, 7, 9, 11),
  majPent: S('Major pentatonic', 0, 2, 4, 7, 9),
  dorian: S('Dorian', 0, 2, 3, 5, 7, 9, 10),
  aeolian: S('Aeolian (natural minor)', 0, 2, 3, 5, 7, 8, 10),
  minPent: S('Minor pentatonic', 0, 3, 5, 7, 10),
  melMinor: S('Melodic minor', 0, 2, 3, 5, 7, 9, 11),
  harmMinor: S('Harmonic minor', 0, 2, 3, 5, 7, 8, 11),
  locrian: S('Locrian', 0, 1, 3, 5, 6, 8, 10),
  locrian2: S('Locrian ♮2', 0, 2, 3, 5, 6, 8, 10),
  mixolydian: S('Mixolydian', 0, 2, 4, 5, 7, 9, 10),
  bebopDom: S('Bebop dominant', 0, 2, 4, 5, 7, 9, 10, 11),
  blues: S('Blues', 0, 3, 5, 6, 7, 10),
  lydianDom: S('Lydian dominant', 0, 2, 4, 6, 7, 9, 10),
  altered: S('Altered', 0, 1, 3, 4, 6, 8, 10),
  halfWhole: S('Half-whole diminished', 0, 1, 3, 4, 6, 7, 9, 10),
  wholeHalf: S('Whole-half diminished', 0, 2, 3, 5, 6, 8, 9, 11),
  phrygDom: S('Phrygian dominant (Mixolydian ♭9 ♭13)', 0, 1, 4, 5, 7, 8, 10),
  mixob6: S('Mixolydian ♭6', 0, 2, 4, 5, 7, 8, 10),
  wholeTone: S('Whole tone', 0, 2, 4, 6, 8, 10),
  lydianAug: S('Lydian augmented', 0, 2, 4, 6, 8, 9, 11),
  sus: S('Mixolydian (sus)', 0, 2, 4, 5, 7, 9, 10),
} satisfies Record<string, ScaleDef>;

export interface Suggestion {
  scale: ScaleDef;
  why: string;
}

/**
 * Scale choices for a chord, best first. `next` (the following chord) refines dominant choices:
 * a dominant resolving to a minor chord a fifth down suggests ♭9/♭13 colors.
 */
export function suggestScales(c: Chord, next?: Chord | null): Suggestion[] {
  const q = c.q;
  const has = (t: string) => q.tensions.includes(t as never);
  const fam = family(q);
  const resolvesToMinor =
    !!next && (pitchClass(c.root) - pitchClass(next.root) + 12) % 12 === 7 && ['min', 'minmaj', 'hdim'].includes(family(next.q));
  switch (fam) {
    case 'maj':
      if (q.fifth === '#') return [{ scale: SCALES.lydianAug, why: 'Raised 5th over a major 7th' }];
      if (has('#11')) return [{ scale: SCALES.lydian, why: 'Chord has ♯11' }, { scale: SCALES.ionian, why: 'Plain major sound' }];
      return [
        { scale: SCALES.ionian, why: 'Home major sound (avoid holding the 4th)' },
        { scale: SCALES.lydian, why: 'Brighter: ♯4 instead of 4' },
        { scale: SCALES.majPent, why: 'Safe, no avoid notes' },
      ];
    case 'min':
      if (q.seventh === '6') return [{ scale: SCALES.melMinor, why: 'Minor 6: major 6th and 7th' }, { scale: SCALES.dorian, why: 'Minor with major 6th' }];
      if (!q.seventh) return [{ scale: SCALES.dorian, why: 'Minor tonic or ii' }, { scale: SCALES.aeolian, why: 'Darker: ♭6' }, { scale: SCALES.minPent, why: 'Safe, bluesy' }];
      return [
        { scale: SCALES.dorian, why: 'Usual choice for minor 7 (ii chord)' },
        { scale: SCALES.aeolian, why: 'Darker, when the chord is vi or a minor tonic' },
        { scale: SCALES.minPent, why: 'Safe, bluesy' },
      ];
    case 'minmaj':
      return [{ scale: SCALES.melMinor, why: 'Minor with major 7th' }, { scale: SCALES.harmMinor, why: 'Darker: ♭6' }];
    case 'hdim':
      return [
        { scale: SCALES.locrian2, why: 'Natural 9 sounds smoother' },
        { scale: SCALES.locrian, why: 'Diatonic ii of a minor key' },
      ];
    case 'dim':
      return [{ scale: SCALES.wholeHalf, why: 'Symmetric scale built on the diminished chord' }];
    case 'aug':
      return [{ scale: SCALES.wholeTone, why: 'Augmented triad lives in the whole-tone scale' }];
    case 'sus':
      return [{ scale: SCALES.sus, why: 'Sus chord: treat the 4th as a chord tone' }, { scale: SCALES.dorian, why: 'Dorian a 5th above the root (ii/V sound)' }];
    case 'dom': {
      if (q.alt) return [{ scale: SCALES.altered, why: 'Altered dominant: ♭9 ♯9 ♯11 ♭13' }, { scale: SCALES.halfWhole, why: 'Diminished color with natural 5th' }];
      if (has('b9') && has('b13')) return [{ scale: SCALES.phrygDom, why: '♭9 and ♭13 in the chord' }, { scale: SCALES.altered, why: 'More tension' }];
      if (has('b9') && !has('#9') && resolvesToMinor) return [{ scale: SCALES.phrygDom, why: 'V7♭9 going to minor: harmonic minor from the i' }, { scale: SCALES.halfWhole, why: '♭9 with natural 13' }];
      if (has('b9') || has('#9')) return [{ scale: SCALES.halfWhole, why: '♭9/♯9 with natural 13' }, { scale: SCALES.altered, why: 'With ♭13 instead' }];
      if (has('#11') || q.fifth === 'b') return [{ scale: SCALES.lydianDom, why: '♯11 on a dominant' }, { scale: SCALES.wholeTone, why: 'If the 5th is also altered' }];
      if (has('b13') || q.fifth === '#') return [{ scale: SCALES.wholeTone, why: 'Raised 5th / ♭13' }, { scale: SCALES.mixob6, why: '♭13 with natural 9' }];
      if (resolvesToMinor)
        return [
          { scale: SCALES.phrygDom, why: 'V7 going to a minor chord: use ♭9 and ♭13' },
          { scale: SCALES.altered, why: 'Maximum tension before the resolution' },
          { scale: SCALES.mixolydian, why: 'Plain dominant sound' },
        ];
      return [
        { scale: SCALES.mixolydian, why: 'Plain dominant sound' },
        { scale: SCALES.bebopDom, why: 'Adds a passing major 7th for 8th-note lines' },
        { scale: SCALES.blues, why: 'Bluesy, especially in a blues form' },
        { scale: SCALES.lydianDom, why: 'Brighter ♯11 color (non-resolving dominants)' },
      ];
    }
  }
}

/** Spell a scale from a root, one letter per degree where possible. */
export function spellScale(root: string, scale: ScaleDef, preferFlats = root.includes('b') || root === 'F'): string[] {
  const s = parseNote(root);
  if (!s) return [];
  if (scale.steps.length === 7) {
    return scale.steps.map((st, i) => {
      const n = shiftSpelled(s, i, st);
      return Math.abs(n.acc) > 1 ? pcName(pc(n), preferFlats) : noteName(n);
    });
  }
  return scale.steps.map((st) => pcName(pc(s) + st, preferFlats));
}

/** Which scale degrees are chord tones (for highlighting). */
export function chordToneMask(c: Chord, scale: ScaleDef): boolean[] {
  const r = pitchClass(c.root);
  const tones = new Set(chordPitchClasses(c));
  return scale.steps.map((st) => tones.has((r + st) % 12));
}

export function suggestFor(sym: string, nextSym?: string | null): Suggestion[] {
  const c = parseChord(sym);
  if (!c) return [];
  return suggestScales(c, nextSym ? parseChord(nextSym) : null);
}
