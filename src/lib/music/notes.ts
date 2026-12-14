// Pitch spelling: a note name is a letter A-G plus accidentals ("b", "#", "bb", "##").

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

export interface Spelled {
  letter: number; // index into LETTERS
  acc: number; // -2..2
}

export function parseNote(name: string): Spelled | null {
  const m = /^([A-Ga-g])(bb|##|b|#|♭|♯|x)?$/.exec(name.trim());
  if (!m) return null;
  const letter = LETTERS.indexOf(m[1].toUpperCase() as (typeof LETTERS)[number]);
  const a = m[2] ?? '';
  const acc = a === 'b' || a === '♭' ? -1 : a === '#' || a === '♯' ? 1 : a === 'bb' ? -2 : a === '##' || a === 'x' ? 2 : 0;
  return { letter, acc };
}

export function noteName(s: Spelled): string {
  const acc = s.acc === -1 ? 'b' : s.acc === 1 ? '#' : s.acc === -2 ? 'bb' : s.acc === 2 ? '##' : '';
  return LETTERS[s.letter] + acc;
}

export const mod = (n: number, m: number) => ((n % m) + m) % m;

export function pc(s: Spelled): number {
  return mod(LETTER_PC[s.letter] + s.acc, 12);
}

export function pitchClass(name: string): number {
  const s = parseNote(name);
  if (!s) throw new Error(`Bad note name: ${name}`);
  return pc(s);
}

/** Shift a spelled note by `letters` letter steps and `semis` semitones, keeping diatonic spelling. */
export function shiftSpelled(s: Spelled, letters: number, semis: number): Spelled {
  const letter = mod(s.letter + letters, 7);
  const target = mod(pc(s) + semis, 12);
  let acc = mod(target - LETTER_PC[letter] + 6, 12) - 6; // -6..5
  return { letter, acc };
}

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function pcName(p: number, preferFlats: boolean): string {
  return (preferFlats ? FLAT_NAMES : SHARP_NAMES)[mod(p, 12)];
}

// Preferred spelling of each major / minor key tonic (fewest accidentals; 6-accidental keys use flats).
const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

export interface Key {
  tonic: string; // e.g. "Bb"
  minor: boolean;
}

/** Parse "Bb", "Bb-", "Bbm", "F#-". */
export function parseKey(k: string): Key {
  const m = /^([A-G](?:b|#)?)(-|m|min)?$/.exec(k.trim());
  if (!m) return { tonic: 'C', minor: false };
  return { tonic: m[1], minor: !!m[2] };
}

export function keyString(k: Key): string {
  return k.tonic + (k.minor ? '-' : '');
}

export function preferredTonic(p: number, minor: boolean): string {
  return (minor ? MINOR_KEYS : MAJOR_KEYS)[mod(p, 12)];
}

/** Number of sharps (positive) or flats (negative) in the key signature. */
export function keySignature(k: Key): number {
  const s = parseNote(k.tonic)!;
  // position on the circle of fifths for the major key with this tonic
  const major = k.minor ? shiftSpelled(s, 2, 3) : s; // relative major
  const fifths: Record<string, number> = {
    Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
  };
  return fifths[noteName(major)] ?? 0;
}

export function keyPrefersFlats(k: Key): boolean {
  const sig = keySignature(k);
  return sig < 0;
}

export const NOTE_NAMES_SHARP = SHARP_NAMES;
export const NOTE_NAMES_FLAT = FLAT_NAMES;

export function midiToFreq(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}
