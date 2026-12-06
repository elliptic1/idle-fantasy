import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Sea-monster battle: G Dorian in a fast 6/8 (two dotted-quarter beats).
// The leitmotif is re-barred in compound meter (q e | e e e | q. e q) and its
// neighbour note is the Dorian E natural. B pivots to C Dorian (v in G = ii
// in C), inverts the motif low, and answers it call-and-response style;
// a borrowed V7 (D7) and dominant preparation bring each return home, and
// the last A lifts a whole tone. Timpani roll the fills.
const six8 = [2, 1, 1, 1, 1, 3, 1, 2];

const theme: ThemeDef = {
  id: 'seaBattle',
  title: 'Leviathan Waters (Sea Battle)',
  tonic: 'G',
  mode: 'dorian',
  bpm: 300,
  meter: { beats: 6, unit: 8, steps: 2, groups: [3, 3] },
  verb: 0.2,
  echo: 0.12,
  mood: 'Spray and thunder: a rolling 6/8 fight on deck',
  motif: 'Re-barred in 6/8 compound meter with the Dorian 6th; inverted low in C Dorian with a call-and-response answer (B); arpeggiated head in the whirlpool interlude (C).',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.8, pan: 0.12, octave: 5, alt: 'brass' },
    { role: 'counter', inst: 'reed', vol: 0.5, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'strings', vol: 0.65, voices: 3, octave: 4 },
    { role: 'bass', inst: 'fmbass', vol: 0.8 },
    { role: 'arp', inst: 'pulse12', vol: 0.28, pan: -0.4, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.6 },
    { role: 'drums', inst: 'tri', vol: 0.4, layer: 1 },
    { role: 'perc', inst: 'tri', vol: 0.35, layer: 2, id: 'swell', octave: 3, pan: 0.25 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i | IV | IV | v i | III | VII | IV V7 | i',
      lead: hero({ rhythm: six8, unit: 2, tail: 0 }) + ' | 6:4 5:2 4:4 3:2 | 2:6 1:6 | ' +
        hero({ rhythm: six8, unit: 2, tail: 0, start: 2 }) + ' | 5:4 4:2 3:4 2:2 | 1:12',
      counter: 'guide',
      bass: 'R:4 5:2 8:4 5:2',
      arp: '0:2 1:2 2:2 1^:2 2:2 1:2',
      drums: 'k.h.h.s.h.h.',
      fill: 'T.T.T.s.ssss',
      drumsHi: 'h.hhh.h.hhh.',
      extra: { swell: '1:6 5,:6' },
    },
    B: {
      tonic: 'C',
      mode: 'dorian',
      bars: 8,
      chords: 'i | v | IV | i | v | ii | IV VII | i',
      lead: hero({ rhythm: six8, unit: 2, tail: 0, invert: true, start: -7 }) + ' | r:12 | r:12 | ' +
        hero({ rhythm: six8, unit: 2, tail: 0, start: -3 }) + ' | 5:4 4:2 3:4 2:2 | 2:12',
      counter: "r:12 | r:12 | 5:4 6:2 7:4 1':2 | 1':6 5:6 | r:12 | r:12 | r:12 | r:12",
      bass: 'R:6 5:6',
      arp: '0:2 2:2 1^:2 2:2 0^:2 2:2',
      drums: 'k...h.s...h.',
      fill: 'T.T.T.TTTTTT',
      drumsHi: 'hhhhhhhhhhhh',
      extra: { swell: '1:12' },
    },
    C: {
      bars: 4,
      chords: 'i | bVI | IV | V7',
      lead: "1:2 5:2 4:2 1:2 5:2 4:2 | b6:2 3:2 1:2 b6:2 3:2 1:2 | 4:2 6:2 1':2 4:2 6:2 1':2 | 5:2 #7,:2 2:2 4:2 5:4",
      bass: 'R:12',
      pad: 'hold',
      drums: 'T.....T.T.T.',
      fill: 'TTTTTTs.s.ss',
      drumsHi: 'h.h.h.h.h.h.',
      extra: { swell: '1:12' },
    },
  },
  form: 'A A:thirds B A:prep,swap,orn C B:canon,swap A:up2,prep,sixths',
};
export default theme;
