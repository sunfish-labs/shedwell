import { describe, expect, it } from 'vitest';
import { toWav } from './wav';

describe('toWav', () => {
  it('writes a stereo 16-bit header and clipped, interleaved samples', () => {
    const chans = [new Float32Array([0, 1, 2]), new Float32Array([-1, 0.5, -2])];
    const v = new DataView(toWav({ numberOfChannels: 2, sampleRate: 48000, length: 3, getChannelData: (c) => chans[c] }));
    const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(o + i)));
    expect([tag(0), tag(8), tag(36)]).toEqual(['RIFF', 'WAVE', 'data']);
    expect(v.byteLength).toBe(44 + 12);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect([0, 1, 2, 3, 4, 5].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, -32768, 32767, 16383, 32767, -32768]);
  });
});
