// Planet generator statistics: ocean share, impassable share, Dread share, chunk timings.
// Run: npx tsx tools/planet-stats.ts [seed]
import { BLOCKED, danger, dread, elevation, generateChunk, planet, terrain, Tile, WATER } from '../src/bigworld/gen';
import { ihash, u01 } from '../src/bigworld/noise';
import type { V3 } from '../src/bigworld/sphere';

const seed = Number(process.argv[2] ?? 12345);
let t0 = performance.now();
const pl = planet(seed);
console.log('planet()', (performance.now() - t0).toFixed(0), 'ms; spawn', pl.spawn.map(v => v.toFixed(3)).join(','));
const S = 20000;
const els: number[] = [];
let water = 0, blocked = 0, land = 0, dr = 0, mtn = 0, cliff = 0, forest = 0, road = 0;
const lv: number[] = [];
for (let k = 0; k < S; k++) {
  const z = u01(ihash(seed, k, 1)) * 2 - 1, phi = u01(ihash(seed, k, 2)) * Math.PI * 2, r = Math.sqrt(1 - z * z);
  const p: V3 = [r * Math.cos(phi), r * Math.sin(phi), z];
  els.push(elevation(seed, p));
  const t = terrain(seed, p);
  if (WATER[t]) water++; else { land++; if (BLOCKED[t]) blocked++; }
  if (t === Tile.Mountain) mtn++; if (t === Tile.Cliff) cliff++; if (t === Tile.Forest) forest++; if (t === Tile.Road) road++;
  if (dread(seed, p) > 0.3) dr++;
  lv.push(danger(seed, p, pl.spawn));
}
els.sort((a, b) => a - b);
lv.sort((a, b) => a - b);
console.log('elev q30/40/50', els[S * 0.3 | 0].toFixed(3), els[S * 0.4 | 0].toFixed(3), els[S * 0.5 | 0].toFixed(3));
console.log(`ocean ${(water / S * 100).toFixed(1)}%  blocked-of-land ${(blocked / land * 100).toFixed(1)}% (mtn ${mtn}, cliff ${cliff})  forest ${(forest / land * 100).toFixed(1)}%  road ${(road / land * 100).toFixed(2)}%  dread ${(dr / S * 100).toFixed(1)}%`);
console.log('danger q10/50/90/max', [0.1, 0.5, 0.9].map(q => lv[S * q | 0].toFixed(1)).join('/'), lv[S - 1].toFixed(1));
const sea = pl.regions.filter(r => r.sea).length;
console.log('regions', pl.regions.length, 'sea', sea, 'sample names:', pl.regions.slice(0, 8).map(r => `${r.name} (L${r.level.toFixed(1)} p${r.palette})`).join('; '));
t0 = performance.now();
let pois = 0;
const kinds: Record<string, number> = {};
const C = 120;
for (let k = 0; k < C; k++) {
  const c = generateChunk(seed, k % 6, 40 + (ihash(seed, k, 9) % 170), 40 + (ihash(seed, k, 10) % 170));
  pois += c.pois.length;
  for (const p of c.pois) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
}
console.log('chunk avg', ((performance.now() - t0) / C).toFixed(2), 'ms; pois/chunk', (pois / C).toFixed(2), kinds);
