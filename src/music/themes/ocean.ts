import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Sailing: a D Mixolydian sea shanty in 6/8. The accordion calls and the
// flute answers. The flat 7th (C natural, VII) gives the shanty its
// VII–I cadence. B goes to G major (common chord: I in D = V in G), with
// V/vi; its closing V7 (D7) is also I7 back home. C is a lonely B Aeolian
// verse ending on a Picardy B major. The last A is lifted a whole tone to
// E Mixolydian, prepared by its dominant.
const R68 = [2, 1, 1, 1, 1, 3, 1, 2];
const theme: ThemeDef = {
  id: 'ocean',
  title: 'Open Sea',
  tonic: 'D',
  mode: 'mixolydian',
  bpm: 228,
  meter: { beats: 6, unit: 8, steps: 2, groups: [3, 3] },
  verb: 0.26,
  echo: 0.18,
  mood: 'Rolling sea shanty: call and response under full sail',
  motif: 'Re-barred in compound 6/8 as the shanty call (A); inverted as the G-major chorus (B); its inverted head in B Aeolian (C); lifted a whole tone for the last verse.',
  channels: [
    { role: 'lead', inst: 'accordion', vol: 0.85, pan: 0.12, octave: 4, alt: 'reed' },
    { role: 'counter', inst: 'flute', vol: 0.55, pan: -0.25, octave: 5 },
    { role: 'pad', inst: 'accordion', vol: 0.55, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'arp', inst: 'harp', vol: 0.35, pan: -0.4, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.35, layer: 1 },
    { role: 'perc', inst: 'pulse12', vol: 0.2, layer: 2, id: 'spray', octave: 5, pan: 0.35 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'I | IV | ii | VII I | I7 | VII | IV V | I',
      lead: hero({ unit: 2, rhythm: R68, tail: 0 }) + ' | r:12 | r:12 | ' +
        hero({ unit: 2, rhythm: R68, tail: 0, start: 2 }) + ' | 4:4 6:2 5:4 2:2 | 1:6 r:6',
      counter: 'r:12 | r:12 | 6:4 5:2 4:4 3:2 | 2:6 1:6 | r:12 | r:12 | r:12 | r:12',
      bass: 'R:4 .:2 5:4 .:2',
      pad: '.:2 x:2 x:2 .:2 x:2 x:2',
      drums: 'k.h.h.s.h.h.',
      fill: 's.s.s.ssssss',
      drumsHi: 'b.b.b.b.b.b.',
      extra: { spray: '5:2 r:4 5:2 r:4' },
    },
    B: {
      tonic: 'G',
      mode: 'ionian',
      bars: 8,
      chords: 'I | IV | V/vi | vi | I | V | IV ii | V7',
      lead: hero({ unit: 2, rhythm: R68, tail: 0, invert: true }) + ' | 3:6 #1:6 | 6,:6 r:6 | ' +
        hero({ unit: 2, rhythm: R68, tail: 0 }) + ' | 4:6 2:6 | 5:6 r:6',
      counter: 'thirds',
      bass: 'R:4 .:2 5:4 .:2',
      pad: '.:2 x:2 x:2 .:2 x:2 x:2',
      arp: '0 1 2 1 2 1 0 1 2 1 2 1',
      drums: 'k.h.h.s.h.hh',
      fill: 's.s.s.ssssss',
      drumsHi: 'b.bbb.b.bbb.',
      extra: { spray: '5:2 r:4 3:2 r:4' },
    },
    C: {
      tonic: 'B',
      mode: 'aeolian',
      bars: 8,
      chords: 'i | VI | III | III | i | iv | V | I',
      lead: '1:4 5:2 4:6 | 3:6 r:6 | 3:4 7:2 6:6 | 5:6 r:6 | ' +
        hero({ unit: 2, invert: true, take: 5, rhythm: [2, 1, 1, 1, 1], tail: 0 }) + ' | 4,:6 r:6 | 5,:6 #7,:6 | 1:12',
      counter: 'guide',
      bass: 'R:6 5:6',
      pad: 'hold',
      arp: '0 1 2 0^ 2 1 0 1 2 0^ 2 1',
      drums: 'k...........',
      fill: 'k.....s.s.ss',
      drumsHi: 'h.h.h.h.h.h.',
      extra: { spray: '1:2 r:10' },
    },
  },
  form: 'A A:thirds,swap B A:orn C A:up2,prep,oct B:canon C:sixths',
};
export default theme;
