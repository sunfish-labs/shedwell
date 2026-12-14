# Chart link formats (`irealbook://` and `irealb://`): `irealbook://` and `irealb://`

Research notes for reimplementing an importer. Everything below was checked against the official protocol page and the open-source parsers. I also decoded about 2,240 real songs from the playlists in infojunkie's test data, using my own reimplementation (a separate Python decoder): Jazz 1460, Pop 400, Blues 50, Country 50 and Dixieland 1.

## Sources

| Tag | Source | What it covers |
|---|---|---|
| OFF | https://www.irealpro.com/ireal-pro-custom-chord-chart-protocol (`/ireal-pro-file-format` redirects here) | Official. Covers only the **`irealbook://`** (plain) format and the chord-string grammar. It says nothing about `irealb://` or the obfuscation. |
| DEV | https://www.irealpro.com/developer-docs | Official. Covers `irealb://search?title`, and says that exported songs and playlists are `irealb://` HTML links. |
| LRN | https://www.irealpro.com/learn/chord-symbols, /learn/time-signatures, /learn/backing-track-styles, /learn/edit-a-song | Official user guides (updated July 2026). They give the quality list, the 14 time signatures and the style counts. |
| IRONSS | https://github.com/ironss/accompaniser/blob/master/irealb_parser.lua (2013) | The original reverse-engineering of `irealb://`: field PEG grammar, `obfusc50`, and the chord token grammar. |
| PIANO | https://github.com/pianosnake/ireal-reader (`index.js`, `unscramble.js`, `Parser.js`) | JS port of IRONSS. |
| DAUM | https://github.com/daumling/ireal-renderer (`src/ireal-reader-tiny.js`) | Derived from PIANO. Adds the `Kcl/LZ/XyQ` substitution step. |
| IJ | https://github.com/infojunkie/ireal-musicxml (`src/lib/parser.js`, `doc/irealpro.md`, `test/data/*.txt`) | Derived from DAUM. Has the most complete tokenizer, a groove list, and real playlists. |
| PY | https://github.com/drs251/pyRealParser (`pyRealParser/pyRealParser.py`) | Python port that credits IRONSS and PIANO. |

**Provenance caveat:** every `irealb://` parser above descends from the IRONSS Lua, so they form one lineage and are not independent confirmations. The independent check is empirical. Decoding all of the corpora with the algorithm below gives clean, readable charts with no leftover `K`/`c`/`L`/`X`/`y` junk.

---

## 1. Outer URL handling

- Scheme is `irealb://` (current export format, obfuscated) or `irealbook://` (older/plain, the officially documented one). Search links use `irealb://search?<title>` (DEV).
- The payload is percent-encoded. Decode it with plain percent-decoding (`decodeURIComponent`), which is what PIANO and IJ use. **Do not** turn `+` into a space, as the IRONSS `url_decode` does: `+` is the augmented-chord symbol, and real exports encode a space as `%20`.
- In HTML exports the link sits in `<a href="irealb://...">`. Parsers grab `/irealb(?:ook)?:\/\/([^"]*)/`.
- `=` is the field separator, so `=` can never appear in titles or in staff text (OFF says so explicitly).

## 2. `irealbook://` (plain, official)

According to OFF, each song has 6 fields separated by `=`:

| # | Field | Notes |
|---|---|---|
| 1 | Title | Leading "The" moves to the end: `Song Title, The` (sorting). |
| 2 | Composer | `LastName FirstName` (sorting). |
| 3 | Style | Free-text label such as "Medium Swing", "Ballad", "Pop" or "Rock". |
| 4 | Key | `C Db D Eb E F Gb G Ab A Bb B` or minor `A- Bb- B- C- C#- D- Eb- E- F- F#- G- G#-`. |
| 5 | `n` | "No longer used". Always the literal `n`. |
| 6 | Chord progression | Plain, not obfuscated. Grammar is in section 5. |

Example (OFF):
`irealbook://Song Title=LastName FirstName=Style=Ab=n=T44*A{C^7 |A-7 |D-9 |G7#5 }`

**Multiple songs:** OFF's own playlist link simply chains songs with a **single `=`**, so field 7 is the next song's title:
`irealbook://Song 1=…=Ab=n=<chords>=Song 2=…=Ab=n=<chords>=Song 3=…`
The OFF example has no playlist-name field. IRONSS's grammar allows an optional trailing title field after the last song (`irealbooksongbook <- song+ title?`).

> **Disagreement:** IJ splits `irealbook://` playlists on `===`, the same as `irealb://`. That would read OFF's single-`=` playlist as one song. To split robustly, take fields in groups of 6. Treat a leftover single field at the end as the playlist name.

IJ maps an `irealbook` song as `title=[0], composer=[1], style=[2], key=[3], music=[5]` (field [4] is the `n`).

## 3. `irealb://` (obfuscated, current export)

### 3.1 Playlist split

```
payload = percentDecode(afterScheme)
parts   = payload.split("===")
if parts.length > 1: playlistName = parts.pop()   // last chunk is the playlist name
songs   = parts
```
- A **single-song** export has no `===` and no playlist name. Example (IJ `strange.html`): `irealb://Strange Times=infojunkie==Afoxe=C==1r34LbKcu7…=Jazz-Medium Swing=100=3`
- A playlist looks like `…song1…===…song2…===Playlist Name`, for example `…==0=0===Jazz 1460`.

### 3.2 Song fields: split on a **single** `=`, giving exactly 10 positional fields

Every one of the roughly 2,240 songs in the corpora had exactly 10 fields:

| idx | Field | Observed values / notes |
|---|---|---|
| 0 | Title | Same "…, The" convention. IJ reverses `X, The`/`X, A` for display. |
| 1 | Composer | `Last First`. IJ swaps the two words back when there are exactly two. |
| 2 | (unused) | Always empty in the corpora. |
| 3 | Style (display label) | Free text, for example `Medium Swing`, `Ballad`, or even `66BPM Ballad KEYS`. |
| 4 | Key | See section 6. |
| 5 | Transpose | Usually empty. Dixieland had `0,3,5,7,10`. Probably the stored soft-transpose in semitones (PIANO and PY call it `transpose`). **Exact semantics unverified.** |
| 6 | Music | `1r34LbKcu7` + obfuscated chord string. |
| 7 | Groove (playback style) | `Group-Name`, for example `Jazz-Medium Swing`, `Pop-Rock 12/8`, `Latin-Brazil: Bossa Electric`. Empty means pick the playback style from the label. |
| 8 | BPM | Integer. `0` means unset (style default). |
| 9 | Repeats (choruses) | Integer. `0` means unset. IJ defaults to 3 when it's 0. Pop 400 mostly uses 1, Dixieland 3. |

Typical tail: `…Z ==0=0` (empty groove, bpm 0, repeats 0) or `…Z =Jazz-Medium Swing=100=3`.

> **Disagreement or heuristic:** PIANO and PY split on `/=+/`, which collapses runs of `=`. They then guess the layout from the part count (7, 8 or 9) and check which part starts with `1r34LbKcu7`. That works, but it is a heuristic. IJ's split on a single `=` with fixed indices matches the IRONSS grammar (title, composer, x1, style, key, x2, tune, x3..x7) and the data. Prefer the fixed indices. IRONSS names the fields after the tune `x3..x7`, but real data only has three of them (groove, bpm, repeats).

## 4. Deobfuscation

### 4.1 Steps

1. Take field 6 and remove the literal 10-character prefix `1r34LbKcu7`. (PIANO splits on the prefix and takes `[1]`.)
2. **Block unscramble:** walk the string in 50-character blocks. Each block is permuted by `obfusc50` **only if at least 2 characters follow it**. Otherwise it and the tail are copied unchanged. Put another way, a final remainder of 51 characters or fewer is never scrambled.
3. **Token substitution**, applied after all blocks and in this order (DAUM/IJ):
   1. `Kcl` → `| x` (bar line plus one-bar repeat)
   2. `LZ` → ` |` (space plus bar line)
   3. `XyQ` → `   ` (3 spaces, meaning 3 empty cells)

`obfusc50` is its own inverse (an involution), so **the same function encodes and decodes**. To encode, apply the reverse substitutions first, then the blocks, then add the prefix.

### 4.2 Exact permutation

The indices are 0-based within the 50-character block. Swap `i` with `49 - i` for:
- `i = 0..4` (the first 5 with the last 5: 0↔49, 1↔48, 2↔47, 3↔46, 4↔45)
- `i = 10..23` (10↔39, 11↔38, … 23↔26)

Untouched positions: 5–9, 24–25, 40–44.
(The source comments say "characters 10-24", but the loop is `for (i = 10; i < 24; i++)`, so the last swapped index is 23. IRONSS writes the same thing 1-based: `for i = 11, 24 do t[i], t[51-i] = …`.)

### 4.3 Pseudocode

```
PREFIX = "1r34LbKcu7"

function obfusc50(b):              // b has length 50
    r = copy of b as char array
    for i in 0..4:   r[i] = b[49-i]; r[49-i] = b[i]
    for i in 10..23: r[i] = b[49-i]; r[49-i] = b[i]
    return join(r)

function unscramble(s):            // s = music field without PREFIX
    out = ""
    while len(s) > 50:
        block = s[0:50]; s = s[50:]
        if len(s) < 2: out += block           // tail too short -> leave plain
        else:          out += obfusc50(block)
    out += s
    return out

function decodeMusic(field6):
    assert field6 startsWith PREFIX
    raw = unscramble(field6[len(PREFIX):])
    return raw.replace("Kcl","| x").replace("LZ"," |").replace("XyQ","   ")  // global replaces, this order
```

**Loop forms are equivalent, not a disagreement.** PIANO, IRONSS and PY use `while len>50 { take 50; if remaining<2 keep plain else scramble }`. DAUM and IJ use `while len>51 { take 50; scramble }` and then append the rest. Both leave any final 50 or 51 characters unscrambled, and both scramble every earlier block.

**Substitution handling differs by implementation (not a format disagreement):**
- DAUM and IJ do the three global replaces above. Use these.
- PIANO does no replaces. Its tokenizer matches the raw forms `XyQ`, `Kcl`, `LZ|`, `LZ` and `r|XyQ` directly.
- PY's `_cleanup_chord_string` is a lossy normaliser for its own measure extraction (`LZ|K`→`|`, `cl`→`x`, `XyQ|,`→space, and it drops `Y`/`Z`). Don't copy it for a faithful parser.

### 4.4 Test vector

See `src/lib/music/music.test.ts` ("decodes an independently encoded vector"): an original progression scrambled by a separate Python implementation.

## 5. Chord-string grammar (after decoding; also the `irealbook://` field 6)

### 5.1 Layout model
- The page is a grid of **16 cells per line, at most 12 lines (192 cells)** (OFF, LRN chart-layout). A chord or a space fills one cell. Barlines, time signatures, rehearsal marks, endings, `Y`, `s`/`l`, `<text>` and similar take no cell.
- Usually 4 cells per bar. The player sets each chord's length by the share of the bar's cells it fills, not by a fixed beat per cell (LRN chart-layout).
- `,` separates chords **without** using a cell. Space separates chords **and** uses a cell.

### 5.2 Tokens

| Token | Meaning | Source(s) |
|---|---|---|
| `\|` | single barline | OFF, all parsers |
| `[` / `]` | opening / closing double barline | OFF |
| `{` / `}` | opening / closing repeat barline | OFF |
| `Z` | final thick double barline | OFF |
| `LZ` | raw (obfuscated) form of ` \|`. Gone after substitution. | DAUM/IJ, IJ doc |
| `T44 T34 T24 T54 T64 T74 T22 T32 T58 T68 T78 T98 T12` | time signatures. `T12` = 12/8. Placed before a barline. | OFF (13 listed) |
| `T38` | 3/8 | **IJ doc + LRN only** (LRN says there are 14 signatures and includes 3/8). Not on OFF and not in the corpora. Likely valid, but unverified on the wire. |
| `*A *B *C *D` | rehearsal marks | OFF |
| `*V` (OFF) / `*v` (data) | Verse | **Disagreement:** OFF writes `*V`. The corpora (16 times), IJ doc and IRONSS (`[ABCDvi]`) all use lowercase `*v`. Accept both and emit `*v`. |
| `*i` | Intro | OFF, data (505 times) |
| `S` | Segno | OFF |
| `Q` | Coda | OFF |
| `f` | Fermata | OFF |
| `U` | END: tells the player where to stop on the last chorus | **Not on OFF.** IJ, PIANO, IRONSS ("???") and LRN edit-a-song ("END" symbol). 165 lines in the corpora. |
| `N1 N2 N3` | 1st/2nd/3rd ending | OFF |
| `N0` | ending with no number text | OFF (7 times in the data) |
| `x` | repeat one bar (%). Usually in the middle of an empty bar, e.g. `\| x \|`. | OFF |
| `Kcl` | raw form of `\| x` | DAUM/IJ |
| `r` | repeat the previous two bars, written across two empty bars, e.g. `\| r\|` (raw `r\|XyQ`) | OFF, PIANO |
| `n` | N.C. Silences harmony and bass for that bar or those beats. | OFF |
| `p` | slash: repeat the preceding chord for a beat, e.g. `\|C7ppF7\|` | OFF |
| `W` | invisible root: prints only the bass, e.g. `W/A` | IJ, PIANO, IRONSS, LRN chord-symbols. Not on OFF. |
| `s` / `l` | small / large (normal) chord size. Stays in effect until the other one appears. | OFF |
| `Y`, `YY`, `YYY` | 1–3 vertical spacers. Goes at the start of a system. | OFF |
| `<text>` | staff text, shown under the chords | OFF |
| `<*NNtext>` | staff text raised by NN = `00` (below) .. `74` (above the system) | OFF |
| `(chord)` | alternate chord: printed small above, never played, transposes with the chart | OFF, LRN |
| `,` | chord divider that takes no cell | OFF |
| space | empty cell / chord divider | OFF |
| `XyQ` | raw form of 3 empty cells | DAUM/IJ |

**Staff text the player understands** (OFF): `<D.C. al Coda>`, `<D.C. al Fine>`, `<D.C. al 1st End.>`, `<D.C. al 2nd End.>`, `<D.C. al 3rd End.>`, `<D.S. al Coda>`, `<D.S. al Fine>`, `<D.S. al 1st End.>`, `<D.S. al 2nd End.>`, `<D.S. al 3rd End.>`, `<Fine>`, and `<Nx>` (repeat count for a `{ }` section, for example `<8x>`, with 2 as the default). Per LRN, `Break` as staff text stops the drums until the next double barline.
> **Spelling variance:** the corpora also contain `<D.C. al 2nd ending>` (9 times) and `<D.C. al 3rd ending>` (7 times), which is not OFF's `End.`. PIANO matches the lowercase string `d.c. al 3rd ending`. To be safe, match case-insensitively and accept both `End.` and `ending`. Free text such as `<Repeat and Fade>` and `<*74Chorus>` also shows up a lot.

### 5.3 Chord syntax

`Root [Quality] [*customText*] [/Bass] [(AlternateChord)]`

- **Roots and bass notes** (OFF): `C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B`. IJ also accepts `Cb`, and its regex is `[A-G][b#]?`.
- **Root placeholders:** `W` (invisible root), and IJ's regex 2 also takes ` ` and `p` with an optional `/bass` or `(alt)`.
- **IJ's regex** (the most complete reference implementation):
  ```
  ^([A-G][b#]?)((?:sus|alt|add|[+\-^\dhob#])*)(\*.+?\*)*(\/[A-G][#b]?)?(\(.*?\))?
  ^([ Wp])()()(\/[A-G][#b]?)?(\(.*?\))?
  ```
  Here `*...*` is custom quality text that is shown verbatim (the corpora contain `Bb*mM7*`, `C*-^*`, `C*7us*`).
- **Official quality list (OFF, in this order, 72 entries):**
  `5, 2, add9, +, o, h, sus, ^, -, ^7, -7, 7, 7sus, h7, o7, ^9, ^13, 6, 69, ^7#11, ^9#11, ^7#5, -6, -69, -^7, -^9, -9, -11, -7b5, h9, -b6, -#5, 9, 7b9, 7#9, 7#11, 7b5, 7#5, 9#11, 9b5, 9#5, 7b13, 7#9#5, 7#9b5, 7#9#11, 7b9#11, 7b9b5, 7b9#5, 7b9#9, 7b9b13, 7alt, 13, 13#11, 13b9, 13#9, 7b9sus, 7susadd3, 9sus, 13sus, 7b13sus, 11, min13, min^11, min^13, maj13#11, maj7b5, maj7#9, min7b6, min9b6, maj(add4), min(add4), 7(add13)`
  - Symbols: `-` minor, `^` maj7 (prints as a triangle), `o` dim, `h` half-dim (prints as ø), `+` aug. Nothing after the root means a major triad.
- **Qualities seen in the corpora** (63 distinct plus a few `*custom*` texts): all are on the OFF list (or the bare major triad) except **`o^7`** (dim-maj7, which LRN does list). There are no `min…`/`maj…`/`(add…)` forms.
- **Disagreements and caveats on qualities:**
  1. The last 11 OFF qualities (`min13` … `7(add13)`) **fail both IJ's and PIANO's chord regexes** (they contain `m i n a j ( )`) and never appear in about 2,240 real songs. Their wire form is **unverified**. Also, `7(add13)` clashes with the `(alternate)` syntax. A parser should accept them, and an emitter should avoid them.
  2. LRN chord-symbols (the in-app picker, 2026) lists qualities that are **not** on OFF: `o^7`, `^7b5`, `-add2`/`-add9`, `sus2`, `sus4`, `7susb9`, `7susb9b13`, `7#9#11`. It also lists the shorthands the editor normalizes on input: `m`/`min`→`-`, `maj7`→`^7`, `dim`→`o`, `m7b5`→`h7`, `aug`→`+`, `7+`/`+7`→`7#5`, and so on. Whether new spellings such as `sus2` or `7susb9` survive export unchanged is unverified. Treat OFF plus the observed list as the safe set.
  3. IJ's doc writes `6/9`, `-6/9`, `ø`, `ø7`, `ø9` and `7add3sus`. The wire spellings (OFF and the corpora) are `69`, `-69`, `h`, `h7`, `h9` and `7susadd3`. Those are display names, so don't emit them.
- **Alternate chord:** `(Db^7/F)`, which follows the same rules as a chord. In IJ it comes after the main chord in the same token, e.g. `Bb7(A7b9)`.
- **Slash or inversion:** `C/E`, `C-7/Bb`.

## 6. Keys (field 4 / irealbook field 4)

- OFF lists 24 keys: `C Db D Eb E F Gb G Ab A Bb B A- Bb- B- C- C#- D- Eb- E- F- F#- G- G#-`.
- The format is root plus `-` for minor (there is no `m`).
- **Seen in the corpora but not on OFF:** `F#` (4 times) and `D#-` (1 time). IJ's converter also maps `Cb C# Ab- A#-` and similar to key signatures. Accept any `[A-G][b#]?-?`.

## 7. Styles

There are **two separate concepts**. Don't conflate them.

### 7.1 Field 3 (and irealbook field 3): style label
This is free text with no closed list. OFF calls it "a short text description … used for sorting", and LRN says it is only a label that doesn't change playback. Values seen, with counts across the corpora:

- **Jazz 1460:** Medium Swing 532, Ballad 280, Up Tempo Swing 165, Medium Up Swing 146, Waltz 93, Bossa Nova 72, Slow Swing 57, Even 8ths 45, Latin 36, Funk 13, Samba 5, Rock Pop 5, Latin-Swing 3, Afro 3, Medium Slow 2, Slow Rock, Even 16ths, Calypso.
- **Pop/Blues/Country/Dixie:** Pop, Rock, Rock Pop, Soul, Pop Ballad, Folk Rock, Rock Ballad, Funk, Blues, RnB, R'n'B, Funk Rock, Folk, Disco, Soul Ballad, Reggae, Rock'n'Roll, Country Ballad, Electro Pop, Tango, Medium Blues, Slow Blues, Fast Blues, Shuffle Blues, Medium Shuffle, Country, Medium Country, Slow Country, Country Waltz, Bluegrass, Hymn, March, Medium Waltz, and others.
- IJ doc's display list: Afoxe, Afro, Baião, Ballad, Bossa Nova, Chacarera, Even 8ths, Funk, Latin, Medium Swing, Medium Up Swing, Pop, Pop Ballad, Reggae, RnB, Rock, Rock Pop, Samba, Samba Funk, Shuffle, Slow Bossa, Slow Swing, Up Tempo Swing, Waltz.

### 7.2 Field 7: groove (actual playback style), written `Group-Name`
- **LRN counts:** 50 built-in styles = Jazz 27 + Latin 8 + Pop 15. The paid packs are Blues 12, Brazilian 11 and Salsa 17, for 90 in total.
- **Observed in the corpora (28):**
  - `Jazz-`: Ballad Even, Ballad Swing, Bossa Nova, Even 8ths, Gypsy Jazz, Latin, Medium Swing, Medium Up Swing, Slow Swing, Swing Two/Four, Up Tempo Swing
  - `Latin-`: Argentina: Tango, Brazil: Bossa Acoustic, Brazil: Bossa Electric, Cuba: Bolero, Cuba: Cha Cha Cha
  - `Pop-`: Bluegrass, Country, Disco, Funk, Reggae, RnB, Rock, Rock 12/8, Shuffle, Slow Rock, Smooth, Soul
- **Full built-in list according to IJ's doc** (its counts add up to 27/8/15 = 50, but it is **not authoritative**):
  - **Jazz:** Afro 12/8, Ballad Double Time Feel, Ballad Even, Ballad Melodic, Ballad Swing, Blue Note, Bossa Nova, Doo Doo Cats, Double Time Swing, Even 8ths, Even 8ths Open, Even 16ths, Guitar Trio, Gypsy Jazz, Latin, Latin/Swing, Long Notes, Medium Swing, Medium Up Swing, Medium Up Swing 2, New Orleans Swing, Second Line, Slow Swing, Swing Two/Four, Trad Jazz, Up Tempo Swing, Up Tempo Swing 2
  - **Latin:** Argentina: Tango, Brazil: Bossa Acoustic, Brazil: Bossa Electric, Brazil: Samba, Cuba: Bolero, Cuba: Cha Cha Cha, Cuba: Son Montuno 2-3, Cuba: Son Montuno 3-2
  - **Pop:** Bluegrass, Country, Disco, Funk, Glam Funk, House, Reggae, RnB, Rock, Rock 12/8, Shuffle, Slow Rock, Smooth, Soul, Virtual Funk
  - **Discrepancy:** LRN backing-track-styles names a section-switching Jazz style "**Bossa/Swing**", which is missing from IJ's list. The current in-app list may have changed. Also, the official homepage mentions "Afro 12/8", "Guitar Trio" and "Salsa".
- **Pack styles** (official /in-apps page, display names):
  - **Blues:** Stax, Chicago Shuffle, Texas Rock, Gospel, Lucille, Muddy, Nola, Shout, Funky, Flat Tire, Slo-Mo, Mo-Slo
  - **Salsa:** Guaracha, Mambo, Son Montuno 2-3, Son Montuno 3-2, Timba, Songo, Cha-Cha-Chá, Bolero, Danzón, Guajira, Comparsa, Mozambique, Rumba Guaguancó, Afro 6/8, Merengue, Bomba, Plena
  - **Brazilian:** Samba, Bossa Nova, Baião, Partido Alto, Maracatu, Afoxé, Bossa Ballad, Bossa Cha, Samba Brush, Samba Fast, Samba Percussion
  - Their `Group-Name` wire strings were **not observed**, so don't guess them.
- **Playback behaviour worth copying** (LRN): the four plain swing styles choose patterns by tempo (under 100: Slow, 100–139: Medium, 140–219: Medium Up, 220 and up: Up Tempo). The section-switching styles (Latin/Swing, Bossa/Swing, Swing Two/Four) take feel 1 for `*A` and feel 2 for `*B/*C/*D`, but alternate only on the first and last chorus. Ballad Double Time Feel doubles up on the inner choruses. Drum fills fall before double, repeat and final barlines, never before single ones.

## 8. Summary of discrepancies

1. `irealb://` and the obfuscation are not documented officially anywhere. Everything about them is community reverse-engineering, confirmed only by decoding real data.
2. `irealbook://` playlists: OFF chains songs with a single `=`, while IJ splits on `===`.
3. `*V` (OFF) vs `*v` (data, IRONSS, IJ).
4. `U` (END), `W` (invisible root) and `o^7` are not on OFF but are used in practice.
5. `T38`: only LRN and IJ doc mention it.
6. Keys: `F#` and `D#-` are used in practice but missing from OFF's list.
7. The 11 `min/maj/(add)` qualities on OFF don't parse in the open-source parsers and were never observed.
8. `D.C. al 2nd ending` vs `D.C. al 2nd End.`.
9. Field-splitting strategy: `/=+/` heuristic (PIANO, PY) vs fixed 10 fields on a single `=` (IJ, IRONSS). The data supports fixed fields.
10. Source comment "chars 10-24" vs the code, which swaps 10..23.
