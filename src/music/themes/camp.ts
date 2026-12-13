import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Camp ("While you were away"): G major lullaby in 3/4. The leitmotif is
// augmented and re-barred into four slow waltz bars. Cadences are plagal
// (IV–iv–I, with the borrowed minor iv). B moves to C major (pivot I = V)
// and inverts the motif; its last chord becomes D7 (dominant preparation)
// to lead home. A short coda adds a borrowed bVI.
const lull = [4, 2, 1, 1, 4, 5, 1, 6];

const theme: ThemeDef = {
  id: 'camp',
  title: 'Campfire (Rest)',
  tonic: 'G',
  mode: 'ionian',
  bpm: 72,
  meter: { beats: 3, unit: 4, steps: 2 },
  verb: 0.3,
  echo: 0.2,
  mood: 'Warm and drowsy: embers, stars and a lullaby',
  motif: 'Augmented into 3/4 (four slow bars); inverted and augmented in C major (B); plagal iv–I cadences close it.',
  channels: [
    { role: 'lead', inst: 'flute', vol: 0.8, pan: 0.12, octave: 5, alt: 'ocarina' },
    { role: 'counter', inst: 'celesta', vol: 0.5, pan: -0.3, octave: 5 },
    { role: 'pad', inst: 'warmpad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.8 },
    { role: 'arp', inst: 'harp', vol: 0.4, pan: -0.25, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'glass', vol: 0.3, layer: 2, id: 'stars', octave: 5, pan: 0.35 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'I | IV | vi | V | IV | I | IV:3 iv:3 | I',
      lead: hero({ rhythm: lull, tail: 0 }) + ' | 6:2 5:2 4:2 | 3:4 2:2 | 4:6 | 1:6',
      counter: 'guide',
      bass: 'R:4 5:2',
      arp: '0 1 2 1^ 2 1',
      drumsHi: 'p.p.p.',
      extra: { stars: '5:12' },
    },
    B: {
      tonic: 'C',
      mode: 'ionian',
      bars: 8,
      chords: 'I | ii | vi | I | I | IV | V7 | I',
      lead: hero({ rhythm: lull, tail: 0, invert: true, start: 4 }) + " | 3:2 4:2 5:2 | 6:4 5:2 | 4:2 2:2 7,:2 | 1:6",
      counter: 'thirds',
      bass: 'R:2 5:2 8:2',
      arp: '0 2 1^ 2 0^ 2',
      drumsHi: 'p..p..',
      extra: { stars: '1:12' },
    },
    C: {
      bars: 4,
      chords: 'I | bVI | IV:3 iv:3 | I',
      lead: '5:6 | b6:4 5:2 | 4:6 | 1:6',
      counter: 'guide',
      bass: 'R:6',
      arp: '0 1 2 1 0 1',
      drumsHi: 'p.....',
      extra: { stars: '5:12' },
    },
  },
  form: 'A A:thirds,swap B A:prep,orn C',
};
export default theme;
