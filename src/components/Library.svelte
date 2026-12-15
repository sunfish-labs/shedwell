<script lang="ts">
  import { LESSONS } from '../lib/solo/course';
  import { app, go, reloadAll, removePlaylist, savePlaylist, savePrefs, saveSong, setInstrument, toast } from '../lib/state.svelte';
  import { getStyle } from '../lib/audio/styles';
  import { importIreal, exportIreal } from '../lib/music/ireal';
  import { parseChartText } from '../lib/music/chartText';
  import { newSong, uid, type Song } from '../lib/music/song';
  import { exportBackup, importBackup } from '../lib/data/db';
  import { download } from '../lib/util/download';
  import { INSTRUMENTS, type Instrument } from '../lib/music/transpose';

  let q = $state('');
  let tag = $state('');
  let list = $state(''); // playlist id or ''
  let importOpen = $state(false);
  let settingsOpen = $state(false);
  let pasted = $state('');
  let importMsg = $state('');

  const tags = $derived([...new Set(app.songs.flatMap((s) => s.tags))].sort());
  const playlist = $derived(app.playlists.find((p) => p.id === list));

  const songs = $derived.by(() => {
    const needle = q.trim().toLowerCase();
    let out = playlist ? playlist.songIds.map((id) => app.songs.find((s) => s.id === id)).filter((s): s is Song => !!s) : [...app.songs].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
    if (tag) out = out.filter((s) => s.tags.includes(tag));
    if (needle) out = out.filter((s) => `${s.title} ${s.composer} ${s.tags.join(' ')} ${getStyle(s.style).name} ${s.key}`.toLowerCase().includes(needle));
    return out;
  });

  // practice stats
  const weekAgo = Date.now() - 7 * 86400e3;
  const minutesThisWeek = $derived(Math.round(app.sessions.filter((s) => s.start > weekAgo).reduce((t, s) => t + s.seconds, 0) / 60));
  const daysThisWeek = $derived(new Set(app.sessions.filter((s) => s.start > weekAgo).map((s) => new Date(s.start).toDateString())).size);
  const lastBySong = $derived.by(() => {
    const m = new Map<string, { last: number; best: number; total: number }>();
    for (const s of app.sessions) {
      const e = m.get(s.songId) ?? { last: 0, best: 0, total: 0 };
      e.last = Math.max(e.last, s.start);
      e.best = Math.max(e.best, s.maxTempo);
      e.total += s.seconds;
      m.set(s.songId, e);
    }
    return m;
  });

  function ago(t: number) {
    const d = Math.floor((Date.now() - t) / 86400e3);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
  }

  async function create() {
    const s = newSong({ title: 'New chart', source: 'user' });
    await saveSong(s);
    go(s.id);
  }

  async function addSongs(found: Song[], playlistName?: string) {
    for (const s of found) await saveSong(s);
    if (playlistName && found.length > 1) await savePlaylist({ id: uid(), name: playlistName, songIds: found.map((s) => s.id) });
  }

  async function importText(text: string) {
    importMsg = '';
    text = text.trim();
    if (!text) return;
    if (/irealb(ook)?:\/\//.test(text)) {
      const r = importIreal(text);
      if (!r.songs.length) {
        importMsg = 'No charts found in that link.';
        return;
      }
      await addSongs(r.songs.map((s) => ({ ...s, source: 'import' as const })), r.playlist);
      const warn = r.warnings.length ? ` (${r.warnings.length} warning${r.warnings.length > 1 ? 's' : ''}: ${r.warnings.slice(0, 3).map((w) => `${w.song}: ${w.message}`).join('; ')})` : '';
      toast(`Imported ${r.songs.length} chart${r.songs.length > 1 ? 's' : ''}${r.playlist ? ` into “${r.playlist}”` : ''}${warn}`);
      done(r.songs.length === 1 ? r.songs[0].id : undefined);
      return;
    }
    if (text.startsWith('{')) {
      try {
        const res = await importBackup(JSON.parse(text));
        await reloadAll();
        toast(`Restored ${res.songs} charts, ${res.playlists} playlists, ${res.sessions} sessions${res.skipped ? `, skipped ${res.skipped} invalid` : ''}`);
        done();
      } catch (e) {
        importMsg = (e as Error).message;
      }
      return;
    }
    const r = parseChartText(text);
    if (!r.song.measures.length) {
      importMsg = 'Could not find any bars. Paste an irealb:// link, a Shedwell backup, or chart text like: | C^7 | A-7 | D-7 | G7 |';
      return;
    }
    await saveSong({ ...r.song, source: 'import' });
    if (r.errors.length) toast(`Imported with ${r.errors.length} problem${r.errors.length > 1 ? 's' : ''}: ${r.errors[0].message}`);
    done(r.song.id);
  }

  function done(openId?: string) {
    importOpen = false;
    pasted = '';
    if (openId) go(openId);
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement; // currentTarget is null after an await
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > 20e6) {
      importMsg = 'That file is too large (over 20 MB).';
      return;
    }
    await importText(await f.text());
  }

  async function backup() {
    const b = await exportBackup();
    download(`shedwell-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b), 'application/json');
  }

  async function newPlaylist() {
    const name = prompt('Playlist name');
    if (!name?.trim()) return;
    const p = { id: uid(), name: name.trim(), songIds: [] };
    await savePlaylist(p);
    list = p.id;
  }
  async function sharePlaylist() {
    if (!playlist) return;
    const ss = playlist.songIds.map((id) => app.songs.find((s) => s.id === id)).filter((s): s is Song => !!s);
    if (!ss.length) return toast('This playlist is empty.');
    const link = exportIreal(ss, playlist.name);
    download(playlist.name.replace(/[^\w\s-]/g, '') + '.html', `<!doctype html><meta charset="utf-8"><title>${playlist.name}</title><a href="${link}">${playlist.name} (${ss.length} charts)</a>`, 'text/html');
  }
  async function delPlaylist() {
    if (!playlist || !confirm(`Delete playlist “${playlist.name}”? The charts stay in your library.`)) return;
    await removePlaylist(playlist.id);
    list = '';
  }
  async function removeFromPlaylist(id: string) {
    if (!playlist) return;
    await savePlaylist({ ...playlist, songIds: playlist.songIds.filter((x) => x !== id) });
  }
  async function move(id: string, d: number) {
    if (!playlist) return;
    const ids = [...playlist.songIds];
    const i = ids.indexOf(id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await savePlaylist({ ...playlist, songIds: ids });
  }

  function setPref<K extends keyof typeof app.prefs>(k: K, v: (typeof app.prefs)[K]) {
    app.prefs[k] = v;
    void savePrefs();
  }
  const soloDone = $derived(LESSONS.filter((l) => app.progress[l.id]?.done).length);
</script>

<div class="lib">
  <header class="top">
    <div class="brand">
      <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width="28" height="28" />
      <h1>Shedwell</h1>
    </div>
    <button onclick={() => (importOpen = true)}>Import</button>
    <button class="primary" onclick={create}>+ New</button>
    <button class="icon" onclick={() => (settingsOpen = !settingsOpen)} aria-expanded={settingsOpen} aria-label="Settings"><svg viewBox="0 0 24 24" aria-hidden="true" stroke-linejoin="round"><path d="M10.3 3h3.4l.5 2.4 1.7 1 2.3-.8 1.7 2.9-1.8 1.6v2l1.8 1.6-1.7 2.9-2.3-.8-1.7 1-.5 2.4h-3.4l-.5-2.4-1.7-1-2.3.8-1.7-2.9 1.8-1.6v-2L3.9 8.5l1.7-2.9 2.3.8 1.7-1z" /><circle cx="12" cy="12" r="3" /></svg></button>
  </header>

  <main>
    {#if settingsOpen}
      <section class="panel" aria-label="Settings">
        <label>Instrument
          <select value={app.prefs.instrument} onchange={(e) => setInstrument(e.currentTarget.value as Instrument)}>
            {#each Object.entries(INSTRUMENTS) as [k, v] (k)}<option value={k}>{v.label}</option>{/each}
          </select>
        </label>
        <label>Chord symbols
          <select value={app.prefs.chordStyle} onchange={(e) => setPref('chordStyle', e.currentTarget.value as 'jazz' | 'text')}>
            <option value="jazz">Jazz (△ − ø °)</option>
            <option value="text">Plain (maj7 m7 m7b5 dim)</option>
          </select>
        </label>
        <label>Theme
          <select value={app.prefs.theme} onchange={(e) => setPref('theme', e.currentTarget.value as 'auto' | 'light' | 'dark')}>
            <option value="auto">Match system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" checked={app.prefs.showHelp} onchange={(e) => setPref('showHelp', e.currentTarget.checked)} /> Show tips</label>
        <div class="row">
          <button onclick={backup}>Export backup</button>
          <button onclick={() => (importOpen = true)}>Restore backup…</button>
        </div>
        <p class="fine">Your charts and practice history live only on this device. Export a backup now and then. <a href="#/about">About, credits &amp; licenses</a></p>
      </section>
    {/if}

    <a class="learncard" href="#/learn">
      <strong>Learn to solo</strong>
      <span>{soloDone ? `${soloDone} of ${LESSONS.length} lessons done · continue` : 'Eight steps from roots to your own solo, with mic feedback'} ›</span>
    </a>

    <section class="stats" aria-label="Practice this week">
      <div><strong>{minutesThisWeek}</strong><span>minutes this week</span></div>
      <div><strong>{daysThisWeek}</strong><span>days practiced</span></div>
      <div><strong>{app.songs.length}</strong><span>charts</span></div>
    </section>

    <div class="search">
      <input type="search" placeholder="Search title, composer, style, tag…" bind:value={q} aria-label="Search charts" />
    </div>

    <nav class="chips" aria-label="Playlists">
      <button class:on={!list} onclick={() => (list = '')}>All charts</button>
      {#each app.playlists as p (p.id)}
        <button class:on={list === p.id} onclick={() => (list = p.id)}>{p.name} <small>{p.songIds.length}</small></button>
      {/each}
      <button onclick={newPlaylist} aria-label="New playlist">+ Playlist</button>
    </nav>
    {#if tags.length}
      <nav class="chips tags" aria-label="Tags">
        {#each tags as t (t)}
          <button class:on={tag === t} onclick={() => (tag = tag === t ? '' : t)}>#{t}</button>
        {/each}
      </nav>
    {/if}
    {#if playlist}
      <div class="plbar">
        <button class="small" onclick={sharePlaylist}>Export as irealb:// link</button>
        <button class="small danger" onclick={delPlaylist}>Delete playlist</button>
      </div>
    {/if}

    <ul class="songs">
      {#each songs as s (s.id)}
        {@const st = lastBySong.get(s.id)}
        <li>
          <a href={'#/song/' + encodeURIComponent(s.id)}>
            <span class="t">{s.title}</span>
            <span class="m">{getStyle(s.style).name} · {s.key.replace('-', 'm')} · {s.tempo} bpm{s.composer ? ` · ${s.composer}` : ''}</span>
            {#if st}<span class="p">Practiced {ago(st.last)} · {Math.round(st.total / 60)} min total{st.best ? ` · up to ${st.best} bpm` : ''}</span>{/if}
          </a>
          {#if playlist}
            <div class="ord">
              <button class="small" onclick={() => move(s.id, -1)} aria-label={`Move ${s.title} up`}>↑</button>
              <button class="small" onclick={() => move(s.id, 1)} aria-label={`Move ${s.title} down`}>↓</button>
              <button class="small" onclick={() => removeFromPlaylist(s.id)} aria-label={`Remove ${s.title} from playlist`}>✕</button>
            </div>
          {/if}
        </li>
      {:else}
        <li class="empty">{playlist && !playlist.songIds.length ? 'This playlist is empty. Open a chart and use the ••• menu → Add to playlist.' : 'No charts match.'}</li>
      {/each}
    </ul>
    <footer class="foot"><a href="#/about">About Shedwell · credits &amp; licenses</a> · <a href="https://github.com/sunfish-labs/shedwell/issues/new" target="_blank" rel="noreferrer">Send feedback</a></footer>
  </main>

  {#if importOpen}
    <div class="sheet-bg" onclick={() => (importOpen = false)} role="presentation"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="imp-h">
      <h2 id="imp-h">Import charts</h2>
      <p>Paste an <code>irealb://</code> or <code>irealbook://</code> link (one chart or a whole playlist), a Shedwell backup, or chart text:</p>
      <textarea bind:value={pasted} rows="6" placeholder={'Title: My Tune\nKey: F\n[A] | F^7 | G-7 C7 | F^7 | C-7 F7 |'}></textarea>
      <div class="row">
        <button class="primary" onclick={() => importText(pasted)} disabled={!pasted.trim()}>Import</button>
        <label class="file">Choose file… <input type="file" accept=".html,.htm,.txt,.json,text/plain,text/html,application/json" onchange={onFile} /></label>
        <button onclick={() => (importOpen = false)}>Cancel</button>
      </div>
      {#if importMsg}<p class="err" role="alert">{importMsg}</p>{/if}
      <p class="fine">Charts you import stay on this device. Only import charts you have the right to use.</p>
    </div>
  {/if}
</div>

<style>
  .lib {
    min-height: 100dvh;
  }
  .top {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: calc(8px + env(safe-area-inset-top)) 12px 8px;
    background: var(--bar);
    border-bottom: 1px solid var(--line);
    backdrop-filter: blur(12px);
  }
  .brand {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h1 {
    margin: 0;
    font-size: 21px;
    letter-spacing: -0.01em;
  }
  main {
    max-width: 760px;
    margin: 0 auto;
    padding: 12px 12px calc(40px + env(safe-area-inset-bottom));
  }
  button,
  .file {
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    border-radius: 9px;
    min-height: 38px;
    padding: 0 12px;
    font-size: 15px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
    font-weight: 600;
  }
  .top button {
    min-height: 44px;
  }
  .icon svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
  }
  .icon {
    width: 44px;
    justify-content: center;
    padding: 0;
    font-size: 18px;
  }
  .small {
    min-height: 32px;
    font-size: 13px;
    padding: 0 9px;
  }
  .danger {
    color: var(--danger);
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 12px;
    display: grid;
    gap: 10px;
    margin-bottom: 12px;
  }
  .panel label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .panel label.check {
    justify-content: flex-start;
  }
  select {
    font-size: 15px;
    min-height: 36px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background-color: var(--bg);
    color: var(--ink);
    max-width: 60%;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
  }
  .fine {
    font-size: 12px;
    color: var(--muted);
    margin: 4px 0 0;
  }
  .fine a {
    color: inherit;
  }
  .learncard {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 12px 0 4px;
    padding: 12px 14px;
    border-radius: 14px;
    border: 1px solid var(--accent);
    background: var(--sel);
    color: var(--ink);
    text-decoration: none;
  }
  .learncard span {
    color: var(--muted);
    font-size: 13px;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-bottom: 12px;
  }
  .stats div {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
  }
  .stats strong {
    font-size: 22px;
    font-variant-numeric: tabular-nums;
  }
  .stats span {
    font-size: 12px;
    color: var(--muted);
  }
  .search input {
    width: 100%;
    box-sizing: border-box;
    font-size: 16px;
    min-height: 42px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    padding: 0 12px;
  }
  .chips {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 10px 0 2px;
    scrollbar-width: none;
  }
  .chips button {
    flex: none;
    border-radius: 999px;
    min-height: 40px;
    font-size: 14px;
  }
  .chips.tags button {
    font-size: 13px;
    min-height: 36px;
    color: var(--muted);
  }
  .chips button.on {
    background: var(--ink);
    color: var(--bg);
    border-color: var(--ink);
  }
  .chips small {
    opacity: 0.6;
  }
  .plbar {
    display: flex;
    gap: 8px;
    padding-top: 8px;
  }
  .songs {
    list-style: none;
    padding: 0;
    margin: 10px 0 0;
    border-top: 1px solid var(--line);
  }
  .songs li {
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--line);
  }
  .songs a {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 10px 4px;
    color: inherit;
    text-decoration: none;
  }
  .songs a:hover .t {
    color: var(--accent-strong);
  }
  .t {
    font-size: 17px;
    font-weight: 600;
  }
  .m,
  .p {
    font-size: 13px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .p {
    color: var(--accent-strong);
  }
  .ord {
    display: flex;
    gap: 4px;
  }
  .foot {
    text-align: center;
    font-size: 12px;
    padding: 24px 0 8px;
  }
  .foot a {
    display: inline-block;
    padding: 12px 4px;
    color: var(--muted);
  }
  .empty {
    padding: 20px 4px;
    color: var(--muted);
  }
  .sheet-bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    z-index: 40;
  }
  .sheet {
    position: fixed;
    z-index: 41;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    width: min(640px, 100%);
    box-sizing: border-box;
    background: var(--panel);
    border-radius: 16px 16px 0 0;
    padding: 16px 16px calc(16px + env(safe-area-inset-bottom));
  }
  .sheet h2 {
    margin: 0 0 6px;
    font-size: 19px;
  }
  .sheet p {
    margin: 0 0 8px;
    font-size: 14px;
    color: var(--muted);
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    font: 14px/1.4 ui-monospace, Menlo, monospace;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--ink);
    padding: 8px;
    margin-bottom: 8px;
  }
  .file input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .file {
    position: relative;
  }
  .file:focus-within {
    outline: 2px solid var(--accent);
  }
  .err {
    color: var(--danger) !important;
  }
</style>
