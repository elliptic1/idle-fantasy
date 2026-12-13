// Per-theme loudness trims (linear), measured by tools/music-loudness.ts so
// every theme sits at the same RMS (±1 dB). Regenerate after recomposing.
import type { ThemeId } from './types';

export const LEVELS: Partial<Record<ThemeId, number>> = {
  title: 0.896,
  prologue: 0.775,
  camp: 0.716,
  meadow: 0.91,
  forest: 0.879,
  desert: 0.992,
  swamp: 1.013,
  snow: 0.723,
  volcanic: 1.02,
  shoals: 0.917,
  steppe: 0.874,
  crater: 0.767,
  veil: 0.722,
  dread: 1.48,
  maelstrom: 1.26,
  ocean: 1.132,
  town: 1.022,
  port: 1.287,
  dungeon: 0.751,
  battle: 0.998,
  seaBattle: 0.982,
  guardian: 1.029,
  seaGuardian: 1.041,
  rain: 0.817,
  airship: 1.865,
};
