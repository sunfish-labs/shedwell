// Styles are plain JSON files in ./styles. Adding a style = adding a file; nothing else to register.

export interface PianoHit {
  t: number; // beat position in the bar (x.5 = swung 8th in swing feels)
  d: number; // duration in beats
  v: number; // velocity 0..1
  ant?: boolean; // anticipation: voice the chord of the next beat
}
export interface BassHit {
  t: number;
  deg: 'R' | '3' | '5' | '-5' | '7' | '8' | 'A';
  d: number;
}
export interface Weighted<T> {
  w: number;
  hits: T[];
}
export type DrumPattern = { w: number } & Record<string, string | number>;

export interface StyleDef {
  id: string;
  name: string;
  /** Short label for tight spaces (phone transport). */
  short?: string;
  order: number;
  feel: 'swing' | 'straight';
  swing: number; // long-short ratio for swung 8ths at the style's default tempo (0.5 = straight)
  tempo: number;
  tempoRange: [number, number];
  meter: string;
  bass: { mode: 'walk' | 'two' | 'pattern'; skipChance?: number; pickupChance?: number; patterns?: Weighted<BassHit>[] };
  piano: { register: [number, number]; roll?: number; colorize?: boolean; patterns: Weighted<PianoHit>[] };
  drums: {
    grid: number; // characters per bar
    bars?: number;
    brushes?: boolean;
    grooves: DrumPattern[];
    fills: DrumPattern[];
    fillEvery: number;
    crashOnSection: boolean;
  };
}

const files = import.meta.glob<StyleDef>('./styles/*.json', { eager: true, import: 'default' });

export const STYLES: Record<string, StyleDef> = Object.fromEntries(Object.values(files).map((s) => [s.id, s]));

export const STYLE_LIST: StyleDef[] = Object.values(STYLES).sort((a, b) => a.order - b.order);

export function getStyle(id: string): StyleDef {
  return STYLES[id] ?? STYLES['medium-swing'];
}

/** Swing ratio at a tempo: swing flattens as tempo rises. */
/** Swung 8th position (0.5 = straight, 0.667 = triplet). `adjust` is the user's feel offset from the practice settings. */
export function swingAt(style: StyleDef, tempo: number, adjust = 0): number {
  if (style.feel !== 'swing') return 0.5;
  const base = Math.max(0.53, Math.min(0.7, style.swing - (tempo - style.tempo) * 0.0005));
  return Math.max(0.5, Math.min(0.7, base + adjust));
}
