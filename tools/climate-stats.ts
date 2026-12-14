// Climate statistics (Todd 2026-12-14: "make sure that it's always interesting everywhere"): the land area
// share of each biome palette and how long a walk stays in one biome.
// Run: npx tsx tools/climate-stats.ts [seed ...]   (default 3 5 7 4242)
//   share: random points on land, the dominant palette there (paletteBlend);
//   runs:  48 straight walks of 200,000 tiles from random land, sampled every 250 tiles; a run is a
//          stretch with one dominant palette (sea crossings end it). Reports the longest run, the
//          95th percentile and the mean, in tiles.
import { elevation, offset, paletteBlend, planet } from '../src/bigworld/gen';
import { ihash, u01 } from '../src/bigworld/noise';
import { BIOMES } from '../src/palettes';
import type { V3 } from '../src/bigworld/sphere';

const seeds = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [3, 5, 7, 4242];
const unit = (seed: number, k: number, s: number): V3 => {
  const z = u01(ihash(seed ^ s, k, 1)) * 2 - 1, phi = u01(ihash(seed ^ s, k, 2)) * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
};
const dom = (seed: number, p: V3) => paletteBlend(seed, p)[0].pal;
const allShare = new Float64Array(BIOMES.length);
for (const seed of seeds) {
  const pl = planet(seed), sea = pl.seaLevel;
  const share = new Float64Array(BIOMES.length);
  let land = 0;
  for (let k = 0; k < 6000; k++) {
    const p = unit(seed, k, 0x51a7);
    if (elevation(seed, p) < sea) continue;
    land++; share[dom(seed, p)]++;
  }
  const runs: number[] = [], who: [number, number][] = [];
  const STEP = 250, LEN = 200_000;
  for (let w = 0; w < 48; w++) {
    let p = unit(seed, w, 0x7a1c);
    if (elevation(seed, p) < sea) continue;
    const a = u01(ihash(seed, w, 9)) * Math.PI * 2;
    let cur = dom(seed, p), run = 0;
    // A long walk: a fixed heading in each point's local frame (offset's), so it wanders a little.
    const dx = Math.cos(a), dy = Math.sin(a);
    for (let s = 0; s < LEN; s += STEP) {
      p = offset(p, dx * STEP, dy * STEP);
      if (elevation(seed, p) < sea) { if (run) runs.push(run); run = 0; cur = -1; continue; }
      const b = dom(seed, p);
      if (b === cur) run += STEP; else { if (run) { runs.push(run); who.push([run, cur]); } run = STEP; cur = b; }
    }
    if (run) { runs.push(run); who.push([run, cur]); }
  }
  runs.sort((x, y) => x - y);
  const mean = runs.reduce((s, x) => s + x, 0) / Math.max(1, runs.length);
  const line = [...share].map((v, i) => [BIOMES[i].name, v / land * 100] as const).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
  for (let i = 0; i < share.length; i++) allShare[i] += share[i] / land / seeds.length;
  who.sort((x, y) => y[0] - x[0]);
  console.log(`seed ${seed}: runs ${runs.length}, longest ${runs[runs.length - 1]} tiles, p95 ${runs[Math.floor(runs.length * 0.95)]}, mean ${mean.toFixed(0)}; top: ${who.slice(0, 4).map(([r, b]) => `${BIOMES[b]?.name ?? b} ${r}`).join(', ')}`);
  console.log('  ' + line.map(([n, v]) => `${n} ${v.toFixed(1)}%`).join(', '));
}
console.log('mean share: ' + [...allShare].map((v, i) => `${BIOMES[i].name} ${(v * 100).toFixed(1)}%`).join(', '));
