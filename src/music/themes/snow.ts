import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Rimecrest / snow: E Aeolian in 3/4, glassy bells over a choir. The
// leitmotif is inverted ("mirrored like ice") and re-barred as a 3/4 phrase.
// A ends on V (B major); B enters on Cmaj7, which reads as a deceptive VI in
// E minor and becomes IV in G major: a pivot-chord modulation to the relative
// major. C returns over an E pedal and ends with a Picardy third (E major).
const waltz = [2, 2, 1, 1, 2, 3, 1, 6];
const theme: ThemeDef = {
  id: 'snow',
  title: 'Rimecrest (Snowfields)',
  tonic: 'E',
  mode: 'aeolian',
  bpm: 88,
  meter: { beats: 3, unit: 4, steps: 2 },
  verb: 0.38,
  echo: 0.2,
  mood: 'Snowfields that sing underfoot: crystalline bells, choir and sleigh-bell shimmer',
  motif: 'Inverted and re-barred in 3/4 in E Aeolian; original contour in G major over a IVmaj7 pivot (B); first four notes of the inversion augmented to one per bar over the E pedal (C).',
  channels: [
    { role: 'lead', inst: 'glass', vol: 0.85, pan: 0.12, octave: 5, alt: 'flute' },
    { role: 'counter', inst: 'flute', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'choir', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.8 },
    { role: 'arp', inst: 'celesta', vol: 0.35, pan: -0.35, octave: 5 },
    { role: 'drums', inst: 'tri', vol: 0.4 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'strings', vol: 0.3, layer: 2, id: 'drive', octave: 3, pan: 0.3 },
  ],
  sections: {
    intro: {
      bars: 4,
      chords: 'i | VI | i | VI',
      bass: 'P:6',
      arp: '0 1 2 1^ 2 1',
      drums: 'k...j.......',
    },
    A: {
      bars: 8,
      chords: 'i | iv | ii° | V:4 i:2 | III | VI | i | V',
      lead: hero({ rhythm: waltz, tail: 0, invert: true }) + ' | 5,:2 #7,:2 1:2 | 3:2 4:2 5:2 | 6:3 5:1 4:2 | 3:2 2:2 1:2 | 2:6',
      counter: 'guide',
      bass: 'R:4 5:2',
      arp: '0 1 2 1^ 2 1',
      drums: 'k...j.k.....',
      fill: 'T.T.TT',
      drumsHi: 'bbbbbb',
      extra: { drive: "1:2 5:2 1':2" },
    },
    B: {
      tonic: 'G',
      mode: 'ionian',
      bars: 8,
      chords: 'IVmaj7 | V7 | I | vi | ii | V/V | V7 | I',
      lead: hero({ rhythm: waltz, tail: 0 }) + ' | 3:2 2:2 1:2 | 6:2 5:2 4:2 | 2:2 #4:2 6:2 | 5:3 4:1 7,:2 | 1:6',
      counter: 'sixths',
      bass: 'R:2 5:2 8:2',
      arp: '0 2 1^ 2 0^ 2',
      drums: 'k.j...k.....',
      fill: 'k.T.TT',
      drumsHi: 'b.bbbb',
      extra: { drive: '1:4 5:2' },
    },
    C: {
      bars: 8,
      chords: 'i | iv | V | VI | i | iv | V7 | I',
      lead: hero({ invert: true, take: 4, unit: 2, rhythm: [3, 3, 3, 3], tail: 0 }) + ' | 5,:6 | 4,:6 | #7,:3 2,:3 | #3,:6',
      counter: 'guide',
      bass: 'P:6',
      pad: 'x:4 x:2',
      arp: '0 1 2 1 0^ 2',
      drums: 'k.....',
      fill: 'T...g.',
      drumsHi: 'bbbbbb',
      extra: { drive: '1:6' },
    },
  },
  form: 'intro A A:canon B A:sixths,orn C B:swap A:up2,prep,oct C:up2',
};
export default theme;
