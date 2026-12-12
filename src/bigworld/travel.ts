// Real travel time (design §11.6, world rev 7). The party covers IDLE_PACE tiles per second of real
// time on average (walking, fights and rests included), a little slower in deserts, swamps, snow and
// highlands, faster on the open sea once it has a ship. The ETA on the Map and the offline walk use
// the same numbers, so "~19 days" is what it really takes.
import { biomeAt, coarseElevation, danger, PALETTE_SPEED, planet } from './gen';
import { foeLevel } from '../economy';
import { travelSpeed } from './level-gap';
import { angle, RADIUS, walk, tangent, type V3 } from './sphere';
import { IDLE_PACE, SEA_SPEED } from './pacing';
export { IDLE_PACE, SEA_SPEED };

// IDLE_PACE (tiles per real second, fights and rests included) and SEA_SPEED live in pacing.ts.
/** Route samples are at most this far apart (tiles). */
const STEP = 6000;

/**
 * Speed factor (x IDLE_PACE) at a point: the biome's walking speed on land, SEA_SPEED at sea. With
 * the party's average hero level `lv`, the land walk is sped up in lands it has far outgrown
 * (level-gap.ts travelSpeed), as it is live; the sea is not.
 */
export function paceAt(seed: number, p: V3, lv?: number) {
  const pl = planet(seed);
  if (coarseElevation(seed, p) < pl.seaLevel) return SEA_SPEED;
  const gap = lv === undefined ? 1 : travelSpeed(lv - foeLevel(danger(seed, p, pl.spawn)));
  return (PALETTE_SPEED[biomeAt(seed, p, pl.spawn, pl.seaLevel)] ?? 1) * gap;
}

/**
 * Seconds of idle travel from a to b along the great circle (terrain sampled every few thousand
 * tiles). `lv`: the party's average hero level, for the faster walk in outgrown lands (level-gap.ts).
 */
export function etaSeconds(seed: number, a: V3, b: V3, maxSamples = 32, lv?: number) {
  const d = angle(a, b) * RADIUS;
  if (d < 1) return 0;
  const n = Math.max(1, Math.min(maxSamples, Math.ceil(d / STEP)));
  const f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  let t = 0;
  for (let k = 0; k < n; k++) {
    const mid = walk(a, f, d * (k + 0.5) / n).p;
    t += d / n / (IDLE_PACE * paceAt(seed, mid, lv));
  }
  return t;
}

/** "~19 days", "~5 h", "~40 min": a rough, readable ETA. */
export function formatEta(sec: number) {
  if (sec < 90) return 'under a minute';
  if (sec < 3600) return `~${Math.round(sec / 60)} min`;
  if (sec < 36 * 3600) return `~${Math.round(sec / 3600)} h`;
  return `~${Math.round(sec / 86400)} days`;
}

/** Days of idle travel for d tiles at plain walking pace (rumours: "about a day's walk"). */
export const daysFor = (tiles: number) => tiles / IDLE_PACE / 86400;
