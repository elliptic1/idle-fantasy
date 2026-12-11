import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Airship: "Over the Clouds". Eb Lydian in a driving 4/4 at 138 bpm. A
// sixteenth-note harp/pulse "propeller" arpeggio spins under everything,
// and wind sweeps open the phrases. The Lydian II (F major, A natural) is
// the lift: I–II is the sound of leaving the ground.
//   intro - the propeller spins up over I–II.
//   A     - the leitmotif augmented two-fold on brass, starting high on the
//           5th, so its rising fifth becomes a slow climb (Bb→F); the answer
//           arpeggiates I, iii and II up to the C above, and V7/V (F7) leads
//           to V7. The last note (D) fits V7 of Eb, G or F, so every 'prep'
//           into the next key sits under it.
//   B     - chromatic-mediant lift to G major (prepared by D7): the motif
//           inverted from the top D, V7/V (A7) and a borrowed bVII (F).
//   C     - "above the clouds": back in Eb, the motif augmented in low brass
//           under a descant, then modal mixture (bVI–bVII–iv–V7).
// A returns lifted a whole tone (F Lydian), and the canon on B (G major,
// II of F) carries the climb on; its closing D major slides up a semitone
// into the Eb intro at the loop seam.
const prop = '0 1 2 0^ 1^ 0^ 2 1';
const theme: ThemeDef = {
  id: 'airship',
  title: 'Over the Clouds (Airship)',
  tonic: 'Eb',
  mode: 'lydian',
  bpm: 138,
  meter: { beats: 4, unit: 4, steps: 4 },
  verb: 0.26,
  echo: 0.16,
  mood: 'Soaring airship flight: a spinning propeller arpeggio, wind sweeps and a broad brass tune over the whole world',
  motif: 'Augmented two-fold on brass from the 5th in Eb Lydian (A); inverted from the top in G major (B); augmented in low brass beneath a descant (C); lifted a whole tone to F Lydian.',
  channels: [
    { role: 'lead', inst: 'brass', vol: 0.85, pan: 0.1, octave: 4, alt: 'strings' },
    { role: 'counter', inst: 'strings', vol: 0.45, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.55, voices: 3, octave: 4 },
    { role: 'bass', inst: 'pickbass', vol: 0.8 },
    { role: 'arp', inst: 'pulse25', vol: 0.28, pan: -0.35, octave: 4 },
    { role: 'perc', inst: 'brass', vol: 0.5, id: 'low', octave: 3, pan: 0.2 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'squarebass', vol: 0.3, layer: 2, id: 'drive', octave: 2 },
  ],
  sections: {
    intro: {
      bars: 2,
      chords: 'I | II',
      bass: 'R:2 R:2 8:2 R:2 5:2 R:2 8:2 5:2',
      pad: 'x:6 x:6 x:4',
      arp: prop,
      drums: 'w.......k.k.s...',
      fill: 'k...s...s.s.ssss',
    },
    A: {
      bars: 8,
      chords: 'I | vi | II | V | I | iii | II | V7/V V7',
      lead: hero({ unit: 4, start: 4 }) +
        " | 1':4 3':4 5':8 | 5':6 4':2 3':8 | 2':4 4':4 6':8 | 6':8 7':8",
      counter: 'guide',
      bass: 'R:2 R:2 8:2 R:2 5:2 R:2 8:2 5:2',
      pad: 'x:6 x:6 x:4',
      arp: prop,
      drums: 'w...s..kk.k.s...' + 'k...s..kk.k.s.k.',
      fill: 'k...s.s.ssssm.l.',
      drumsHi: 'h.hhh.hhh.hhh.hh',
      extra: { drive: '1:2 1:2 5:2 1:2' },
    },
    B: {
      tonic: 'G',
      mode: 'ionian',
      bars: 8,
      chords: 'I | vi | IV | V7/V | V | iii | IV bVII | V',
      lead: hero({ unit: 2, invert: true, start: 11 }) +
        " | 6':6 5':2 4':8 | 3':4 #4':4 6':8 | " +
        hero({ unit: 2, start: 8, take: 5, tail: 0 }) +
        " | 3':8 7:4 5':4 | 1':4 6:4 2':4 4':4 | 5:12 r:4",
      counter: 'guide',
      bass: 'R:4 5:2 8:2 R:4 5:4',
      pad: 'hold',
      arp: '0 1 2 1 0^ 1 2 1',
      drums: 'w...h.s.h.k.s.h.' + 'k...h.s.h.k.s.hh',
      fill: 'k.s.s.s.ssssm.l.',
      drumsHi: 'hhhhhhhhhhhhhhhh',
      extra: { drive: '1:4 5:4' },
    },
    C: {
      mode: 'ionian',
      bars: 8,
      chords: 'I | IV | V | iii | bVI | bVII | iv | V7',
      lead: "3':8 2':4 1':4 | 1':8 6:8 | 7:8 2':8 | 5':12 r:4 | " +
        "b6':8 5':4 b3':4 | 4':8 2':4 b7:4 | 1':8 b6:8 | 5:8 7:8",
      counter: 'sixths',
      bass: 'R:8 5:4 A:4',
      pad: 'hold',
      arp: '0 2 1 2 0^ 2 1 2',
      drums: 'w...............' + 'k.......s.......',
      fill: 'k...s...s.s.ssss',
      drumsHi: 'p.p.p.p.p.p.p.p.',
      extra: {
        low: hero({ unit: 4 }) + ' | b6:16 | b7:16 | 4:16 | 5:16',
        drive: '1:8 5:8',
      },
    },
  },
  form: 'intro A A:thirds B:prep A:prep,orn,swap C A:up2,prep,sixths B:canon',
};
export default theme;
