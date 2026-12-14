// The "learn to solo" course: units of short lessons on the bundled charts. Each lesson is a step,
// a stage and a tempo, plus what counts as passing when the microphone is listening.

import type { ScaleChoice, Stage, StepId } from './lines';
import type { Summary } from './score';

export interface Lesson {
  id: string;
  title: string;
  song: string; // seed chart id
  step: StepId;
  stage: Stage;
  callResponse?: boolean;
  scale?: ScaleChoice;
  tempo: number;
  choruses: number;
  allKeys?: boolean;
  pass: { metric: 'hitRate' | 'toneRate' | 'answered'; min: number };
  tip: string;
}

export interface Unit {
  id: string;
  title: string;
  about: string;
  lessons: Lesson[];
}

const blues = 'seed-blues-F';
const cycle = 'seed-ii-v-i-around-the-cycle';
const minor = 'seed-minor-ii-v-i-cycle';
const changes = 'seed-changes-workout';

const hit = (min: number) => ({ metric: 'hitRate' as const, min });
const tone = (min: number) => ({ metric: 'toneRate' as const, min });
const answered = (min: number) => ({ metric: 'answered' as const, min });

export const COURSE: Unit[] = [
  {
    id: 'blues',
    title: 'Blues in F',
    about: 'Twelve bars, three main chords. Every step of the method on one form.',
    lessons: [
      { id: 'blues-roots', title: 'Find the roots', song: blues, step: 'roots', stage: 'hear', tempo: 100, choruses: 2, pass: hit(0.8), tip: 'Each long note is the chord’s root.' },
      { id: 'blues-guide-hear', title: 'Guide tones: listen and play', song: blues, step: 'guide', stage: 'hear', tempo: 100, choruses: 2, pass: hit(0.8), tip: 'Hear the 3rd of F7 (A) slide down to the 7th of B♭7 (A♭).' },
      { id: 'blues-guide-see', title: 'Guide tones: read them', song: blues, step: 'guide', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.8), tip: 'The line is shown, not played: you play it.' },
      { id: 'blues-guide-hide', title: 'Guide tones: from memory', song: blues, step: 'guide', stage: 'hide', tempo: 100, choruses: 2, pass: hit(0.7), tip: 'Chords only. Find the 3rds and 7ths yourself.' },
      { id: 'blues-arp', title: 'Arpeggios', song: blues, step: 'arp', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.75), tip: 'Quarter notes, from the nearest chord tone.' },
      { id: 'blues-scale', title: 'The blues scale', song: blues, step: 'scales', scale: 'blues', stage: 'hear', tempo: 90, choruses: 2, pass: hit(0.7), tip: 'One scale for all 12 bars. The ♯4 is the blue note: pass through it.' },
      { id: 'blues-minpent', title: 'Minor pentatonic', song: blues, step: 'scales', scale: 'minPent', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.7), tip: 'The blues scale without the blue note. Earthy, no wrong notes.' },
      { id: 'blues-majpent', title: 'Major pentatonic', song: blues, step: 'scales', scale: 'majPent', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.7), tip: 'Brighter: it has the 3rd of F7. Hear the change of color.' },
      { id: 'blues-chordscales', title: 'A scale for each chord', song: blues, step: 'scales', scale: 'chord', stage: 'see', tempo: 90, choruses: 2, pass: hit(0.7), tip: 'Mixolydian on each dominant: the scale now follows the chords.' },
      { id: 'blues-approach', title: 'Approach notes', song: blues, step: 'approach', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.7), tip: 'Each half step pulls into the chord tone.' },
      { id: 'blues-enclose', title: 'Enclosures', song: blues, step: 'enclose', stage: 'see', tempo: 90, choruses: 2, pass: hit(0.65), tip: 'Above, below, land. Keep the eighths light.' },
      { id: 'blues-licks', title: 'Licks by ear', song: blues, step: 'licks', stage: 'hear', tempo: 100, choruses: 3, pass: hit(0.65), tip: 'Copy each phrase. The rests are part of it: breathe there.' },
      { id: 'blues-call', title: 'Call and response', song: blues, step: 'licks', stage: 'hear', callResponse: true, tempo: 100, choruses: 3, pass: answered(0.75), tip: 'Copy each call, or change one thing.' },
      { id: 'blues-free', title: 'Your solo, with a rule', song: blues, step: 'free', stage: 'hide', tempo: 110, choruses: 3, pass: tone(0.65), tip: 'Chord tones on the beat, and leave space.' },
    ],
  },
  {
    id: 'cycle',
    title: 'ii–V–I in every key',
    about: 'The most common move in jazz, around the cycle of fourths.',
    lessons: [
      { id: 'cycle-guide', title: 'Guide tones through the cycle', song: cycle, step: 'guide', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.8), tip: 'The 7th of each ii falls a half step to the 3rd of the V.' },
      { id: 'cycle-scales', title: 'Dorian into Mixolydian', song: cycle, step: 'scales', scale: 'chord', stage: 'see', tempo: 90, choruses: 2, pass: hit(0.7), tip: 'ii and V share the same notes. Only the target changes.' },
      { id: 'cycle-arp', title: 'Arpeggios through the cycle', song: cycle, step: 'arp', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.75), tip: 'Start each chord on the tone nearest your last note.' },
      { id: 'cycle-enclose', title: 'Enclose the targets', song: cycle, step: 'enclose', stage: 'see', tempo: 90, choruses: 2, pass: hit(0.65), tip: 'Every new chord is a target.' },
      { id: 'cycle-licks', title: 'ii–V licks in every key', song: cycle, step: 'licks', stage: 'hear', tempo: 100, choruses: 2, pass: hit(0.6), tip: 'The same shapes in every key.' },
      { id: 'cycle-call', title: 'Call and response', song: cycle, step: 'licks', stage: 'hear', callResponse: true, tempo: 100, choruses: 2, pass: answered(0.75), tip: 'Answer each call in the new key.' },
      { id: 'cycle-free', title: 'Free, with a rule', song: cycle, step: 'free', stage: 'hide', tempo: 110, choruses: 2, pass: tone(0.65), tip: 'Use what you learned: guide tones on the changes.' },
    ],
  },
  {
    id: 'minor',
    title: 'Minor ii–V–i',
    about: 'Half-diminished to altered dominant to minor, over a bossa groove.',
    lessons: [
      { id: 'minor-guide', title: 'Minor guide tones', song: minor, step: 'guide', stage: 'see', tempo: 110, choruses: 2, pass: hit(0.8), tip: 'Hear the ♭9 on the V lead into the minor chord.' },
      { id: 'minor-scales', title: 'Minor scales', song: minor, step: 'scales', scale: 'chord', stage: 'see', tempo: 100, choruses: 2, pass: hit(0.7), tip: 'Harmonic minor on the V7♭9: its ♭9 pulls into the i.' },
      { id: 'minor-approach', title: 'Approach notes in minor', song: minor, step: 'approach', stage: 'see', tempo: 110, choruses: 2, pass: hit(0.7), tip: 'Half steps into each chord tone.' },
      { id: 'minor-licks', title: 'Minor licks', song: minor, step: 'licks', stage: 'hear', tempo: 110, choruses: 2, pass: hit(0.6), tip: 'Darker shapes: ♭5 on the ii, ♭9 on the V.' },
      { id: 'minor-free', title: 'Free, with a rule', song: minor, step: 'free', stage: 'hide', tempo: 120, choruses: 2, pass: tone(0.65), tip: 'Keep the bossa feel: even eighths, lots of air.' },
    ],
  },
  {
    id: 'changes',
    title: 'Rhythm changes',
    about: 'A 32-bar form: fast ii–Vs in the A sections, dominants in the bridge.',
    lessons: [
      { id: 'changes-guide', title: 'Guide tones through the form', song: changes, step: 'guide', stage: 'see', tempo: 130, choruses: 2, pass: hit(0.75), tip: 'Two chords a bar in the A sections: move by step.' },
      { id: 'changes-approach', title: 'Approach notes', song: changes, step: 'approach', stage: 'see', tempo: 120, choruses: 2, pass: hit(0.65), tip: 'The bridge is four dominants, two bars each: target their 3rds.' },
      { id: 'changes-licks', title: 'Licks', song: changes, step: 'licks', stage: 'hear', tempo: 130, choruses: 2, pass: hit(0.6), tip: 'Copy the phrases, then try them a step higher on your own.' },
      { id: 'changes-call', title: 'Call and response', song: changes, step: 'licks', stage: 'hear', callResponse: true, tempo: 130, choruses: 2, pass: answered(0.75), tip: 'Answer each call. The bridge gives you the most room.' },
      { id: 'changes-free', title: 'Free, with a rule', song: changes, step: 'free', stage: 'hide', tempo: 140, choruses: 2, pass: tone(0.65), tip: 'Pace yourself across 32 bars.' },
    ],
  },
  {
    id: 'keys',
    title: 'Blues in all 12 keys',
    about: 'The same blues, up a fourth every chorus.',
    lessons: [
      { id: 'keys-guide', title: 'Guide tones in 12 keys', song: blues, step: 'guide', stage: 'see', tempo: 100, choruses: 12, allKeys: true, pass: hit(0.7), tip: 'New key each chorus, same shape.' },
      { id: 'keys-guide-hide', title: 'Guide tones in 12 keys, from memory', song: blues, step: 'guide', stage: 'hide', tempo: 100, choruses: 12, allKeys: true, pass: hit(0.6), tip: 'Chords only. Which note is the 3rd?' },
      { id: 'keys-licks', title: 'Licks in 12 keys', song: blues, step: 'licks', stage: 'hear', tempo: 100, choruses: 12, allKeys: true, pass: hit(0.55), tip: 'The phrases move with the key. Copy them by ear.' },
    ],
  },
];

export const LESSONS = COURSE.flatMap((u) => u.lessons);
export const lessonById = (id: string) => LESSONS.find((l) => l.id === id) ?? null;

export function nextLesson(id: string): Lesson | null {
  const i = LESSONS.findIndex((l) => l.id === id);
  return i >= 0 ? (LESSONS[i + 1] ?? null) : null;
}

/** Did a run pass the lesson? null when there is nothing to judge (no microphone, nothing heard). */
export function passed(l: Lesson, s: Summary | null): boolean | null {
  if (!s || !s.played) return null;
  if (l.pass.metric === 'answered') {
    if (!s.answered) return null;
    const [a, b] = s.answered.split(' of ').map(Number);
    return b > 0 && a / b >= l.pass.min;
  }
  const v = s[l.pass.metric];
  return v === null ? null : v >= l.pass.min;
}

export function passText(l: Lesson): string {
  const pct = Math.round(l.pass.min * 100);
  return l.pass.metric === 'hitRate'
    ? `${pct}% of notes`
    : l.pass.metric === 'toneRate'
      ? `${pct}% chord tones on the beat`
      : `${pct}% of calls answered`;
}
