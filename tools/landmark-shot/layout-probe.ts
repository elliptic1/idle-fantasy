// Top-down rasters of town and castle layouts (structures.ts) as PNGs, plus counts and timings.
//   npx tsx tools/landmark-shot/layout-probe.ts <outdir> [seed] [names...]
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { structureAt, rawTileAt, tileAt, Tile } from '../../src/bigworld/gen';
import { placesOf } from '../../src/bigworld/places';
import { structTop, topRGB, rgbOut, hit, CODE_SOLID, CODE_STREET } from '../../src/bigworld/structures';

const out = process.argv[2] ?? '/tmp', seed = Number(process.argv[3] ?? 7);
const names = process.argv.slice(4);
mkdirSync(out, { recursive: true });
const all = placesOf(seed);
const pick = names.length ? all.filter(q => names.includes(q.name)) : all.filter(q => ['town', 'port', 'castle', 'ruins'].includes(q.kind)).slice(0, 4);
function png(w: number, h: number, px: Uint8Array) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Uint8Array) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t: string, d: Uint8Array) => { const b = new Uint8Array(12 + d.length); const dv = new DataView(b.buffer); dv.setUint32(0, d.length); b.set(Buffer.from(t), 4); b.set(d, 8); dv.setUint32(8 + d.length, crc(b.subarray(4, 8 + d.length))); return b; };
  const raw = new Uint8Array(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; raw.set(px.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1); }
  const ih = new Uint8Array(13); const dv = new DataView(ih.buffer); dv.setUint32(0, w); dv.setUint32(4, h); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]);
}
const COL: Record<number, number[]> = { 0: [110, 170, 80], 1: [196, 170, 120], 2: [120, 180, 220], 3: [40, 80, 160], 4: [120, 116, 120], 5: [50, 110, 50], 6: [140, 190, 90], 7: [230, 220, 160], 8: [100, 96, 96], 9: [240, 240, 250], 10: [90, 120, 90], 11: [60, 120, 200], 12: [120, 170, 210], 13: [150, 104, 62], 14: [255, 100, 20], 15: [90, 86, 92] };
for (const q of pick) {
  const t0 = performance.now();
  const s = structureAt(seed, q)!;
  const ms = performance.now() - t0;
  const S = 2 * s.ext + 1, K = 6, W = S * K;
  const px = new Uint8Array(W * W * 3);
  let solid = 0, streets = 0, stampOk = 0, stampN = 0;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = x / K - s.ext - 0.5 + 0.5 / K, v = y / K - s.ext - 0.5 + 0.5 / K;
    const ti = s.i + Math.round(u), tj = s.j + Math.round(v);
    const tile = tileAt(seed, s.face, ti, tj);
    let c = COL[tile] ?? [255, 0, 255];
    const e = structTop(s, u, v);
    if (e >= 0) { topRGB(s, s.elems[e], u, v, 1); c = [rgbOut[0], rgbOut[1], rgbOut[2]]; const k = 0.75 + 0.25 * Math.min(1, s.elems[e].h / 12); c = c.map(z => z * k); }
    const o = (y * W + x) * 3; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
  }
  for (let k = 0; k < S * S; k++) { if (s.code[k] === CODE_SOLID) solid++; if (s.code[k] === CODE_STREET) streets++; }
  writeFileSync(`${out}/layout-${seed}-${q.name.replace(/\W+/g, '_')}.png`, png(W, W, px));
  const houses = s.elems.filter(e => e.pat === 1).length, towers = s.elems.filter(e => e.shape === 1).length;
  console.log(q.name, q.kind, s.tier, `R=${s.R} elems=${s.elems.length} houses=${houses} towers=${towers} top=${s.top.toFixed(1)} solid=${solid} streets=${streets} gates=${s.gates.length} layout=${ms.toFixed(0)}ms center=${tileAt(seed, s.face, s.i, s.j)}`);
}
