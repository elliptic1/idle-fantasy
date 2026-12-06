import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Dread zones: C# Locrian in a limping 7/8 (3+2+2) over a tritone pedal
// (C# bass, G drone). In Locrian the motif's rising fifth becomes a tritone
// on its own. B moves to the C# octatonic (half-whole) collection, with
// major triads a minor third apart (I, III, bV, #VI). C jumps a tritone to
// G Locrian with an ostinato bass. Sparse percussion; danger adds toms and stabs.
const R7 = [3, 2, 1, 1, 3, 2, 2];
const theme: ThemeDef = {
  id: 'dread',
  title: 'Dread Zone',
  tonic: 'C#',
  mode: 'locrian',
  bpm: 180,
  meter: { beats: 7, unit: 8, steps: 2, groups: [3, 2, 2] },
  verb: 0.36,
  echo: 0.2,
  mood: 'Wrong and uneasy: limping 7/8 over a tritone pedal',
  motif: 'Re-barred in 7/8; Locrian turns the fifth into a tritone (A); in octatonic degrees, sequenced by minor thirds and inverted (B); its tritone head is isolated as a call in G Locrian (C).',
  channels: [
    { role: 'lead', inst: 'reed', vol: 0.8, pan: 0.12, octave: 4, alt: 'organ' },
    { role: 'counter', inst: 'choir', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'fmbass', vol: 0.75 },
    { role: 'drone', inst: 'drone', vol: 0.6, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.35, layer: 1 },
    { role: 'perc', inst: 'pulse12', vol: 0.22, layer: 2, id: 'stab', octave: 4, pan: 0.3 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i° | II | i° | V | iv | II | V | i°',
      lead: 'r:14 | r:14 | ' + hero({ unit: 2, rhythm: R7, take: 7, tail: 0 }) + ' | r:14 | r:14 | 1:6 4,:4 5,:4 | r:14',
      counter: 'r:14 | r:14 | r:14 | r:14 | ' + hero({ unit: 2, rhythm: R7, take: 7, tail: 0, invert: true }) + ' | r:14 | r:14',
      bass: 'P:14',
      drone: '5:14',
      drums: 'g.............T.....r...r...',
      fill: 'l.l.m.m.i.i.ii',
      drumsHi: 'k.h.h.s.h.k.h.',
      extra: { stab: '1:2 r:4 2:2 r:6' },
    },
    B: {
      mode: 'octatonic',
      bars: 8,
      chords: 'I | bV | III | #VI | bV | I | bV | i°',
      lead: hero({ unit: 2, rhythm: R7, take: 7, tail: 0, scaleLen: 8 }) + ' | ' +
        hero({ unit: 2, rhythm: R7, take: 7, tail: 0, scaleLen: 8, start: 2 }) + ' | ' +
        hero({ unit: 2, rhythm: R7, take: 7, tail: 0, scaleLen: 8, invert: true }) + ' | 5:6 4:4 1:4 | 1:14',
      counter: 'guide',
      bass: 'R:6 .:4 R:4',
      drone: '5:14',
      drums: 'T.....r...r...',
      fill: 'l.l.m.m.i.i.ii',
      drumsHi: 'k.h.h.s.h.k.hh',
      extra: { stab: '1:2 r:4 2:2 r:6' },
    },
    C: {
      tonic: 'G',
      bars: 8,
      chords: 'i° | i° | II | II | iv | V | V | i°',
      lead: '1:6 5:8 | r:14 | 2:6 6:8 | r:14 | 4:3 3:2 2:2 3:3 4:2 5:2 | 6:6 5:8 | r:14 | 1:14',
      counter: 'r:14 | 5,:6 1:8 | r:14 | 6,:6 2:8 | r:14 | r:14 | 5,:3 4,:2 3,:2 2,:3 1,:4 | r:14',
      bass: 'R:6 8:4 R:4',
      drone: '5:14',
      drums: 'g.....r...r...T.....r...r.r.',
      fill: 'l.l.m.m.i.i.ii',
      drumsHi: 'k.h.h.s.h.k.h.',
      extra: { stab: '1:2 r:4 2:2 r:6' },
    },
  },
  form: 'A B C A:canon B:swap,orn C:thirds',
};
export default theme;
