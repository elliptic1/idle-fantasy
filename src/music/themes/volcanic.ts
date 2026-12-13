import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Ember Ruins / volcanic: C harmonic minor, 132 bpm, an octave-jumping bass
// ostinato and brass stabs built from fragments of the leitmotif (its rising
// fifth, then the fifth inverted as a falling fourth, then the turn). Cadences
// use the Neapolitan (N6, bII6) and augmented sixths (Ger6, It6) over a
// 3+3+3+3+3+1 stab pattern that runs across the barline: a hemiola.
// B: relative Eb major (pivot VI = IV) with the full motif as a heroic glimpse.
const theme: ThemeDef = {
  id: 'volcanic',
  title: 'Ember Ruins (Volcanic)',
  tonic: 'C',
  mode: 'harmonicMinor',
  bpm: 132,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.24,
  echo: 0.12,
  mood: 'A fallen city still burning: driving octave ostinato, brass stabs, Neapolitan and augmented-sixth cadences',
  motif: 'Fragmented into brass stabs (the rising 5th, then inverted as a falling 4th, then the turn) in C harmonic minor; full and heroic in Eb major (B); its 5th spread in augmentation through the 4–#4–5 cadence (C).',
  channels: [
    { role: 'lead', inst: 'brass', vol: 0.8, pan: 0.1, octave: 4, alt: 'pulse25' },
    { role: 'counter', inst: 'strings', vol: 0.45, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'brass', vol: 0.55, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'drums', inst: 'tri', vol: 0.55 },
    { role: 'drums', inst: 'tri', vol: 0.35, layer: 1 },
    { role: 'perc', inst: 'squarebass', vol: 0.3, layer: 2, id: 'drive', octave: 2 },
  ],
  sections: {
    intro: {
      bars: 4,
      chords: 'i | i | VI | V',
      bass: "P:1 P':1 P:1 P':1 P:1 P':1 P:1 P':1",
      pad: 'x:3 x:3 x:2',
      drums: 'T...T.T.',
      fill: 'T.T.TTTT',
    },
    A: {
      bars: 8,
      chords: 'i | VI | iv | V | i | VI | N6 | V7',
      lead: "1:2 5:2 r:2 5:1 5:1 | 6:2 3:2 r:2 3:1 3:1 | 4:2 1':2 r:2 1':1 1':1 | 5:2 2':2 7:1 6:1 7:2 | " +
        "1':2 5:2 4:1 3:1 4:2 | 5:3 6:1 5:2 r:2 | b2':2 6:2 4:2 b2':2 | 7:4 2':2 5:2",
      counter: 'guide',
      bass: "R:1 8:1 R:1 8:1 R:1 8:1 R:1 8:1",
      pad: 'x:3 x:3 x:2',
      drums: 'k.h.s.hk',
      fill: 's.ssimll',
      drumsHi: 'hhhhhhhh',
      extra: { drive: '1:1 1:1 1:1 1:1 1:1 1:1 1:1 1:1' },
    },
    B: {
      tonic: 'Eb',
      mode: 'ionian',
      bars: 8,
      chords: 'IV | V | vi | V/V V | iii | I | ii7 V7 | I',
      lead: hero() + ' | 6:2 5:1 4:1 3:2 1:2 | 2:3 3:1 2:4 | ' + hero({ start: 2 }) + ' | 4:2 6:2 5:2 2:2 | 1:6 r:2',
      counter: 'thirds',
      bass: 'R:2 5:2 8:2 5:2',
      pad: 'hold',
      drums: 'k.h.s.h.k.hks.h.',
      fill: 'k.s.ssss',
      drumsHi: 'h.hhh.hh',
      extra: { drive: '1:2 5:2 1:2 5:2' },
    },
    C: {
      bars: 8,
      chords: 'i | N6 | Ger6 | V | i | VI | It6 | V',
      lead: "1:8 | 4:8 | #4:8 | 5:8 | 1':4 5:4 | 6:8 | #4:8 | 5:4 7:4",
      counter: 'guide',
      bass: "R:1 8:1 R:1 8:1 R:1 8:1 R:1 8:1",
      pad: 'x:3 x:3 x:3 x:3 x:3 x:1',
      drums: 'k..k..k.s..k..s.',
      fill: 'kTkTiml.',
      drumsHi: 'hhhhhhhh',
      extra: { drive: '1:1 1:1 1:1 1:1 1:1 1:1 1:1 1:1' },
    },
  },
  form: 'intro A A:thirds,swap B A:orn,canon C B:oct,swap A:up2,prep,oct',
};
export default theme;
