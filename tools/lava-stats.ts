// Lava field layout from above: share of lava and a tile map (P6 image).  npx tsx tools/lava-stats.ts [seed:region] [chunks] [out.ppm]
import { writeFileSync } from 'node:fs';
import { CHUNK, generateChunk, planet, Tile } from '../src/bigworld/gen';
import { tileOf } from '../src/bigworld/sphere';
const [seed, region] = (process.argv[2] ?? '4242:1169').split(':').map(Number), n = Number(process.argv[3] ?? 10), out = process.argv[4];
const t = tileOf(planet(seed).regions[region].p), cx = Math.floor(t.i / CHUNK) - (n >> 1), cy = Math.floor(t.j / CHUNK) - (n >> 1), W = n * CHUNK;
generateChunk(seed, t.face, cx - 3, cy - 3);   // warm the planet and hydrology
const rgb = Buffer.alloc(W * W * 3), ms: number[] = [];
let lava = 0;
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
  const t0 = performance.now(), c = generateChunk(seed, t.face, cx + x, cy + y);
  ms.push(performance.now() - t0);
  for (let k = 0; k < c.tiles.length; k++) {
    const o = ((y * CHUNK + Math.floor(k / CHUNK)) * W + x * CHUNK + k % CHUNK) * 3, v = c.tiles[k];
    if (v === Tile.Lava) lava++;
    const col = v === Tile.Lava ? [255, 120, 30] : v === Tile.Road ? [180, 150, 110] : v === Tile.Mountain || v === Tile.Cliff ? [120, 120, 130] : v === Tile.Ford || v === Tile.Bridge ? [255, 255, 255] : v === Tile.Sea || v === Tile.Shallows || v === Tile.River ? [60, 90, 160] : v === Tile.Forest ? [50, 60, 45] : [66, 56, 58];
    rgb.set(col, o);
  }
}
ms.sort((a, b) => a - b);
console.log(`lava ${(lava / W / W * 100).toFixed(2)}%  chunk ms median ${ms[ms.length >> 1].toFixed(1)} p95 ${ms[Math.floor(ms.length * 0.95)].toFixed(1)} mean ${(ms.reduce((a, b) => a + b) / ms.length).toFixed(1)}`);
if (out) writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${W} ${W} 255\n`), rgb]));
