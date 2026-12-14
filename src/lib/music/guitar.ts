// Guitar chord shapes found by search, so every chord quality (including alterations) gets a diagram.
import { chordPitchClasses, intervals, type Chord } from './chord';
import { mod, pitchClass } from './notes';

export const TUNING = [40, 45, 50, 55, 59, 64]; // E A D G B E, low to high

export interface Fingering {
  frets: (number | null)[]; // per string low E -> high E; null = muted, 0 = open
  score: number;
}

/** Pitch classes that must sound for the chord to read correctly. */
function required(c: Chord): number[] {
  const r = pitchClass(c.root);
  const ints = intervals(c.q);
  const req = new Set<number>([mod(r, 12)]);
  const third = ints.find((i) => i >= 2 && i <= 5);
  if (third !== undefined) req.add(mod(r + third, 12));
  const seventh = ints.find((i) => i >= 9 && i <= 11);
  if (seventh !== undefined) req.add(mod(r + seventh, 12));
  if (c.q.fifth !== 'P' && !c.q.alt) req.add(mod(r + (c.q.fifth === 'b' ? 6 : 8), 12));
  const color = ints.filter((i) => i > 12);
  if (color.length) req.add(mod(r + (c.q.alt || c.q.tensions.length ? color.find((i) => [13, 15, 18, 20].includes(i)) ?? color[color.length - 1] : color[color.length - 1]), 12));
  if (!seventh && !color.length) req.add(mod(r + (ints.find((i) => i >= 6 && i <= 8) ?? 7), 12));
  return [...req];
}

export function guitarShapes(c: Chord, count = 3): Fingering[] {
  const allowed = new Set(chordPitchClasses(c));
  const bassPc = pitchClass(c.bass ?? c.root);
  allowed.add(bassPc);
  const req = required(c);
  const results: Fingering[] = [];
  for (let bs = 0; bs <= 2; bs++) {
    for (let f = 0; f <= 11; f++) {
      if (mod(TUNING[bs] + f, 12) !== bassPc) continue;
      const frets: (number | null)[] = Array(6).fill(null);
      frets[bs] = f;
      const walk = (s: number) => {
        if (s === 6) {
          results.push({ frets: [...frets], score: score(frets, req, f) });
          return;
        }
        walkOpts(s).forEach((opt) => {
          frets[s] = opt;
          if (spanOk(frets)) walk(s + 1);
        });
        frets[s] = null;
      };
      const walkOpts = (s: number): (number | null)[] => {
        const opts: (number | null)[] = [null];
        for (let x = Math.max(0, f - 3); x <= f + 4; x++) {
          if (allowed.has(mod(TUNING[s] + x, 12))) opts.push(x);
        }
        if (f > 4 && allowed.has(mod(TUNING[s], 12)) && !opts.includes(0)) opts.push(0);
        return opts;
      };
      walk(bs + 1);
    }
  }
  results.sort((a, b) => a.score - b.score);
  const out: Fingering[] = [];
  for (const r of results) {
    if (r.score >= 1e6) break;
    const key = r.frets.join(',');
    if (out.some((o) => o.frets.join(',') === key)) continue;
    // keep shapes in different positions
    const lo = minFret(r.frets);
    if (out.some((o) => Math.abs(minFret(o.frets) - lo) < 2)) continue;
    out.push(r);
    if (out.length >= count) break;
  }
  return out;
}

const minFret = (fr: (number | null)[]) => Math.min(...fr.filter((x): x is number => x !== null && x > 0), 99);

function spanOk(fr: (number | null)[]): boolean {
  const pressed = fr.filter((x): x is number => x !== null && x > 0);
  if (!pressed.length) return true;
  return Math.max(...pressed) - Math.min(...pressed) <= 3;
}

function score(fr: (number | null)[], req: number[], bassFret: number): number {
  const played = fr.map((x, s) => (x === null ? null : TUNING[s] + x));
  const notes = played.filter((x): x is number => x !== null);
  const pcs = notes.map((n) => mod(n, 12));
  if (!req.every((p) => pcs.includes(p))) return 1e6;
  if (notes.length < 3) return 1e6;
  if (Math.min(...notes) !== notes[0]) return 1e6; // an open string must not sound below the bass
  const pressed = fr.filter((x): x is number => x !== null && x > 0);
  const lowest = Math.min(...pressed, 99);
  const atLowest = pressed.filter((x) => x === lowest).length;
  const fingers = pressed.length - (atLowest > 1 ? atLowest - 1 : 0);
  if (fingers > 4) return 1e6;
  let sc = 0;
  const first = fr.findIndex((x) => x !== null);
  const last = 5 - [...fr].reverse().findIndex((x) => x !== null);
  for (let s = first; s <= last; s++) if (fr[s] === null) sc += 2.5; // muted inner string
  if (notes.length < 4) sc += 3;
  else if (notes.length === 4) sc += 0.6;
  sc += (pcs.length - new Set(pcs).size) * 0.4; // doublings
  sc += bassFret * 0.12;
  if (pressed.length && Math.max(...pressed) - lowest === 3) sc += 1;
  return sc;
}
