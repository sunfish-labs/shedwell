<script lang="ts">
  import type { BarMarker } from '../lib/audio/arranger';
  import { displayString, parseChord } from '../lib/music/chord';
  import type { WrittenNote } from '../lib/solo/written';

  interface Props {
    notes: WrittenNote[]; // whole chorus, written pitch
    status: ('hit' | 'miss' | null)[]; // per note
    chords: { t: number; sym: string; bar: number }[];
    bars: BarMarker[];
    from: number; // first bar shown
    count: number; // bars shown
    clef: 'treble' | 'bass';
    names: boolean;
    hidden: boolean; // "from memory": chords only
    respond: boolean[];
    now: number | null; // playhead, beats from chorus start
    chordStyle: 'jazz' | 'text';
  }
  let { notes, status, chords, bars, from, count, clef, names, hidden, respond, now, chordStyle }: Props = $props();

  const BAR_W = 180;
  const CLEF_W = 48;
  const base = $derived(clef === 'treble' ? 30 : 18); // step on the bottom line (E4 / G2)
  const y = (step: number) => 80 - (step - base) * 5;
  const shown = $derived(bars.slice(from, from + count));
  const width = $derived(CLEF_W + shown.length * BAR_W + 4);
  const barX = (i: number) => CLEF_W + (i - from) * BAR_W;
  // a note with an accidental gets extra room before it, so the sign clears the previous note
  const ACC_W = 11;
  const xAt = (bar: number, beat: number) => {
    const a = accBeats.get(bar) ?? [];
    return barX(bar) + 25 + (beat / bars[bar].beats) * (BAR_W - 36 - a.length * ACC_W) + a.filter((x) => x <= beat + 1e-9).length * ACC_W;
  };

  const visible = $derived(
    hidden ? [] : notes.map((n, i) => ({ n, i })).filter(({ n }) => n.bar >= from && n.bar < from + count && !respond[n.bar]),
  );
  const ys = $derived(visible.map(({ n }) => y(n.step)));
  const top = $derived(Math.min(14, ...ys.map((v) => v - 40)));
  const namesY = $derived(Math.max(104, ...ys.map((v) => v + 24)));
  const height = $derived((names && !hidden ? namesY + 8 : Math.max(102, ...ys.map((v) => v + 14))) - top);

  const ledgers = (step: number) => {
    const out: number[] = [];
    for (let s = base - 2; s >= step; s -= 2) out.push(y(s));
    for (let s = base + 10; s <= step; s += 2) out.push(y(s));
    return out;
  };
  const accText = (a: number) => (a === -1 ? '♭' : a === 1 ? '♯' : a === -2 ? '𝄫' : a === 2 ? '𝄪' : '♮');
  const pretty = (s: string) => s.replace('#', '♯').replace(/b$/, '♭');

  // which notes need an accidental: no key signature, so every altered note, plus naturals after an alteration in the bar
  const accidentals = $derived.by(() => {
    const out = new Map<number, number | null>();
    const seen = new Map<string, number>();
    let bar = -1;
    for (const { n, i } of visible) {
      if (n.bar !== bar) {
        seen.clear();
        bar = n.bar;
      }
      const prev = seen.get(String(n.step)) ?? 0;
      out.set(i, n.acc !== prev ? n.acc : null);
      seen.set(String(n.step), n.acc);
    }
    return out;
  });

  const accBeats = $derived.by(() => {
    const m = new Map<number, number[]>();
    for (const { n, i } of visible) {
      const beat = n.t - bars[n.bar].t;
      if (accidentals.get(i) == null || beat < 1e-9) continue; // the bar start already has room
      m.set(n.bar, [...(m.get(n.bar) ?? []), beat]);
    }
    return m;
  });

  // beam pairs of eighths inside one beat
  const beams = $derived.by(() => {
    const pairs: [number, number][] = [];
    for (let k = 0; k + 1 < visible.length; k++) {
      const a = visible[k].n;
      const b = visible[k + 1].n;
      if (a.dur === 0.5 && b.dur === 0.5 && a.bar === b.bar && Math.floor(a.t - bars[a.bar].t + 1e-9) === Math.floor(b.t - bars[b.bar].t + 1e-9) && b.t - a.t === 0.5) {
        pairs.push([k, k + 1]);
        k++;
      }
    }
    return pairs;
  });
  const inBeam = $derived(new Set(beams.flat()));
  const stemUp = (step: number) => step < base + 4;

  function rests(bi: number) {
    const b = bars[bi];
    const ns = notes.filter((n) => n.bar === bi).map((n) => [n.t - b.t, n.t - b.t + n.dur]);
    const out: { pos: number; len: number }[] = [];
    let p = 0;
    const next = () => ns.map(([s]) => s).filter((s) => s >= p - 1e-9).sort((x, y2) => x - y2)[0] ?? b.beats;
    while (p < b.beats - 1e-9) {
      const cover = ns.find(([s, e]) => s <= p + 1e-9 && e > p + 1e-9);
      if (cover) {
        p = cover[1];
        continue;
      }
      const gap = next() - p;
      const len = p === 0 && gap >= b.beats - 1e-9 ? b.beats : p % 2 === 0 && gap >= 2 && b.beats >= 4 ? 2 : Number.isInteger(p) && gap >= 1 ? 1 : 0.5;
      out.push({ pos: p, len: Math.min(len, gap) });
      p += Math.min(len, gap);
    }
    return out;
  }
  const playhead = $derived.by(() => {
    if (now === null) return null;
    const bi = bars.findIndex((b) => now >= b.t && now < b.t + b.beats);
    return bi >= from && bi < from + count ? xAt(bi, now - bars[bi].t) : null;
  });
  const nowNote = $derived(now === null ? -1 : notes.findIndex((n) => now >= n.t && now < n.t + n.dur));
</script>

<svg class="staff" viewBox="0 {top} {width} {height}" role="img" aria-label="Practice line on a {clef} clef staff">
  {#each [0, 1, 2, 3, 4] as k (k)}<line class="line" x1="2" x2={width - 2} y1={40 + k * 10} y2={40 + k * 10} />{/each}
  {#if clef === 'treble'}
    <path class="clef" d="M21 73 C14 73 12 65 18 62 C26 59 31 69 26 76 C21 82 9 80 8 70 C7 58 21 51 26 42 C31 34 30 23 25 22 C20 21 18 28 18 35 L21 92 C22 99 14 101 12 96" />
    <circle class="ink" cx="13.5" cy="95" r="2.6" />
  {:else}
    <path class="clef" d="M10 50 C10 41 30 40 30 52 C30 64 18 74 7 79" />
    <circle class="ink" cx="11" cy="50" r="3.6" /><circle class="ink" cx="35" cy="45.5" r="1.9" /><circle class="ink" cx="35" cy="54.5" r="1.9" />
  {/if}
  {#each shown as b, k (from + k)}
    {@const bi = from + k}
    <line class="bl" x1={barX(bi) + BAR_W} x2={barX(bi) + BAR_W} y1="40" y2="80" />
    {#each chords.filter((c) => c.bar === bi) as c (c.t)}
      {@const ch = parseChord(c.sym)}
      <text class="chord" x={xAt(bi, c.t - b.t) - 4} y={top + 14}>{ch ? displayString(ch, chordStyle) : c.sym}</text>
    {/each}
    {#if respond[bi]}
      <text class="turn" x={barX(bi) + BAR_W / 2} y="97">{respond[bi - 1] ? '' : 'Your turn'}</text>
    {:else if hidden}
      {#if k === 0}<text class="turn" x={barX(bi) + BAR_W / 2} y="97">from memory</text>{/if}
    {:else}
      {#each rests(bi) as r (r.pos)}
        {@const x = xAt(bi, r.pos) + 2}
        {#if r.len >= 4 || (r.len === b.beats && r.pos === 0)}<rect class="ink" x={x + BAR_W / 2 - 30} y="50" width="12" height="5" />
        {:else if r.len === 2}<rect class="ink" x={x - 4} y="55" width="12" height="5" />
        {:else if r.len === 1}<path class="rest" d="M{x - 1} 46 l5 7 l-5 5 l5 7 c-5 -2 -7 2 -3 5" />
        {:else}<circle class="ink" cx={x - 1} cy="55" r="2.2" /><path class="rest" d="M{x - 1} 56 q4 0 6 -3 l-5 13" />{/if}
      {/each}
    {/if}
  {/each}

  {#each beams as [a, b2] (a)}
    {@const A = visible[a]}
    {@const B = visible[b2]}
    {@const up = (A.n.step + B.n.step) / 2 < base + 4}
    {@const xa = xAt(A.n.bar, A.n.t - bars[A.n.bar].t) + (up ? 6 : -6)}
    {@const xb = xAt(B.n.bar, B.n.t - bars[B.n.bar].t) + (up ? 6 : -6)}
    {@const by = up ? Math.min(y(A.n.step), y(B.n.step)) - 28 : Math.max(y(A.n.step), y(B.n.step)) + 28}
    <line class="stem" x1={xa} x2={xa} y1={y(A.n.step)} y2={by} /><line class="stem" x1={xb} x2={xb} y1={y(B.n.step)} y2={by} />
    <line class="beam" x1={xa} x2={xb} y1={by} y2={by} />
  {/each}

  {#each visible as { n, i }, k (i)}
    {@const x = xAt(n.bar, n.t - bars[n.bar].t)}
    {@const ny = y(n.step)}
    {@const up = stemUp(n.step)}
    {@const st = status[i]}
    {@const acc = accidentals.get(i)}
    <g class="note" class:hit={st === 'hit'} class:miss={st === 'miss'} class:now={i === nowNote}>
      {#each ledgers(n.step) as ly (ly)}<line class="line" x1={x - 10} x2={x + 10} y1={ly} y2={ly} />{/each}
      {#if acc !== null && acc !== undefined}<text class="acc" x={x - 15} y={ny + 5}>{accText(acc)}</text>{/if}
      <ellipse cx={x} cy={ny} rx="6.4" ry="4.6" transform="rotate(-20 {x} {ny})" class:open={n.dur >= 2} />
      {#if n.dur === 1.5 || n.dur === 3}<circle cx={x + 11} cy={ny - (n.step % 2 === base % 2 ? 4 : 0)} r="1.8" />{/if}
      {#if n.dur < 4 && !inBeam.has(k)}
        <line class="stem" x1={up ? x + 6 : x - 6} x2={up ? x + 6 : x - 6} y1={ny} y2={up ? ny - 30 : ny + 30} />
        {#if n.dur === 0.5}<path class="flag" d={up ? `M${x + 6} ${ny - 30} q9 7 7 18` : `M${x - 6} ${ny + 30} q9 -7 7 -18`} />{/if}
      {/if}
      {#if names}<text class="name" x={x} y={namesY}>{pretty(n.wName)}</text>{/if}
    </g>
  {/each}
  {#if playhead !== null}<line class="playhead" x1={playhead} x2={playhead} y1="34" y2="86" />{/if}
</svg>

<style>
  .staff {
    width: 100%;
    height: auto;
    display: block;
    color: var(--ink);
    overflow: visible;
  }
  .line,
  .bl {
    stroke: var(--muted);
    stroke-width: 0.9;
  }
  .bl {
    stroke: var(--ink);
    stroke-width: 1.2;
  }
  .clef,
  .rest,
  .flag {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.1;
    stroke-linecap: round;
  }
  .rest {
    stroke-width: 2.4;
  }
  .ink {
    fill: currentColor;
  }
  .stem {
    stroke: currentColor;
    stroke-width: 1.3;
  }
  .beam {
    stroke: currentColor;
    stroke-width: 4.5;
  }
  .note ellipse,
  .note circle {
    fill: currentColor;
  }
  .note ellipse.open {
    fill: var(--panel);
    stroke: currentColor;
    stroke-width: 1.7;
  }
  .acc {
    font-size: 15px;
    fill: currentColor;
    text-anchor: middle;
  }
  .name {
    font-size: 11.5px;
    fill: var(--muted);
    text-anchor: middle;
    font-weight: 600;
  }
  .chord {
    font-size: 13px;
    font-weight: 700;
    fill: currentColor;
  }
  .turn {
    font-size: 12px;
    fill: var(--muted);
    text-anchor: middle;
    font-style: italic;
  }
  .note.now {
    color: var(--accent);
  }
  .note.now .name {
    fill: var(--accent);
  }
  .note.hit {
    color: var(--ok, #2f9e5b);
  }
  .note.miss {
    color: var(--danger);
  }
  .playhead {
    stroke: var(--accent);
    stroke-width: 2;
    opacity: 0.7;
  }
</style>
