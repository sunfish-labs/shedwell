<script lang="ts">
  import { go } from '../lib/state.svelte';
  import { MIT_FLUID, SOUND_CREDITS } from '../lib/data/credits';
</script>

<div class="about">
  <header class="top">
    <button class="back" onclick={() => go()} aria-label="Back to library">‹</button>
    <h1>About Shedwell</h1>
  </header>
  <main>
    <p>Shedwell is a practice band for jazz musicians: chord charts with a generated piano, bass and drums rhythm section. It runs in the browser, installs as an app, and works offline.</p>
    <p><strong>Your data stays on this device.</strong> Charts, playlists, practice history and recorded takes are stored locally in this browser. Nothing is uploaded. Use ⚙ → Export backup to keep a copy.</p>

    <h2>Sounds</h2>
    {#each SOUND_CREDITS as c (c.what)}
      <section class="credit">
        <h3>{c.what}: {c.work}</h3>
        <dl>
          <dt>Author</dt><dd>{c.author}</dd>
          <dt>License</dt><dd><a href={c.licenseUrl} target="_blank" rel="noreferrer">{c.license}</a></dd>
          <dt>Source</dt><dd><a href={c.sourceUrl} target="_blank" rel="noreferrer">{c.source}</a></dd>
        </dl>
        <p class="note">{c.note}</p>
      </section>
    {/each}
    <section class="credit">
      <h3>Reverb and fallback drums</h3>
      <p class="note">Generated in the browser by Shedwell. The synthesized kit plays until the recorded drums have loaded.</p>
    </section>

    <details>
      <summary>FluidR3_GM SoundFont license (MIT)</summary>
      <pre>{MIT_FLUID}</pre>
    </details>

    <h2>Software</h2>
    <p>Built with Svelte (MIT), Vite (MIT), vite-plugin-pwa and Workbox (MIT) and idb (ISC).</p>

    <h2>Charts</h2>
    <p>The charts that come with Shedwell were written for it: generic blues, ii–V–I and turnaround drills, and modal vamps. Charts you import stay on your device; only import charts you have the right to use.</p>
    <p class="note">Shedwell reads and writes the <code>irealb://</code> chart-link format so you can move your own charts between apps. It is not affiliated with any other app that uses this format.</p>

    <h2>Feedback</h2>
    <p>Found a bug or want a feature? <a href="https://github.com/sunfish-labs/shedwell/issues/new" target="_blank" rel="noreferrer">Open an issue on GitHub</a>. Shedwell collects no analytics, so this is the only way problems get reported.</p>
    <p><a class="block" href="https://github.com/sunfish-labs/shedwell" target="_blank" rel="noreferrer">Source code (MIT license) and full credits</a></p>
  </main>
</div>

<style>
  .top {
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: calc(8px + env(safe-area-inset-top)) 12px 8px;
    background: var(--bar);
    border-bottom: 1px solid var(--line);
    backdrop-filter: blur(12px);
  }
  h1 {
    margin: 0;
    font-size: 19px;
  }
  .back {
    width: 38px;
    height: 38px;
    padding: 0;
    font-size: 24px;
  }
  main {
    max-width: 680px;
    margin: 0 auto;
    padding: 12px 16px calc(40px + env(safe-area-inset-bottom));
    line-height: 1.5;
  }
  h2 {
    font-size: 17px;
    margin: 24px 0 8px;
  }
  h3 {
    font-size: 15px;
    margin: 0 0 4px;
  }
  .credit {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 10px 12px;
    margin-bottom: 10px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 12px;
    margin: 0;
    font-size: 14px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .note {
    color: var(--muted);
    font-size: 13px;
    margin: 6px 0 0;
  }
  pre {
    white-space: pre-wrap;
    font-size: 11px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 10px;
  }
  .block {
    display: inline-block;
    padding: 12px 0;
  }
  summary {
    padding: 12px 0;
    cursor: pointer;
    font-size: 14px;
  }
</style>
