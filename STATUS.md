# Status — Shedwell

Live: https://sunfish-labs.github.io/shedwell/ · Source: https://github.com/sunfish-labs/shedwell

## What works (checked)

- **Installable PWA.** The manifest, icons and service worker are served from the Pages URL. Headless Chrome
  registers the worker, and the app reloads with the network off. All 27 sample files return 200 from Pages
  and are precached by the worker for offline playback.
- **Charts.** Sections, repeats, 1st/2nd endings, segno/coda/fermata, D.S. text, time signatures, simile,
  N.C., and jazz or plain chord typography. Screenshots checked at 390×844 (light) and 1280×860 (dark).
- **Editor.** Keypad and text bar (Enter = next bar, Tab/Shift+Tab), bar inspector, copy/paste/insert,
  undo/redo, edit as text, song info. Typing a bar on the live site updates the chart.
- **Transpose** to any key with key-appropriate spelling, plus B♭/E♭/F parts (unit-tested).
- **Playback.** Eight styles defined as data files, walking bass, voice-led rootless comping, drum grooves
  with fills on a recorded CC0 jazz kit (velocity layers, round robins, brushes for the ballad; the synth
  kit plays until it loads), and a look-ahead scheduler in a Worker. A test with jittery timer ticks confirms no note is
  scheduled late. On the live site, the highlight follows the bars and the status shows the chorus and key.
- **Practice tools.** Tempo, tap tempo, count-in, choruses (or endless), loop a selection, +bpm per chorus,
  key change per chorus or all 12 keys, swing feel (straight to hard triplet), mixer with mute and volume,
  hideable marker, Media Session controls, and the screen stays awake while playing.
- **Learn to solo.** Line generator for 8 steps (now with blues, pentatonic and per-chord scales) across 10 instruments (range, spelling, written parts and
  consonance unit-tested), sax (or bass) lead voice with swing, call and response, treble/bass clef staff with
  beams, accidentals, rests and live note colouring, a 5-unit course with pass rules and saved progress.
  Microphone: YIN pitch detection and note segmentation are unit-tested (including a 41 Hz bass E and a weak
  fundamental); end to end in headless Chrome, a synthetic horn playing concert F was read as written G for tenor,
  mapped to the right bars, coloured notes green/red live, and was scored and summarised both on a manual stop
  (3 of 5 roots) and when a lesson ran to its end. Lesson progress and solo sessions survive backup and restore.
- **Chord help.** Piano and guitar diagrams and context-aware scale suggestions with audition buttons.
- **Library.** 28 original charts, 2 playlists, search, tags, playlists you can make and reorder,
  per-chart practice stats, backup export/restore (validated on import).
- **Interop.** irealb:// and irealbook:// import and export (single charts and playlists), tested on about
  2,200 real shared charts kept outside the repo. Every seed chart round-trips unchanged. Export is also
  available as MIDI (3 tracks) and MusicXML. On the live site, both downloads were checked and a chart
  was exported to an HTML link and re-imported.
- **Tests.** 149 unit tests (solo lines, pitch detection and scoring, parser, transposer, irealb round trip, voice leading, arranger, scheduler timing,
  exports, seed data). Type-check is clean.

## What's rough or unverified

- **Solo mic feedback has not met a real horn or room.** Thresholds (clarity 0.75, noise gate, 2-frame note
  confirmation) come from synthetic tests. Timing reads late until **Calibrate timing** is run, since browser
  input/output latency estimates are rough. Without headphones the mic also hears the band.
  The timing offset figure and the calibration routine have not been checked against a known offset.
  iOS Safari microphone behaviour is untested.
- **Recording is checked only with a synthetic mic in desktop Chrome**, which confirmed save, playback, Save WAV, delete and the
  database upgrade from version 1. The band/mic alignment uses the same latency maths as the solo mic but hasn't been measured
  on a real take. The band/horn balance is fixed (band at 0.7, mic raw). iOS Safari recording (AAC, and the audio
  route change when the mic opens) is untested.
- **Solo lines are generated, not composed.** The 23 licks are original; the rest follows rules. A player should
  review the lines by ear, especially enclosure spellings in sharp keys.

- **Nobody has listened to it yet.** Everything was checked by tests and headless browsers, not by ear.
  The recorded kit was level-matched to the synth kit
  by measurement (loudness of each hit's first 200 ms), not by ear; the ride and hats sit about 5 dB lower
  than the synth's because their sharp peaks are capped. A listening pass should set the final drum levels.
- **iOS audio unlock and silent-switch handling are written but untested on a real iPhone.** That code
  covers `navigator.audioSession`, the silent `<audio>` fallback and resuming in the tap. It needs a test
  with the ringer switch on silent.
- **Phone layout.** In bars with two long chords plus a time signature, the chords shrink a lot. The
  editor keypad covers most of the screen while editing, so only about three rows of the chart show.
- **Drums download 0.7 MB more** (44 files) on first install; the synth kit covers the gap.
- **The PWA stops playing when the phone locks.** This is a platform limit. Fixing it is the main reason
  for the native wrapper (see NATIVE_PLAN.md).
- **No in-app help or onboarding** beyond the one-line tips.
- **No code license chosen yet** (DECISIONS.md #21).
- **Public commit identity.** Commits in the public repo carry the git name and email configured on this
  machine for the GitHub account that owns the repo. If you would rather show a GitHub noreply address,
  rewrite the history now while the repo is new.

## Next 10 tasks

1. Listening pass on real devices (iPhone with ringer off, Android, laptop): mix levels, swing ratio, voicing register.
2. Drum polish by ear: more ride round robins and a ride-bell accent, hi-hat half-open for funk, brush sweeps that follow tempo.
3. Practice analytics view: a time-per-chart and tempo-over-time chart, and a streak calendar.
4. Smarter voicings: optional upper-structure triads and So What/quartal voicings per style; a voicing-density setting.
5. Phone editing: swipe between bars on the keypad and a long-press menu on a bar (copy/paste/insert).
6. Capacitor iOS shell with a `.playback` audio session and background playback (NATIVE_PLAN.md steps 1–2).
7. Band-only audio export (render choruses with OfflineAudioContext to WAV/M4A) and PDF chart export (v2 items in SPEC).
8. Playwright end-to-end tests in CI (GitHub Actions) for import, edit, play and offline, plus auto-deploy to Pages.
9. More styles as data files: shuffle, 2-feel ballad, Afro-Cuban 6/8, gospel, and a style editor UI.
10. Help screen and first-run tour; accessibility audit with VoiceOver/TalkBack (chart grid navigation, live regions).
