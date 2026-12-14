import { mod, noteName, parseNote, pcName, pitchClass, shiftSpelled } from './notes';

export type Third = 'maj' | 'min' | 'sus4' | 'sus2' | 'none';
export type Fifth = 'P' | 'b' | '#';
export type Seventh = '' | 'b7' | 'M7' | 'd7' | '6';
export type Tension = 'b9' | '9' | '#9' | '11' | '#11' | 'b13' | '13' | 'add9';

export interface Quality {
  third: Third;
  fifth: Fifth;
  seventh: Seventh;
  ext: 0 | 9 | 11 | 13; // natural extension stacked on the seventh (9 means 7+9, ...)
  alt: boolean;
  tensions: Tension[]; // extra tensions written explicitly, canonical order
}

export interface Chord {
  root: string; // spelled, e.g. "Bb"
  q: Quality;
  bass?: string;
}

const TENSION_ORDER: Tension[] = ['add9', 'b9', '9', '#9', '11', '#11', 'b13', '13'];

const triad = (): Quality => ({ third: 'maj', fifth: 'P', seventh: '', ext: 0, alt: false, tensions: [] });

function normalize(s: string): string {
  return s
    .replace(/[△Δ∆]/g, '^')
    .replace(/[−–]/g, '-')
    .replace(/[øØ]/g, 'h')
    .replace(/°/g, 'o')
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .replace(/[()\s,]/g, '');
}

/** Parse the quality part of a chord symbol ("m7b5", "-7", "^9#11", "7alt"...). Returns null if unrecognized. */
export function parseQuality(input: string): Quality | null {
  let s = normalize(input);
  const q = triad();
  let maj = false;
  let dim = false;
  let half = false;
  const eat = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(s);
    if (m) s = s.slice(m[0].length);
    return m;
  };

  // Leading family marker
  if (eat(/^(maj|Maj|MAJ|Ma|ma|\^|M(?!aj))/)) maj = true;
  else if (eat(/^(min|mi|m|-)/)) {
    q.third = 'min';
    if (eat(/^(maj|Maj|Ma|ma|\^|M)/)) maj = true;
  } else if (eat(/^h/)) {
    half = true;
    q.third = 'min';
    q.fifth = 'b';
    q.seventh = 'b7';
  } else if (eat(/^(dim|o)/)) {
    dim = true;
    q.third = 'min';
    q.fifth = 'b';
  } else if (eat(/^(aug|\+)/)) {
    q.fifth = '#';
    if (eat(/^(maj|Maj|\^|M)/)) maj = true;
  }

  // Number
  let n = eat(/^(6\/9|69|13|11|9|7|6|5|2)/);
  if (n) {
    const num = n[1];
    if (num === '6/9' || num === '69') {
      q.seventh = '6';
      q.tensions.push('9');
    } else if (num === '6') q.seventh = '6';
    else if (num === '5') {
      q.third = 'none';
    } else if (num === '2') q.tensions.push('add9');
    else {
      q.seventh = maj ? 'M7' : dim ? 'd7' : 'b7';
      if (num !== '7') q.ext = Number(num) as 9 | 11 | 13;
    }
  } else if (maj) q.seventh = 'M7';
  else if (half) {
    /* already b7 */
  }

  // Modifiers
  while (s.length) {
    let m: RegExpExecArray | null;
    if ((m = eat(/^sus(2|4)?/))) q.third = m[1] === '2' ? 'sus2' : 'sus4';
    else if (eat(/^alt/)) q.alt = true;
    else if ((m = eat(/^add(9|2|11|13)/))) q.tensions.push(m[1] === '9' || m[1] === '2' ? 'add9' : (m[1] as Tension));
    else if ((m = eat(/^(b|#|\+|-)(5|9|11|13)/))) {
      const acc = m[1] === '+' || m[1] === '#' ? '#' : 'b';
      if (m[2] === '5') q.fifth = acc;
      else {
        const t = (acc + m[2]) as Tension;
        if (!TENSION_ORDER.includes(t)) return null;
        q.tensions.push(t);
      }
    } else if ((m = eat(/^(9|11|13)/))) q.tensions.push(m[1] as Tension);
    else if (eat(/^(maj7|Maj7|\^7|M7|\^)/)) {
      q.seventh = 'M7';
    } else if (eat(/^7/)) {
      if (!q.seventh || q.seventh === '6') q.seventh = 'b7';
    } else if (eat(/^(no3|omit3)/)) q.third = 'none';
    else if (eat(/^(\+|aug)$/)) q.fifth = '#';
    else return null;
  }
  q.tensions = TENSION_ORDER.filter((t) => q.tensions.includes(t));
  // "7(9,13)" style: fold natural tensions into the extension when a seventh is present
  if (q.seventh === 'b7' || q.seventh === 'M7') {
    for (const [t, e] of [['9', 9], ['11', 11], ['13', 13]] as const) {
      if (q.tensions.includes(t)) {
        q.tensions = q.tensions.filter((x) => x !== t);
        if (q.ext < e) q.ext = e;
      }
    }
  }
  return q;
}

export function parseChord(sym: string): Chord | null {
  sym = sym.replace('6/9', '69');
  const m = /^\s*([A-G](?:b|#|♭|♯)?)([^/]*)(?:\/([A-G](?:b|#|♭|♯)?))?\s*$/.exec(sym);
  if (!m) return null;
  const q = parseQuality(m[2]);
  if (!q) return null;
  const fix = (n: string) => n.replace('♭', 'b').replace('♯', '#');
  const c: Chord = { root: fix(m[1]), q };
  if (m[3]) c.bass = fix(m[3]);
  return c;
}

const isDom = (q: Quality) => q.seventh === 'b7' && q.third !== 'min';

/** Canonical plain-text quality: "m7", "maj9", "7b9#11", "m7b5", "dim7", "7sus4", "7alt". parseQuality(qualityText(q)) round-trips. */
export function qualityText(q: Quality): string {
  let s = '';
  const extOrSeven = q.ext ? String(q.ext) : '7';
  const halfDim = q.third === 'min' && q.fifth === 'b' && q.seventh === 'b7';
  const dimTriad = q.third === 'min' && q.fifth === 'b' && q.seventh === '';
  let fifthDone = false;
  if (q.third === 'none' && !q.seventh && !q.tensions.length) return '5';
  if (halfDim) {
    s = 'm' + extOrSeven + 'b5';
    fifthDone = true;
  } else if (q.seventh === 'd7') {
    s = 'dim7';
    fifthDone = true;
  } else if (dimTriad) {
    s = 'dim';
    fifthDone = true;
  } else {
    if (q.third === 'min') s += 'm';
    if (q.seventh === 'M7') s += q.third === 'min' ? 'Maj' + extOrSeven : 'maj' + extOrSeven;
    else if (q.seventh === 'b7') s += extOrSeven;
    else if (q.seventh === '6') s += q.tensions.includes('9') ? '69' : '6';
    else if (q.fifth === '#' && q.third === 'maj' && !q.tensions.length) {
      s += 'aug';
      fifthDone = true;
    }
  }
  if (q.alt) s += 'alt';
  if (!fifthDone && q.fifth !== 'P') s += q.fifth + '5';
  for (const t of q.tensions) {
    if (q.seventh === '6' && t === '9') continue;
    s += t === 'add9' ? 'add9' : t;
  }
  if (q.third === 'sus4') s += 'sus4';
  if (q.third === 'sus2') s += 'sus2';
  if (q.third === 'none' && s) s += 'no3';
  return s;
}

export function chordText(c: Chord): string {
  return c.root + qualityText(c.q) + (c.bass ? '/' + c.bass : '');
}

/** Normalize a typed chord symbol to canonical text; returns null if invalid. */
export function normalizeChord(sym: string): string | null {
  const c = parseChord(sym);
  return c ? chordText(c) : null;
}

/** Semitone intervals above the root (sorted, unique), including the root (0). */
export function intervals(q: Quality): number[] {
  const out = new Set<number>([0]);
  if (q.third === 'maj') out.add(4);
  else if (q.third === 'min') out.add(3);
  else if (q.third === 'sus4') out.add(5);
  else if (q.third === 'sus2') out.add(2);
  if (!q.alt) out.add(q.fifth === 'P' ? 7 : q.fifth === 'b' ? 6 : 8);
  if (q.seventh === 'b7') out.add(10);
  else if (q.seventh === 'M7') out.add(11);
  else if (q.seventh === 'd7') out.add(9);
  else if (q.seventh === '6') out.add(9);
  const has = (t: Tension) => q.tensions.includes(t);
  if (q.ext >= 9 && !has('b9') && !has('#9')) out.add(14);
  if (q.ext >= 11 && !has('#11') && (q.third !== 'maj' || q.ext === 11)) out.add(17);
  if (q.ext >= 13 && !has('b13')) out.add(21);
  const T: Record<Tension, number> = { b9: 13, '9': 14, add9: 14, '#9': 15, '11': 17, '#11': 18, b13: 20, '13': 21 };
  for (const t of q.tensions) out.add(T[t]);
  if (q.alt) [13, 15, 18, 20].forEach((i) => out.add(i));
  return [...out].sort((a, b) => a - b);
}

/** Spell a pitch class as a degree of this chord: C7's 10 is B♭ (♭7), F♯°7's 9 is E♭ (𝄫7), C7♯9's 3 is D♯. */
export function spellChordTone(c: Chord, p: number): string {
  const root = parseNote(c.root);
  const i = mod(p - pitchClass(c.root), 12);
  if (!root) return pcName(p, true);
  const q = c.q;
  const hasP5 = q.fifth === 'P';
  // degree (letters above the root) for each interval, chosen from the chord's own structure
  const deg = [
    0,
    1, // ♭9
    1, // 9 / sus2
    q.third === 'maj' ? 1 : 2, // ♯9 on a major-third chord, else minor third
    2,
    3, // 11 / sus4
    hasP5 || q.third === 'none' ? 3 : 4, // ♯11 beside a perfect fifth, else ♭5
    4,
    hasP5 ? 5 : 4, // ♭13 beside a perfect fifth, else ♯5
    q.seventh === 'd7' ? 6 : 5, // 𝄫7 in a diminished seventh, else 6/13
    6,
    6,
  ][i];
  const name = noteName(shiftSpelled(root, deg, i));
  return name.length > 2 ? pcName(p, c.root.includes('b')) : name; // avoid double accidentals in labels
}

export function chordPitchClasses(c: Chord): number[] {
  const r = pitchClass(c.root);
  return intervals(c.q).map((i) => (r + i) % 12);
}

export type Family = 'maj' | 'dom' | 'min' | 'hdim' | 'dim' | 'aug' | 'sus' | 'minmaj';

export function family(q: Quality): Family {
  if (q.third === 'min' && q.fifth === 'b' && q.seventh === 'b7') return 'hdim';
  if (q.third === 'min' && q.fifth === 'b') return 'dim';
  if (q.third === 'min') return q.seventh === 'M7' ? 'minmaj' : 'min';
  if (q.third === 'sus4' || q.third === 'sus2') return q.seventh === 'b7' ? 'sus' : q.seventh === 'M7' ? 'maj' : 'sus';
  if (q.seventh === 'b7') return 'dom';
  if (q.fifth === '#' && q.seventh !== 'M7') return 'aug';
  return 'maj';
}

export { isDom };

/** Display parts for typeset chord symbols. style 'jazz' uses △ − ø °, 'text' uses maj m m7b5 dim. */
export interface ChordDisplay {
  root: string; // letter
  acc: string; // ♭ / ♯ / ''
  qual: string; // baseline-level quality marker (−, m, ø, °, +)
  sup: string; // superscript (7, △7, ♭9♯11, sus4 ...)
  bass: string; // e.g. "/E♭" or ""
}

const glyph = (s: string) => s.replace(/b(?=\d)/g, '♭').replace(/#/g, '♯');
const accGlyph = (a: string) => a.replace('bb', '𝄫').replace('##', '𝄪').replace('b', '♭').replace('#', '♯');

export function chordDisplay(c: Chord, style: 'jazz' | 'text' = 'jazz'): ChordDisplay {
  const n = parseNote(c.root)!;
  const root = c.root[0];
  const acc = accGlyph(c.root.slice(1));
  const q = c.q;
  let qual = '';
  let sup = '';
  const fam = family(q);
  const extOrSeven = q.ext ? String(q.ext) : '7';
  let fifthDone = false;
  if (style === 'jazz') {
    if (fam === 'hdim') {
      qual = 'ø';
      sup = q.ext ? String(q.ext) : '';
      fifthDone = true;
    } else if (fam === 'dim') {
      qual = '°';
      sup = q.seventh === 'd7' ? '7' : q.seventh === 'M7' ? '△7' : '';
      fifthDone = true;
    } else {
      if (q.third === 'min') qual = '−';
      if (q.seventh === 'M7') sup = '△' + (q.ext ? q.ext : '7');
      else if (q.seventh === 'b7') sup = extOrSeven;
      else if (q.seventh === '6') sup = q.tensions.includes('9') ? '6/9' : '6';
      if (q.fifth === '#' && q.third === 'maj' && q.seventh !== 'M7' && !q.alt) {
        qual = '+';
        fifthDone = true;
      }
    }
  } else {
    const t = qualityText(q);
    return { root, acc, qual: '', sup: glyph(t), bass: c.bass ? '/' + c.bass[0] + accGlyph(c.bass.slice(1)) : '' };
  }
  if (q.alt) sup += 'alt';
  if (!fifthDone && q.fifth !== 'P') sup += glyph(q.fifth + '5');
  for (const t of q.tensions) {
    if (q.seventh === '6' && t === '9') continue;
    sup += t === 'add9' ? 'add9' : glyph(t);
  }
  if (q.third === 'sus4') sup += 'sus';
  if (q.third === 'sus2') sup += 'sus2';
  if (q.third === 'none') sup = sup ? sup + 'no3' : '5';
  void n;
  return { root, acc, qual, sup, bass: c.bass ? '/' + c.bass[0] + accGlyph(c.bass.slice(1)) : '' };
}

/** Plain-string rendering of the display parts (for aria labels and tests). */
export function displayString(c: Chord, style: 'jazz' | 'text' = 'jazz'): string {
  const d = chordDisplay(c, style);
  return d.root + d.acc + d.qual + d.sup + d.bass;
}

/** Spoken label for screen readers, e.g. "B flat minor 7". */
export function spokenChord(c: Chord): string {
  const acc = (a: string) => a.replace('bb', ' double flat').replace('##', ' double sharp').replace('b', ' flat').replace('#', ' sharp');
  const t = qualityText(c.q)
    .replace(/^m(?!aj)/, ' minor ')
    .replace('Maj', ' major ')
    .replace('maj', ' major ')
    .replace('dim', ' diminished ')
    .replace('aug', ' augmented ')
    .replace(/b(\d)/g, ' flat $1')
    .replace(/#(\d)/g, ' sharp $1');
  return (c.root[0] + acc(c.root.slice(1)) + ' ' + t + (c.bass ? ' over ' + c.bass[0] + acc(c.bass.slice(1)) : '')).replace(/\s+/g, ' ').trim();
}
