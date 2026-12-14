// Original practice licks, written for Shedwell. Each note is [beat, length in beats, semitones, chord],
// where semitones count from the root of chord 0 (or chord 1 in two-chord licks, whose root is placed a
// fourth above chord 0's). On-beat notes are chord or scale tones; chromatic notes sit on off-beats.

export type LickNote = [t: number, dur: number, semis: number, ref: 0 | 1];
export type LickKind = 'dom' | 'min' | 'maj' | 'hdim' | 'iiV' | 'iiVmin';

export interface Lick {
  id: string;
  kind: LickKind;
  beats: number; // per chord
  notes: LickNote[];
}

const L = (id: string, kind: LickKind, beats: number, notes: [number, number, number, (0 | 1)?][]): Lick => ({
  id,
  kind,
  beats,
  notes: notes.map(([t, d, s, r]) => [t, d, s, r ?? 0]),
});

export const LICKS: Lick[] = [
  // dominant, one bar
  L('dom-up-and-back', 'dom', 4, [[0, 0.5, 4], [0.5, 0.5, 7], [1, 0.5, 10], [1.5, 0.5, 14], [2, 0.5, 10], [2.5, 0.5, 9], [3, 1, 7]]),
  L('dom-blue-third', 'dom', 4, [[0, 0.5, 7], [0.5, 0.5, 10], [1, 0.5, 12], [1.5, 0.5, 10], [2, 0.5, 7], [2.5, 0.5, 3], [3, 1, 4]]),
  L('dom-late-start', 'dom', 4, [[0.5, 0.5, 14], [1, 0.5, 12], [1.5, 0.5, 10], [2, 1.5, 4], [3.5, 0.5, 2]]),
  L('dom-bebop-run', 'dom', 4, [[0, 0.5, 12], [0.5, 0.5, 11], [1, 0.5, 10], [1.5, 0.5, 9], [2, 0.5, 7], [2.5, 0.5, 5], [3, 1, 4]]),
  L('dom-sigh', 'dom', 4, [[0, 1, 10], [1, 0.5, 9], [1.5, 0.5, 7], [2, 2, 4]]),
  // dominant, half bar
  L('dom2-arp', 'dom', 2, [[0, 0.5, 4], [0.5, 0.5, 7], [1, 0.5, 10], [1.5, 0.5, 9]]),
  L('dom2-fall', 'dom', 2, [[0, 0.5, 10], [0.5, 0.5, 7], [1, 1, 4]]),
  // minor
  L('min-reach', 'min', 4, [[0, 0.5, 3], [0.5, 0.5, 7], [1, 0.5, 10], [1.5, 0.5, 14], [2, 1.5, 15], [3.5, 0.5, 14]]),
  L('min-stepdown', 'min', 4, [[0, 1, 7], [1, 0.5, 5], [1.5, 0.5, 3], [2, 0.5, 2], [2.5, 0.5, 0], [3, 1, -2]]),
  L('min-dorian-six', 'min', 4, [[0, 0.5, 0], [0.5, 0.5, 3], [1, 0.5, 7], [1.5, 0.5, 9], [2, 1, 10], [3, 1, 7]]),
  L('min2-arp', 'min', 2, [[0, 0.5, 3], [0.5, 0.5, 5], [1, 0.5, 7], [1.5, 0.5, 10]]),
  L('min2-home', 'min', 2, [[0, 0.5, 7], [0.5, 0.5, 3], [1, 1, 0]]),
  // major
  L('maj-climb-six', 'maj', 4, [[0, 0.5, 4], [0.5, 0.5, 7], [1, 0.5, 11], [1.5, 0.5, 14], [2, 2, 9]]),
  L('maj-long-five', 'maj', 4, [[0, 1.5, 7], [1.5, 0.5, 9], [2, 0.5, 11], [2.5, 0.5, 7], [3, 1, 4]]),
  L('maj-pickup', 'maj', 4, [[0.5, 0.5, 2], [1, 0.5, 4], [1.5, 0.5, 7], [2, 0.5, 9], [2.5, 0.5, 7], [3, 1, 4]]),
  L('maj2-seven-down', 'maj', 2, [[0, 0.5, 11], [0.5, 0.5, 7], [1, 1, 4]]),
  L('maj2-to-six', 'maj', 2, [[0, 0.5, 4], [0.5, 0.5, 7], [1, 1, 9]]),
  // half-diminished
  L('hdim-arp', 'hdim', 4, [[0, 0.5, 3], [0.5, 0.5, 6], [1, 0.5, 10], [1.5, 0.5, 14], [2, 1, 12], [3, 1, 10]]),
  L('hdim2-arp', 'hdim', 2, [[0, 0.5, 3], [0.5, 0.5, 6], [1, 1, 10]]),
  // ii–V (major): chord 1 is the V
  L('iiV-chromatic-fall', 'iiV', 2, [[0, 0.5, 3], [0.5, 0.5, 7], [1, 0.5, 10], [1.5, 0.5, 14], [2, 0.5, 10, 1], [2.5, 0.5, 8, 1], [3, 0.5, 7, 1], [3.5, 0.5, 6, 1]]),
  L('iiV-scale-turn', 'iiV', 2, [[0, 0.5, 0], [0.5, 0.5, 2], [1, 0.5, 3], [1.5, 0.5, 7], [2, 0.5, 4, 1], [2.5, 0.5, 2, 1], [3, 0.5, 0, 1], [3.5, 0.5, -2, 1]]),
  L('iiV-long-descent', 'iiV', 4, [[0, 1, 7], [1, 0.5, 5], [1.5, 0.5, 3], [2, 0.5, 2], [2.5, 0.5, 0], [3, 0.5, -2], [3.5, 0.5, -3], [4, 0.5, -5, 1], [4.5, 0.5, -2, 1], [5, 0.5, 2, 1], [5.5, 0.5, -2, 1], [6, 1, -3, 1], [7, 1, -8, 1]]),
  // ii–V (minor)
  L('iiVmin-fall', 'iiVmin', 2, [[0, 0.5, 3], [0.5, 0.5, 6], [1, 0.5, 10], [1.5, 0.5, 8], [2, 0.5, 4, 1], [2.5, 0.5, 1, 1], [3, 0.5, -2, 1], [3.5, 0.5, -4, 1]]),
];
