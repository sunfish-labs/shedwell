// Third-party credits shown in the app (About page) and mirrored in CREDITS.md.

export const MIT_FLUID = `Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>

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
OR OTHER DEALINGS IN THE SOFTWARE.`;

export interface Credit {
  what: string;
  work: string;
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
  sourceUrl: string;
  note: string;
}

export const SOUND_CREDITS: Credit[] = [
  {
    what: 'Piano',
    work: 'Salamander Grand Piano',
    author: 'Alexander Holm',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    source: 'Tone.js audio repository (17 MP3 notes, C2–C6)',
    sourceUrl: 'https://github.com/Tonejs/audio/tree/master/salamander',
    note: 'Files unmodified; Shedwell pitch-shifts them to the notes in between while playing.',
  },
  {
    what: 'Bass',
    work: 'FluidR3_GM SoundFont, “Acoustic Bass”',
    author: 'Frank Wen (SoundFont); MP3 rendering by the midi-js-soundfonts project (gleitz)',
    license: 'SoundFont: MIT (notice below). MP3 rendering: CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/us/',
    source: 'midi-js-soundfonts (10 MP3 notes, E1–G3)',
    sourceUrl: 'https://github.com/gleitz/midi-js-soundfonts',
    note: 'Files unmodified; pitch-shifted while playing.',
  },
  {
    what: 'Solo line (sax)',
    work: 'FluidR3_GM SoundFont, “Tenor Sax”',
    author: 'Frank Wen (SoundFont); MP3 rendering by the midi-js-soundfonts project (gleitz)',
    license: 'SoundFont: MIT (notice below). MP3 rendering: CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/us/',
    source: 'midi-js-soundfonts (14 MP3 notes, A♭2–B5)',
    sourceUrl: 'https://github.com/gleitz/midi-js-soundfonts',
    note: 'Files unmodified; pitch-shifted while playing. Bass players hear their lines on the bass above.',
  },
  {
    what: 'Drums',
    work: 'Virtuosity Drums (jazz kit played with sticks; drummer Austin McMahon)',
    author: 'Versilian Studios and Karoryfer Samples',
    license: 'CC0 1.0 (public domain dedication)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'sfzinstruments/virtuosity_drums',
    sourceUrl: 'https://github.com/sfzinstruments/virtuosity_drums',
    note: 'Ride, hi-hat, kick, snare, cross-stick, tom and crash. Overhead and close mics mixed to mono, trimmed and encoded to MP3 by scripts/build-drum-samples.py.',
  },
  {
    what: 'Brushes',
    work: 'Swirly Drums (snare brush taps and stirs)',
    author: 'Karoryfer Samples',
    license: 'CC0 1.0 (public domain dedication)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'sfzinstruments/karoryfer.swirly-drums',
    sourceUrl: 'https://github.com/sfzinstruments/karoryfer.swirly-drums',
    note: 'Used in the ballad style. Trimmed and encoded to MP3.',
  },
  {
    what: 'Shaker',
    work: 'Versilian Community Sample Library (small shaker)',
    author: 'Versilian Studios',
    license: 'CC0 1.0 (public domain dedication)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'sgossner/VCSL',
    sourceUrl: 'https://github.com/sgossner/VCSL',
    note: 'Trimmed and encoded to MP3.',
  },
];
