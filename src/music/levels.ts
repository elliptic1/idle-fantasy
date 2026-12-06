// Per-theme loudness trims (linear), measured by tools/music-loudness.ts so
// every theme sits at the same RMS (±1 dB). Regenerate after recomposing.
import type { ThemeId } from './types';

export const LEVELS: Partial<Record<ThemeId, number>> = {
  title: 0.934,
  prologue: 0.784,
  camp: 0.725,
  meadow: 0.93,
  forest: 0.917,
  desert: 1.023,
  swamp: 1.067,
  snow: 0.731,
  volcanic: 1.027,
  shoals: 0.955,
  steppe: 0.917,
  crater: 0.778,
  veil: 0.731,
  dread: 1.325,
  maelstrom: 1.321,
  ocean: 1.165,
  town: 1.055,
  port: 1.308,
  dungeon: 0.757,
  battle: 1.008,
  seaBattle: 0.985,
  guardian: 1.042,
  seaGuardian: 1.082,
};
