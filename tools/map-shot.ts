// Headless render of the World Map (software canvas): npx tsx tools/map-shot.ts [outdir] [tag]
//   env: SEED, ZOOMS=64,256,1024, SPOTS=0:0,3000:2000 (tile offsets from home), W=150 H=330 (map pixels)
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { homedir } from 'node:os';
import { Explorer } from '../src/bigworld/explore';
import { GlobeTerrain } from '../src/bigworld/globe-terrain';
import { renderGlobe, centreGlobe, type GlobeView, type GlobeMarker } from '../src/bigworld/mapview';
import { generateChunk, offset, planet, CHUNK } from '../src/bigworld/gen';
import { glyphName } from '../src/bigworld/glyphs';
import { tileOf, fromFace, type V3 } from '../src/bigworld/sphere';

const out = process.argv[2] ?? homedir() + '/if-screenshots', tag = process.argv[3] ?? 'map';
mkdirSync(out, { recursive: true });
const SEED = Number(process.env.SEED ?? 1337);
const W = Number(process.env.W ?? 150), H = Number(process.env.H ?? 330), UPS = Number(process.env.UPS ?? 3);
const pl = planet(SEED);
const terrain = new GlobeTerrain(SEED);
const ex = new Explorer(SEED, { p: pl.spawn, f: [0, 0, 1] } as never);

function makeCtx(w: number, h: number) {
  const buf = new Uint8ClampedArray(w * h * 4);
  let fill = '#000000', alpha = 1;
  const parse = (s: string) => { const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s) ?? /^#([0-9a-f]{3})$/i.exec(s); if (!m) return [0, 0, 0, 1]; let hex = m[1]; if (hex.length === 3) hex = hex.split('').map(c => c + c).join(''); return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1]; };
  const put = (x: number, y: number, c: number[], a: number) => { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= w || y >= h) return; const o = (y * w + x) * 4; for (let k = 0; k < 3; k++) buf[o + k] = buf[o + k] * (1 - a) + c[k] * a; buf[o + 3] = 255; };
  const ctx: Record<string, unknown> = {
    set fillStyle(s: string) { fill = s; }, get fillStyle() { return fill; },
    set strokeStyle(s: string) { fill = s; }, set lineWidth(_: number) {}, set font(_: string) {}, set textAlign(_: string) {},
    set globalAlpha(a: number) { alpha = a; }, get globalAlpha() { return alpha; },
    fillRect(x: number, y: number, rw: number, rh: number) { const c = parse(fill); for (let j = Math.round(y); j < Math.round(y + rh); j++) for (let i = Math.round(x); i < Math.round(x + rw); i++) put(i, j, c, c[3] * alpha); },
    fillText() {}, measureText: (t: string) => ({ width: t.length * 5 }), beginPath() {}, stroke() {}, moveTo() {}, lineTo() {},
    createImageData: (a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4), width: a, height: b }),
    putImageData(img: { data: Uint8ClampedArray }) { buf.set(img.data); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, buf };
}
function png(w: number, h: number, rgba: Uint8ClampedArray, ups: number) {
  const W2 = w * ups, H2 = h * ups, raw = Buffer.alloc((W2 * 3 + 1) * H2);
  for (let y = 0; y < H2; y++) { raw[y * (W2 * 3 + 1)] = 0; for (let x = 0; x < W2; x++) { const o = (Math.floor(y / ups) * w + Math.floor(x / ups)) * 4, q = y * (W2 * 3 + 1) + 1 + x * 3; raw[q] = rgba[o]; raw[q + 1] = rgba[o + 1]; raw[q + 2] = rgba[o + 2]; } }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W2, 0); ih.writeUInt32BE(H2, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function townsNear(p: V3, n = 3): GlobeMarker[] {
  const t = tileOf(p), cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK), ms: GlobeMarker[] = [];
  for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) {
    const c = generateChunk(SEED, t.face, cx + dx, cy + dy);
    for (const q of c.pois) if (['town', 'port', 'dungeon', 'castle', 'tower', 'shrine', 'ruins', 'cave'].includes(q.kind)) ms.push({ id: q.id, p: q.p, glyph: glyphName(q.kind), label: q.name, rank: 1 });
  }
  return ms;
}
const spots = (process.env.SPOTS ?? '600:300').split(',').map(s => s.split(':').map(Number));
for (const [dx, dy] of spots) {
  const p = offset(pl.spawn, dx, dy);
  for (const zoom of (process.env.ZOOMS ?? '256,1024').split(',').map(Number)) {
    const v: GlobeView = { c: p, u: [0, 0, 1], zoom, w: W, h: H }; centreGlobe(v, p);
    const { ctx, buf } = makeCtx(W, H), img = ctx.createImageData(W, H);
    const markers = zoom >= 64 && !process.env.NOMARK ? townsNear(p, zoom >= 1024 ? 4 : 12) : [];
    const t0 = performance.now();
    renderGlobe(ctx, img as never, v, { explorer: ex, terrain, party: p, heading: [0, 0, 1], pole: [0, 0, 1], spawn: pl.spawn, markers, time: 1.0, regions: [] });
    for (let i = 0; i < 3; i++) renderGlobe(ctx, img as never, v, { explorer: ex, terrain, party: p, heading: [0, 0, 1], pole: [0, 0, 1], spawn: pl.spawn, markers, time: 1.0, regions: [] });
    const t1 = performance.now();
    const file = out + '/' + tag + '-s' + SEED + '-' + dx + '_' + dy + '-z' + zoom + '.png';
    writeFileSync(file, png(W, H, buf, UPS));
    console.log(file, 'render ms (first+3 cached):', Math.round(t1 - t0));
  }
}
