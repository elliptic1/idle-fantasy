import { hero } from '../leitmotif';
import type { ThemeDef } from '../types';

// Rain (t390u): Eb major in a slow 4/4 for rainy days, meant to sit under the procedural rain
// (src/music/rain.ts) and leave it room: a sparse electric piano, a warm pad, a soft sub bass and
// the odd harp note, no drums on the base layer. The leitmotif is augmented (one note per half bar)
// and lands on the borrowed iv (Ab minor) like a sigh at the window. B turns to C minor, the
// relative minor, and inverts the motif; its last bar is the dominant that `prep` resolves home.
// A short coda closes on iv–I (plagal, the minor iv borrowed).
const theme: ThemeDef = {
  id: 'rain',
  title: 'Rain on the Roof',
  tonic: 'Eb',
  mode: 'ionian',
  bpm: 64,
  meter: { beats: 4, unit: 4, steps: 2 },
  verb: 0.42,
  echo: 0.24,
  mood: 'A rainy afternoon indoors: slow piano and warm pads that leave room for the rain',
  motif: 'Augmented to half-bar notes over Imaj7–vi–IVmaj7–iv in Eb (A); inverted in C minor (B); the 6–5 sigh becomes the plagal iv–I of the coda.',
  channels: [
    { role: 'lead', inst: 'epiano', vol: 0.8, pan: 0.1, octave: 5, alt: 'celesta' },
    { role: 'counter', inst: 'glass', vol: 0.35, pan: -0.3, octave: 4 },
    { role: 'pad', inst: 'warmpad', vol: 0.85, voices: 3, octave: 4 },
    { role: 'bass', inst: 'subbass', vol: 0.75 },
    { role: 'arp', inst: 'harp', vol: 0.3, pan: -0.2, octave: 4 },
    { role: 'drums', inst: 'tri', vol: 0.22, layer: 1 },
    { role: 'perc', inst: 'strings', vol: 0.22, layer: 2, id: 'swell', octave: 4, pan: 0.25 },
  ],
  sections: {
    intro: {
      bars: 4,
      chords: 'Imaj7 | IVmaj7 | Imaj7 | IVmaj7',
      bass: 'R:8',
      arp: '0:2 . 2:2 . 1^:2',
      extra: { swell: '3:8 | 4:8 | 3:8 | 4:8' },
    },
    A: {
      bars: 8,
      chords: 'Imaj7 | vi | IVmaj7 | iv | Imaj7 | V/vi | vi | V7',
      lead: hero({ unit: 2 }) + ' | 3:4 2:2 1:2 | 7,:6 r:2 | 1:4 6,:4 | 2:6 r:2',
      counter: 'guide',
      bass: 'R:6 5:2',
      arp: '0:2 . 2:2 . 1^:2',
      drumsHi: 'p...p...',
      extra: { swell: '5:8 | 3:8 | 4:8 | 4:8 | 5:8 | 3:8 | 3:8 | 2:8' },
    },
    B: {
      tonic: 'C',
      mode: 'aeolian',
      bars: 8,
      chords: 'i | iv | VII | III | VI | iv | V | V',
      lead: hero({ unit: 2, invert: true, start: 4 }) + ' | 3:4 4:4 | 5:6 r:2 | 4:4 3:2 2:2 | #7,:6 r:2',
      counter: 'thirds',
      bass: 'R:4 5:4',
      arp: '0:2 . 1:2 . 2:2',
      drumsHi: 'p.....p.',
      extra: { swell: '1:8 | 1:8 | 7,:8 | 1:8 | 1:8 | 1:8 | 7,:8 | 7,:8' },
    },
    C: {
      bars: 4,
      chords: 'IVmaj7 | iv | Imaj7 | Imaj7',
      lead: '6:8 | b6:8 | 5:6 r:2 | r:8',
      counter: 'guide',
      bass: 'R:8',
      arp: '0:2 . 2:2 . 1^:2',
      drumsHi: 'p.......',
      extra: { swell: '4:8 | 4:8 | 3:8 | 3:8' },
    },
  },
  form: 'intro A A:swap,orn B A:prep,thirds C',
};
export default theme;
