// Who is soloing: transposition, clef and comfortable range for each instrument.
import { INSTRUMENTS, type Instrument } from '../music/transpose';

export interface Learner {
  label: string;
  inst: Instrument; // chart transposition (C, Bb, Eb, F)
  octave: number; // extra octaves the part is written above concert pitch
  clef: 'treble' | 'bass';
  range: [number, number]; // practical concert range, midi
  lead: 'sax' | 'bass'; // demo voice that plays the line
}

export const LEARNERS = {
  alto: { label: 'Alto sax', inst: 'Eb', octave: 0, clef: 'treble', range: [49, 80], lead: 'sax' },
  tenor: { label: 'Tenor sax', inst: 'Bb', octave: 1, clef: 'treble', range: [44, 75], lead: 'sax' },
  soprano: { label: 'Soprano sax', inst: 'Bb', octave: 0, clef: 'treble', range: [56, 87], lead: 'sax' },
  bari: { label: 'Baritone sax', inst: 'Eb', octave: 1, clef: 'treble', range: [37, 68], lead: 'sax' },
  trumpet: { label: 'Trumpet', inst: 'Bb', octave: 0, clef: 'treble', range: [52, 82], lead: 'sax' },
  clarinet: { label: 'Clarinet', inst: 'Bb', octave: 0, clef: 'treble', range: [50, 84], lead: 'sax' },
  flute: { label: 'Flute', inst: 'C', octave: 0, clef: 'treble', range: [60, 91], lead: 'sax' },
  trombone: { label: 'Trombone', inst: 'C', octave: 0, clef: 'bass', range: [40, 70], lead: 'sax' },
  bass: { label: 'Bass', inst: 'C', octave: 1, clef: 'bass', range: [28, 55], lead: 'bass' },
  treble: { label: 'Other C instrument (treble clef)', inst: 'C', octave: 0, clef: 'treble', range: [55, 84], lead: 'sax' },
} satisfies Record<string, Learner>;

export type LearnerId = keyof typeof LEARNERS;

export const learner = (id: string): Learner => LEARNERS[id as LearnerId] ?? LEARNERS.tenor;

const USUAL: Partial<Record<Instrument, LearnerId>> = { C: 'treble', Bb: 'tenor', Eb: 'alto' };
/** The learner to use once the chart's instrument changes: keep the current one if it reads that part, else the usual player. F has no learner, so it keeps the current one. */
export const learnerFor = (inst: Instrument, current: string): string =>
  learner(current).inst === inst ? current : (USUAL[inst] ?? current);

/** Semitones from concert pitch to written pitch. */
export const writtenOffset = (l: Learner) => INSTRUMENTS[l.inst].semis + 12 * l.octave;

/** Where generated lines live: the comfortable middle of the range, plus a starting center. */
export function window(l: Learner): { lo: number; hi: number; center: number } {
  const lo = l.range[0] + 3;
  const hi = l.range[1] - 5;
  return { lo, hi, center: Math.round((lo + hi) / 2) - 1 };
}
