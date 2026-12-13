// Tile-level PNG of an area of the planet (1 px per tile) and a spot finder, for world gen 8 checks.
// Run: npx tsx tools/planet-tiles.ts [seed] [spot|x,y,z] [chunks] [out.png]
//   spots: spawn, snowrange (cold mountain belt), southrange (warm belt), lake (lake with outlet),
//          desert, jungle, river (large river), print (list all)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { deflateSync } from 'node:zlib';
import { biomeAt, climateInput, climateNorth, drainOf, generateChunk, planet, Tile, BIOME } from '../src/bigworld/gen';
import { beltAt, tempGrid, moistAt, climBiome, climate, CLIM } from '../src/bigworld/climate';
import { norm, tileOf, type V3 } from '../src/bigworld/sphere';
const seed = Number(process.argv[2] ?? 7);
const spotArg = process.argv[3] ?? 'spawn';
const K = Number(process.argv[4] ?? 24);
const out = process.argv[5] ?? `${homedir()}/if-screenshots/planet-worldgen/tiles-${spotArg.replace(/[^a-z0-9]/gi, '_')}.png`;
const pl = planet(seed);
const d = drainOf(seed);
const C = climate(climateInput(seed));
const north = climateNorth(seed);
const lat = (p: V3) => Math.asin(Math.max(-1, Math.min(1, p[0] * north[0] + p[1] * north[1] + p[2] * north[2]))) * 180 / Math.PI;
export function spots(): Record<string, V3> {
  const res: Record<string, V3> = { spawn: pl.spawn };
  const n = d.acc.length;
  const P = (k: number): V3 => [d.pts[k * 3], d.pts[k * 3 + 1], d.pts[k * 3 + 2]];
  const dist = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  // Nearest qualifying cells to home (so they are on the home continent where possible).
  let best: Record<string, [number, number]> = {};
  const take = (name: string, k: number) => { const dd = dist(P(k), pl.spawn); if (!best[name] || dd < best[name][1]) best[name] = [k, dd]; };
  for (let k = 0; k < n; k++) {
    const p = P(k);
    const b = (d as any).belt ? (d as any).belt[k] : 0;
    const la = lat(p);
    if (d.lake[k] && d.lakeR[k] > 200 && d.line[k]) take('lake', k);
    if (d.line[k] && !d.lake[k] && d.width[k] >= 4) take('river', k);
    const pe = norm(p);
    const bb = beltAt(seed, pe);
    void b;
    if (bb > 0.75 && la > 50) take('snowrange', k);
    if (bb > 0.75 && la < -10 && la > -40) take('southrange', k);
  }
  for (const [k, v] of Object.entries(best)) res[k] = P(v[0]);
  // Biomes from the palette: nearest cell with that biome.
  const want: Record<string, number> = { desert: BIOME.Desert, jungle: -1 };
  let bd: [V3, number] | null = null, bj: [V3, number] | null = null;
  for (let k = 0; k < n; k += 1) {
    const p = P(k);
    const t = tempGrid(C, p), m = moistAt(C, p);
    const c = climBiome(t, m, 0.1);
    const dd = dist(p, pl.spawn);
    if (c === CLIM.Desert && t > 22 && biomeAt(seed, p, pl.spawn, pl.seaLevel) === want.desert && (!bd || dd < bd[1])) bd = [p, dd];
    if (c === CLIM.Jungle && (!bj || dd < bj[1])) bj = [p, dd];
  }
  if (bd) res.desert = bd[0];
  if (bj) res.jungle = bj[0];
  return res;
}
const S = spots();
if (spotArg === 'print') {
  for (const [k, v] of Object.entries(S)) console.log(k.padEnd(10), v.map(x => x.toFixed(4)).join(','), 'lat', lat(v).toFixed(1));
  process.exit(0);
}
const p: V3 = S[spotArg] ?? norm(spotArg.split(',').map(Number) as V3);
const tl = tileOf(p), cx0 = Math.floor(tl.i / 32) - (K >> 1), cy0 = Math.floor(tl.j / 32) - (K >> 1);
const COL: Record<number, [number, number, number]> = {
  [Tile.Ground]: [110, 160, 70], [Tile.Road]: [190, 160, 110], [Tile.Shallows]: [90, 160, 220], [Tile.Sea]: [30, 70, 150],
  [Tile.Mountain]: [120, 110, 100], [Tile.Forest]: [40, 100, 40], [Tile.Flowers]: [170, 190, 90], [Tile.Sand]: [225, 205, 140],
  [Tile.Cliff]: [80, 70, 65], [Tile.Snow]: [245, 245, 250], [Tile.Marsh]: [90, 120, 90], [Tile.River]: [40, 110, 230],
  [Tile.Ford]: [140, 190, 230], [Tile.Bridge]: [150, 100, 60], [Tile.Lava]: [230, 70, 20],
};
const W = K * 32, img = new Uint8ClampedArray(W * W * 3);
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const t0 = cpu();
for (let y = 0; y < K; y++) for (let x = 0; x < K; x++) {
  const ch = generateChunk(seed, tl.face, cx0 + x, cy0 + y);
  for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    const c = COL[ch.tiles[j * 32 + i]] ?? [255, 0, 255], o = ((y * 32 + j) * W + x * 32 + i) * 3;
    img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2];
  }
  for (const q of ch.pois) {
    const t = tileOf(q.p); if (t.face !== tl.face) continue;
    const px = t.i - cx0 * 32, py = t.j - cy0 * 32;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const X = px + a, Y = py + b; if (X >= 0 && Y >= 0 && X < W && Y < W && (Math.abs(a) === 2 || Math.abs(b) === 2)) { const o = (Y * W + X) * 3; img[o] = 255; img[o + 1] = 0; img[o + 2] = 0; } }
  }
}
console.log(spotArg, 'lat', lat(p).toFixed(1), (cpu() - t0) / (K * K), 'ms cpu/chunk');
function png(w: number, h: number, rgb: Uint8ClampedArray) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = rgb[y * w * 3 + x]; }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t: string, dd: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(dd.length); const td = Buffer.concat([Buffer.from(t), dd]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(W, W, img));
console.log(out);
