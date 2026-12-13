// World Map detail (2026-12-12, Todd: "give the world map more detail"). Close up the Map used to be one flat
// colour per ~50-tile terrain cell (a plains world was a green slab with a few pale rectangles). This
// module reads the SAME fields the walking world is built from (elevation, ridge, range, road and moisture
// noise in gen.ts), so the Map shows what the party will meet: coasts and beaches, forests, marsh, meadows,
// hills and mountain ranges with snow caps and a lit side, roads, rivers and lakes (hydrology), and pixel-art
// trees, peaks, knolls, dunes and flowers stamped on a world-anchored grid so they never swim as you pan.
// Pure (no DOM): mapview.ts feeds it the pixel buffers and a projector.
import { fbm3, ihash, ridge3, u01 } from './noise';
import { altitudeOf, fieldsAt, hydroCell, hydroReady, HC, LAKE_ACC, planetWater, RIVER_ACC, snowy } from './gen';
import { faceCoords, faceOf, fromFace, N, RADIUS, type V3 } from './sphere';

/** Tiles per map pixel at a view: the planet radius over the pixels a radius spans. */
export const tilesPerPx = (k: number) => RADIUS / k;
/** The detailed fields are drawn from this many tiles a pixel and finer; they fade in over the 60 tiles before it. */
export const FIELD_TPP = 90, FIELD_FADE = 50;
/** 0 (not at all) .. 1 (fully): how much of the detail shows at tpp tiles a pixel. */
export const fieldWeight = (tpp: number) => Math.max(0, Math.min(1, (FIELD_TPP - tpp) / FIELD_FADE));

/** Terrain classes of a map pixel (detail mode). */
export const K = { DEEP: 0, SEA: 1, SHALLOW: 2, SAND: 3, GROUND: 4, MEADOW: 5, FOREST: 6, MARSH: 7, HILL: 8, ROCK: 9, PEAK: 10, SNOW: 11 } as const;
/** Flags of a pixel: a road or a river/lake was painted there (no sprite stands on it). */
export const F_ROAD = 1, F_WATER = 2;

/** Stride of the field grid: elevation, ridge, range ("pass"), road, moisture. */
export const NFLD = 6;
/** The generator's fields at unit vector p (gen.ts fieldsAt: elevation, ridge, range, road, moisture, sea-level temperature). */
export { fieldsAt };

export const BEACH = 0.009;
/** The terrain class from elevation above the sea (lift), the ridge and range fields, moisture, altitude (tiles) and sea-level temperature t (world gen 8). */
export function landClass(lift: number, f1: number, f2: number, f4: number, alt: number, t: number): number {
  if (lift < 0) return lift < -0.06 ? K.DEEP : lift < -0.015 ? K.SEA : K.SHALLOW;
  if (lift < BEACH) return K.SAND;
  const snow = snowy(t, alt);
  if (lift > 0.025 && f1 > 0.9 && f2 > 0.5) return snow ? K.SNOW : f1 > 0.935 ? K.PEAK : K.ROCK;
  if (snow) return K.SNOW;
  if (lift > 0.02 && f2 > 0.42 && f1 > 0.8 && alt > 5) return K.HILL;
  if (f4 > 0.575) return K.FOREST;
  if (alt < 3 && f4 > 0.56) return K.MARSH;
  if (alt > 7) return K.HILL;
  if (f4 < 0.43) return K.MEADOW;
  return K.GROUND;
}

const mix = (a: readonly number[], b: readonly number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: readonly number[], m: number) => [a[0] * m, a[1] * m, a[2] * m];
const SEA_DEEP = [20, 46, 98], SEA = [32, 82, 148], SHALLOW = [70, 140, 190], SAND = [228, 208, 152];
const ROCK = [122, 114, 112], SNOW = [244, 246, 252], FOREST = [34, 94, 56], MARSH = [78, 116, 92], HILLC = [150, 156, 98], MEADOW = [168, 196, 100];
const OUT = [0, 0, 0];
const lerp3 = (a: readonly number[], b: readonly number[], t: number, m: number) => {
  OUT[0] = (a[0] + (b[0] - a[0]) * t) * m; OUT[1] = (a[1] + (b[1] - a[1]) * t) * m; OUT[2] = (a[2] + (b[2] - a[2]) * t) * m;
};
/**
 * Ground colour of a class over the region's palette colour pal, with a tone (about 1) for the soft
 * blotches; alt is the altitude in tiles (rock darkens and snow brightens with it). Returns a shared
 * array, valid until the next call (this runs once a pixel).
 */
export function fieldColorShared(cls: number, pal: readonly number[], lift: number, alt: number, tone: number): number[] {
  switch (cls) {
    case K.DEEP: case K.SEA: case K.SHALLOW: {
      const d = Math.min(1, -lift / 0.075);
      if (d < 0.5) lerp3(SHALLOW, SEA, d * 2, 1); else lerp3(SEA, SEA_DEEP, (d - 0.5) * 2, 1);
      return OUT;
    }
    case K.SAND: lerp3(SAND, pal, 0.12, tone); return OUT;
    case K.FOREST: lerp3(pal, FOREST, 0.7, tone); return OUT;
    case K.MARSH: lerp3(pal, MARSH, 0.65, tone); return OUT;
    case K.MEADOW: lerp3(pal, MEADOW, 0.4, tone); return OUT;
    case K.HILL: {
      const r = Math.min(0.55, Math.max(0, (alt - 7) / 40));
      OUT[0] = ((pal[0] + (HILLC[0] - pal[0]) * 0.5) * (1 - r) + ROCK[0] * r) * tone;
      OUT[1] = ((pal[1] + (HILLC[1] - pal[1]) * 0.5) * (1 - r) + ROCK[1] * r) * tone;
      OUT[2] = ((pal[2] + (HILLC[2] - pal[2]) * 0.5) * (1 - r) + ROCK[2] * r) * tone;
      return OUT;
    }
    case K.ROCK: lerp3(ROCK, SNOW, Math.min(0.4, Math.max(0, (alt - 20) / 80)), tone); return OUT;
    case K.PEAK: lerp3(ROCK, SNOW, 0.3, tone * 0.96); return OUT;
    case K.SNOW: OUT[0] = SNOW[0] * (0.93 + 0.07 * tone); OUT[1] = SNOW[1] * (0.93 + 0.07 * tone); OUT[2] = SNOW[2] * (0.93 + 0.07 * tone); return OUT;
    default: OUT[0] = pal[0] * tone; OUT[1] = pal[1] * tone; OUT[2] = pal[2] * tone; return OUT;
  }
}
export const fieldColor = (cls: number, pal: readonly number[], lift: number, alt: number, tone: number) => fieldColorShared(cls, pal, lift, alt, tone).slice();

/** Smooth 2D value noise (0..1) on face tile coordinates. */
export function vn2(seed: number, x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = u01(ihash(seed, xi, yi)), b = u01(ihash(seed, xi + 1, yi)), c = u01(ihash(seed, xi, yi + 1)), d = u01(ihash(seed, xi + 1, yi + 1));
  return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
}

/** The buffers of one map view that the detail passes read and paint (mapview.ts PixCache). */
export interface DetailTarget {
  W: number; H: number;
  /** 0 space, 1 rim, 2 terrain, 3 explored cell. */
  kind: Uint8Array;
  rgb: Uint8ClampedArray; cloud: Float32Array;
  cls: Uint8Array; flag: Uint8Array; biome: Uint8Array;
}
export interface Projector {
  project(p: V3): { x: number; y: number } | null;
  unproject(x: number, y: number): V3 | null;
}

function blend(t: DetailTarget, x: number, y: number, c: readonly number[], a: number) {
  if (x < 0 || y < 0 || x >= t.W || y >= t.H) return false;
  const o = y * t.W + x;
  if (t.kind[o] < 2) return false;
  const w = a * (1 - t.cloud[o]);
  if (w <= 0.003) return true;
  t.rgb[o * 3] += (c[0] - t.rgb[o * 3]) * w; t.rgb[o * 3 + 1] += (c[1] - t.rgb[o * 3 + 1]) * w; t.rgb[o * 3 + 2] += (c[2] - t.rgb[o * 3 + 2]) * w;
  return true;
}
const landy = (cls: number) => cls >= K.SAND;
const waterWalls = (cls: number) => cls >= K.SAND && cls !== K.ROCK && cls !== K.PEAK && cls !== K.SNOW;

/** A line of width wpx (1..3) in colour c, only over classes ok(cls); marks the flag. */
function line(t: DetailTarget, x0: number, y0: number, x1: number, y1: number, wpx: number, c: readonly number[], a: number, flag: number, ok: (cls: number) => boolean) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2)), size = wpx >= 2.6 ? 3 : wpx >= 1.6 ? 2 : 1, back = size === 3 ? 1 : 0;
  for (let i = 0; i <= n; i++) {
    const x = Math.floor(x0 + (x1 - x0) * i / n) - back, y = Math.floor(y0 + (y1 - y0) * i / n) - back;
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= t.W || yy >= t.H) continue;
      const o = yy * t.W + xx;
      if (!ok(t.cls[o])) continue;
      if (blend(t, xx, yy, c, a)) t.flag[o] |= flag;
    }
  }
}

/** Roads: the contour of the road field (the generator lays roads along |f - 0.5| < 0.0045), one pixel wide. */
export function paintRoads(t: DetailTarget, road: Float32Array, alpha: number) {
  if (alpha < 0.05) return;
  const W = t.W, H = t.H, ROADC = [206, 178, 126], EDGE = [120, 92, 60];
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const o = y * W + x;
    if (t.kind[o] < 2 || !(t.cls[o] === K.GROUND || t.cls[o] === K.MEADOW || t.cls[o] === K.FOREST || t.cls[o] === K.MARSH || t.cls[o] === K.HILL)) continue;
    const v = road[o] - 0.5;
    if ((v < 0) !== (road[o + 1] - 0.5 < 0) || (v < 0) !== (road[o + W] - 0.5 < 0)) {
      if (t.flag[o] & F_WATER) continue;
      blend(t, x, y, ROADC, 0.85 * alpha); t.flag[o] |= F_ROAD;
      blend(t, x + 1, y + 1, EDGE, 0.25 * alpha);
    }
  }
}

export interface HydroResult { missing: boolean; computed: number }
/**
 * Rivers and lakes from the hydrology (the same cells the walking world cuts its rivers from): each river
 * cell runs to its downstream cell as a wandering line a pixel or two wide; filled basins are lakes.
 * hydroCell floods a whole 8,192-tile block the first time (~0.4 s), so at most blocksAllowed new blocks are
 * computed a call; the rest wait for a later frame (missing).
 */
export function paintWater(t: DetailTarget, seed: number, pr: Projector, tpp: number, alpha: number, blocksAllowed: number): HydroResult {
  const res: HydroResult = { missing: false, computed: 0 };
  if (alpha < 0.05 || tpp > 70) return res;
  const seen = new Set<number>(), cells: { face: number; ci: number; cj: number }[] = [];
  const cellsPerFace = N / HC;
  for (let y = 0; y < t.H; y += 3) for (let x = 0; x < t.W; x += 3) {
    const p = pr.unproject(x + 0.5, y + 0.5);
    if (!p) continue;
    const face = faceOf(p), fc = faceCoords(p, face), ci = Math.floor(fc.a / HC), cj = Math.floor(fc.b / HC);
    const key = (face * 16384 + ci) * 16384 + cj;
    if (seen.has(key) || ci < 0 || cj < 0 || ci >= cellsPerFace || cj >= cellsPerFace) continue;
    seen.add(key); cells.push({ face, ci, cj });
  }
  // The ring of neighbours too: a river cell just off screen still draws into it.
  const all = new Map<number, { face: number; ci: number; cj: number }>();
  for (const c of cells) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ci = c.ci + di, cj = c.cj + dj;
    if (ci < 0 || cj < 0 || ci >= cellsPerFace || cj >= cellsPerFace) continue;
    all.set((c.face * 16384 + ci) * 16384 + cj, { face: c.face, ci, cj });
  }
  // Zoomed out, only the bigger rivers (the small ones are a crowd of lines).
  const minAcc = RIVER_ACC * Math.pow(Math.max(1, tpp / 6), 1.5);
  const WATERC = [74, 148, 208], BANK = [150, 196, 226];
  const mid = (c: number) => c * HC + HC / 2;
  const walls = (cls: number) => waterWalls(cls) || cls === K.HILL;
  // World gen 8: the planet's rivers and lakes (gen.ts planetWater), over the face boxes on screen.
  const boxes = new Map<number, number[]>();
  for (const c of cells) {
    const b = boxes.get(c.face);
    if (!b) boxes.set(c.face, [c.ci, c.cj, c.ci, c.cj]);
    else { b[0] = Math.min(b[0], c.ci); b[1] = Math.min(b[1], c.cj); b[2] = Math.max(b[2], c.ci); b[3] = Math.max(b[3], c.cj); }
  }
  for (const [face, b] of boxes) {
    const pw = planetWater(seed, face, b[0] * HC, b[1] * HC, (b[2] + 1) * HC, (b[3] + 1) * HC, HC);
    for (const l of pw.lakes) {
      const q = pr.project(fromFace(face, l.x, l.y)), rp = l.r / tpp;
      if (!q) continue;
      if (rp < 1.1) { if (q.x >= 0 && q.y >= 0 && q.x < t.W && q.y < t.H && blend(t, Math.floor(q.x), Math.floor(q.y), WATERC, 0.9 * alpha)) t.flag[Math.floor(q.y) * t.W + Math.floor(q.x)] |= F_WATER; continue; }
      const R = Math.ceil(rp + 1);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const x = Math.floor(q.x) + dx, y = Math.floor(q.y) + dy, lump = 0.84 + 0.3 * u01(ihash(seed ^ 0x1b4e, x * 7, y * 13));
        const d = Math.hypot(dx + 0.5 - (q.x % 1), dy + 0.5 - (q.y % 1)) / (rp * lump);
        if (d > 1 || x < 0 || y < 0 || x >= t.W || y >= t.H) continue;
        const o = y * t.W + x;
        if (!walls(t.cls[o])) continue;
        if (blend(t, x, y, d > 0.85 && rp > 4 ? BANK : WATERC, 0.9 * alpha)) t.flag[o] |= F_WATER;
      }
    }
    for (const rv of pw.rivers) {
      const a = pr.project(fromFace(face, rv.ax, rv.ay)), z = pr.project(fromFace(face, rv.bx, rv.by));
      if (a && z) line(t, a.x, a.y, z.x, z.y, Math.min(3, Math.max(1, rv.w / tpp)), WATERC, 0.92 * alpha, F_WATER, walls);
    }
  }
  for (const { face, ci, cj } of all.values()) {
    if (!hydroReady(seed, face, ci, cj)) {
      if (res.computed >= blocksAllowed) { res.missing = true; continue; }
      res.computed++;
    }
    const c = hydroCell(seed, face, ci, cj);
    // Only the streams that reach the sea or a planet river or lake (as the walking world draws them).
    if (c.sea || c.alt < 0 || !c.reaches || c.join) continue;
    if (c.basin && c.acc >= LAKE_ACC) {
      const r = Math.min(14, 4 + 1.5 * Math.sqrt(c.acc - LAKE_ACC)) * 1.1;
      const q = pr.project(fromFace(face, mid(ci), mid(cj)));
      const rp = r / tpp;
      if (q && rp >= 1.1) {
        const R = Math.ceil(rp + 1);
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          const x = Math.floor(q.x) + dx, y = Math.floor(q.y) + dy, lump = 0.78 + 0.5 * u01(ihash(seed ^ 0x1a4e, x * 7 + ci, y * 13 + cj));
          const d = Math.hypot(dx + 0.5 - (q.x % 1), dy + 0.5 - (q.y % 1)) / (rp * (0.85 + 0.15 * lump));
          if (d > 1 || x < 0 || y < 0 || x >= t.W || y >= t.H) continue;
          const o = y * t.W + x;
          if (!waterWalls(t.cls[o]) && t.cls[o] !== K.HILL) continue;
          if (blend(t, x, y, d > 0.72 ? BANK : WATERC, 0.9 * alpha)) t.flag[o] |= F_WATER;
        }
      }
    }
    if (c.acc < minAcc || !c.down) continue;
    const w = Math.min(2.4, 1 + 0.9 * Math.log2(c.acc / RIVER_ACC));
    const d = hydroCell(seed, face, c.down.ci, c.down.cj);
    let ax = mid(ci), ay = mid(cj), bx = d.join ? d.join.x : mid(c.down.ci), by = d.join ? d.join.y : mid(c.down.cj);
    if (d.sea) { bx = (ax + bx) / 2; by = (ay + by) / 2; }
    const len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len, STEPS = 6;
    let px: number | null = null, py: number | null = null;
    for (let s = 0; s <= STEPS; s++) {
      const f = s / STEPS, wob = s === 0 || s === STEPS ? 0 : (u01(ihash(seed ^ 0x7137, ci * 977 + s, cj * 31 + c.down.ci)) - 0.5) * 0.5 * HC * Math.sin(Math.PI * f);
      const q = pr.project(fromFace(face, ax + (bx - ax) * f + nx * wob, ay + (by - ay) * f + ny * wob));
      if (q && px !== null && py !== null) line(t, px, py, q.x, q.y, Math.min(3, Math.max(1, w / tpp)), WATERC, 0.92 * alpha, F_WATER, walls);
      px = q ? q.x : null; py = q ? q.y : null;
    }
  }
  return res;
}

// ---- sprites ---------------------------------------------------------------------------------
const PAL: Record<string, readonly number[]> = {
  h: [124, 184, 92], g: [62, 138, 70], q: [34, 96, 56], t: [96, 66, 40], k: [44, 40, 56],
  S: [248, 250, 255], s: [208, 218, 236], L: [176, 168, 156], l: [198, 192, 176], r: [134, 126, 124], d: [96, 90, 98],
  a: [170, 196, 104], b: [120, 164, 82], c: [88, 130, 74], n: [104, 160, 150], m: [60, 110, 110],
  y: [238, 214, 136], o: [214, 186, 112], e: [78, 128, 76], R: [150, 120, 110],
};
const SPRITES: Record<string, string[]> = {
  treeS: ['.h.', 'hgg', 'gqq', '.t.'],
  treeB: ['..h..', '.hhg.', 'hhggq', '.gggq', 'ggqqq', '..t..'],
  pineS: ['.h.', '.g.', 'hgq', 'gqq', '.t.'],
  pineB: ['..h..', '..g..', '.hgq.', '.ggq.', 'hggqq', 'ggqqq', '..t..'],
  peakS: ['..S..', '.SSd.', '.LLdd', 'LLLrd'],
  peakB: ['...S...', '..SSs..', '.lSsrd.', '.lLLrdd', 'lLLLrrd', 'LLLLLrd'],
  rockS: ['.L.', 'LLr', 'rrd'],
  knollS: ['.hh.', 'hhgg', 'bggq'],
  knollB: ['..hhh..', '.hhhgg.', 'hhhgggq', 'bggggqq'],
  duneS: ['.yy..', 'yooo.', 'ooooo'],
  cactus: ['.e.', 'ee.', '.e.'],
  reed: ['.m.', 'nmn', '.m.'],
  tuft: ['.b.', 'bcb'],
};
const FLOWER = [[250, 236, 120], [250, 150, 170], [255, 208, 140], [200, 160, 250]];

interface Stamp { x: number; y: number; o: number; spr: string[]; flip: boolean; shadow: boolean }
/**
 * World-anchored pixel-art features: trees on forest, pines on cold forest, knolls on hills, peaks on
 * mountain rock, dunes on desert sand, reeds on marsh, flowers on meadow, tufts and rocks on grass. The
 * grid is G tiles (a power of two chosen so features are ~5-10 px apart); each cell's feature has a hashed
 * jitter and presence, so panning never makes them swim and zooming changes them in whole steps.
 */
export function stampSprites(t: DetailTarget, seed: number, pr: Projector, tpp: number, weight: number) {
  if (weight < 0.45) return 0;
  let G = 4; while (G / tpp < 5) G *= 2;
  const big = G / tpp >= 7.5;
  const seen = new Set<number>(), stamps: Stamp[] = [];
  for (let y = 0; y < t.H; y += 3) for (let x = 0; x < t.W; x += 3) {
    const p0 = pr.unproject(x + 0.5, y + 0.5);
    if (!p0) continue;
    const face = faceOf(p0), fc = faceCoords(p0, face), ia = Math.floor(fc.a / G), ib = Math.floor(fc.b / G);
    const key = (face * 4194304 + ia) * 4194304 + ib;
    if (seen.has(key)) continue;
    seen.add(key);
    const h = ihash(seed ^ 0x5171, ia * 31 + face, ib), h2 = ihash(seed ^ 0x5172, ia, ib * 17 + face);
    const q = pr.project(fromFace(face, (ia + 0.12 + 0.76 * u01(h2)) * G, (ib + 0.12 + 0.76 * u01(h2 >>> 8 ^ h)) * G));
    if (!q) continue;
    const sx = Math.floor(q.x), sy = Math.floor(q.y);
    if (sx < 0 || sy < 0 || sx >= t.W || sy >= t.H) continue;
    const o = sy * t.W + sx, cls = t.cls[o], bio = t.biome[o], r = u01(h), flip = (h & 1) === 1;
    if (t.kind[o] < 2 || (t.flag[o] & (F_ROAD | F_WATER))) continue;
    let spr: string | null = null, shadow = true;
    switch (cls) {
      case K.FOREST: if (r < 0.9) spr = bio === 4 || bio === 8 ? (big ? 'pineB' : 'pineS') : big ? 'treeB' : 'treeS'; break;
      case K.HILL: if (r < 0.55) spr = big ? 'knollB' : 'knollS'; break;
      case K.PEAK: if (r < 0.95) spr = big ? 'peakB' : 'peakS'; break;
      case K.ROCK: if (r < 0.7) spr = big ? 'peakB' : 'peakS'; break;
      case K.MARSH: if (r < 0.5) { spr = 'reed'; shadow = false; } break;
      case K.SAND: if (bio === 2 && r < 0.45) spr = r < 0.1 ? 'cactus' : 'duneS'; break;
      case K.GROUND: if (bio === 2) { if (r < 0.4) spr = r < 0.06 ? 'cactus' : 'duneS'; } else if (r < 0.14) spr = 'tuft'; else if (r > 0.97) spr = 'rockS'; shadow = spr === 'rockS'; break;
      case K.MEADOW: if (r < 0.2) spr = 'tuft'; shadow = false; break;
      default: break;
    }
    if (cls === K.MEADOW) {
      // Flowers: a few single bright pixels in the cell.
      if (r < 0.55 && tpp < 14) for (let i = 0; i < 1; i++) { const fh = ihash(seed ^ 0xf10, ia * 3 + i, ib); stamps.push({ x: sx + (fh & 3) - 1, y: sy + ((fh >>> 3) & 3) - 1, o, spr: ['F' + (fh >>> 6) % FLOWER.length], flip: false, shadow: false }); }
    }
    if (spr) stamps.push({ x: sx, y: sy, o, spr: SPRITES[spr], flip, shadow });
  }
  stamps.sort((a, b) => a.y - b.y);
  for (const s of stamps) {
    if (s.spr.length === 1 && s.spr[0][0] === 'F') { blend(t, s.x, s.y, FLOWER[+s.spr[0][1]], 0.95 * weight); continue; }
    const h = s.spr.length, w = s.spr[0].length, x0 = s.x - (w >> 1), y0 = s.y - h + 1;
    if (s.shadow) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (s.spr[j][s.flip ? w - 1 - i : i] === '.') continue;
      const xx = x0 + i + 1, yy = y0 + j + 1;
      if (xx < 0 || yy < 0 || xx >= t.W || yy >= t.H || !landy(t.cls[yy * t.W + xx])) continue;
      blend(t, xx, yy, [20, 34, 30], 0.28 * weight);
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ch = s.spr[j][s.flip ? w - 1 - i : i];
      if (ch === '.') continue;
      const xx = x0 + i, yy = y0 + j;
      if (xx < 0 || yy < 0 || xx >= t.W || yy >= t.H || !landy(t.cls[yy * t.W + xx])) continue;
      blend(t, xx, yy, PAL[ch] ?? PAL.g, weight);
    }
  }
  return stamps.length;
}

/** A town's surroundings: a worn patch with small roofs and field strips round the glyph (decor, hashed from the id). */
export function settlement(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, tier: number, sc: number) {
  let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const rnd = (n: number) => u01(ihash(h >>> 0, n, 7));
  const R = Math.round((5 + 2 * tier) * Math.max(1, sc * 0.8));
  ctx.globalAlpha = 0.55; ctx.fillStyle = '#b89a66';
  for (let j = -R; j <= R; j++) { const span = Math.floor(Math.sqrt(R * R - j * j) * 1.25); ctx.fillRect(Math.round(x) - span, Math.round(y) + j, span * 2, 1); }
  ctx.globalAlpha = 1;
  const FIELD = ['#d8c668', '#a8c850', '#c9a850'];
  const nf = 3 + tier;
  for (let i = 0; i < nf; i++) {
    const a = rnd(i) * Math.PI * 2, d = R * (1.1 + 0.5 * rnd(i + 40)), fx = Math.round(x + Math.cos(a) * d), fy = Math.round(y + Math.sin(a) * d * 0.8);
    ctx.fillStyle = FIELD[i % 3]; ctx.fillRect(fx - 2, fy - 1, 5, 3);
    ctx.fillStyle = '#00000022'; ctx.fillRect(fx - 2, fy, 5, 1);
  }
  const nh = 4 + tier * 2;
  for (let i = 0; i < nh; i++) {
    const a = rnd(i + 100) * Math.PI * 2, d = R * (0.45 + 0.55 * rnd(i + 200)), hx = Math.round(x + Math.cos(a) * d), hy = Math.round(y + Math.sin(a) * d * 0.8);
    ctx.fillStyle = '#10121e'; ctx.fillRect(hx - 1, hy - 1, 4, 4);
    ctx.fillStyle = i % 3 === 0 ? '#d0483c' : i % 3 === 1 ? '#a8623c' : '#8a7a68'; ctx.fillRect(hx, hy - 1, 2, 1);
    ctx.fillStyle = '#f2e6c8'; ctx.fillRect(hx, hy, 2, 2);
  }
}
