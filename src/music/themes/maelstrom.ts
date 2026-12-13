import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Maelstrom waters (a Dread zone at sea): swirling 6/8 arpeggios on Bb.
// A is whole-tone: the motif's rising fifth becomes an augmented fifth over
// two augmented triads (I+, II+). B is the Bb octatonic, with major triads
// a minor third apart (I, III, #IV, #VI). C is the "eye of the storm",
// Bb Phrygian with Neapolitan II chords and an inverted motif. The keys
// shift by changing collection over the shared tonic Bb.
const R68 = [2, 1, 1, 1, 1, 3, 1, 2];
const theme: ThemeDef = {
  id: 'maelstrom',
  title: 'The Maelstrom',
  tonic: 'Bb',
  mode: 'wholeTone',
  bpm: 192,
  meter: { beats: 6, unit: 8, steps: 2, groups: [3, 3] },
  verb: 0.34,
  echo: 0.22,
  mood: 'Spinning, dizzy and dangerous: whirlpool arpeggios in symmetric scales',
  motif: 'In whole-tone degrees (fifth → augmented fifth) in 6/8 (A), octatonic and sequenced up (B), inverted in Bb Phrygian (C).',
  channels: [
    { role: 'lead', inst: 'strings', vol: 0.8, pan: 0.1, octave: 4, alt: 'reed' },
    { role: 'counter', inst: 'choir', vol: 0.5, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.65, voices: 3, octave: 4 },
    { role: 'bass', inst: 'fmbass', vol: 0.75 },
    { role: 'arp', inst: 'harp', vol: 0.4, pan: -0.4, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.35, layer: 1 },
    { role: 'perc', inst: 'brass', vol: 0.3, layer: 2, id: 'horn', octave: 3, pan: 0.2 },
  ],
  sections: {
    A: {
      bars: 8,
      chords: 'I+ | II+ | II+ | II+ | I+ | I+ | VII+ | I+',
      lead: hero({ unit: 2, rhythm: R68, tail: 0, scaleLen: 6 }) + ' | ' +
        hero({ unit: 2, rhythm: R68, tail: 0, scaleLen: 6, start: 1 }) + ' | ' +
        hero({ unit: 2, rhythm: R68, tail: 0, scaleLen: 6, invert: true }) + ' | 5:12 | r:12',
      counter: 'guide',
      bass: 'R:6 5:6',
      arp: '0 1 2 0^ 1^ 2^ 0^^ 2^ 1^ 0^ 2 1',
      drums: 'w..h..s..h..k..h..s..hhh',
      fill: 'llmmiiiimmll',
      drumsHi: 'l..m..i..m..',
      extra: { horn: '1:12' },
    },
    B: {
      mode: 'octatonic',
      bars: 8,
      chords: 'I | #IV | III | #VI | I | III | #IV | I',
      lead: hero({ unit: 2, rhythm: R68, tail: 0, scaleLen: 8 }) + ' | ' +
        hero({ unit: 2, rhythm: R68, tail: 0, scaleLen: 8, start: 2 }) + ' | ' +
        hero({ unit: 2, rhythm: R68, tail: 0, scaleLen: 8, invert: true }) + ' | ' +
        hero({ unit: 2, take: 3, rhythm: [4, 4, 4], tail: 0, scaleLen: 8 }),
      counter: 'guide',
      bass: 'R:3 8:3 R:3 5:3',
      arp: '0 2 1^ 2 0^ 2 1^ 2^ 0^ 2 1 2',
      drums: 'k..h..s..h.h',
      fill: 'llmmiiiimmll',
      drumsHi: 'l..m..i..mii',
      extra: { horn: '1:6 5:6' },
    },
    C: {
      mode: 'phrygian',
      bars: 8,
      chords: 'i | vii | II | vii | VI | II | II | i',
      lead: hero({ unit: 2, rhythm: R68, tail: 0, invert: true }) + ' | 2:6 1:6 | 7,:12 | ' +
        hero({ unit: 2, rhythm: R68, tail: 0, start: 4 }) + ' | 2:6 1:6 | 1:12',
      counter: 'r:12 | r:12 | 4,:6 3,:6 | 2,:12 | r:12 | r:12 | 6,:6 5,:6 | 5,:12',
      bass: 'R:12',
      pad: 'hold',
      arp: '0:2 1:2 2:2 1^:2 2:2 1:2',
      drums: 'w...........',
      fill: 'g...........',
      drumsHi: 'k.....h.....',
      extra: { horn: '1:12' },
    },
  },
  form: 'A B A:oct C B:canon,orn C:swap A:thirds,orn',
};
export default theme;
