export type BarStart = '|:' | '||';
export type BarEnd = ':|' | '||' | '|]';

export interface Measure {
  /** One slot per beat. A chord symbol starts there; null holds the previous chord. */
  chords: (string | null)[];
  section?: string; // rehearsal mark: "A", "B", "Intro", "Verse"...
  barStart?: BarStart;
  barEnd?: BarEnd;
  ending?: number; // volta bracket starts here (1., 2., 3.)
  segno?: boolean;
  coda?: boolean;
  fermata?: boolean;
  timeSig?: string; // set where the meter changes, e.g. "3/4"
  simile?: boolean; // "%" repeat the previous measure
  nc?: boolean; // N.C. (no chord)
  text?: string; // free text: "D.S. al Coda", "Fine", "D.C. al Fine"...
}

export interface Song {
  id: string;
  title: string;
  composer: string;
  style: string; // style id, e.g. "medium-swing"
  key: string; // e.g. "F", "C-"
  tempo: number;
  timeSig: string; // starting meter, "4/4"
  measures: Measure[];
  tags: string[];
  notes?: string;
  source?: 'seed' | 'user' | 'import';
  created: number;
  updated: number;
}

export const NC = 'NC';

export function beatsOf(ts: string): number {
  const n = parseInt(ts.split('/')[0], 10);
  return n > 0 && n <= 16 ? n : 4;
}

/** Meter in effect at each measure. */
export function meters(song: Song): string[] {
  let cur = song.timeSig || '4/4';
  return song.measures.map((m) => (cur = m.timeSig || cur));
}

/**
 * Every slot resolved to a sounding chord symbol (or NC), carrying chords across
 * holds and expanding simile measures.
 */
export function resolveSlots(song: Song): string[][] {
  const out: string[][] = [];
  let last = NC;
  for (const m of song.measures) {
    let slots: string[];
    if (m.simile && out.length) {
      const prev = out[out.length - 1];
      slots = m.chords.map((_, i) => prev[Math.min(i, prev.length - 1)]);
    } else if (m.nc) slots = m.chords.map(() => NC);
    else slots = m.chords.map((c) => (c ? (last = c) : last));
    if (slots.length) last = slots[slots.length - 1];
    out.push(slots);
  }
  return out;
}

const isJump = (t?: string) => !!t && /\b(D\.?\s?S\.?|D\.?\s?C\.?|Dal Segno|Da Capo)/i.test(t);
const isDS = (t?: string) => !!t && /\b(D\.?\s?S\.?|Dal Segno)/i.test(t);
const isFineJump = (t?: string) => !!t && /al\s+Fine/i.test(t);
const isFine = (t?: string) => !!t && /^\s*Fine\s*$/i.test(t);

/**
 * Playback order of measure indices for one chorus. Repeats and endings are
 * taken every chorus; D.S./D.C. jumps and the coda only on the final chorus
 * (earlier choruses stop at the jump sign and skip the coda section).
 */
export function unroll(song: Song, finalChorus = true): number[] {
  const ms = song.measures;
  const n = ms.length;
  const out: number[] = [];
  const jumpAt = ms.findIndex((m) => isJump(m.text));
  const codaMarks = ms.map((m, i) => (m.coda ? i : -1)).filter((i) => i >= 0);
  // The coda section starts at the last coda sign after the jump (or the 2nd coda sign overall).
  const codaTarget = codaMarks.find((i) => i > Math.max(jumpAt, codaMarks[0] ?? -1)) ?? -1;
  const segnoAt = ms.findIndex((m) => m.segno);
  const end = !finalChorus && jumpAt >= 0 ? jumpAt + 1 : !finalChorus && codaTarget >= 0 ? codaTarget : n;

  const maxEndingFrom = (start: number, after: number) => {
    let max = 0;
    for (let j = start; j < n; j++) {
      if (j > after && !ms[j].ending && (ms[j].barStart === '|:' || ms[j].section)) break;
      if (ms[j].ending) max = Math.max(max, ms[j].ending!);
    }
    return Math.max(2, max);
  };
  const findEnding = (from: number, num: number) => {
    for (let j = from + 1; j < n; j++) if (ms[j].ending === num) return j;
    return -1;
  };
  const lastEndingInGroup = (from: number) => {
    let best = from;
    for (let j = from + 1; j < n; j++) {
      if (ms[j].ending && ms[j].ending! > ms[best].ending!) best = j;
      else if (ms[j].section || ms[j].barStart === '|:') break;
    }
    return best;
  };

  let i = 0;
  let repeatStart = 0;
  let pass = 1;
  let secondTime = false; // after a D.S./D.C. jump: no repeats, last endings
  let jumped = false;
  let guard = 0;
  while (i < end && guard++ < 10000) {
    const m = ms[i];
    if (m.barStart === '|:' && !jumped && !secondTime) {
      repeatStart = i;
      pass = 1;
    }
    jumped = false;
    if (m.ending) {
      if (secondTime) {
        const last = lastEndingInGroup(i);
        if (last !== i) {
          i = last;
          continue;
        }
      } else if (m.ending !== pass) {
        const j = findEnding(i, pass);
        if (j > i) {
          i = j;
          continue;
        }
      }
    }
    out.push(i);
    if (finalChorus && secondTime && m.coda && codaTarget > i) {
      i = codaTarget;
      continue;
    }
    if (finalChorus && secondTime && isFine(m.text)) break;
    if (m.barEnd === ':|' && !secondTime) {
      if (pass < maxEndingFrom(repeatStart, i)) {
        pass++;
        i = repeatStart;
        jumped = true;
        continue;
      }
      pass = 1;
    }
    if (finalChorus && i === jumpAt && !secondTime) {
      secondTime = true;
      i = isDS(m.text) && segnoAt >= 0 ? segnoAt : 0;
      if (isFineJump(m.text) && !ms.some((x) => isFine(x.text))) break;
      continue;
    }
    i++;
  }
  return out;
}

export function emptyMeasure(beats = 4): Measure {
  return { chords: Array(beats).fill(null) };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function newSong(partial: Partial<Song> = {}): Song {
  const now = Date.now();
  return {
    id: uid(),
    title: 'Untitled',
    composer: '',
    style: 'medium-swing',
    key: 'C',
    tempo: 120,
    timeSig: '4/4',
    measures: Array.from({ length: 8 }, () => emptyMeasure()),
    tags: [],
    source: 'user',
    created: now,
    updated: now,
    ...partial,
  };
}

/** Distribute n chords over b beat slots the way lead sheets do (2 in 4/4 -> 2+2, 3 in 4/4 -> 2+1+1). */
export function slotPositions(n: number, b: number): number[] {
  return Array.from({ length: n }, (_, i) => Math.ceil((i * b) / n - 1e-9));
}
