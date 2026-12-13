// Top-down tile map of the first mountain range with a switchback trail near home: rock, cliff,
// snow, trail (Road) and open ground shaded by altitude, 4 px a tile. Shows how wide the climbing
// paths are and how big the ranges are, independent of the camera.
//   npx tsx tools/mountain-map.ts [outdir] [tag]     env: SEEDS=3,5,7,4242  S=200 (window tiles)  PX=4
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { homedir } from 'node:os';
import { offset, planet, Tile, walkSample, altitudeAt, tileAt } from '../src/bigworld/gen';
import { tileOf } from '../src/bigworld/sphere';

const out = process.argv[2] ?? `${homedir()}/if-screenshots/mountains`, tag = process.argv[3] ?? 'map';
mkdirSync(out, { recursive: true });
const S = Number(process.env.S ?? 200), PX = Number(process.env.PX ?? 4);

function png(w: number, h: number, rgb: Uint8Array) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.subarray(y * w * 3, (y + 1) * w * 3).forEach((v, k) => { raw[y * (w * 3 + 1) + 1 + k] = v; }); }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const seed of (process.env.SEEDS ?? '3,5,7,4242').split(',').map(Number)) {
  const pl = planet(seed);
  // The first high trail tile on rings out from home.
  let centre: { face: number; i: number; j: number } | null = null;
  outer: for (let r = 60; r < 3000; r += 20) for (let a = 0; a < 360; a += 360 / Math.max(8, r / 5)) {
    const t = tileOf(offset(pl.spawn, Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r));
    if (tileAt(seed, t.face, t.i, t.j) !== Tile.Road || altitudeAt(seed, t.face, t.i, t.j) < 22) continue;
    centre = t; break outer;
  }
  if (!centre) { console.log(`seed ${seed}: no trail found`); continue; }
  const o = { tile: 0, alt: 0 }, W = S * PX, img = new Uint8Array(W * W * 3);
  const T = new Uint8Array(S * S), A = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    walkSample(seed, centre.face, centre.i - S / 2 + x, centre.j - S / 2 + y, o);
    T[y * S + x] = o.tile; A[y * S + x] = o.alt;
  }
  let rock = 0, trail = 0, peak = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, t = T[k], h = A[k];
    // Hillshade from the altitude gradient (light from the north-west).
    const gx = (A[y * S + Math.min(S - 1, x + 1)] - A[y * S + Math.max(0, x - 1)]) / 2, gy = (A[Math.min(S - 1, y + 1) * S + x] - A[Math.max(0, y - 1) * S + x]) / 2;
    const shade = Math.max(0.45, Math.min(1.25, 1 + (-gx - gy) * 0.12)), lift = Math.min(1, h / 64);
    let c: number[];
    if (t === Tile.Sea || t === Tile.Shallows) c = [60, 100, 170];
    else if (t === Tile.Road && h > 6) { c = [222, 184, 120]; trail++; }
    else if (t === Tile.Road) c = [200, 170, 120];
    else if (t === Tile.Mountain || t === Tile.Cliff) { c = h > 44 ? [235, 238, 245] : [120 + lift * 60, 116 + lift * 60, 112 + lift * 60]; rock++; }
    else if (t === Tile.Snow) c = [230, 234, 240];
    else if (t === Tile.Forest) c = [52 + lift * 60, 104 + lift * 50, 56 + lift * 40];
    else c = [96 + lift * 90, 150 + lift * 50, 80 + lift * 70];
    peak = Math.max(peak, h);
    for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
      const q = ((y * PX + py) * W + x * PX + px) * 3;
      for (let n = 0; n < 3; n++) img[q + n] = Math.max(0, Math.min(255, Math.round(c[n] * (t === Tile.Road ? 1 : shade))));
    }
  }
  const file = `${out}/${tag}-seed${seed}.png`;
  writeFileSync(file, png(W, W, img));
  console.log(file, JSON.stringify({ face: centre.face, i: centre.i, j: centre.j, rockTiles: rock, trailTiles: trail, peak: +peak.toFixed(1) }));
}
