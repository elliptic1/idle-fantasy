import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Ports: a C major hornpipe with dotted rhythms. The leitmotif sails out in
// C Ionian and is answered in Mixolydian (Bb, bVII–I cadences). B modulates
// to F (pivot: the closing C chord is I in C = V in F) and steers home on
// V7/V (G7). C is a running hornpipe in C Mixolydian (a parallel-mode
// shift) with the motif in diminution. Ship's-bell chimes and wood blocks
// in the kit. The last A lifts a whole tone with dominant preparation.
const DOT = [4, 3, 1, 3, 5, 3, 1, 4];
const theme: ThemeDef = {
  id: 'port',
  title: 'Harbour Town',
  tonic: 'C',
  mode: 'ionian',
  bpm: 104,
  meter: { beats: 4, unit: 4, steps: 4 },
  verb: 0.2,
  echo: 0.14,
  mood: 'Salty and cheerful: a dockside hornpipe with ship bells',
  motif: 'Dotted hornpipe rhythm in C Ionian, answered by a Mixolydian (b7) phrase (A); inverted in F (B); diminution in sixteenths in C Mixolydian (C).',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.8, pan: 0.12, octave: 5, alt: 'flute' },
    { role: 'counter', inst: 'reed', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'pad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'arp', inst: 'marimba', vol: 0.35, pan: -0.35, octave: 5 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'squarebass', vol: 0.3, layer: 2, id: 'tug', octave: 2 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'I | V | IV bVII | I | V | V/V | V7 bVII | I',
      lead: hero({ rhythm: DOT, tail: 8 }) + ' | 6:3 5:1 6:4 b7:3 6:1 4:4 | 3:3 2:1 1:4 r:8 | ' +
        hero({ rhythm: DOT, tail: 8, start: 4 }) + ' | 4:3 3:1 2:3 1:1 b7,:4 2:4 | 1:8 r:8',
      counter: 'guide',
      bass: 'R:4 .:4 5:4 .:4',
      pad: '.:4 x:3 .:1 .:4 x:3 .:1',
      drums: 'k...s...k..ks...k...s...k..ks.j.',
      fill: 'k.s.s.s.ssssssss',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { tug: '1:4 r:4 5:4 r:4' },
    },
    B: {
      tonic: 'F',
      bars: 8,
      chords: 'I | IV | bVII | I | vi | V/V | ii V | V7/V',
      lead: hero({ rhythm: DOT, tail: 8, invert: true }) + ' | 5:3 6:1 b7:4 6:3 5:1 4:4 | 3:3 2:1 1:4 r:8 | ' +
        hero({ rhythm: DOT, tail: 8, invert: true, start: 2 }) + ' | 4:3 3:1 2:4 5:3 4:1 3:4 | 2:4 #4:4 6:4 r:4',
      counter: 'canon:8:-7',
      bass: 'R:4 .:4 5:4 .:4',
      pad: '.:4 x:3 .:1 .:4 x:3 .:1',
      arp: '0:2 1:2 2:2 1:2 0^:2 2:2 1:2 2:2',
      drums: 'k...n...k..kn...k...n...k..kn.j.',
      fill: 'k.s.s.s.ssssssss',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { tug: '1:4 r:4 5:4 r:4' },
    },
    C: {
      mode: 'mixolydian',
      bars: 8,
      chords: 'I | VII | IV | I | IV | I | VII | V',
      lead: hero() + ' | ' + hero({ start: 6 }) + ' | ' + hero({ start: 3 }) + ' | 3:4 2:4 1:8 | ' +
        hero({ invert: true }) + ' | ' + hero({ invert: true, start: 4 }) + ' | 7:4 6:4 5:8 | 2:8 r:8',
      counter: 'r:16 | r:16 | r:16 | 5,:4 6,:4 7,:8 | r:16 | r:16 | 5:4 4:4 3:8 | 7,:8 r:8',
      bass: 'R:2 .:2 8:2 .:2 5:2 .:2 8:2 .:2',
      pad: 'hold',
      arp: '0 1 2 1 0^ 2 1 2 0 1 2 1 0^ 2 1 2',
      drums: 'k.h.s.h.k.hks.hh',
      fill: 'k.s.s.s.ssssssss',
      drumsHi: 'n.n.n.n.n.n.n.nn',
      extra: { tug: '1:2 r:2 1:2 r:2 5:2 r:2 5:2 r:2' },
    },
  },
  form: 'A B A:thirds,swap C A:orn B:sixths A:up2,prep,orn,thirds',
};
export default theme;
