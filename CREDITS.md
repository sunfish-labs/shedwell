# Credits and licenses

Shedwell's code, styles, chord charts, icon, reverb and fallback drum synth are original to this project.
Everything else it ships is listed here with its license.

## Sounds

Licenses were checked at each source on 2026-12-14, and the shipped files are byte-identical to the source
files. The same credits are shown inside the app (library → *About Shedwell*), so they travel with every install.

### Piano: Salamander Grand Piano
- Author: Alexander Holm
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/).
  The same license is stated by the Tone.js folder README, the archive.org release of V3 and FreePats.
- Source: the MP3 excerpts published in the Tone.js audio repository,
  [github.com/Tonejs/audio/tree/master/salamander](https://github.com/Tonejs/audio/tree/master/salamander)
  (served at `https://tonejs.github.io/audio/salamander/`). Its README is headed V2 and includes the V3 changelog.
- Used: 17 notes, C2 to C6 every minor third. **Unmodified**; Shedwell pitch-shifts them at playback time.
- Files: `public/samples/piano/*.mp3`

### Bass: FluidR3_GM "Acoustic Bass"
- SoundFont author: Frank Wen. The FluidR3_GM SoundFont is released under the **MIT license**
  (per the Debian `fluid-soundfont` copyright file, which quotes the author's release statement). Notice below.
- MP3 rendering: [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts), whose README states
  the renderings are released under [CC BY 3.0 (US)](https://creativecommons.org/licenses/by/3.0/us/).
  That README does not name an author; credit goes to the midi-js-soundfonts project and to Frank Wen.
- Used: 10 notes, E1 to G3 every minor third. **Unmodified**; pitch-shifted at playback time.
- Files: `public/samples/bass/*.mp3`

### Solo line: FluidR3_GM "Tenor Sax"
- Same SoundFont (Frank Wen, **MIT**, notice below) and same MP3 rendering (midi-js-soundfonts, **CC BY 3.0 US**) as the bass.
- Used: 14 notes, A♭2 to B5 every minor third. **Unmodified** (byte-identical to the project's published files); pitch-shifted at playback time.
- Files: `public/samples/sax/*.mp3`

FluidR3_GM license notice:

```
Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN
AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE
OR OTHER DEALINGS IN THE SOFTWARE.
```

### Drums: CC0 (public domain dedication)
All three sources carry the full CC0 1.0 Universal legal text in their repository's license file
(checked 2026-12-14). CC0 needs no attribution; we credit them anyway.

| Sound | Source | Author | Files |
|---|---|---|---|
| Ride, hi-hat (closed, pedal, open), kick, snare, cross-stick, tom, crash | [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums), a jazz kit played with sticks by Austin McMahon | Versilian Studios and Karoryfer Samples | `public/samples/drums/{ride,hh*,kick,snare,rim,tom,crash}_*.mp3` |
| Brush taps and stirs (ballad) | [Swirly Drums](https://github.com/sfzinstruments/karoryfer.swirly-drums) | Karoryfer Samples | `public/samples/drums/brush*_*.mp3` |
| Shaker | [VCSL](https://github.com/sgossner/VCSL), "Shaker, Small" | Versilian Studios | `public/samples/drums/shaker_*.mp3` |

These files are modified: `scripts/build-drum-samples.py` mixes the overhead and close microphones to mono,
trims the tails with a fade, and encodes 96 kbps MP3 (44 files, about 0.7 MB).

### Reverb and fallback drums
Generated in the browser (`src/lib/audio/drumsynth.ts`, and the reverb impulse in `src/lib/audio/engine.ts`).
The synthesized kit plays only until the recorded drums have loaded, or if they fail to load.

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
