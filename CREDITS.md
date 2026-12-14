# Credits and licenses

Shedwell's code, styles, chord charts, icon and drum sounds are original to this project.
Everything else it ships is listed here with its license.

## Sounds

### Piano: Salamander Grand Piano V3
- Author: Alexander Holm
- License: [Creative Commons Attribution 3.0 Unported (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Source: Salamander Grand Piano V3 (Yamaha C5 recorded by Alexander Holm). The MP3 excerpts used here
  (17 notes, C2 to C6 every minor third) are the copies published for the Tone.js examples at
  `https://tonejs.github.io/audio/salamander/`.
- Changes: none to the audio. Shedwell plays each sample pitch-shifted to the nearest note.
- Files: `public/samples/piano/*.mp3`

### Bass: FluidR3_GM "Acoustic Bass"
- Author: Frank Wen (FluidR3 General MIDI SoundFont)
- License: the FluidR3_GM SoundFont is released under the MIT license; the per-note MP3 renderings come from
  [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts), which publishes them under
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- Changes: we use 10 of the rendered notes (E1 to G3, every minor third) without editing the audio.
- Files: `public/samples/bass/*.mp3`

### Drums
Synthesized in the browser (`src/lib/audio/drumsynth.ts`). No recorded drum samples ship with the app.

## Software

| Package | License | Use |
|---|---|---|
| [Svelte](https://svelte.dev) | MIT | UI framework |
| [Vite](https://vite.dev) | MIT | build tool |
| [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | MIT | service worker and manifest |
| [Workbox](https://github.com/GoogleChrome/workbox) | MIT | offline caching (bundled by vite-plugin-pwa) |
| [idb](https://github.com/jakearchibald/idb) | ISC | IndexedDB wrapper |
| [Vitest](https://vitest.dev) | MIT | tests (development only) |
| [Playwright](https://playwright.dev) | Apache-2.0 | headless browser checks (development only) |

## Chord charts

All charts bundled in `src/lib/data/seed.ts` were written for Shedwell (generic progressions such as
12-bar blues, ii–V–I drills and modal vamps, which are common musical building blocks, not copyrighted tunes).

## Interoperability

Shedwell reads and writes the `irealb://` / `irealbook://` chart-link format so people can move charts they
already own between apps. The format was implemented from public community documentation. Shedwell is not
affiliated with, or endorsed by, the makers of any other app that uses this format.
