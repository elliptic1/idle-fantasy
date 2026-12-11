import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Title: "Dawn of the Heroes". An original composition for Idle Fantasy (no
// third-party material; CC0 like the rest of the game's procedural score).
// Plays from the very first frame of the splash screen.
//
// Form (32 bars at 92 bpm, about 83 s, loops seamlessly back to bar 1):
//   P  - prelude: a harp sweeps the chord up two octaves and back in
//        sixteenths over a held bass (I bVII IV I vi iii IV Vsus4-V); the
//        heroes' leitmotif enters in augmentation on the flute halfway.
//   A  - the soaring tune on brass: a rising A-D-F#-A fanfare, a reach up to
//        the 6th, the borrowed bVII and V/V lifting into a half cadence.
//   B  - Bb major (bVI of D, the classic heroic side-step): the leitmotif
//        inverted on the flute, a canon below; the last chord becomes A7 to
//        swing back home ('prep' on A2).
//   A2 - the answer phrase, higher, landing on D: the downbeat of the
//        prelude follows on the same tonic, so the loop seam is a full cadence.
const theme: ThemeDef = {
  id: 'title',
  title: 'Dawn of the Heroes (Title)',
  tonic: 'D',
  mode: 'ionian',
  bpm: 92,
  meter: { beats: 4, unit: 4, steps: 4 },
  verb: 0.32,
  echo: 0.14,
  mood: 'Grand, heroic overture: a harp prelude rising into a soaring brass tune',
  motif: 'Augmented four-fold on the flute over the harp prelude; inverted in Bb major in B with a canon; the A tunes open with its rising fifth.',
  channels: [
    { role: 'lead', inst: 'brass', vol: 0.85, pan: 0.1, octave: 5, alt: 'flute' },
    { role: 'counter', inst: 'pulse12', vol: 0.42, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'strings', vol: 0.7, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.85 },
    { role: 'arp', inst: 'harp', vol: 0.5, pan: -0.3, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
  ],
  sections: {
    P: {
      bars: 8,
      chords: 'I | bVII | IV | I | vi | iii | IV | Vsus4 V',
      lead: 'r:16 | r:16 | r:16 | r:16 | ' + hero({ unit: 4 }),
      bass: 'R:16',
      arp: '0 1 2 0^ 1^ 2^ 0^^ 1^^ 2^^ 1^^ 0^^ 2^ 1^ 0^ 2 1',
      drums: 'T...............',
      fill: 'T.......T.T.TTTT',
      drumsHi: '........j.......',
    },
    A: {
      bars: 8,
      chords: 'I | IV | V | vi | IV | bVII | V/V | V7',
      lead: '5,:2 1:2 3:4 5:8 | 6:6 5:2 4:4 6:4 | 5:8 2:4 3:2 4:2 | 3:12 r:4 | ' +
        "4:4 6:4 1':6 7:2 | 1':4 b7:4 5:4 4:4 | 2:6 3:2 #4:4 6:4 | 5:12 r:4",
      counter: 'guide',
      bass: 'R:4 5:4 8:4 5:4',
      arp: '0 1 2 1^ 0^ 2 1 2',
      drums: 'k...s...k.k.s...',
      fill: 'k...s.s.ssssssss',
      drumsHi: 'h.h.h.h.h.h.h.h.',
    },
    B: {
      tonic: 'Bb',
      bars: 8,
      chords: 'I | IV | ii7 | V7 | I | vi | IV | V',
      lead: hero({ invert: true, start: 4, unit: 2 }) + ' | 2:4 4:4 6:4 5:4 | 5:12 r:4 | ' +
        hero({ start: 2, unit: 2 }) + " | 4:4 6:4 1':4 6:4 | r:16",
      counter: 'canon:8:-7',
      bass: 'R:8 5:4 A:4',
      arp: '0 2 1^ 2 0^ 2 1^ 2',
      drums: 'k.......s.......',
      fill: 'k...s...s.s.ssss',
      drumsHi: 'h...h...h...h...',
    },
    A2: {
      bars: 8,
      chords: 'I | IV | iii | vi | IV | I^1 | ii7 V7 | I',
      lead: "5,:2 1:2 3:4 5:8 | 6:6 5:2 4:4 6:4 | 7:8 6:4 5:4 | 6:12 5:2 6:2 | " +
        "1':8 6:4 4:4 | 5:4 1':4 3':8 | 2':6 1':2 7:4 6:4 | 1':12 r:4",
      counter: 'thirds',
      bass: 'R:4 R:2 5:2 8:4 A:4',
      arp: '0 1 2 1^ 0^ 2 1 2',
      drums: 'k...s...k.k.s..k',
      fill: 'k...s...s.s.cccc',
      drumsHi: 'hhh.hhh.hhh.hhh.',
    },
  },
  form: 'P:swap A B:swap A2:prep',
};
export default theme;
