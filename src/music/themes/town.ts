import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Towns: Bb major with a light swing, as a seven-part rondo (A B A C A B A).
// The leitmotif is in diminution, in sixteenths, so the whole motif fits in
// one jaunty bar, and it is sequenced up a third and a fourth. Secondary
// dominants (V7/ii, V7/V, V/V) colour every phrase, and the bass walks with
// chromatic approach notes. B is in F (the dominant), reached and left
// through F7 (I7 = V7 of Bb). C is in G Dorian (the relative minor) with a
// borrowed iv. The final A lifts a whole tone with dominant preparation.
const theme: ThemeDef = {
  id: 'town',
  title: 'Town Square',
  tonic: 'Bb',
  mode: 'ionian',
  bpm: 108,
  meter: { beats: 4, unit: 4, steps: 4 },
  swing: 0.2,
  verb: 0.18,
  echo: 0.1,
  mood: 'Cosy, bustling market square: swung, walking bass, friendly',
  motif: 'Diminution (sixteenths, one bar), sequenced up a 3rd and a 4th (A); inverted and answered by the e-piano (B); in G Dorian, then inverted over a borrowed iv (C).',
  channels: [
    { role: 'lead', inst: 'reed', vol: 0.9, pan: 0.12, octave: 5, alt: 'accordion' },
    { role: 'counter', inst: 'epiano', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'pad', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'drums', inst: 'tri', vol: 0.45 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'perc', inst: 'brass', vol: 0.28, layer: 2, id: 'horns', octave: 4, pan: 0.25 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'I | vi | V7/ii | ii | I | IV V7/V | ii V7 | I',
      lead: hero() + ' | ' + hero({ start: 2 }) + ' | #5:4 6:2 #5:2 3:4 5:4 | 2:4 4:4 3:2 2:2 1:4 | ' +
        hero() + ' | ' + hero({ start: 3 }) + ' | 1:4 6,:4 2:4 7,:4 | 1:8 r:8',
      counter: 'guide',
      bass: 'R:4 3:4 5:4 A:4',
      pad: '.:4 x:3 .:1 .:4 x:3 .:1',
      drums: 'k...h.hhs...h.h.',
      fill: 'k...s.s.s.ssssss',
      drumsHi: 'p.p.p.p.p.p.p.p.',
      extra: { horns: 'r:4 5:2 r:2 r:4 5:2 r:2' },
    },
    B: {
      tonic: 'F',
      bars: 8,
      chords: 'I | V7 I | ii | V/V | IV V | ii V | ii7 V7 | I7',
      lead: hero({ invert: true }) + ' | r:16 | ' + hero({ invert: true, start: 1 }) + ' | r:16 | ' +
        "3:2 4:2 5:2 6:2 5:4 3:4 | 4:2 5:2 6:2 7:2 1':8 | 6:4 4:4 5:4 3:4 | 1:8 r:8",
      counter: "r:16 | 5:4 4:2 3:2 2:4 1:4 | r:16 | 1':4 7:2 6:2 5:4 #4:4 | r:16 | r:16 | r:16 | r:16",
      bass: 'R:4 5:4 8:4 A:4',
      pad: '.:4 x:3 .:1 .:4 x:3 .:1',
      drums: 'k...h.hhs...h.hh',
      fill: 'k...s.s.s.ssssss',
      drumsHi: 'p.p.p.p.p.pp.p.p',
      extra: { horns: 'r:4 5:2 r:2 r:4 3:2 r:2' },
    },
    C: {
      tonic: 'G',
      mode: 'dorian',
      bars: 8,
      chords: 'i | III | v | IV | iv | i7 | IV VII | VII7',
      lead: hero() + ' | ' + hero({ start: 2 }) + ' | ' + hero({ start: 4 }) + ' | 6:4 5:4 4:8 | ' +
        hero({ invert: true }) + ' | 1:4 3:4 5:4 7:4 | 6:8 4:8 | 7:8 r:8',
      counter: 'canon:8:-7',
      bass: 'R:4 5:4 R:4 A:4',
      pad: '.:4 x:3 .:1 .:4 x:3 .:1',
      drums: 'k.....hhs...h.h.',
      fill: 'k...s.s.s.ssssss',
      drumsHi: 'p.ppp.p.p.ppp.p.',
      extra: { horns: 'r:4 1:2 r:2 r:4 5:2 r:2' },
    },
  },
  form: 'A B A:thirds C A:orn,swap B:canon A:up2,prep,oct',
};
export default theme;
