import { describe, expect, it } from 'vitest';
import { DRUM_LAYERS, chooseHit, drumSampleUrls } from './drumkit';
import { STYLE_LIST } from './styles';

const fake = (peak: number, id: string) => ({ peak, takes: [{ id } as unknown as AudioBuffer, { id: id + 'b' } as unknown as AudioBuffer] });
const layers = [fake(0.05, 'soft'), fake(0.2, 'mid'), fake(0.8, 'loud')];
const db = (g: number) => 20 * Math.log10(g);

describe('drum sampler', () => {
  it('picks the layer by velocity band', () => {
    const id = (v: number) => (chooseHit(layers, v, -6, () => 0).buffer as unknown as { id: string }).id;
    expect([id(0.1), id(0.4), id(0.7), id(1)]).toEqual(['soft', 'mid', 'loud', 'loud']);
  });
  it('alternates round-robin takes', () => {
    let n = 0;
    const ids = [0, 1, 2].map(() => (chooseHit(layers, 0.9, -6, () => ++n).buffer as unknown as { id: string }).id);
    expect(ids).toEqual(['loudb', 'loud', 'loudb']);
  });
  it('the loudest layer at velocity 1 peaks at the target level', () => {
    const { gain } = chooseHit(layers, 1, -6, () => 0);
    expect(db(gain * 0.8)).toBeCloseTo(-6, 5);
  });
  it('soft layers stay quieter, but keep only half the recorded drop', () => {
    const soft = chooseHit(layers, 0.3, -6, () => 0);
    const out = db(soft.gain * 0.05); // played level of the soft layer
    const recordedDrop = db(0.8 / 0.05); // 24 dB
    expect(out).toBeLessThan(-6 - recordedDrop / 2 + 1);
    expect(out).toBeGreaterThan(-6 - recordedDrop);
  });
  it('every sample file exists', () => {
    const onDisk = Object.keys(import.meta.glob('/public/samples/drums/*.mp3')).map((k) => k.replace('/public', ''));
    expect(onDisk.sort()).toEqual(drumSampleUrls('/').sort());
  });
  it('every drum voice the styles use has recorded samples', () => {
    const used = new Set<string>();
    for (const s of STYLE_LIST) for (const g of [...s.drums.grooves, ...s.drums.fills]) for (const k of Object.keys(g)) if (k !== 'w') used.add(s.drums.brushes && k === 'snare' ? 'brushTap' : k);
    for (const v of used) expect(Object.keys(DRUM_LAYERS), v).toContain(v);
  });
});
