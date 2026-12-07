import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Glasscoral Shoals / coast: A major with a Mixolydian bVII (G major)
// colour, calypso 3+3+2 accents (8/8 on a sixteenth grid). The leitmotif is
// diminished into a single bar of sixteenths. B jumps a chromatic mediant to
// F major (common tone A) and comes home the same way: III of F (A major)
// becomes the new tonic.
const theme: ThemeDef = {
  id: 'shoals',
  title: 'Glasscoral Shoals (Coast)',
  tonic: 'A',
  mode: 'ionian',
  bpm: 216,
  meter: { beats: 8, unit: 8, steps: 2, groups: [3, 3, 2] },
  verb: 0.24,
  echo: 0.2,
  mood: 'Sunlit tide pools: a breezy 3+3+2 calypso of marimba and bright pulses',
  motif: 'Diminished to one bar of sixteenths in A major; sequenced up a third; inverted from the octave; transposed to F after a chromatic-mediant jump (B); at normal speed over a Mixolydian I–bVII–IV vamp (C).',
  channels: [
    { role: 'lead', inst: 'pulse12', vol: 0.8, pan: 0.12, octave: 4, alt: 'glass' },
    { role: 'counter', inst: 'flute', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'pad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'arp', inst: 'marimba', vol: 0.45, pan: -0.35, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'celesta', vol: 0.25, layer: 2, id: 'drive', octave: 5, pan: 0.35 },
  ],
  sections: {
    intro: {
      bars: 2,
      chords: 'I | bVII',
      bass: 'R:6 5:6 8:4',
      arp: '0:2 1:2 2:2 1^:2 2:2 1:2 0^:2 2:2',
      drums: 'k..r..k..r..k.r.',
    },
    A: {
      bars: 8,
      chords: 'I | IV:6 V:6 I:4 | iii | bVII:6 IV:6 V:4 | IV | vi:8 V:8 | V/V:8 V7:8 | I',
      lead: hero() + ' | 6:3 4:3 2:3 5:3 3:2 1:2 | ' + hero({ start: 2 }) + ' | b7:3 6:3 4:3 6:3 5:4 | ' +
        hero({ invert: true, start: 7 }) + ' | 3:3 2:3 1:2 7,:3 5,:3 7,:2 | 2:3 #4:3 6:2 5:3 2:3 7,:2 | 1:8 r:8',
      counter: 'guide',
      bass: 'R:6 5:6 8:4',
      arp: '0:2 1:2 2:2 1^:2 2:2 1:2 0^:2 2:2',
      drums: 'k..r..k..r..k.r.',
      fill: 'k.m.l.m.i.m.l.ss',
      drumsHi: 'p.pp.pp.pp.pp.p.',
      extra: { drive: "1:2 5:2 3:2 5:2 1':2 5:2 3:2 5:2" },
    },
    B: {
      tonic: 'F',
      mode: 'ionian',
      bars: 8,
      chords: 'Imaj7 | IV:6 V:6 I:4 | IV I | ii:6 V7:10 | I | bVI | bVII | III',
      lead: hero({ start: 2 }) + " | 6:3 4:3 2:3 5:3 3:2 1:2 | 1':2 6:2 5:1 4:1 5:2 3:3 2:1 1:2 r:2 | 2:3 4:3 7,:2 2:3 5:3 7:2 | " +
        hero({ start: 4 }) + " | 1':3 b6:3 b3:2 1:3 b3:3 b6,:2 | b7:3 4:3 2:2 b7,:3 2:3 4:2 | 3:3 #5:3 7:2 3':8",
      counter: 'sixths',
      bass: 'R:6 5:6 8:4',
      arp: '0:2 2:2 1^:2 2:2 0^:2 2:2 1:2 2:2',
      drums: 'k..r..k..x..k.r.',
      fill: 'k.m.l.m.i.m.l.ss',
      drumsHi: 'b.pp.pp.bp.pp.p.',
      extra: { drive: "1:2 3:2 5:2 3:2 1':2 3:2 5:2 3:2" },
    },
    C: {
      bars: 4,
      chords: 'I | I | bVII | IV',
      lead: hero({ unit: 2 }) + ' | b7:6 4:6 2:4 | 1:6 4:6 6:4',
      counter: 'thirds',
      bass: 'R:6 5:6 8:4',
      arp: '0:2 1:2 2:2 1^:2 2:2 1:2 0^:2 2:2',
      drums: 'k..r..k..r..k.rr',
      fill: 'k.k.m.m.l.l.i.ss',
      drumsHi: 'p.pp.pp.pp.pp.p.',
      extra: { drive: '1:4 5:4 1:4 5:4' },
    },
  },
  form: 'intro A A:thirds B A:orn,swap C B:canon A:up2,prep,oct C:up2',
};
export default theme;
