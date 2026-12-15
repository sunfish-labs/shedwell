<script lang="ts">
  import Chart from './Chart.svelte';
  import ChordHelp from './ChordHelp.svelte';
  import SoloPanel from './SoloPanel.svelte';
  import Transport from './Transport.svelte';
  import Editor from './Editor.svelte';
  import { app, go, playSettings, removeSong, restartIfPlaying, saveSong, savePlaylist, stop, stopListening, toast } from '../lib/state.svelte';
  import { learner } from '../lib/solo/learners';
  import { forInstrument, keyShift, transposeSong, INSTRUMENTS } from '../lib/music/transpose';
  import { resolveSlots, uid, type Song } from '../lib/music/song';
  import { getStyle } from '../lib/audio/styles';
  import { exportIreal } from '../lib/music/ireal';
  import { toChartText } from '../lib/music/chartText';
  import { renderPerformance, toMidi } from '../lib/export/midi';
  import { toMusicXml } from '../lib/export/musicxml';
  import { download, fileSafe } from '../lib/util/download';

  let { song }: { song: Song } = $props();

  let editing = $state(false);
  let menu = $state(false);
  let helpOpen = $state(true);

  const semis = $derived(app.play.playing ? app.play.semis : app.transpose);
  const shown = $derived(editing ? song : forInstrument(transposeSong(song, semis), app.prefs.instrument));
  const shownKey = $derived(shown.key.replace('-', 'm'));

  const lo = $derived(app.selection ? Math.min(app.selection.a, app.selection.b) : -1);
  const helpSyms = $derived.by(() => {
    if (lo < 0 || editing || !helpOpen) return [];
    const slots = resolveSlots(shown);
    const m = shown.measures[lo];
    const fromBar = m.simile || m.nc ? [] : m.chords.filter((c): c is string => !!c);
    return fromBar.length ? fromBar : slots[lo].filter((s) => s !== 'NC').slice(0, 1);
  });
  const nextSym = $derived.by(() => {
    if (lo < 0) return null;
    const slots = resolveSlots(shown);
    const last = helpSyms[helpSyms.length - 1];
    for (let i = lo + 1; i < slots.length; i++) for (const s of slots[i]) if (s !== 'NC' && s !== last) return s;
    return null;
  });

  // Below 900px chord help docks above the transport; track both heights so the chart can scroll clear of them.
  let helpH = $state(0);
  let transportH = $state(0);
  $effect(() => {
    void editing;
    const el = document.querySelector('.songview .transport, .songview .editor');
    if (!el) return;
    const ro = new ResizeObserver(() => (transportH = (el as HTMLElement).offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  });
  const docked = () => !matchMedia('(min-width: 900px)').matches;

  function onselect(sel: { a: number; b: number } | null, opts: { fromTap: boolean }) {
    app.selection = sel;
    helpOpen = true;
    // Keep the tapped bar visible above the docked help panel.
    if (opts.fromTap && sel && !editing && docked())
      setTimeout(() => {
        const cell = document.querySelector(`.chart [data-i="${sel.b}"]`);
        if (!cell) return;
        const over = cell.getBoundingClientRect().bottom - (innerHeight - transportH - helpH - 8);
        if (over > 0) scrollBy({ top: over, behavior: 'smooth' });
      }, 60);
  }
  function closeHelp() {
    helpOpen = false;
    if (!app.practice.loop) app.selection = null; // a lone highlighted bar with no help reads as a bug
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !editing && !menu && app.selection) {
      app.selection = null;
      helpOpen = true;
    }
  }

  const soloShown = $derived(app.solo.on && !editing);
  function toggleSolo() {
    app.solo.on = !app.solo.on;
    if (app.solo.on) {
      // show the chart in the soloist's transposition
      app.prefs.instrument = learner(app.solo.learner).inst;
    } else {
      app.solo.lesson = '';
      stopListening();
    }
    restartIfPlaying(song);
  }

  function toggleEdit() {
    editing = !editing;
    stop();
    if (editing && !app.selection) app.selection = { a: 0, b: 0 };
  }

  async function shareLink() {
    menu = false;
    const link = exportIreal([song]);
    try {
      await navigator.clipboard.writeText(link);
      toast('irealb:// link copied to the clipboard');
    } catch {
      download(fileSafe(song.title) + '.html', `<!doctype html><meta charset="utf-8"><a href="${link}">${song.title}</a>`, 'text/html');
    }
  }
  function exportFile(kind: 'midi' | 'xml' | 'txt' | 'html') {
    menu = false;
    const name = fileSafe(song.title);
    if (kind === 'midi') download(name + '.mid', toMidi(song, renderPerformance(song, playSettings(song))) as BlobPart, 'audio/midi');
    else if (kind === 'xml') download(name + '.musicxml', toMusicXml(forInstrument(transposeSong(song, app.transpose), app.prefs.instrument)), 'application/vnd.recordare.musicxml+xml');
    else if (kind === 'txt') download(name + '.txt', toChartText(song), 'text/plain');
    else {
      const link = exportIreal([song]);
      download(name + '.html', `<!doctype html><meta charset="utf-8"><title>${song.title}</title><a href="${link}">${song.title}</a>`, 'text/html');
    }
  }
  async function duplicate() {
    menu = false;
    const copy: Song = { ...JSON.parse(JSON.stringify(song)), id: uid(), title: song.title + ' (copy)', source: 'user', created: Date.now(), updated: Date.now() };
    await saveSong(copy);
    go(copy.id);
    toast('Duplicated');
  }
  async function del() {
    menu = false;
    if (!confirm(`Delete “${song.title}”? This cannot be undone (export a backup first if unsure).`)) return;
    await removeSong(song.id);
    go();
  }
  async function addTo(pid: string) {
    menu = false;
    const p = app.playlists.find((x) => x.id === pid);
    if (!p) return;
    if (!p.songIds.includes(song.id)) await savePlaylist({ ...p, songIds: [...p.songIds, song.id] });
    toast(`Added to ${p.name}`);
  }
</script>

<svelte:window onkeydown={onkey} />

<div class="songview" class:editing>
  <header class="top">
    <button class="back" onclick={() => go()} aria-label="Back to library">‹</button>
    <div class="title">
      <h1>{song.title}</h1>
      <p>
        {song.composer || '—'} · {getStyle(song.style).name} · <strong>{shownKey}</strong>
        {#if app.prefs.instrument !== 'C' && !editing}<span class="inst">{app.prefs.instrument} part</span>{/if}
        {#if editing}<span class="inst">editing in concert {song.key.replace('-', 'm')}</span>{/if}
      </p>
    </div>
    {#if !editing}<button class="solo-btn" class:on={app.solo.on} onclick={toggleSolo} aria-pressed={app.solo.on}>Solo</button>{/if}
    <button class="edit" class:on={editing} onclick={toggleEdit} aria-pressed={editing}>{editing ? 'Done' : 'Edit'}</button>
    <div class="menuwrap">
      <button class="more" onclick={() => (menu = !menu)} aria-expanded={menu} aria-haspopup="menu" aria-label="More actions"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg></button>
      {#if menu}
        <div class="menu" role="menu">
          <button role="menuitem" onclick={shareLink}>Copy irealb:// link</button>
          <button role="menuitem" onclick={() => exportFile('html')}>Save irealb:// HTML file</button>
          <button role="menuitem" onclick={() => exportFile('midi')}>Export MIDI (current settings)</button>
          <button role="menuitem" onclick={() => exportFile('xml')}>Export MusicXML (shown key)</button>
          <button role="menuitem" onclick={() => exportFile('txt')}>Export chart text</button>
          <button role="menuitem" onclick={duplicate}>Duplicate</button>
          {#each app.playlists as p (p.id)}<button role="menuitem" onclick={() => addTo(p.id)}>Add to “{p.name}”</button>{/each}
          <button role="menuitem" class="danger" onclick={del}>Delete…</button>
        </div>
      {/if}
    </div>
  </header>

  <main class:split={soloShown || (!editing && helpSyms.length > 0)} style:--help-h="{soloShown || helpSyms.length ? helpH : 0}px" style:--transport-h="{transportH}px">
    <Chart song={shown} active={app.prefs.hideMarker ? -1 : app.play.measure} selection={app.selection} chordStyle={app.prefs.chordStyle} {onselect} />
    {#if soloShown}
      <aside class="help solo" bind:clientHeight={helpH} aria-label="Solo practice">
        <SoloPanel {song} onclose={toggleSolo} />
      </aside>
    {:else if !editing && helpSyms.length}
      <aside class="help" bind:clientHeight={helpH} aria-label="Chord help">
        {#key helpSyms.join('|')}
          <ChordHelp syms={helpSyms} next={nextSym} chordStyle={app.prefs.chordStyle} onclose={closeHelp} />
        {/key}
      </aside>
    {:else if !editing && app.selection && !helpOpen}
      <p class="tip"><button class="show-help" onclick={() => (helpOpen = true)}>Show chord help</button> Esc clears the selection.</p>
    {:else if !editing && app.prefs.showHelp && !app.selection}
      <p class="tip">Tap a bar for piano and guitar voicings and scale ideas. Drag across bars to select a range to loop.{app.prefs.instrument !== 'C' ? ` Showing the ${INSTRUMENTS[app.prefs.instrument].label} part.` : ''}</p>
    {/if}
  </main>

  {#if editing}
    <Editor {song} />
  {:else}
    <Transport {song} wide={soloShown || helpSyms.length > 0} />
  {/if}
</div>

<style>
  .songview {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  main {
    flex: 1;
    max-width: 980px;
    width: 100%;
    margin: 0 auto;
    box-sizing: border-box;
  }
  main {
    padding-bottom: var(--help-h, 0px);
  }
  @media (max-width: 899px) {
    .help {
      position: fixed;
      left: 0;
      right: 0;
      bottom: var(--transport-h, 0px);
      z-index: 18;
      max-height: min(46dvh, 420px);
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--panel);
      border-top: 1px solid var(--line);
      box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.18);
    }
  }
  .show-help {
    margin-right: 6px;
  }
  @media (min-width: 900px) {
    main {
      padding-bottom: 0;
    }
    main.split {
      max-width: 1400px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 400px);
      gap: 8px;
      align-items: start;
    }
    main.split .help {
      position: sticky;
      top: 64px;
      max-height: calc(100dvh - 64px - 110px);
      overflow-y: auto;
    }
  }
  .top {
    position: sticky;
    top: 0;
    z-index: 15;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: calc(6px + env(safe-area-inset-top)) 10px 6px;
    background: var(--bar);
    border-bottom: 1px solid var(--line);
    backdrop-filter: blur(12px);
  }
  .title {
    flex: 1;
    min-width: 0;
  }
  h1 {
    font-size: 18px;
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title p {
    margin: 1px 0 0;
    font-size: 12px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title strong {
    color: var(--ink);
  }
  .inst {
    background: var(--sel);
    border-radius: 4px;
    padding: 0 4px;
    margin-left: 4px;
  }
  button {
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    border-radius: 9px;
    height: 44px;
    padding: 0 12px;
    font-size: 15px;
  }
  .back {
    width: 44px;
    padding: 0;
    font-size: 24px;
    line-height: 1;
  }
  .solo-btn.on {
    background: var(--sel);
    border-color: var(--accent);
    font-weight: 600;
  }
  @media (max-width: 899px) {
    .help.solo {
      max-height: min(62dvh, 600px);
    }
  }
  .edit.on {
    background: var(--accent);
    color: #111;
    border-color: var(--accent);
    font-weight: 600;
  }
  .more {
    width: 44px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .more svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
  }
  .menuwrap {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 44px;
    display: flex;
    flex-direction: column;
    min-width: 250px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 6px;
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25);
    z-index: 30;
  }
  .menu button {
    border: none;
    text-align: left;
    background: transparent;
    height: 40px;
  }
  .menu button:hover {
    background: var(--sel);
  }
  .danger {
    color: var(--danger);
  }
  .tip {
    color: var(--muted);
    font-size: 13px;
    padding: 0 16px;
  }
</style>
