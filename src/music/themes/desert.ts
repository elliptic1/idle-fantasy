import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Amber Dunes / desert: E Phrygian dominant (5th mode of A harmonic minor) in
// 7/8 (2+2+3). The leitmotif is diminished to one 7/8 bar of sixteenths; the
// answers lean on the b2 and the F–G# augmented second. B recentres on the
// iv (A harmonic minor: same pitches, new tonic) and returns through its V,
// which is the desert's own tonic chord.
const r78 = [2, 2, 1, 1, 2, 2, 1, 3];
const theme: ThemeDef = {
  id: 'desert',
  title: 'Amber Dunes (Desert)',
  tonic: 'E',
  mode: 'phrygianDominant',
  bpm: 220,
  meter: { beats: 7, unit: 8, steps: 2, groups: [2, 2, 3] },
  verb: 0.26,
  echo: 0.2,
  mood: 'Heat shimmer and a buried road: limping 7/8 over a drone, reed and koto',
  motif: 'Diminished (sixteenths) into one 7/8 bar in E Phrygian dominant; sequenced up a third over I7; inverted from the 5th; restated in A harmonic minor in B.',
  channels: [
    { role: 'lead', inst: 'reed', vol: 0.8, pan: 0.12, octave: 4, alt: 'koto' },
    { role: 'counter', inst: 'pluck', vol: 0.45, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.65, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'arp', inst: 'koto', vol: 0.4, pan: -0.35, octave: 4 },
    { role: 'drone', inst: 'drone', vol: 0.5, octave: 2 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'tri', vol: 0.3, layer: 2, id: 'drive', octave: 3, pan: 0.3 },
  ],
  sections: {
    C: {
      bars: 4,
      chords: 'I | II | I | II',
      bass: 'R:4 5:4 R:2 8:4',
      drone: '1:14',
      arp: '0 . 1 . 2 . 1^ . 2 . 1 . 0^ .',
      drums: 'k.r.m.r.k.r.mr',
      drumsHi: 'p.p.p.p.p.p.pp',
      extra: { drive: '1:4 2:4 1:6' },
    },
    A: {
      bars: 8,
      chords: 'I | II:4 I:10 | I7 | iv | I | iv | II:8 vii:6 | I',
      lead: hero({ rhythm: r78, tail: 0 }) + ' | 2:2 3:2 4:2 3:2 2:1 1:5 | ' + hero({ rhythm: r78, tail: 0, start: 2 }) +
        " | 1':2 7:2 6:1 5:1 4:2 3:2 4:4 | " + hero({ rhythm: r78, tail: 0, invert: true, start: 4 }) +
        ' | 4:2 6:2 5:1 4:1 3:2 4:6 | 6:2 5:2 4:2 3:2 2:6 | 1:14',
      counter: 'guide',
      bass: 'R:4 5:4 R:2 8:4',
      drone: '1:14',
      arp: '0 . 1 . 2 . 1^ . 2 . 1 . 0^ .',
      drums: 'k.r.m.r.k.r.mr',
      fill: 'kmlmkmlmilmlil',
      drumsHi: 'p.p.p.p.p.p.pp',
      extra: { drive: '1:4 2:4 1:6' },
    },
    B: {
      tonic: 'A',
      mode: 'harmonicMinor',
      bars: 8,
      chords: 'i | iv:8 V:6 | V7 | i | VI | ii° | V7 | V',
      lead: hero({ rhythm: r78, tail: 0 }) + ' | 4:2 3:2 2:2 1:2 7,:6 | 5:4 6:2 5:2 4:2 3:4 | 1:14 | ' +
        '3:2 4:2 5:2 6:2 5:6 | 4:4 3:4 2:6 | 7,:2 1:2 2:2 3:2 2:6 | 7,:14',
      counter: 'sixths',
      bass: 'R:4 5:4 8:6',
      drone: '5:14',
      arp: '0 . 2 . 1^ . 2 . 0^ . 2 . 1 .',
      drums: 'k.r.k.r.m.r.mr',
      fill: 'kmlmkmlmilmlil',
      drumsHi: 'b.p.p.b.p.p.pp',
      extra: { drive: '1:4 5,:4 1:6' },
    },
  },
  form: 'C A A:orn,thirds B A:swap C:halfdrums B:canon A:up2,prep,oct',
};
export default theme;
