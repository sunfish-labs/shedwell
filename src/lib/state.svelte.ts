// App-wide reactive state (Svelte 5 runes) and the actions that change it.
import { getEngine } from './audio/engine';
import { Player, type PlaySettings } from './audio/player';
import { getStyle } from './audio/styles';
import * as store from './data/db';
import type { Playlist, PracticeSession } from './data/db';
import { keyShift } from './music/transpose';
import type { Instrument } from './music/transpose';
import type { Song } from './music/song';

export interface Prefs {
  chordStyle: 'jazz' | 'text';
  instrument: Instrument;
  theme: 'auto' | 'light' | 'dark';
  hideMarker: boolean;
  showHelp: boolean;
}

export interface Mixer {
  piano: { vol: number; mute: boolean };
  bass: { vol: number; mute: boolean };
  drums: { vol: number; mute: boolean };
  master: number;
}

export const app = $state({
  ready: false,
  songs: [] as Song[],
  playlists: [] as Playlist[],
  sessions: [] as PracticeSession[],
  route: { view: 'library' as 'library' | 'song' | 'about', id: '' },
  prefs: { chordStyle: 'jazz', instrument: 'C', theme: 'auto', hideMarker: false, showHelp: true } as Prefs,
  mixer: { piano: { vol: 0.8, mute: false }, bass: { vol: 0.9, mute: false }, drums: { vol: 0.75, mute: false }, master: 0.9 } as Mixer,
  practice: {
    choruses: 3,
    countInBars: 1,
    tempoStep: 0,
    keyStep: 0,
    allKeys: false,
    loop: false,
    swingAdjust: 0,
  },
  transpose: 0, // soft transposition (semitones) of the open song
  selection: null as { a: number; b: number } | null,
  play: { playing: false, measure: -1, chorus: 0, semis: 0, tempo: 0, beat: 0, countIn: false, samplesReady: false },
  toast: '',
});

let toastTimer = 0;
export function toast(msg: string) {
  app.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (app.toast = ''), 3500);
}

export async function boot() {
  await store.ensureSeeded();
  app.songs = await store.allSongs();
  app.playlists = await store.allPlaylists();
  app.sessions = await store.allSessions();
  Object.assign(app.prefs, await store.getSetting('prefs', {}));
  Object.assign(app.mixer, await store.getSetting('mixer', {}));
  Object.assign(app.practice, await store.getSetting('practice', {}));
  app.ready = true;
  readRoute();
  window.addEventListener('hashchange', readRoute);
}

export function readRoute() {
  const m = /^#\/song\/(.+)$/.exec(location.hash);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (app.route.id !== id) {
      stop();
      app.transpose = 0;
      app.selection = null;
    }
    app.route = { view: 'song', id };
  } else {
    stop();
    app.route = { view: location.hash === '#/about' ? 'about' : 'library', id: '' };
  }
}

export const go = (id?: string) => (location.hash = id ? `#/song/${encodeURIComponent(id)}` : '#/');

export const savePrefs = () => store.setSetting('prefs', app.prefs);
export const savePractice = () => store.setSetting('practice', app.practice);

export function currentSong(): Song | undefined {
  return app.songs.find((s) => s.id === app.route.id);
}

export async function saveSong(s: Song) {
  await store.putSong(s);
  const i = app.songs.findIndex((x) => x.id === s.id);
  const copy = JSON.parse(JSON.stringify(s)) as Song;
  if (i >= 0) app.songs[i] = copy;
  else app.songs.push(copy);
}

export async function removeSong(id: string) {
  await store.deleteSong(id);
  app.songs = app.songs.filter((s) => s.id !== id);
  app.playlists = await store.allPlaylists();
}

export async function savePlaylist(p: Playlist) {
  await store.putPlaylist(p);
  const i = app.playlists.findIndex((x) => x.id === p.id);
  if (i >= 0) app.playlists[i] = p;
  else app.playlists.push(p);
}

export async function removePlaylist(id: string) {
  await store.deletePlaylist(id);
  app.playlists = app.playlists.filter((p) => p.id !== id);
}

export async function reloadAll() {
  app.songs = await store.allSongs();
  app.playlists = await store.allPlaylists();
  app.sessions = await store.allSessions();
}

// ---------- playback ----------

let player: Player | null = null;
let wakeLock: { release(): Promise<void> } | null = null;

/** Keep the screen on while the band plays (phones dim mid-chorus otherwise). Best effort: unsupported or denied is fine. */
async function holdScreen(on: boolean) {
  const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
  if (!on) {
    const l = wakeLock;
    wakeLock = null;
    await l?.release().catch(() => {});
    return;
  }
  if (wakeLock || !nav.wakeLock || document.visibilityState !== 'visible') return;
  const lock = await nav.wakeLock.request('screen').catch(() => null);
  // playback may have stopped while the request was pending
  if (!app.play.playing || wakeLock) void lock?.release().catch(() => {});
  else wakeLock = lock;
}
if (typeof document !== 'undefined')
  // the browser drops the lock when the page is hidden; take it again on return
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.play.playing) {
      wakeLock = null;
      void holdScreen(true);
    }
  });
let raf = 0;
let session: { songId: string; title: string; start: number; maxTempo: number; keys: Set<string> } | null = null;

export function applyMixer() {
  if (!player) return;
  const e = getEngine();
  for (const k of ['piano', 'bass', 'drums'] as const) {
    e.setVolume(k, app.mixer[k].vol);
    e.setMuted(k, app.mixer[k].mute);
  }
  e.setVolume('master', app.mixer.master);
  void store.setSetting('mixer', app.mixer);
}

export function playSettings(song: Song): PlaySettings {
  const sel = app.selection;
  return {
    style: song.style,
    tempo: song.tempo,
    choruses: app.practice.choruses,
    countInBars: app.practice.countInBars,
    loop: app.practice.loop && sel ? { start: Math.min(sel.a, sel.b), end: Math.max(sel.a, sel.b) } : null,
    startMeasure: !app.practice.loop && sel ? Math.min(sel.a, sel.b) : 0,
    tempoStep: app.practice.tempoStep,
    keyStep: app.practice.keyStep,
    allKeys: app.practice.allKeys,
    transpose: app.transpose,
    swingAdjust: app.practice.swingAdjust,
  };
}

export async function play(song: Song) {
  const engine = getEngine();
  player ??= new Player(engine);
  applyMixer();
  player.onEnd = () => stop();
  await player.start(song, playSettings(song));
  app.play.playing = true;
  void holdScreen(true);
  session = { songId: song.id, title: song.title, start: Date.now(), maxTempo: 0, keys: new Set() };
  engine.loadSamples().then(() => (app.play.samplesReady = engine.samplesReady));
  setMediaSession(song);
  const loop = () => {
    if (!player?.playing) return;
    const m = player.current();
    if (m) {
      app.play.measure = m.measure;
      app.play.countIn = m.measure < 0;
      app.play.chorus = m.chorus;
      app.play.semis = m.semis;
      app.play.tempo = m.tempo;
      app.play.beat = Math.floor(player.beatIn(m));
      if (session && m.measure >= 0) {
        session.maxTempo = Math.max(session.maxTempo, m.tempo);
        session.keys.add(keyShift(song.key, m.semis).key);
      }
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

export function stop() {
  player?.stop();
  cancelAnimationFrame(raf);
  app.play.playing = false;
  void holdScreen(false);
  app.play.measure = -1;
  app.play.countIn = false;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
  if (session) {
    const s: PracticeSession = {
      songId: session.songId,
      title: session.title,
      start: session.start,
      seconds: Math.round((Date.now() - session.start) / 1000),
      maxTempo: session.maxTempo,
      keys: [...session.keys],
    };
    session = null;
    if (s.seconds >= 10) {
      void store.logSession(s).then(async () => (app.sessions = await store.allSessions()));
    }
  }
}

export function togglePlay(song: Song) {
  if (app.play.playing) stop();
  else void play(song);
}

/** Restart with new settings if playing (tempo, style, key...). */
export function restartIfPlaying(song: Song) {
  if (app.play.playing) void play(song);
}

function setMediaSession(song: Song) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: `Shedwell · ${getStyle(song.style).name}`, album: 'Practice' });
  navigator.mediaSession.playbackState = 'playing';
  navigator.mediaSession.setActionHandler('play', () => void play(song));
  navigator.mediaSession.setActionHandler('pause', () => stop());
  navigator.mediaSession.setActionHandler('stop', () => stop());
}

/** Audition notes: together (a chord) or one after another `spacing` seconds apart (a scale). */
export function previewChord(notes: number[], spacing = 0.012) {
  const e = getEngine();
  void e.unlock().then(() => {
    void e.loadSamples();
    e.preview(notes, spacing);
  });
}
