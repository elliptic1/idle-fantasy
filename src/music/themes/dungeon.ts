import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Dungeon: D minor sinking into D Phrygian. Over a low D pedal (drone), the
// leitmotif is inverted (the rising fifth becomes a falling fifth) in the low
// register; cadences use the Neapolitan (N6 = Eb/G) and the harmonic-minor
// V7. B is in D Phrygian with the line answered in canon at the octave, half
// a bar later. Water drips (wood block, chimes) and a choir whisper of the
// flat second at high danger.
const theme: ThemeDef = {
  id: 'dungeon',
  title: 'Below the Waystones (Dungeon)',
  tonic: 'D',
  mode: 'aeolian',
  bpm: 72,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.42,
  echo: 0.22,
  mood: 'Damp stone, dripping water, a slow descent',
  motif: 'Inverted in the low register over a tonic pedal (A); inverted from the 5th (A); a canon at the octave in Phrygian (B); inverted head fragments (C).',
  channels: [
    { role: 'lead', inst: 'square', vol: 0.8, pan: 0.1, octave: 4, alt: 'reed' },
    { role: 'counter', inst: 'pulse12', vol: 0.45, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'organ', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.8 },
    { role: 'drone', inst: 'drone', vol: 0.7, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.4, layer: 1 },
    { role: 'perc', inst: 'choir', vol: 0.5, layer: 2, id: 'choir', octave: 3 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'i | iv | III | V | i | VII i | N6 V7 | i',
      lead: hero({ invert: true }) + ' | 3:2 4:2 5:2 6:2 | 5:4 r:4 | ' + hero({ invert: true, start: 4 }) + ' | b2:4 #7,:4 | 1:6 r:2',
      counter: 'guide',
      bass: 'R:8',
      drone: '1:8',
      drums: 'n.......j.....n.',
      drumsHi: 'l...l.m.l...l.m.',
      extra: { choir: '1:8 | b2:8' },
    },
    B: {
      mode: 'phrygian',
      bars: 8,
      chords: 'i II | i | iii | VI | vii iv | II | II vii | i',
      lead: '5:3 4:1 3:2 2:2 | 1:6 r:2 | 3:2 4:2 5:2 7:2 | 6:4 5:4 | ' +
        "1':3 7:1 6:2 5:2 | 4:4 2:4 | 3:2 2:2 1:2 7,:2 | 1:6 r:2",
      counter: 'canon:4:7',
      bass: 'R:6 5:2',
      drone: '1:8',
      drums: 'n.....j.....n...',
      fill: 'n.n.l.l.',
      drumsHi: 'l.m.l...l.m.l.i.',
      extra: { choir: '1:8 | 2:8' },
    },
    C: {
      bars: 4,
      chords: 'i | VI | iv | V7',
      lead: 'r:8 | 1:2 4,:2 5,:4 | r:8 | #7,:8',
      bass: 'R:4 5:4',
      drone: '1:8',
      drums: 'j.......n...n...',
      drumsHi: 'l.......l...m...',
      extra: { choir: '1:16' },
    },
  },
  form: 'C A B A:orn,sixths C:nolead B:swap,oct',
};
export default theme;
