// World gen 8: the planet's climate, belts and drainage as one equirectangular picture (latitude about
// the climate axis, north up), with build timings. For tuning climate.ts by eye.
//   npx tsx tools/planet-climate.ts [seed] [out.png] [width]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';
import { homedir } from 'node:os';
import { climateNorth, coarseElevation, planet } from '../src/bigworld/gen';
import { beltAt, CLIM, CLIM_NAMES, climate, climBiome, drainage, HG, LAPSE, linePoints, moistAt, SNOW_T, tempGrid } from '../src/bigworld/climate';
import { cross, norm, RADIUS, type V3 } from '../src/bigworld/sphere';

const seed = Number(process.argv[2] ?? 7);
const out = process.argv[3] ?? `${homedir()}/if-screenshots/planet-worldgen/climate-s${seed}.png`;
const W = Number(process.argv[4] ?? 720), H = W / 2;
let t0 = performance.now();
const pl = planet(seed);
console.log('planet()', (performance.now() - t0).toFixed(0), 'ms');
const axis = climateNorth(seed);
const inp = { seed, sea: pl.seaLevel, axis, elev: (p: V3) => coarseElevation(seed, p) };
let u0 = process.cpuUsage(); t0 = performance.now(); const cl = climate(inp); console.log('climate', (performance.now() - t0).toFixed(0), 'ms wall', (process.cpuUsage(u0).user / 1000).toFixed(0), 'ms cpu');
u0 = process.cpuUsage(); t0 = performance.now(); const dr = drainage(inp); console.log('drainage', (performance.now() - t0).toFixed(0), 'ms wall', (process.cpuUsage(u0).user / 1000).toFixed(0), 'ms cpu');
// Frame: north = axis, lon 0 through the spawn.
const e1 = norm(cross(axis, pl.spawn)), e0 = norm(cross(e1, axis));
const at = (lon: number, lat: number): V3 => {
  const c = Math.cos(lat);
  return norm([e0[0] * c * Math.cos(lon) + e1[0] * c * Math.sin(lon) + axis[0] * Math.sin(lat), e0[1] * c * Math.cos(lon) + e1[1] * c * Math.sin(lon) + axis[1] * Math.sin(lat), e0[2] * c * Math.cos(lon) + e1[2] * c * Math.sin(lon) + axis[2] * Math.sin(lat)]);
};
const toPx = (p: V3) => {
  const lat = Math.asin(p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]);
  const lon = Math.atan2(p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e0[0] + p[1] * e0[1] + p[2] * e0[2]);
  return [(lon / (2 * Math.PI) + 0.5) * W, (0.5 - lat / Math.PI) * H];
};
const COL: number[][] = [[236, 242, 250], [176, 188, 170], [52, 96, 78], [66, 132, 66], [136, 182, 86], [176, 168, 104], [226, 200, 130], [196, 182, 90], [24, 110, 44], [70, 104, 84]];
const img = new Uint8ClampedArray(W * H * 3);
const count = new Array(11).fill(0);
let oceanPx = 0, landPx = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const lon = (x + 0.5) / W * 2 * Math.PI - Math.PI, lat = Math.PI / 2 - (y + 0.5) / H * Math.PI;
  const p = at(lon, lat), e = coarseElevation(seed, p), lift = e - pl.seaLevel, o = (y * W + x) * 3, wgt = Math.cos(lat);
  let c: number[];
  if (lift < 0) {
    const d = Math.min(1, -lift / 0.12);
    c = [30 + 40 * (1 - d), 70 + 70 * (1 - d), 130 + 60 * (1 - d)];
    if (tempGrid(cl, p) < -8) c = [210, 226, 240];
    oceanPx += wgt;
  } else {
    const t = tempGrid(cl, p), m = moistAt(cl, p), b = beltAt(seed, p);
    const bio = climBiome(t, m, lift);
    count[bio] += wgt; landPx += wgt;
    c = COL[bio].slice();
    // Belts: rock, white where the summits (~50 tiles up) are below freezing.
    if (b > 0.45 && lift > 0.02) {
      const snow = t - LAPSE * 45 < SNOW_T;
      c = snow ? [250, 250, 255] : [120 + 30 * (1 - b), 104, 92];
    }
  }
  img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2];
}
// Rivers and lakes.
const plot = (x: number, y: number, c: number[]) => { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 3; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; };
let rivers = 0, lakes = 0;
for (let k = 0; k < dr.line.length; k++) {
  if (dr.lake[k]) {
    lakes++;
    const [cx, cy] = toPx([dr.pts[k * 3], dr.pts[k * 3 + 1], dr.pts[k * 3 + 2]]), r = dr.lakeR[k] / RADIUS / Math.PI * H;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) plot(cx + dx, cy + dy, [60, 120, 220]);
  }
  const L = dr.line[k];
  if (!L || (dr.lake[k] && !dr.lakeR[k])) continue;
  rivers++;
  for (let s = 0; s < linePoints(L) - 1; s++) {
    const [ax, ay] = toPx([L[s * 3], L[s * 3 + 1], L[s * 3 + 2]]), [bx, by] = toPx([L[s * 3 + 3], L[s * 3 + 4], L[s * 3 + 5]]);
    if (Math.abs(ax - bx) > W / 2) continue;
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) + 1;
    for (let i = 0; i <= n; i++) plot(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, dr.width[k] >= 3.5 ? [30, 70, 200] : [70, 130, 230]);
  }
}
const [hx, hy] = toPx(pl.spawn);
for (let d = -3; d <= 3; d++) { plot(hx + d, hy, [255, 0, 0]); plot(hx, hy + d, [255, 0, 0]); }
console.log(`ocean ${(oceanPx / (oceanPx + landPx) * 100).toFixed(1)}%  rivers ${rivers} cells  lakes ${lakes} cells (of ${6 * HG * HG})`);
console.log('land biomes:', CLIM_NAMES.map((nm, k) => `${nm} ${(count[k] / landPx * 100).toFixed(1)}%`).join(', '));
void CLIM;
function png(w: number, h: number, rgb: Uint8ClampedArray) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = rgb[y * w * 3 + x]; }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(W, H, img));
console.log(out);
