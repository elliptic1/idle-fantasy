// Route picture (mountains-wide, Todd 2026-12-12: the way to The Whispering Crypt went "up and down that
// mountain two times instead of just walking around it"): a top-down map of the land between home and a
// place (rock dark, mountain trails tan, ground shaded by height, water blue), with the Map's dotted line
// to it (yellow: the planned way where the walk has one, else the straight line) and the way the party
// really walks there, headless (white). Runs on any checkout, so before and after can be compared.
//   npx tsx tools/route-shot.ts <seed> <place id> <out.png>     env: FROM=face,i,j (start; home by default), PX (pixels a tile, 2), MAXT (s of walk, 900)
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as E from '../src/economy';
import { BLOCKED, CHUNK, generateChunk, planet, Tile, WATER } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { angle, fromFace, RADIUS, tangent, tileCenter, tileOf, walk, type V3 } from '../src/bigworld/sphere';

const seed = Number(process.argv[2]), id = process.argv[3], file = process.argv[4];
const PX = Number(process.env.PX ?? 2), MAXT = Number(process.env.MAXT ?? 900);
const pl = planet(seed), fromEnv = process.env.FROM?.split(',').map(Number);
const home: V3 = fromEnv ? fromFace(fromEnv[0], fromEnv[1] + 0.5, fromEnv[2] + 0.5) : pl.spawn, place = placesOf(seed).find(q => q.id === id);
if (!place) throw new Error(`no place ${id} on seed ${seed}`);

// ---- the walk, headless (as tests/mountain-wide) -----------------------------------------------
const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const g = E.newGame(0, seed);
g.heroes.forEach(h => { h.level = 30; });
const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never) as unknown as Record<string, any>;
w.jump(home, tangent(home, [place.p[0] - home[0], place.p[1] - home[1], place.p[2] - home[2]]));
w.setDestination({ id: place.id, name: place.name, p: place.p });
const walked: V3[] = [];
let dotted: V3[] | null = null, secs = 0;
for (let f = 0; f < MAXT * 30 && w.game.world.dest; f++) {
  w.nextEnemy = 1e12; w.enemy = null; w.nextChest = 1e12;
  w.update(1 / 30, 0);
  if (f % 10 === 0) walked.push(w.pos as V3);
  // The Map's dotted line, as it stands once the way is planned (or the straight line: no planned way).
  if (!dotted && typeof w.routeAhead === 'function') { const r = w.routeAhead(); if (r) dotted = r; }
  secs = f / 30;
}
const arrived = !w.game.world.dest;
dotted = [...(dotted ?? [home]), place.p];
console.log(`${arrived ? 'arrived' : 'not there'} after ${secs.toFixed(0)} s, ${walked.length} trail points; dotted line ${dotted.length} points`);

// ---- the map -------------------------------------------------------------------------------------
const pts = [home, place.p, ...walked].map(tileOf).filter(t => t.face === tileOf(home).face);
const face = tileOf(home).face, M = 30;
const i0 = Math.min(...pts.map(t => t.i)) - M, j0 = Math.min(...pts.map(t => t.j)) - M;
const SW = Math.max(...pts.map(t => t.i)) + M - i0, SH = Math.max(...pts.map(t => t.j)) + M - j0;
const W = SW * PX, H = SH * PX, rgb = new Uint8Array(W * H * 3);
const chunks = new Map<string, ReturnType<typeof generateChunk>>();
const put = (x: number, y: number, c: number[]) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 3; rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2]; };
for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
  const i = i0 + x, j = j0 + y, cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), k = `${cx},${cy}`;
  let ch = chunks.get(k);
  if (!ch) { ch = generateChunk(seed, face, cx, cy); chunks.set(k, ch); }
  const o = (j - cy * CHUNK) * CHUNK + (i - cx * CHUNK), t = ch.tiles[o], a = ch.alt[o] / 4;
  let c: number[];
  if (WATER[t] || t === Tile.River) c = [60, 110, 190];
  else if (BLOCKED[t]) c = [70, 62, 66];
  else if (t === Tile.Road && a > 8) c = [222, 190, 120];
  else { const s = Math.min(1, a / 50); c = [Math.round(90 + 150 * s), Math.round(150 + 80 * s), Math.round(80 + 160 * s)]; }
  // Contours every 5 tiles of height.
  if (Math.floor(a / 5) !== Math.floor((ch.alt[Math.min(CHUNK * CHUNK - 1, o + 1)] / 4) / 5)) c = c.map(v => v * 0.82);
  for (let dy = 0; dy < PX; dy++) for (let dx = 0; dx < PX; dx++) put(x * PX + dx, y * PX + dy, c);
}
const plot = (p: V3, c: number[], r: number) => { const t = tileOf(p); const x = (t.i - i0) * PX + PX / 2, y = (t.j - j0) * PX + PX / 2; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) put(Math.round(x + dx), Math.round(y + dy), c); };
// The dotted line: a dot every 3 tiles along it.
let n = 0;
for (let s = 0; s + 1 < dotted.length; s++) {
  const a = dotted[s], b = dotted[s + 1], L = angle(a, b) * RADIUS, f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  for (let t = 0; t < L; t += 1) if (n++ % 3 === 0) plot(walk(a, f, t).p, [255, 224, 102], 1);
}
for (const p of walked) plot(p, [255, 255, 255], 0);
plot(home, [40, 200, 255], 3);
plot(place.p, [255, 80, 80], 3);
// PNG.
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; Buffer.from(rgb.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1); }
const crcT = new Int32Array(256).map((_, k) => { let c = k; for (let b = 0; b < 8; b++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(file, `${W}x${H}`, `walk ${secs.toFixed(0)} s`);
void tileCenter;
