<script lang="ts">
  // Music signs drawn as SVG: system fonts on phones often lack the Unicode music block.
  let { name, size = '1em' }: { name: 'segno' | 'coda' | 'simile' | 'fermata'; size?: string } = $props();
</script>

<svg class="glyph" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
  {#if name === 'segno'}
    <path d="M16 6.5c-1-1.6-3-2.2-4.8-1.6-2 .7-2.6 3-1 4.3 1.3 1 3.3 1.5 4.6 2.6 1.7 1.4 1 4-1.1 4.6-1.9.6-3.9 0-4.9-1.6" />
    <path d="M6 19 18 5" />
    <circle cx="7" cy="10.5" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="17" cy="13.5" r="1.3" fill="currentColor" stroke="none" />
  {:else if name === 'coda'}
    <ellipse cx="12" cy="12" rx="5.5" ry="7" />
    <path d="M12 2v20M3 12h18" />
  {:else if name === 'simile'}
    <path d="M6 19 18 5" stroke-width="3" />
    <circle cx="7.5" cy="8" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="16.5" cy="16" r="1.7" fill="currentColor" stroke="none" />
  {:else}
    <path d="M4 16a8 8 0 0 1 16 0" />
    <circle cx="12" cy="14.5" r="1.4" fill="currentColor" stroke="none" />
  {/if}
</svg>

<style>
  .glyph {
    display: inline-block;
    vertical-align: -0.15em;
  }
</style>
