<script lang="ts">
  import Glyph from './Glyph.svelte';
  import { measureChordsText, parseChartText, parseMeasureChords, toChartText } from '../lib/music/chartText';
  import { normalizeChord, parseChord } from '../lib/music/chord';
  import { beatsOf, meters, emptyMeasure, type Measure, type Song } from '../lib/music/song';
  import { transposeToKey } from '../lib/music/transpose';
  import { STYLE_LIST } from '../lib/audio/styles';
  import { displayVoicing } from '../lib/music/voicing';
  import { app, previewChord, saveSong, toast } from '../lib/state.svelte';

  let { song }: { song: Song } = $props();

  // ----- history -----
  let undoStack: string[] = [];
  let redoStack: string[] = [];
  const snap = () => JSON.stringify({ measures: song.measures, timeSig: song.timeSig });
  function change(fn: () => void) {
    undoStack.push(snap());
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
    fn();
    persist();
  }
  function restore(s: string) {
    const v = JSON.parse(s);
    song.measures = v.measures;
    song.timeSig = v.timeSig;
    const n = song.measures.length - 1;
    if (app.selection) app.selection = { a: Math.min(app.selection.a, n), b: Math.min(app.selection.b, n) };
    persist();
  }
  const undo = () => undoStack.length && (redoStack.push(snap()), restore(undoStack.pop()!));
  const redo = () => redoStack.length && (undoStack.push(snap()), restore(redoStack.pop()!));
  let saveT = 0;
  function persist() {
    clearTimeout(saveT);
    saveT = window.setTimeout(() => saveSong(song), 250);
  }

  // ----- selection -----
  const lo = $derived(app.selection ? Math.min(app.selection.a, app.selection.b) : -1);
  const hi = $derived(app.selection ? Math.max(app.selection.a, app.selection.b) : -1);
  const cur = $derived(lo >= 0 ? song.measures[lo] : null);
  const beats = $derived(lo >= 0 ? beatsOf(meters(song)[lo]) : 4);
  const select = (i: number) => (app.selection = { a: i, b: i });

  // ----- bar text entry -----
  let text = $state('');
  let input: HTMLInputElement | undefined = $state();
  $effect(() => {
    text = cur ? measureChordsText(cur).replace(/^\.$/, '') : '';
  });
  const badTokens = $derived(
    text
      .split(/\s+/)
      .filter((t) => t && t !== '.' && t !== '%' && !/^N\.?C\.?$/i.test(t) && !normalizeChord(t)),
  );

  function commit() {
    if (lo < 0 || badTokens.length) return false;
    const m = song.measures[lo];
    const t = text.trim();
    const before = measureChordsText(m);
    const next: Measure = { ...m, simile: undefined, nc: undefined };
    if (t === '%') next.simile = true;
    else if (/^N\.?C\.?$/i.test(t)) next.nc = true;
    const toks = t && !next.simile && !next.nc ? t.split(/\s+/) : [];
    next.chords = next.simile || next.nc || !toks.length ? Array(beats).fill(null) : parseMeasureChords(toks, beats).slots;
    if (measureChordsText(next) === before) return true;
    change(() => (song.measures[lo] = clean(next)));
    // let the player hear what was typed
    const c = parseChord(next.chords.find(Boolean) ?? '');
    if (c) {
      const v = displayVoicing(c);
      previewChord([...v.left, ...v.right]);
    }
    return true;
  }
  function clean(m: Measure): Measure {
    return Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && v !== false && v !== '')) as unknown as Measure;
  }
  function move(d: number) {
    if (lo < 0) return;
    let n = lo + d;
    if (n >= song.measures.length) {
      change(() => song.measures.push(emptyMeasure(beatsOf(meters(song)[song.measures.length - 1]))));
    }
    n = Math.max(0, Math.min(song.measures.length - 1, n));
    select(n);
    queueMicrotask(() => input?.select());
  }
  function onInputKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      if (commit()) move(1);
    } else if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      if (commit()) move(-1);
    } else if (e.key === 'Escape') {
      text = cur ? measureChordsText(cur) : '';
      input?.blur();
    }
  }
  function insertText(s: string) {
    if (!input) return;
    const a = input.selectionStart ?? text.length;
    const b = input.selectionEnd ?? text.length;
    text = text.slice(0, a) + s + text.slice(b);
    const pos = a + s.length;
    queueMicrotask(() => {
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(pos, pos);
    });
  }
  function backspace() {
    const parts = text.trimEnd().split(' ');
    const last = parts.pop() ?? '';
    // remove the last quality/accidental chunk first, then the root
    const m = /^(.*?)([A-G][b#]?)(.*)$/.exec(last);
    text = (parts.length ? parts.join(' ') + ' ' : '') + (m && m[3] ? m[1] + m[2] : '');
  }

  const ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const QUALS: [string, string][] = [
    ['maj7', '△7'], ['m7', '−7'], ['7', '7'], ['m7b5', 'ø'], ['dim7', '°7'], ['6', '6'], ['m6', '−6'], ['9', '9'], ['13', '13'],
    ['7b9', '7♭9'], ['7#9', '7♯9'], ['7alt', '7alt'], ['7sus4', '7sus'], ['maj7#11', '△♯11'], ['m', '−'], ['mMaj7', '−△7'], ['7#11', '7♯11'], ['69', '6/9'],
  ];

  // ----- measure inspector -----
  function setAttr<K extends keyof Measure>(k: K, v: Measure[K] | undefined) {
    if (lo < 0) return;
    change(() => {
      const m = { ...song.measures[lo] } as Measure;
      if (v === undefined || v === '' || v === false) delete m[k];
      else m[k] = v;
      if (k === 'timeSig' && v) {
        // resize slots of this bar and following bars in the same meter
        const ms = meters({ ...song, measures: song.measures.map((x, i) => (i === lo ? m : x)) });
        song.measures[lo] = m;
        song.measures.forEach((x, i) => {
          const b = beatsOf(ms[i]);
          if (i >= lo && x.chords.length !== b) song.measures[i] = { ...x, chords: resize(x.chords, b) };
        });
        if (lo === 0) {
          song.timeSig = v as string;
          delete song.measures[0].timeSig;
        }
      } else song.measures[lo] = m;
    });
  }
  function resize(ch: (string | null)[], b: number): (string | null)[] {
    const out: (string | null)[] = Array(b).fill(null);
    ch.forEach((c, i) => {
      if (c) out[Math.min(b - 1, Math.floor((i * b) / ch.length))] ??= c;
    });
    return out;
  }

  // ----- measure operations -----
  let clip: Measure[] = [];
  function copy() {
    if (lo < 0) return;
    clip = JSON.parse(JSON.stringify(song.measures.slice(lo, hi + 1)));
    const txt = toChartText({ ...song, measures: clip }, { header: false });
    navigator.clipboard?.writeText(txt).catch(() => {});
    toast(`Copied ${clip.length} bar${clip.length > 1 ? 's' : ''}`);
  }
  async function paste(insert = false) {
    if (lo < 0) return;
    let src = clip;
    if (!src.length) {
      const t = await navigator.clipboard?.readText().catch(() => '');
      if (t) src = parseChartText(t).song.measures;
    }
    if (!src.length) return toast('Nothing to paste');
    const items = JSON.parse(JSON.stringify(src)) as Measure[];
    change(() => {
      if (insert) song.measures.splice(lo, 0, ...items);
      else song.measures.splice(lo, Math.min(items.length, song.measures.length - lo), ...items);
    });
    app.selection = { a: lo, b: lo + items.length - 1 };
  }
  function cut() {
    copy();
    del();
  }
  function del() {
    if (lo < 0) return;
    if (hi - lo + 1 >= song.measures.length) return toast('A chart needs at least one bar');
    change(() => song.measures.splice(lo, hi - lo + 1));
    select(Math.min(lo, song.measures.length - 1));
  }
  function insert(after: boolean) {
    const at = lo < 0 ? song.measures.length : after ? hi + 1 : lo;
    const b = beatsOf(meters(song)[Math.max(0, Math.min(at, song.measures.length - 1))]);
    change(() => song.measures.splice(at, 0, emptyMeasure(b)));
    select(at);
  }
  function duplicate() {
    if (lo < 0) return;
    const items = JSON.parse(JSON.stringify(song.measures.slice(lo, hi + 1)));
    change(() => song.measures.splice(hi + 1, 0, ...items));
    app.selection = { a: hi + 1, b: hi + items.length };
  }

  function onWindowKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    const typing = !!t.closest('input, textarea, select');
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') {
      if (typing && t !== input) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (typing) return;
    if (mod && e.key === 'c') (e.preventDefault(), copy());
    else if (mod && e.key === 'x') (e.preventDefault(), cut());
    else if (mod && e.key === 'v') (e.preventDefault(), paste(e.shiftKey));
    else if (mod && e.key === 'd') (e.preventDefault(), duplicate());
    else if ((e.key === 'Delete' || e.key === 'Backspace') && lo >= 0) (e.preventDefault(), del());
    else if (e.key === 'ArrowRight' && lo >= 0) select(Math.min(song.measures.length - 1, lo + 1));
    else if (e.key === 'ArrowLeft' && lo >= 0) select(Math.max(0, lo - 1));
    else if (e.key === 'Enter' && lo >= 0) (e.preventDefault(), input?.focus());
  }

  // ----- song info / text mode -----
  let panel = $state<'' | 'info' | 'text'>('');
  let chartText = $state('');
  let textErrors = $state<string[]>([]);
  function openText() {
    chartText = toChartText(song);
    textErrors = [];
    panel = panel === 'text' ? '' : 'text';
  }
  function applyText() {
    const { song: parsed, errors } = parseChartText(chartText);
    textErrors = errors.map((e) => e.message);
    if (errors.length) return;
    change(() => {
      song.title = parsed.title;
      song.composer = parsed.composer;
      song.style = STYLE_LIST.some((s) => s.id === parsed.style) ? parsed.style : song.style;
      song.key = parsed.key;
      song.tempo = parsed.tempo;
      song.timeSig = parsed.timeSig;
      song.tags = parsed.tags;
      song.measures = parsed.measures;
    });
    app.selection = null;
    toast('Chart updated');
  }
  function hardTranspose(key: string) {
    const t = transposeToKey(song, key);
    change(() => {
      song.measures = t.measures;
      song.key = t.key;
    });
    app.transpose = 0;
    toast(`Chart rewritten in ${t.key.replace('-', 'm')}`);
  }
  const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
</script>

<svelte:window onkeydown={onWindowKey} />

<div class="editor" aria-label="Chart editor">
  {#if panel === 'info'}
    <div class="panel">
      <div class="fields">
        <label>Title <input bind:value={song.title} oninput={persist} /></label>
        <label>Composer <input bind:value={song.composer} oninput={persist} /></label>
        <label
          >Key
          <select bind:value={song.key} onchange={persist}>
            {#each KEYS as k (k)}<option value={k}>{k}</option><option value={k + '-'}>{k}m</option>{/each}
          </select></label
        >
        <label
          >Time
          <select value={song.timeSig} onchange={(e) => { select(0); setAttr('timeSig', e.currentTarget.value); }}>
            {#each ['4/4', '3/4', '2/4', '5/4', '6/4', '6/8', '12/8', '2/2'] as t (t)}<option value={t}>{t}</option>{/each}
          </select></label
        >
        <label>Tags <input value={song.tags.join(', ')} onchange={(e) => { song.tags = e.currentTarget.value.split(',').map((x) => x.trim()).filter(Boolean); persist(); }} placeholder="blues, ballad" /></label>
        <label
          >Rewrite chart in
          <select value="" onchange={(e) => { if (e.currentTarget.value) hardTranspose(e.currentTarget.value); e.currentTarget.value = ''; }}>
            <option value="">choose key…</option>
            {#each KEYS as k (k)}<option value={k}>{k}{song.key.endsWith('-') ? 'm' : ''}</option>{/each}
          </select></label
        >
      </div>
    </div>
  {:else if panel === 'text'}
    <div class="panel">
      <textarea bind:value={chartText} rows="10" spellcheck="false" aria-label="Chart as text" autocapitalize="off" autocomplete="off"></textarea>
      <p class="hint">Bars <code>|</code> <code>||</code> <code>|:</code> <code>:|</code> <code>|]</code> · sections <code>[A]</code> · endings <code>1.</code> · meter <code>3/4</code> · hold a beat <code>.</code> · repeat bar <code>%</code> · <code>N.C.</code> · <code>@segno</code> <code>@coda</code> <code>@fermata</code> · text <code>"D.S. al Coda"</code></p>
      {#if textErrors.length}<p class="err" role="alert">{textErrors.join(' · ')}</p>{/if}
      <button class="primary" onclick={applyText}>Apply text</button>
    </div>
  {/if}

  <div class="entry">
    <div class="line">
      <label class="vh" for="bar-input">Chords in bar {lo + 1}</label>
      <span class="barno" aria-hidden="true">{lo >= 0 ? (lo === hi ? `Bar ${lo + 1}` : `Bars ${lo + 1}–${hi + 1}`) : 'No bar'}</span>
      <input
        id="bar-input"
        bind:this={input}
        bind:value={text}
        onkeydown={onInputKey}
        onblur={() => commit()}
        disabled={lo < 0}
        class:bad={badTokens.length > 0}
        placeholder={lo < 0 ? 'Tap a bar to edit' : 'e.g. Dm7 G7  (Enter = next bar)'}
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="next"
        aria-invalid={badTokens.length > 0}
      />
      <button onclick={() => { if (commit()) move(-1); }} aria-label="Previous bar" disabled={lo <= 0}>‹</button>
      <button onclick={() => { if (commit()) move(1); }} aria-label="Next bar" disabled={lo < 0}>›</button>
    </div>
    {#if badTokens.length}<p class="err" role="alert">Not a chord: {badTokens.join(', ')}</p>{/if}

    <div class="pad" aria-label="Chord keypad">
      <div class="keys roots">
        {#each ROOTS as r (r)}<button onpointerdown={(e) => e.preventDefault()} onclick={() => insertText((text && !text.endsWith(' ') ? ' ' : '') + r)}>{r}</button>{/each}
        <button onpointerdown={(e) => e.preventDefault()} onclick={() => insertText('b')} aria-label="flat">♭</button>
        <button onpointerdown={(e) => e.preventDefault()} onclick={() => insertText('#')} aria-label="sharp">♯</button>
      </div>
      <div class="keys quals">
        {#each QUALS as [q, label] (q)}<button onpointerdown={(e) => e.preventDefault()} onclick={() => insertText(q)} aria-label={q}>{label}</button>{/each}
      </div>
      <div class="keys tools">
        <button onpointerdown={(e) => e.preventDefault()} onclick={() => insertText('/')}>/ bass</button>
        <button onpointerdown={(e) => e.preventDefault()} onclick={() => insertText(' . ')} title="Hold one beat">· beat</button>
        <button onpointerdown={(e) => e.preventDefault()} onclick={() => (text = '%')}><Glyph name="simile" /> repeat</button>
        <button onpointerdown={(e) => e.preventDefault()} onclick={() => (text = 'N.C.')}>N.C.</button>
        <button onpointerdown={(e) => e.preventDefault()} onclick={backspace} aria-label="Delete last">⌫</button>
        <button class="primary" onpointerdown={(e) => e.preventDefault()} onclick={() => { if (commit()) move(1); }}>Next bar ⏎</button>
      </div>
    </div>
  </div>

  {#if cur}
    <div class="inspector" aria-label="Bar settings">
      <label
        >Section
        <select value={cur.section ?? ''} onchange={(e) => setAttr('section', e.currentTarget.value || undefined)}>
          <option value="">—</option>
          {#each ['A', 'B', 'C', 'D', 'Intro', 'Verse', 'Coda', 'Outro'] as s (s)}<option value={s}>{s}</option>{/each}
        </select></label
      >
      <label
        >Start
        <select value={cur.barStart ?? ''} onchange={(e) => setAttr('barStart', (e.currentTarget.value || undefined) as Measure['barStart'])}>
          <option value="">│</option><option value="||">‖ double</option><option value="|:">𝄆 repeat</option>
        </select></label
      >
      <label
        >End
        <select value={cur.barEnd ?? ''} onchange={(e) => setAttr('barEnd', (e.currentTarget.value || undefined) as Measure['barEnd'])}>
          <option value="">│</option><option value="||">‖ double</option><option value=":|">𝄇 repeat</option><option value="|]">final</option>
        </select></label
      >
      <label
        >Ending
        <select value={String(cur.ending ?? '')} onchange={(e) => setAttr('ending', e.currentTarget.value ? +e.currentTarget.value : undefined)}>
          <option value="">—</option><option value="1">1.</option><option value="2">2.</option><option value="3">3.</option>
        </select></label
      >
      <label
        >Meter
        <select value={meters(song)[lo]} onchange={(e) => setAttr('timeSig', e.currentTarget.value)}>
          {#each ['4/4', '3/4', '2/4', '5/4', '6/4', '6/8', '12/8', '2/2'] as t (t)}<option value={t}>{t}</option>{/each}
        </select></label
      >
      <div class="toggles">
        <button class:on={cur.segno} aria-pressed={!!cur.segno} onclick={() => setAttr('segno', !cur.segno || undefined)}><Glyph name="segno" /> Segno</button>
        <button class:on={cur.coda} aria-pressed={!!cur.coda} onclick={() => setAttr('coda', !cur.coda || undefined)}><Glyph name="coda" /> Coda</button>
        <button class:on={cur.fermata} aria-pressed={!!cur.fermata} onclick={() => setAttr('fermata', !cur.fermata || undefined)} aria-label="Fermata"><Glyph name="fermata" /></button>
      </div>
      <label class="wide"
        >Text
        <input value={cur.text ?? ''} list="jump-texts" onchange={(e) => setAttr('text', e.currentTarget.value || undefined)} placeholder="D.S. al Coda, Fine…" /></label
      >
      <datalist id="jump-texts"><option value="D.S. al Coda"></option><option value="D.C. al Coda"></option><option value="D.C. al Fine"></option><option value="D.S. al Fine"></option><option value="Fine"></option></datalist>
    </div>
  {/if}

  <div class="ops" role="toolbar" aria-label="Bar operations">
    <button onclick={undo} title="Undo (Ctrl/⌘+Z)">↶ Undo</button>
    <button onclick={redo} title="Redo (Shift+Ctrl/⌘+Z)">↷ Redo</button>
    <button onclick={copy} disabled={lo < 0} title="Copy (Ctrl/⌘+C)">Copy</button>
    <button onclick={() => paste(false)} disabled={lo < 0} title="Paste over (Ctrl/⌘+V)">Paste</button>
    <button onclick={() => paste(true)} disabled={lo < 0} title="Paste before (Shift+Ctrl/⌘+V)">Paste ins.</button>
    <button onclick={duplicate} disabled={lo < 0} title="Duplicate (Ctrl/⌘+D)">Duplicate</button>
    <button onclick={() => insert(false)}>+ Bar before</button>
    <button onclick={() => insert(true)}>+ Bar after</button>
    <button onclick={del} disabled={lo < 0} class="danger" title="Delete (Del)">Delete</button>
    <button class:on={panel === 'info'} onclick={() => (panel = panel === 'info' ? '' : 'info')}>Song info</button>
    <button class:on={panel === 'text'} onclick={openText}>Edit as text</button>
  </div>
</div>

<style>
  .editor {
    position: sticky;
    bottom: 0;
    z-index: 20;
    background: var(--bar);
    border-top: 1px solid var(--line);
    padding: 8px 10px calc(8px + env(safe-area-inset-bottom));
    backdrop-filter: blur(12px);
    max-height: 70vh;
    overflow: auto;
  }
  .editor > * {
    max-width: 980px;
    margin-left: auto;
    margin-right: auto;
  }
  .line {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .barno {
    font-size: 12px;
    color: var(--muted);
    white-space: nowrap;
  }
  #bar-input {
    flex: 1;
    min-width: 0;
    height: 42px;
    font: 600 18px var(--chord-font);
    padding: 0 10px;
    border-radius: 10px;
    border: 1.5px solid var(--line);
    background: var(--panel);
    color: var(--ink);
  }
  #bar-input:focus {
    border-color: var(--accent);
    outline: none;
  }
  #bar-input.bad {
    border-color: var(--danger);
  }
  button {
    height: 38px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    font-size: 14px;
  }
  button:disabled {
    opacity: 0.45;
  }
  button.on {
    background: var(--sel);
    border-color: var(--accent);
  }
  button.primary {
    background: var(--accent);
    color: #111;
    border-color: var(--accent);
    font-weight: 600;
  }
  button.danger {
    color: var(--danger);
  }
  .line button {
    width: 40px;
    height: 42px;
    font-size: 20px;
  }
  .err {
    color: var(--danger);
    font-size: 13px;
    margin: 4px 0;
  }
  .pad {
    display: grid;
    gap: 5px;
    margin-top: 8px;
  }
  .keys {
    display: grid;
    gap: 5px;
  }
  .roots {
    grid-template-columns: repeat(9, 1fr);
  }
  .roots button {
    font: 700 18px var(--chord-font);
    height: 44px;
  }
  .quals {
    grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
  }
  .quals button {
    font: 600 15px var(--chord-font);
    padding: 0 2px;
  }
  .tools {
    grid-template-columns: repeat(auto-fill, minmax(78px, 1fr));
  }
  .inspector {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    margin-top: 10px;
    align-items: flex-end;
  }
  .inspector label {
    display: flex;
    flex-direction: column;
    font-size: 11px;
    color: var(--muted);
    gap: 2px;
  }
  .inspector select,
  .inspector input,
  .fields input,
  .fields select {
    height: 36px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    padding: 0 6px;
    font-size: 14px;
  }
  .inspector .wide {
    flex: 1;
    min-width: 160px;
  }
  .toggles {
    display: flex;
    gap: 4px;
  }
  .ops {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 10px;
  }
  .panel {
    margin-bottom: 10px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 8px;
  }
  .fields label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 12px;
    color: var(--muted);
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    font: 14px/1.5 ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px;
  }
  .hint {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.7;
  }
  code {
    background: var(--sel);
    padding: 1px 4px;
    border-radius: 4px;
  }
  @media (max-width: 420px) {
    .roots button {
      font-size: 16px;
    }
  }
</style>
