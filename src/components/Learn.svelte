<script lang="ts">
  import { app, go, saveSolo, savePrefs, startLesson } from '../lib/state.svelte';
  import { COURSE, LESSONS, passText } from '../lib/solo/course';
  import { LEARNERS, learner } from '../lib/solo/learners';
  import { STEPS } from '../lib/solo/lines';

  const nextUp = $derived(LESSONS.find((l) => !app.progress[l.id]?.done) ?? null);
  const doneCount = $derived(LESSONS.filter((l) => app.progress[l.id]?.done).length);
  const stepName = (id: string) => STEPS.find((s) => s.id === id)?.short ?? id;
  const stageName = { hear: 'hear it', see: 'see it', hide: 'from memory' };

  function setLearner(id: string) {
    app.solo.learner = id;
    app.prefs.instrument = learner(id).inst;
    void saveSolo();
    void savePrefs();
  }
</script>

<div class="learn">
  <header class="top">
    <button class="back" onclick={() => go()} aria-label="Back to library">‹</button>
    <h1>Learn to solo</h1>
  </header>
  <main>
    <p class="intro">
      Seven steps, from the roots of the chords to your own solo. Each lesson plays the band and shows a line on your staff, in your
      instrument’s key. First you <b>hear</b> the line, then you <b>see</b> it while the band plays, then you play it <b>from memory</b>.
      Turn on the microphone and Shedwell tells you which notes you hit, whether you rush or drag, and how your tuning is.
    </p>
    <label class="who">I play
      <select value={app.solo.learner} onchange={(e) => setLearner(e.currentTarget.value)}>
        {#each Object.entries(LEARNERS) as [id, l] (id)}<option value={id}>{l.label}</option>{/each}
      </select>
    </label>

    <div class="progress">
      <div class="bar"><i style:width="{(100 * doneCount) / LESSONS.length}%"></i></div>
      <span>{doneCount} of {LESSONS.length} lessons done</span>
      {#if nextUp}<button class="primary" onclick={() => startLesson(nextUp.id)}>{doneCount ? 'Continue' : 'Start'}: {nextUp.title} ›</button>{/if}
    </div>

    <ol class="steps">
      {#each STEPS as s (s.id)}<li><b>{s.short}</b> {s.how}</li>{/each}
    </ol>

    {#each COURSE as u (u.id)}
      {@const n = u.lessons.filter((l) => app.progress[l.id]?.done).length}
      <section class="unit">
        <h2>{u.title} <small>{n}/{u.lessons.length}</small></h2>
        <p class="about">{u.about}</p>
        <ul>
          {#each u.lessons as l (l.id)}
            {@const p = app.progress[l.id]}
            <li class:done={p?.done}>
              <button onclick={() => startLesson(l.id)}>
                <span class="mark" aria-hidden="true">{p?.done ? '✓' : '○'}</span>
                <span class="t"><b>{l.title}</b><small>{stepName(l.step)} · {l.callResponse ? 'call & response' : l.step === 'free' ? 'your solo' : stageName[l.stage]} · {l.tempo} bpm{l.allKeys ? ' · 12 keys' : ''}</small><small class="goal">{passText(l)}{p?.best ? ` · best ${Math.round(p.best * 100)}%` : ''}</small></span>
                <span class="sr">{p?.done ? 'done' : 'not done yet'}</span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
    <p class="fine">Progress is saved on this device. Lessons set the chart’s tempo and the practice options (choruses, keys) when you open them.</p>
  </main>
</div>

<style>
  .learn {
    min-height: 100dvh;
  }
  .top {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    gap: 10px;
    align-items: center;
    padding: calc(8px + env(safe-area-inset-top)) 12px 8px;
    background: var(--bar);
    border-bottom: 1px solid var(--line);
    backdrop-filter: blur(12px);
  }
  h1 {
    font-size: 20px;
    margin: 0;
  }
  .back {
    width: 38px;
    height: 38px;
    padding: 0;
    font-size: 24px;
  }
  main {
    max-width: 760px;
    margin: 0 auto;
    padding: 8px 16px 40px;
    line-height: 1.45;
  }
  .intro {
    color: var(--muted);
  }
  .intro b {
    color: var(--ink);
  }
  .who {
    display: flex;
    gap: 10px;
    align-items: center;
    font-weight: 600;
  }
  .who select {
    height: 40px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background-color: var(--panel);
    color: var(--ink);
    font-size: 15px;
  }
  .progress {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    margin: 16px 0;
  }
  .progress .bar {
    flex: 1 1 160px;
    height: 8px;
    border-radius: 4px;
    background: var(--sel);
    overflow: hidden;
  }
  .progress .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .progress span {
    color: var(--muted);
    font-size: 13px;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
    font-weight: 600;
    min-height: 40px;
    flex: 1 1 100%;
  }
  .steps {
    padding-left: 20px;
    color: var(--muted);
    font-size: 13.5px;
  }
  .steps b {
    color: var(--ink);
  }
  .unit h2 {
    font-size: 17px;
    margin: 22px 0 0;
  }
  .unit h2 small {
    color: var(--muted);
    font-weight: 500;
    font-size: 13px;
  }
  .unit .about {
    margin: 2px 0 8px;
    color: var(--muted);
    font-size: 13.5px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  li button {
    width: 100%;
    display: flex;
    gap: 12px;
    align-items: center;
    text-align: left;
    padding: 10px 12px;
    border-radius: 12px;
    min-height: 56px;
  }
  .mark {
    font-size: 18px;
    width: 20px;
    color: var(--muted);
  }
  li.done .mark {
    color: var(--ok, #2f9e5b);
  }
  .t {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .t small {
    color: var(--muted);
    font-size: 12.5px;
  }
  .t .goal {
    font-size: 12px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .fine {
    color: var(--muted);
    font-size: 12.5px;
    margin-top: 24px;
  }
</style>
