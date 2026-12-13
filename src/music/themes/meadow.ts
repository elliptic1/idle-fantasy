import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Sunpetal Downs / grassland: F Lydian, bright and open. The leitmotif's
// turning figure lands on the raised 4th (B natural), so the Lydian colour is
// in the hero tune itself. II (G major) acts as V/V in II–V–I cadences.
// B: D Dorian (pivot vi = i), motif in retrograde, call-and-response.
// C: modal mixture in F (iv, bVImaj7, bVII) with the motif augmented.
const theme: ThemeDef = {
  id: 'meadow',
  title: 'Sunpetal Downs (Grassland)',
  tonic: 'F',
  mode: 'lydian',
  bpm: 112,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.2,
  echo: 0.14,
  mood: 'Sunny, open plains: a walking tune with a raised-4th sparkle',
  motif: 'Original rhythm in F Lydian (#4 in the turn); sequenced up a 4th; retrograde in D Dorian (B); augmented under modal mixture (C).',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.8, pan: 0.15, octave: 5, alt: 'ocarina' },
    { role: 'counter', inst: 'flute', vol: 0.55, pan: -0.25, octave: 5 },
    { role: 'pad', inst: 'pad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.85 },
    { role: 'arp', inst: 'pulse12', vol: 0.3, pan: -0.4, octave: 5 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.35, layer: 1 },
    { role: 'perc', inst: 'marimba', vol: 0.4, layer: 2, id: 'drive', octave: 3, pan: 0.3 },
  ],
  sections: {
    intro: {
      bars: 2,
      chords: 'I | II',
      bass: 'R:3 R:1 5:2 8:2',
      arp: '0 1 2 1 0^ 2 1 2',
      drums: 'k...k.h.',
    },
    A: {
      bars: 8,
      chords: 'I | II | vi | II V | vi iii | I | II V7 | I',
      lead: hero() + " | 6:2 1':2 7:1 6:1 5:2 | 4:2 3:2 2:2 3:2 | " + hero({ start: 3 }) + ' | 4:2 6:2 5:2 2:2 | 1:6 r:2',
      counter: 'guide',
      bass: 'R:2 5:2 8:1 5:1 3:2',
      arp: '0 1 2 1 0^ 2 1 2',
      drums: 'k.h.s.hkk.h.s.h.',
      fill: 'k.s.ssss',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { drive: '1:2 5:2 1:2 5:2' },
    },
    B: {
      tonic: 'D',
      mode: 'dorian',
      bars: 8,
      chords: 'i | IV | i | IV | III bVII | IV | i v | bVII7',
      lead: hero({ retro: true, rhythm: [2, 1, 3, 2, 1, 1, 2, 2], tail: 0 }) + ' r:2 | r:8 | r:8 | ' +
        hero({ start: 2 }) + ' | r:8 | r:8',
      counter: "r:8 | r:8 | 1':2 7:1 6:1 5:2 4:2 | 3:4 4:2 5:2 | r:8 | r:8 | 5:2 4:2 3:2 2:2 | 1:4 7,:4",
      bass: 'R:3 5:1 8:2 5:2',
      arp: '0 2 1 2 0^ 2 1 2',
      drums: 'k.h.s.h.k.hks.h.',
      fill: 'k.s.s.ss',
      drumsHi: 'hhhhhhhh',
      extra: { drive: '1:3 5:3 1:2' },
    },
    C: {
      mode: 'ionian',
      bars: 8,
      chords: 'I | iv | bVImaj7 | bVII | bVII bVI | iv7 | ii V | V/V V7',
      lead: '1:4 5:4 | 4:2 b3:2 4:4 | 5:6 b6:2 | 4:4 r:4 | ' + "1':2 b7:2 b6:2 5:2 | 4:4 b3:2 4:2 | 5:2 6:2 7:2 1':2 | 2':4 r:4",
      counter: 'sixths',
      bass: 'R:4 5:2 A:2',
      pad: 'x:3 x:3 x:2',
      arp: '0 1 2 1',
      drums: 'k...s.h.k.k.s...',
      fill: 's.s.ssss',
      drumsHi: 'p.p.p.p.',
      extra: { drive: '1:4 5:4' },
    },
  },
  form: 'intro A A:thirds B A:orn,canon C B:swap A:up2,prep,orn,thirds',
};
export default theme;
