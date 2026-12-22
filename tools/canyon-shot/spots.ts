// Canyon ramp spots for tools/canyon-shot.mjs: prints seed:face:i:j:degrees (heading downhill), walkable ramps with cliffs close by.
//   npx tsx tools/canyon-shot/spots.ts <seed> [count]
import { Tile, altitudeAt, aridAt, tileAt } from '../../src/bigworld/gen';
import { tileOf, type V3 } from '../../src/bigworld/sphere';
const seed = Number(process.argv[2] ?? 7), want = Number(process.argv[3] ?? 3), end = Date.now() + 40000;
let found = 0;
const G = Math.PI * (3 - Math.sqrt(5)), M = 6000;
for (let m = 0; m < M && found < want && Date.now() < end; m++) {
  // An even spread of points over the planet, looked at closely only where canyons are.
  const k = (m * 2477) % M, z = 1 - 2 * (k + 0.5) / M, r = Math.sqrt(1 - z * z), c = tileOf([r * Math.cos(G * k), r * Math.sin(G * k), z] as V3);
  if (aridAt(seed, c.face, c.i, c.j)[0] < 0.75) continue;
  search: for (let j = c.j - 60; j < c.j + 60; j += 5) for (let i = c.i - 60; i < c.i + 60; i += 5) {
    if (i < 20 || j < 20 || tileAt(seed, c.face, i, j) !== Tile.Ground) continue;
    const h = (a: number, b: number) => altitudeAt(seed, c.face, i + a, j + b), gx = (h(2, 0) - h(-2, 0)) / 4, gy = (h(0, 2) - h(0, -2)) / 4;
    if (Math.hypot(gx, gy) < 0.55) continue;
    let cliff = 0;
    for (let b = -8; b <= 8; b += 2) for (let a = -8; a <= 8; a += 2) if (tileAt(seed, c.face, i + a, j + b) === Tile.Cliff) cliff++;
    if (cliff < 5) continue;
    console.log([seed, c.face, i, j, Math.round(Math.atan2(-gy, -gx) * 180 / Math.PI)].join(':'));
    found++;
    break search;
  }
}
