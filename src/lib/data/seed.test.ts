import { describe, expect, it } from 'vitest';
import { parseChartText } from '../music/chartText';
import { seedSongs, SEED_PLAYLISTS } from './seed';
import { normalizeChord } from '../music/chord';
import { unroll } from '../music/song';

describe('seed library', () => {
  const songs = seedSongs();
  it('has at least 20 charts with unique ids', () => {
    expect(songs.length).toBeGreaterThanOrEqual(20);
    expect(new Set(songs.map((s) => s.id)).size).toBe(songs.length);
  });
  it('every chord is valid and every chart has a playable form', () => {
    for (const s of songs) {
      for (const m of s.measures) for (const c of m.chords) if (c) expect(normalizeChord(c), `${s.title}: ${c}`).toBe(c);
      expect(unroll(s, true).length, s.title).toBeGreaterThan(3);
    }
  });
  it('blues covers all 12 keys', () => {
    expect(new Set(songs.filter((s) => s.id.startsWith('seed-blues')).map((s) => s.key)).size).toBe(12);
  });
  it('playlists reference existing songs', () => {
    const ids = new Set(songs.map((s) => s.id));
    for (const p of SEED_PLAYLISTS) for (const id of p.songIds) expect(ids.has(id), id).toBe(true);
  });
  it('form demo takes the coda on the last chorus', () => {
    const s = songs.find((x) => x.title.startsWith('Form Map'))!;
    const last = unroll(s, true);
    expect(last.length).toBe(4 + 8 + 4 + 7 + 4);
    expect(parseChartText('| C |').errors).toEqual([]);
  });
});

import { exportIreal, importIreal } from '../music/ireal';
it('every seed chart survives an irealb round trip unchanged', () => {
  for (const s of seedSongs()) {
    const r = importIreal(exportIreal([s])).songs[0];
    expect(r.measures, s.title).toEqual(s.measures);
    expect([r.title, r.key, r.style, r.tempo, r.timeSig]).toEqual([s.title, s.key, s.style, s.tempo, s.timeSig]);
  }
});
