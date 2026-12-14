// Where to put a party on the planet: new games at spawn, v1 regions at a matching region.
import { nearestLand, planet } from './gen';
import { familyOf } from '../palettes';
import { bearingTo, dot, tangent, type V3 } from './sphere';

export interface Placement { p: V3; f: V3 }

/** Placement for a v1 region index r (0..9): a land region whose level is closest to r,
 *  preferring one painted with v1 region r's palette. Region 0 is the spawn. */
export function placeForRegion(seed: number, r: number): Placement {
  const pl = planet(seed);
  if (r <= 0) return { p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]) };
  let best = pl.regions[0], score = Infinity;
  for (const g of pl.regions) {
    if (g.sea) continue;
    const s = Math.abs(g.level - r) + (familyOf(g.palette) === r ? 0 : 0.75) + (1 - dot(g.p, pl.spawn)) * 0.01;
    if (s < score) { score = s; best = g; }
  }
  const p = nearestLand(seed, best.p);
  // Face away from the spawn, so walking forward keeps going outward.
  const toward = bearingTo(p, pl.spawn);
  return { p, f: tangent(p, [-toward[0], -toward[1], -toward[2]]) };
}
