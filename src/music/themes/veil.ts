import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// The Veilward Rim: B Aeolian in a slow, misty 3/4, coloured by the Phrygian
// b2 (C major, bII) in its cadences. The leitmotif is inverted (falling
// fourth instead of rising fifth) and fragmented. B moves to the relative
// major D (pivot VI = IV), where borrowed iv and bVI darken it (modal mixture)
// before V7/vi leads home. C sits in B Phrygian over a tonic drone.
const theme: ThemeDef = {
  id: 'veil',
  title: 'The Veilward Rim',
  tonic: 'B',
  mode: 'aeolian',
  bpm: 72,
  meter: { beats: 3, unit: 4, steps: 2 },
  verb: 0.4,
  echo: 0.22,
  mood: 'Misty and far away: a slow waltz at the edge of the map',
  motif: 'Inverted (falling 4th) and re-barred in 3/4 (A, C); fragments of the head as sequences in D major (B); canon in the last A.',
  channels: [
    { role: 'lead', inst: 'flute', vol: 0.8, pan: 0.15, octave: 4, alt: 'ocarina' },
    { role: 'counter', inst: 'glass', vol: 0.45, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.8 },
    { role: 'arp', inst: 'harp', vol: 0.38, pan: -0.35, octave: 4 },
    { role: 'drone', inst: 'drone', vol: 0.55, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'pulse12', vol: 0.2, layer: 2, id: 'pulse', octave: 4, pan: 0.3 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i | iv | v | bII | VImaj7 | VII | bII:4 v:2 | i',
      lead: hero({ invert: true, rhythm: [2, 2, 1, 1, 2, 4], take: 6, tail: 0 }) +
        ' | ' + hero({ invert: true, start: 1, take: 3, rhythm: [2, 2, 2], tail: 0 }) + ' | b2:4 1:2 | ' +
        hero({ invert: true, start: 4, rhythm: [2, 2, 1, 1, 2, 4], take: 6, tail: 0 }) + ' | b2:4 7,:2 | 1:6',
      counter: 'guide',
      bass: 'R:4 5:2',
      arp: '0 1 2 1^ 2 1',
      drums: 'T.....w.....',
      fill: 'T.T.TT',
      drumsHi: 'k..h.h',
      extra: { pulse: '1:1 5:1 1:1 5:1 1:1 5:1' },
    },
    B: {
      tonic: 'D',
      mode: 'ionian',
      bars: 8,
      chords: 'I | vi | ii | IV | iv | bVI | IV | V7/vi',
      lead: "1:2 5:2 4:2 | 3:6 | 2:2 6:2 5:2 | 4:6 | 4:2 1':2 b7:2 | b6:6 | 6:2 5:2 4:2 | #5:6",
      counter: 'thirds',
      bass: 'R:2 5:2 8:2',
      arp: '0 2 1^ 2 0^ 2',
      drums: 'T.....j.....',
      fill: 'T..TT.',
      drumsHi: 'k.hh.h',
      extra: { pulse: '1:1 3:1 5:1 3:1 1:1 3:1' },
    },
    C: {
      mode: 'phrygian',
      bars: 8,
      chords: 'i | iv | II | i | VI | II | vii | i',
      lead: hero({ invert: true, rhythm: [2, 2, 1, 1, 2, 4], take: 6, tail: 0 }) + ' | 3:2 2:4 | 1:6 | 6:2 5:2 3:2 | 2:6 | 7,:2 2:2 3:2 | 1:6',
      drone: '1:6',
      bass: 'R:6',
      pad: 'x:6',
      arp: '0:2 1:2 2:2',
      drums: 'w...........',
      fill: 'g.....',
      drumsHi: 'k.....',
      extra: { pulse: '1:1 2:1 1:1 2:1 1:1 2:1' },
    },
  },
  form: 'A B A:canon C A:orn,thirds B:swap C:sixths',
};
export default theme;
