// The bundled library. Every chart here is original practice material written for Shedwell
// (generic forms and drills: blues, rhythm-changes-style AABA, ii-V-I cycles, modal vamps).
// No published tune, title or melody is used.

import { parseChartText } from '../music/chartText';
import type { Song } from '../music/song';
import { transposeToKey } from '../music/transpose';

const BLUES_F = `Style: medium-swing
Tempo: 132
Key: F
Tags: blues, drill, 12 keys
[A] |: F7 | Bb7 | F7 | Cm7 F7 |
Bb7 | Bdim7 | F7 | Am7 D7b9 |
Gm7 | C7 | F7 D7b9 | Gm7 C7 :|`;

const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const CHARTS: string[] = [
  `Title: Minor Blues Drill
Style: medium-swing
Key: C-
Tempo: 150
Tags: blues, minor, drill
[A] |: Cm7 | Cm7 | Cm7 | Cm7 |
Fm7 | Fm7 | Cm7 | Cm7 |
Abmaj7 | G7alt | Cm7 | Dm7b5 G7alt :|`,

  `Title: Changes Workout
Style: up-tempo-swing
Key: Bb
Tempo: 210
Tags: rhythm changes, drill, aaba
[A] |: Bbmaj7 Gm7 | Cm7 F7 | Dm7 G7 | Cm7 F7 |
Fm7 Bb7 | Ebmaj7 Ab7 | 1. Dm7 G7 | Cm7 F7 :| 2. Cm7 F7 | Bb6 ||
[B] D7 | D7 | G7 | G7 |
C7 | C7 | F7 | F7 ||
[A] Bbmaj7 Gm7 | Cm7 F7 | Dm7 G7 | Cm7 F7 |
Fm7 Bb7 | Ebmaj7 Ab7 | Cm7 F7 | Bb6 |]`,

  `Title: ii–V–I Around the Cycle
Style: medium-swing
Key: C
Tempo: 120
Tags: ii-v-i, drill, 12 keys
[A] Dm7 | G7 | Cmaj7 | Cmaj7 |
Gm7 | C7 | Fmaj7 | Fmaj7 |
Cm7 | F7 | Bbmaj7 | Bbmaj7 |
Fm7 | Bb7 | Ebmaj7 | Ebmaj7 |
[B] Bbm7 | Eb7 | Abmaj7 | Abmaj7 |
Ebm7 | Ab7 | Dbmaj7 | Dbmaj7 |
Abm7 | Db7 | Gbmaj7 | Gbmaj7 |
C#m7 | F#7 | Bmaj7 | Bmaj7 |
[C] F#m7 | B7 | Emaj7 | Emaj7 |
Bm7 | E7 | Amaj7 | Amaj7 |
Em7 | A7 | Dmaj7 | Dmaj7 |
Am7 | D7 | Gmaj7 | Gmaj7 |]`,

  `Title: Minor ii–V–i Cycle
Style: bossa-nova
Key: C-
Tempo: 132
Tags: ii-v-i, minor, drill, 12 keys
[A] Dm7b5 | G7b9 | Cm6 | Cm6 |
Gm7b5 | C7b9 | Fm6 | Fm6 |
Cm7b5 | F7b9 | Bbm6 | Bbm6 |
Fm7b5 | Bb7b9 | Ebm6 | Ebm6 |
[B] Bbm7b5 | Eb7b9 | Abm6 | Abm6 |
Ebm7b5 | Ab7b9 | C#m6 | C#m6 |
G#m7b5 | C#7b9 | F#m6 | F#m6 |
C#m7b5 | F#7b9 | Bm6 | Bm6 |
[C] F#m7b5 | B7b9 | Em6 | Em6 |
Bm7b5 | E7b9 | Am6 | Am6 |
Em7b5 | A7b9 | Dm6 | Dm6 |
Am7b5 | D7b9 | Gm6 | Gm6 |]`,

  `Title: Quick ii–V Ladder
Style: medium-swing
Key: C
Tempo: 140
Tags: ii-v-i, drill
[A] |: Dm7 G7 | Cmaj7 | Cm7 F7 | Bbmaj7 |
Bbm7 Eb7 | Abmaj7 | Abm7 Db7 | Gbmaj7 |
F#m7 B7 | Emaj7 | Em7 A7 | Dmaj7 |
Ebm7 Ab7 | Dm7 G7 | Cmaj7 | Em7b5 A7b9 :|`,

  `Title: Turnaround Lab
Style: medium-swing
Key: F
Tempo: 150
Tags: turnarounds, drill
[A] |: Fmaj7 D7b9 | Gm7 C7 | Fmaj7 D7b9 | Gm7 C7 |
Am7 Abdim7 | Gm7 C7 | Fmaj7 Ab7 | Gm7 Gb7 |
Fmaj7 Abmaj7 | Dbmaj7 Gbmaj7 | Am7 D7#9 | Gm7 C7alt :|`,

  `Title: Dorian Room
Style: medium-swing
Key: A-
Tempo: 168
Tags: modal, vamp
[A] |: Am7 | Am7 | Am7 | Am7 |
Am7 | Am7 | Am7 | Am7 ||
[B] Bbmaj7#11 | Bbmaj7#11 | Bbmaj7#11 | Bbmaj7#11 |
Am7 | Am7 | Am7 | Bm7b5 E7alt :|`,

  `Title: Lydian Lift
Style: even-8ths
Key: F
Tempo: 104
Tags: modal, vamp, lydian
[A] |: Fmaj7#11 | G/F | Fmaj7#11 | G/F |
Dbmaj7#11 | Eb/Db | Dbmaj7#11 | C7sus4 :|`,

  `Title: Sus Garden
Style: even-8ths
Key: G
Tempo: 96
Tags: modal, vamp, sus
[A] |: G7sus4 | G7sus4 | F7sus4 | F7sus4 |
Eb7sus4 | Eb7sus4 | Ab7sus4 | D7sus4 :|`,

  `Title: Pocket Change
Style: funk
Key: E
Tempo: 98
Tags: funk, vamp
[A] |: E7#9 | E7#9 | E7#9 | E7#9 |
A9 | A9 | E7#9 | E7#9 |
B7#9 | A13 | E7#9 | B7#9 :|`,

  `Title: Sea Glass
Style: bossa-nova
Key: C
Tempo: 132
Tags: bossa, latin
[A] |: Cmaj7 | Cmaj7 | D7#11 | D7#11 |
Dm7 | G7b9 | Em7 A7b9 | Dm7 G7 |
1. Cmaj7 | Bbmaj7 | Ebmaj7 | Dm7 G7 :| 2. Fmaj7 | Fm6 | Cmaj7 | Cmaj7 |]`,

  `Title: Quiet Hours
Style: ballad
Key: Eb
Tempo: 62
Tags: ballad
[A] Ebmaj7 | Cm7 F7 | Fm7 Bb7 | Gm7 C7b9 |
Fm7 | Bb7sus4 Bb7 | Ebmaj7 Abmaj7 | Gm7b5 C7b9 ||
[B] Fm7 | E7#11 | Ebmaj7/G | Gbdim7 |
Fm7 | Bb7b9 | Eb6 | Eb6 |]`,

  `Title: Turning Leaves
Style: jazz-waltz
Key: F
Tempo: 160
Time: 3/4
Tags: waltz
[A] |: Fmaj7 | Gm7 | Am7 | D7b9 |
Gm7 | C7 | Fmaj7 | Em7b5 A7b9 |
Dm7 | G7 | Gm7 | C7 |
1. Am7 | D7 | Gm7 | C7 :| 2. Gm7 | C7 | Fmaj7 | Fmaj7 |]`,

  `Title: Cidade Nova
Style: latin-samba
Key: D-
Tempo: 196
Tags: samba, latin, minor
[A] |: Dm7 | Dm7 | Em7b5 | A7b9 |
Dm7 | Dm7 | Gm7 | C7 |
Fmaj7 | Bbmaj7 | Em7b5 | A7b9 |
Dm7 | Bb7 | Em7b5 | A7alt :|`,

  `Title: Open Road
Style: even-8ths
Key: D
Tempo: 112
Tags: even 8ths, pop
[A] |: D | G/D | D | A/C# |
Bm7 | G | Em7 | A7sus4 A7 :|
[B] G | A | F#m7 | Bm7 |
Em7 | A7 | D | D |]`,

  `Title: Form Map (D.S. al Coda)
Style: medium-swing
Key: G
Tempo: 140
Tags: form, demo
[Intro] Gmaj7 | Em7 | Am7 | D7 ||
[A] @segno Gmaj7 | B7 | Em7 | A7 |
Am7 | D7 | @coda Gmaj7 | Am7 D7 ||
[B] Cmaj7 | Cm7 F7 | Bm7 E7 | Am7 "D.S. al Coda" D7 ||
[Coda] @coda Gmaj7 Bb7 | Ebmaj7 Ab7 | Gmaj7 | Gmaj7 @fermata |]`,
];

export const SEED_VERSION = 1;

export function seedSongs(): Song[] {
  const now = Date.now();
  const out: Song[] = [];
  const blues = parseChartText(BLUES_F).song;
  for (const k of KEYS) {
    const s = transposeToKey(blues, k);
    out.push({ ...s, id: `seed-blues-${k}`, title: `Twelve-Bar Drill in ${k.replace('b', '♭')}`, source: 'seed', created: now, updated: now });
  }
  for (const text of CHARTS) {
    const s = parseChartText(text).song;
    const id = 'seed-' + s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    out.push({ ...s, id, composer: 'Shedwell', source: 'seed', created: now, updated: now });
  }
  for (const s of out) if (!s.composer) s.composer = 'Shedwell';
  return out;
}

export const SEED_PLAYLISTS = [
  { id: 'pl-blues-12', name: 'Blues in all 12 keys', songIds: KEYS.map((k) => `seed-blues-${k}`) },
  { id: 'pl-drills', name: 'Harmony drills', songIds: ['seed-ii-v-i-around-the-cycle', 'seed-minor-ii-v-i-cycle', 'seed-quick-ii-v-ladder', 'seed-turnaround-lab', 'seed-changes-workout'] },
];
