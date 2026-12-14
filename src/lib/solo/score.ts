// Scoring what the microphone heard against the practice line and the chords. Pure; times are in beats
// from the start of the chorus.

import { chordPitchClasses, parseChord } from '../music/chord';
import { mod, pitchClass } from '../music/notes';
import { guideTones, type SoloLine } from './lines';

export interface Played {
  on: number;
  off: number;
  midi: number;
  cents: number;
}

export interface ChorusScore {
  expected: number;
  hits: boolean[]; // per line note
  timingMs: number[]; // played minus written, for hits (positive = late)
  played: number;
  onBeat: number; // notes that start on a beat
  onBeatTones: number; // ... and are chord tones
  perChord: Record<string, { notes: number; tones: number; pieces: number; quiet: number }>;
  cents: number[];
  windows: number; // call-and-response turns
  answered: number;
  rule: { text: string; ok: boolean | null; detail: string } | null;
}

const near = (x: number, tol: number) => Math.abs(x - Math.round(x)) <= tol;

function chordAt(line: SoloLine, beat: number) {
  return line.chords.find((c) => beat >= c.t - 1e-9 && beat < c.t + c.dur - 1e-9) ?? null;
}

/** Chord tones (with written tensions) at a beat; a note up to half a beat early may belong to the next chord. */
export function tonesAt(line: SoloLine, beat: number): Set<number> {
  const out = new Set<number>();
  for (const b of [beat, beat + 0.5]) {
    const c = chordAt(line, b);
    const ch = c && parseChord(c.sym);
    if (ch) chordPitchClasses(ch).forEach((p) => out.add(p));
  }
  return out;
}

export function scoreChorus(line: SoloLine, heard: Played[], secPerBeat: number): ChorusScore {
  const notes = heard.filter((n) => n.off - n.on >= 0.15);
  const hits = line.notes.map((e) => {
    const win = Math.min(0.5, e.dur * 0.75);
    return notes.find(
      (p) => mod(p.midi, 12) === mod(e.midi, 12) && ((p.on >= e.t - 0.4 && p.on <= e.t + win) || (p.on < e.t && p.off > e.t + Math.min(0.25, e.dur / 2))),
    );
  });
  const perChord: ChorusScore['perChord'] = {};
  for (const c of line.chords) {
    const k = (perChord[c.sym] ??= { notes: 0, tones: 0, pieces: 0, quiet: 0 });
    k.pieces++;
    if (!notes.some((p) => p.on < c.t + c.dur && p.off > c.t)) k.quiet++;
  }
  let onBeat = 0;
  let onBeatTones = 0;
  for (const p of notes) {
    const c = chordAt(line, p.on + 0.25);
    const tone = tonesAt(line, p.on).has(mod(p.midi, 12));
    if (c) {
      perChord[c.sym].notes++;
      if (tone) perChord[c.sym].tones++;
    }
    if (near(p.on, 0.2)) {
      onBeat++;
      if (tone) onBeatTones++;
    }
  }
  // call and response: each run of response bars is one turn
  let windows = 0;
  let answered = 0;
  line.respond.forEach((r, i) => {
    if (!r || line.respond[i - 1]) return;
    let j = i;
    while (line.respond[j + 1]) j++;
    windows++;
    const a = line.bars[i].t;
    const b = line.bars[j].t + line.bars[j].beats;
    if (notes.filter((p) => p.on >= a - 0.25 && p.on < b).length >= 2) answered++;
  });
  return {
    expected: line.notes.length,
    hits: hits.map((h) => !!h),
    timingMs: hits.flatMap((h, i) => (h && h.on >= line.notes[i].t - 0.4 ? [(h.on - line.notes[i].t) * secPerBeat * 1000] : [])),
    played: notes.length,
    onBeat,
    onBeatTones,
    perChord,
    cents: notes.filter((n) => n.off - n.on >= 0.4).map((n) => n.cents),
    windows,
    answered,
    rule: line.rule ? checkRule(line, notes) : null,
  };
}

function barOf(line: SoloLine, beat: number) {
  return line.bars.findIndex((b) => beat >= b.t - 0.25 && beat < b.t + b.beats - 0.25);
}

/** Check a free-playing rule where the microphone can tell. */
export function checkRule(line: SoloLine, notes: Played[]): { text: string; ok: boolean | null; detail: string } {
  const rule = line.rule!;
  const text = rule.text;
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
  if (!notes.length) return { text, ok: null, detail: 'Nothing heard yet.' };
  const solid = notes.filter((n) => n.off - n.on >= 0.25);
  switch (rule.id) {
    case 'ct13': {
      const on13 = notes.filter((n) => {
        const b = line.bars[barOf(line, n.on)];
        return b && near(n.on - b.t, 0.2) && [0, 2].includes(Math.round(n.on - b.t));
      });
      const good = on13.filter((n) => tonesAt(line, n.on).has(mod(n.midi, 12))).length;
      return { text, ok: on13.length > 0 && good / on13.length >= 0.8, detail: `${good} of ${on13.length} notes on beats 1 and 3 were chord tones.` };
    }
    case 'three': {
      const pcs = new Set(solid.map((n) => mod(n.midi, 12)));
      return { text, ok: pcs.size <= 3, detail: `You used ${pcs.size} different note${pcs.size === 1 ? '' : 's'}.` };
    }
    case 'and1': {
      const starts = notes.filter((n, i) => i === 0 || n.on - notes[i - 1].off >= 1);
      const good = starts.filter((n) => {
        const b = line.bars[barOf(line, n.on)];
        const x = b ? n.on - b.t : -1;
        return x >= 0.3 && x <= 0.8;
      }).length;
      return { text, ok: starts.length > 0 && good / starts.length >= 0.6, detail: `${good} of ${starts.length} phrases started on the 'and' of 1.` };
    }
    case 'rest4': {
      const busy = line.bars.filter((b, i) => i % 4 === 3 && notes.some((n) => n.on >= b.t && n.on < b.t + b.beats)).length;
      const total = line.bars.filter((_, i) => i % 4 === 3).length;
      return { text, ok: busy === 0, detail: `${total - busy} of ${total} fourth bars left empty.` };
    }
    case 'long': {
      const long = solid.filter((n) => n.off - n.on >= 1.5).length;
      return { text, ok: long / Math.max(1, solid.length) >= 0.75, detail: `${pct(long, solid.length)}% of your notes were long.` };
    }
    case 'third': {
      const changes = line.chords.filter((c, i) => i === 0 || line.chords[i - 1].sym !== c.sym);
      const good = changes.filter((c) => {
        const ch = parseChord(c.sym);
        if (!ch) return false;
        const third = mod(pitchClass(ch.root) + guideTones(ch)[0], 12);
        return notes.some((n) => n.on >= c.t - 0.5 && n.on <= c.t + 1 && mod(n.midi, 12) === third);
      }).length;
      return { text, ok: good / Math.max(1, changes.length) >= 0.6, detail: `You landed on ${good} of ${changes.length} thirds.` };
    }
    case 'octave': {
      const span = Math.max(...solid.map((n) => n.midi)) - Math.min(...solid.map((n) => n.midi));
      return { text, ok: span <= 12, detail: `Your range was ${span} semitones.` };
    }
    case 'space': {
      let worst = 0;
      for (let i = 0; i < line.bars.length; i += 4) {
        const a = line.bars[i].t;
        const e = line.bars[Math.min(line.bars.length - 1, i + 3)];
        worst = Math.max(worst, notes.filter((n) => n.on >= a && n.on < e.t + e.beats).length);
      }
      return { text, ok: worst <= 6, detail: `Busiest four bars: ${worst} notes.` };
    }
    case 'eighths': {
      const short = notes.filter((n) => n.off - n.on <= 0.75).length;
      return { text, ok: short / notes.length >= 0.7, detail: `${pct(short, notes.length)}% of your notes were eighths or shorter.` };
    }
    case 'bluesOnly':
    case 'pent': {
      const inScale = solid.filter((n) => {
        const s = line.scales.find((x) => n.on >= x.t - 0.25 && n.on < x.t + x.dur - 0.25);
        return !s || s.pcs.includes(mod(n.midi, 12));
      }).length;
      const okScale = inScale / Math.max(1, solid.length) >= 0.85;
      const scaleText = `${pct(inScale, solid.length)}% of your notes were in the scale`;
      if (rule.id === 'bluesOnly') return { text, ok: okScale, detail: `${scaleText}.` };
      const changes = line.chords.filter((c, i) => i === 0 || line.chords[i - 1].sym !== c.sym);
      const good = changes.filter((c) => {
        const ch = parseChord(c.sym);
        const third = ch && mod(pitchClass(ch.root) + guideTones(ch)[0], 12);
        return notes.some((n) => n.on >= c.t - 0.5 && n.on <= c.t + 1 && mod(n.midi, 12) === third);
      }).length;
      return { text, ok: okScale && good / Math.max(1, changes.length) >= 0.5, detail: `${scaleText}; you landed on ${good} of ${changes.length} thirds.` };
    }
    default:
      return { text, ok: null, detail: 'The microphone cannot judge this one: listen back and decide.' };
  }
}

export interface Summary {
  choruses: number;
  hitRate: number | null; // share of line notes played (guided steps)
  toneRate: number | null; // share of on-beat notes that were chord tones
  timingMs: number | null; // average, positive = behind the beat
  cents: number | null; // average tuning, positive = sharp
  played: number;
  answered: string | null; // call and response, "5 of 6"
  weak: { sym: string; detail: string }[]; // chords to work on
  rules: { text: string; ok: boolean | null; detail: string }[];
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function summarize(scores: ChorusScore[]): Summary {
  const expected = scores.reduce((a, s) => a + s.expected, 0);
  const hit = scores.reduce((a, s) => a + s.hits.filter(Boolean).length, 0);
  const onBeat = scores.reduce((a, s) => a + s.onBeat, 0);
  const tones = scores.reduce((a, s) => a + s.onBeatTones, 0);
  const windows = scores.reduce((a, s) => a + s.windows, 0);
  const per: Record<string, { notes: number; tones: number; pieces: number; quiet: number }> = {};
  for (const s of scores)
    for (const [k, v] of Object.entries(s.perChord)) {
      const t = (per[k] ??= { notes: 0, tones: 0, pieces: 0, quiet: 0 });
      t.notes += v.notes;
      t.tones += v.tones;
      t.pieces += v.pieces;
      t.quiet += v.quiet;
    }
  const weak = Object.entries(per)
    .map(([sym, v]) => ({ sym, v, toneRate: v.notes ? v.tones / v.notes : 1, quietRate: v.pieces ? v.quiet / v.pieces : 0 }))
    .filter((x) => (x.v.notes >= 3 && x.toneRate < 0.6) || (x.v.pieces >= 2 && x.quietRate >= 0.5))
    .sort((a, b) => a.toneRate - a.quietRate - (b.toneRate - b.quietRate))
    .slice(0, 3)
    .map((x) => ({
      sym: x.sym,
      detail: x.quietRate >= 0.5 ? `you went quiet on ${Math.round(x.quietRate * 100)}% of them` : `${Math.round(x.toneRate * 100)}% chord tones`,
    }));
  const cents = scores.flatMap((s) => s.cents);
  return {
    choruses: scores.length,
    hitRate: expected ? hit / expected : null,
    toneRate: onBeat ? tones / onBeat : null,
    timingMs: avg(scores.flatMap((s) => s.timingMs)),
    cents: cents.length >= 3 ? avg(cents) : null,
    played: scores.reduce((a, s) => a + s.played, 0),
    answered: windows ? `${scores.reduce((a, s) => a + s.answered, 0)} of ${windows}` : null,
    weak,
    rules: scores.flatMap((s) => (s.rule ? [s.rule] : [])),
  };
}
