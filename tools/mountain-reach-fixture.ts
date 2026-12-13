// Writes tests/fixtures/mountain-reach.json: what the walk reaches round the places, camps and roads near
// home on a few seeds, and every seed's spawn, as the generator has them now. tests/mountain-wide.test.ts
// checks the mountains change took none of it away. Re-run only to re-baseline:  npx tsx tools/mountain-reach-fixture.ts
import { writeFileSync } from 'node:fs';
import { planet } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { campsOf } from '../src/bigworld/camps';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { localReach } from './mountain-lib';

export const REACH_SEEDS = [3, 5, 7, 4242];
export const SPAWN_SEEDS = Array.from({ length: 40 }, (_, k) => k + 1).concat([1337, 4242]);
export const NEAR = Number(process.env.NEAR ?? 24);

export function survey(seed: number) {
  const home = planet(seed).spawn;
  const near = <T extends { p: V3 }>(xs: T[]) => xs.map(q => ({ q, d: angle(q.p, home) * RADIUS })).sort((a, b) => a.d - b.d).slice(0, NEAR).map(o => o.q);
  const places = near(placesOf(seed)).map(q => ({ id: q.id, ...localReach(seed, q.p) }));
  const camps = near(campsOf(seed)).map(q => ({ id: q.id, ...localReach(seed, q.p) }));
  return { places, camps };
}

if (process.argv[1]?.endsWith('mountain-reach-fixture.ts')) {
  const t0 = Date.now();
  const out: Record<string, unknown> = { spawns: Object.fromEntries(SPAWN_SEEDS.map(s => [s, planet(s).spawn.map(v => +v.toFixed(9))])) };
  for (const seed of REACH_SEEDS) { out[seed] = survey(seed); console.log(seed, ((Date.now() - t0) / 1000).toFixed(1), 's'); }
  writeFileSync(new URL('../tests/fixtures/mountain-reach.json', import.meta.url), JSON.stringify(out, null, 0) + '\n');
}
