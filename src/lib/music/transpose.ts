import { chordText, parseChord } from './chord';
import {
  keyPrefersFlats,
  keyString,
  mod,
  noteName,
  parseKey,
  parseNote,
  pc,
  pcName,
  preferredTonic,
  shiftSpelled,
  type Key,
} from './notes';
import type { Song } from './song';

/** Concert-pitch offset to written pitch for transposing instruments (semitones up, letter steps up). */
export const INSTRUMENTS = {
  C: { semis: 0, letters: 0, label: 'C (concert)' },
  Bb: { semis: 2, letters: 1, label: 'B♭ (trumpet, tenor sax, clarinet)' },
  Eb: { semis: 9, letters: 5, label: 'E♭ (alto & baritone sax)' },
  F: { semis: 7, letters: 4, label: 'F (horn)' },
} as const;
export type Instrument = keyof typeof INSTRUMENTS;

export interface Shift {
  semis: number;
  letters: number;
}

/** The letter/semitone shift that moves key `from` to key `to`, choosing the best spelling of the target. */
export function keyShift(from: string, semis: number, tonicChoice?: string): { shift: Shift; key: string } {
  const k = parseKey(from);
  const fromPc = pc(parseNote(k.tonic)!);
  const tonic = tonicChoice ?? preferredTonic(fromPc + semis, k.minor);
  const a = parseNote(k.tonic)!;
  const b = parseNote(tonic)!;
  const letters = mod(b.letter - a.letter, 7);
  return { shift: { semis: mod(semis, 12), letters }, key: keyString({ tonic, minor: k.minor }) };
}

/** Respell a note shifted diatonically; fall back to the key's accidental preference if it would need a double accidental. */
export function shiftNote(name: string, shift: Shift, target: Key): string {
  const s = parseNote(name);
  if (!s) return name;
  const out = shiftSpelled(s, shift.letters, shift.semis);
  if (Math.abs(out.acc) > 1 || noteName(out) === 'Cb' || noteName(out) === 'Fb' || noteName(out) === 'E#' || noteName(out) === 'B#') {
    // Cb/Fb/E#/B# only make sense in extreme keys; keep them when the key itself uses them.
    const flats = keyPrefersFlats(target);
    const tonic = target.tonic;
    const extreme = ['Gb', 'Cb', 'F#', 'C#', 'Eb-', 'D#-', 'G#-', 'Ab-'].includes(tonic + (target.minor ? '-' : ''));
    if (Math.abs(out.acc) > 1 || !extreme) return pcName(pc(out), flats);
  }
  return noteName(out);
}

export function transposeChord(sym: string, shift: Shift, target: Key): string {
  const c = parseChord(sym);
  if (!c) return sym;
  c.root = shiftNote(c.root, shift, target);
  if (c.bass) c.bass = shiftNote(c.bass, shift, target);
  return chordText(c);
}

/** Transpose a whole song by semitones (positive = up). Returns a new song with the respelled key. */
export function transposeSong(song: Song, semis: number, tonicChoice?: string): Song {
  if (mod(semis, 12) === 0 && !tonicChoice) return song;
  const { shift, key } = keyShift(song.key, semis, tonicChoice);
  const target = parseKey(key);
  return {
    ...song,
    key,
    measures: song.measures.map((m) => ({
      ...m,
      chords: m.chords.map((c) => (c ? transposeChord(c, shift, target) : c)),
    })),
  };
}

/** Transpose to a named key ("F#", "Gb"); the spelling of that name is kept. */
export function transposeToKey(song: Song, key: string): Song {
  const tonic = parseKey(key).tonic;
  return transposeSong(song, semitonesBetween(song.key, key), tonic);
}

/** Written-pitch view for a transposing instrument. */
export function forInstrument(song: Song, inst: Instrument): Song {
  return transposeSong(song, INSTRUMENTS[inst].semis);
}

export function semitonesBetween(fromKey: string, toKey: string): number {
  return mod(pc(parseNote(parseKey(toKey).tonic)!) - pc(parseNote(parseKey(fromKey).tonic)!), 12);
}
