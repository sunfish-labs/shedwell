# Shedwell: product spec

Shedwell is a jazz practice and accompaniment app: chord charts, a generated piano/bass/drums rhythm section, and practice tools, delivered as an installable PWA (iPhone, Android, Mac, PC).

It is a clean-room design. The reference product is iReal Pro; its features were researched from public sources (official site and "Learn" guides, App Store listing, official forums, jazzguitar.be, AppleVis). Nothing of its name, logo, UI, artwork, sounds or song charts is used in the app. Shedwell reads and writes the community `irealb://` / `irealbook://` link format so people can bring their own charts (format notes: [docs/IREALB_FORMAT.md](docs/IREALB_FORMAT.md)).

Sources (summaries are in my own words): irealpro.com and its /learn pages (play-a-song, edit-a-song, chord-symbols, transposition, backing-track-styles, customize-your-backing-tracks, practice-scales, playlists, share-a-song-or-playlist, exporting-to-midi-and-musicxml), irealpro.com/in-apps, apps.apple.com/us/app/ireal-pro/id298206806, forums.irealpro.com threads "Better sounds for iReal" and "Jazz drums and bass are too complicated", jazzguitar.be forum (via search summary), applevis.com/comment/197192. Reddit could not be reached by the research tools.

## Reference feature set and our plan

Legend: **MVP** = built in this version and working. **v2** = next release. **later** = backlog.

| Area | Reference app has | Shedwell | Status |
|---|---|---|---|
| **Chart display** | 16-cell × 12-row grid, one page max | Measure grid, 4 bars per row, new row at each section; no length limit | MVP |
| | Barlines: single, double, repeat, final | All four, drawn per bar | MVP |
| | Rehearsal marks A–D, Intro, Verse | Any text section label | MVP |
| | 1st/2nd/3rd endings, segno, coda, fermata, D.C./D.S. text | All, and playback follows them | MVP |
| | Time signatures (14), change per bar | Any n/d, change per bar | MVP |
| | Chord typography, ~70 qualities | Parser accepts every common spelling; jazz (△ − ø °) or text (maj7 m7) display; superscript extensions; slash chords | MVP |
| | % one-bar, two-bar repeat, N.C., slash beats | %, N.C., holds (two-bar repeat expanded on import) | MVP |
| | Alternate chords printed small (not played) | Dropped on import | v2 |
| | Number (Nashville) notation, handwriting font | Roman-numeral view would be useful for learning | v2 |
| | Chord diagrams instead of symbols in chart | Diagrams in a chord-help panel | MVP (panel) / v2 (inline) |
| | Highlight of the playing bar | Yes, driven from the audio clock | MVP |
| | Light/Dark/Auto theme | Follows system, plus manual toggle | MVP |
| **Editor** | Custom on-screen keyboard; desktop panel; keyboard shortcuts | Touch chord palette (root, accidental, quality, slash) + type-a-bar text entry with Tab/Enter to move; whole-chart text mode | MVP |
| | Cut/copy/paste/insert/delete ranges, undo | Copy/paste/insert/delete/duplicate measures, undo | MVP |
| | Barline, ending, section, time-sig, text controls | Per-measure inspector | MVP |
| | Hear chord while typing | Tap a chord to hear it | MVP |
| **Transposition** | Soft (view) and hard (edit) transposition | Both: key picker for playback/view, "transpose chart" in editor | MVP |
| | Transposing instruments C/B♭/E♭/F/G | C, B♭, E♭, F | MVP (G later) |
| | Enharmonic cleanup | Diatonic respelling from the key letter shift, double-accidental fallback | MVP |
| **Playback** | 50 built-in styles (+40 paid) | 8 styles: medium swing, up-tempo swing, ballad, bossa nova, latin/samba, jazz waltz, funk, even 8ths; each a JSON data file | MVP |
| | Tempo-dependent swing patterns | Swing ratio and pattern weights scale with tempo | MVP |
| | Drum fills before double/repeat/final bars | Fills before section ends and chorus ends | MVP |
| | Real recorded drums (jazz) | Synthesized kit (no openly licensed jazz kit found with clear terms) | MVP synth / v2 samples |
| | Instrument swap, reverb | Reverb send; instrument swap later | MVP reverb / later swap |
| | "Embellished chords" switch | Voicing color switch (6/9 on triads, rootless vs. shell) | v2 |
| **Mixer** | Volume per instrument | Volume + mute per instrument, master | MVP |
| **Practice** | Play from any bar, loop 2+ bars | Loop any bar range; start anywhere | MVP |
| | Tempo +/−, tap tempo | +/−, slider, tap tempo | MVP |
| | Choruses | Yes | MVP |
| | Tempo increase each chorus | Yes (BPM step) | MVP |
| | Transpose each chorus (semitone steps; "all 12 keys") | Step by half step, whole step, 4th, 5th, or cycle all 12 keys | MVP |
| | Count-in | 0/1/2 bars | MVP |
| | Hide the position marker | Toggle | MVP |
| | Record yourself | — | v2 (MediaRecorder) |
| | Background playback, lock-screen controls | Media Session metadata in PWA; reliable background audio needs native | v2 / native |
| **Chord help** | Piano/guitar/ukulele diagrams, scale view | Piano (two-hand) and guitar diagrams, scale suggestions using the next chord as context | MVP |
| **Library** | Search, browse by style, playlists, backup file | Search, tag filter, playlists, IndexedDB storage, JSON backup export/import | MVP |
| | Community forum library | Import any `irealb://` link or HTML file | MVP |
| | iCloud sync | — | later (needs an account/backend) |
| **Export** | irealb HTML, MusicXML, MIDI, PDF, audio | irealb link, MusicXML, MIDI (rendered performance), JSON | MVP |
| | | PDF and audio (WAV via OfflineAudioContext) | v2 |
| **Platforms** | Separate paid apps per platform | One PWA, offline, all platforms; native wrappers planned (see NATIVE_PLAN.md) | MVP PWA |

## Where we try to do better

Each item comes from a gap in the research (section 12 of the research notes: synthetic sound, busy rhythm section, chords only on beats, phone editing, no practice tracking).

1. **Practice analytics (MVP, basic).** Every play session is logged locally: song, minutes, tempo reached, keys covered. The library shows minutes this week and per-song history (last practiced, best tempo). v2: streaks, a "keys you avoid" heat map, tempo progress chart per tune.
2. **Smarter voicings (MVP).** Piano voicings are chosen by minimal voice movement over a candidate set of rootless A/B voicings, kept in a register window; alterations in the symbol are honored. v2: user-selectable density, drop-2 and quartal voicings for modal tunes, guitar comping.
3. **Context-aware scale help (MVP).** Scale suggestions look at the next chord (a V7 going to minor suggests ♭9/♭13), not just the chord alone.
4. **Phone-first editing (MVP).** Type a whole bar ("Dm7 G7") or a whole chart in plain text; chord palette sized for thumbs; the text format is also the import/export format for humans.
5. **Readable, unlimited charts (MVP).** No page/cell cap; sections start new rows.
6. **Rhythm-section density (v2).** A "simple" switch for drums and bass (straight four, fewer fills) for beginners who get lost.
7. **Anticipations (MVP in comping, v2 in charts).** The comper already anticipates the next chord on the "and of 4"; v2 adds pushes written in the chart.
8. **One purchase everywhere.** A PWA runs on every platform from one URL; data export makes moving devices trivial.

## Out of scope for this version

Accounts, cloud sync, sharing to a community forum, user-made styles in the UI (styles are data files, so this is a v2 editor), audio recording, PDF/audio export.
