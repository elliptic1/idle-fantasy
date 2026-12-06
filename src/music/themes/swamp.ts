import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Moonfen / swamp: G Mixolydian, slow and swung, with blue-note b3 (Bb)
// inflections, a creeping chromatic ostinato and borrowed iv / bVI. The
// leitmotif appears in retrograde with a blue third, then in fragments.
// B pivots on iv (Cm = i of C Dorian) and returns through II7 (= V7 of G).
const theme: ThemeDef = {
  id: 'swamp',
  title: 'Moonfen (Swamp)',
  tonic: 'G',
  mode: 'mixolydian',
  bpm: 80,
  swing: 0.25,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.34,
  echo: 0.2,
  mood: 'Lantern light on black water: a slow, swung bayou blues with a creeping chromatic undertow',
  motif: 'Retrograde with a blue b3 in G Mixolydian; head fragments over iv; inverted and cut to five notes in C Dorian (B), answered by a counter-line.',
  channels: [
    { role: 'lead', inst: 'reed', vol: 0.8, pan: 0.1, octave: 4, alt: 'ocarina' },
    { role: 'counter', inst: 'flute', vol: 0.5, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'perc', inst: 'marimba', vol: 0.35, id: 'ost', octave: 3, pan: -0.2 },
    { role: 'drone', inst: 'drone', vol: 0.45, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'epiano', vol: 0.3, layer: 2, id: 'blue', octave: 5, pan: 0.35 },
  ],
  sections: {
    C: {
      bars: 4,
      chords: 'I | bVI | iv | V7',
      counter: 'guide',
      bass: 'R:4 5:4',
      drone: '1:8',
      drums: 'k.....r.',
      drumsHi: 'p.p.p.p.',
      extra: { ost: '1:2 #1:2 2:2 #1:2', blue: 'r:6 b3:2' },
    },
    A: {
      bars: 8,
      chords: 'I7 | IV7 | I7 | I7 | IV7 | iv | I7 | bVI V7',
      lead: hero({ retro: true, chroma: { 3: -1 } }) + ' | 5:2 b3:1 3:1 1:4 | r:4 7,:2 1:2 | 4:3 4:1 b3:2 1:2 | 4:2 b3:2 1:4 | ' +
        hero({ take: 5, tail: 0 }) + ' | b6:4 5:4',
      counter: 'guide',
      bass: 'R:2 3:2 5:2 A:2',
      drums: 'k.h.s.hk',
      fill: 's.s.ssss',
      drumsHi: 'p.p.p.pp',
      extra: { ost: '1:2 #1:2 2:2 #1:2', blue: 'r:6 b3:2' },
    },
    B: {
      tonic: 'C',
      mode: 'dorian',
      bars: 8,
      chords: 'i7 | IV7 | i7 | IV7 | VII | IV | v | II7',
      lead: hero({ invert: true, take: 5, tail: 0, rhythm: [2, 2, 1, 1, 10], start: 7 }) + ' | r:8 | r:8 | 7:3 6:1 5:4 | 4:2 3:2 4:4 | 5:4 r:4 | 6:2 #4:2 2:4',
      counter: 'r:8 | r:8 | 3:2 4:2 5:4 | 6:2 5:2 4:4 | r:8 | r:8 | 5:8 | r:8',
      bass: 'R:3 5:1 8:2 A:2',
      drone: '1:8',
      drums: 'k...s..k',
      fill: 'k.s.sss.',
      drumsHi: 'p.ppp.pp',
      extra: { ost: '5,:2 #5,:2 6,:2 #5,:2', blue: 'r:6 b3:2' },
    },
  },
  form: 'C A A:orn,thirds B A:swap,halfdrums C:halfdrums B:canon A:up2,prep,oct',
};
export default theme;
