// Practice lines for soloing: pure functions from a chart (sounding key) to the notes a learner plays.
// Each step adds one idea: roots, guide tones, arpeggios, approach notes, enclosures, licks, free playing.

import { rng, buildSegments, type BarMarker } from '../audio/arranger';
import { family, intervals, parseChord, spellChordTone, type Chord } from '../music/chord';
import { keyPrefersFlats, mod, noteName, parseKey, parseNote, pcName, pitchClass, shiftSpelled } from '../music/notes';
import { SCALES, suggestScales } from '../music/scales';
import { NC, type Song } from '../music/song';
import { learner, window } from './learners';
import { LICKS, type Lick } from './licks';

export type StepId = 'roots' | 'guide' | 'arp' | 'scales' | 'approach' | 'enclose' | 'licks' | 'free';
/** Scales step: one scale for the whole key, or the usual scale of each chord. */
export type ScaleChoice = 'chord' | 'blues' | 'minPent' | 'majPent';
export const SCALE_CHOICES: { id: ScaleChoice; label: string }[] = [
  { id: 'chord', label: 'Scale per chord' },
  { id: 'blues', label: 'Blues scale' },
  { id: 'minPent', label: 'Minor pentatonic' },
  { id: 'majPent', label: 'Major pentatonic' },
];
export type Stage = 'hear' | 'see' | 'hide';
export type Role = 'root' | 'third' | 'fifth' | 'seventh' | 'tension' | 'approach' | 'scale';

export const STEPS: { id: StepId; name: string; short: string; how: string }[] = [
  { id: 'roots', name: '1 · Roots', short: 'Roots', how: 'The root of each chord: feel where the harmony moves.' },
  { id: 'guide', name: '2 · Guide tones', short: 'Guide tones', how: '3rds and 7ths. They move by a half step or hold.' },
  { id: 'arp', name: '3 · Arpeggios', short: 'Arpeggios', how: 'Up or down the chord (1 3 5 7) in quarters, from the nearest note.' },
  { id: 'scales', name: '4 · Scales', short: 'Scales', how: 'Eighth-note runs on the scale, landing on a chord tone at each change.' },
  { id: 'approach', name: '5 · Approach notes', short: 'Approach', how: 'Chord tones on beats 1 and 3, each reached from a half step away.' },
  { id: 'enclose', name: '6 · Enclosures', short: 'Enclosures', how: 'Scale note above, half step below, then land on the chord tone.' },
  { id: 'licks', name: '7 · Licks', short: 'Licks', how: 'Short phrases with space. Copy by ear, then take them to every key.' },
  { id: 'free', name: '8 · Free with a rule', short: 'Free', how: 'Your solo, with one rule per chorus.' },
];

export interface LineNote {
  t: number; // beats from the start of the chorus
  dur: number; // beats
  midi: number; // concert pitch
  name: string; // concert spelling, e.g. "Eb"
  role: Role;
  bar: number; // index into the chorus bars
  chord: string;
}

export interface SoloLine {
  notes: LineNote[]; // what the learner plays (in call-and-response: the calls)
  bars: BarMarker[];
  length: number;
  respond: boolean[]; // per bar: the learner's turn in call-and-response
  rule: Rule | null; // free step
  chords: { t: number; dur: number; sym: string; bar: number }[]; // harmony, split at bar lines
  key: string; // sounding key of this chorus
  scales: ScaleSpan[]; // the scale to think in, per chord (scales step and scale rules)
}

export interface ScaleSpan {
  t: number;
  dur: number;
  bar: number;
  sym: string; // chord
  name: string; // e.g. "Mixolydian", "Blues scale"
  root: string; // concert spelling
  names: string[]; // concert spelling, ascending from the root
  pcs: number[];
}

export interface Rule {
  id: string;
  text: string;
}

export const RULES: Rule[] = [
  { id: 'ct13', text: 'Only chord tones on beats 1 and 3.' },
  { id: 'three', text: 'Only three different notes all chorus.' },
  { id: 'and1', text: "Start every phrase on the 'and' of 1." },
  { id: 'rest4', text: 'Leave every fourth bar empty.' },
  { id: 'long', text: 'Long notes only: half notes or longer.' },
  { id: 'third', text: 'Land on the 3rd of every new chord.' },
  { id: 'octave', text: 'Stay within one octave.' },
  { id: 'space', text: 'At most six notes per four bars.' },
  { id: 'eighths', text: 'Eighth notes only, in phrases of four bars or less.' },
  { id: 'bluesOnly', text: 'Blues scale of the key only.' },
  { id: 'pent', text: 'Pentatonic of each chord; land on its 3rd.' },
  { id: 'echo', text: 'A two-bar idea, then repeat it with one note changed.' },
];

export interface LineOpts {
  step: StepId;
  learner: string;
  seed: number;
  callResponse?: boolean;
  scale?: ScaleChoice;
}

interface Piece {
  t: number;
  dur: number;
  sym: string;
  c: Chord;
  bar: number;
  next: Chord | null; // the following chord (for scale choice)
}

const ROLE: Record<number, Role> = { 0: 'root', 3: 'third', 4: 'third', 2: 'tension', 5: 'tension', 6: 'fifth', 7: 'fifth', 8: 'fifth', 9: 'seventh', 10: 'seventh', 11: 'seventh', 1: 'tension' };

/** Chord tones as intervals above the root (1, 3/sus, 5, 7 or 6), within one octave. */
export function chordTones(c: Chord): number[] {
  return intervals(c.q).filter((i) => i < 12);
}

/** The two notes that define a chord: its 3rd (or sus note) and its 7th (or 6th; the 5th in a plain triad). */
export function guideTones(c: Chord): [number, number] {
  const q = c.q;
  const third = q.third === 'maj' ? 4 : q.third === 'min' ? 3 : q.third === 'sus4' ? 5 : q.third === 'sus2' ? 2 : 0;
  const seventh = q.seventh === 'b7' ? 10 : q.seventh === 'M7' ? 11 : q.seventh === 'd7' || q.seventh === '6' ? 9 : q.fifth === 'b' ? 6 : q.fifth === '#' ? 8 : 7;
  return [third, seventh];
}

/** Lowest-cost midi note in [lo, hi] whose pitch class is in pcs, closest to ref (ties go toward center). */
export function nearest(pcs: number[], ref: number, lo: number, hi: number, center: number, avoid?: number): number {
  let best = -1;
  let cost = Infinity;
  for (let m = lo; m <= hi; m++) {
    if (!pcs.includes(mod(m, 12)) || m === avoid) continue;
    const c = Math.abs(m - ref) + Math.abs(m - center) * 0.01;
    if (c < cost) [best, cost] = [m, c];
  }
  return best >= 0 ? best : Math.max(lo, Math.min(hi, ref));
}

function pieces(song: Song, order: number[]): { pieces: Piece[]; bars: BarMarker[]; length: number } {
  const { bars, segments, length } = buildSegments(song, order);
  const out: Piece[] = [];
  for (const s of segments) {
    if (s.chord === NC) continue;
    const c = parseChord(s.chord);
    if (!c) continue;
    // split at bar lines so every piece sits inside one bar
    let t = s.t;
    const end = s.t + s.dur;
    while (t < end - 1e-9) {
      const bi = bars.findIndex((b) => t >= b.t - 1e-9 && t < b.t + b.beats - 1e-9);
      const barEnd = bars[bi].t + bars[bi].beats;
      const d = Math.min(end, barEnd) - t;
      out.push({ t, dur: d, sym: s.chord, c, bar: bi, next: null });
      t += d;
    }
  }
  for (let i = 0; i < out.length; i++) {
    const n = out.slice(i + 1).find((p) => p.sym !== out[i].sym);
    out[i].next = n?.c ?? null;
  }
  return { pieces: out, bars, length };
}

/** Split a length into note values a learner can read (4, 3, 2, 1 beats), preferring `max`. */
function chunks(dur: number, max: number): number[] {
  const out: number[] = [];
  let left = dur;
  while (left > 1e-9) {
    const v = [4, 3, 2, 1, 0.5].find((x) => x <= max + 1e-9 && x <= left + 1e-9) ?? left;
    out.push(v);
    left -= v;
  }
  return out;
}

function note(p: Piece, t: number, dur: number, midi: number, role?: Role, spellBy?: Chord): LineNote {
  const c = spellBy ?? p.c;
  const iv = mod(midi - pitchClass(p.c.root), 12);
  return { t, dur, midi, name: spellChordTone(c, mod(midi, 12)), role: role ?? ROLE[iv] ?? 'tension', bar: p.bar, chord: p.sym };
}

const pcsOf = (c: Chord, ivs: number[]) => ivs.map((i) => mod(pitchClass(c.root) + i, 12));

function scaleOf(p: Piece): number[] {
  const s = suggestScales(p.c, p.next)[0];
  return s ? s.scale.steps.map((x) => mod(pitchClass(p.c.root) + x, 12)) : pcsOf(p.c, chordTones(p.c));
}

const KEY_SCALE = { blues: SCALES.blues, minPent: SCALES.minPent, majPent: SCALES.majPent };
// letters above the root for each interval in these scales (the blue note is a ♯4, or ♭5 where ♯4 would be E♯/B♯)
const LETTER = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];

/** One scale for the whole key: blues and minor pentatonic on the tonic; major pentatonic on the major tonic (relative major in a minor key). */
export function keyScale(key: string, choice: Exclude<ScaleChoice, 'chord'>): Omit<ScaleSpan, 't' | 'dur' | 'bar' | 'sym'> {
  const k = parseKey(key);
  const tonic = parseNote(k.tonic)!;
  const root = choice === 'majPent' && k.minor ? shiftSpelled(tonic, 2, 3) : tonic;
  const flats = keyPrefersFlats(k);
  const def = KEY_SCALE[choice];
  const names = def.steps.map((iv) => {
    let s = shiftSpelled(root, LETTER[iv], iv);
    if (iv === 6 && /^(E#|B#)$/.test(noteName(s))) s = shiftSpelled(root, 4, 6);
    const n = noteName(s);
    return Math.abs(s.acc) > 1 || /^(E#|B#|Cb|Fb)$/.test(n) ? pcName(mod(pitchClass(noteName(root)) + iv, 12), flats) : n;
  });
  return { name: choice === 'blues' ? 'Blues scale' : def.name, root: noteName(root), names, pcs: def.steps.map((iv) => mod(pitchClass(noteName(root)) + iv, 12)) };
}

function chordScale(p: Piece): Omit<ScaleSpan, 't' | 'dur' | 'bar' | 'sym'> {
  const s = suggestScales(p.c, p.next)[0];
  const steps = s ? s.scale.steps : chordTones(p.c);
  const pcs = steps.map((x) => mod(pitchClass(p.c.root) + x, 12));
  return { name: s?.scale.name ?? 'Chord tones', root: p.c.root, names: pcs.map((pc) => spellChordTone(p.c, pc)), pcs };
}

/** Major pentatonic on the root, or minor pentatonic on minor-third chords: always contains the 3rd. */
function pentScale(p: Piece): Omit<ScaleSpan, 't' | 'dur' | 'bar' | 'sym'> {
  const def = ['min', 'hdim', 'minmaj'].includes(family(p.c.q)) ? SCALES.minPent : SCALES.majPent;
  const pcs = def.steps.map((x) => mod(pitchClass(p.c.root) + x, 12));
  return { name: def.name, root: p.c.root, names: pcs.map((pc) => spellChordTone(p.c, pc)), pcs };
}

/** Generate the practice line for one chorus. `song` is already in the sounding key. */
export function soloLine(song: Song, order: number[], opts: LineOpts): SoloLine {
  const L = learner(opts.learner);
  const { lo, hi, center } = window(L);
  const r = rng(opts.seed * 2654435761 + 7);
  const { pieces: ps, bars, length } = pieces(song, order);
  const notes: LineNote[] = [];
  const near = (pcs: number[], ref: number, avoid?: number) => nearest(pcs, ref, lo, hi, center, avoid);
  let prev = center;

  const step = opts.step === 'free' && opts.callResponse ? 'licks' : opts.step;
  const choice = opts.scale ?? 'chord';
  const ks = choice === 'chord' ? null : keyScale(song.key, choice);
  const scales: ScaleSpan[] = ps.map((p) => ({ t: p.t, dur: p.dur, bar: p.bar, sym: p.sym, ...(ks ?? chordScale(p)) }));

  if (step === 'roots') {
    for (const p of ps)
      for (const [k, d] of chunks(p.dur, 4).entries()) {
        const m = near(pcsOf(p.c, [0]), prev);
        notes.push(note(p, p.t + chunks(p.dur, 4).slice(0, k).reduce((a, b) => a + b, 0), d, m, 'root'));
        prev = m;
      }
  } else if (step === 'guide') {
    for (const p of ps) {
      const [g3, g7] = pcsOf(p.c, guideTones(p.c));
      let t = p.t;
      chunks(p.dur, 2).forEach((d, k) => {
        // first chunk: nearest guide tone; second: the other one, so a long chord still moves
        const m = k === 0 ? near([g3, g7], prev) : near([mod(prev, 12) === g3 ? g7 : g3], prev);
        notes.push(note(p, t, d, m));
        prev = m;
        t += d;
      });
    }
  } else if (step === 'arp') {
    let dir = 1;
    for (const p of ps) {
      const tones = pcsOf(p.c, chordTones(p.c));
      const ladder: number[] = [];
      for (let m = lo; m <= hi; m++) if (tones.includes(mod(m, 12))) ladder.push(m);
      let i = ladder.indexOf(near(tones, prev, notes.length ? prev : undefined));
      if (ladder[i] > center + 5) dir = -1;
      else if (ladder[i] < center - 5) dir = 1;
      else if (r() < 0.5) dir = -dir;
      const n = Math.max(1, Math.round(p.dur));
      for (let k = 0; k < n; k++) {
        if (ladder[i + dir] === undefined) dir = -dir;
        const m = ladder[i];
        notes.push(note(p, p.t + k * (p.dur / n), p.dur / n, m));
        prev = m;
        i += dir;
      }
    }
  } else if (step === 'scales') {
    let dir = 1;
    ps.forEach((p, i) => {
      const sc = scales[i];
      const ladder: number[] = [];
      for (let m = lo; m <= hi; m++) if (sc.pcs.includes(mod(m, 12))) ladder.push(m);
      const tones = pcsOf(p.c, chordTones(p.c)).filter((pc) => sc.pcs.includes(pc));
      // land on a chord tone the scale contains, a step from where the run left off
      const target = near(tones.length ? tones : sc.pcs, prev + dir, notes.length ? prev : undefined);
      const spell = (n: LineNote) => {
        if (ks) n.name = ks.names[ks.pcs.indexOf(mod(n.midi, 12))];
        return n;
      };
      const firstInBar = p.t === bars[p.bar].t;
      if (p.bar % 4 === 3 && bars[p.bar].beats >= 4) {
        // breathe at the end of each four-bar phrase: a half note, then rest
        if (firstInBar) {
          notes.push(spell(note(p, p.t, 2, target)));
          prev = target;
        }
        return;
      }
      notes.push(spell(note(p, p.t, Math.min(1, p.dur), target)));
      prev = target;
      let k = ladder.indexOf(target);
      if (ladder[k] > center + 6) dir = -1;
      else if (ladder[k] < center - 6) dir = 1;
      else if (r() < 0.4) dir = -dir;
      const run = Math.round((p.dur - 1) * 2);
      for (let j = 0; j < run; j++) {
        if (ladder[k + dir] === undefined || (j === Math.floor(run / 2) && r() < 0.3)) dir = -dir;
        k += dir;
        notes.push(spell(note(p, p.t + 1 + j * 0.5, 0.5, ladder[k])));
        prev = ladder[k];
      }
    });
  } else if (step === 'approach') {
    // one slot per beat; targets on each chord change and on beat 3 of a long chord
    const slots: { t: number; p: Piece; target: boolean }[] = [];
    for (const p of ps) for (let k = 0; k < Math.round(p.dur); k++) slots.push({ t: p.t + k, p, target: k === 0 || k % 2 === 0 });
    const pitch: number[] = [];
    let ref = prev;
    slots.forEach((s, i) => {
      if (!s.target) return;
      const [g3, g7] = guideTones(s.p.c);
      const choices = pcsOf(s.p.c, r() < 0.75 ? [g3, g7] : chordTones(s.p.c));
      pitch[i] = near(choices, ref, i > 0 ? ref : undefined);
      ref = pitch[i];
    });
    slots.forEach((s, i) => {
      const next = slots.slice(i + 1).findIndex((x) => x.target);
      const nextI = next >= 0 ? i + 1 + next : -1;
      if (s.target) {
        notes.push(note(s.p, s.t, 1, pitch[i], undefined));
      } else if (nextI === i + 1) {
        // chromatic approach into the next target, from below or above
        const tgt = pitch[nextI];
        const below = r() < 0.65;
        let m = below ? tgt - 1 : tgt + 1;
        if (m < lo || m > hi || m === notes[notes.length - 1]?.midi) m = below ? tgt + 1 : tgt - 1;
        notes.push(note(slots[nextI].p, s.t, 1, m, 'approach'));
        notes[notes.length - 1].bar = s.p.bar;
        notes[notes.length - 1].chord = s.p.sym;
      } else {
        const last = notes[notes.length - 1]?.midi ?? prev;
        const goal = nextI >= 0 ? pitch[nextI] : last;
        const m = near(pcsOf(s.p.c, chordTones(s.p.c)), Math.round((last + goal) / 2), last);
        notes.push(note(s.p, s.t, 1, m));
      }
    });
  } else if (step === 'enclose') {
    const targets = ps.map((p) => {
      const [g3, g7] = guideTones(p.c);
      const m = near(pcsOf(p.c, [g3, g7]), prev);
      prev = m;
      return m;
    });
    ps.forEach((p, i) => {
      const tgt = targets[i];
      const next = ps[i + 1];
      const encl = !!next && next.t === p.t + p.dur && p.dur >= 2; // room for the enclosure on this chord's last beat
      const body = encl ? p.dur - 1 : p.dur;
      notes.push(note(p, p.t, Math.min(1, body), tgt));
      if (body >= 2) {
        const m = near(pcsOf(p.c, chordTones(p.c)), tgt + (r() < 0.5 ? -4 : 4), tgt);
        notes.push(note(p, p.t + 1, body >= 3 ? 1 : 1, m));
      }
      if (encl) {
        const nt = targets[i + 1];
        const scale = scaleOf(next);
        let above = nt + 1;
        while (!scale.includes(mod(above, 12)) && above < nt + 3) above++;
        const below = nt - 1;
        const pair = r() < 0.7 ? [above, below] : [below, above];
        const t0 = p.t + p.dur - 1;
        notes.push(note(next, t0, 0.5, pair[0], pair[0] === below ? 'approach' : 'scale'));
        notes.push(note(next, t0 + 0.5, 0.5, pair[1], pair[1] === below ? 'approach' : 'scale'));
        for (const n of notes.slice(-2)) [n.bar, n.chord] = [p.bar, p.sym];
      }
    });
  } else if (step === 'licks') {
    licksLine(ps, notes, near, r, prev, lo, hi);
  }

  notes.sort((a, b) => a.t - b.t);
  respellPassing(notes);
  const respond = bars.map((_, i) => !!opts.callResponse && Math.floor(i / 2) % 2 === 1);
  let out = notes;
  if (opts.callResponse) {
    // keep the calls; leave the response bars (and a breath before them) to the learner
    out = notes
      .filter((n) => !respond[n.bar])
      .map((n) => {
        const nextResp = bars.findIndex((b, i) => i > n.bar && respond[i]);
        const limit = nextResp >= 0 ? bars[nextResp].t : length;
        return n.t + n.dur > limit ? { ...n, dur: Math.max(0.5, limit - n.t) } : n;
      })
      .filter((n) => n.t < (bars.find((b, i) => i > n.bar && respond[i])?.t ?? length));
  }
  if (opts.step === 'free' && !opts.callResponse) out = [];
  const rule = opts.step === 'free' ? RULES[Math.floor(r() * RULES.length)] : null;
  // a scale rule shows its scale in the strip
  if (rule?.id === 'bluesOnly') {
    const b = keyScale(song.key, 'blues');
    scales.forEach((s) => Object.assign(s, b));
  } else if (rule?.id === 'pent') scales.forEach((s, i) => Object.assign(s, pentScale(ps[i])));
  return { notes: out, bars, length, respond, rule, chords: ps.map((p) => ({ t: p.t, dur: p.dur, sym: p.sym, bar: p.bar })), key: song.key, scales };
}

/** Spell passing notes from the note they lead into (G♯ up to A, B♭ down to A), never E♯/B♯/C♭/F♭. */
function respellPassing(notes: LineNote[]) {
  notes.forEach((n, i) => {
    if (n.role !== 'approach' && n.role !== 'scale') return;
    const to = notes.slice(i + 1).find((x) => x.role !== 'approach' && x.role !== 'scale');
    const target = to && parseNote(to.name);
    if (!target || !to) return;
    const diff = n.midi - to.midi;
    const s = shiftSpelled(target, Math.sign(diff), diff);
    const nm = noteName(s);
    n.name = Math.abs(s.acc) > 1 || /^(E#|B#|Cb|Fb)$/.test(nm) || Math.abs(diff) > 2 ? pcName(n.midi, !nm.includes('#')) : nm;
  });
}

function licksLine(ps: Piece[], notes: LineNote[], near: (pcs: number[], ref: number, avoid?: number) => number, r: () => number, prev: number, lo: number, hi: number) {
  const kindOf = (c: Chord) => {
    const f = family(c.q);
    return f === 'dom' || f === 'min' || f === 'maj' || f === 'hdim' ? f : null;
  };
  let i = 0;
  let restNext = false;
  while (i < ps.length) {
    const p = ps[i];
    const q = ps[i + 1];
    if (restNext) {
      // space after a phrase
      restNext = false;
      i++;
      continue;
    }
    let lick: Lick | null = null;
    let span = 1;
    const twoFive = q && q.t === p.t + p.dur && q.dur === p.dur && family(q.c.q) === 'dom' && mod(pitchClass(q.c.root) - pitchClass(p.c.root), 12) === 5;
    if (twoFive && (family(p.c.q) === 'min' || family(p.c.q) === 'hdim')) {
      const kind = family(p.c.q) === 'min' ? 'iiV' : 'iiVmin';
      const opts = LICKS.filter((l) => l.kind === kind && l.beats === p.dur);
      if (opts.length) [lick, span] = [opts[Math.floor(r() * opts.length)], 2];
    }
    if (!lick) {
      const k = kindOf(p.c);
      const opts = LICKS.filter((l) => l.kind === k && l.beats <= p.dur + 1e-9 && (l.beats === 4 || p.dur < 4));
      if (opts.length) lick = opts[Math.floor(r() * opts.length)];
    }
    if (!lick) {
      // no lick for this chord type: an arpeggio fragment keeps the line going
      const m = near(pcsOf(p.c, chordTones(p.c)), prev);
      notes.push(note(p, p.t, Math.min(2, p.dur), m));
      prev = m;
      i++;
      continue;
    }
    const root = pitchClass(p.c.root);
    const first = lick.notes[0];
    // place the lick in the octave nearest to where the line is, then keep it inside the range
    const rootMidi = nearest([root], prev - (first[2] + (first[3] ? 5 : 0)), lo - 24, hi + 24, prev);
    let base = rootMidi;
    const abs = (n: (typeof lick.notes)[number], b: number) => b + n[2] + (n[3] ? 5 : 0);
    for (const shift of [0, -12, 12, -24, 24]) {
      if (lick.notes.every((n) => abs(n, rootMidi + shift) >= lo && abs(n, rootMidi + shift) <= hi)) {
        base = rootMidi + shift;
        break;
      }
    }
    if (!lick.notes.every((n) => abs(n, base) >= lo && abs(n, base) <= hi)) {
      const m = near(pcsOf(p.c, chordTones(p.c)), prev);
      notes.push(note(p, p.t, Math.min(2, p.dur), m));
      prev = m;
      i++;
      continue;
    }
    for (const n of lick.notes) {
      const owner = n[3] ? q : p;
      const t = p.t + n[0];
      const m = abs(n, base);
      const ln = note(owner, t, n[1], m);
      notes.push(ln);
      prev = m;
    }
    i += span;
    restNext = r() < 0.45 && i < ps.length - 1;
  }
}
