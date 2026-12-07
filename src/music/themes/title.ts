import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Title: D major with a Lydian II (E major) colour. The leitmotif in its
// original form, first in augmentation over a tonic pedal, then as the
// A-section tune; B inverts it in B harmonic minor (pivot: vi = i).
// Final lift: A' up a whole tone to E with dominant preparation.
const theme: ThemeDef = {
  id: 'title',
  title: 'Idle Fantasy (Title)',
  tonic: 'D',
  mode: 'ionian',
  bpm: 84,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.3,
  echo: 0.16,
  mood: 'Grand, hopeful overture',
  motif: 'Original form; augmented over a pedal in the intro; inverted in B minor in B; lifted a whole tone at the end.',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.85, pan: 0.12, octave: 5, alt: 'brass' },
    { role: 'counter', inst: 'flute', vol: 0.6, pan: -0.25, octave: 5 },
    { role: 'pad', inst: 'strings', vol: 0.75, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.85 },
    { role: 'arp', inst: 'harp', vol: 0.4, pan: -0.35, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.35, layer: 1 },
  ],
  sections: {
    I: {
      bars: 4,
      chords: 'I | II | IV | V',
      lead: hero({ unit: 2 }),
      bass: 'P:8',
      arp: '0 1 2 0^ 1^ 0^ 2 1',
      drums: 'T.......',
      fill: 'T...T.T.',
    },
    A: {
      bars: 8,
      chords: 'I | vi7 | IV | V/V V | iii | vi | ii7 V7 | I',
      lead: hero() + ' | 6:2 5:1 4:1 3:2 1:2 | 2:3 3:1 2:4 | ' + hero({ start: 2 }) + ' | 4:2 6:2 5:2 4:2 | 3:6 r:2',
      counter: 'guide',
      bass: 'R:2 5:2 8:2 5:2',
      arp: '0 1 2 1^ 2 1 0^ 1',
      drums: 'k.h.s.h.k.hks.h.',
      fill: 'k.s.s.ss',
      drumsHi: 'hhhhhhhh',
    },
    B: {
      tonic: 'B',
      mode: 'harmonicMinor',
      bars: 8,
      chords: 'i | VI V | iv | V7 | VI | III | iv V | V7',
      lead: hero({ invert: true, start: 4 }) + ' | 3:2 4:2 5:2 6:2 | 5:4 4:2 3:2 | ' +
        '3:2 1:2 2:1 3:1 4:2 | 5:3 6:1 5:2 r:2 | 4:2 3:2 2:2 1:2 | 2:4 r:4',
      counter: 'canon:4:-7',
      bass: 'R:3 R:1 5:2 A:2',
      arp: '0 2 1^ 2 0^ 2 1 2',
      drums: 'k...s..kk.k.s...',
      fill: 'k.s.ssss',
      drumsHi: 'h.hhh.hh',
    },
    C: {
      bars: 4,
      chords: 'IV | II | V7 | vi',
      lead: "1':8 | 7:4 6:4 | 5:8 | 6:6 r:2",
      counter: 'thirds',
      bass: 'R:4 5:4',
      arp: '0 1 2 0^ 2 1 0 1',
      drums: 'k...s...',
      fill: 'c.......',
    },
  },
  form: 'I A A:thirds,swap B A:up2,prep,oct,orn C:up2',
};
export default theme;
