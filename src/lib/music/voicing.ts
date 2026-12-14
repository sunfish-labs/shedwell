import { family, type Chord, type Quality } from './chord';
import { pitchClass } from './notes';

// Piano voicings: rootless "A/B" voicings for 7th chords (3rd and 7th as the core),
// chosen per chord by minimal voice movement from the previous voicing.

type Degree = '1' | '3' | '5' | '6' | '7' | '9' | '11' | '13';

/** Semitones above the root for a chord degree, honoring the chord's alterations. */
export function degreeInterval(deg: Degree, q: Quality): number {
  const has = (t: string) => q.tensions.includes(t as never);
  switch (deg) {
    case '1':
      return 0;
    case '3':
      return q.third === 'min' ? 3 : q.third === 'sus4' ? 5 : q.third === 'sus2' ? 2 : 4;
    case '5':
      if (q.alt) return 8;
      return q.fifth === 'b' ? 6 : q.fifth === '#' ? 8 : 7;
    case '6':
      return 9;
    case '7':
      return q.seventh === 'M7' ? 11 : q.seventh === 'd7' || q.seventh === '6' ? 9 : 10;
    case '9':
      if (has('b9')) return 1;
      if (has('#9') || q.alt) return 3;
      return 2;
    case '11':
      return has('#11') ? 6 : 5;
    case '13':
      if (has('b13') || q.alt || q.fifth === '#') return 8;
      return 9;
  }
}

/** Degree templates (low to high) for a chord: rootless A and B forms. */
export function templates(q: Quality, colorize = true): Degree[][] {
  const fam = family(q);
  const sharp11 = q.tensions.includes('#11');
  switch (fam) {
    case 'dom':
      if (q.fifth === 'b' && !q.alt) return [['3', '5', '7', '9'], ['7', '9', '3', '5']];
      if (sharp11) return [['3', '11', '7', '9'], ['7', '9', '3', '13']];
      return [['3', '13', '7', '9'], ['7', '9', '3', '13']];
    case 'sus':
      return [['3', '5', '7', '9'], ['7', '9', '3', '5']];
    case 'maj':
    case 'min':
    case 'minmaj': {
      if (!q.seventh && !colorize) return [['1', '3', '5'], ['3', '5', '1'], ['5', '1', '3']];
      const seventh: Degree = q.seventh === '6' || !q.seventh ? '6' : '7';
      const fifth: Degree = sharp11 ? '11' : '5';
      return [['3', fifth, seventh, '9'], [seventh, '9', '3', fifth]];
    }
    case 'hdim':
      return [['3', '5', '7', '1'], ['5', '7', '1', '3']];
    case 'dim':
      if (!q.seventh) return [['1', '3', '5'], ['3', '5', '1'], ['5', '1', '3']];
      return [['1', '3', '5', '7'], ['3', '5', '7', '1'], ['5', '7', '1', '3'], ['7', '1', '3', '5']];
    case 'aug':
      return [['1', '3', '5'], ['3', '5', '1'], ['5', '1', '3']];
  }
}

/** Stack interval classes upward starting at absolute midi `start` for the first. */
function stack(pcs: number[], startMidi: number): number[] {
  const out = [startMidi];
  for (let i = 1; i < pcs.length; i++) {
    let n = out[i - 1] + 1;
    while ((n - pcs[i]) % 12 !== 0) n++;
    out.push(n);
  }
  return out;
}

export interface VoicingOpts {
  low: number; // lowest allowed bottom note
  high: number; // highest allowed top note
  center: number; // preferred average pitch
  colorize: boolean; // add 6/9 color to plain triads
}

export const DEFAULT_VOICING: VoicingOpts = { low: 48, high: 77, center: 62, colorize: true };

export function candidates(c: Chord, opts: VoicingOpts = DEFAULT_VOICING): number[][] {
  const r = pitchClass(c.root);
  const out: number[][] = [];
  for (const t of templates(c.q, opts.colorize)) {
    const pcs = t.map((d) => (r + degreeInterval(d, c.q)) % 12);
    for (let base = opts.low; base < opts.low + 12; base++) {
      if ((base - pcs[0]) % 12 !== 0) continue;
      for (let oct = 0; oct < 3; oct++) {
        const v = stack(pcs, base + 12 * oct);
        if (v[0] >= opts.low && v[v.length - 1] <= opts.high) out.push(v);
      }
    }
  }
  return out;
}

/** Sum of absolute movement between two voicings (compared low-to-high, padding the shorter one). */
export function movement(a: number[], b: number[]): number {
  const n = Math.max(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs((a[Math.min(i, a.length - 1)] ?? 0) - (b[Math.min(i, b.length - 1)] ?? 0));
  return sum;
}

/** Choose the voicing for `c` that moves least from `prev`, staying near the preferred register. */
export function voiceLead(c: Chord, prev: number[] | null, opts: VoicingOpts = DEFAULT_VOICING, jitter = 0): number[] {
  const cands = candidates(c, opts);
  if (!cands.length) return [];
  let best = cands[0];
  let bestCost = Infinity;
  for (const v of cands) {
    const avg = v.reduce((s, x) => s + x, 0) / v.length;
    const drift = Math.abs(avg - opts.center);
    const cost = (prev && prev.length ? movement(prev, v) : 0) + drift * 0.6 + jitter * Math.random();
    if (cost < bestCost) {
      bestCost = cost;
      best = v;
    }
  }
  return best;
}

/** A complete two-hand voicing for display: bass root in the left hand plus the rootless voicing. */
export function displayVoicing(c: Chord): { left: number[]; right: number[] } {
  const bassPc = pitchClass(c.bass ?? c.root);
  let left = 36 + bassPc;
  if (left < 40) left += 12;
  const right = voiceLead(c, null, { low: 50, high: 74, center: 62, colorize: true });
  return { left: [left], right };
}
