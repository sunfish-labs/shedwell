import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Measure, Song } from '../music/song';
import { SEED_PLAYLISTS, SEED_VERSION, seedSongs } from './seed';

export interface Playlist {
  id: string;
  name: string;
  songIds: string[];
}

export interface PracticeSession {
  id?: number;
  songId: string;
  title: string;
  start: number; // epoch ms
  seconds: number;
  maxTempo: number;
  keys: string[];
  solo?: { step: string; lesson?: string; hitRate: number | null; toneRate: number | null; timingMs: number | null; cents: number | null; passed?: boolean | null };
}

/** A recording of the player over the band, mixed and kept on this device only (not in backups: too large). */
export interface Take {
  id?: number;
  songId: string;
  title: string;
  start: number; // epoch ms
  seconds: number;
  tempo: number;
  key: string; // concert key at the start
  style: string;
  blob: Blob;
}

interface ShedDB extends DBSchema {
  songs: { key: string; value: Song };
  playlists: { key: string; value: Playlist };
  sessions: { key: number; value: PracticeSession; indexes: { bySong: string; byStart: number } };
  meta: { key: string; value: unknown };
  takes: { key: number; value: Take; indexes: { bySong: string } };
}

let dbp: Promise<IDBPDatabase<ShedDB>> | null = null;

export function db(): Promise<IDBPDatabase<ShedDB>> {
  return (dbp ??= openDB<ShedDB>('shedwell', 2, {
    upgrade(d, old) {
      if (old < 1) {
        d.createObjectStore('songs', { keyPath: 'id' });
        d.createObjectStore('playlists', { keyPath: 'id' });
        const s = d.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
        s.createIndex('bySong', 'songId');
        s.createIndex('byStart', 'start');
        d.createObjectStore('meta');
      }
      if (old < 2) d.createObjectStore('takes', { keyPath: 'id', autoIncrement: true }).createIndex('bySong', 'songId');
    },
  }));
}

/** Add bundled charts the first time (and new ones in later seed versions) without touching user edits. */
export async function ensureSeeded(): Promise<void> {
  const d = await db();
  const v = ((await d.get('meta', 'seedVersion')) as number) ?? 0;
  if (v >= SEED_VERSION) return;
  const tx = d.transaction(['songs', 'playlists', 'meta'], 'readwrite');
  for (const s of seedSongs()) if (!(await tx.objectStore('songs').get(s.id))) await tx.objectStore('songs').put(s);
  for (const p of SEED_PLAYLISTS) if (!(await tx.objectStore('playlists').get(p.id))) await tx.objectStore('playlists').put(p);
  await tx.objectStore('meta').put(SEED_VERSION, 'seedVersion');
  await tx.done;
}

export const allSongs = async () => (await db()).getAll('songs');
export const getSong = async (id: string) => (await db()).get('songs', id);
export const putSong = async (s: Song) => {
  s.updated = Date.now();
  await (await db()).put('songs', JSON.parse(JSON.stringify(s)));
};
export const deleteSong = async (id: string) => {
  const d = await db();
  await d.delete('songs', id);
  for (const k of await d.getAllKeysFromIndex('takes', 'bySong', id)) await d.delete('takes', k);
  for (const p of await d.getAll('playlists')) {
    if (p.songIds.includes(id)) await d.put('playlists', { ...p, songIds: p.songIds.filter((x) => x !== id) });
  }
};
export const allPlaylists = async () => (await db()).getAll('playlists');
export const putPlaylist = async (p: Playlist) => (await db()).put('playlists', JSON.parse(JSON.stringify(p)));
export const deletePlaylist = async (id: string) => (await db()).delete('playlists', id);

export const logSession = async (s: PracticeSession) => {
  if (s.seconds >= 10) await (await db()).add('sessions', s);
};
export const allSessions = async () => (await db()).getAll('sessions');

export const addTake = async (t: Take) => (await db()).add('takes', t);
export const takesFor = async (songId: string) => (await (await db()).getAllFromIndex('takes', 'bySong', songId)).reverse();
export const deleteTake = async (id: number) => (await db()).delete('takes', id);

export async function getSetting<T>(k: string, fallback: T): Promise<T> {
  const v = await (await db()).get('meta', 'set:' + k);
  return v === undefined ? fallback : (v as T);
}
export async function setSetting(k: string, v: unknown) {
  await (await db()).put('meta', JSON.parse(JSON.stringify(v)), 'set:' + k);
}

// ---------- backup ----------

export interface Backup {
  app: 'shedwell';
  version: 1;
  exported: string;
  songs: Song[];
  playlists: Playlist[];
  sessions: PracticeSession[];
  soloProgress?: Record<string, { done: boolean; best: number | null; at: number }>;
}

export async function exportBackup(): Promise<Backup> {
  return { app: 'shedwell', version: 1, exported: new Date().toISOString(), songs: await allSongs(), playlists: await allPlaylists(), sessions: await allSessions(), soloProgress: await getSetting('soloProgress', {}) };
}

const str = (x: unknown, max = 500): x is string => typeof x === 'string' && x.length <= max;
const rate = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Keep only the known, well-typed fields of an imported session's solo record. */
function validSolo(s: unknown): PracticeSession['solo'] | undefined {
  if (!s || typeof s !== 'object') return undefined;
  const x = s as NonNullable<PracticeSession['solo']>;
  if (!str(x.step, 20)) return undefined;
  return { step: x.step, ...(str(x.lesson, 60) ? { lesson: x.lesson } : {}), hitRate: rate(x.hitRate), toneRate: rate(x.toneRate), timingMs: rate(x.timingMs), cents: rate(x.cents), passed: typeof x.passed === 'boolean' ? x.passed : null };
}

function validMeasure(m: unknown): m is Measure {
  if (!m || typeof m !== 'object') return false;
  const x = m as Measure;
  return Array.isArray(x.chords) && x.chords.length > 0 && x.chords.length <= 16 && x.chords.every((c) => c === null || str(c, 40));
}

/** Validate an untrusted song object from a backup file. */
export function validSong(s: unknown): s is Song {
  if (!s || typeof s !== 'object') return false;
  const x = s as Song;
  return (
    str(x.id, 100) && str(x.title) && str(x.composer ?? '') && str(x.style, 60) && str(x.key, 4) &&
    typeof x.tempo === 'number' && x.tempo >= 20 && x.tempo <= 500 && str(x.timeSig, 6) &&
    Array.isArray(x.measures) && x.measures.length > 0 && x.measures.length <= 2000 && x.measures.every(validMeasure) &&
    Array.isArray(x.tags ?? []) && (x.tags ?? []).every((t) => str(t, 60))
  );
}

/** Merge a backup into the library. Returns counts. Invalid records are skipped, never partially written. */
export async function importBackup(data: unknown): Promise<{ songs: number; playlists: number; sessions: number; skipped: number }> {
  if (!data || typeof data !== 'object' || (data as Backup).app !== 'shedwell') throw new Error('This is not a Shedwell backup file.');
  const b = data as Backup;
  const d = await db();
  let skipped = 0;
  const res = { songs: 0, playlists: 0, sessions: 0 };
  const tx = d.transaction(['songs', 'playlists', 'sessions'], 'readwrite');
  for (const s of Array.isArray(b.songs) ? b.songs : []) {
    if (!validSong(s)) {
      skipped++;
      continue;
    }
    await tx.objectStore('songs').put({ ...s, tags: s.tags ?? [], composer: s.composer ?? '', created: Number(s.created) || Date.now(), updated: Number(s.updated) || Date.now() });
    res.songs++;
  }
  for (const p of Array.isArray(b.playlists) ? b.playlists : []) {
    if (!p || !str(p.id, 100) || !str(p.name) || !Array.isArray(p.songIds) || !p.songIds.every((x) => str(x, 100))) {
      skipped++;
      continue;
    }
    await tx.objectStore('playlists').put({ id: p.id, name: p.name, songIds: p.songIds });
    res.playlists++;
  }
  for (const s of Array.isArray(b.sessions) ? b.sessions : []) {
    if (!s || !str(s.songId, 100) || typeof s.start !== 'number' || typeof s.seconds !== 'number') {
      skipped++;
      continue;
    }
    const { id, solo, ...rest } = s;
    const sv = validSolo(solo);
    // keep numeric ids so importing the same backup twice does not duplicate sessions
    await tx.objectStore('sessions').put({ ...rest, ...(typeof id === 'number' ? { id } : {}), title: str(rest.title) ? rest.title : '', maxTempo: Number(rest.maxTempo) || 0, keys: Array.isArray(rest.keys) ? rest.keys.filter((k) => str(k, 4)) : [], ...(sv ? { solo: sv } : {}) });
    res.sessions++;
  }
  await tx.done;
  if (b.soloProgress && typeof b.soloProgress === 'object') {
    const cur = await getSetting<NonNullable<Backup['soloProgress']>>('soloProgress', {});
    for (const [k, v] of Object.entries(b.soloProgress)) {
      if (!str(k, 60) || !v || typeof v !== 'object') continue;
      const prev = cur[k];
      cur[k] = { done: !!v.done || !!prev?.done, best: Math.max(rate(v.best) ?? 0, prev?.best ?? 0) || null, at: Math.max(Number(v.at) || 0, prev?.at ?? 0) };
    }
    await setSetting('soloProgress', cur);
  }
  return { ...res, skipped };
}
