<script lang="ts">
  import SoloStaff from './SoloStaff.svelte';
  import { app, calibrate, markLessonDone, restartIfPlaying, runLine, saveSolo, savePrefs, startLesson, stopListening, toggleListen } from '../lib/state.svelte';
  import { LEARNERS, learner } from '../lib/solo/learners';
  import { SCALE_CHOICES, STEPS, type ScaleChoice, type Stage, type StepId } from '../lib/solo/lines';
  import { scoreChorus } from '../lib/solo/score';
  import { writtenLine } from '../lib/solo/written';
  import { lessonById, nextLesson, passText } from '../lib/solo/course';
  import { mod, pcName } from '../lib/music/notes';
  import { INSTRUMENTS } from '../lib/music/transpose';
  import type { Song } from '../lib/music/song';

  let { song, onclose }: { song: Song; onclose: () => void } = $props();

  let width = $state(360);
  let page = $state(0);
  const L = $derived(learner(app.solo.learner));
  const lesson = $derived(lessonById(app.solo.lesson));
  const stepInfo = $derived(STEPS.find((s) => s.id === app.solo.step)!);
  const perRow = $derived(width >= 640 ? 4 : 2);

  const chorus = $derived(app.play.playing ? app.play.chorus : 0);
  // recompute when the settings or run change
  const line = $derived.by(() => {
    void app.soloRun.settings;
    void [app.solo.step, app.solo.scale, app.solo.learner, app.solo.seed, app.solo.callResponse, app.transpose, song.measures, app.practice.allKeys, app.practice.keyStep];
    return runLine(song, chorus);
  });
  const written = $derived(line ? writtenLine(line, L) : null);
  const now = $derived(app.play.playing && app.play.bar >= 0 && line ? line.bars[app.play.bar].t + app.play.beatInBar : null);
  const rows = $derived(line ? Math.ceil(line.bars.length / perRow) : 0);
  const row = $derived(app.play.playing && app.play.bar >= 0 ? Math.floor(app.play.bar / perRow) : Math.min(page, Math.max(0, rows - 1)));

  // live marks: a note turns green once heard, red once it has passed unheard
  const score = $derived(line && app.listen.on && app.play.playing ? scoreChorus(line, app.soloRun.heard[chorus] ?? [], 60 / (app.play.tempo || song.tempo)) : null);
  const status = $derived(
    line?.notes.map((n, i) => (score?.hits[i] ? 'hit' : score && now !== null && n.t + n.dur + 0.5 < now ? 'miss' : null)) ?? [],
  );

  // the scale strip: where the playhead is, or the first chord on screen when stopped
  const showScale = $derived(app.solo.step === 'scales' || line?.rule?.id === 'bluesOnly' || line?.rule?.id === 'pent');
  const scaleNow = $derived.by(() => {
    if (!written || !line || !showScale) return null;
    const at = now ?? line.bars[row * perRow]?.t ?? 0;
    const s = written.scales.find((x) => at >= x.t - 1e-9 && at < x.t + x.dur - 1e-9) ?? written.scales[0];
    return s ?? null;
  });
  const pretty = (s: string) => s.replace('#', '♯').replace(/(?<=.)b/, '♭');

  const heardName = $derived.by(() => {
    if (app.listen.midi === null) return null;
    const m = Math.round(app.listen.midi);
    const w = m + INSTRUMENTS[L.inst].semis;
    return { name: pcName(mod(w, 12), true).replace('b', '♭'), cents: Math.round((app.listen.midi - m) * 100) };
  });

  function set<K extends 'step' | 'stage' | 'learner' | 'scale'>(k: K, v: (typeof app.solo)[K]) {
    app.solo[k] = v;
    if (k === 'learner') {
      app.prefs.instrument = learner(v as string).inst;
      void savePrefs();
      // the pitch range (and window size) depends on the instrument
      if (app.listen.on) {
        stopListening();
        void toggleListen();
      }
    }
    if (k !== 'stage') app.solo.lesson = '';
    void saveSolo();
    restartIfPlaying(song);
  }
  function toggleCR() {
    app.solo.callResponse = !app.solo.callResponse;
    app.solo.lesson = '';
    void saveSolo();
    restartIfPlaying(song);
  }
  function newLine() {
    app.solo.seed = (Math.random() * 1e6) | 0;
    void saveSolo();
    restartIfPlaying(song);
  }
  const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);
  const sum = $derived(app.soloRun.summary);
  const next = $derived(lesson ? nextLesson(lesson.id) : null);
  const done = $derived(lesson ? !!app.progress[lesson.id]?.done : false);
</script>

<section class="solo" bind:clientWidth={width} aria-label="Solo practice">
  <div class="head">
    <h2>Solo</h2>
    <select aria-label="Step" value={app.solo.step} onchange={(e) => set('step', e.currentTarget.value as StepId)}>
      {#each STEPS as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
    </select>
    <button class="x" onclick={onclose} aria-label="Close solo practice">×</button>
    <span class="br"></span>
    {#if app.solo.step === 'scales'}
      <select aria-label="Scale" value={app.solo.scale} onchange={(e) => set('scale', e.currentTarget.value as ScaleChoice)}>
        {#each SCALE_CHOICES as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
      </select>
    {/if}
    <div class="seg" role="radiogroup" aria-label="How much help">
      {#each [['hear', 'Hear it'], ['see', 'See it'], ['hide', 'Hide it']] as [v, label] (v)}
        <button role="radio" aria-checked={app.solo.stage === v} class:on={app.solo.stage === v} disabled={app.solo.step === 'free'} onclick={() => set('stage', v as Stage)}>{label}</button>
      {/each}
    </div>
    <button class="toggle" class:on={app.solo.callResponse} aria-pressed={app.solo.callResponse} onclick={toggleCR} title="The line plays two bars, then you answer for two">Call & response</button>
  </div>

  {#if lesson}
    <div class="lesson">
      <strong>{lesson.title}</strong>{#if done}<span class="done">✓ done</span>{/if}
      <p>{lesson.tip} <span class="goal">Goal: {passText(lesson)}.</span>{app.solo.callResponse ? ' Sax plays 2 bars, you answer 2.' : ''}</p>
    </div>
  {:else}
    <p class="how">{stepInfo.how}{app.solo.callResponse ? ' Sax plays 2 bars, you answer 2.' : ''}</p>
  {/if}
  {#if line?.rule}<p class="rule" aria-live="polite">Chorus {chorus + 1} rule: <strong>{line.rule.text}</strong></p>{/if}

  <!-- above the staff so it is in view: students missed it below the fold -->
  <div class="mic">
    <button class="listen" class:on={app.listen.on} aria-pressed={app.listen.on} onclick={toggleListen}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      {app.listen.on ? 'Listening' : 'Listen'}
    </button>
    {#if app.listen.on}
      <span class="meter" aria-hidden="true"><i style:width="{Math.round(app.listen.level * 100)}%"></i></span>
      <span class="tuner" aria-live="off">
        {#if heardName}<b>{heardName.name}</b> <span class:sharp={heardName.cents > 10} class:flat={heardName.cents < -10}>{heardName.cents > 0 ? '+' : ''}{heardName.cents}¢</span>{:else}–{/if}
      </span>
      <button class="small" onclick={calibrate} disabled={app.listen.calibrating}>{app.listen.calibrating ? 'Play on each click…' : 'Calibrate'}</button>
    {:else}
      <span class="hint">Feedback on notes, timing and tuning. Wear headphones. Nothing is recorded or sent.</span>
    {/if}
  </div>
  {#if app.listen.error}<p class="err" role="alert">{app.listen.error}</p>{/if}

  {#if line && written && (line.notes.length || line.rule === null || app.solo.callResponse)}
    <div class="staffs">
      {#each [row, row + 1].filter((r) => r < rows) as r (r)}
        <SoloStaff
          notes={written.notes}
          {status}
          chords={written.chords}
          bars={line.bars}
          from={r * perRow}
          count={perRow}
          clef={L.clef}
          names={app.solo.names}
          hidden={app.solo.stage === 'hide' && !app.solo.callResponse}
          respond={line.respond}
          {now}
          chordStyle={app.prefs.chordStyle}
        />
      {/each}
    </div>
    {#if !app.play.playing && rows > 2}
      <div class="pager">
        <button onclick={() => (page = Math.max(0, row - 2))} disabled={row === 0} aria-label="Earlier bars">‹</button>
        <span>bars {row * perRow + 1}–{Math.min(line.bars.length, (row + 2) * perRow)} of {line.bars.length}</span>
        <button onclick={() => (page = Math.min(rows - 1, row + 2))} disabled={row + 2 >= rows} aria-label="Later bars">›</button>
      </div>
    {/if}
  {/if}

  {#if scaleNow}
    <p class="scale" aria-live="off">
      {#if (app.solo.step === 'scales' && app.solo.scale === 'chord') || line?.rule?.id === 'pent'}<b>{pretty(scaleNow.sym)}</b>&nbsp;{/if}{scaleNow.name}:
      {#each scaleNow.names as n, i (i)}<span>{pretty(n)}</span>{/each}
    </p>
  {/if}


  {#if sum}
    <div class="results" aria-live="polite">
      <h3>Last run</h3>
      <ul>
        {#if sum.hitRate !== null}<li><b>{pct(sum.hitRate)}</b> notes hit</li>{/if}
        {#if sum.toneRate !== null}<li><b>{pct(sum.toneRate)}</b> chord tones on the beat</li>{/if}
        {#if sum.answered}<li><b>{sum.answered}</b> calls answered</li>{/if}
        {#if sum.timingMs !== null}<li><b>{Math.abs(Math.round(sum.timingMs))} ms</b> {sum.timingMs > 0 ? 'behind' : 'ahead of'} the beat</li>{/if}
        {#if sum.cents !== null}<li>tuning <b>{sum.cents > 0 ? '+' : ''}{Math.round(sum.cents)}¢</b> {Math.abs(sum.cents) < 5 ? '(in tune)' : sum.cents > 0 ? 'sharp' : 'flat'}</li>{/if}
      </ul>
      {#if sum.weak.length}<p>Work on: {#each sum.weak as w, i (w.sym)}{i ? ', ' : ''}<b>{w.sym}</b> ({w.detail}){/each}.</p>{/if}
      {#each sum.rules as r, i (i)}<p>Rule “{r.text}” {r.ok === true ? '✓ kept' : r.ok === false ? '✗ not quite' : ''}: {r.detail}</p>{/each}
      {#if lesson && app.soloRun.passed !== null}
        <p class="verdict" class:pass={app.soloRun.passed}>{app.soloRun.passed ? 'Lesson passed.' : `Not yet: ${passText(lesson)}.`}</p>
      {/if}
    </div>
  {/if}
  {#if lesson}
    <div class="lessonbar">
      {#if !done}<button class="small" onclick={() => markLessonDone(lesson.id)}>Mark as done</button>{/if}
      {#if next && (done || app.soloRun.passed)}<button class="small primary" onclick={() => startLesson(next.id)}>Next: {next.title} ›</button>{/if}
      <a href="#/learn">All lessons</a>
    </div>
  {/if}

  <details class="opts">
    <summary>Instrument: {L.label}</summary>
    <label>I play <select value={app.solo.learner} onchange={(e) => set('learner', e.currentTarget.value)}>
        {#each Object.entries(LEARNERS) as [id, l] (id)}<option value={id}>{l.label}</option>{/each}
      </select></label>
    <label class="check"><input type="checkbox" bind:checked={app.solo.names} onchange={saveSolo} /> Note names under the staff</label>
    {#if L.lead === 'bass'}<label class="check"><input type="checkbox" bind:checked={app.solo.bandBass} onchange={() => { void saveSolo(); restartIfPlaying(song); }} /> Band keeps its bass player</label>{/if}
    <button class="small" onclick={newLine} disabled={app.solo.step === 'roots' || app.solo.step === 'guide'}>New variation</button>
    <p class="note">{L.inst === 'C' ? 'Concert pitch' : `${INSTRUMENTS[L.inst].label.split(' ')[0]} part`}{L.clef === 'bass' ? ', bass clef' : ''} · timing calibration {app.solo.latencyMs} ms</p>
  </details>
</section>

<style>
  .solo {
    padding: 10px 14px 14px;
    font-size: 14px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  h2 {
    font-size: 17px;
    margin: 0 4px 0 0;
  }
  .head select {
    height: 36px;
    border-radius: 9px;
    border: 1px solid var(--line);
    background-color: var(--panel);
    color: var(--ink);
    font-size: 14px;
    flex: 1 1 150px;
    max-width: 220px;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 9px;
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
    height: 42px;
    background: transparent;
    padding: 0 10px;
  }
  .seg button.on {
    background: var(--accent);
    color: #111;
    font-weight: 600;
  }
  .toggle {
    height: 44px;
  }
  .toggle.on {
    background: var(--sel);
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .br {
    flex-basis: 100%;
  }
  .x {
    margin-left: auto;
    width: 44px;
    height: 44px;
    font-size: 20px;
    padding: 0;
  }
  .how,
  .lesson p {
    color: var(--muted);
    margin: 8px 0 4px;
    line-height: 1.4;
  }
  .lesson {
    margin-top: 8px;
  }
  .lesson p {
    margin-top: 2px;
  }
  .goal {
    color: var(--ink);
  }
  .done {
    margin-left: 8px;
    color: var(--ok, #2f9e5b);
    font-weight: 600;
  }
  .rule {
    margin: 6px 0;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--sel);
  }
  .staffs {
    display: grid;
    gap: 2px;
    margin: 4px 0;
  }
  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--muted);
    font-size: 13px;
  }
  .pager button {
    width: 44px;
    height: 44px;
    font-size: 18px;
    padding: 0;
  }
  .scale {
    margin: 2px 0 6px;
    padding: 6px 10px;
    border-radius: 10px;
    background: var(--sel);
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: baseline;
  }
  .scale span {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .mic {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 6px;
  }
  .listen {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 38px;
    font-weight: 600;
  }
  .listen svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .listen.on {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
  }
  .hint {
    color: var(--muted);
    font-size: 12.5px;
    flex: 1 1 200px;
  }
  .meter {
    width: 70px;
    height: 8px;
    border-radius: 4px;
    background: var(--sel);
    overflow: hidden;
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .tuner {
    min-width: 76px;
    font-variant-numeric: tabular-nums;
  }
  .tuner b {
    font-size: 17px;
  }
  .sharp,
  .flat {
    color: var(--danger);
  }
  .small {
    min-height: 44px;
    font-size: 13px;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #111;
    font-weight: 600;
  }
  .err {
    color: var(--danger);
  }
  .results {
    margin-top: 10px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  .results h3 {
    margin: 0 0 4px;
    font-size: 14px;
  }
  .results ul {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .results p {
    margin: 6px 0 0;
  }
  .verdict {
    font-weight: 600;
  }
  .verdict.pass {
    color: var(--ok, #2f9e5b);
  }
  .lessonbar {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
    margin-top: 10px;
  }
  .lessonbar a {
    color: var(--muted);
    font-size: 13px;
  }
  .opts {
    margin-top: 10px;
  }
  .opts summary {
    padding: 12px 0;
    cursor: pointer;
    color: var(--muted);
  }
  .opts label {
    display: flex;
    gap: 8px;
    align-items: center;
    margin: 8px 0;
  }
  .opts select {
    height: 34px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background-color: var(--panel);
    color: var(--ink);
  }
  .note {
    color: var(--muted);
    font-size: 12px;
  }
</style>
