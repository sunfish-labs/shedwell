// "Shed notation": a plain-text chord chart format, easy to type on any keyboard.
//
//   Title: Blue Drill in F
//   Style: medium-swing
//   Key: F
//   Tempo: 140
//   [A] |: F7 | Bb7 | F7 | Cm7 F7 |
//   1. Gm7 C7 :| 2. Gm7 C7 F7 . |]
//
// Bars: | || |: :| :|: |]   Sections: [A] [Intro]   Endings: 1. 2.
// Meter change: 3/4   Hold a beat: .   Repeat bar: %   No chord: N.C.
// Marks: @segno @coda @fermata   Text: "D.S. al Coda"

import { normalizeChord } from './chord';
import { beatsOf, newSong, slotPositions, type Measure, type Song } from './song';

export interface ParseError {
  message: string;
  token: string;
}

export interface ParseResult {
  song: Song;
  errors: ParseError[];
}

const HEADER = /^\s*(title|composer|style|key|tempo|time|tags|notes)\s*:\s*(.*)$/i;
const TOKEN = /(\[[^\]]+\])|("[^"]*")|(:\|:|\|:|:\||\|\]|\|\||\|)|([^\s|[\]"]+)/g;

/** Parse the chords of one measure ("Dm7 G7", "C . . G7"). Returns slots or an error token. */
export function parseMeasureChords(tokens: string[], beats: number): { slots: (string | null)[]; bad: string[] } {
  const bad: string[] = [];
  const syms: (string | null)[] = tokens.map((t) => {
    if (t === '.' || t === '/') return null;
    const c = normalizeChord(t);
    if (!c) bad.push(t);
    return c;
  });
  const slots: (string | null)[] = Array(beats).fill(null);
  if (syms.length === beats) return { slots: syms, bad };
  if (syms.length > beats) {
    // Too many: keep the first `beats` symbols.
    return { slots: syms.slice(0, beats), bad };
  }
  const pos = slotPositions(syms.length, beats);
  syms.forEach((s, i) => (slots[pos[i]] = s));
  return { slots, bad };
}

export function parseChartText(text: string, base: Partial<Song> = {}): ParseResult {
  const song = newSong({ measures: [], source: 'user', ...base });
  const errors: ParseError[] = [];
  const body: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const h = HEADER.exec(line);
    if (h && !body.some((b) => b.trim())) {
      const k = h[1].toLowerCase();
      const v = h[2].trim();
      if (k === 'title') song.title = v;
      else if (k === 'composer') song.composer = v;
      else if (k === 'style') song.style = v.toLowerCase().replace(/\s+/g, '-');
      else if (k === 'key') song.key = v.replace(/m(in)?$/, '-');
      else if (k === 'tempo') song.tempo = Math.max(30, Math.min(400, parseInt(v, 10) || 120));
      else if (k === 'time') song.timeSig = /^\d+\/\d+$/.test(v) ? v : '4/4';
      else if (k === 'tags') song.tags = v.split(',').map((t) => t.trim()).filter(Boolean);
      else if (k === 'notes') song.notes = v;
    } else body.push(line);
  }

  let meter = song.timeSig;
  let cur: Measure = { chords: [] };
  let chordTokens: string[] = [];
  let pendingStart: Measure['barStart'];

  const flush = (end?: Measure['barEnd']) => {
    if (!chordTokens.length && !cur.simile && !cur.nc) {
      // No chords yet (a barline right after another, or marks waiting for their measure):
      // keep the marks for the next measure; a closing barline belongs to the previous one.
      if (end && song.measures.length) song.measures[song.measures.length - 1].barEnd = end;
      return;
    }
    if (cur.timeSig) meter = cur.timeSig;
    const beats = beatsOf(meter);
    if (cur.simile || cur.nc) cur.chords = Array(beats).fill(null);
    else {
      const { slots, bad } = parseMeasureChords(chordTokens, beats);
      cur.chords = slots;
      bad.forEach((t) => errors.push({ message: `Unknown chord "${t}"`, token: t }));
    }
    if (pendingStart) cur.barStart = pendingStart;
    pendingStart = undefined;
    if (end) cur.barEnd = end;
    if (song.measures.length === 0 && cur.timeSig === song.timeSig) delete cur.timeSig;
    song.measures.push(cur);
    cur = { chords: [] };
    chordTokens = [];
  };

  for (const m of body.join('\n').matchAll(TOKEN)) {
    const [tok, section, quoted, bar, word] = m;
    if (section) {
      cur.section = section.slice(1, -1).trim();
    } else if (quoted) {
      cur.text = quoted.slice(1, -1);
    } else if (bar) {
      if (bar === '|') flush();
      else if (bar === '||') flush('||');
      else if (bar === ':|') flush(':|');
      else if (bar === '|]') flush('|]');
      else if (bar === '|:') {
        flush();
        pendingStart = '|:';
      } else if (bar === ':|:') {
        flush(':|');
        pendingStart = '|:';
      }
    } else if (word) {
      if (/^\d\.$/.test(word)) cur.ending = parseInt(word, 10);
      else if (/^\d{1,2}\/(2|4|8|16)$/.test(word)) cur.timeSig = word;
      else if (word === '%') cur.simile = true;
      else if (/^N\.?C\.?$/i.test(word)) cur.nc = true;
      else if (word === '@segno') cur.segno = true;
      else if (word === '@coda') cur.coda = true;
      else if (word === '@fermata') cur.fermata = true;
      else chordTokens.push(word);
    } else void tok;
  }
  flush();
  if (!song.measures.length) song.measures.push({ chords: Array(beatsOf(song.timeSig)).fill(null) });
  return { song, errors };
}

/** Chords of a measure as compact text, using "." only where the default spacing would be wrong. */
export function measureChordsText(m: Measure): string {
  if (m.simile) return '%';
  if (m.nc) return 'N.C.';
  const filled = m.chords.map((c, i) => [c, i] as const).filter(([c]) => c);
  if (!filled.length) return '.';
  const pos = slotPositions(filled.length, m.chords.length);
  if (filled.every(([, i], k) => i === pos[k])) return filled.map(([c]) => c).join(' ');
  return m.chords.map((c) => c ?? '.').join(' ');
}

export function toChartText(song: Song, opts: { header?: boolean } = { header: true }): string {
  const lines: string[] = [];
  if (opts.header !== false) {
    lines.push(`Title: ${song.title}`);
    if (song.composer) lines.push(`Composer: ${song.composer}`);
    lines.push(`Style: ${song.style}`, `Key: ${song.key}`, `Tempo: ${song.tempo}`, `Time: ${song.timeSig}`);
    if (song.tags.length) lines.push(`Tags: ${song.tags.join(', ')}`);
    if (song.notes) lines.push(`Notes: ${song.notes}`);
    lines.push('');
  }
  let line = '';
  let count = 0;
  song.measures.forEach((m, i) => {
    if ((m.section && count > 0) || count === 4) {
      lines.push(line.trimEnd());
      line = '';
      count = 0;
    }
    const parts: string[] = [];
    if (m.section) parts.push(`[${m.section}]`);
    if (m.barStart === '|:') parts.push('|:');
    else if (m.barStart === '||' && i === 0) parts.push('||');
    else if (count === 0 && i === 0) parts.push('|');
    if (m.ending) parts.push(`${m.ending}.`);
    if (m.timeSig) parts.push(m.timeSig);
    if (m.segno) parts.push('@segno');
    if (m.coda) parts.push('@coda');
    if (m.fermata) parts.push('@fermata');
    if (m.text) parts.push(`"${m.text.replace(/"/g, "'")}"`);
    parts.push(measureChordsText(m));
    parts.push(m.barEnd ?? '|');
    line += parts.join(' ') + ' ';
    count++;
  });
  if (line) lines.push(line.trimEnd());
  return lines.join('\n') + '\n';
}
