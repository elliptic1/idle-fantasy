import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Sea guardian: C# Phrygian in a slow, heaving 12/8. The leitmotif is
// inverted and augmented (two 12/8 bars), sinking instead of rising. The
// Phrygian bII is the Neapolitan (D major, N6); the cadence is a German
// augmented sixth (A–C#–E–G) to a borrowed major V (G#). That V falls
// deceptively to A major, which becomes the new tonic of B (pivot VI = I);
// B's last chord turns into G#7 to drag us back down. Gongs and timpani.
const heave = [3, 3, 2, 1, 3, 6, 3, 3];

const theme: ThemeDef = {
  id: 'seaGuardian',
  title: 'The Deep One Rises (Sea Guardian)',
  tonic: 'C#',
  mode: 'phrygian',
  bpm: 252,
  meter: { beats: 12, unit: 8, steps: 2, groups: [3, 3, 3, 3] },
  verb: 0.3,
  echo: 0.14,
  mood: 'Vast and heaving: something enormous under the hull',
  motif: 'Inverted and augmented in 12/8 (sinking fifth) in C# Phrygian; original direction augmented in A major after a deceptive cadence (B); inverted head fragments over a i–bII vamp (C).',
  channels: [
    { role: 'lead', inst: 'pulse25', vol: 0.8, pan: 0.12, octave: 5, alt: 'choir' },
    { role: 'counter', inst: 'reed', vol: 0.45, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.75, voices: 3, octave: 4 },
    { role: 'bass', inst: 'fmbass', vol: 0.8 },
    { role: 'arp', inst: 'harp', vol: 0.35, pan: -0.35, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.6 },
    { role: 'drums', inst: 'tri', vol: 0.4, layer: 1 },
    { role: 'drone', inst: 'drone', vol: 0.6, layer: 2, octave: 2 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i | iv VI | II vii | N6 | i | i iv | Ger6:18 V:6 | V',
      lead: hero({ rhythm: heave, unit: 2, tail: 0, invert: true }) + ' | 2:6 1:6 7,:6 1:6 | 2:12 r:12 | ' +
        hero({ rhythm: heave, unit: 2, tail: 0, start: -7 }) + ' | 1:6 6,:6 #4,:6 5,:6 | 5,:12 r:12',
      counter: 'guide',
      bass: 'R:6 5:6 8:6 5:6',
      arp: '0:2 1:2 2:2 1^:2 2:2 1:2',
      drone: '1:24',
      drums: 'g.h.h.s.h.h.k.h.h.s.h.h.k.h.h.s.h.h.k.h.h.s.h.h.',
      fill: 'k.h.h.s.h.h.T.T.T.TTTTTT',
      drumsHi: 'h.hhh.h.hhh.h.hhh.h.hhh.',
    },
    B: {
      tonic: 'A',
      mode: 'ionian',
      bars: 8,
      chords: 'I | V ii | IV vi | V/V V | bVII iv | IV I | vi iii | iii',
      lead: hero({ rhythm: heave, unit: 2, tail: 0, start: -7 }) + ' | 6,:6 5,:6 4,:6 3,:6 | 2,:12 5,,:12 | ' +
        '1:6 b7,:6 b6,:6 5,:6 | 4,:12 3,:12 | 1:12 3,:12 | 7,:24',
      counter: 'canon:6:-7',
      bass: 'R:12 5:6 8:6',
      arp: '0:2 2:2 1^:2 2:2 0^:2 2:2',
      drone: '1:24',
      drums: 'k.h.h.s.h.h.k.h.h.s.h.h.',
      fill: 'k.h.h.s.h.h.T.T.T.TTTTTT',
      drumsHi: 'h.hhh.h.hhh.h.hhh.h.hhh.',
    },
    C: {
      bars: 4,
      chords: 'i | II | i | II',
      lead: '1:12 r:12 | 2:12 r:12 | 1:6 4,:6 5,:12 | 2:24',
      bass: 'R:12 R:12',
      pad: 'hold',
      drone: '1:24',
      drums: 'g...........T.....T.....',
      drumsHi: 'p.p.p.p.p.p.p.p.p.p.p.p.',
    },
  },
  form: 'C A B A:prep,thirds C:halfdrums A:swap,orn,sixths',
};
export default theme;
