import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Prologue: A minor, slow. The leitmotif is not yet whole: it emerges in
// fragments (two notes, then three) over i–VI–iv–V with the harmonic-minor
// E major turn, then sounds complete in A. B moves to the relative C major
// (pivot: III = I) and ends on V/vi (E major) to fall back into A minor.
const frag2 = hero({ take: 2, rhythm: [4, 4], tail: 0 });
const frag3 = hero({ take: 3, rhythm: [2, 2, 4], tail: 0 });

const theme: ThemeDef = {
  id: 'prologue',
  title: 'Before the Mist (Prologue)',
  tonic: 'A',
  mode: 'aeolian',
  bpm: 66,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.34,
  echo: 0.18,
  mood: 'Hushed, expectant: a story about to begin',
  motif: 'Fragmented: first the rising fifth alone, then three notes, then the whole motif in A minor; whole again in relative C major in B.',
  channels: [
    { role: 'lead', inst: 'flute', vol: 0.8, pan: 0.15, octave: 4, alt: 'ocarina' },
    { role: 'counter', inst: 'pulse12', vol: 0.4, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.75, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.8 },
    { role: 'arp', inst: 'glass', vol: 0.35, pan: -0.35, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.4 },
    { role: 'drums', inst: 'tri', vol: 0.3, layer: 1 },
    { role: 'drone', inst: 'drone', vol: 0.6, layer: 2, octave: 2 },
  ],
  sections: {
    S: {
      bars: 4,
      chords: 'i | VI | iv | V',
      lead: `${frag2} | r:8 | ${hero({ take: 2, rhythm: [4, 4], tail: 0, start: 3 })} | r:8`,
      bass: 'R:8',
      arp: '0:2 1:2 2:2 1:2',
      drums: 'k.......',
      drumsHi: '....h...',
      drone: '1:8',
    },
    T: {
      bars: 4,
      chords: 'i | iv | VI | V',
      lead: `${frag3} | r:8 | ${hero({ take: 3, rhythm: [2, 2, 4], tail: 0, start: 2 })} | #7,:8`,
      bass: 'R:6 5:2',
      arp: '0:2 1:2 2:2 0^:2',
      drums: 'k.......',
      fill: 'k...k.k.',
      drumsHi: '..h...h.',
      drone: '1:8',
    },
    A: {
      bars: 8,
      chords: 'i | VI | iv ii° | V | III | VII | iv V7 | i',
      lead: hero() + ' | 6:2 5:2 4:2 2:2 | #7,:2 2:2 #7,:4 | ' + hero({ start: 2 }) + ' | 4:2 3:2 2:2 #7,:2 | 1:6 r:2',
      counter: 'guide',
      bass: 'R:4 5:4',
      arp: '0 1 2 1 0^ 1 2 1',
      drums: 'k.......k...s...',
      fill: 'k...s.s.',
      drumsHi: 'h...h...',
      drone: '1:8',
    },
    B: {
      tonic: 'C',
      mode: 'ionian',
      bars: 8,
      chords: 'I | V I | vi ii | iii | V | ii | IV bVII | V/vi',
      lead: hero() + ' | 6:2 5:1 4:1 3:2 2:2 | 3:4 r:4 | ' + hero({ start: 4 }) + ' | 4:2 3:2 2:2 1:2 | #5:4 r:4',
      counter: 'canon:4:-7',
      bass: 'R:2 5:2 8:2 5:2',
      arp: '0 1 2 1^ 2 1 0^ 1',
      drums: 'k...s...k.k.s...',
      fill: 'k.s.s.ss',
      drumsHi: 'h.h.h.h.',
      drone: '5:8',
    },
  },
  form: 'S T A B A:orn,thirds',
};
export default theme;
