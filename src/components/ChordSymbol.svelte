<script lang="ts">
  import { chordDisplay, parseChord, spokenChord } from '../lib/music/chord';

  let { sym, style = 'jazz' }: { sym: string; style?: 'jazz' | 'text' } = $props();
  const c = $derived(parseChord(sym));
  const d = $derived(c ? chordDisplay(c, style) : null);
</script>

{#if d && c}
  <span class="chord" aria-label={spokenChord(c)}
    ><span class="root" aria-hidden="true">{d.root}</span>{#if d.acc}<span class="acc" aria-hidden="true">{d.acc}</span>{/if}{#if d.qual}<span
        class="qual"
        class:raised={d.qual === '°' || d.qual === 'ø'}
        aria-hidden="true">{d.qual}</span
      >{/if}{#if d.sup}<sup aria-hidden="true">{d.sup}</sup>{/if}{#if d.bass}<span class="bass" aria-hidden="true">{d.bass}</span>{/if}</span
  >
{:else}
  <span class="chord bad">{sym}</span>
{/if}

<style>
  .chord {
    font-family: var(--chord-font);
    white-space: nowrap;
    line-height: 1;
    letter-spacing: -0.01em;
  }
  .root {
    font-weight: 650;
  }
  .acc {
    font-size: 0.72em;
    vertical-align: 0.42em;
    margin-left: 0.02em;
  }
  .qual {
    font-size: 0.8em;
    margin-left: 0.04em;
  }
  /* jazz convention: diminished and half-diminished signs sit high, like an exponent */
  .qual.raised {
    font-size: 0.6em;
    vertical-align: 0.62em;
    margin-left: 0.03em;
  }
  sup {
    font-size: 0.56em;
    vertical-align: 0.7em;
    line-height: 0;
    margin-left: 0.06em;
    font-weight: 600;
  }
  .bass {
    font-size: 0.66em;
    margin-left: 0.05em;
  }
  .bad {
    color: var(--danger);
    text-decoration: wavy underline;
  }
</style>
