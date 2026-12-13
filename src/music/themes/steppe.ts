import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Skyspire Steppe: D Lydian dominant (Lydian b7, 4th mode of A melodic
// minor) in 5/4 (3+2). An open-fifth plucked ostinato and a drone; wind
// gusts on the drums. The leitmotif is re-barred in 5/4, then augmented in
// low brass beneath the ostinato in B (A Dorian, pivot v = i), which returns
// via V7/IV (A7 → D). C inverts it.
const r54 = [3, 2, 1, 1, 3, 3, 1, 6];
const theme: ThemeDef = {
  id: 'steppe',
  title: 'Skyspire Steppe',
  tonic: 'D',
  mode: 'lydianDominant',
  bpm: 120,
  meter: { beats: 5, unit: 4, steps: 2, groups: [3, 2] },
  verb: 0.32,
  echo: 0.22,
  mood: 'Wind-carved pillars under a violet sky: open fifths, 5/4 lope, gusting wind',
  motif: 'Re-barred in 5/4 in D Lydian dominant (#4 and b7 both heard); augmented in low brass under the ostinato in A Dorian (B); inverted from the octave (C).',
  channels: [
    { role: 'lead', inst: 'ocarina', vol: 0.8, pan: 0.12, octave: 5, alt: 'pulse25' },
    { role: 'counter', inst: 'flute', vol: 0.45, pan: -0.25, octave: 4 },
    { role: 'pad', inst: 'strings', vol: 0.6, voices: 3, octave: 4 },
    { role: 'bass', inst: 'bass', vol: 0.8 },
    { role: 'drone', inst: 'drone', vol: 0.5, octave: 2 },
    { role: 'perc', inst: 'pluck', vol: 0.4, id: 'ost', octave: 4, pan: -0.35 },
    { role: 'perc', inst: 'brass', vol: 0.55, id: 'low', octave: 3 },
    { role: 'drums', inst: 'tri', vol: 0.5 },
    { role: 'drums', inst: 'tri', vol: 0.32, layer: 1 },
    { role: 'perc', inst: 'squarebass', vol: 0.3, layer: 2, id: 'drive', octave: 2 },
  ],
  sections: {
    intro: {
      bars: 2,
      chords: 'I | I',
      bass: 'R:6 5:4',
      drone: '1:10',
      drums: 'w.........k.h.s.k.s.',
      extra: { ost: "1:1 5:1 1':1 5:1 1:1 5:1 2':1 5:1 1':1 5:1" },
    },
    A: {
      bars: 8,
      chords: 'I | I6 | I7 | II | v | II | VII | I7',
      lead: hero({ rhythm: r54, tail: 0 }) + ' | 7:3 6:2 5:1 4:1 3:3 | 2:3 3:2 2:5 | ' + hero({ rhythm: r54, tail: 0, start: 4 }) +
        ' | 2:3 7,:2 b4:5 | 1:10',
      counter: 'guide',
      bass: 'R:6 5:4',
      drone: '1:10',
      drums: 'w.h.s.k.s.' + 'k.h.s.k.s.' + 'k.h.s.k.s.' + 'k.h.s.kss.',
      fill: 'k.m.l.i.mi',
      drumsHi: 'h.hh.hh.hh',
      extra: { ost: "1:1 5:1 1':1 5:1 1:1 5:1 2':1 5:1 1':1 5:1", drive: '1:6 5:4' },
    },
    B: {
      tonic: 'A',
      mode: 'dorian',
      bars: 8,
      chords: 'i | IV | i | IV | VII | IV | i | V7/IV',
      lead: '5:10 | 6:10 | 5:5 3:5 | 4:10 | 2:10 | 3:5 4:5 | 1\':10 | #3:5 7:5',
      counter: 'r:10 | r:10 | r:10 | r:10 | 4:5 5:5 | 6:10 | 5:10 | r:10',
      bass: 'R:6 R:4',
      drone: '1:10',
      drums: 'w.h.s.k.s.' + 'k.h.s.k.s.' + 'k.h.s.k.s.' + 'k.h.s.k.s.',
      fill: 'k.m.l.i.mi',
      drumsHi: 'hhhhhhhhhh',
      extra: {
        ost: "1:1 5:1 1':1 5:1 1:1 5:1 2':1 5:1 1':1 5:1",
        low: hero({ unit: 2, rhythm: r54, tail: 0 }),
        drive: '1:6 5:4',
      },
    },
    C: {
      bars: 4,
      chords: 'I7 | II | VII | I',
      lead: hero({ rhythm: r54, tail: 0, invert: true, start: 7 }) + " | 7:5 2':5 | 1':10",
      counter: 'thirds',
      bass: 'R:6 5:4',
      drone: '1:10',
      drums: 'w.........k...s.....',
      fill: 'k.l.m.i.ii',
      drumsHi: 'h.hh.hh.hh',
      extra: { ost: "1:1 5:1 1':1 5:1 1:1 5:1 2':1 5:1 1':1 5:1", drive: '1:10' },
    },
  },
  form: 'intro A A:thirds B A:orn,swap C B:canon A:up2,prep,orn,thirds C:up2',
};
export default theme;
