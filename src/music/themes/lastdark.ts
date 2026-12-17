import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// The Last Dark (Lv 55-60, the far side of the world where the journey ends): G Locrian, the
// darkest mode. Its tonic chord is diminished (G-Bb-Db), so it never comes to rest. B steps up
// to G Phrygian, where the leitmotif sounds whole but shadowed; C marches in G harmonic minor
// through augmented sixths (Ger6, It6) to a dominant that never resolves to anything bright.
const theme: ThemeDef = {
  id: 'lastdark',
  title: 'The Last Dark',
  tonic: 'G',
  mode: 'locrian',
  bpm: 66,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.4,
  echo: 0.26,
  mood: 'Ominous and still: the last road, under a sky with no colour',
  motif: 'Diminished outline instead of the rising fifth (A); the true leitmotif heard once, in Phrygian (B).',
  channels: [
    { role: 'lead', inst: 'brass', vol: 0.6, pan: 0.1, octave: 4, alt: 'strings' },
    { role: 'counter', inst: 'choir', vol: 0.45, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'organ', vol: 0.45, voices: 3, octave: 3 },
    { role: 'bass', inst: 'subbass', vol: 0.9 },
    { role: 'arp', inst: 'bell', vol: 0.22, pan: -0.4, octave: 4 },
    { role: 'drone', inst: 'drone', vol: 0.55, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'pulse12', vol: 0.2, layer: 2, id: 'pulse', octave: 3, pan: 0.3 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i° | II | i° | vii | VI | II | iv V | i°',
      lead: "1:4 3:2 5:2 | 2:6 1:2 | 5:4 4:2 3:2 | 2:4 7,:4 | 6:4 1':2 3':2 | 2':6 1':2 | 4:2 6:2 5:2 2:2 | 1:8",
      counter: 'guide',
      drone: '1:8',
      bass: 'R:8',
      pad: 'x:8',
      arp: '0:4 2:4',
      drums: 'T.......g.......',
      fill: 'T...T.TT',
      drumsHi: 'k...k...',
      extra: { pulse: '1:2 b2:2 1:2 b2:2' },
    },
    B: {
      mode: 'phrygian',
      bars: 8,
      chords: 'i | VI | II | i | iv | II | VII V | i',
      lead: hero() + " | 4:2 3:2 2:4 | 1:6 r:2 | 4:2 6:2 1':4 | 2':4 1':2 6:2 | 7:4 5:4 | 1:8",
      counter: 'thirds',
      drone: '1:8',
      bass: 'R:4 5:4',
      pad: 'x:4 x:4',
      arp: '0:2 1:2 2:2 1:2',
      drums: 'T.......w.......',
      fill: 'T.T.TTTT',
      drumsHi: 'k...k.k.',
      extra: { pulse: '1:4 5:4' },
    },
    C: {
      mode: 'harmonicMinor',
      bars: 8,
      chords: 'i | iv | Ger6 | V | i | VI | It6 | V',
      lead: "1:6 3:2 | 4:4 6:4 | 6:4 #4:4 | 5:8 | 5:4 3:4 | 6:4 1':4 | 6:4 #4:4 | 5:4 7:4",
      counter: 'sixths',
      drone: '1:8',
      bass: 'R:4 R:4',
      pad: 'x:4 x:4',
      arp: '0:2 1:2 2:2 1:2',
      drums: 'T...T...T.T.T...',
      fill: 'TTTTTTTT',
      drumsHi: 'k.k.k.k.',
      extra: { pulse: '1:2 1:2 b2:2 1:2' },
    },
  },
  form: 'A B A:thirds C B:swap A:canon,oct',
};
export default theme;
