<script lang="ts">
  import ChordSymbol from './ChordSymbol.svelte';
  import { parseChord, spellChordTone } from '../lib/music/chord';
  import { displayVoicing } from '../lib/music/voicing';
  import { guitarShapes, TUNING } from '../lib/music/guitar';
  import { chordToneMask, spellScale, suggestScales } from '../lib/music/scales';
  import { NOTE_NAMES_FLAT, NOTE_NAMES_SHARP, mod, pitchClass } from '../lib/music/notes';
  import { previewChord } from '../lib/state.svelte';

  let { syms, next = null, chordStyle = 'jazz', onclose }: { syms: string[]; next?: string | null; chordStyle?: 'jazz' | 'text'; onclose: () => void } = $props();

  let tab = $state(0);
  let shape = $state(0);
  const sym = $derived(syms[Math.min(tab, syms.length - 1)]);
  const c = $derived(parseChord(sym));
  const nextSym = $derived(tab < syms.length - 1 ? syms[tab + 1] : next);
  const v = $derived(c ? displayVoicing(c) : null);
  const shapes = $derived(c ? guitarShapes(c, 4) : []);
  const scales = $derived(c ? suggestScales(c, nextSym ? parseChord(nextSym) : null) : []);
  const flats = $derived(!!c && (c.root.includes('b') || c.root === 'F'));
  $effect(() => {
    void sym;
    shape = 0;
  });

  // piano keyboard C2..E5
  const LOW = 36;
  const HIGH = 76;
  const whites: number[] = [];
  for (let n = LOW; n <= HIGH; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) whites.push(n);
  const W = 14;
  const isBlack = (n: number) => [1, 3, 6, 8, 10].includes(n % 12);
  const xOf = (n: number) => whites.indexOf(isBlack(n) ? n - 1 : n) * W + (isBlack(n) ? W - 4.5 : 0);
  const name = (n: number) => (c ? spellChordTone(c, n) : (flats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[mod(n, 12)]).replace(/b/g, '♭').replace(/#/g, '♯');

  function hear() {
    if (v) previewChord([...v.left, ...v.right]);
  }
  function hearScale(steps: number[]) {
    if (!c) return;
    const r = 60 + pitchClass(c.root);
    const base = r > 66 ? r - 12 : r;
    previewChord([...steps.map((s) => base + s), base + 12], 0.17);
  }
</script>

<section class="help" aria-label="Chord help">
  <header>
    {#if syms.length > 1}
      <div class="tabs" role="tablist">
        {#each syms as s, i (i)}
          <button role="tab" aria-selected={tab === i} class:on={tab === i} onclick={() => (tab = i)}><ChordSymbol sym={s} style={chordStyle} /></button>
        {/each}
      </div>
    {:else}
      <h2><ChordSymbol sym={sym} style={chordStyle} /></h2>
    {/if}
    <button class="ghost" onclick={hear} aria-label="Play this chord"><svg class="tri" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg> Hear</button>
    <button class="ghost close" onclick={onclose} aria-label="Close chord help">✕</button>
  </header>

  {#if c && v}
    <div class="grid">
      <figure>
        <figcaption>Piano <small>(left hand root, right hand rootless voicing)</small></figcaption>
        <svg viewBox="0 0 {whites.length * W} 64" class="piano" role="img" aria-label="Piano voicing: {[...v.left, ...v.right].map(name).join(' ')}">
          {#each whites as n (n)}
            {@const on = v.left.includes(n) || v.right.includes(n)}
            <rect x={xOf(n)} y="0" width={W - 1} height="62" rx="2" class="wk" class:on class:lh={v.left.includes(n)} />
            {#if on}<text x={xOf(n) + W / 2 - 0.5} y="55" class="lbl">{name(n)}</text>{/if}
          {/each}
          {#each Array.from({ length: HIGH - LOW + 1 }, (_, k) => LOW + k).filter(isBlack) as n (n)}
            {@const on = v.left.includes(n) || v.right.includes(n)}
            <rect x={xOf(n)} y="0" width="9" height="38" rx="1.5" class="bk" class:on class:lh={v.left.includes(n)} />
          {/each}
        </svg>
      </figure>

      {#if shapes.length}
        {@const f = shapes[shape % shapes.length]}
        {@const pressed = f.frets.filter((x): x is number => x !== null && x > 0)}
        {@const base = pressed.length && Math.max(...pressed) > 4 ? Math.min(...pressed) : 1}
        <figure>
          <figcaption>
            Guitar
            {#if shapes.length > 1}
              <button class="ghost small" onclick={() => (shape = (shape + 1) % shapes.length)} aria-label="Next guitar shape">shape {(shape % shapes.length) + 1}/{shapes.length} ›</button>
            {/if}
          </figcaption>
          <svg viewBox="-14 -14 92 96" class="guitar" role="img" aria-label="Guitar frets low to high: {f.frets.map((x) => (x === null ? 'x' : x)).join(' ')}">
            {#if base > 1}<text x="-12" y="12" class="fr">{base}fr</text>{/if}
            <line x1="0" y1="0" x2="60" y2="0" class={base === 1 ? 'nut' : 'fret'} />
            {#each [1, 2, 3, 4] as k (k)}<line x1="0" y1={k * 16} x2="60" y2={k * 16} class="fret" />{/each}
            {#each TUNING as _, s (s)}<line x1={s * 12} y1="0" x2={s * 12} y2="64" class="string" />{/each}
            {#each f.frets as x, s (s)}
              {#if x === null}
                <text x={s * 12} y="-5" class="mx">×</text>
              {:else if x === 0}
                <circle cx={s * 12} cy="-7" r="3.2" class="open" />
              {:else}
                {@const note = TUNING[s] + x}
                <circle cx={s * 12} cy={(x - base + 0.5) * 16} r="5.2" class="dot" class:root={mod(note, 12) === pitchClass(c.bass ?? c.root)} />
              {/if}
            {/each}
            {#each f.frets as x, s (s)}
              {#if x !== null}<text x={s * 12} y="78" class="nn">{name(TUNING[s] + x)}</text>{/if}
            {/each}
          </svg>
        </figure>
      {/if}
    </div>

    <div class="scales">
      <h3>Scales</h3>
      <ul>
        {#each scales as sc, i (sc.scale.name)}
          {@const notes = spellScale(c.root, sc.scale, flats)}
          {@const mask = chordToneMask(c, sc.scale)}
          <li class:best={i === 0}>
            <button class="ghost small" onclick={() => hearScale(sc.scale.steps)} aria-label="Play {sc.scale.name}"><svg class="tri" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg></button>
            <div>
              <strong>{c.root.replace('b', '♭').replace('#', '♯')} {sc.scale.name}</strong>
              <span class="notes">
                {#each notes as n, k (k)}<span class:tone={mask[k]}>{n.replace('b', '♭').replace('#', '♯')}</span>{/each}
              </span>
              <small>{sc.why}</small>
            </div>
          </li>
        {/each}
      </ul>
      <p class="legend"><span class="tone">Bold</span> = chord tones</p>
    </div>
  {/if}
</section>

<style>
  .help {
    padding: 12px 14px 16px;
    border-top: 1px solid var(--line);
    background: var(--panel);
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: 26px;
    flex: 1;
  }
  .tabs {
    display: flex;
    gap: 4px;
    flex: 1;
    flex-wrap: wrap;
  }
  .tabs button {
    font-size: 20px;
    padding: 4px 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
  }
  .tabs button.on {
    background: var(--sel);
    border-color: var(--accent);
  }
  .close {
    margin-left: auto;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
    margin-top: 8px;
  }
  @media (min-width: 640px) {
    .grid {
      grid-template-columns: 2fr 1fr;
    }
  }
  figure {
    margin: 0;
  }
  figcaption {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 4px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .piano {
    width: 100%;
    max-width: 520px;
    height: auto;
  }
  .wk {
    fill: #fbfbf8;
    stroke: #6b7280;
    stroke-width: 0.6;
  }
  .bk {
    fill: #1f2430;
  }
  .wk.on,
  .bk.on {
    fill: var(--accent);
  }
  .wk.lh,
  .bk.lh {
    fill: #5b8def;
  }
  .lbl {
    font: 600 6px var(--ui-font);
    text-anchor: middle;
    fill: #111;
  }
  .guitar {
    width: 140px;
    height: auto;
  }
  .string,
  .fret {
    stroke: var(--muted);
    stroke-width: 0.8;
  }
  .nut {
    stroke: var(--ink);
    stroke-width: 3;
  }
  .dot {
    fill: var(--ink);
  }
  .dot.root {
    fill: var(--accent-strong);
  }
  .open {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1;
  }
  .mx,
  .nn,
  .fr {
    font: 600 8px var(--ui-font);
    fill: var(--muted);
    text-anchor: middle;
  }
  .fr {
    text-anchor: start;
  }
  .scales h3 {
    font-size: 13px;
    margin: 12px 0 4px;
    color: var(--muted);
    font-weight: 600;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 14px;
  }
  li.best strong::after {
    content: ' ★';
    color: var(--accent-strong);
  }
  li small {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
  .notes {
    display: inline-flex;
    gap: 6px;
    margin-left: 6px;
    font-family: var(--chord-font);
  }
  .tone {
    font-weight: 800;
    color: var(--accent-strong);
  }
  .tri {
    width: 12px;
    height: 12px;
    fill: currentColor;
    vertical-align: -1px;
  }
  figcaption small {
    font-size: 12px;
  }
  .legend {
    font-size: 12px;
    color: var(--muted);
    margin: 8px 0 0;
  }
</style>
