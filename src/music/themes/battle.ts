import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Battle: E minor with a Dorian raised 6th (C#), 152 bpm on a 16th grid.
// The leitmotif in diminution (16ths): one bar instead of two, and its upper
// neighbour is the Dorian C#. B jumps by chromatic mediant to G minor (E–G
// minor share only G) with the motif at its original (eighth-note) speed,
// a V7/iv tonicization and a chromatic descending line. C is a breakdown
// built from the motif's head; the final A lifts a whole tone with V7 prep.
const theme: ThemeDef = {
  id: 'battle',
  title: 'Steel and Courage (Battle)',
  tonic: 'E',
  mode: 'dorian',
  bpm: 152,
  meter: { beats: 4, unit: 4, steps: 4 },
  verb: 0.16,
  echo: 0.1,
  mood: 'Driving and bold: the party stands its ground',
  motif: 'Diminution (16ths, one bar) in E Dorian with the C# neighbour; original eighths in G minor after a chromatic-mediant shift (B); head fragments in the breakdown (C).',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.8, pan: 0.12, octave: 5, alt: 'brass' },
    { role: 'counter', inst: 'square', vol: 0.45, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'brass', vol: 0.6, voices: 3, octave: 4 },
    { role: 'bass', inst: 'fmbass', vol: 0.8 },
    { role: 'arp', inst: 'pulse12', vol: 0.28, pan: -0.4, octave: 5 },
    { role: 'drums', inst: 'tri', vol: 0.6 },
    { role: 'drums', inst: 'tri', vol: 0.4, layer: 1 },
    { role: 'perc', inst: 'squarebass', vol: 0.4, layer: 2, id: 'octs', octave: 2, pan: 0.2 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i | IV | v | IV V | i | bVI IV | ii V7 | i',
      lead: hero({ unit: 1 }) + " | 1':4 7:4 5:4 4:2 5:2 | " + hero({ unit: 1, start: -3 }) + ' | 5:4 6:4 7:4 #7:4 | ' +
        hero({ unit: 1 }) + " | 3':4 2':4 1':4 7:2 6:2 | 5:4 4:4 2:4 #7,:4 | 1:12 r:4",
      counter: 'guide',
      bass: 'R:2 R:2 8:2 R:2 R:2 8:2 5:2 R:2',
      pad: 'x:3 x:3 x:2 .:4 x:4',
      arp: '0:2 2:2 1^:2 2:2 0^:2 2:2 1:2 2:2',
      drums: 'k.h.s.h.k.k.s.hh',
      fill: 'k.s.s.ssk.ssssss',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { octs: '1:2 1\':2 1:2 1\':2 1:2 1\':2 1:2 1\':2' },
    },
    B: {
      tonic: 'G',
      mode: 'harmonicMinor',
      bars: 8,
      chords: 'i | VI V | i V7/iv | iv V | i | VI V | iv VI | V',
      lead: '1,:4 5,:4 4,:2 3,:2 4,:4 | 5,:6 6,:2 5,:4 r:4 | 1:4 7,:4 b7,:4 6,:4 | 4,:8 7,,:4 5,,:4 | ' +
        hero({ unit: 1, start: -7 }) + ' | 3:4 2:4 1:4 7,:4 | 6,:4 5,:4 4,:4 3,:4 | #3,:8 r:8',
      counter: 'canon:4:-7',
      bass: 'R:4 8:4 R:4 5:4',
      pad: 'x:4 x:4 x:4 x:4',
      arp: '0:4 1:4 2:4 1^:4',
      drums: 'k.......s.......',
      fill: 'k.s.k.s.ssssssss',
      drumsHi: 'h.h.h.h.h.h.h.hh',
      extra: { octs: '1:4 1\':4 1:4 1\':4' },
    },
    C: {
      bars: 4,
      chords: 'i | VII | bVI | V',
      lead: '1:2 5:2 r:12 | 1:2 5:2 r:4 1:2 5:2 r:4 | 1:2 5:2 4:1 3:1 4:2 r:8 | 5:4 r:4 5:2 5:2 5:2 5:2',
      bass: 'R:16',
      pad: 'hold',
      drums: 'k...l...k.m.l.i.',
      fill: 'llmmiissssssssss',
      drumsHi: 'hhhhhhhhhhhhhhhh',
      extra: { octs: '1:8 5,:8' },
    },
  },
  form: 'A A:thirds B A:prep,swap,orn C A:up2,prep,sixths,swap',
};
export default theme;
