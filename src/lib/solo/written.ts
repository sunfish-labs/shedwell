// The learner's view of a line: written pitch for their instrument, placed on their staff.
import { parseKey, parseNote, LETTERS } from '../music/notes';
import { INSTRUMENTS, keyShift, shiftNote, transposeChord } from '../music/transpose';
import { writtenOffset, type Learner } from './learners';
import type { LineNote, SoloLine } from './lines';

export interface WrittenNote extends LineNote {
  wName: string; // written spelling
  wMidi: number;
  step: number; // diatonic staff position: letter + 7 * octave (C4 = 28)
  acc: number;
}

/** Diatonic position of a spelled note at a midi pitch (B#3 and C4 differ by one step). */
export function staffStep(name: string, midi: number): { step: number; acc: number } {
  const s = parseNote(name)!;
  const octave = Math.floor((midi - s.acc) / 12) - 1;
  return { step: s.letter + 7 * octave, acc: s.acc };
}

export interface WrittenScale {
  t: number;
  dur: number;
  sym: string;
  name: string;
  names: string[];
}

export function writtenLine(line: SoloLine, l: Learner): { notes: WrittenNote[]; chords: { t: number; sym: string; bar: number }[]; key: string; scales: WrittenScale[] } {
  const { shift, key } = keyShift(line.key, INSTRUMENTS[l.inst].semis);
  const target = parseKey(key);
  const off = writtenOffset(l);
  const notes = line.notes.map((n) => {
    const wName = INSTRUMENTS[l.inst].semis ? shiftNote(n.name, shift, target) : n.name;
    const wMidi = n.midi + off;
    return { ...n, wName, wMidi, ...staffStep(wName, wMidi) };
  });
  const chords = line.chords
    .filter((c, i) => i === 0 || c.sym !== line.chords[i - 1].sym || c.bar !== line.chords[i - 1].bar)
    .map((c) => ({ t: c.t, bar: c.bar, sym: INSTRUMENTS[l.inst].semis ? transposeChord(c.sym, shift, target) : c.sym }));
  const tr = INSTRUMENTS[l.inst].semis;
  const scales = line.scales.map((s) => ({
    t: s.t,
    dur: s.dur,
    sym: tr ? transposeChord(s.sym, shift, target) : s.sym,
    name: s.name,
    names: tr ? s.names.map((n) => shiftNote(n, shift, target)) : s.names,
  }));
  return { notes, chords, key, scales };
}

export const stepName = (step: number) => LETTERS[((step % 7) + 7) % 7] + Math.floor(step / 7);
