import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Starfall Crater: Ab major, slow chorale. The keys travel the major-third
// cycle Ab → E (written Fb, the chromatic mediant bVI) → C → Ab, each move
// prepared by a chord the two keys share. The leitmotif is a chorale in
// augmentation (half speed), and section C adds whole-tone glints over an
// augmented triad.
const theme: ThemeDef = {
  id: 'crater',
  title: 'Starfall Crater',
  tonic: 'Ab',
  mode: 'ionian',
  bpm: 70,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.38,
  echo: 0.2,
  mood: 'Awed and glowing: a slow starlit chorale with chromatic-mediant key shifts',
  motif: 'Augmented chorale in Ab (A), sequenced up a third in E Lydian (B), original speed in C with a whole-tone run (C).',
  channels: [
    { role: 'lead', inst: 'choir', vol: 0.85, pan: 0.1, octave: 5, alt: 'glass' },
    { role: 'counter', inst: 'glass', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.8 },
    { role: 'arp', inst: 'celesta', vol: 0.35, pan: -0.35, octave: 5 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'pulse12', vol: 0.22, layer: 2, id: 'pulse', octave: 4, pan: 0.3 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'I | IV | V | bVImaj7 | vi | V7 | iv V7 | I',
      lead: hero({ unit: 2 }) + " | 6:4 1':4 | 5:4 4:4 | 4:4 2:4 | 1:8",
      counter: 'guide',
      bass: 'R:8',
      arp: '0:2 1:2 2:2 0^:2',
      drums: 'T.......j.......',
      fill: 'T...T.T.',
      drumsHi: 'h...h.h.',
      extra: { pulse: '1:1 5:1 1:1 5:1 1:1 5:1 1:1 5:1' },
    },
    B: {
      tonic: 'E',
      mode: 'lydian',
      bars: 8,
      chords: 'Imaj7 | vi | vii | V | vi | iii | II | bVI',
      lead: hero({ unit: 2, start: 2 }) + ' | 6:4 5:4 | 3:4 2:4 | 2:4 3:4 | 1:8',
      counter: 'sixths',
      bass: 'R:4 5:4',
      arp: '0 1 2 1^ 0^ 2 1 2',
      drums: 'w.......j.......',
      fill: 'T.T.T.TT',
      drumsHi: 'h.h.h.hh',
      extra: { pulse: '1:1 5:1 2:1 5:1 1:1 5:1 2:1 5:1' },
    },
    C: {
      tonic: 'C',
      mode: 'ionian',
      bars: 8,
      chords: 'I | iii | I+ | IV | iv | bVI | bVII | bIII7',
      lead: hero() + " | 1:1 2:1 3:1 #4:1 #5:1 #6:1 1':2 | 6:8 | b6:4 5:4 | b3:4 1:4 | 2:4 4:4 | b3:8",
      counter: 'guide',
      bass: 'R:4 5:2 A:2',
      arp: "0 1 2 0^ 1^ 2^ 0^^ .",
      drums: 'T.......',
      fill: 'g.......',
      drumsHi: 'h.hhh.hh',
      extra: { pulse: '1:1 3:1 5:1 3:1 1:1 3:1 5:1 3:1' },
    },
  },
  form: 'A B C A:canon B:swap,orn C:thirds',
};
export default theme;
