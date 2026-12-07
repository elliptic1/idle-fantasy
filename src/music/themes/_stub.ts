import { hero } from '../leitmotif';
import type { ModeName } from '../theory';
import type { ThemeDef, ThemeId } from '../types';

/** Temporary placeholder theme (replaced as themes are composed). */
export function stub(id: ThemeId, tonic: string, mode: ModeName): ThemeDef {
  return {
    id, title: id, tonic, mode, bpm: 100, meter: { beats: 4, unit: 4, steps: 2 },
    mood: 'placeholder', motif: 'placeholder',
    channels: [
      { role: 'lead', inst: 'pulse25', octave: 5 },
      { role: 'pad', inst: 'pad' },
      { role: 'bass', inst: 'bass' },
    ],
    sections: { A: { bars: 4, chords: 'i | iv | v | i', lead: hero() + ' | ' + hero({ invert: true }), bass: 'R:4 5:4' } },
    form: 'A',
  };
}
