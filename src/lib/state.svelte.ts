// App-wide reactive state (Svelte 5 runes) and the actions that change it.
import { getEngine } from './audio/engine';
import { Player, soloLineFor, type PlaySettings } from './audio/player';
import { learner, learnerFor } from './solo/learners';
import type { ScaleChoice, SoloLine, Stage, StepId } from './solo/lines';
import { Mic, median } from './solo/mic';
import { Recorder, canRecord } from './audio/recorder';
import { scoreChorus, summarize, type Played, type Summary } from './solo/score';
import { lessonById, passed } from './solo/course';
import { midiToFreq } from './music/notes';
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
  lead: { vol: number; mute: boolean };
  master: number;
}

export interface SoloPrefs {
  step: StepId;
  stage: Stage;
  callResponse: boolean;
  learner: string;
  names: boolean; // note names under the staff
  bandBass: boolean; // for bass players: keep the band's bass playing
  latencyMs: number; // microphone timing calibration
  seed: number; // which variation of the line
  scale: ScaleChoice; // scales step
}

export interface LessonProgress {
  done: boolean;
  best: number | null; // best score toward the pass metric
  at: number;
}

export const app = $state({
  ready: false,
  songs: [] as Song[],
  playlists: [] as Playlist[],
  sessions: [] as PracticeSession[],
  route: { view: 'library' as 'library' | 'song' | 'about' | 'learn', id: '' },
  prefs: { chordStyle: 'jazz', instrument: 'C', theme: 'auto', hideMarker: false, showHelp: true } as Prefs,
  mixer: { piano: { vol: 0.8, mute: false }, bass: { vol: 0.9, mute: false }, drums: { vol: 0.75, mute: false }, lead: { vol: 0.8, mute: false }, master: 0.9 } as Mixer,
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
  play: { playing: false, measure: -1, chorus: 0, semis: 0, tempo: 0, beat: 0, countIn: false, samplesReady: false, bar: -1, beatInBar: 0, recording: false },
  takesVersion: 0, // bumped when a take is saved
  solo: { on: false, lesson: '', step: 'guide', stage: 'hear', callResponse: false, learner: 'tenor', names: true, bandBass: false, latencyMs: 0, seed: 1, scale: 'chord' } as SoloPrefs & { on: boolean; lesson: string },
  listen: { on: false, level: 0, midi: null as number | null, error: '', calibrating: false },
  soloRun: { heard: [] as Played[][], settings: null as PlaySettings | null, songId: '', summary: null as Summary | null, passed: null as boolean | null },
  progress: {} as Record<string, LessonProgress>,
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
  Object.assign(app.solo, await store.getSetting('solo', {}));
  app.progress = await store.getSetting('soloProgress', {});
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
      app.soloRun.summary = null;
      stopListening();
      if (app.solo.lesson && lessonById(app.solo.lesson)?.song !== id) app.solo.lesson = '';
    }
    app.route = { view: 'song', id };
  } else {
    stop();
    stopListening();
    app.route = { view: location.hash === '#/about' ? 'about' : location.hash === '#/learn' ? 'learn' : 'library', id: '' };
  }
}

export const go = (id?: string) => (location.hash = id ? `#/song/${encodeURIComponent(id)}` : '#/');

export const savePrefs = () => store.setSetting('prefs', app.prefs);
/** Set the chart instrument and keep the solo learner on the same part, so the staff and the chart agree. */
export function setInstrument(inst: Instrument) {
  app.prefs.instrument = inst;
  void savePrefs();
  const fit = learnerFor(inst, app.solo.learner);
  if (fit !== app.solo.learner) {
    app.solo.learner = fit;
    void saveSolo();
  }
}
export const savePractice = () => store.setSetting('practice', app.practice);
export const saveSolo = () => {
  const { on: _on, lesson: _lesson, ...prefs } = app.solo;
  return store.setSetting('solo', prefs);
};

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
  app.progress = await store.getSetting('soloProgress', {});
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
  for (const k of ['piano', 'bass', 'drums', 'lead'] as const) {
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
    solo: app.solo.on
      ? {
          step: app.solo.step,
          stage: app.solo.stage,
          callResponse: app.solo.callResponse,
          learner: app.solo.learner,
          seed: app.solo.seed,
          scale: app.solo.scale,
          dropBass: learner(app.solo.learner).lead === 'bass' && !app.solo.bandBass,
        }
      : null,
  };
}

export async function play(song: Song) {
  const engine = getEngine();
  player ??= new Player(engine);
  applyMixer();
  player.onEnd = () => stop();
  const settings = playSettings(song);
  await player.start(song, settings);
  app.soloRun = { heard: [], settings: settings.solo ? settings : null, songId: song.id, summary: null, passed: null };
  lineCache.clear();
  app.play.bar = -1;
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
      app.play.bar = m.bar;
      app.play.beatInBar = player.beatIn(m);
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
  if (app.play.recording) void finishTake();
  const wasPlaying = app.play.playing;
  const at = { chorus: app.play.chorus, bar: app.play.bar, beat: app.play.beatInBar };
  player?.stop();
  cancelAnimationFrame(raf);
  app.play.playing = false;
  const solo = wasPlaying ? finishSolo(at) : null;
  app.soloRun.settings = null; // scored: the panel previews the current settings again
  void holdScreen(false);
  app.play.measure = -1;
  app.play.bar = -1;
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
      ...(solo ? { solo } : {}),
    };
    session = null;
    if (s.seconds >= 10) {
      void store.logSession(s).then(async () => (app.sessions = await store.allSessions()));
    }
  }
}

// ---------- recording ----------

let recorder: Recorder | null = null;
let take: { songId: string; title: string; start: number; tempo: number; key: string; style: string } | null = null;

/** Play the song and record the player over the band. */
export async function record(song: Song) {
  if (app.play.playing) stop();
  if (!canRecord()) return toast('This browser can’t record audio.');
  const e = getEngine();
  await e.unlock();
  recorder ??= new Recorder(e.ctx, e.out);
  e.capture(true);
  try {
    await recorder.start(e.latency + app.solo.latencyMs / 1000);
  } catch (err) {
    e.capture(false);
    return toast((err as Error).name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser’s site settings to record.' : `Can’t record: ${(err as Error).message}`);
  }
  take = { songId: song.id, title: song.title, start: Date.now(), tempo: song.tempo, key: keyShift(song.key, app.transpose).key, style: song.style };
  app.play.recording = true;
  await play(song);
}

async function finishTake() {
  app.play.recording = false;
  const t = take;
  take = null;
  const blob = await recorder?.stop();
  getEngine().capture(false);
  if (!t || !blob) return;
  const seconds = Math.round((Date.now() - t.start) / 1000);
  if (seconds < 2) return;
  try {
    await store.addTake({ ...t, seconds, blob });
    app.takesVersion++;
    toast('Take saved. Find it under Takes.');
  } catch (err) {
    toast(`Couldn’t save the take: ${(err as Error).message}`);
  }
}

// ---------- solo practice ----------

const lineCache = new Map<number, SoloLine | null>();

/** The practice line of a chorus in the current run (or the preview when stopped). */
export function runLine(song: Song, chorus: number): SoloLine | null {
  const s = app.soloRun.settings && app.soloRun.songId === song.id ? app.soloRun.settings : null;
  if (!s) return soloLineFor(song, playSettings(song), chorus);
  if (!lineCache.has(chorus)) lineCache.set(chorus, soloLineFor(song, s, chorus));
  return lineCache.get(chorus)!;
}

/** Score the run that just stopped; returns the session's solo record. */
function finishSolo(at: { chorus: number; bar: number; beat: number }): PracticeSession['solo'] | null {
  const run = app.soloRun;
  const song = app.songs.find((x) => x.id === run.songId);
  if (!run.settings?.solo || !song || !run.heard.some((h) => h?.length)) return null;
  const scores = [];
  for (let c = 0; c <= at.chorus; c++) {
    let line = runLine(song, c);
    if (!line) continue;
    if (c === at.chorus) {
      // a stopped chorus counts only up to where it stopped
      const end = at.bar >= 0 ? line.bars[at.bar].t + at.beat : 0;
      if (end <= 0) break;
      line = { ...line, notes: line.notes.filter((n) => n.t + n.dur <= end), chords: line.chords.filter((c) => c.t < end - 0.5), respond: line.respond.map((r, i) => r && line!.bars[i].t + line!.bars[i].beats <= end) };
    }
    scores.push(scoreChorus(line, run.heard[c] ?? [], 60 / (run.settings.tempo + c * run.settings.tempoStep)));
  }
  const summary = summarize(scores);
  const lesson = lessonById(app.solo.lesson);
  const ok = lesson ? passed(lesson, summary) : null;
  app.soloRun.summary = summary;
  app.soloRun.passed = ok;
  if (lesson && ok !== null) {
    const v = lesson.pass.metric === 'answered' ? (summary.answered ? +summary.answered.split(' of ')[0] / +summary.answered.split(' of ')[1] : null) : summary[lesson.pass.metric];
    const prev = app.progress[lesson.id];
    app.progress[lesson.id] = { done: !!prev?.done || ok, best: Math.max(prev?.best ?? 0, v ?? 0), at: Date.now() };
    void store.setSetting('soloProgress', app.progress);
  }
  return { step: run.settings.solo.step, lesson: lesson?.id, hitRate: summary.hitRate, toneRate: summary.toneRate, timingMs: summary.timingMs, cents: summary.cents, passed: ok };
}

let mic: Mic | null = null;
let calib: number[] | null = null;

function onHeard(n: { on: number; off: number; midi: number; cents: number }) {
  if (calib) {
    calib.push(n.on);
    return;
  }
  const run = app.soloRun;
  const song = app.songs.find((x) => x.id === run.songId);
  if (!player || !app.play.playing || !run.settings || !song) return;
  let m = null;
  for (const k of player.markers) {
    if (k.time <= n.on + 0.05) m = k;
    else break;
  }
  if (!m || m.bar < 0) return;
  const line = runLine(song, m.chorus);
  if (!line) return;
  const spb = 60 / m.tempo;
  const on = line.bars[m.bar].t + (n.on - m.time) / spb;
  const played: Played = { on, off: on + (n.off - n.on) / spb, midi: n.midi, cents: n.cents };
  const heard = [...run.heard];
  heard[m.chorus] = [...(heard[m.chorus] ?? []), played];
  run.heard = heard;
}

export function stopListening() {
  if (!app.listen.on) return;
  mic?.stop();
  getEngine().capture(false);
  app.listen = { ...app.listen, on: false, level: 0, midi: null };
}

/** Start or stop listening through the microphone. */
export async function toggleListen() {
  if (app.listen.on) return stopListening();
  const e = getEngine();
  await e.unlock();
  mic ??= new Mic(e.ctx, () => e.latency);
  const L = learner(app.solo.learner);
  e.capture(true);
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no microphone access.');
    await mic.start(midiToFreq(L.range[0] - 2), midiToFreq(L.range[1] + 4), app.solo.latencyMs, {
      onNote: onHeard,
      onFrame: (level, midi) => {
        app.listen.level = level;
        app.listen.midi = midi;
      },
    });
    app.listen = { ...app.listen, on: true, error: '' };
  } catch (err) {
    e.capture(false);
    const name = (err as Error).name;
    app.listen.error =
      name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser’s site settings to get feedback.' : `Microphone not available: ${(err as Error).message}`;
  }
}

/** Play eight clicks; the learner plays a short note on each. The median offset becomes the timing calibration. */
export async function calibrate() {
  if (!app.listen.on || !mic) return;
  stop();
  const e = getEngine();
  const spb = 60 / 90;
  const t0 = e.ctx.currentTime + 1.2;
  const clicks = Array.from({ length: 8 }, (_, i) => t0 + i * spb);
  for (const t of clicks) e.play({ t: 0, inst: 'drums', note: 37, vel: 0.95, dur: 0.1, voice: 'stick' }, t, 1);
  calib = [];
  app.listen.calibrating = true;
  await new Promise((r) => setTimeout(r, (1.2 + 8 * spb + 0.8) * 1000));
  const ons = calib;
  calib = null;
  app.listen.calibrating = false;
  const offsets = clicks.flatMap((c) => {
    const near = ons.filter((o) => o > c - 0.3 && o < c + 0.4).sort((a, b) => Math.abs(a - c) - Math.abs(b - c))[0];
    return near === undefined ? [] : [near - c];
  });
  if (offsets.length < 4) {
    toast(`Heard ${offsets.length} of 8 notes. Try again a little louder, closer to the microphone.`);
    return;
  }
  const add = median(offsets) * 1000;
  app.solo.latencyMs = Math.round(app.solo.latencyMs + add);
  mic.calibrationMs = app.solo.latencyMs;
  void saveSolo();
  toast(`Timing calibrated: ${add >= 0 ? '+' : ''}${Math.round(add)} ms (total ${app.solo.latencyMs} ms).`);
}

/** Open a lesson: its chart, step, stage and tempo. */
export async function startLesson(id: string) {
  const l = lessonById(id);
  const song = l && app.songs.find((s) => s.id === l.song);
  if (!l || !song) {
    toast('That lesson’s chart is missing from the library. Restore the built-in charts from a backup or reinstall.');
    return;
  }
  stop();
  Object.assign(app.solo, { on: true, lesson: id, step: l.step, stage: l.stage, callResponse: !!l.callResponse, ...(l.scale ? { scale: l.scale } : {}) });
  app.prefs.instrument = learner(app.solo.learner).inst; // chart in the soloist's key, like the staff
  void savePrefs();
  Object.assign(app.practice, { choruses: l.choruses, allKeys: !!l.allKeys, keyStep: 0, tempoStep: 0, loop: false });
  void saveSolo();
  void savePractice();
  if (song.tempo !== l.tempo) await saveSong({ ...song, tempo: l.tempo, updated: Date.now() });
  app.soloRun.summary = null;
  go(song.id);
}

export function markLessonDone(id: string) {
  app.progress[id] = { done: true, best: app.progress[id]?.best ?? null, at: Date.now() };
  void store.setSetting('soloProgress', app.progress);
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
