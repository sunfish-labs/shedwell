<script lang="ts">
  import { STYLE_LIST } from '../lib/audio/styles';
  import { parseKey, mod, pitchClass } from '../lib/music/notes';
  import { keyShift, INSTRUMENTS, type Instrument } from '../lib/music/transpose';
  import { beatsOf, meters, type Song } from '../lib/music/song';
  import { app, applyMixer, record, restartIfPlaying, saveSong, savePractice, savePrefs, setInstrument, togglePlay } from '../lib/state.svelte';
  import { deleteTake, takesFor, type Take } from '../lib/data/db';
  import { getEngine } from '../lib/audio/engine';
  import { toWav } from '../lib/export/wav';
  import { download, fileSafe } from '../lib/util/download';

  let { song, wide = false }: { song: Song; wide?: boolean } = $props();

  const barBeats = $derived(beatsOf((app.play.measure >= 0 ? meters(song)[app.play.measure] : null) ?? song.timeSig));

  let sheet = $state<'' | 'tempo' | 'practice' | 'mixer' | 'takes'>('');

  let takes = $state<(Take & { url: string })[]>([]);
  $effect(() => {
    void app.takesVersion;
    const id = song.id;
    let urls: string[] = [];
    let dead = false;
    void takesFor(id).then((ts) => {
      if (dead) return;
      takes = ts.map((t) => ({ ...t, url: URL.createObjectURL(t.blob) }));
      urls = takes.map((t) => t.url);
      if (!takes.length && sheet === 'takes') sheet = '';
    });
    return () => {
      dead = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  });
  const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  async function saveWav(t: Take) {
    try {
      const buf = await getEngine().ctx.decodeAudioData(await t.blob.arrayBuffer());
      download(`${fileSafe(t.title)}-${new Date(t.start).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.wav`, toWav(buf), 'audio/wav');
    } catch (err) {
      alert(`Couldn’t convert this take: ${(err as Error).message}`);
    }
  }
  async function removeTake(t: Take) {
    if (!confirm(`Delete the take from ${when(t.start)}? This cannot be undone.`)) return;
    await deleteTake(t.id!);
    app.takesVersion++;
  }
  const channels = $derived((app.solo.on ? ['piano', 'bass', 'drums', 'lead'] : ['piano', 'bass', 'drums']) as ('piano' | 'bass' | 'drums' | 'lead')[]);
  const toggle = (s: typeof sheet) => (sheet = sheet === s ? '' : s);

  const written = $derived(INSTRUMENTS[app.prefs.instrument].semis); // the menu and status show the part's key, like the chart
  const keyOptions = $derived(
    Array.from({ length: 12 }, (_, i) => {
      const semis = mod(i - pitchClass(parseKey(song.key).tonic), 12);
      return { semis, label: keyShift(song.key, semis + written).key.replace('-', 'm') };
    }),
  );
  const shownKey = $derived(keyShift(song.key, (app.play.playing ? app.play.semis : app.transpose) + written).key);

  let saveTimer = 0;
  function setTempo(t: number) {
    song.tempo = Math.max(30, Math.min(400, Math.round(t)));
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      void saveSong(song);
      restartIfPlaying(song);
    }, 350);
  }
  function setStyle(id: string) {
    song.style = id;
    void saveSong(song);
    restartIfPlaying(song);
  }
  function toggleLoop() {
    app.practice.loop = !app.practice.loop;
    void savePractice();
    restartIfPlaying(song);
  }
  function setKey(semis: number) {
    app.transpose = semis;
    restartIfPlaying(song);
  }

  let taps: number[] = [];
  function tap() {
    const now = performance.now();
    taps = [...taps.filter((t) => now - t < 2500), now];
    if (taps.length >= 2) {
      const gaps = taps.slice(1).map((t, i) => t - taps[i]);
      setTempo(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
    }
  }

  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select, [contenteditable]')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay(song);
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="transport" class:wide role="toolbar" aria-label="Playback">
  {#if sheet === 'tempo'}
    <div class="sheet" role="dialog" aria-label="Tempo">
      <label class="row"
        >Tempo <strong>{song.tempo}</strong> bpm
        <input type="range" min="40" max="360" value={song.tempo} oninput={(e) => setTempo(+e.currentTarget.value)} aria-label="Tempo" /></label
      >
      <div class="row">
        <button onclick={tap}>Tap tempo</button>
        {#each [-10, -5, 5, 10] as d (d)}<button onclick={() => setTempo(song.tempo + d)}>{d > 0 ? '+' : ''}{d}</button>{/each}
      </div>
    </div>
  {:else if sheet === 'practice'}
    <div class="sheet" role="dialog" aria-label="Practice settings">
      <h3>Practice</h3>
      <div class="opts">
        <label
          >Choruses
          <select bind:value={app.practice.choruses} onchange={savePractice}>
            {#each [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24] as n (n)}<option value={n}>{n}</option>{/each}
            <option value={0}>Endless</option>
          </select></label
        >
        <label
          >Count-in
          <select bind:value={app.practice.countInBars} onchange={savePractice}>
            <option value={0}>None</option><option value={1}>1 bar</option><option value={2}>2 bars</option>
          </select></label
        >
        <label
          >Swing feel
          <select
            bind:value={app.practice.swingAdjust}
            onchange={() => {
              savePractice();
              restartIfPlaying(song);
            }}
            disabled={STYLE_LIST.find((x) => x.id === song.style)?.feel !== 'swing'}
          >
            <option value={-0.2}>Straight 8ths</option>
            <option value={-0.05}>Lighter</option>
            <option value={0}>Style default</option>
            <option value={0.03}>Heavier</option>
            <option value={0.06}>Much heavier</option>
          </select></label
        >
        <label
          >Tempo each chorus
          <select bind:value={app.practice.tempoStep} onchange={savePractice}>
            {#each [0, 2, 4, 5, 8, 10, 15, 20] as n (n)}<option value={n}>{n ? `+${n} bpm` : 'Same'}</option>{/each}
          </select></label
        >
        <label
          >Key each chorus
          <select
            value={app.practice.allKeys ? 'all' : String(app.practice.keyStep)}
            onchange={(e) => {
              const v = e.currentTarget.value;
              app.practice.allKeys = v === 'all';
              app.practice.keyStep = v === 'all' ? 0 : +v;
              savePractice();
            }}
          >
            <option value="0">Same key</option>
            <option value="1">Up a half step</option>
            <option value="11">Down a half step</option>
            <option value="2">Up a whole step</option>
            <option value="5">Up a fourth</option>
            <option value="7">Up a fifth</option>
            <option value="all">All 12 keys (cycle of 4ths)</option>
          </select></label
        >
        <label class="check"
          ><input type="checkbox" bind:checked={app.practice.loop} onchange={savePractice} /> Loop selected bars
          <small>{app.selection ? `bars ${Math.min(app.selection.a, app.selection.b) + 1}–${Math.max(app.selection.a, app.selection.b) + 1}` : 'drag across bars to select'}</small></label
        >
      </div>
      <h3>View</h3>
      <div class="opts">
        <label
          >Instrument
          <select value={app.prefs.instrument} onchange={(e) => setInstrument(e.currentTarget.value as Instrument)}>
            {#each Object.entries(INSTRUMENTS) as [k, v] (k)}<option value={k as Instrument}>{v.label}</option>{/each}
          </select></label
        >
        <label
          >Chord symbols
          <select bind:value={app.prefs.chordStyle} onchange={savePrefs}>
            <option value="jazz">Jazz (C△7 C−7 Cø)</option><option value="text">Text (Cmaj7 Cm7 Cm7♭5)</option>
          </select></label
        >
        <label
          >Theme
          <select bind:value={app.prefs.theme} onchange={savePrefs}>
            <option value="auto">Match system</option><option value="light">Light</option><option value="dark">Dark</option>
          </select></label
        >
        <label class="check"><input type="checkbox" bind:checked={app.prefs.hideMarker} onchange={savePrefs} /> Hide the playing-bar marker <small>test yourself on the form</small></label>
      </div>
    </div>
  {:else if sheet === 'mixer'}
    <div class="sheet" role="dialog" aria-label="Mixer">
      <h3>Mixer</h3>
      {#each channels as k (k)}
        <div class="mix">
          <button class="mute" class:on={app.mixer[k].mute} aria-pressed={app.mixer[k].mute} onclick={() => { app.mixer[k].mute = !app.mixer[k].mute; applyMixer(); }}>
            {app.mixer[k].mute ? 'Muted' : 'Mute'}
          </button>
          <label>{k === 'lead' ? 'Solo line' : k[0].toUpperCase() + k.slice(1)} <input type="range" min="0" max="1" step="0.01" bind:value={app.mixer[k].vol} oninput={applyMixer} /></label>
        </div>
      {/each}
      <div class="mix">
        <span class="mute"></span>
        <label>Master <input type="range" min="0" max="1" step="0.01" bind:value={app.mixer.master} oninput={applyMixer} /></label>
      </div>
      <p class="note">{app.play.samplesReady ? 'Recorded piano, bass and drums loaded.' : 'Piano, bass and drums start as synth voices and switch to recordings once loaded.'}</p>
    </div>
  {/if}

  {#if sheet === 'takes'}
    <div class="sheet" role="dialog" aria-label="Takes">
      <h3>Takes · kept on this device only, not in backups</h3>
      <ul class="takes">
        {#each takes as t (t.id)}
          <li>
            <div class="meta"><strong>{when(t.start)}</strong> · {mmss(t.seconds)} · {t.tempo} bpm · {t.key.replace('-', 'm')}</div>
            <audio controls preload="metadata" src={t.url}></audio>
            <div class="acts">
              <button onclick={() => saveWav(t)}>Save WAV</button>
              <button class="danger" onclick={() => removeTake(t)}>Delete</button>
            </div>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  <div class="bar">
    <button class="play" class:on={app.play.playing} onclick={() => togglePlay(song)} aria-label={app.play.playing ? 'Stop' : 'Play'}>
      {#if app.play.playing}<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5" /></svg>
      {:else}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>{/if}
    </button>
    <button class="rec" class:on={app.play.recording} onclick={() => (app.play.recording ? togglePlay(song) : record(song))} aria-label={app.play.recording ? 'Stop recording' : 'Record'} title="Record yourself over the band (headphones recommended)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" /></svg>
    </button>
    <div class="tempo">
      <button class="step" onclick={() => setTempo(song.tempo - 5)} aria-label="Slower">−</button>
      <button class="val" onclick={() => toggle('tempo')} aria-expanded={sheet === 'tempo'} aria-label="Tempo {song.tempo} bpm">
        <strong>{app.play.playing && app.play.tempo ? app.play.tempo : song.tempo}</strong><small>bpm</small>
      </button>
      <button class="step" onclick={() => setTempo(song.tempo + 5)} aria-label="Faster">+</button>
    </div>
    <label class="sel key"
      ><span class="vh">Key</span>
      <select value={app.transpose} onchange={(e) => setKey(+e.currentTarget.value)} aria-label={app.prefs.instrument === 'C' ? 'Key' : `Key (${app.prefs.instrument} part)`}>
        {#each keyOptions as o (o.semis)}<option value={o.semis}>{o.label}</option>{/each}
      </select></label
    >
    <label class="sel style"
      ><span class="vh">Style</span>
      <select value={song.style} onchange={(e) => setStyle(e.currentTarget.value)} aria-label="Style">
        {#each STYLE_LIST as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select></label
    >
    <button class="icon" class:on={sheet === 'practice'} onclick={() => toggle('practice')} aria-expanded={sheet === 'practice'} aria-label="Practice and view settings">
      <svg viewBox="0 0 24 24" aria-hidden="true" stroke-linejoin="round"><path d="M10.3 3h3.4l.5 2.4 1.7 1 2.3-.8 1.7 2.9-1.8 1.6v2l1.8 1.6-1.7 2.9-2.3-.8-1.7 1-.5 2.4h-3.4l-.5-2.4-1.7-1-2.3.8-1.7-2.9 1.8-1.6v-2L3.9 8.5l1.7-2.9 2.3.8 1.7-1z" /><circle cx="12" cy="12" r="3" /></svg>
    </button>
    <button class="icon" class:on={sheet === 'mixer'} onclick={() => toggle('mixer')} aria-expanded={sheet === 'mixer'} aria-label="Mixer">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16M12 4v16M18 4v16" /><rect x="4" y="13" width="4" height="3" /><rect x="10" y="7" width="4" height="3" /><rect x="16" y="11" width="4" height="3" /></svg>
    </button>
  </div>
  <div class="status" class:idle={!app.play.playing && !app.selection && !takes.length && !app.practice.tempoStep && !app.practice.keyStep && !app.practice.allKeys} aria-live="polite">
    {#if app.play.playing}
      {#if app.play.recording}<span class="recdot">● Rec</span>&nbsp;·&nbsp;{/if}{#if app.play.countIn}Count-in…{:else}Chorus {app.play.chorus + 1}{app.practice.allKeys ? '/12' : app.practice.choruses ? `/${app.practice.choruses}` : ''} · {shownKey.replace('-', 'm')}{/if}
      <span class="beats" aria-hidden="true">{#each Array(barBeats) as _, i (i)}<i class:on={app.play.beat === i}></i>{/each}</span>
    {:else}
      {app.practice.loop && app.selection ? 'Loop ready · ' : ''}{app.practice.tempoStep ? `+${app.practice.tempoStep} bpm/chorus · ` : ''}{app.practice.allKeys ? 'all 12 keys · ' : app.practice.keyStep ? 'key moves each chorus · ' : ''}<span class="kbd">Space to play</span>
    {/if}
    {#if takes.length && !app.play.playing}
      <button class="loop" class:on={sheet === 'takes'} aria-expanded={sheet === 'takes'} onclick={() => toggle('takes')}>Takes ({takes.length})</button>
    {/if}
    {#if app.selection}
      {@const a = Math.min(app.selection.a, app.selection.b) + 1}
      {@const b = Math.max(app.selection.a, app.selection.b) + 1}
      <button class="loop" class:on={app.practice.loop} aria-pressed={app.practice.loop} onclick={toggleLoop}>
        <svg class="loopi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" /><path d="M18 3v4h-4M6 21v-4h4" /></svg> Loop {a === b ? `bar ${a}` : `bars ${a}–${b}`}
      </button>
    {/if}
  </div>
</div>

<style>
  .transport {
    position: sticky;
    bottom: 0;
    z-index: 20;
    background: var(--bar);
    border-top: 1px solid var(--line);
    padding: 8px 10px calc(6px + env(safe-area-inset-bottom));
    backdrop-filter: blur(12px);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 980px;
    margin: 0 auto;
  }
  .play {
    width: 52px;
    height: 52px;
    flex: none;
    border-radius: 50%;
    border: none;
    background: var(--accent);
    color: #111;
    display: grid;
    place-items: center;
  }
  .play.on {
    background: var(--ink);
    color: var(--bg);
  }
  .play svg {
    width: 26px;
    height: 26px;
    fill: currentColor;
  }
  .tempo {
    display: flex;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
    flex: none;
  }
  .tempo button {
    background: transparent;
    border: none;
    color: var(--ink);
    height: 44px;
  }
  .step {
    width: 36px;
    font-size: 20px;
  }
  /* the number sits on the same center line as − and +; "bpm" hangs below it */
  .val {
    position: relative;
    min-width: 44px;
    padding: 0 2px;
    line-height: 44px;
  }
  .val strong {
    font-size: 17px;
    font-variant-numeric: tabular-nums;
  }
  .val small {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 3px;
    line-height: 1;
    font-size: 9px;
    color: var(--muted);
    text-align: center;
  }
  .sel select {
    height: 44px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background-color: var(--panel);
    color: var(--ink);
    font-size: 15px;
    max-width: 100%;
  }
  .sel.style {
    flex: 1;
    min-width: 0;
  }
  .sel.style {
    position: relative;
    max-width: 260px;
  }
  .sel.style select {
    width: 100%;
  }
  @media (max-width: 520px) {
    .bar {
      flex-wrap: wrap;
    }
    .sel.key select {
      width: 72px;
    }
    .sel.style {
      order: 10;
      flex: 1 1 100%;
    }
    .sel.style select {
      height: 34px;
      font-size: 14px;
    }
  }
  .icon {
    width: 44px;
    height: 44px;
    flex: none;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
    display: grid;
    place-items: center;
  }
  .icon.on {
    background: var(--sel);
    border-color: var(--accent);
  }
  .icon svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .status {
    max-width: 980px;
    margin: 6px auto 0;
    font-size: 12px;
    color: var(--muted);
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 16px;
  }
  .loop {
    margin-left: auto;
    min-height: 26px;
    font-size: 12px;
    border-radius: 999px;
    padding: 0 10px;
  }
  .loopi {
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    vertical-align: -2px;
  }
  .loop + .loop {
    margin-left: 6px;
  }
  .rec {
    width: 44px;
    height: 44px;
    flex: none;
    border-radius: 50%;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--danger);
    display: grid;
    place-items: center;
  }
  .rec svg {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  .rec.on {
    background: var(--danger);
    border-color: var(--danger);
    color: #fff;
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.6;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rec.on {
      animation: none;
    }
  }
  .recdot {
    color: var(--danger);
    font-weight: 600;
  }
  .takes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  .takes li {
    display: grid;
    gap: 6px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .takes .meta {
    font-size: 13px;
  }
  .takes audio {
    width: 100%;
    height: 36px;
  }
  .takes .danger {
    color: var(--danger);
  }
  .takes .acts {
    display: flex;
    gap: 8px;
  }
  .loop.on {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
    font-weight: 600;
  }
  .beats {
    display: inline-flex;
    gap: 4px;
  }
  .beats i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--line);
  }
  .beats i.on {
    background: var(--accent);
  }
  .sheet {
    max-width: 980px;
    margin: 0 auto 10px;
    max-height: 55vh;
    overflow: auto;
  }
  .sheet h3 {
    font-size: 13px;
    margin: 6px 0;
    color: var(--muted);
  }
  .opts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 8px 14px;
  }
  .opts label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 13px;
  }
  .opts label.check {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .opts small {
    color: var(--muted);
    width: 100%;
  }
  .opts select {
    height: 38px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background-color: var(--panel);
    color: var(--ink);
  }
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 14px;
    margin-bottom: 8px;
  }
  .row input[type='range'] {
    flex: 1;
    min-width: 160px;
  }
  .row button,
  .mute {
    height: 36px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
  }
  .mix {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
  }
  .mix label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
  }
  .mix input {
    flex: 1;
  }
  .mute {
    width: 74px;
    flex: none;
  }
  span.mute {
    border-color: transparent;
    background: none;
  }
  .mute.on {
    background: var(--danger);
    color: #fff;
    border-color: var(--danger);
  }
  .note {
    font-size: 12px;
    color: var(--muted);
    margin: 6px 0 0;
  }
  @media (max-width: 420px) {
    .bar {
      gap: 6px;
    }
    .sel.key select {
      width: 68px;
    }
  }
  @media (hover: none) {
    .kbd,
    .status.idle {
      display: none;
    }
  }
  /* 7. match the chart + side panel width on desktop */
  .wide .bar,
  .wide .status,
  .wide .sheet {
    max-width: 1400px;
  }
</style>
