// Import/export of the community "irealb://" and "irealbook://" chart link formats.
// Format notes: see docs/IREALB_FORMAT.md (reverse-engineered by the community; the obfuscation
// is a self-inverse 50-char block permutation plus three token substitutions).

import { chordText, parseChord, parseQuality, qualityText, type Quality } from './chord';
import { beatsOf, newSong, type Measure, type Song } from './song';

const PREFIX = '1r34LbKcu7';

function obfusc50(b: string): string {
  const r = b.split('');
  for (let i = 0; i < 5; i++) [r[i], r[49 - i]] = [r[49 - i], r[i]];
  for (let i = 10; i < 24; i++) [r[i], r[49 - i]] = [r[49 - i], r[i]];
  return r.join('');
}

/** The block permutation; it is its own inverse, so it both scrambles and unscrambles. */
export function scramble(s: string): string {
  let out = '';
  while (s.length > 51) {
    out += obfusc50(s.slice(0, 50));
    s = s.slice(50);
  }
  return out + s;
}

export function decodeMusic(field: string): string {
  const body = field.startsWith(PREFIX) ? scramble(field.slice(PREFIX.length)) : field;
  return body.replace(/Kcl/g, '| x').replace(/LZ/g, ' |').replace(/XyQ/g, '   ');
}

export function encodeMusic(music: string): string {
  return PREFIX + scramble(music);
}

// ---------- chord qualities ----------

// The documented quality list plus "o^7", which appears in real charts.
const IREAL_QUALITIES = [
  '', '5', '2', 'add9', '+', 'o', 'h', 'sus', '^', '-', '^7', '-7', '7', '7sus', 'h7', 'o7', '^9', '^13', '6', '69',
  '^7#11', '^9#11', '^7#5', '-6', '-69', '-^7', '-^9', '-9', '-11', '-7b5', 'h9', '-b6', '-#5', '9', '7b9', '7#9',
  '7#11', '7b5', '7#5', '9#11', '9b5', '9#5', '7b13', '7#9#5', '7#9b5', '7#9#11', '7b9#11', '7b9b5', '7b9#5',
  '7b9#9', '7b9b13', '7alt', '13', '13#11', '13b9', '13#9', '7b9sus', '9sus', '13sus', '7b13sus', '11', 'o^7',
];

function irealQuality(s: string): Quality | null {
  // Spellings that our general parser reads differently.
  const fixed = s
    .replace(/^-b6$/, 'mb13')
    .replace(/^7susadd3$/, '7sus4')
    .replace(/^h$/, 'h7')
    .replace(/^\^$/, '^7');
  return parseQuality(fixed);
}

const QUALITY_MAP = new Map<string, string>();
for (const iq of IREAL_QUALITIES) {
  const q = irealQuality(iq);
  if (q) {
    const key = qualityText(q);
    if (!QUALITY_MAP.has(key)) QUALITY_MAP.set(key, iq);
  }
}

/** Nearest quality in the exchange format's vocabulary (drops tensions it cannot express). */
export function toIrealQuality(q: Quality): string {
  const tryQ = (x: Quality) => QUALITY_MAP.get(qualityText(x));
  let cur: Quality = { ...q, tensions: [...q.tensions] };
  for (let guard = 0; guard < 12; guard++) {
    const hit = tryQ(cur);
    if (hit !== undefined) return hit;
    if (cur.tensions.length) cur.tensions = cur.tensions.slice(0, -1);
    else if (cur.ext > 9) cur.ext = 9;
    else if (cur.ext) cur.ext = 0;
    else if (cur.alt) cur.alt = false;
    else if (cur.third === 'sus2') cur.third = 'sus4';
    else if (cur.third === 'none') cur.third = 'maj';
    else if (cur.fifth !== 'P' && !(cur.third === 'min' && cur.fifth === 'b')) cur.fifth = 'P';
    else break;
  }
  return cur.third === 'min' ? '-7' : '7';
}

export function toIrealChord(sym: string): string {
  const c = parseChord(sym);
  if (!c) return sym;
  return c.root + toIrealQuality(c.q) + (c.bass ? '/' + c.bass : '');
}

// ---------- styles ----------

export function styleFromIreal(label: string, groove: string): string {
  const s = `${groove} ${label}`.toLowerCase();
  if (/bossa/.test(s)) return 'bossa-nova';
  if (/samba|latin|afro|cha cha|son montuno|bolero/.test(s)) return 'latin-samba';
  if (/waltz|3\/4/.test(s)) return 'jazz-waltz';
  if (/ballad/.test(s)) return 'ballad';
  if (/funk|soul|rnb|r'n'b|disco/.test(s)) return 'funk';
  if (/even|rock|pop|country|folk|reggae/.test(s)) return 'even-8ths';
  if (/up tempo|medium up|fast|double time/.test(s)) return 'up-tempo-swing';
  return 'medium-swing';
}

const STYLE_EXPORT: Record<string, [label: string, groove: string]> = {
  'medium-swing': ['Medium Swing', 'Jazz-Medium Swing'],
  'up-tempo-swing': ['Up Tempo Swing', 'Jazz-Up Tempo Swing'],
  ballad: ['Ballad', 'Jazz-Ballad Swing'],
  'bossa-nova': ['Bossa Nova', 'Jazz-Bossa Nova'],
  'latin-samba': ['Latin', 'Jazz-Latin'],
  'jazz-waltz': ['Waltz', ''],
  funk: ['Funk', 'Pop-Funk'],
  'even-8ths': ['Even 8ths', 'Jazz-Even 8ths'],
};

// ---------- import ----------

const TIME: Record<string, string> = {
  T44: '4/4', T34: '3/4', T24: '2/4', T54: '5/4', T64: '6/4', T74: '7/4', T22: '2/2', T32: '3/2',
  T58: '5/8', T68: '6/8', T78: '7/8', T98: '9/8', T12: '12/8', T38: '3/8',
};
const CHORD_RE = /^([A-G][b#]?)((?:sus|alt|add|[+\-^\dhob#])*)(\*[^*]*\*)?(\/[A-G][#b]?)?(\([^)]*\))?/;

type Cell = { kind: 'chord'; sym: string } | { kind: 'hold' };

interface Draft extends Measure {
  cells: Cell[];
  repeat2?: boolean;
}

export interface ImportWarning {
  song: string;
  message: string;
}

/** Parse a decoded chord string into measures. */
export function parseIrealMusic(music: string, warn: (m: string) => void = () => {}): { measures: Measure[]; timeSig: string } {
  const drafts: Draft[] = [];
  let cur: Draft = { chords: [], cells: [] };
  let pendingStart: Measure['barStart'];
  let firstTime = '';
  let meter = '4/4';
  let lastChord = '';

  const hasContent = (d: Draft) => d.cells.some((c) => c.kind === 'chord') || d.simile || d.nc || d.repeat2;
  const close = (end?: Measure['barEnd']) => {
    const onlySpaces = !hasContent(cur) && cur.cells.length >= 3;
    if (hasContent(cur) || onlySpaces) {
      if (pendingStart) cur.barStart = pendingStart;
      if (end) cur.barEnd = end;
      drafts.push(cur);
      cur = { chords: [], cells: [] };
      pendingStart = undefined;
    } else {
      cur.cells = [];
      if (end && drafts.length) drafts[drafts.length - 1].barEnd = end;
    }
  };

  let i = 0;
  const s = music;
  while (i < s.length) {
    const ch = s[i];
    const rest = s.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^T(\d\d)/.exec(rest))) {
      const t = TIME['T' + m[1]];
      if (t) {
        if (!firstTime && !drafts.length) firstTime = t;
        else if (t !== meter) cur.timeSig = t;
        meter = t;
      }
      i += 3;
    } else if ((m = /^\*([A-Za-z])/.exec(rest))) {
      const k = m[1];
      cur.section = k === 'i' ? 'Intro' : k === 'v' || k === 'V' ? 'Verse' : k.toUpperCase();
      i += 2;
    } else if ((m = /^<([^>]*)>/.exec(rest))) {
      const text = m[1].replace(/^\*\d\d/, '').trim();
      if (text) cur.text = cur.text ? cur.text + ' ' + text : text;
      i += m[0].length;
    } else if ((m = /^N(\d)/.exec(rest))) {
      if (m[1] !== '0') cur.ending = parseInt(m[1], 10);
      i += 2;
    } else if (ch === '{') {
      close();
      pendingStart = '|:';
      i++;
    } else if (ch === '[') {
      close();
      if (!drafts.length) pendingStart = '||';
      i++;
    } else if (ch === '|') {
      close();
      i++;
    } else if (ch === '}') {
      close(':|');
      i++;
    } else if (ch === ']') {
      close('||');
      i++;
    } else if (ch === 'Z') {
      close('|]');
      i++;
    } else if (ch === 'S') {
      cur.segno = true;
      i++;
    } else if (ch === 'Q') {
      cur.coda = true;
      i++;
    } else if (ch === 'f') {
      cur.fermata = true;
      i++;
    } else if (ch === 'x') {
      cur.simile = true;
      i++;
    } else if (ch === 'r') {
      cur.repeat2 = true;
      i++;
    } else if (ch === 'n') {
      cur.nc = true;
      cur.cells.push({ kind: 'hold' });
      i++;
    } else if (ch === 'p' || ch === ' ') {
      cur.cells.push({ kind: 'hold' });
      i++;
    } else if ((m = /^W(\/[A-G][#b]?)?/.exec(rest))) {
      // invisible root: the previous chord over a new bass note
      if (m[1] && lastChord) {
        const c = parseChord(lastChord);
        if (c) {
          c.bass = m[1].slice(1);
          const sym = chordText(c);
          cur.cells.push({ kind: 'chord', sym });
        }
      } else cur.cells.push({ kind: 'hold' });
      i += m[0].length;
    } else if ((m = CHORD_RE.exec(rest))) {
      const q = irealQuality(m[2]);
      let sym: string;
      if (q) sym = chordText({ root: m[1], q, bass: m[4]?.slice(1) });
      else {
        warn(`Unrecognized chord quality "${m[2]}" on ${m[1]}; using the plain triad`);
        sym = m[1] + (m[4] ?? '');
      }
      lastChord = sym;
      cur.cells.push({ kind: 'chord', sym });
      i += m[0].length;
    } else {
      // Y spacers, s/l size, U end, commas and anything unknown take no cell
      if (ch === 'U' && !cur.text) cur.text = 'End';
      i++;
    }
  }
  close();

  // Drop trailing empty measures, then convert cells to beat slots.
  while (drafts.length && !hasContent(drafts[drafts.length - 1]) && !drafts[drafts.length - 1].section) drafts.pop();
  // The format has only letter sections; "*C" on the bar that carries the coda sign is the coda section.
  for (const d of drafts) if (d.section === 'C' && d.coda) d.section = 'Coda';
  // Export opens every chart with "["; a double bar before the first measure carries no meaning.
  if (drafts[0]?.barStart === '||') delete drafts[0].barStart;
  meter = firstTime || '4/4';
  const measures: Measure[] = drafts.map((d) => {
    if (d.timeSig) meter = d.timeSig;
    const beats = beatsOf(meter);
    const slots: (string | null)[] = Array(beats).fill(null);
    const n = d.cells.length;
    let lastSlot = -1;
    d.cells.forEach((c, k) => {
      if (c.kind !== 'chord') return;
      let slot = Math.floor((k * beats) / Math.max(n, 1));
      if (slot <= lastSlot) slot = lastSlot + 1;
      if (slot < beats) slots[slot] = c.sym;
      else warn(`More chords than beats in a ${meter} bar; dropped ${c.sym}`);
      lastSlot = slot;
    });
    const { cells: _c, repeat2: _r, ...rest } = d;
    void _c;
    void _r;
    return { ...rest, chords: d.simile || d.nc ? Array(beats).fill(null) : slots };
  });
  // "r": repeat the previous two measures across this measure and the next
  drafts.forEach((d, idx) => {
    if (!d.repeat2 || idx < 2) return;
    for (let k = 0; k < 2 && idx + k < measures.length; k++) {
      measures[idx + k].chords = [...measures[idx - 2 + k].chords];
      measures[idx + k].simile = undefined;
    }
  });
  if (!measures.length) measures.push({ chords: [null, null, null, null] });
  return { measures, timeSig: firstTime || '4/4' };
}

function fixTitle(t: string): string {
  const m = /^(.*), (The|A|An)$/.exec(t.trim());
  return m ? `${m[2]} ${m[1]}` : t.trim();
}
function exportTitle(t: string): string {
  const m = /^(The|A|An) (.*)$/.exec(t.trim());
  return m ? `${m[2]}, ${m[1]}` : t.trim();
}
function fixComposer(c: string): string {
  if (/^(unknown|composer)$/i.test(c.trim())) return '';
  const p = c.trim().split(/\s+/);
  return p.length === 2 ? `${p[1]} ${p[0]}` : c.trim();
}

export interface ImportResult {
  songs: Song[];
  playlist?: string;
  warnings: ImportWarning[];
}

/** Find and parse every irealb:// or irealbook:// link in some text or HTML. */
export function importIreal(text: string): ImportResult {
  const songs: Song[] = [];
  const warnings: ImportWarning[] = [];
  let playlist: string | undefined;
  const links = [...text.matchAll(/irealb(?:ook)?:\/\/[^"<>\n]*/g)].map((m) => m[0]);
  if (!links.length && /^\s*irealb/.test(text)) links.push(text.trim());
  for (const link of links) {
    const isOld = link.startsWith('irealbook://');
    let payload = link.replace(/^irealb(?:ook)?:\/\//, '');
    try {
      payload = decodeURIComponent(payload);
    } catch {
      warnings.push({ song: '', message: 'Link is not valid percent-encoding' });
      continue;
    }
    const recs: { title: string; composer: string; label: string; key: string; music: string; groove: string; bpm: number; reps: number }[] = [];
    if (isOld) {
      const f = payload.split('=');
      for (let k = 0; k + 5 < f.length; k += 6) recs.push({ title: f[k], composer: f[k + 1], label: f[k + 2], key: f[k + 3], music: f[k + 5], groove: '', bpm: 0, reps: 0 });
      if (f.length % 6 === 1) playlist = f[f.length - 1];
    } else {
      const parts = payload.split('===');
      if (parts.length > 1) playlist = parts.pop();
      for (const p of parts) {
        const f = p.split('=');
        if (f.length < 7) {
          warnings.push({ song: f[0] ?? '', message: 'Song record has too few fields' });
          continue;
        }
        recs.push({ title: f[0], composer: f[1], label: f[3], key: f[4], music: f[6], groove: f[7] ?? '', bpm: parseInt(f[8] ?? '0', 10) || 0, reps: parseInt(f[9] ?? '0', 10) || 0 });
      }
    }
    for (const r of recs) {
      const title = fixTitle(r.title) || 'Untitled';
      const music = decodeMusic(r.music);
      const { measures, timeSig } = parseIrealMusic(music, (message) => warnings.push({ song: title, message }));
      const style = styleFromIreal(r.label, r.groove);
      const key = /^[A-G][b#]?-?$/.test(r.key) ? r.key : 'C';
      songs.push(
        newSong({
          title,
          composer: fixComposer(r.composer),
          style,
          key,
          tempo: r.bpm || ({ ballad: 70, 'up-tempo-swing': 240, 'bossa-nova': 140 } as Record<string, number>)[style] || 140,
          timeSig,
          measures,
          tags: ['imported'],
          source: 'import',
        }),
      );
    }
  }
  return { songs, playlist, warnings };
}

// ---------- export ----------

/** Decoded chord string for a song. */
export function songToIrealMusic(song: Song): string {
  let out = '';
  let meter = song.timeSig;
  const tsToken = (ts: string) => Object.entries(TIME).find(([, v]) => v === ts)?.[0] ?? 'T44';
  song.measures.forEach((m, i) => {
    const prev = song.measures[i - 1];
    const close = prev?.barEnd ? closing(prev.barEnd) : '';
    const open = m.barStart === '|:' ? '{' : m.barStart === '||' || i === 0 || (m.section && close !== ']') ? '[' : '';
    out += close + open || '|';
    if (i === 0) out += tsToken(song.timeSig);
    else if (m.timeSig && m.timeSig !== meter) out += tsToken(m.timeSig);
    if (m.timeSig) meter = m.timeSig;
    if (m.section) out += '*' + (m.section === 'Intro' ? 'i' : m.section === 'Verse' ? 'v' : m.section[0].toUpperCase());
    if (m.ending) out += 'N' + m.ending;
    if (m.segno) out += 'S';
    if (m.coda) out += 'Q';
    if (m.fermata) out += 'f';
    if (m.text) out += `<${m.text.replace(/[<>=]/g, '')}>`;
    if (m.simile) out += ' x  ';
    else if (m.nc) out += 'n' + ' '.repeat(m.chords.length - 1);
    else
      // one cell per beat: a chord or a space; "," separates adjacent chords without using a cell
      m.chords.forEach((c, k) => {
        out += c ? toIrealChord(c) + (m.chords[k + 1] ? ',' : '') : ' ';
      });
  });
  const last = song.measures[song.measures.length - 1];
  out += last?.barEnd ? closing(last.barEnd) : 'Z';
  return out;
}

function closing(e: Measure['barEnd']): string {
  return e === ':|' ? '}' : e === '||' ? ']' : e === '|]' ? 'Z' : '|';
}

function songRecord(song: Song): string {
  const [label, groove] = STYLE_EXPORT[song.style] ?? ['Medium Swing', 'Jazz-Medium Swing'];
  const composer = song.composer.trim().split(/\s+/);
  // an empty composer would create "===", which is the song separator
  const comp = composer.length === 2 ? `${composer[1]} ${composer[0]}` : song.composer.trim() || 'Unknown';
  const clean = (s: string) => s.replace(/=/g, '-');
  return [clean(exportTitle(song.title)), clean(comp), '', label, song.key, '', encodeMusic(songToIrealMusic(song)), groove, String(song.tempo), '0'].join('=');
}

/** A shareable irealb:// link for one song, or several songs as a playlist. */
export function exportIreal(songs: Song[], playlistName?: string): string {
  const body = songs.map(songRecord).join('===') + (songs.length > 1 || playlistName ? '===' + (playlistName ?? 'Playlist').replace(/=/g, '-') : '');
  return 'irealb://' + encodeURIComponent(body).replace(/'/g, '%27');
}
