// How often each natural formation, hill, dune and quicksand patch turns up, by biome, with the steepest rolling slope; prints spots for tools/landscape-shot.mjs.
//   npx tsx tools/landscape-stats.ts [seed] [samples]
import { BIOMES } from '../src/palettes';
import { CHUNK, chunkTerrain, formationOfChunk, paletteBlend, rollAt, Tile, WATER } from '../src/bigworld/gen';
import { tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';
const seed = Number(process.argv[2] ?? 7), M = Number(process.argv[3] ?? 700), G = Math.PI * (3 - Math.sqrt(5));
const kinds = new Map<string, string[]>(), quick: string[] = [], roll = new Map<number, number[]>();
let blocks = 0, made = 0, steep = 0, ms = 0;
for (let m = 0; m < M; m++) {
  const z = 1 - 2 * (m + 0.5) / M, r = Math.sqrt(1 - z * z), t = tileOf([r * Math.cos(G * m), r * Math.sin(G * m), z] as V3);
  const bx = Math.floor(t.i / CHUNK / 3) * 3, by = Math.floor(t.j / CHUNK / 3) * 3;
  const t0 = performance.now();
  const ox = m % 3, oy = Math.floor(m / 3) % 3, c = chunkTerrain(seed, t.face, bx + ox, by + oy);
  ms += performance.now() - t0;
  const pal = paletteBlend(seed, tileCenter(t.face, (bx + ox + 0.5) * CHUNK | 0, (by + oy + 0.5) * CHUNK | 0))[0].pal;
  if (c.water < 500) {
    blocks++;
    const st = roll.get(pal) ?? [0, 0, 0]; roll.set(pal, st);
    for (let j = 0; j < 30; j += 3) for (let i = 0; i < 30; i += 3) {
      const a = (bx + ox) * CHUNK + i, b = (by + oy) * CHUNK + j, h = rollAt(seed, t.face, a, b);
      const g = Math.hypot(rollAt(seed, t.face, a + 1, b) - h, rollAt(seed, t.face, a, b + 1) - h);
      st[0]++; st[1] += h; st[2] = Math.max(st[2], h); steep = Math.max(steep, g);
    }
    if (c.tiles.includes(Tile.Quicksand)) { const k = c.tiles.indexOf(Tile.Quicksand); quick.push(`${seed}:${t.face}:${(bx + ox) * CHUNK + k % CHUNK}:${(by + oy) * CHUNK + Math.floor(k / CHUNK)}`); }
  }
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    const f = formationOfChunk(seed, t.face, bx + x, by + y);
    if (!f) continue;
    if (c.water < 500) made++;
    const key = `${BIOMES[paletteBlend(seed, f.p)[0].pal].name} ${f.name}`;
    kinds.set(key, [...(kinds.get(key) ?? []), `${seed}:${t.face}:${f.i}:${f.j}`]);
  }
}
console.log({ blocks, made, steep: +steep.toFixed(2), msPerChunk: +(ms / M).toFixed(2) });
for (const [p, [n, sum, top]] of roll) console.log(BIOMES[p].name, 'mean', (sum / n).toFixed(2), 'top', top.toFixed(1));
for (const [k, l] of [...kinds].sort()) console.log(k, l.length, l.slice(0, 4).join(' '));
console.log('quicksand', quick.length, quick.slice(0, 5).join(' '));
// Where the land rolls most: a hill country, a desert's dunes, a snowfield.
const best = new Map<number, [number, string]>();
for (let m = 0; m < 6000; m++) {
  const z = 1 - 2 * (m + 0.5) / 6000, r = Math.sqrt(1 - z * z), t = tileOf([r * Math.cos(G * m), r * Math.sin(G * m), z] as V3), pal = paletteBlend(seed, tileCenter(t.face, t.i, t.j))[0].pal;
  if (![0, 2, 4, 7].includes(pal)) continue;
  let lo = 99, hi = 0;
  for (let k = 0; k < 40; k += 5) { const h = rollAt(seed, t.face, t.i + k, t.j); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  if (hi - lo > (best.get(pal)?.[0] ?? 0)) best.set(pal, [hi - lo, `${seed}:${t.face}:${t.i}:${t.j}:180`]);
}
for (const [p, [d, s]] of best) console.log('rolling', BIOMES[p].name, d.toFixed(1), s);
