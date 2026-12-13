// Headless render of the World Map (software canvas): npx tsx tools/map-shot.ts [outdir] [tag]
//   env: SEED, ZOOMS=64,256,1024, SPOTS=0:0,3000:2000 (tile offsets from home), W=150 H=330 (map pixels)
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { homedir } from 'node:os';
import { Explorer } from '../src/bigworld/explore';
import { GlobeTerrain } from '../src/bigworld/globe-terrain';
import { renderGlobe, centreGlobe, type GlobeView, type GlobeMarker } from '../src/bigworld/mapview';
import { generateChunk, offset, planet, CHUNK, structureStep } from '../src/bigworld/gen';
import { FOOT_LAYOUT_TPP } from '../src/bigworld/map-structs';
import { STRUCT_KINDS } from '../src/bigworld/structures';
import { glyphName } from '../src/bigworld/glyphs';
import { tileOf, fromFace, RADIUS, type V3 } from '../src/bigworld/sphere';
const dist = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
import { placesOf } from '../src/bigworld/places';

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
    for (const q of c.pois) if (['town', 'port', 'dungeon', 'castle', 'tower', 'shrine', 'ruins', 'cave'].includes(q.kind)) ms.push({ id: q.id, p: q.p, glyph: glyphName(q.kind, (q as { tier?: 'hamlet' | 'town' | 'city' }).tier), label: q.name, rank: 1 });
  }
  return ms;
}
// SPOTS: tile offsets from home (dx:dy), or @Place Name to centre on a place.
const spots = (process.env.SPOTS ?? '600:300').split(',');
for (const spot of spots) {
  const [dx, dy] = spot.startsWith('@') ? [spot.slice(1).replace(/ /g, '_'), ''] : spot.split(':').map(Number);
  const p = spot.startsWith('@') ? placesOf(SEED).find(q => q.name === spot.slice(1))!.p : offset(pl.spawn, dx as number, dy as number);
  for (const zoom of (process.env.ZOOMS ?? '256,1024').split(',').map(Number)) {
    const v: GlobeView = { c: p, u: [0, 0, 1], zoom, w: W, h: H }; centreGlobe(v, p);
    const { ctx, buf } = makeCtx(W, H), img = ctx.createImageData(W, H);
    // Every catalog place on the near side (as the game's Map shows the known ones), at any zoom.
    const markers: GlobeMarker[] = process.env.NOMARK ? [] : placesOf(SEED).filter(q => q.p[0] * p[0] + q.p[1] * p[1] + q.p[2] * p[2] > 0.05)
      .map(q => ({ id: q.id, p: q.p, glyph: glyphName(q.kind, q.tier), label: q.name, rank: q.kind === 'castle' || q.tier === 'city' ? 2 : 1 }));
    // A few seconds of the map open: the places near the centre are laid out for their real plans (renderGlobe
    // does a step a frame); &LAZY=1 shows the first frame instead.
    if (!process.env.LAZY && RADIUS / (Math.min(W, H) / 2 * zoom) <= FOOT_LAYOUT_TPP) {
      const near = placesOf(SEED).filter(q => STRUCT_KINDS.has(q.kind)).sort((a, b) => dist(a.p, p) - dist(b.p, p)).slice(0, 8);
      for (const q of near) structureStep(SEED, q, 1e9);
    }
    const t0 = performance.now();
    renderGlobe(ctx, img as never, v, { explorer: ex, terrain, party: pl.spawn, heading: [0, 0, 1], pole: [0, 0, 1], spawn: pl.spawn, markers, time: 1.0, regions: [] });
    for (let i = 0; i < 3; i++) renderGlobe(ctx, img as never, v, { explorer: ex, terrain, party: pl.spawn, heading: [0, 0, 1], pole: [0, 0, 1], spawn: pl.spawn, markers, time: 1.0, regions: [] });
    const t1 = performance.now();
    const file = out + '/' + tag + '-s' + SEED + '-' + dx + '_' + dy + '-z' + zoom + '.png';
    writeFileSync(file, png(W, H, buf, UPS));
    console.log(file, 'render ms (first+3 cached):', Math.round(t1 - t0));
  }
}
