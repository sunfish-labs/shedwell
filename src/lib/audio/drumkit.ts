// Recorded drum kit (CC0: Virtuosity Drums, Swirly Drums brushes, VCSL shaker; see CREDITS.md).
// Files are built by scripts/build-drum-samples.py as public/samples/drums/<voice>_<layer>_<roundRobin>.mp3.
import type { DrumVoice } from './arranger';

/** Round robins per velocity layer (soft to loud), as printed by the build script. */
export const DRUM_LAYERS: Partial<Record<DrumVoice, number[]>> = {
  ride: [2, 2, 2], hhClosed: [2, 2], hhFoot: [2, 2], hhOpen: [1, 1], kick: [2, 2, 2], snare: [1, 1, 1, 1],
  rim: [1, 1], tom: [1, 1], crash: [1, 1], shaker: [2], brushTap: [2, 2, 2], brush: [2, 2],
};

/** Voices with no samples of their own borrow another's. */
const ALIAS: Partial<Record<DrumVoice, DrumVoice>> = { stick: 'rim' };

/** Loudness (RMS of the first 200 ms, dBFS) of each voice's loudest layer at velocity 1, measured from the synth kit it
 * replaces so the mix balance stays close. Spiky sounds (ride, hats) are held lower by PEAK_CEILING_DB. */
const TARGET_DB: Partial<Record<DrumVoice, number>> = {
  ride: -21.3, hhClosed: -24.2, hhFoot: -26, hhOpen: -18.5, kick: -9.4, snare: -18.9, rim: -25.3, tom: -10.5, crash: -15.8, shaker: -26.7, brushTap: -22.4, brush: -20.8,
};
const PEAK_CEILING_DB = -1;

/** Fraction of the recorded loudness drop between layers that is kept (1 = as recorded). Lower keeps ghost notes audible. */
const LAYER_SPREAD = 0.5;

export const drumSampleUrls = (base: string) =>
  Object.entries(DRUM_LAYERS).flatMap(([v, rrs]) => rrs!.flatMap((n, l) => Array.from({ length: n }, (_, r) => `${base}samples/drums/${v}_${l + 1}_${r + 1}.mp3`)));

interface Layer {
  takes: AudioBuffer[];
  peak: number;
  rms: number; // first 200 ms
}

/** Velocity-layered, round-robin drum sampler. play() returns null until a voice is loaded, so callers fall back to the synth kit. */
export class DrumSampler {
  private layers = new Map<DrumVoice, Layer[]>();
  private rr = new Map<DrumVoice, number>();
  private loading: Promise<void> | null = null;
  ready = false;

  constructor(private ctx: BaseAudioContext, private base: string) {}

  load(): Promise<void> {
    this.loading ??= Promise.all(
      Object.entries(DRUM_LAYERS).map(async ([voice, rrs]) => {
        try {
          const layers = await Promise.all(
            rrs!.map(async (n, l) => {
              const takes = await Promise.all(
                Array.from({ length: n }, async (_, r) => {
                  const res = await fetch(`${this.base}samples/drums/${voice}_${l + 1}_${r + 1}.mp3`);
                  if (!res.ok) throw new Error(res.statusText);
                  return this.ctx.decodeAudioData(await res.arrayBuffer());
                }),
              );
              return { takes, ...levelOf(takes[0]) };
            }),
          );
          this.layers.set(voice as DrumVoice, layers);
        } catch {
          /* this voice keeps the synth fallback */
        }
      }),
    ).then(() => {
      this.ready = this.layers.size === Object.keys(DRUM_LAYERS).length;
    });
    return this.loading;
  }

  /** Pick the buffer and gain for a hit, or null if the voice is not loaded. */
  pick(voice: DrumVoice, vel: number): { buffer: AudioBuffer; gain: number } | null {
    const v = ALIAS[voice] ?? voice;
    const layers = this.layers.get(v);
    if (!layers) return null;
    return chooseHit(layers, vel, TARGET_DB[v] ?? -6, () => {
      const n = (this.rr.get(v) ?? 0) + 1;
      this.rr.set(v, n);
      return n;
    });
  }
}

function levelOf(b: AudioBuffer): { peak: number; rms: number } {
  const d = b.getChannelData(0);
  const n = Math.min(d.length, Math.round(b.sampleRate * 0.2));
  let peak = 1e-6;
  let ss = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) ss += d[i] * d[i];
  return { peak, rms: Math.sqrt(ss / n) || 1e-6 };
}

/** Layer by velocity band, alternate takes, and scale so the top layer at velocity 1 has RMS targetDb (peak capped). Exported for tests. */
export function chooseHit(layers: Layer[], vel: number, targetDb: number, counter: () => number): { buffer: AudioBuffer; gain: number } {
  const v = Math.max(0.02, Math.min(1, vel));
  const li = Math.min(layers.length - 1, Math.floor(v * layers.length));
  const layer = layers[li];
  const top = layers[layers.length - 1];
  const db = (x: number) => Math.pow(10, x / 20);
  const topGain = Math.min(db(targetDb) / top.rms, db(PEAK_CEILING_DB) / top.peak);
  // keep part of the layer's natural level drop below the top layer, then follow velocity within the band
  const gain = topGain * Math.pow(layer.rms / top.rms, LAYER_SPREAD - 1) * Math.pow(v, 0.8);
  return { buffer: layer.takes[counter() % layer.takes.length], gain };
}
