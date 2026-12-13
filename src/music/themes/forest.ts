import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Briarwood / forest: D Dorian in 3/4. The leitmotif is re-barred as a
// three-bar waltz phrase; a reed answers it in canon. B pivots on G
// (IV of D Dorian = I of G major) and inverts the motif; C sits on a D pedal
// with Aeolian mixture (bVImaj7) and the motif augmented.
const waltz = [2, 2, 1, 1, 2, 3, 1, 6];
const theme: ThemeDef = {
  id: 'forest',
  title: 'Briarwood (Forest)',
  tonic: 'D',
  mode: 'dorian',
  bpm: 96,
  meter: { beats: 3, unit: 4, steps: 2 },
  verb: 0.3,
  echo: 0.12,
  mood: 'Old whispering woods: a lilting Dorian waltz with woodwinds in canon',
  motif: 'Re-barred in 3/4 (three-bar phrase) in D Dorian; reed canon at the octave a bar behind; inverted in G major (B); augmented over a D pedal (C).',
  channels: [
    { role: 'lead', inst: 'flute', vol: 0.8, pan: 0.15, octave: 5, alt: 'ocarina' },
    { role: 'counter', inst: 'reed', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'arp', inst: 'harp', vol: 0.38, pan: -0.35, octave: 4 },
    { role: 'drone', inst: 'drone', vol: 0.5, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'marimba', vol: 0.35, layer: 2, id: 'drive', octave: 3, pan: 0.3 },
  ],
  sections: {
    intro: {
      bars: 4,
      chords: 'i | IV | i | IV',
      bass: 'P:6',
      drone: '1:6',
      arp: '0 1 2 1^ 2 1',
      drums: 'k.....',
    },
    A: {
      bars: 8,
      chords: 'i | IV | v | IV:4 i:2 | IV | i | VII:4 V:2 | i',
      lead: hero({ rhythm: waltz, tail: 0 }) + " | 6:2 5:2 3:2 | 1':2 7:2 6:2 | 5:3 4:1 3:2 | 4:2 3:2 2:2 | 1:6",
      counter: 'guide',
      bass: 'R:2 5:2 8:2',
      arp: '0 1 2 1^ 2 1',
      drums: 'k.r.r.',
      fill: 'k.mml.',
      drumsHi: 'pppppp',
      extra: { drive: "1:2 5:2 1':2" },
    },
    B: {
      tonic: 'G',
      mode: 'ionian',
      bars: 8,
      chords: 'I | V7 | I | vi IV V | ii | I | V/V | V7',
      lead: hero({ rhythm: waltz, tail: 0, invert: true, start: 4 }) + ' | 3:2 4:2 5:2 | 6:2 5:2 4:2 | 3:2 2:2 1:2 | 2:2 #4:2 6:2 | 5:6',
      counter: 'canon:6:-7',
      bass: 'R:4 5:2',
      arp: '0 2 1^ 2 0^ 2',
      drums: 'k.r.rr',
      fill: 'k.ml.i',
      drumsHi: 'p.pppp',
      extra: { drive: '1:4 5:2' },
    },
    C: {
      bars: 8,
      chords: 'i | bVImaj7 | IV7 | IV7 | bVI | VII | V | i',
      lead: hero({ take: 5, unit: 2, rhythm: [3, 3, 1, 1, 4], tail: 0 }) + ' | 3:6 | 4:3 2:3 | #7,:3 2:3 | 1:6',
      counter: 'guide',
      bass: 'P:6',
      drone: '1:6',
      pad: 'x:4 x:2',
      arp: '0 1 2 1 0^ 2',
      drums: 'k.....k...r.',
      fill: 'k.l.m.',
      drumsHi: 'pppppp',
      extra: { drive: '1:6' },
    },
  },
  form: 'intro A A:canon B A:thirds,orn C B:swap A:up2,prep,oct',
};
export default theme;
