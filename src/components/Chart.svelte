<script lang="ts">
  import ChordSymbol from './ChordSymbol.svelte';
  import Glyph from './Glyph.svelte';
  import { meters, type Song } from '../lib/music/song';
  import { parseChord, spokenChord } from '../lib/music/chord';

  let {
    song,
    active = -1,
    selection = null,
    chordStyle = 'jazz',
    onselect,
  }: {
    song: Song;
    active?: number;
    selection?: { a: number; b: number } | null;
    chordStyle?: 'jazz' | 'text';
    onselect: (sel: { a: number; b: number } | null, opts: { fromTap: boolean }) => void;
  } = $props();

  const ms = $derived(meters(song));

  // rows of up to 4 measures; a section mark starts a new row
  const rows = $derived.by(() => {
    const out: number[][] = [];
    let row: number[] = [];
    song.measures.forEach((m, i) => {
      if (row.length === 4 || (m.section && row.length)) {
        out.push(row);
        row = [];
      }
      row.push(i);
    });
    if (row.length) out.push(row);
    return out;
  });

  // measures under an ending bracket
  const endingSpan = $derived.by(() => {
    const span: (number | 0)[] = song.measures.map(() => 0);
    let cur = 0;
    song.measures.forEach((m, i) => {
      if (m.ending) cur = m.ending;
      else if (m.section) cur = 0;
      span[i] = cur;
      if (m.barEnd || song.measures[i + 1]?.ending) cur = 0;
    });
    return span;
  });

  const lo = $derived(selection ? Math.min(selection.a, selection.b) : -1);
  const hi = $derived(selection ? Math.max(selection.a, selection.b) : -1);

  function label(i: number): string {
    const m = song.measures[i];
    const chords = m.simile ? 'repeat previous bar' : m.nc ? 'no chord' : m.chords.filter(Boolean).map((c) => { const p = parseChord(c!); return p ? spokenChord(p) : c; }).join(', ') || 'continue';
    return `Bar ${i + 1}${m.section ? `, section ${m.section}` : ''}${m.ending ? `, ending ${m.ending}` : ''}: ${chords}`;
  }

  // chord spans within a measure: [symbol, slots]
  function spans(i: number): [string | null, number][] {
    const c = song.measures[i].chords;
    const out: [string | null, number][] = [];
    c.forEach((s, k) => {
      if (s || k === 0) out.push([s, 1]);
      else out[out.length - 1][1]++;
    });
    return out;
  }

  // drag / shift-click selection
  let anchor = -1;
  let dragging = false;
  let moved = false;
  function idxFrom(e: PointerEvent): number {
    const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-i]') as HTMLElement | null;
    return el ? Number(el.dataset.i) : -1;
  }
  function down(e: PointerEvent, i: number) {
    if (e.button !== 0) return;
    if (e.shiftKey && selection) {
      onselect({ a: selection.a, b: i }, { fromTap: false });
      return;
    }
    anchor = i;
    dragging = true;
    moved = false;
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const i = idxFrom(e);
    if (i >= 0 && i !== anchor) {
      moved = true;
      onselect({ a: anchor, b: i }, { fromTap: false });
    }
  }
  function up(e: PointerEvent, i: number) {
    if (!dragging) return;
    dragging = false;
    if (moved || e.shiftKey) return;
    if (selection && lo === hi && lo === i) onselect(null, { fromTap: true });
    else onselect({ a: i, b: i }, { fromTap: true });
  }
  function key(e: KeyboardEvent, i: number) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.shiftKey && selection) onselect({ a: selection.a, b: i }, { fromTap: false });
      else onselect({ a: i, b: i }, { fromTap: true });
    }
  }
</script>

<svelte:window onpointerup={() => (dragging = false)} />

<div class="chart" role="grid" tabindex="-1" aria-label="Chord chart" onpointermove={move}>
  {#each rows as row, r (r)}
    <div class="row" role="row">
      {#each row as i, k (i)}
        {@const m = song.measures[i]}
        {@const prev = song.measures[i - 1]}
        {@const ts = m.timeSig ?? (i === 0 ? song.timeSig : null)}
        {@const sp = spans(i)}
        <div
          class="m"
          class:active={active === i}
          class:sel={i >= lo && i <= hi}
          class:ending={endingSpan[i] > 0}
          class:ending-start={!!m.ending}
          data-i={i}
          role="gridcell"
          tabindex="0"
          aria-selected={i >= lo && i <= hi}
          aria-current={active === i ? 'true' : undefined}
          aria-label={label(i)}
          style="--n:{Math.max(1, sp.filter(([s]) => s).length)}"
          onpointerdown={(e) => down(e, i)}
          onpointerup={(e) => up(e, i)}
          onkeydown={(e) => key(e, i)}
        >
          {#if m.section}<span class="sec">{m.section}</span>{/if}
          {#if m.ending}<span class="end-num">{m.ending}.</span>{/if}
          {#if m.segno || m.coda || m.fermata}
            <span class="marks" aria-hidden="true">{#if m.segno}<Glyph name="segno" />{/if}{#if m.coda}<Glyph name="coda" />{/if}{#if m.fermata}<Glyph name="fermata" />{/if}</span>
          {/if}
          {#if k === 0 || m.barStart}
            <span class="bar left {m.barStart === '|:' ? 'rep-start' : m.barStart === '||' || (k === 0 && prev?.barEnd === '||') ? 'double' : 'single'}"></span>
          {/if}
          <span class="bar right {m.barEnd === ':|' ? 'rep-end' : m.barEnd === '|]' ? 'final' : m.barEnd === '||' ? 'double' : i === song.measures.length - 1 ? 'final' : 'single'}"></span>
          {#if ts}
            <span class="ts" aria-hidden="true"><span>{ts.split('/')[0]}</span><span>{ts.split('/')[1]}</span></span>
          {/if}
          <div class="slots" class:with-ts={!!ts}>
            {#if m.simile}
              <span class="simile" aria-hidden="true"><Glyph name="simile" /></span>
            {:else if m.nc}
              <span class="nc">N.C.</span>
            {:else}
              {#each sp as [s, n], j (j)}
                <span class="slot" style="flex:{n}">{#if s}<ChordSymbol sym={s} style={chordStyle} />{/if}</span>
              {/each}
            {/if}
          </div>
          {#if m.text}<span class="text">{m.text}</span>{/if}
        </div>
      {/each}
      {#each Array(4 - row.length) as _, j (j)}<div class="m filler" aria-hidden="true"></div>{/each}
    </div>
  {/each}
</div>

<style>
  .chart {
    --row-h: clamp(54px, 9vw, 78px);
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 10px 18px 12px;
    user-select: none;
    -webkit-user-select: none;
    touch-action: pan-y;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .m {
    position: relative;
    height: var(--row-h);
    container-type: inline-size;
    cursor: pointer;
    outline: none;
    border-radius: 3px;
  }
  .m.filler {
    cursor: default;
  }
  .m:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .m.sel {
    background: var(--sel);
  }
  .m.active {
    background: var(--hl);
  }
  .slots {
    position: absolute;
    inset: 0 6px 0 9px;
    display: flex;
    align-items: center;
    font-size: clamp(13px, calc(46cqi / var(--n)), 30px);
  }
  .slots.with-ts {
    left: 22px;
    font-size: clamp(11px, calc(34cqi / var(--n)), 30px);
  }
  .slot {
    min-width: 0;
    overflow: hidden;
  }
  .slot + .slot {
    padding-left: 2px;
  }
  .simile {
    margin: auto;
    font-size: 30px;
    opacity: 0.85;
    font-family: var(--music-font);
  }
  .nc {
    font-family: var(--chord-font);
    font-weight: 600;
    font-size: 0.8em;
  }
  .sec {
    position: absolute;
    left: -9px;
    top: -12px;
    z-index: 2;
    background: var(--sec-bg);
    color: var(--sec-fg);
    font: 700 12px/1 var(--ui-font);
    padding: 3px 5px;
    border-radius: 4px;
    min-width: 12px;
    text-align: center;
  }
  .end-num {
    position: absolute;
    left: 6px;
    top: -12px;
    font: 600 11px/1 var(--ui-font);
    color: var(--muted);
  }
  .m.ending::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: -4px;
    border-top: 1.5px solid var(--muted);
  }
  .m.ending-start::before {
    left: 2px;
    border-left: 1.5px solid var(--muted);
    height: 10px;
  }
  .marks {
    position: absolute;
    right: 6px;
    top: -10px;
    font-family: var(--music-font);
    font-size: 20px;
    line-height: 1;
    color: var(--accent-strong);
  }
  .ts {
    position: absolute;
    left: 7px;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    font: 800 13px/0.95 var(--ui-font);
    text-align: center;
  }
  .text {
    position: absolute;
    left: 8px;
    right: 4px;
    bottom: 1px;
    font: italic 10.5px/1.1 var(--ui-font);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bar {
    position: absolute;
    top: 12%;
    bottom: 12%;
    box-sizing: border-box;
    color: var(--ink);
  }
  .bar.right {
    right: 0;
  }
  .bar.left {
    left: 0;
  }
  .bar.single {
    width: 0;
    border-left: 1.5px solid;
  }
  .bar.double {
    width: 5px;
    border-left: 1.5px solid;
    border-right: 1.5px solid;
  }
  .bar.final,
  .bar.rep-end {
    width: 7px;
    border-left: 1.5px solid;
    border-right: 4px solid;
  }
  .bar.rep-start {
    width: 7px;
    border-left: 4px solid;
    border-right: 1.5px solid;
  }
  .bar.rep-end::before,
  .bar.rep-start::after {
    content: '';
    position: absolute;
    top: 50%;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
    box-shadow: 0 -11px 0 currentColor;
    transform: translateY(2px);
  }
  .bar.rep-end::before {
    left: -8px;
  }
  .bar.rep-start::after {
    right: -8px;
  }
  .bar.rep-start ~ .slots {
    left: 16px;
  }
  .bar.rep-start ~ .ts {
    left: 19px;
  }
  .bar.rep-start ~ .slots.with-ts {
    left: 31px;
  }

  @media (min-width: 900px) {
    .chart {
      gap: 18px;
      padding: 24px 24px 24px 28px;
    }
  }
</style>
