import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Guardian / boss: F harmonic minor, 8/8 grouped 3+3+2 (a built-in hemiola
// against the 4/4 pulse). Stretto: the lead plays the leitmotif in
// diminution (16ths) while low brass states it in augmentation (quarters)
// underneath. Cadences use the Neapolitan (N6 = Gb/Bb) and the German
// augmented sixth resolving to V. A's V falls deceptively to VI to open B.
// C modulates to Bb minor (pivot iv = i) with the motif at eighth speed in a
// tight canon; the final A lifts a whole tone to G minor with V7 prep.
const theme: ThemeDef = {
  id: 'guardian',
  title: 'The Guardian Wakes (Boss)',
  tonic: 'F',
  mode: 'harmonicMinor',
  bpm: 280,
  meter: { beats: 8, unit: 8, steps: 2, groups: [3, 3, 2] },
  verb: 0.22,
  echo: 0.1,
  mood: 'Menacing and heroic: a 3+3+2 war-drum and stacked versions of the hero tune',
  motif: 'Stretto: diminution in the lead over augmentation in low brass (A); inverted augmentation bending to the leading tone (A, bars 5-8); eighth-note statement in a quarter-note canon in Bb minor (C).',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.8, pan: 0.12, octave: 4, alt: 'brass' },
    { role: 'counter', inst: 'brass', vol: 0.6, pan: -0.2, octave: 3 },
    { role: 'pad', inst: 'strings', vol: 0.65, voices: 3, octave: 4 },
    { role: 'bass', inst: 'fmbass', vol: 0.8 },
    { role: 'drums', inst: 'tri', vol: 0.6 },
    { role: 'drums', inst: 'tri', vol: 0.4, layer: 1 },
    { role: 'perc', inst: 'pickbass', vol: 0.45, layer: 2, id: 'pulse', octave: 2, pan: 0.2 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i | iv | V | V7 | i iv | VI V | iv N6 | Ger6 V',
      lead: hero({ unit: 1 }) + ' | 4:4 6:4 4:2 3:2 4:4 | ' + hero({ unit: 1, start: 4 }) + ' | 5:4 4:2 3:2 2:4 7,:4 | ' +
        hero({ unit: 1, invert: true, start: 7 }) + " | 6:4 5:4 5:2 7,:2 2:2 5:2 | 4:4 6:4 b2':4 6:4 | 6:2 3:2 #4:2 6:2 5:4 7,:4",
      counter: hero({ unit: 4 }) + ' | 1:8 4,:8 | 5,:4 6,:4 5,:8 | 4,:12 3,:4 | 3,:8 7,:8',
      bass: 'R:6 R:6 8:4',
      pad: 'x:6 x:6 x:4',
      drums: 'k.h.h.s.h.h.k.s.',
      fill: 'k.s.s.k.s.s.ssss',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { pulse: '5,:2 5:2 5,:2 5:2 5,:2 5:2 5,:2 5:2' },
    },
    B: {
      bars: 8,
      chords: 'VI | iv | vii°7 | V | VI | N6 | Ger6 | V',
      lead: "6:6 1':6 3':4 | 4:6 6:6 1':4 | 7,:6 2:6 4:4 | 5:6 7:6 2':4 | 3':6 1':6 6:4 | b2':6 6:6 4:4 | 6:6 #4:6 3:4 | 5:6 7,:6 5:4",
      counter: 'guide',
      bass: 'R:6 5:6 8:4',
      pad: 'x:6 x:6 x:4',
      drums: 'k.h.h.k.h.h.s.s.',
      fill: 'k.k.s.k.k.s.ssss',
      drumsHi: 'hhhhhhhhhhhhhhhh',
      extra: { pulse: '1,:6 1:6 1,:4' },
    },
    C: {
      tonic: 'Bb',
      mode: 'harmonicMinor',
      bars: 8,
      chords: 'i | VI V | iv VI | V | iv i | iv7 | VI ii° | V7',
      lead: hero({ unit: 2 }) + ' | 3:4 4:4 5:4 6:4 | 5:8 7,:8 | ' + hero({ unit: 2, invert: true, start: 7 }) + ' | 6:4 5:4 4:4 3:4 | 2:8 r:8',
      counter: 'canon:4:-7',
      bass: 'R:2 R:2 R:2 8:2 R:2 R:2 5:2 8:2',
      pad: 'hold',
      drums: 'k.h.k.s.h.k.k.s.',
      fill: 'kkssllmmiissssss',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { pulse: '5,:4 5:4 5,:4 5:4' },
    },
  },
  form: 'A A:oct B A:orn,swap C A:up2,prep,oct',
};
export default theme;
