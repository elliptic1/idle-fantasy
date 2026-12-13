// Mountain trail statistics on the real generator: how wide the climbing paths are (the walkable
// chord across the path, steps capped as the planners cap them), how tall the ranges stand, and
// whether a route over the range exists. npx tsx tools/mountain-stats.ts   env: SEEDS, SPOTS=3, S=140
import { offset, planet, Tile, walkSample, BLOCKED, WATER, altitudeAt, tileAt } from '../src/bigworld/gen';
import { planRoute, tooSteep } from '../src/bigworld/path';
import { angle, RADIUS, tileCenter, tileOf } from '../src/bigworld/sphere';
import { trailWidths, highTrailSpots } from './mountain-lib';

const S = Number(process.env.S ?? 140);
for (const seed of (process.env.SEEDS ?? '3,5,7,4242').split(',').map(Number)) {
  const spots = highTrailSpots(seed, Number(process.env.SPOTS ?? 3));
  for (const c of spots) {
    const r = trailWidths(seed, c.face, c.i, c.j, S);
    console.log(`seed ${seed} @${c.face}:${c.i},${c.j} r=${c.r}`, JSON.stringify(r));
  }
}
void [offset, planet, Tile, walkSample, BLOCKED, WATER, altitudeAt, tileAt, planRoute, tooSteep, angle, RADIUS, tileCenter, tileOf];
