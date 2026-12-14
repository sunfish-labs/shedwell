// MusicXML 4.0 lead sheet: chord symbols (<harmony>) over slash-rest measures, with the form
// (repeats, endings, segno/coda, rehearsal marks, meter changes).
import { family, parseChord, qualityText, type Chord } from '../music/chord';
import { keySignature, parseKey, parseNote } from '../music/notes';
import { beatsOf, meters, type Song } from '../music/song';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function kind(c: Chord): string {
  const q = c.q;
  const f = family(q);
  if (q.third === 'none') return 'power';
  if (f === 'hdim') return 'half-diminished';
  if (f === 'dim') return q.seventh === 'd7' ? 'diminished-seventh' : 'diminished';
  if (f === 'minmaj') return 'major-minor';
  if (q.seventh === '6') return f === 'min' ? 'minor-sixth' : 'major-sixth';
  if (f === 'sus') return q.third === 'sus2' ? 'suspended-second' : 'suspended-fourth';
  if (f === 'aug') return q.seventh === 'b7' ? 'augmented-seventh' : 'augmented';
  const ext = q.ext;
  if (f === 'dom') return ext === 13 ? 'dominant-13th' : ext === 11 ? 'dominant-11th' : ext === 9 ? 'dominant-ninth' : 'dominant';
  if (f === 'min') return !q.seventh ? 'minor' : ext === 13 ? 'minor-13th' : ext === 11 ? 'minor-11th' : ext === 9 ? 'minor-ninth' : 'minor-seventh';
  return !q.seventh ? 'major' : ext === 13 ? 'major-13th' : ext === 11 ? 'major-11th' : ext === 9 ? 'major-ninth' : 'major-seventh';
}

function step(name: string): string {
  const n = parseNote(name)!;
  const alter = n.acc ? `<root-alter>${n.acc}</root-alter>` : '';
  return `<root-step>${name[0]}</root-step>${alter}`;
}

function harmony(sym: string, offset: number): string {
  const c = parseChord(sym);
  if (!c) return '';
  const degrees = c.q.tensions
    .map((t) => {
      const m = /^(b|#)?(\d+)$/.exec(t.replace('add', ''));
      if (!m) return '';
      const alter = m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0;
      return `<degree><degree-value>${m[2]}</degree-value><degree-alter>${alter}</degree-alter><degree-type>add</degree-type></degree>`;
    })
    .join('');
  const fifth = c.q.fifth !== 'P' && !['half-diminished', 'diminished', 'diminished-seventh', 'augmented', 'augmented-seventh'].includes(kind(c))
    ? `<degree><degree-value>5</degree-value><degree-alter>${c.q.fifth === 'b' ? -1 : 1}</degree-alter><degree-type>alter</degree-type></degree>`
    : '';
  const bass = c.bass ? `<bass>${step(c.bass).replace(/root-/g, 'bass-')}</bass>` : '';
  const off = offset ? `<offset>${offset}</offset>` : '';
  return `<harmony print-frame="no"><root>${step(c.root)}</root><kind text="${esc(qualityText(c.q))}">${kind(c)}</kind>${bass}${degrees}${fifth}${off}</harmony>`;
}

export function toMusicXml(song: Song): string {
  const DIV = 1; // divisions per quarter note: chords sit on beats
  const ms = meters(song);
  const fifths = keySignature(parseKey(song.key));
  const mode = parseKey(song.key).minor ? 'minor' : 'major';
  const out: string[] = [];
  song.measures.forEach((m, i) => {
    const [num, den] = ms[i].split('/').map(Number);
    const beats = beatsOf(ms[i]);
    const beatDiv = (DIV * 4) / (den || 4); // divisions per beat
    const parts: string[] = [];
    const prevMeter = i > 0 ? ms[i - 1] : null;
    if (i === 0 || prevMeter !== ms[i]) {
      const attrs = i === 0 ? `<divisions>${DIV}</divisions><key><fifths>${fifths}</fifths><mode>${mode}</mode></key>` : '';
      parts.push(`<attributes>${attrs}<time><beats>${num}</beats><beat-type>${den}</beat-type></time>${i === 0 ? '<clef><sign>G</sign><line>2</line></clef>' : ''}</attributes>`);
    }
    const left: string[] = [];
    if (m.barStart === '|:') left.push('<repeat direction="forward"/>');
    if (m.ending) left.push(`<ending number="${m.ending}" type="start">${m.ending}.</ending>`);
    if (left.length || m.barStart === '||') parts.unshift(`<barline location="left">${m.barStart === '||' ? '<bar-style>light-light</bar-style>' : m.barStart === '|:' ? '<bar-style>heavy-light</bar-style>' : ''}${left.join('')}</barline>`);
    const dirs: string[] = [];
    if (m.section) dirs.push(`<direction placement="above"><direction-type><rehearsal>${esc(m.section)}</rehearsal></direction-type></direction>`);
    if (m.segno) dirs.push('<direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>');
    if (m.coda) dirs.push('<direction placement="above"><direction-type><coda/></direction-type></direction>');
    if (m.text) dirs.push(`<direction placement="below"><direction-type><words>${esc(m.text)}</words></direction-type></direction>`);
    parts.push(...dirs);
    // chords and the rests that carry their positions
    const starts = m.simile ? [] : m.chords.map((c, k) => (c ? k : -1)).filter((k) => k >= 0);
    if (m.nc) parts.push(`<harmony print-frame="no"><root><root-step>C</root-step></root><kind text="N.C.">none</kind></harmony>`);
    if (!starts.length || starts[0] !== 0) starts.unshift(0);
    starts.forEach((k, j) => {
      const sym = m.simile ? null : m.chords[k];
      if (sym) parts.push(harmony(sym, 0));
      const end = starts[j + 1] ?? beats;
      parts.push(`<note><rest/><duration>${(end - k) * beatDiv}</duration><voice>1</voice></note>`);
    });
    const right: string[] = [];
    const nextEnding = song.measures[i + 1]?.ending;
    const endingOpen = (() => {
      for (let k = i; k >= 0; k--) {
        if (song.measures[k].ending) return song.measures[k].ending;
        if (k < i && (song.measures[k].barEnd || song.measures[k].section)) return 0;
      }
      return 0;
    })();
    if (endingOpen && (m.barEnd || nextEnding || i === song.measures.length - 1))
      right.push(`<ending number="${endingOpen}" type="${m.barEnd === ':|' ? 'stop' : 'discontinue'}"/>`);
    if (m.barEnd === ':|') right.push('<repeat direction="backward"/>');
    const style = m.barEnd === '|]' || (i === song.measures.length - 1 && !m.barEnd) ? 'light-heavy' : m.barEnd === ':|' ? 'light-heavy' : m.barEnd === '||' ? 'light-light' : '';
    if (m.fermata) right.unshift('<fermata type="upright"/>');
    if (style || right.length) parts.push(`<barline location="right">${style ? `<bar-style>${style}</bar-style>` : ''}${right.join('')}</barline>`);
    out.push(`<measure number="${i + 1}">${parts.join('')}</measure>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><work><work-title>${esc(song.title)}</work-title></work><identification>${song.composer ? `<creator type="composer">${esc(song.composer)}</creator>` : ''}<encoding><software>Shedwell</software></encoding></identification><part-list><score-part id="P1"><part-name>Lead sheet</part-name></score-part></part-list><part id="P1">
${out.join('\n')}
</part></score-partwise>
`;
}
