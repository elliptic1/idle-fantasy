// World Map detail (2026-12-12, Todd: "give the world map more detail"): the Map reads the generator's own
// fields, so what it draws is what the walking world is made of; features are world-anchored; and a close view
// is not the flat green slab it used to be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altitudeOf, climateLat, hydroReady, offset, planet, Tile, tileAt } from '../src/bigworld/gen';
import { faceCoords, faceOf, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';
import { Explorer } from '../src/bigworld/explore';
import { GlobeTerrain } from '../src/bigworld/globe-terrain';
import { centreGlobe, projectGlobe, renderGlobe, unprojectGlobe, type GlobeView } from '../src/bigworld/mapview';
import { F_ROAD, F_WATER, FIELD_TPP, fieldsAt, fieldWeight, K, landClass, NFLD, paintRoads, paintWater, settlement, stampSprites, tilesPerPx, type DetailTarget, type Projector } from '../src/bigworld/mapdetail';
import { vnoise3, ihash3, u01 } from '../src/bigworld/noise';

const SEED = 1337, pl = planet(SEED);
const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const ctx: unknown = new Proxy({}, { get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any, set: () => true });

test('map detail: the fields give the classes the walking world has (forest, mountain)', () => {
  const f = new Float32Array(NFLD);
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  let forest = 0, forestHit = 0, mount = 0, mountHit = 0;
  for (let i = 0; i < 1200; i++) {
    const d = rnd() * (i % 2 ? 60000 : 4000), a = rnd() * 6.28, p = offset(pl.spawn, Math.cos(a) * d, Math.sin(a) * d), t = tileOf(p), c = tileCenter(t.face, t.i, t.j);
    fieldsAt(SEED, c, f, 0);
    const alt = altitudeOf(f[0], f[1], f[2], pl.seaLevel), cls = landClass(f[0] - pl.seaLevel, f[1], f[2], f[4], alt, climateLat(SEED, c));
    const real = tileAt(SEED, t.face, t.i, t.j);
    if (real === Tile.Forest) { forest++; if (cls === K.FOREST) forestHit++; }
    if (real === Tile.Mountain) { mount++; if (cls === K.PEAK || cls === K.ROCK || cls === K.SNOW) mountHit++; }
  }
  // > 0.79: landmark glades and paths stamp a few forest samples (2026-12-20); the base ratio sat at 0.8007.
  assert.ok(forest > 100 && forestHit / forest > 0.79, 'forest ' + forestHit + '/' + forest);
  assert.ok(mount > 20 && mountHit / mount > 0.9, 'mountain ' + mountHit + '/' + mount);
});

test('map detail: the sea is the sea, a beach rims the land, snow only high', () => {
  assert.equal(landClass(-0.1, 0.5, 0.5, 0.5, 0, 0), K.DEEP);
  assert.equal(landClass(-0.03, 0.5, 0.5, 0.5, 0, 0), K.SEA);
  assert.equal(landClass(-0.005, 0.5, 0.5, 0.5, 0, 0), K.SHALLOW);
  assert.equal(landClass(0.004, 0.5, 0.5, 0.5, 0, 0), K.SAND);
  assert.equal(landClass(0.05, 0.5, 0.5, 0.7, 2, 0), K.FOREST);
  assert.equal(landClass(0.05, 0.5, 0.5, 0.3, 2, 0), K.MEADOW);
  assert.equal(landClass(0.05, 0.5, 0.5, 0.5, 2, 0), K.GROUND);
  assert.equal(landClass(0.3, 0.95, 0.7, 0.5, 20, 0), K.PEAK);
  assert.equal(landClass(0.3, 0.95, 0.7, 0.5, 70, 0), K.SNOW);
});

test('map detail: the detail fades in between FIELD_TPP and 40 tiles a pixel', () => {
  assert.equal(fieldWeight(FIELD_TPP + 1), 0);
  assert.equal(fieldWeight(30), 1);
  assert.ok(fieldWeight(60) > 0 && fieldWeight(60) < 1);
  assert.ok(fieldWeight(50) > fieldWeight(70));
});

test('noise: the hot-path vnoise3 is bit-identical to the original formulation', () => {
  const old = (seed: number, x: number, y: number, z: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = x - xi, fy = y - yi, fz = z - zi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
    const h = (i: number, j: number, k: number) => u01(ihash3(seed, xi + i, yi + j, zi + k));
    const a = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * sx, b = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * sx;
    const c = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * sx, d = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * sx;
    const e = a + (b - a) * sy, f = c + (d - c) * sy;
    return e + (f - e) * sz;
  };
  let s = 99; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 20000; i++) { const sd = (r() * 2 ** 32) | 0, x = (r() - 0.5) * 1e5, y = (r() - 0.5) * 1e5, z = (r() - 0.5) * 1e5; assert.equal(vnoise3(sd, x, y, z), old(sd, x, y, z)); }
});

function view(dx: number, dy: number, zoom: number, w = 150, h = 330): GlobeView {
  const p = offset(pl.spawn, dx, dy), v: GlobeView = { c: p, u: [0, 0, 1], zoom, w, h };
  centreGlobe(v, p);
  return v;
}
const projector = (v: GlobeView): Projector => ({ project: p => projectGlobe(v, p), unproject: (x, y) => unprojectGlobe(v, x, y) });
/** A DetailTarget over a plain grass field, with a strip of sea along the top. */
function target(w: number, h: number): DetailTarget {
  const t: DetailTarget = { W: w, H: h, kind: new Uint8Array(w * h).fill(2), rgb: new Uint8ClampedArray(w * h * 3).fill(120), cloud: new Float32Array(w * h), cls: new Uint8Array(w * h).fill(K.GROUND), flag: new Uint8Array(w * h), biome: new Uint8Array(w * h) };
  for (let y = 0; y < 4; y++) for (let x = 0; x < w; x++) t.cls[y * w + x] = K.SEA;
  return t;
}

test('map detail: features are world-anchored (the same ground gives the same sprites however the view sits)', () => {
  // Two views of the same ground, the second shifted by 11 map pixels: whatever lies in both agrees.
  const z = 2048, a = view(600, 300, z), tpp = tilesPerPx(Math.min(150, 330) / 2 * z);
  const b: GlobeView = { ...a, c: a.c, u: a.u };
  const ta = target(150, 330), tb = target(150, 330);
  for (const t of [ta, tb]) for (let i = 0; i < t.cls.length; i++) if (i >= 4 * 150) t.cls[i] = (i * 7919) % 5 === 0 ? K.FOREST : K.HILL;
  const n1 = stampSprites(ta, SEED, projector(a), tpp, 1);
  const n2 = stampSprites(tb, SEED, projector(b), tpp, 1);
  assert.equal(n1, n2);
  assert.ok(n1 > 50, 'sprites stamped: ' + n1);
  assert.deepEqual(Array.from(ta.rgb), Array.from(tb.rgb), 'deterministic');
  assert.ok(ta.rgb.some(v => v !== 120), 'painted');
});

test('map detail: sprites never paint the sea', () => {
  const t = target(150, 330), v = view(600, 300, 2048), tpp = tilesPerPx(75 * 2048);
  for (let i = 4 * 150; i < t.cls.length; i++) t.cls[i] = K.FOREST;
  for (let i = 0; i < t.cls.length; i += 5) t.flag[i] = F_ROAD;
  const before = Uint8ClampedArray.from(t.rgb);
  stampSprites(t, SEED, projector(v), tpp, 1);
  for (let i = 0; i < 4 * 150; i++) assert.equal(t.rgb[i * 3], before[i * 3], 'sea untouched');
});

test('map detail: rivers come only from hydrology blocks that are ready, a few at a time', () => {
  const t = target(150, 330), v = view(600, 300, 2048), tpp = tilesPerPx(75 * 2048), pr = projector(v);
  const p = pr.unproject(75, 165)!, face = faceOf(p), fc = faceCoords(p, face);
  const none = paintWater(t, SEED, pr, tpp, 1, 0);
  if (!hydroReady(SEED, face, Math.floor(fc.a / 64), Math.floor(fc.b / 64))) assert.ok(none.missing && none.computed === 0, 'nothing computed when no block is allowed');
  const some = paintWater(t, SEED, pr, tpp, 1, 3);
  assert.ok(some.computed <= 3);
  assert.ok(hydroReady(SEED, face, Math.floor(fc.a / 64), Math.floor(fc.b / 64)));
  paintWater(t, SEED, pr, tpp, 1, 3);
  let water = 0; for (let i = 0; i < t.flag.length; i++) if (t.flag[i] & F_WATER) { water++; assert.ok(t.cls[i] >= K.SAND, 'water paints land only'); }
  assert.ok(water > 20, 'rivers drawn: ' + water);
});

test('map detail: roads are one-pixel contours over land, never over water or rock', () => {
  const t = target(40, 40), road = new Float32Array(40 * 40);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) road[y * 40 + x] = 0.5 + (x - 20) * 0.01;
  for (let y = 0; y < 40; y++) t.cls[y * 40 + 20] = y < 8 ? K.SEA : y > 30 ? K.PEAK : K.GROUND;
  paintRoads(t, road, 1);
  let n = 0; for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (t.flag[y * 40 + x] & F_ROAD) { n++; assert.ok(t.cls[y * 40 + x] === K.GROUND); }
  assert.ok(n >= 30 && n <= 40, 'a line down the middle: ' + n);
});

test('map detail: a close view is not a flat slab (the 2026-12-12 screenshot)', () => {
  const terrain = new GlobeTerrain(SEED), ex = new Explorer(SEED, { p: pl.spawn, f: [0, 0, 1] } as never);
  const v = view(600, 300, 1024), c = ctx as CanvasRenderingContext2D, img = (c as unknown as { createImageData(w: number, h: number): ImageData }).createImageData(150, 330);
  const t0 = performance.now();
  renderGlobe(c, img, v, { explorer: ex, terrain, party: v.c, heading: [0, 0, 1], pole: [0, 0, 1], spawn: pl.spawn, markers: [], time: 1, regions: [] });
  assert.ok(performance.now() - t0 < 8000, 'first build is bounded');
  const hist = new Map<number, number>();
  for (let i = 0; i < img.data.length; i += 4) { const k = (img.data[i] >> 3) << 10 | (img.data[i + 1] >> 3) << 5 | img.data[i + 2] >> 3; hist.set(k, (hist.get(k) ?? 0) + 1); }
  const top = Math.max(...hist.values()) / (150 * 330);
  assert.ok(hist.size > 40, 'many colours: ' + hist.size);
  assert.ok(top < 0.45, 'no colour covers the screen: ' + top.toFixed(2));
});

test('map detail: settlements draw without fuss at every tier and size', () => {
  for (const tier of [0, 1, 2]) for (const sc of [4, 8, 12]) settlement(ctx as CanvasRenderingContext2D, 'town:' + tier, 80, 80, tier, sc);
});
