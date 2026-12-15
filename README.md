# Shedwell

A jazz practice band in your browser: chord charts, a generated piano, bass and drums rhythm section, and
practice tools. It installs as an app (PWA) on iPhone, Android, Mac and PC, and works offline.

**Live app:** https://sunfish-labs.github.io/shedwell/

## Install it on a device

- **iPhone / iPad (Safari):** open the link, tap Share, then *Add to Home Screen*.
- **Android (Chrome):** open the link, then menu ⋮ → *Install app* (or accept the install banner).
- **Mac / PC (Chrome or Edge):** click the install icon in the address bar. On Mac Safari 17+: File → *Add to Dock*.

After the first visit everything, including the instrument samples, is cached and works without a network.
Your charts and practice history are stored on the device (IndexedDB). Use ⚙ → *Export backup* to keep a copy.

## What it does

- Chord charts with sections, repeats, 1st/2nd endings, segno/coda, time signatures, and jazz chord typography.
- Editor with a chord keypad for touch and a text bar for keyboards (Enter = next bar), copy/paste, undo.
- Transpose to any key with correct spelling; show parts for B♭, E♭ and F instruments.
- Playback in 8 styles (medium swing, up-tempo swing, ballad, bossa nova, samba, jazz waltz, funk, even 8ths):
  walking bass, voice-led rootless piano voicings, drum grooves with fills on a recorded jazz kit (brushes on ballads).
- Practice: tempo and tap tempo, swing feel, count-in, choruses, loop a selection, tempo increase per chorus,
  key change per chorus or through all 12 keys, mixer, playing-bar highlight (can be hidden).
- Chord help: piano and guitar diagrams and scale suggestions for every chord.
- Learn to solo: an 8-step ladder (roots, guide tones, arpeggios, scales, approach notes, enclosures, licks, free with a rule)
  on any chart, written on a treble or bass clef staff for your instrument (saxes, trumpet, clarinet, flute, trombone, bass).
  Hear it / see it / from memory, call and response, a 34-lesson course with progress, and on-device microphone
  feedback on notes, chord tones, timing and tuning (nothing is recorded or uploaded).
- Record yourself over the band (● next to Play): the take mixes your mic with the band, lined up by the measured
  latency. Takes stay on the device, listed per chart under **Takes**, with playback and Save WAV. Not in backups.
- Library with search, tags, playlists, practice stats, backup export/import.
- Import/export of `irealb://` chart links; export to MIDI, MusicXML and plain chart text.
- 28 original practice charts (blues in all 12 keys, ii–V–I and turnaround drills, modal vamps, form study).

See [SPEC.md](SPEC.md) for the feature plan and [DECISIONS.md](DECISIONS.md) for design choices.

## Develop

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run check      # type-check Svelte and TypeScript
npm run build      # production build in dist/
npm run preview    # serve dist/ locally
```

Project layout:

| Path | What |
|---|---|
| `src/lib/music/` | notes, chord parser and typography, song model and form unrolling, chart text format, transposition, voicings, scales, guitar shapes, irealb codec |
| `src/lib/audio/` | `styles/*.json` style data, arranger (pure note generation), Web Audio engine, look-ahead scheduler, drum synth |
| `src/lib/data/` | IndexedDB storage, seed charts, backup |
| `src/lib/export/` | MIDI and MusicXML writers |
| `src/components/` | Svelte UI |
| `public/samples/` | piano, bass and drum samples (see [CREDITS.md](CREDITS.md)); drums are rebuilt from their CC0 sources with `python3 -I scripts/build-drum-samples.py` (needs ffmpeg) |

### Add a playback style

Drop a JSON file in `src/lib/audio/styles/` (copy an existing one). It is picked up automatically at build time.
Fields: `bass.mode` (`walk`, `two`, `pattern`), piano rhythm `patterns` (beat offsets, durations, velocities,
anticipations), and drum `grooves`/`fills` as step strings (`X` accent, `x` normal, `o` ghost, `f` feathered, barely audible, `?` maybe, `.` rest).

## Deploy

Any static host works; the app is plain files in `dist/`. Build with `BASE` set to the path it is served from.

**GitHub Pages** (how the live app is published):

```bash
scripts/deploy-pages.sh
```

It runs the tests, builds with `BASE=/<repo>/`, and force-pushes `dist/` to the `gh-pages` branch.
Enable Pages once for the repo with source *gh-pages / (root)*.

**Inside another site, under `/shedwell/`:** build with that base and copy `dist/` into the site's `shedwell/` folder.
Routing uses `#` URLs, so the host needs no rewrite rules; the service worker stays scoped to `/shedwell/`.

```bash
BASE=/shedwell/ npm run build
```

**Netlify / Vercel / Cloudflare Pages:** build command `npm run build`, output `dist`, no `BASE` needed at a domain root.
Serve over HTTPS (service workers and installation need it).

## Native apps

See [NATIVE_PLAN.md](NATIVE_PLAN.md) for wrapping Shedwell with Capacitor (iOS/Android) and Tauri (Mac/PC).

## Licenses

Code and bundled charts: [MIT](LICENSE). Sample and library credits are in [CREDITS.md](CREDITS.md).

## Feedback

Bugs and ideas: [open an issue](https://github.com/sunfish-labs/shedwell/issues/new).
