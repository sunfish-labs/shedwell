// Standard MIDI File (type 1) of the generated performance: piano, bass and drums on separate tracks.
import { arrangeChorus, countIn, newState, type NoteEvent } from '../audio/arranger';
import { chorusInfo, chorusOrder, totalChoruses, type PlaySettings } from '../audio/player';
import { getStyle } from '../audio/styles';
import { beatsOf, type Song } from '../music/song';
import { transposeSong } from '../music/transpose';

const PPQ = 480;

export interface Performance {
  events: (NoteEvent & { beat: number })[]; // beat = absolute beat from the start
  tempos: { beat: number; bpm: number }[];
  beatsPerBar: number;
  length: number;
}

export function renderPerformance(song: Song, s: PlaySettings, seed = 1): Performance {
  const total = Math.min(totalChoruses(s), s.allKeys ? 12 : s.choruses > 0 ? s.choruses : 3);
  const state = newState(seed);
  const events: Performance['events'] = [];
  const tempos: Performance['tempos'] = [];
  const beatsPerBar = beatsOf(song.timeSig);
  let at = 0;
  if (s.countInBars > 0) {
    tempos.push({ beat: 0, bpm: chorusInfo(s, 0).tempo });
    for (const e of countIn(s.countInBars, beatsPerBar)) events.push({ ...e, beat: e.t });
    at = s.countInBars * beatsPerBar;
  }
  for (let i = 0; i < total; i++) {
    const info = chorusInfo(s, i);
    tempos.push({ beat: at, bpm: info.tempo });
    const arr = arrangeChorus(
      { song: transposeSong(song, info.semis), order: chorusOrder(song, s, i, total), style: getStyle(s.style), tempo: info.tempo, chorus: i, final: i === total - 1, swingAdjust: s.swingAdjust },
      state,
    );
    for (const e of arr.events) events.push({ ...e, beat: at + e.t });
    at += arr.length;
  }
  return { events, tempos, beatsPerBar, length: at };
}

function vlq(n: number): number[] {
  const out = [n & 0x7f];
  while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80);
  return out;
}

function track(events: { tick: number; data: number[] }[]): number[] {
  events.sort((a, b) => a.tick - b.tick || (a.data[0] & 0xf0) - (b.data[0] & 0xf0)); // note-offs (0x80) first at equal ticks
  const body: number[] = [];
  let last = 0;
  for (const e of events) {
    body.push(...vlq(Math.max(0, e.tick - last)), ...e.data);
    last = Math.max(last, e.tick);
  }
  body.push(0, 0xff, 0x2f, 0);
  const len = body.length;
  return [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...body];
}

const text = (type: number, s: string) => {
  const b = [...new TextEncoder().encode(s)];
  return [0xff, type, ...vlq(b.length), ...b];
};

export function toMidi(song: Song, perf: Performance): Uint8Array {
  const tick = (beat: number) => Math.round(beat * PPQ);
  const meta: { tick: number; data: number[] }[] = [{ tick: 0, data: text(0x03, song.title) }];
  const [num, den] = song.timeSig.split('/').map(Number);
  meta.push({ tick: 0, data: [0xff, 0x58, 4, num || 4, Math.log2(den || 4), 24, 8] });
  for (const t of perf.tempos) {
    const us = Math.round(60_000_000 / t.bpm);
    meta.push({ tick: tick(t.beat), data: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] });
  }
  const parts: [string, number, number | null, 'piano' | 'bass' | 'drums'][] = [
    ['Piano', 0, 0, 'piano'],
    ['Bass', 1, 32, 'bass'],
    ['Drums', 9, null, 'drums'],
  ];
  const tracks = [track(meta)];
  for (const [name, ch, program, inst] of parts) {
    const evs: { tick: number; data: number[] }[] = [{ tick: 0, data: text(0x03, name) }];
    if (program !== null) evs.push({ tick: 0, data: [0xc0 | ch, program] });
    for (const e of perf.events) {
      if (e.inst !== inst) continue;
      const v = Math.max(1, Math.min(127, Math.round(e.vel * 110)));
      const on = tick(e.beat);
      evs.push({ tick: on, data: [0x90 | ch, e.note, v] });
      evs.push({ tick: Math.max(on + 1, tick(e.beat + e.dur)), data: [0x80 | ch, e.note, 0] });
    }
    tracks.push(track(evs));
  }
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, (PPQ >> 8) & 255, PPQ & 255];
  return new Uint8Array([...header, ...tracks.flat()]);
}
