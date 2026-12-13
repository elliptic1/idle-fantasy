// GB-135 proof sheet: everyone who walks in town, from all four sides (hero-hd.ts views).
//
//   npx tsx tools/walk-sheet.ts [outdir]    # default ~/if-outbox
//
// Writes, in outdir:
//   walk-4dir-town.png   every job at the town's normal zoom raster (2 px per unit), each row:
//                        idle down / left / right / up, then the walk cycle down, right, up
//   walk-4dir-chase.png  the same at the low chase camera's raster (3 px per unit)
//   walk-4dir-folk.png   every town NPC role and wayside folk kind (townsfolk.ts), 4 sides,
//                        idle + 4 walk frames each, at 2 px per unit
// All scaled 2x for viewing, on a grass-coloured ground.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { homedir } from 'node:os';

(globalThis as any).document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { c.img = img; } }) }; return c; } };

const { buildHeroHD, POSE } = await import('../src/hero-hd');
const { heroDress } = await import('../src/art');
const { newGame } = await import('../src/economy');
const { JOBS } = await import('../src/jobs/data');
const { townsfolkFrames, TOWN_LOOKS } = await import('../src/townsfolk');

const outDir = resolve(process.argv[2] ?? `${homedir()}/if-outbox`);
mkdirSync(outDir, { recursive: true });

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Uint8Array) { let c = -1; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type: string, data: Uint8Array) {
  const o = Buffer.alloc(12 + data.length);
  o.writeUInt32BE(data.length, 0); o.write(type, 4, 'ascii'); Buffer.from(data).copy(o, 8);
  o.writeUInt32BE(crc32(o.subarray(4, 8 + data.length)), 8 + data.length);
  return o;
}
function png(w: number, h: number, rgba: Uint8ClampedArray) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]);
}

type Img = { data: Uint8ClampedArray; width: number; height: number; ox: number; oy: number; flip?: boolean };
const imgOf = (s: any, flip = false): Img => ({ data: s.c.img.data, width: s.c.img.width, height: s.c.img.height, ox: s.ox, oy: s.oy, flip });

function sheet(rows: Img[][], cw: number, ch: number, S = 2) {
  const cols = Math.max(...rows.map(r => r.length));
  const W = cols * cw * S, H = rows.length * ch * S;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = (y * W + x) * 4, cx = Math.floor(x / S / cw), cy = Math.floor(y / S / ch);
    const g = (cx + cy) & 1 ? [0x5c, 0x8a, 0x48] : [0x66, 0x94, 0x50];
    out[d] = g[0]; out[d + 1] = g[1]; out[d + 2] = g[2]; out[d + 3] = 255;
  }
  rows.forEach((row, ry) => row.forEach((im, rx) => {
    const ax = rx * cw + Math.floor(cw / 2), ay = ry * ch + ch - 4;
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
      const sx = im.flip ? im.width - 1 - x : x, s = (y * im.width + sx) * 4;
      if (!im.data[s + 3]) continue;
      const ox = im.flip ? im.width - 1 - im.ox : im.ox;
      const X = ax + x - ox, Y = ay + y - im.oy;
      for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
        const PX = X * S + u, PY = Y * S + v;
        if (PX < 0 || PY < 0 || PX >= W || PY >= H) continue;
        const d = (PY * W + PX) * 4;
        out[d] = im.data[s]; out[d + 1] = im.data[s + 1]; out[d + 2] = im.data[s + 2];
      }
    }
  }));
  return png(W, H, out);
}

function heroRows(k: number) {
  const rows: Img[][] = [];
  JOBS.forEach((_, job) => {
    const g = newGame();
    g.heroes[0].job = job;
    g.gear[1].tier = 3; g.gear[2].tier = 3;
    const dress = heroDress(g, 0);
    const b = (p: number, v: 'back' | 'front' | 'side', flip = false) => imgOf(buildHeroHD(job, p, dress, false, k, v), flip);
    const row: Img[] = [b(POSE.IDLE, 'front'), b(POSE.IDLE, 'side', true), b(POSE.IDLE, 'side'), b(POSE.IDLE, 'back')];
    for (const v of ['front', 'side', 'back'] as const) for (let i = 0; i < 8; i += 2) row.push(b(POSE.WALK + i, v));
    rows.push(row);
  });
  return rows;
}
writeFileSync(`${outDir}/walk-4dir-town.png`, sheet(heroRows(2), 34, 52));
writeFileSync(`${outDir}/walk-4dir-chase.png`, sheet(heroRows(3), 48, 74));

const folkRows: Img[][] = [];
for (const id of Object.keys(TOWN_LOOKS)) {
  const row: Img[] = [];
  for (const f of ['down', 'left', 'right', 'up'] as const) {
    const fr = townsfolkFrames(id, f, 2);
    row.push(imgOf(fr.idle, fr.flip), ...fr.walk.filter((_, i) => i % 2 === 0).map(s => imgOf(s, fr.flip)));
  }
  folkRows.push(row);
}
writeFileSync(`${outDir}/walk-4dir-folk.png`, sheet(folkRows, 34, 52));
console.log(`${outDir}/walk-4dir-{town,chase,folk}.png: ${JOBS.length} jobs, ${Object.keys(TOWN_LOOKS).length} townsfolk looks`);
