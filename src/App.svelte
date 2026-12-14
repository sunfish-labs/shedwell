<script lang="ts">
  import About from './components/About.svelte';
  import Learn from './components/Learn.svelte';
  import Library from './components/Library.svelte';
  import SongView from './components/SongView.svelte';
  import { app, boot, go } from './lib/state.svelte';

  let error = $state('');
  boot().catch((e) => (error = (e as Error).message || String(e)));

  const song = $derived(app.route.view === 'song' ? app.songs.find((s) => s.id === app.route.id) : undefined);

  $effect(() => {
    const t = app.prefs.theme;
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  });
  $effect(() => {
    document.title = song ? `${song.title} · Shedwell` : 'Shedwell';
  });
</script>

{#if error}
  <div class="fatal" role="alert">
    <h1>Shedwell could not start</h1>
    <p>{error}</p>
    <p>Private browsing can block local storage. Try a normal window.</p>
  </div>
{:else if !app.ready}
  <div class="loading" aria-busy="true">Loading…</div>
{:else if app.route.view === 'song'}
  {#if song}
    {#key song.id}<SongView {song} />{/key}
  {:else}
    <div class="loading">
      <p>That chart is not in your library.</p>
      <button onclick={() => go()}>Back to library</button>
    </div>
  {/if}
{:else if app.route.view === 'about'}
  <About />
{:else if app.route.view === 'learn'}
  <Learn />
{:else}
  <Library />
{/if}

<div class="toast" role="status" aria-live="polite">{#if app.toast}<span>{app.toast}</span>{/if}</div>

<style>
  .loading,
  .fatal {
    min-height: 60dvh;
    display: grid;
    place-content: center;
    text-align: center;
    color: var(--muted);
    padding: 20px;
  }
  .toast {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(150px + env(safe-area-inset-bottom));
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 60;
  }
  .toast span {
    background: var(--ink);
    color: var(--bg);
    padding: 9px 14px;
    border-radius: 10px;
    font-size: 14px;
    max-width: 90vw;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  }
</style>
