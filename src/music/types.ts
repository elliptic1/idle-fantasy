// Data model for composed themes. A theme is written by hand as sections
// (Roman-numeral progressions + melodies in scale degrees + accompaniment
// patterns) and a form; src/music/compose.ts turns it into a flat event score.

import type { ModeName } from './theory';
import type { InstId, DrumId } from './synth';

/** Overworld regions: each has a day theme (hand-written) plus derived night and battle versions
 *  (src/music/variants.ts). */
export type RegionId =
  | 'meadow' | 'forest' | 'desert' | 'swamp' | 'snow' | 'volcanic'
  | 'shoals' | 'steppe' | 'crater' | 'veil' | 'ocean'
  // The lands (Todd 2026-12-17): one walking theme per band of the world, plus the isles.
  | 'homeland' | 'wildmarch' | 'oldkingdoms' | 'fallen' | 'strange' | 'lastdark' | 'isles';
export type VariantKind = 'night' | 'battle';

export type BaseThemeId =
  | 'title' | 'prologue' | 'camp'
  | RegionId
  | 'dread' | 'maelstrom'
  | 'town' | 'port' | 'dungeon'
  | 'battle' | 'seaBattle' | 'guardian' | 'seaGuardian'
  | 'rain' | 'airship';

export type ThemeId = BaseThemeId | `${RegionId}Night` | `${RegionId}Battle`;

export type Role = 'lead' | 'counter' | 'pad' | 'bass' | 'arp' | 'drums' | 'drone' | 'perc';

export interface Meter {
  /** Beats per bar in `unit`s: 4/4 → 4, 3/4 → 3, 6/8 → 6, 7/8 → 7, 5/4 → 5. */
  beats: number;
  unit: 4 | 8;
  /** Sequencer steps per beat unit (2 = eighths in x/4, 16ths in x/8). */
  steps: number;
  /** Accent grouping in beat units, e.g. [2,2,3] for 7/8 or [3,3] for 6/8. */
  groups?: number[];
}

export interface ChannelDef {
  role: Role;
  inst: InstId;
  vol?: number;
  pan?: number;
  /** Base octave for melodic degree tokens (lead/counter) or voicing range anchor. */
  octave?: number;
  /** Danger layer: 0 always on, 1 joins at moderate danger/combat, 2 at high danger. */
  layer?: 0 | 1 | 2;
  /** Alternate instrument used when a form entry asks for `swap`. */
  alt?: InstId;
  /** Voices for pad channels (default 3). */
  voices?: number;
  /** Channel id; several channels may share a role (e.g. two 'perc'). */
  id?: string;
}

export interface SectionDef {
  /** Section key; defaults to the theme key. */
  tonic?: string;
  mode?: ModeName;
  bars: number;
  /** Roman numerals; `|` separates bars, chords in a bar split it evenly
   *  unless given `:steps`. A bar of `%` repeats the previous chord. */
  chords: string;
  /** Lead melody in degree tokens (see compose.ts). Omit for tacet. */
  lead?: string;
  /** Counter-melody: degree tokens, or a derived line:
   *  'thirds' (diatonic 3rd below the lead), 'sixths', 'canon:<delaySteps>:<degreeShift>',
   *  'guide' (held 3rds/7ths of the chords). */
  counter?: string;
  /** Bass pattern per bar (tokens R 3 5 7 8 A P . with :steps), see compose.ts. */
  bass?: string;
  /** Pad rhythm per bar: 'hold' or tokens x/. with :steps. */
  pad?: string;
  /** Arpeggio pattern per bar: chord-tone indices 0.. with ^/_ and :steps. */
  arp?: string;
  /** Drum pattern: one char per step, length a multiple of the bar. */
  drums?: string;
  /** Replaces the last bar of drums in this section. */
  fill?: string;
  /** Extra drum line that sits on layer 1 (danger/combat energy). */
  drumsHi?: string;
  /** Drone/pedal tokens (degree tokens) for the drone channel. */
  drone?: string;
  /** Free melodic line for a 'perc' or extra channel keyed by channel id. */
  extra?: Record<string, string>;
}

export interface FormEntry {
  section: string;
  /** Variation ops: oct, orn, thirds, sixths, canon, nolead, nodrums, halfdrums,
   *  swap, up1, up2, up3, dn2, prep (dominant preparation into this entry's key),
   *  thin (pad+bass only), motifbass (bass doubles the lead two octaves down). */
  ops: string[];
}

export interface ThemeDef {
  id: ThemeId;
  title: string;
  tonic: string;
  mode: ModeName;
  bpm: number;
  meter: Meter;
  /** 0..0.33 delay of off-beat eighths (swing feel). */
  swing?: number;
  channels: ChannelDef[];
  sections: Record<string, SectionDef>;
  /** Form as a string: 'A B A:orn,thirds C A:up2,prep,oct'. */
  form: string;
  /** Loudness trim (linear) found by the offline loudness pass. */
  gain?: number;
  /** Reverb and echo send amounts for this theme. */
  verb?: number;
  echo?: number;
  /** Short note on character, shown in the audition page. */
  mood: string;
  /** How the heroes' leitmotif appears (documentation + audition readout). */
  motif: string;
}

// ---------------------------------------------------------------------------
// Compiled score
// ---------------------------------------------------------------------------

export interface NoteEv {
  /** Onset in steps from the start of the score (may be fractional with swing). */
  t: number;
  /** Duration in steps. */
  d: number;
  ch: number;
  midi: number;
  vel: number;
  /** Play on the channel's alternate instrument (form op `swap`). */
  alt?: boolean;
}
export interface DrumEv { t: number; ch: number; drum: DrumId; vel: number }
export type ScoreEv = NoteEv | DrumEv;

export interface ChordSpan {
  t: number;
  d: number;
  symbol: string;
  key: string;
  bass: number;
  voices: number[];
  tags: string[];
}

export interface SectionSpan { t: number; d: number; name: string; key: string; ops: string[] }

export interface Score {
  id: ThemeId;
  stepSec: number;
  stepsPerBar: number;
  totalSteps: number;
  events: ScoreEv[];
  chords: ChordSpan[];
  sections: SectionSpan[];
}
