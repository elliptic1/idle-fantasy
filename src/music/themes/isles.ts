import type { ThemeDef } from '../types';

// The Sunlit Isles (any island off the great continent, short of the Last Dark): D Lydian in a
// lilting 6/8. The raised 4th (G#) and the major II (E) make it the brightest mode there is.
// A sings the leitmotif's head with the Lydian G# in it. B sails to A major (V/V on the way back);
// C borrows a bVII (C major) for a sunny surprise.
const theme: ThemeDef = {
  id: 'isles',
  title: 'The Sunlit Isles',
  tonic: 'D',
  mode: 'lydian',
  bpm: 176,
  meter: { beats: 6, unit: 8, steps: 1, groups: [3, 3] },
  verb: 0.24,
  echo: 0.18,
  mood: 'Bright and carefree: warm sand, clear water, a lilting six',
  motif: 'Head of the leitmotif with the Lydian raised 4th as its turn (A); in A major (B).',
  channels: [
    { role: 'lead', inst: 'marimba', vol: 0.8, pan: 0.15, octave: 4, alt: 'ocarina' },
    { role: 'counter', inst: 'flute', vol: 0.45, pan: -0.25, octave: 5 },
    { role: 'pad', inst: 'pad', vol: 0.55, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.85 },
    { role: 'arp', inst: 'celesta', vol: 0.28, pan: -0.4, octave: 5 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'koto', vol: 0.3, layer: 2, id: 'drive', octave: 4, pan: 0.3 },
  ],
  sections: {
    intro: {
      bars: 2,
      chords: 'I | II',
      bass: 'R:3 5:3',
      arp: '0 1 2 0^ 2 1',
      drums: 'k.pp.p',
    },
    A: {
      bars: 8,
      chords: 'I | vi | II | I | vi | iii | II V | I',
      lead: "1:2 5:1 4:1 3:1 4:1 | 5:3 6:1 5:2 | 6:2 4:1 2:3 | 3:3 r:3 | 6:2 1':1 3':2 1':1 | 7:3 5:3 | 4:2 2:1 5:2 7,:1 | 1:6",
      counter: 'guide',
      bass: 'R:2 5:1 8:2 5:1',
      arp: '0 1 2 0^ 2 1',
      drums: 'k.ps.p',
      fill: 'k.ssss',
      drumsHi: 'hhhhhh',
      extra: { drive: '1:3 5:3' },
    },
    B: {
      tonic: 'A',
      mode: 'ionian',
      bars: 8,
      chords: 'I | IV | ii | V | I | vi | V/V | V',
      lead: "3:2 5:1 1':3 | 1':2 6:1 4:3 | 2:2 4:1 6:3 | 5:6 | 5:2 3:1 1:3 | 6:2 1':1 3':3 | 2':3 #4:3 | 5:6",
      counter: 'thirds',
      bass: 'R:3 5:3',
      arp: '0 2 1 0^ 2 1',
      drums: 'k..s.p',
      fill: 'k.s.ss',
      drumsHi: 'p.pp.p',
      extra: { drive: '1:2 5:1 1:2 5:1' },
    },
    C: {
      bars: 8,
      chords: 'I | bVII | II | I | vi | iii | II | I',
      lead: "5:2 3:1 1':3 | b7:2 2':1 b7:3 | 6:2 4:1 2:3 | 3:6 | 6:3 1':3 | 7:2 5:1 3:3 | 4:3 2:3 | 1:6",
      counter: 'sixths',
      bass: 'R:2 5:1 8:2 A:1',
      arp: '0 1 2 1 0^ 2',
      drums: 'k.ps.pk.pspp',
      fill: 'ssssss',
      drumsHi: 'hhohho',
      extra: { drive: '1:3 5:3' },
    },
  },
  form: 'intro A A:orn B A:thirds C B:swap A:canon C:up2,prep A:oct',
};
export default theme;
