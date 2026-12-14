import { describe, expect, it } from 'vitest';
import { renderPerformance, toMidi } from './midi';
import { toMusicXml } from './musicxml';
import { parseChartText } from '../music/chartText';

const song = parseChartText(`Title: Test & Co
Key: Bb
|: [A] Bbmaj7 | Cm7 F7 | 1. Dm7 G7b9 | Cm7 F7 :| 2. Cm7 F7 | Bb6 |]`).song;
const settings = { style: 'medium-swing', tempo: 160, choruses: 2, countInBars: 1, loop: null, startMeasure: 0, tempoStep: 10, keyStep: 0, allKeys: false, transpose: 0 };

describe('MIDI export', () => {
  it('writes a valid type-1 file with a tempo per chorus and three instrument tracks', () => {
    const perf = renderPerformance(song, settings);
    expect(perf.tempos.map((t) => t.bpm)).toEqual([160, 160, 170]);
    const bytes = toMidi(song, perf);
    const str = (o: number) => String.fromCharCode(...bytes.slice(o, o + 4));
    expect(str(0)).toBe('MThd');
    expect(bytes[11]).toBe(4);
    // walk the chunks
    let o = 14;
    let tracks = 0;
    while (o < bytes.length) {
      expect(str(o)).toBe('MTrk');
      const len = (bytes[o + 4] << 24) | (bytes[o + 5] << 16) | (bytes[o + 6] << 8) | bytes[o + 7];
      expect(bytes[o + 8 + len - 3]).toBe(0xff);
      expect(bytes[o + 8 + len - 2]).toBe(0x2f);
      o += 8 + len;
      tracks++;
    }
    expect(tracks).toBe(4);
    expect(o).toBe(bytes.length);
  });
});

describe('MusicXML export', () => {
  const xml = toMusicXml(song);
  it('has the form and chords', () => {
    expect(xml).toContain('<work-title>Test &amp; Co</work-title>');
    expect(xml).toContain('<fifths>-2</fifths>');
    expect(xml).toContain('<repeat direction="forward"/>');
    expect(xml).toContain('<repeat direction="backward"/>');
    expect(xml).toContain('<ending number="1" type="start">');
    expect(xml).toContain('<ending number="1" type="stop"/>');
    expect(xml).toContain('<rehearsal>A</rehearsal>');
    expect(xml).toContain('<kind text="maj7">major-seventh</kind>');
    expect(xml).toContain('<degree-value>9</degree-value><degree-alter>-1</degree-alter>');
    expect((xml.match(/<measure /g) ?? []).length).toBe(6);
  });
  it('is well-formed (balanced tags)', () => {
    const stack: string[] = [];
    for (const m of xml.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, '').matchAll(/<(\/?)([a-z-]+)[^>]*?(\/?)>/g)) {
      const [, close, name, self] = m;
      if (self) continue;
      if (close) expect(stack.pop()).toBe(name);
      else stack.push(name);
    }
    expect(stack).toEqual([]);
  });
});
