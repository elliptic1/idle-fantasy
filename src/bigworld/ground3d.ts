// Overworld ground renderer for the chase camera (design §3.3): a per-column heightfield ray-march
// ("voxel space", Mode-7 on steroids) into a 180x320 pixel buffer that is blitted 1:1 and scaled up
// with nearest-neighbour, so everything stays pixel art.
//   near field: the tile chart (stream.ts WIN, 160 across), with textured pixel tiles per biome, hillshade, water shimmer,
//               shorelines, rivers, fords, bridges and roads;
//   far field:  the low-res heightfield (skyline cells, design §3.2) out to the horizon, in haze.
// Each column also records an occlusion profile (the highest terrain nearer than each depth bin) so
// sprites behind a ridge are clipped, and a depth buffer for tap picking.
import { BIOMES } from '../palettes';
import { BIOME, BLOCKED, climateLat, NO_LEVEL, snowLine as climateSnow, TILE_KINDS, Tile, WATER } from './gen';
import type { Heightfield, SkySample } from './skyline';
import { RADIUS, type V3 } from './sphere';
import { WIN, type Chart } from './stream';
import { LavaFar, LAVA_FADE, LAVA_FAR } from './lava-far';
import { ISLE_R, isleDistance } from './ember-isle';
import { CX, VH, VW, drop, depthOfRow, stepAt, type Cam } from './view3d';
import { ledgeHeight, ledgeWobble, snowCover, stepPhase, terraceAt, terraceField, TREAD } from './slopes';
import { Prop } from './flora';
import { calmAt, canopyAt, CROWN_FOOT, crownRadius, crownTop, domeAt, farCanopy, farRise, FAR_RISE_FROM, PROP_FULL, PX_FADE_HI, structBoost } from './horizon';
import { leafRamp, SPECIES } from './trees';
import { SPECIES_LIST, speciesCode } from './tree-species';
import type { Fire } from './forge-fire';
import { FORGE_R } from './forge-id';
import { hit, enterElem, faceAt, faceBegin, faceRGB, liftAbs, ray, rgbOut, structClock, structTop, topOut, topRGB, type Structure } from './structures';

// Ground colours per (palette, tile type).
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v * (1 - k) + b[i] * k));
const COLORS: number[][] = [];
BIOMES.forEach(b => {
  const grey = [118, 116, 128];
  // Climates (2026-12-14): a palette may set its own rock, sand and sea (palettes.ts).
  COLORS.push(
    b.turf,                                   // Ground
    b.path,                                   // Road
    b.shallow ?? (b === BIOMES[BIOME.Lava] ? mix(b.water, [64, 50, 52], 0.75) : mix(b.water, [236, 226, 180], 0.32)), // Shallows (over black ash on the lava coasts)
    b.deep ?? mix(b.water, [10, 20, 60], 0.28),       // Sea
    b.rock ?? mix(b.path, grey, 0.62).map(v => v - 18), // Mountain
    b.turf.map(v => Math.round(v * 0.72)),    // Forest
    b.turf,                                   // Flowers
    b.sand ?? mix(b.path, [250, 240, 200], 0.4),      // Sand
    b.rock ? b.rock.map(v => v - 16) : mix(b.path, grey, 0.5).map(v => v - 34),  // Cliff
    mix([226, 236, 246], b.water, 0.08),      // Snow
    mix(b.turf, b.water, 0.42).map(v => Math.round(v * 0.82)), // Marsh
    mix(b.water, [40, 110, 170], 0.25),       // River
    mix(b.water, [236, 226, 180], 0.5),       // Ford
    [150, 104, 62],                           // Bridge
    [255, 112, 28],                           // Lava
    mix(b.path, b === BIOMES[BIOME.Lava] ? [56, 44, 48] : [150, 146, 140], 0.6).map(v => v + 6), // Wall: paving round a town's walls and buildings (black on the ash)
    mix(b.sand ?? b.path, [150, 108, 56], 0.45),      // Quicksand
  );
});
export const COLOR_FLAT = Int16Array.from(COLORS.flat());
/** Sandstone strata per palette (palettes.ts Biome.strata, flat RGB triples) and their count; 0: plain rock. */
const STRATA = BIOMES.map(b => Int16Array.from((b.strata ?? []).flat())), STRATA_N = BIOMES.map(b => b.strata?.length ?? 0);
/** Rock layers keep this share of their own colour, the rest their palette's mean: layered stone, not candy stripes. */
const STRATA_K = 0.6;
STRATA.forEach((st, p) => { for (let ch = 0, n = STRATA_N[p]; ch < 3 && n; ch++) { let m = 0; for (let k = 0; k < n; k++) m += st[k * 3 + ch] / n; for (let k = 0; k < n; k++) st[k * 3 + ch] = Math.round(m + (st[k * 3 + ch] - m) * STRATA_K); } });
/** Land whose borders are drawn as curves between the tile centres, not along the tiles' square edges. */
const SOFT = new Uint8Array(TILE_KINDS);
for (const t of [Tile.Ground, Tile.Flowers, Tile.Forest, Tile.Sand, Tile.Marsh, Tile.Mountain, Tile.Cliff, Tile.Quicksand]) SOFT[t] = 1;
/** Palettes whose water is frozen (polar ice). */
const ICE = Uint8Array.from(BIOMES, b => b.ice ? 1 : 0);
/** The lava fields' palette (gen.ts BIOME.Lava): volcanic ground, dark cracks, lava (2026-12-12). */
const LAVA_PAL = BIOME.Lava;
/** Rock for the ground texture's rock/scree blend: impassable tiles, but not lava (its banks are ash, not scree). */
const ROCKY = Uint8Array.from(BLOCKED, (b, t) => t === Tile.Lava || t === Tile.Wall ? 0 : b);
/** Lava's colour ramp by heat (0 dark crust red .. 1 yellow-white), 8 steps x RGB. */
const LAVA_RAMP = [[96, 18, 10], [150, 30, 12], [200, 52, 14], [236, 86, 18], [255, 124, 26], [255, 166, 44], [255, 208, 92], [255, 238, 164]];

/**
 * Lava on a pixel of ground that covers many tiles (LavaFar): its share of lava over the ground's colour,
 * hot in the middle of a pool and dull red along its shore, in slow broad patches of crust, and the warm light
 * it throws on the ash round it. Written to lavaRGB with the glow (0..255) last.
 */
const lavaRGB = [0, 0, 0, 0];
function lavaOver(r: number, g: number, b: number, share: number, halo: number, wx: number, wy: number, fp: number, clock: number, haze: number, hz: number[]) {
  const warm = Math.min(0.42, halo * 1.5) * (1 - haze);
  r += (196 - r) * warm; g += (70 - g) * warm * 0.7; b += (30 - b) * warm * 0.6;
  let e = 90 * warm;
  if (share > 0.004) {
    // Crust plates a few tiles across, drifting slowly; they even out once a pixel covers them.
    const fl = clock * 0.12, n1 = vnoise(wx * 0.42 + fl, wy * 0.42 - fl * 0.7) - 0.5, n2 = vnoise(wx * 0.15 - fl * 0.5 + 9.3, wy * 0.15 + fl * 0.4) - 0.5;
    const heat = 0.3 + 0.42 * Math.min(1, share * 1.1) + n1 * 0.7 * Math.max(0, 1 - fp / 2.5) + n2 * 0.5 * Math.max(0, 1 - fp / 9);
    const hv = Math.max(0, Math.min(0.999, heat)) * 7, i0 = hv | 0, u = hv - i0, ca = LAVA_RAMP[i0], cb = LAVA_RAMP[i0 < 7 ? i0 + 1 : 7];
    const k = Math.min(1, share * 1.25), f = haze * 0.45;
    const lr = ca[0] + (cb[0] - ca[0]) * u, lg = ca[1] + (cb[1] - ca[1]) * u, lb = ca[2] + (cb[2] - ca[2]) * u;
    r += (lr + (hz[0] - lr) * f - r) * k; g += (lg + (hz[1] - lg) * f - g) * k; b += (lb + (hz[2] - lb) * f - b) * k;
    e += (255 * (0.5 + 0.5 * Math.min(1, heat)) * (1 - f) - e) * k;
  }
  lavaRGB[0] = r; lavaRGB[1] = g; lavaRGB[2] = b; lavaRGB[3] = e;
}

/** Occlusion depth bins (tiles): geometric, 4 .. ~1300. */
export const NB = 40;
const BD = Float32Array.from({ length: NB }, (_, k) => 4 * Math.pow(1.16, k));
/**
 * Far-field view distance (tiles) at full quality. Todd 2026-12-14 ("I can see we're approaching a
 * mountain and it's not there, then all of a sudden it is there"): 700 -> 2000. Past ~700 tiles the far
 * march costs little (its depth steps grow with distance; under 10% of the ground render at 2000).
 */
export const FAR_MAX = 2000;
/** The last share of the far field fades into the sky, so ground entering view at the far edge melts in. */
export const FAR_FADE = 0.3;
/** Frames over which a newly computed far cell fades in from the sky (after a turn or a jump). */
export const CELL_FADE = 20;
/**
 * Aerial perspective eases off toward full haze (k -> k (1 - HAZE_EASE k^2)): distant ranges keep a
 * little of their own colour, so big mountains read as pale silhouettes from far away instead of
 * vanishing into one flat haze colour.
 */
export const HAZE_EASE = 0.2;
/** Largest far-march depth step (tiles): a peak 2000 tiles off is not skipped between samples. */
const FAR_STEP_MAX = 40;
/** Past this depth the far march leaves half the frame's heightfield budget to nearer cells. */
const FAR_RESERVE_D = 700;
/** The near structures' layer: HI_Q x the ground's resolution (projection.ts BASE, the canvas's backing scale). */
export const HI_Q = 2, HW = VW * HI_Q, HH = VH * HI_Q;
/** Structure occlusion profile entries per hi-res column; near march depth steps kept per column. */
const SPM = 48, KM = 512;

const hash3 = (s: number, x: number, y: number) => {
  let v = (s ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d)) >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return (v ^ v >>> 16) >>> 0;
};
/**
 * Canopy impostor colours, 4 shades (dark .. highlight) x RGB per ramp: first one per palette (the
 * biome's tree species' leaf ramps averaged, for a tree with no species), then one per species
 * (tree-species.ts SPECIES_LIST order), so a cherry grove stays pink and autumn maples stay red past
 * the sprites, as far as the trees reach (Todd 2026-12-13: "after a certain distance, all the colorful
 * trees stop": every impostor was the palette's average, an olive mush).
 */
const NPAL = BIOMES.length;
const CANOPY = new Float32Array((NPAL + SPECIES_LIST.length) * 12);
BIOMES.forEach((b, pal) => {
  const list = SPECIES[b.flora] ?? SPECIES.round;
  for (const sp of list) leafRamp(sp).forEach((c, k) => { for (let ch = 0; ch < 3; ch++) CANOPY[pal * 12 + k * 3 + ch] += c[ch] / list.length; });
});
SPECIES_LIST.forEach((sp, i) => leafRamp(sp).forEach((c, k) => { for (let ch = 0; ch < 3; ch++) CANOPY[(NPAL + i) * 12 + k * 3 + ch] = c[ch]; }));
/** Per palette: its greenest species' ramp, what its calmed woods lean toward (its average where nothing is green). */
/**
 * The Starforge burns (starforge3d.ts): how much of its own light a pixel of it gives off (0..1), from its colour in
 * rgbOut, which takes on the red of the lava below it near the ground (`h` tiles up). Fire shows through haze and night.
 */
function forgeHeat(h: number) {
  const r = rgbOut[0], g = rgbOut[1], b = rgbOut[2];
  if (r > 185 && r - b > 70) return 1;
  const q = 0.27 * Math.exp(-Math.max(0, h) / 8);
  rgbOut[0] = r + (226 - r) * q; rgbOut[1] = g + (70 - g) * q; rgbOut[2] = b + (26 - b) * q;
  return q;
}
const GREEN_MIN = 40;   // how much greener than red or blue: not the olive twisted trees of the ash plains and the glowing veil
const GREEN = CANOPY.slice(0, NPAL * 12);
BIOMES.forEach((b, pal) => {
  let best = GREEN_MIN;
  for (const sp of SPECIES[b.flora] ?? SPECIES.round) {
    const r = leafRamp(sp), g = r[1][1] + r[2][1] - Math.max(r[1][0] + r[2][0], r[1][2] + r[2][2]);
    if (g > best) { best = g; r.forEach((c, k) => { for (let ch = 0; ch < 3; ch++) GREEN[pal * 12 + k * 3 + ch] = c[ch]; }); }
  }
});
/** Ramp offset into CANOPY of a laid-out tree: its species (Chart.tspec code), else its palette. */
const rampOf = (code: number, pal: number) => (code > 0 && code <= SPECIES_LIST.length ? NPAL + code - 1 : pal) * 12;
/**
 * The far canopy's species mix per palette (CANOPY ramp offsets, repeated by weight): the same typical
 * mix the battle backdrop uses (tree-species.ts SPECIES), so the far forest wears the near trees' colours.
 */
const FAR_MIX: Int32Array[] = BIOMES.map(b => Int32Array.from(SPECIES[b.flora] ?? SPECIES.round, sp => rampOf(speciesCode(sp), 0)));
/**
 * Impostor crowns stand at this share of their tree's height: seen from afar a grove is a roof of
 * round crowns. At full height (4.6 tiles on a 1.25-tile radius) a crown poking over its neighbours
 * drew as a tall single-colour column (Todd 2026-12-13 review: the far forest looked streaky).
 */
const IMPOSTOR_H = 0.55;
/** Deep shade under and between crowns (the sides of impostor crowns sink into it). */
const UNDER = [26, 44, 30];
/**
 * World-anchored far species patches and crown lumps (tiles across). The far march samples a column every few
 * tiles, up to FAR_STEP_MAX; one colour per sample hit or missed stands at random as the party walked, so
 * trees on far hills blinked on and off (Todd 2026-12-20). Each pixel now takes its leaves from its own spot
 * on the ground, and both sizes grow with what a pixel (or, for height, a sample) covers: farLod.
 */
const PATCH = 11, LUMP = 3;
/** The canopy height that is full leaf colour. */
const FAR_CANOPY_REF = 2.2;
/** Level of detail (0 = full detail, +1 = twice the size) that keeps `size` tiles at least `n` samples `gap` tiles apart. */
export const farLod = (size: number, gap: number, n: number) => Math.max(0, Math.log2(gap * n / size));
/**
 * From up high (horizon.ts calmAt) the woods are drawn calm: species in stands CALM_PATCH levels larger (4x) with
 * softer edges, CALM_GREENS of them in the biome's own green and the rest a shade toward it (every stand half way
 * there mixed pink and green into brown), crowns lit with less contrast, and each near crown takes CALM_CROWN of
 * its stand's colour, so near and far woods are the same broad shapes.
 */
const CALM_PATCH = 2, CALM_GREENS = 0.5, CALM_TINT = 0.12, CALM_CROWN = 0.85;
/** The hash a calmed texel takes: no speckle, blade, stone, tuft, bloom or puddle in any of texel's rules. */
export const PLAIN = 17;
/** The canopy's leaf colour at a world spot (face tiles), for a pixel covering `fp` tiles: written to `leaf`. */
const leaf = [0, 0, 0];
function farLeaf(x: number, y: number, fp: number, mix: Int32Array, pal: number, calm: number) {
  // Crown light: lumps of lit and shaded treetops.
  const c = Math.max(farLod(LUMP, fp, 1.5), calm), cl = c | 0, cz = 1 / (LUMP * (1 << cl)), b0 = vnoise(x * cz, y * cz);
  const lump = Math.max(0, Math.min(1, (b0 + (vnoise(x * cz / 2, y * cz / 2) - b0) * (c - cl) - 0.5) * (1.8 - 1.2 * calm) + 0.5)), lt = LEAF_LO + (0.05 + 0.9 * lump) * LEAF_SPAN, i0 = lt | 0, u = lt - i0;
  // Species by patch, as near by: stands of green, pink, red and gold with wandering, one pixel soft edges.
  const l = Math.max(farLod(PATCH, fp, 4), CALM_PATCH * calm), l0 = l | 0;
  leaf[0] = leaf[1] = leaf[2] = 0;
  for (let lv = l0; lv <= l0 + 1; lv++) {
    const wl = lv === l0 ? 1 - (l - l0) : l - l0;
    if (wl <= 0) continue;
    const size = PATCH * (1 << lv), z = 1 / size;
    const px = x * z + (vnoise(x * z * 1.7, y * z * 1.7) - 0.5) * 1.2, py = y * z + (vnoise(y * z * 1.7 + 31, x * z * 1.7) - 0.5) * 1.2;
    const ix = Math.floor(px), iy = Math.floor(py), sharp = Math.max(1, size / fp + (Math.min(size / fp, 5) - size / fp) * calm);
    const ex = Math.max(0, Math.min(1, (px - ix - 0.5) * sharp + 0.5)), ey = Math.max(0, Math.min(1, (py - iy - 0.5) * sharp + 0.5));
    for (let j = 0; j < 4; j++) {
      const w = wl * (j & 1 ? ex : 1 - ex) * (j & 2 ? ey : 1 - ey);
      if (w <= 0) continue;
      const h = hash3(0x5ec7 + lv, ix + (j & 1), iy + (j >> 1)), a = mix[(h >>> 8) % mix.length] + i0 * 3;
      const wg = calm > 0 ? w * calm * ((h & 255) < CALM_GREENS * 256 ? 1 : CALM_TINT) : 0, ws = w - wg, o = pal * 12 + i0 * 3;
      for (let ch = 0; ch < 3; ch++) leaf[ch] += (CANOPY[a + ch] + (CANOPY[a + ch + 3] - CANOPY[a + ch]) * u) * ws + (GREEN[o + ch] + (GREEN[o + ch + 3] - GREEN[o + ch]) * u) * wg;
    }
  }
}
/** Canopy impostor light on the leaf ramp (0 dark .. 3 highlight): shaded crowns, lit tops short of the highlight. */
const LEAF_LO = 0.35, LEAF_SPAN = 1.55;
/** Crown top (tiles) and radius per tree size class, for the impostor domes. */
const CROWN_TOP = [0, 1, 2, 3].map(crownTop), CROWN_R = [0, 1, 2, 3].map(crownRadius);

/** 4x4 ordered-dither thresholds (0..15), for the skipped columns' edges (blendColumns). */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const c8 = (v: number) => v < 0 ? 0 : v > 255 ? 255 : v | 0;
const pack = (r: number, g: number, b: number) => (255 << 24 | c8(b) << 16 | c8(g) << 8 | c8(r)) >>> 0;

/** Lattice of 0..1 values for vnoise (64 x 64, wrapping). */
const VN = Float32Array.from({ length: 64 * 64 }, (_, k) => (hash3(0x51ab, k & 63, k >> 6) & 0xffff) / 0xffff);
/**
 * Smooth value noise (0..1) at world coordinates (tiles): bilinear between lattice points with a
 * smoothstep, so rock and snow get continuous, world-anchored mottling instead of tile-sized blocks
 * (Todd 2026-12-12: mountainsides "way too pixelated" up close). Cheap: four table reads.
 */
export function vnoise(x: number, y: number) {
  const xf = Math.floor(x), yf = Math.floor(y);
  let u = x - xf, v = y - yf;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const x0 = xf & 63, y0 = (yf & 63) << 6, x1 = (xf + 1) & 63, y1 = ((yf + 1) & 63) << 6;
  const a = VN[y0 + x0], b = VN[y0 + x1], c = VN[y1 + x0], d = VN[y1 + x1];
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

/** The colour of fresh snow lying on the land, how white a full snowfall leaves it on average, and its share on bare rock. */
const DUST = [231, 243, 255], DUST_MEAN = 0.2, DUST_ROCK = 0.35;
/**
 * Fresh snow at a world spot (face tiles) while it snows, 0..1, for a pixel covering `fp` tiles: soft drifts a
 * tile or two across, evening out to their average where a pixel spans too much of one. It belongs to the ground
 * itself: drawn by the lighting mesh in camera space, it slid over the land as the party walked and turned, in a
 * disc round the party (Todd 2026-12-23).
 */
export function dustAt(x: number, y: number, fp: number, snowing: number) {
  const near = Math.max(0, Math.min(1, 1.5 - fp * 2.5));
  let k = 1;
  if (near > 0) {
    const n = vnoise(x * 0.8 + 5.7, y * 0.8 - 2.3) * 0.65 + vnoise(x * 2.1 - 8.9, y * 2.1 + 4.1) * 0.35;
    k += (Math.max(0, Math.min(2, (n - 0.5) * 9 + 1)) - 1) * near;
  }
  return snowing * DUST_MEAN * k;
}

/**
 * Target silhouette tops for the far skyline (t382u): a 7-wide median drops one- to three-column
 * spikes and notches left by sampling each column on its own, then a 1-2-1 blur turns stairs into
 * slopes. Columns whose top is set by the near field (top >= ceil) keep it, and no target goes
 * below the near field's own top. Writes into and returns `out`.
 */
export function despeckle(top: ArrayLike<number>, ceil: ArrayLike<number>, out: Int16Array) {
  const n = out.length, med = new Int16Array(n), win = new Int16Array(7);
  for (let x = 0; x < n; x++) {
    for (let j = -3, m = 0; j <= 3; j++) win[m++] = top[x + j < 0 ? 0 : x + j >= n ? n - 1 : x + j];
    win.sort();
    med[x] = win[3];
  }
  for (let x = 0; x < n; x++) {
    const t = top[x], nt = ceil[x];
    out[x] = t >= nt ? t : Math.min(nt, Math.round((med[x > 0 ? x - 1 : 0] + 2 * med[x] + med[x < n - 1 ? x + 1 : x]) / 4));
  }
  return out;
}

/**
 * Chart altitude (quarter tiles) at chart point (x, y), Catmull-Rom across the 4 x 4 cell centres
 * around it (2026-12-12): bilinear drew every steep cell as its own flat facet, so mountainsides up
 * close were a mosaic of triangles and sawtooth crests. Passes through every cell centre, as the
 * bilinear did; bilinear at the chart's border, where the 4 x 4 would leave it.
 */
export function smoothAlt(alt: ArrayLike<number>, x: number, y: number) {
  const hx = Math.floor(x - 0.5), hy = Math.floor(y - 0.5), ux = x - 0.5 - hx, uy = y - 0.5 - hy;
  if (hx < 1 || hy < 1 || hx > WIN - 3 || hy > WIN - 3) {
    const cx = hx < 0 ? 0 : hx > WIN - 2 ? WIN - 2 : hx, cy = hy < 0 ? 0 : hy > WIN - 2 ? WIN - 2 : hy;
    const vx = Math.min(1, Math.max(0, x - 0.5 - cx)), vy = Math.min(1, Math.max(0, y - 0.5 - cy)), k = cy * WIN + cx;
    const top = alt[k] + (alt[k + 1] - alt[k]) * vx;
    return top + (alt[k + WIN] + (alt[k + WIN + 1] - alt[k + WIN]) * vx - top) * vy;
  }
  // Catmull-Rom weights.
  const u2 = ux * ux, u3 = u2 * ux, v2 = uy * uy, v3 = v2 * uy;
  const wx0 = (-u3 + 2 * u2 - ux) * 0.5, wx1 = (3 * u3 - 5 * u2 + 2) * 0.5, wx2 = (-3 * u3 + 4 * u2 + ux) * 0.5, wx3 = (u3 - u2) * 0.5;
  const wy0 = (-v3 + 2 * v2 - uy) * 0.5, wy1 = (3 * v3 - 5 * v2 + 2) * 0.5, wy2 = (-3 * v3 + 4 * v2 + uy) * 0.5, wy3 = (v3 - v2) * 0.5;
  let k = (hy - 1) * WIN + hx - 1, h = 0;
  for (let r = 0; r < 4; r++, k += WIN) {
    const row = alt[k] * wx0 + alt[k + 1] * wx1 + alt[k + 2] * wx2 + alt[k + 3] * wx3;
    h += row * (r === 0 ? wy0 : r === 1 ? wy1 : r === 2 ? wy2 : wy3);
  }
  return h;
}

/**
 * Walkable ground's altitude (quarter tiles): smooth (smoothAlt) where it is gentle, bilinear where
 * it terraces (k = terraceK, 1 fully): ledges cut from the curved surface broke into a comb of
 * one-pixel treads, so a terraced slope keeps the planar cells its ledges were tuned on. Continuous
 * as k moves. a0..a3, ux, uy: the bilinear cell and offsets at (x, y).
 */
function groundAlt(alt: ArrayLike<number>, x: number, y: number, a0: number, a1: number, a2: number, a3: number, ux: number, uy: number, k: number) {
  const top = a0 + (a1 - a0) * ux, hb = top + (a2 + (a3 - a2) * ux - top) * uy;
  const w = 1 - k * 4;
  return w <= 0 ? hb : hb + (smoothAlt(alt, x, y) - hb) * w * w;
}

/** How fast the drawn snow line moves to a new chart's (tiles of height per second). */
const SNOW_DRIFT = 0.4;

/** Wave cycles per pixel from which water has no bands left: past half a cycle they cannot be drawn. */
export const WAVE_GONE = 0.5;
/** Integral from 0 to u of a pulse that is 1 for the cycle phases a..b. */
const pulseSum = (u: number, a: number, b: number) => { const c = Math.floor(u), q = u - c; return c * (b - a) + (q < a ? 0 : q > b ? b - a : q - a); };
/**
 * Lightness of water's wave bands at phase p (cycles), averaged over the w cycles the pixel spans: a
 * bright crest (+12) and a faint trough (-6). Point samples of bands thinner than a pixel made moiré:
 * zigzag stripes across the mid-distance sea (Todd 2026-12-15, 2026-12-21).
 */
export function waveTone(p: number, w: number) {
  if (w >= WAVE_GONE) return 0;
  const h = Math.max(w, 1e-3) / 2, lo = p - h, hi = p + h;
  const v = (12 * (pulseSum(hi, 0, 0.14) - pulseSum(lo, 0, 0.14)) - 6 * (pulseSum(hi, 0.6, 0.7) - pulseSum(lo, 0.6, 0.7))) / (2 * h);
  return w <= WAVE_GONE / 2 ? v : v * (WAVE_GONE - w) / (WAVE_GONE / 2);
}

export interface GroundInput {
  cam: Cam;
  chart: Chart;
  hf: Heightfield;
  /** Party position and the camera's forward and right unit tangents there. */
  p: V3; fwd: V3; right: V3;
  /** Party ground altitude (tiles), smoothed. */
  h0: number;
  /** Leave sky pixels clear when the caller paints a celestial backdrop. */
  transparentSky?: boolean;
  /** Sky gradient (top, middle, horizon) and the region-tinted haze. */
  sky: number[][]; haze: number[];
  /** Haze distance scale (tiles): smaller is foggier. */
  fog: number;
  clock: number;
  /** Columns per sample (1 full, 2 half) and the far-field distance. */
  step: number; far: number;
  /** Far-field step multiplier (1 normal; the high scout camera samples distant ground coarser, t419u). */
  farStep?: number;
  /** How calm the land is drawn (default by the camera's height, horizon.ts calmAt); tests. */
  calm?: number;
  /** Snow falling now 0..1: a thin dusting on the land (dustAt). */
  snowing?: number;
  /** Lamp light 0..1 (dusk and night): town windows glow (huge landmarks). */
  lit?: number;
  /** Omit buildings and their occlusion for this frame, including structures on the chart. */
  hideStructures?: boolean;
  /** Towns and castles beyond the chart (the World's catalog places), drawn by the far pass. */
  farStructs?: FarStruct[];  /** Tree sprite reach (horizon.ts propFade, world.ts sprite budget): impostors take over where sprites fade. */
  propReach?: number;
  /**
   * The party's see-through ellipse (logical px: centre, radii) and its camera depth: a town's or
   * castle's walls nearer than the party and over it go to the faint front layer (lane.ts: things
   * between the camera and the party turn see-through over them).
   */
  ghost?: { x: number; y: number; rx: number; ry: number; d: number } | null;
}

/**
 * A town or castle drawn by the far pass (huge landmarks), in its own local tile axes (u, v): the
 * camera's position relative to its centre (o), one tile of camera depth (fw) and of screen-right
 * offset (rt) in those axes, and where its centre stands in camera space (depth cd, lateral lat).
 */
export interface FarStruct { s: Structure; ox: number; oy: number; fwx: number; fwy: number; rtx: number; rty: number; cd: number; lat: number }
/** Where a far-drawn structure landed on screen this frame (tap boxes, scout labels). */
export interface FarBox { id: string; x0: number; x1: number; y0: number; y1: number; d: number; /** Lowest row drawn: the foot of its front wall (y1 is the row its middle stands on). */ foot: number }

export class Ground3D {
  readonly img: ImageData;
  readonly px: Uint32Array;
  /**
   * Per pixel glow 0..255 of the last frame's near ground (lava, lava banks): the
   * World draws it again over the night tint so lava keeps glowing in the dark. emitN: pixels set.
   */
  readonly emit = new Uint8Array(VW * VH);
  emitN = 0;
  /** The lava of the ground in view past what single tiles show (lava-far.ts). */
  lavaFar: LavaFar | null = null;
  /**
   * Towns and castles drawn as blocks in the march this frame (huge landmarks, structures.ts): those wholly
   * inside the chart and the near field. The World draws the others as far impostors.
   */
  readonly voxel = new Set<string>();
  /** Screen boxes of the structures the far pass drew this frame. */
  readonly farBoxes: FarBox[] = [];
  /** Camera depth where the near march ends (towns and castles past it are grown by structBoost). */
  nearMax = 90;
  /** Samples the near pass took this frame (perf: the same on every machine). */
  hiSteps = 0;
  /** Milliseconds the far pass took this frame (perf). */
  farMs = 0;
  /** Towns and castles: 2 as blocks near and the far pass beyond, 1 far pass only, 0 none (A/B checks and perf). */
  structMode = 2;
  /** The Starforge's chimneys, craters and star where they landed on screen this frame, near or far (forge-fire.ts). */
  readonly fires: Fire[] = [];
  private act: { s: Structure; ox: number; oy: number }[] = [];
  // Per column: candidate elements (CSR over columns, packed struct << 16 | element).
  private colStart = new Int32Array(VW + 1);
  private colList = new Int32Array(4096);
  // Per column events (where the ray enters an element, or crosses a ridge / apex), sorted by depth.
  private evD = new Float32Array(256); private evK = new Int32Array(256); private evT = new Uint8Array(256);
  private evNx = new Float32Array(256); private evNy = new Float32Array(256); private evFu = new Float32Array(256); private evFh = new Float32Array(256);
  private readonly q: V3 = [0, 0, 1];
  /** Per column: screen row of the highest terrain nearer than each depth bin. */
  readonly occ = new Float32Array(VW * NB);
  /**
   * Towns and castles in the near field (Todd 2026-12-13: "give all the towns and castles a lot more
   * detail so it's not pixelated"): ray-cast per column of a layer HI_Q times the ground's resolution
   * (the hi-res sprites' own scale), whatever the adaptive column step, instead of in the 180-wide
   * march where up close a stone course or a roof row was a block of pixels (three wide on a phone).
   * hiPx is the layer (RGBA, 0 = not covered, the ground shows); frontPx the part between the camera
   * and the party inside its see-through ellipse (GroundInput.ghost), which the World draws faint just
   * behind the heroes. hiBox / frontBox: the rows and columns written this frame (empty when x1 <= x0).
   */
  readonly hiPx = new Uint32Array(HW * HH);
  readonly frontPx = new Uint32Array(HW * HH);
  readonly hiBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  readonly frontBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** Milliseconds the hi-res structure layer took this frame (perf). */
  hiMs = 0;
  // Per hi-res column: the structures' occlusion profile, (camera depth, logical row) pairs nearest
  // first, rows falling: sprites are clipped by it exactly, not by the coarse depth bins.
  private spT = new Float32Array(HW * SPM);
  private spY = new Float32Array(HW * SPM);
  private spN = new Uint8Array(HW);
  private spOn = false;
  // Per marched column, the near march's top row before each depth step (the terrain in front of a
  // structure sample), the steps marched and the final top.
  private gTop = new Int16Array(VW * KM);
  private gN = new Int16Array(VW);
  private gEnd = new Int16Array(VW);
  /** Ground pixels the march filled as a near structure this frame (the hi-res layer paints them). */
  private sMask = new Uint8Array(VW * VH);
  /** Rows of a far structure's column already drawn (by parts hanging over open ground, drawn first). */
  private colMask = new Uint8Array(VH);
  /** Camera ground point in chart coordinates and the chart axes (per tile forward / right). */
  camX = 0; camY = 0; fx = 0; fy = 1; rx = 1; ry = 0;
  det = 1;
  private input: GroundInput | null = null;
  private skyRow = new Uint32Array(VH);
  /** Per column: first non-sky row, and the near-field-only top (for silhouette smoothing). */
  private top = new Int16Array(VW);
  private nearTop = new Int16Array(VW);
  private readonly q2: V3 = [0, 0, 1];
  private readonly med = new Int16Array(VW);
  private step = 1;
  // Per depth step, shared by every column: depth, projected row base and height scale, texture
  // resolution and occlusion bin. Rebuilt when the camera changes.
  private kD = new Float32Array(512);
  private kBase = new Float32Array(512);
  private kScale = new Float32Array(512);
  private kRes = new Uint8Array(512);
  private kBin = new Int8Array(512);
  private kFog = new Float32Array(512);
  /** Rows flat ground climbs from the previous step to this one (a steeper rise is a slope). */
  private kFlat = new Float32Array(512);
  private kFogS = NaN;
  private kN = 0;
  private kCam: Cam | null = null;
  private kH0 = NaN;
  private kD00 = NaN;

  private tables(c: Cam, h0: number, fogS: number, d00: number) {
    if (this.kCam === c && this.kH0 === h0 && this.kFogS === fogS && this.kD00 === d00) return;
    this.kCam = c; this.kH0 = h0; this.kFogS = fogS; this.kD00 = d00;
    // Rows under the bottom bar (about row 296 down) are hidden: flat ground starts just above it (dB),
    // ground rising beside the lens nearer still (d00, nearStart).
    const dB = Math.min(depthOfRow(c, VH - 20), c.dp);   // (tilted up, flat ground is below the screen: from the party on)
    // The samples from dB on are the same whatever d00 is (shifting them all made far pixels blink as
    // d00 changed under a walking party): the nearer ones step back from dB.
    let near = 0;
    for (let e = dB / 1.02; e >= d00 && near < 200; e /= 1.02) near++;
    let d = near ? dB / 1.02 ** near : dB, n = 0, bin = 0;
    // The near field reaches the far edge of the chart (a high scout camera stands well behind the party, t419u).
    const nearMax = Math.max(90, c.dp + WIN / 2 + 2);
    while (n < 512 && d < nearMax) {
      this.kD[n] = d;
      this.kBase[n] = c.hy + c.f * (c.h + drop(c, d) + h0 * c.vz) / d;
      this.kScale[n] = c.f * c.vz / d;
      this.kRes[n] = d < 22 ? 8 : d < 36 ? 4 : 2;
      this.kFog[n] = d > 16 ? 1 - Math.exp(-(d - 16) / fogS) : 0;
      while (bin < NB && BD[bin] <= d) bin++;
      this.kBin[n] = bin;   // bins below this index are complete once this step is reached
      this.kFlat[n] = n > 0 ? this.kBase[n - 1] - this.kBase[n] : 0;
      n++;
      // Nearer than the flat ground's first row only raised ground shows: a coarser step (2 %, steep
      // faces are re-marched in sub-steps anyway) keeps this to a hundred or so extra samples.
      d = n <= near ? dB / 1.02 ** (near - n) : d + stepAt(c, d) * 1.15;
    }
    this.kN = n;
  }

  constructor(img?: ImageData) {
    this.img = img ?? new ImageData(VW, VH);
    this.px = new Uint32Array(this.img.data.buffer);
  }

  /** Camera depth and lateral offset (tiles) of a chart point. */
  toCam(cx: number, cy: number) {
    const dx = cx - this.camX, dy = cy - this.camY;
    return { d: (dx * this.ry - dy * this.rx) / this.det, lat: (this.fx * dy - this.fy * dx) / this.det };
  }

  /** Chart point at camera depth d and lateral offset lat. */
  toChart(d: number, lat: number) {
    return { x: this.camX + this.fx * d + this.rx * lat, y: this.camY + this.fy * d + this.ry * lat };
  }

  /**
   * Camera depth where the march starts: where the highest ground between the lens and the flat
   * ground's first row (depthOfRow of the bottom row) first shows above the screen's bottom. Starting at
   * that row always sliced off a mountainside beside the camera, and the 3D lighting mesh shaded the
   * flank that wasn't drawn as a dark slab that went where the party went (Todd 2026-12-20).
   * Quantized so the step tables are not rebuilt every frame.
   */
  private nearStart(chart: Chart, c: Cam, h0: number) {
    const dB = Math.min(depthOfRow(c, VH - 20), c.dp);
    // Looking up (lookaround.ts), the horizon itself is below the screen: only ground above the lens shows,
    // and the nearer it is the higher it stands.
    const over = c.hy >= VH - 20;
    let top = -Infinity;
    for (let d = 0.5; d < dB; d += 0.75) {
      const w = (CX + 4) * d / c.f + 1;
      for (let lat = -w; lat <= w; lat += 0.75) {
        const q = this.toChart(d, lat);
        top = Math.max(top, this.altAt(chart, q.x, q.y));
      }
      if (over && (top - h0) * c.vz > c.h) return Math.max(0.4, Math.floor((d - 0.75) * 4) / 4);
    }
    if (over) return dB;
    const d = c.f * (c.h - (top - h0) * c.vz) / (VH - 20 - c.hy);
    return Math.min(dB, Math.max(0.4, Math.floor(d * 4) / 4));
  }

  /** Camera depth of the march's first sample: nothing nearer is drawn. */
  get marchStart() { return this.kD[0]; }

  /** Smooth ground altitude (tiles) at a chart point (clamped to the chart), as drawn. */
  altAt(chart: Chart, x: number, y: number) {
    const alt = chart.alt;
    const hx = Math.min(WIN - 2, Math.max(0, Math.floor(x - 0.5))), hy = Math.min(WIN - 2, Math.max(0, Math.floor(y - 0.5)));
    const ux = Math.min(1, Math.max(0, x - 0.5 - hx)), uy = Math.min(1, Math.max(0, y - 0.5 - hy)), k = hy * WIN + hx;
    const a0 = alt[k], a1 = alt[k + 1], a2 = alt[k + WIN], a3 = alt[k + WIN + 1];
    // Sprites stand on the ledges the renderer draws (slopes.ts), not on the smooth slope under them,
    // and on the same surface (groundAlt / smoothAlt).
    const cx = Math.min(WIN - 1, Math.max(0, Math.floor(x))), cy = Math.min(WIN - 1, Math.max(0, Math.floor(y)));
    // On a lake: its water level, as drawn (a boat floats on the water, not on the ground under it).
    const w = chart.wl[cy * WIN + cx];
    if (w !== NO_LEVEL && WATER[chart.tiles[cy * WIN + cx]]) return w / 4;
    const K = terraceAt(this.terraces(chart), WIN, Math.min(WIN - 1.001, Math.max(0, x)), Math.min(WIN - 1.001, Math.max(0, y)));
    if (K <= 0) return smoothAlt(alt, x, y) / 4;
    const h = groundAlt(alt, x, y, a0, a1, a2, a3, ux, uy, K) / 4;
    const ci = cy * WIN + cx;
    return ledgeHeight(h, K, ledgeWobble(chart.cI[ci] + x - cx, chart.cJ[ci] + y - cy));
  }

  /** The chart's terrace strengths (slopes.ts terraceField), worked out once per chart. */
  private terraces(chart: Chart) {
    if (this.terrFor !== chart.alt || this.terrAnchor !== chart.anchor) {
      terraceField(chart.tiles, chart.alt, WIN, this.terr);
      this.terrFor = chart.alt; this.terrAnchor = chart.anchor;
    }
    return this.terr;
  }
  private readonly terr = new Float32Array(WIN * WIN);
  private terrFor: unknown = null;
  private terrAnchor: unknown = null;

  /** Steepness (tiles of rise per tile) of the chart ground around a point. */
  gradeAt(chart: Chart, x: number, y: number) {
    const cx = Math.min(WIN - 2, Math.max(1, Math.floor(x))), cy = Math.min(WIN - 2, Math.max(1, Math.floor(y))), k = cy * WIN + cx, a = chart.alt;
    return Math.hypot(a[k + 1] - a[k - 1], a[k + WIN] - a[k - WIN]) / 8;
  }

  /** Far samples the last frame found without their heightfield cells (walking on adds a few a frame; a jump, thousands). */
  private hfMiss = 1e9;
  /** Compute missing heightfield cells ring by ring (nearest first) along a fan of rays across the view. */
  private prewarm(hf: Heightfield, c: Cam, p: V3, fw: V3, rt: V3, far: number) {
    const q = this.q2, RAYS = 24;
    for (let d = 90; d < far && hf.budget > 0; d += Math.max(12, d * 0.03)) {
      for (let i = 0; i <= RAYS && hf.budget > 0; i++) {
        const u = d - c.dp, L = ((i / RAYS) * VW - CX) / c.f * d, dist = Math.hypot(u, L);
        const a = dist / RADIUS, cs = Math.cos(a), sn = Math.sin(a) / (dist || 1);
        q[0] = p[0] * cs + (fw[0] * u + rt[0] * L) * sn;
        q[1] = p[1] * cs + (fw[1] * u + rt[1] * L) * sn;
        q[2] = p[2] * cs + (fw[2] * u + rt[2] * L) * sn;
        hf.sample(q);
      }
    }
  }
  /** Per column: the camera depth where the near field (the tile chart) stopped. */
  private readonly nearEnd = new Float32Array(VW);
  /** How far the detailed ground reaches in the column at screen x (props past it would float). */
  nearReach(x: number) {
    const s = this.step;
    return this.nearEnd[Math.min(VW - 1, Math.max(0, Math.floor(x / s) * s))];
  }

  /** Snow line (tiles) of the chart: where snow tiles meet bare ground; Infinity with no snow. */
  private snowLine(chart: Chart) {
    if (this.snowFor === chart.anchor && this.snowAlt === this.snowAlt) return this.snowAlt;
    const t = chart.tiles, a = chart.alt;
    let sum = 0, n = 0;
    for (let y = 1; y < WIN - 1; y++) for (let x = 1; x < WIN - 1; x++) {
      const k = y * WIN + x;
      if (t[k] !== Tile.Snow) continue;
      if (t[k - 1] === Tile.Snow && t[k + 1] === Tile.Snow && t[k - WIN] === Tile.Snow && t[k + WIN] === Tile.Snow) continue;
      sum += a[k]; n++;
    }
    this.snowFor = chart.anchor;
    // No snowfield in the chart: the climate's snow line here (gen.snowLine), so a summit massif
    // still wears a snowcap on its rock (pass 5).
    this.snowAlt = n >= 4 ? sum / n / 4 : climateSnow(climateLat(chart.seed, chart.anchor), 0.5) - 4;
    return this.snowAlt;
  }
  /**
   * The snow line as drawn: each chart averages its own snow edges, so as the party walked on and the next
   * chart came in, the line moved 4 to 12 tiles in one frame and whole mountainsides flashed between white
   * and grey (Todd 2026-12-20). It drifts to the new line instead; after a jump or a break it is there at once.
   */
  private snowDrawn(chart: Chart, clock: number) {
    const to = this.snowLine(chart), dt = clock - this.snowT, a = chart.anchor, b = this.snowAt;
    const far = !b || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * RADIUS > WIN / 2;
    this.snowT = clock; this.snowAt = a;
    this.snowNow = far || !(dt >= 0 && dt < 2) ? to : this.snowNow + Math.max(-SNOW_DRIFT * dt, Math.min(SNOW_DRIFT * dt, to - this.snowNow));
    return this.snowNow;
  }
  private snowNow = NaN;
  private snowT = NaN;
  private snowAt: V3 | null = null;
  private snowFor: unknown = null;
  private snowAlt = NaN;

  /** Screen row of the highest terrain nearer than camera depth d in the column at screen x. */
  occAt(x: number, d: number) { return this.occCol(x, d, this.occBin(d)); }
  /** Screen row where the open sky ends in the column at screen x: from high up, land shows past occAt's last depth bin. */
  skyTop(x: number) { return Math.min(this.occAt(x, 1e6), this.top[Math.min(VW - 1, Math.max(0, Math.floor(x)))]); }
  /** The depth bin occAt reads for camera depth d (-1: nearer than every bin). */
  private occBin(d: number) {
    let k = 0;
    while (k < NB - 1 && BD[k + 1] <= d) k++;
    return BD[k] <= d ? k : -1;
  }
  /** dS: the depth the towns and castles are read at (default d). */
  private occCol(x: number, d: number, k: number, dS = d) {
    const col = Math.min(VW - 1, Math.max(0, Math.floor(x)));
    let o = k >= 0 ? this.occ[col * NB + k] : VH;
    if (this.spOn) {
      const X0 = Math.max(0, Math.min(HW - HI_Q, Math.floor(x) * HI_Q));
      for (let X = X0; X < X0 + HI_Q; X++) {
        for (let i = 0, n = this.spN[X], b = X * SPM; i < n && this.spT[b + i] <= dS; i++) if (this.spY[b + i] < o) o = this.spY[b + i];
      }
    }
    return o;
  }

  /**
   * Clip ctx to what stands nearer than camera depth d across screen columns x0..x1 (logical px),
   * column by column: a sprite half behind a house corner shows its other half (one row for the
   * whole sprite cut it straight across). False when nothing there is in front (no clip set).
   * keep: an ellipse left open whatever stands in front (the see-through ellipse round the party).
   * dS: the depth towns and castles are read at (default d; a shadow falling toward the camera reads the
   * terrain from its nearest point but walls from its caster's feet: it cannot pass a wall in front).
   * bottom: the lowest row the caller draws (logical px). Nothing in front reaching above it: no clip,
   * which is most trees on open ground (a clip per sprite was the forest's biggest frame cost).
   */
  clipOcc(ctx: CanvasRenderingContext2D, x0: number, x1: number, d: number, keep?: { x: number; y: number; rx: number; ry: number } | null, dS = d, bottom = VH) {
    const a = Math.max(0, Math.floor(x0)), b = Math.min(VW - 1, Math.ceil(x1)), k = this.occBin(d);
    if (b < a) return false;
    let any = false;
    const ys: number[] = [];
    for (let x = a; x <= b; x++) { const y = Math.ceil(Math.min(VH, this.occCol(x, d, k, dS))); ys.push(y); if (y < VH && y < bottom) any = true; }
    if (!any) return false;
    ctx.beginPath();
    for (let x = a, i = 0; x <= b;) {
      let e = x + 1;
      while (e <= b && ys[e - a] === ys[i]) e++;
      ctx.rect(x, 0, e - x, ys[i]);
      i = e - a; x = e;
    }
    // Left and right of the columns: open (the sprite's drawn width is not exact).
    ctx.rect(-VW, 0, VW + a, VH); ctx.rect(b + 1, 0, VW * 2, VH);
    if (keep) { ctx.moveTo(keep.x + keep.rx, keep.y); ctx.ellipse(keep.x, keep.y, keep.rx, keep.ry, 0, 0, Math.PI * 2); }
    ctx.clip();
    return true;
  }

  render(inp: GroundInput) {
    this.input = inp;
    const c = inp.cam, chart = inp.chart, step = this.step = inp.step;
    const fd = chart.dir(inp.fwd), rd = chart.dir(inp.right);
    const pc = chart.toChart(inp.p) ?? { x: WIN / 2, y: WIN / 2 };
    this.fx = fd.x; this.fy = fd.y; this.rx = rd.x; this.ry = rd.y;
    this.det = fd.x * rd.y - fd.y * rd.x || 1;
    this.camX = pc.x - fd.x * c.dp; this.camY = pc.y - fd.y * c.dp;
    const camX = this.camX, camY = this.camY;
    const px = this.px, occ = this.occ, skyRow = this.skyRow, emit = this.emit;
    if (this.emitN) { emit.fill(0); this.emitN = 0; }
    const tiles = chart.tiles, palA = chart.palA, palB = chart.palB, mixc = chart.mix, tid = chart.tid, alt = chart.alt, wl = chart.wl, shade = chart.shade;
    const CF = COLOR_FLAT;
    if (this.lavaFar?.seed !== chart.seed) this.lavaFar = new LavaFar(chart.seed);
    const lava = this.lavaFar!, lavaNew = lava.size === 0;
    lava.begin();
    // Near the Molten Sea lava may lie on any land (elsewhere only in the lava fields' palette).
    const isle = isleDistance(chart.seed, inp.p) - ISLE_R, moat = isle > -LAVA_FAR && isle < LAVA_FAR;
    const [st, sm, sh] = inp.sky, hz = inp.haze;
    const hr = hz[0], hg = hz[1], hb = hz[2];
    const fogS = inp.fog;
    structClock.t = inp.clock;
    const clock = inp.clock, ripple = Math.floor(clock * 3);
    const h0 = inp.h0, vz = c.vz, f = c.f, ch = c.h, hy = c.hy;
    const p = inp.p, fw = inp.fwd, rt = inp.right, hf = inp.hf;
    /** How calm the land is drawn from this height (0 on foot .. 1 bird's-eye). */
    const calm = inp.calm ?? calmAt(f / c.dp), calmN = calm * 256;
    const snowing = inp.snowing ?? 0;
    // Heightfield budget the far march leaves to nearer cells (see FAR_RESERVE_D).
    const farRes = Number.isFinite(hf.budget) ? Math.floor(hf.budget / 2) : 0;
    /** A pixel blended toward the sky row behind it (k 0..1). */
    const skyMix = (v: number, row: number, k: number) => {
      const sv = skyRow[row];
      return pack((v & 255) + ((sv & 255) - (v & 255)) * k, (v >>> 8 & 255) + ((sv >>> 8 & 255) - (v >>> 8 & 255)) * k, (v >>> 16 & 255) + ((sv >>> 16 & 255) - (v >>> 16 & 255)) * k);
    };

    // Sky rows: top -> middle -> horizon colour, reaching the horizon a little below the flat line.
    const skyEnd = Math.max(1, hy + 40);   // (looking down, the horizon is far above the screen)
    for (let y = 0; y < VH; y++) {
      const t = Math.min(1, y / skyEnd);
      let r: number, g: number, b: number;
      if (t < 0.6) { const k = t / 0.6; r = st[0] + (sm[0] - st[0]) * k; g = st[1] + (sm[1] - st[1]) * k; b = st[2] + (sm[2] - st[2]) * k; }
      else { const k = (t - 0.6) / 0.4; r = sm[0] + (sh[0] - sm[0]) * k; g = sm[1] + (sh[1] - sm[1]) * k; b = sm[2] + (sh[2] - sm[2]) * k; }
      skyRow[y] = pack(r, g, b);
    }

    this.tables(c, h0, fogS, this.nearStart(chart, c, h0));
    const kFog = this.kFog;
    const snowAlt = this.snowDrawn(chart, clock);
    const cF = chart.cFace, cI = chart.cI, cJ = chart.cJ, path = chart.path;
    // The last heightAt sample on a climbable slope (slopes.ts): terrace weight, raw height and
    // ledge wobble. Read by texel right after it samples the height.
    let sK = 0, sRaw = 0, sWob = 0;
    const terr = this.terraces(chart);
    // Bare rock (mountain and cliff tops, faces, a trail's cut): one colour rule for the top texels and
    // the tall faces, so a close face and the rock just above it never part into a lighter tan band.
    // Horizontal strata by height with a shadowed crevice under each layer and the odd deep recess;
    // farther rock turns cooler and lighter (aerial perspective) and loses contrast.
    let rR = 0, rG = 0, rB = 0;
    const rockAt = (hT: number, wx: number, wy: number, pal: number, down: number, dist: number, sheer: boolean) => {
      const ir = (pal * TILE_KINDS + Tile.Mountain) * 3;
      // Strata warped by broad world noise, so layers bend across a face instead of ruling it flat.
      const sb = (hT + (vnoise(wx * 0.19, wy * 0.19) - 0.5) * 1.8) * 1.25, band = Math.floor(sb), fr = sb - band, bh = (band * 2654435761) >>> 0;
      // Mottling (2026-12-12, replaces a per-tile recess that drew tile-sized blocks): broad patches
      // and a finer grain, continuous in the world (wx, wy) and up a face (hT), the grain fading with distance.
      const det = (dist <= 8 ? 1 : dist >= 48 ? 0.3 : 1 - (dist - 8) / 40 * 0.7) * (1 - calm);
      const blot = vnoise(wx * 0.47 + hT * 0.31, wy * 0.47 - hT * 0.53) - 0.5;
      const grain = vnoise(wx * 1.9 + hT * 1.3 + 7.1, wy * 1.9 + hT * 1.7) - 0.5;
      // Pass 6: calmer walls: broad soft bands, a shadowed crevice under only every third layer.
      // Up close a third, finer octave: chips and pits a few pixels across.
      const chip = dist < 16 ? (vnoise(wx * 4.3 - hT * 2.9, wy * 4.3 + hT * 3.7) - 0.5) * (1 - dist / 16) : 0;
      let v = (sheer ? -3 - 5 * (1 - calm) : -3) - 12 * down * (1 - 0.7 * calm) + (band & 1 ? -2 : 2) + (fr < 0.12 && bh % 3 === 0 && !STRATA_N[pal] ? -9 * (1 - calm) : 0) + blot * 18 * (1 - 0.5 * calm) + grain * 14 * det + chip * 12;
      let a = dist <= 6 ? 0 : dist >= 60 ? 0.62 : (dist - 6) / 54 * 0.62;
      v *= 1 - a * 0.55;
      let r = CF[ir] + 6 + v, g = CF[ir + 1] + 6 + v, b = CF[ir + 2] + 8 + v + 2 * down;
      // Climates: sandstone in thick bands of its own colours (canyon walls, red rock buttes).
      const sn = STRATA_N[pal];
      if (sn) { const st = STRATA[pal], lay = sb * 0.45 + (vnoise(wx * 0.07 + 5.3, wy * 0.07) - 0.5) * 1.6 + grain * 0.22, l0 = Math.floor(lay), k = (((l0 % sn) + sn) % sn) * 3, k1 = (k + 3) % (sn * 3);
        // Each layer melts into the next over its last third.
        const u = Math.max(0, (lay - l0 - 0.66) / 0.34);
        r = st[k] + (st[k1] - st[k]) * u + v; g = st[k + 1] + (st[k1 + 1] - st[k + 1]) * u + v; b = st[k + 2] + (st[k1 + 2] - st[k + 2]) * u + v + 2 * down;
        // Sandstone keeps its warmth with distance: greyed as mountains are, it lay on the tan flats as lavender blots.
        a *= 0.35;
      }
      r += (150 - r) * a; g += (162 - g) * a; b += (186 - b) * a;
      rR = r; rG = g; rB = b;
    };
    /** Ground height (tiles) at a chart point: smooth (smoothAlt), water flat at its own level, slopes terraced. */
    const heightAt = (x: number, y: number) => {
      const hxi = (x - 0.5) | 0, hyi = (y - 0.5) | 0;
      const ux = x - 0.5 - hxi, uy = y - 0.5 - hyi, hk = hyi * WIN + hxi;
      const idx = (y | 0) * WIN + (x | 0), t = tiles[idx];
      sK = 0;
      // A lake at its level (gen.ts layoutAlt: flat, never up a mountainside); rivers and the sea at their own.
      if (WATER[t] || t === Tile.River) return (wl[idx] !== NO_LEVEL ? wl[idx] : alt[idx]) * 0.25;
      // Lava lies a little below its banks, following the ground (no per-tile steps on a gentle slope).
      if (t === Tile.Lava) return smoothAlt(alt, x, y) * 0.25 - 0.14;
      sK = terraceAt(terr, WIN, x, y);
      if (sK <= 0) { sK = 0; return smoothAlt(alt, x, y) * 0.25; }
      const h = groundAlt(alt, x, y, alt[hk], alt[hk + 1], alt[hk + WIN], alt[hk + WIN + 1], ux, uy, sK) * 0.25;
      sRaw = h;
      sWob = ledgeWobble(cI[idx] + x - (x | 0), cJ[idx] + y - (y | 0));
      return ledgeHeight(h, sK, sWob);
    };
    // Canopy impostors (horizon.ts): past the sprite range, each laid-out tree is a crown dome in the
    // ground itself, where its sprite stood, so groves reach the chart's edge at no sprite cost.
    const props = chart.props, tsize = chart.tsize, tspec = chart.tspec, biome = chart.biome, ivz = 1 / vz, dp = c.dp;
    const pcx = pc.x, pcy = pc.y;
    /** Last canopy query: point, dome height (altitude units, as heightAt), light 0..1, leaf ramp (CANOPY offset). */
    let cnX = NaN, cnY = NaN, cnH = 0, cnL = 0, cnO = 0, cnTid = 0, cnHt = 0, cnTop = 1;
    // Every point nearer than this camera depth is within PROP_FULL of the party (the view is under
    // 0.45 d wide) with sprites big enough to read: sprites only, no impostor to look up.
    const reachK = inp.propReach ?? 1, pFull = PROP_FULL * reachK;
    const dSprite = c.f / PX_FADE_HI < (pFull + dp) / 1.45 ? c.f / PX_FADE_HI : (pFull + dp) / 1.45;
    const canopy = (x: number, y: number, d: number) => {
      if (d < dSprite) { cnX = NaN; cnH = 0; return 0; }
      if (x === cnX && y === cnY) return cnH;
      cnX = x; cnY = y; cnH = 0;
      const w = canopyAt(Math.hypot(x - pcx, y - pcy), f / d, reachK);
      if (w <= 0.001) return 0;
      const cx = x | 0, cy = y | 0;
      if (cx < 1 || cy < 1 || cx >= WIN - 1 || cy >= WIN - 1) return 0;
      let best = 0, bu = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const idx = (cy + dy) * WIN + cx + dx, pr = props[idx];
        if (pr !== Prop.Tree && pr !== Prop.Palm) continue;
        const h = tid[idx], sz = tsize[idx];
        // The sprite's spot inside its tile (world.ts drawProps).
        const ex = x - (cx + dx + 0.25 + ((h >>> 9) & 7) / 7 * 0.5), ey = y - (cy + dy + 0.35 + ((h >>> 12) & 7) / 7 * 0.5);
        const r2 = ex * ex + ey * ey, R = CROWN_R[sz];
        if (r2 >= R * R) continue;
        const top = CROWN_TOP[sz] * IMPOSTOR_H * (0.9 + (h >>> 20 & 7) * 0.03), hh = domeAt(top, R, r2);
        if (hh > best) {
          best = hh; bu = 1 - r2 / (R * R); cnO = rampOf(tspec[idx], biome[idx]); cnTid = h; cnTop = top;
          // Lit on the side toward the sun-ish upper left of the crown, darker at its foot.
          cnL = Math.max(0, Math.min(1, 0.25 + 0.55 * Math.sqrt(bu) + 0.2 * hh / top - 0.18 * (ex * rd.x + ey * rd.y) / R));
        }
      }
      cnH = best * w * ivz; cnHt = best * w; cnTop *= w;
      return cnH;
    };
    // Wave cycles one pixel spans on water at depth d: d² waveD down the screen + d waveL across it
    // (2.2 a tile along y, up to 0.67 along x from the bands' wobble).
    const waveD = (2.2 * Math.abs(fd.y) + 0.67 * Math.abs(fd.x)) / (f * ch), waveL = (2.2 * Math.abs(rd.y) + 0.67 * Math.abs(rd.x)) * step / f;
    /** The textured, hill-shaded, hazed ground colour at a chart point. */
    const texel = (x: number, y: number, d: number, res: number, fk: number) => {
      const cx = x | 0, cy = y | 0, idx = cy * WIN + cx, t0 = tiles[idx];
      if (canopy(x, y, d) > 0.15) {
        // A crown: leaf ramp by light, a little world-anchored leaf speckle, in the same haze.
        const lt = LEAF_LO + cnL * LEAF_SPAN + ((hash3(cnTid, (x * 3) | 0, (y * 3) | 0) & 3) - 1.5) * 0.18 * (1 - calm);
        const i0 = lt <= 0 ? 0 : lt >= 3 ? 3 : lt | 0, i1 = i0 < 3 ? i0 + 1 : 3, u = lt <= 0 ? 0 : lt >= 3 ? 0 : lt - i0, o = cnO;
        let r = CANOPY[o + i0 * 3] + (CANOPY[o + i1 * 3] - CANOPY[o + i0 * 3]) * u;
        let g = CANOPY[o + i0 * 3 + 1] + (CANOPY[o + i1 * 3 + 1] - CANOPY[o + i0 * 3 + 1]) * u;
        let b = CANOPY[o + i0 * 3 + 2] + (CANOPY[o + i1 * 3 + 2] - CANOPY[o + i0 * 3 + 2]) * u;
        if (calm > 0) {
          farLeaf(cI[idx] + x - cx, cJ[idx] + y - cy, Math.max(d / f, d * d / (f * ch)), FAR_MIX[biome[idx]], biome[idx], calm);
          const m = CALM_CROWN * calm, l = 0.8 + 0.3 * cnL;
          tCr = leaf[0] * l; tCg = leaf[1] * l; tCb = leaf[2] * l;
          r += (tCr - r) * m; g += (tCg - g) * m; b += (tCb - b) * m;
        }
        if (fk > 0) { r += (hr - r) * fk; g += (hg - g) * fk; b += (hb - b) * fk; }
        tFace = false; tRoad = false; tRock = false; tH = 0; tPal = palA[idx]; tFk = fk; tTid = tid[idx]; tD = d;
        tLeaf = true; tLeafO = cnO; tLeafL = cnL; tLeafTid = cnTid; tLeafH = cnHt; tLeafTop = cnTop;
        return pack(r, g, b);
      }
      tLeaf = false;
      const hxi = (x - 0.5) | 0, hyi = (y - 0.5) | 0;
      const ux = x - 0.5 - hxi, uy = y - 0.5 - hyi, hk = hyi * WIN + hxi;
      const av = heightAt(x, y) * 4;
      // Pass 5: what is drawn here comes from the four surrounding tile centres (as the height does),
      // so a trail's edge and the edge of bare rock are smooth curves with a little world-anchored
      // wobble, not tile-sized stair steps. roadF / rockF: the trail's and the rock's share here.
      const q0 = tiles[hk], q1 = tiles[hk + 1], q2 = tiles[hk + WIN], q3 = tiles[hk + WIN + 1];
      const w0 = (1 - ux) * (1 - uy), w1 = ux * (1 - uy), w2 = (1 - ux) * uy, w3 = ux * uy;
      // Pass 6: the drawn path (Chart.path), about two tiles wide along the trail's centre line, not
      // every trail tile (those spread into broad patches at hairpins and crests).
      const roadF = (path[hk] * w0 + path[hk + 1] * w1 + path[hk + WIN] * w2 + path[hk + WIN + 1] * w3) / 255;
      const rockF = ROCKY[q0] * w0 + ROCKY[q1] * w1 + ROCKY[q2] * w2 + ROCKY[q3] * w3;
      const wx = cI[idx] + x - cx, wy = cJ[idx] + y - cy;
      const wob = (roadF > 0 && roadF < 1) || (rockF > 0 && rockF < 1) ? 0.09 * Math.sin(wx * 2.3 + wy * 1.1) + 0.07 * Math.sin(wy * 3.1 - wx * 0.7) : 0;
      const onPath = !WATER[t0] && t0 !== Tile.River && t0 !== Tile.Bridge && t0 !== Tile.Lava && roadF + wob > 0.5;
      let t = t0;
      if (onPath) t = Tile.Road;
      else if (t0 === Tile.Road) {
        // Off the drawn path on a trail tile: the look of the heaviest non-trail neighbour, or (inside a
        // broad patch of trail) the mountainside's own ground: grass low down, bare rock up high.
        let bw = -1;
        t = alt[idx] > 60 ? Tile.Mountain : Tile.Ground;
        if (q0 !== Tile.Road && w0 > bw) { bw = w0; t = q0; }
        if (q1 !== Tile.Road && w1 > bw) { bw = w1; t = q1; }
        if (q2 !== Tile.Road && w2 > bw) { bw = w2; t = q2; }
        if (q3 !== Tile.Road && w3 > bw) { bw = w3; t = q3; }
        if (WATER[t] || t === Tile.River || t === Tile.Bridge || t === Tile.Lava) t = Tile.Ground;
      }
      else if (SOFT[t0] && (q0 !== q1 || q0 !== q2 || q0 !== q3)) {
        // Where two kinds of land meet: the kind with the most weight here, its edge wandering a little.
        const jit = (vnoise(wx * 1.7, wy * 1.7) - 0.5) * 0.3;
        let bw = -1;
        for (let a = 0; a < 4; a++) {
          const qa = a === 0 ? q0 : a === 1 ? q1 : a === 2 ? q2 : q3;
          if (!SOFT[qa]) continue;
          const w = (q0 === qa ? w0 : 0) + (q1 === qa ? w1 : 0) + (q2 === qa ? w2 : 0) + (q3 === qa ? w3 : 0) + (qa === t0 ? jit : 0);
          if (w > bw) { bw = w; t = qa; }
        }
      }
      const ia = (palA[idx] * TILE_KINDS + t) * 3, ib = (palB[idx] * TILE_KINDS + t) * 3, m = mixc[idx];
      const c0 = CF[ia] + (((CF[ib] - CF[ia]) * m) >> 8);
      const c1 = CF[ia + 1] + (((CF[ib + 1] - CF[ia + 1]) * m) >> 8);
      const c2 = CF[ia + 2] + (((CF[ib + 2] - CF[ia + 2]) * m) >> 8);
      const fx = x - cx, fy = y - cy;
      // Texture resolution falls off with distance so far tiles don't sparkle.
      const su = (fx * res) | 0, sv = (fy * res) | 0;
      const n0 = hash3(tid[idx], su, sv), n = n0 >>> 24 < calmN ? PLAIN : n0;   // speckle dissolves with height
      // Bilinear at every range: per-tile shade past the near texture range drew tile-sized light and dark blocks.
      const hs = (shade[hk] * (1 - ux) + shade[hk + 1] * ux) * (1 - uy) + (shade[hk + WIN] * (1 - ux) + shade[hk + WIN + 1] * ux) * uy;
      let v = n % 7 - 3;
      tShare = 1;
      let r = c0, g = c1, b = c2;
      tEmit = 0;
      if (t === Tile.Lava) {
        // Lava (2026-12-12): molten channels that drift and pulse between dark plates of crust, a
        // cooled black lip along the banks and the odd bright bubble. World-anchored, so it flows
        // the same way however the camera turns; it glows through the haze and the night (tEmit).
        const fl = clock * 0.3;
        const n1 = vnoise(wx * 0.5 + fl * 0.7, wy * 0.5 - fl * 0.45), n2 = vnoise(wx * 1.35 - fl * 1.1 + 9.3, wy * 1.35 + fl * 0.8 + 17.1);
        const pulse = Math.sin(clock * 1.6 + wx * 0.23 + wy * 0.19);
        let heat = n1 * 0.62 + n2 * 0.38 + pulse * 0.06;
        // Banks: a cooling crust within ~0.3 tile of ground.
        let eg = 1;
        if (tiles[idx - 1] !== Tile.Lava && fx < eg) eg = fx;
        if (tiles[idx + 1] !== Tile.Lava && 1 - fx < eg) eg = 1 - fx;
        if (tiles[idx - WIN] !== Tile.Lava && fy < eg) eg = fy;
        if (tiles[idx + WIN] !== Tile.Lava && 1 - fy < eg) eg = 1 - fy;
        if (eg < 0.34) heat -= (0.34 - eg) * 1.4;
        const crust = heat < 0.34 ? Math.min(1, (0.34 - heat) / 0.07) : 0;
        const hv = Math.max(0, Math.min(0.999, (heat - 0.3) * 1.7)) * 7, i0 = hv | 0, u = hv - i0, ca = LAVA_RAMP[i0], cb = LAVA_RAMP[i0 < 7 ? i0 + 1 : 7];
        r = ca[0] + (cb[0] - ca[0]) * u; g = ca[1] + (cb[1] - ca[1]) * u; b = ca[2] + (cb[2] - ca[2]) * u;
        if (crust > 0) {
          const cv = (n % 5) - 2 + (n % 23 === 0 ? 10 : 0);
          r += (46 + cv - r) * crust; g += (30 + cv - g) * crust; b += (30 + cv - b) * crust;
        }
        if (d < 30 && crust < 0.5 && hash3(tid[idx] ^ ripple, su, sv) % 53 === 0) { r = 255; g = 236; b = 170; }   // a bubble
        tEmit = Math.round(255 * (1 - crust) * (0.55 + 0.45 * Math.min(1, heat)));
        fk *= 0.35;
      } else if (t === Tile.Ford && palA[idx] === LAVA_PAL) {
        // A ford of a lava river: a causeway of cooled basalt, solid all over (Todd 2026-12-27: with lava
        // glowing between its stones the party seemed to walk on the lava). Only lava itself is orange.
        const st = vnoise(wx * 2.2, wy * 2.2);
        v = (n % 5) - 2 + (st > 0.62 ? 12 : st > 0.42 ? 4 : -14);
        r = 74 + v; g = 66 + v; b = 66 + v;
      } else if (ICE[palA[idx]] && (t === Tile.Shallows || t === Tile.Sea)) {
        // Polar ice (climates, 2026-12-14): frozen lakes and shallows, pack ice floes on the open sea,
        // dark water between them. World-anchored and still.
        const fl = vnoise(wx * 0.3 + 3.1, wy * 0.3 - 1.7) + (t === Tile.Shallows ? 0.4 : 0);
        if (fl > 0.6) {
          const is = (palA[idx] * TILE_KINDS + Tile.Shallows) * 3;
          r = CF[is]; g = CF[is + 1]; b = CF[is + 2];
          v = (n % 5) - 2 + (hash3(tid[idx] ^ 0x1ce, (wx * 3) | 0, (wy * 2) | 0) % 23 === 0 ? -18 : 0) + (fl < 0.64 ? -12 : 0);
        } else v = (n % 5) - 2;
        r += v; g += v; b += v;
      } else if (WATER[t] || t === Tile.River || t === Tile.Ford) {
        // Shimmer: world-anchored wave bands drifting with time, plus sparkles (the bands: waveTone).
        const ww = d * d * waveD + d * waveL;
        v = (n % 5) - 2;
        if (ww < WAVE_GONE) v += waveTone(y * 2.2 + Math.sin(x * 1.9 + clock * 1.3) * 0.35 + clock * (t === Tile.River ? 1.6 : 0.5), ww);
        if (d < 30 && hash3(tid[idx] ^ ripple, su, sv) % 31 === 0) v += 44;
        r += v; g += v; b += v;
        // Foam where water meets land.
        if (t === Tile.Shallows && ((fx < 0.2 && !WATER[tiles[idx - 1]]) || (fx > 0.8 && !WATER[tiles[idx + 1]])
          || (fy < 0.2 && !WATER[tiles[idx - WIN]]) || (fy > 0.8 && !WATER[tiles[idx + WIN]]))) {
          const foam = (Math.sin(clock * 2 + x + y) + 1) * 10;
          r += 30 + foam; g += 30 + foam; b += 26 + foam;
        }
        if (t === Tile.Ford && n % 6 === 0) { r += 46; g += 42; b += 30; }
      } else if (t === Tile.Bridge) {
        const rail = fx < 0.14 || fx > 0.86;
        v = rail ? -34 : (sv & 1 ? -10 : 4) + (n % 3);
        r += v; g += v; b += v;
      } else if (t === Tile.Quicksand) {
        // Quicksand (2026-12-24): wet sand turning slowly on itself, with a dull gleam and the odd bubble.
        const q = vnoise(wx * 0.35 + Math.sin(clock * 0.23) * 0.4, wy * 0.35 + Math.cos(clock * 0.19) * 0.4), ring = Math.sin((q * 9 + clock * 0.35) * 2);
        v = (n % 5) - 2 + (ring > 0.8 ? 16 : ring < -0.75 ? -14 : 0);
        if (hash3(tid[idx] ^ Math.floor(clock * 0.7), su >> 1, sv >> 1) % 97 === 0) v += 26;
        r += v; g += v; b += v;
      } else if (t === Tile.Marsh && n % 5 === 0) {
        const iw = (palA[idx] * TILE_KINDS + Tile.River) * 3;
        r = CF[iw] + 8; g = CF[iw + 1] + 8; b = CF[iw + 2] + 8;
      } else if (t === Tile.Flowers && n % 7 === 0 && palA[idx] !== LAVA_PAL) {
        const k = n % 3; r = [250, 255, 240][k]; g = [230, 150, 240][k]; b = [120, 190, 255][k];
      } else {
        if (BLOCKED[t]) v *= 2;
        else if (t !== Tile.Road && t !== Tile.Snow) {
          // Broad sunlit and worn patches with a finer mottle, continuous over the land (not a shade per tile).
          const pat = vnoise(wx * 0.13 + 2.7, wy * 0.13) - 0.5, mot = (vnoise(wx * 0.61, wy * 0.61 + 4.1) - 0.5) * (1 - calm);
          v += pat * 16 + mot * 9;
          r += pat * 9; b -= pat * 7;
        }
        if (t === Tile.Ground || t === Tile.Flowers) {
          // Grass blades: bright tips over dark roots; farther off, tufts and the odd stone.
          if (res === 8) { const bl = n % 11; if (bl === 0) v += 16; else if (bl === 1) v -= 12; else if (bl === 2) v += 7; }
          else { const bl = n % 13; if (bl === 0) v -= 11; else if (bl === 1) v += 9; else if (n % 97 === 5) { r += 18; g += 10; b += 14; } }
        } else if (t === Tile.Road) {
          // A worn trail of even width: packed earth (browner and stonier up on the mountain), a paler
          // worn line down the middle, small stones; its edge is lined with stones on rock and tufts
          // of grass on grass. depth: how far inside the trail (0 at the edge).
          const depth = roadF + wob - 0.5, mtn = rockF > 0 || alt[idx] > 40 ? 0.6 : 0;
          r += (112 - r) * mtn; g += (96 - g) * mtn; b += (78 - b) * mtn;
          v = (n % 5) - 2;
          if (depth > 0.3) v += 6;
          else if (depth < 0.07 && res >= 4) {
            const st = hash3(tid[idx] ^ 0x5e1, (wx * 5) | 0, (wy * 5) | 0);
            if (rockF > 0.15 || mtn) { if (st % 3 === 0) { r = 150; g = 145; b = 136; v = st % 2 ? 8 : -6; } else v -= 12; }
            else if (st % 2 === 0) { const ig = (palA[idx] * TILE_KINDS + Tile.Ground) * 3; r = CF[ig]; g = CF[ig + 1]; b = CF[ig + 2]; v = st % 4 ? 6 : -8; }
            else v -= 8;
          } else if (n % 19 === 0) v += 12;   // a small stone
          else if (n % 29 === 1) v -= 9;      // a hollow
                } else if (t === Tile.Sand) {
          // Ripples across the dunes.
          const rip = (y * 3 + Math.sin(x * 1.7) * 0.4) % 1;
          if (rip < 0.18) v += 10; else if (rip < 0.3) v -= 6;
        } else if (t === Tile.Forest) {
          v -= 10;
          if (n % 5 === 0) v -= 10; else if (n % 7 === 0) v += 8;
        } else if (t === Tile.Mountain || t === Tile.Cliff) {
          // Impassable rock (never terraced): the shared strata rule (rockAt) plus world-anchored detail
          // that fades with distance: short dark cracks, pale pebbles, a fine grain; hill shading counts
          // for more on rock, so its faces read lit and shadowed.
          rockAt(av / 4, wx, wy, palA[idx], 0, d, t === Tile.Cliff);
          r = rR; g = rG; b = rB;
          const det = d < 10 ? 1 : d > 40 ? 0.25 : 1 - (d - 10) / 40 * 0.75;
          const cr = hash3(tid[idx] ^ 0xc4a, (wx * 6 + wy * 2) | 0, (wy * 3) | 0);
          v = ((n % 5) - 2) + (cr % 29 === 0 ? -14 * (1 - calm) : 0) + (n % 53 === 3 ? 8 : 0);
          v = v * det + (hs | 0) * 0.6;
          // Moss and scree where the rock meets grass: a soft edge, not a cut.
          if (rockF < 1 && rockF + wob < 0.8) {
            const mo = Math.min(1, (0.8 - rockF - wob) / 0.35) * 0.3, ig = (palA[idx] * TILE_KINDS + Tile.Ground) * 3;
            r += (CF[ig] - 10 - r) * mo; g += (CF[ig + 1] - 6 - g) * mo; b += (CF[ig + 2] - 12 - b) * mo;
            tShare = 1 - mo;
          }
        }
        if (rockF > 0 && !BLOCKED[t] && t !== Tile.Road && t !== Tile.Snow && !WATER[t]) {
          // Grass running up to rock: scree and bare earth thicken toward it.
          const sc = Math.max(0, Math.min(1, (rockF + wob - 0.12) / 0.4));
          if (sc > 0) {
            rockAt(av / 4, wx, wy, palA[idx], 0, d, false);
            const m2 = sc * (n % 4 === 0 ? 0.95 : 0.6);
            r += (rR - r) * m2; g += (rG - g) * m2; b += (rB - b) * m2;
          }
        }
        const k = sK;
        if (!BLOCKED[t] && t !== Tile.Road && t !== Tile.Snow) {
          // Ground too sheer to hold soil (a cliff's foot and brow) is bare rock, whatever its tile. A
          // terraced slope has its ledges instead.
          const gr = Math.hypot(alt[hk + 1] - alt[hk] + alt[hk + WIN + 1] - alt[hk + WIN], alt[hk + WIN] - alt[hk] + alt[hk + WIN + 1] - alt[hk + 1]) / 8;
          const bare = Math.max(0, Math.min(1, (gr - 0.9) / 0.9)) * (1 - k);
          if (bare > 0) { rockAt(av / 4, wx, wy, palA[idx], 0, d, true); r += (rR - r) * bare; g += (rG - g) * bare; b += (rB - b) * bare; }
          // A ledge's rock shows in broken outcrops on a middling slope and all along a steep one: a
          // gentle ramp was ruled with even brown stripes (Todd 2026-12-22).
          kRock = k > 0 ? k * Math.max(0, Math.min(1, (k - 0.55 + (vnoise(wx * 0.23 + 8.1, wy * 0.23) - 0.5) * 0.7) / 0.35)) * (1 - 0.6 * calm) : 0;
          tShare = Math.max(bare, 0.8 * kRock);
        } else kRock = k;
        if (k > 0 || t === Tile.Snow) {
          // A climbable slope (slopes.ts): lit grass treads with a bright front lip, shadowed rock
          // risers with strata; tufts and the odd shrub on the treads. Snow tiles lie over rock.
          const ir = (palA[idx] * TILE_KINDS + Tile.Mountain) * 3;
          // Rock between the ledges takes the same aerial perspective as bare rock (rockAt).
          const aa = d <= 6 ? 0 : d >= 60 ? 0.62 : (d - 6) / 54 * 0.62;
          const rr = CF[ir] + 6 + (144 - CF[ir]) * aa, rg = CF[ir + 1] + 6 + (156 - CF[ir + 1]) * aa, rb = CF[ir + 2] + 8 + (180 - CF[ir + 2]) * aa;
          const ph = k > 0 ? stepPhase(sRaw + sWob) : 0;
          if (t === Tile.Snow) { r = rr; g = rg; b = rb; }
          if (k > 0 && ph >= TREAD) {
            const m = 0.8 * kRock;
            r += (rr - r) * m; g += (rg - g) * m; b += (rb - b) * m;
            // Riser: strata by height (no per-texel speckle, which striped tall risers column by column),
            // mottled by world noise rather than a per-tile shade (tile-sized blocks up close).
            const mot = vnoise(wx * 0.9 + sRaw * 0.6, wy * 0.9 - sRaw * 0.8) - 0.5;
            v = v * (1 - kRock) + (mot * 12 - 12 + ((((ph - TREAD) * 9) | 0) & 1 ? -3 : 0)) * (1 - aa * 0.55) * kRock;
          } else if (k > 0) {
            v += 7 * kRock + (ph < 0.09 ? 14 * kRock : 0);
            if (t !== Tile.Snow && res >= 4 && n % 19 === 0) { r -= 14; g += 4; b -= 12; }   // a tuft
          }
        }
        tSnow = false;
        if (snowAlt < 1e9 || t === Tile.Snow) {
          // Snow by altitude, thickening toward the peaks (no jagged tile-edge streaks); risers and
          // sheer rock hold less of it. Dithered per texel so the edge stays pixel art.
          const line = snowAlt < 1e9 ? snowAlt : av / 4 + 2;
          const jit = (0.4 * Math.sin(wx * 0.9 + wy * 0.4) + 0.25 * Math.sin(wy * 1.7 - wx * 1.3) + (vnoise(wx * 0.43, wy * 0.43) - 0.5) * 1.4) * (1 - 0.7 * calm);
          let cov = snowCover(av / 4, line, jit);
          if (t === Tile.Snow) cov = Math.max(cov, 0.7);
          // Risers and sheer rock only whiten well above the line: bands of rock between snowy ledges
          // lower down, all white near the peaks.
          // (2026-12-12) A riser keeps most of the snow around it: all-or-nothing drew every thin
          // ledge as a hard white dash on grey rock once faces were sampled every couple of rows.
          if (BLOCKED[t]) cov = Math.min(cov, snowCover(av / 4, line + 9, jit));
          else if (k > 0 && stepPhase(sRaw + sWob) >= TREAD) cov = Math.max(Math.min(cov, snowCover(av / 4, line + 9, jit)), cov * (0.85 + 0.15 * calm));
          // A face painted below this texel (paint) whitens by the same rule, row by row down it.
          tSnow = true; tLine = BLOCKED[t] ? line + 9 : line; tJit = jit; tSnowMin = t === Tile.Snow ? 0.7 : 0;
          // One snowfield with a soft drifted edge (world-anchored wobble, no per-texel dither or
          // scattered cubes): blended in over a narrow band, thin snow showing a little rock.
          cov = cov < 0.3 ? 0 : cov > 0.62 ? 1 : (cov - 0.3) / 0.32;
          if (cov > 0.01) {
            const is = (palA[idx] * TILE_KINDS + Tile.Snow) * 3;
            // Drifts: soft blue-grey hollows and brighter wind-packed crests, smooth world noise (the
            // old modulo bands drew hard parallel stripes across every snowfield), a finer ripple near by.
            const dn = vnoise(wx * 0.31 + wy * 0.11, wy * 0.31 - wx * 0.09) - 0.5, fine = d < 24 ? (vnoise(wx * 1.6 + 3.3, wy * 1.6) - 0.5) * (1 - d / 24) : 0;
            const drift = dn * 22 + fine * 14;
            const sr = CF[is] + drift, sg = CF[is + 1] + drift, sb = CF[is + 2] + drift * 0.45;
            tSr = sr; tSg = sg; tSb = sb;
            r += (sr - r) * cov; g += (sg - g) * cov; b += (sb - b) * cov;
            v = v * (1 - cov) + cov * ((n % 47 === 0 ? 8 : 0) + (k > 0 && stepPhase(sRaw + sWob) >= TREAD ? -9 * (1 - calm) : 0));
          }
        }
        v += hs | 0;
        r += v; g += v; b += v;
        if (snowing > 0) {
          const q = dustAt(wx, wy, Math.max(d / f, d * d / (f * ch)), snowing) * (BLOCKED[t] ? DUST_ROCK : 1);
          r += (DUST[0] - r) * q; g += (DUST[1] - g) * q; b += (DUST[2] - b) * q;
        }
        tHs = BLOCKED[t] ? (hs | 0) * 0.6 : hs | 0;
        if (palA[idx] === LAVA_PAL && !BLOCKED[t] && t !== Tile.Snow) {
          // Volcanic ground (2026-12-12): ash and basalt split by fissures that glow (in patches, not
          // everywhere), and ground warmed orange right beside lava.
          let heat = 0;
          if (tiles[idx - 1] === Tile.Lava) heat = 1 - fx;
          if (tiles[idx + 1] === Tile.Lava && fx > heat) heat = fx;
          if (tiles[idx - WIN] === Tile.Lava && 1 - fy > heat) heat = 1 - fy;
          if (tiles[idx + WIN] === Tile.Lava && fy > heat) heat = fy;
          if (heat > 0.3) {
            const k = (heat - 0.3) / 0.7 * (0.75 + 0.25 * Math.sin(clock * 1.6 + wx * 0.23 + wy * 0.19));
            r += (226 - r) * k * 0.55; g += (92 - g) * k * 0.4; b += (34 - b) * k * 0.4;
            tEmit = Math.round(70 * k);
          }
          if (d < 40 && t !== Tile.Road && mixc[idx] < 160) {
            // Fissures: the 0.5 contour of smooth noise (lines, not dots), only where a broad patch field
            // allows. The party walks over them, so they are dark cracks with a dull ember deep down: glowing
            // orange they passed for lava streams with the party on top (Todd 2026-12-27).
            const cw = Math.abs(vnoise(wx * 0.19 + 3.7, wy * 0.19 - 1.9) - 0.5);
            // A finer field breaks the lines into cracks with gaps, so they never read as lava streams.
            if (cw < 0.03 && vnoise(wx * 0.06 + 11.3, wy * 0.06 + 5.1) > 0.5 && vnoise(wx * 0.5 - 7.1, wy * 0.5 + 2.3) > 0.38) {
              if (cw < 0.009) {
                const k = 0.72 + 0.28 * Math.sin(clock * 2.1 + wx * 0.4 - wy * 0.3);
                r = 84 * k; g = 26 * k; b = 20 * k;
              } else { r *= 0.5; g *= 0.45; b *= 0.45; }
            }
          }
        }
      }
      // Lava past the range where a pixel shows one tile: its share of the pixel, as the far field draws it, so
      // pools neither sparkle nor change at the chart's edge.
      const fpD = d * d / (f * ch), fpW = d / f, kl = (Math.max(fpW, fpD) - 0.45) / 0.5;
      if (kl > 0 && (t0 === Tile.Lava || ((palA[idx] === LAVA_PAL || moat) && !WATER[t] && t !== Tile.Bridge && t !== Tile.Road && t !== Tile.Ford)) && lava.ready(cF[idx], cI[idx], cJ[idx])) {
        let br = r, bg = g, bb = b;
        const fg = t === Tile.Lava ? fk / 0.35 : fk;
        if (t === Tile.Lava) { const ig = (palA[idx] * TILE_KINDS + Tile.Ground) * 3; br = CF[ig]; bg = CF[ig + 1]; bb = CF[ig + 2]; }
        br += (hr - br) * fg; bg += (hg - bg) * fg; bb += (hb - bb) * fg;
        const ha = lava.halo(cF[idx], wx, wy, d), sh = ha > 0 || fpD > 8 ? lava.share(cF[idx], wx, wy, fpW, fpD, fd.x, fd.y, d) : 0;
        if (sh > 0 || ha > 0 || t === Tile.Lava) {
          const q = kl < 1 ? kl : 1;
          if (fk > 0) { r += (hr - r) * fk; g += (hg - g) * fk; b += (hb - b) * fk; fk = 0; }
          lavaOver(br, bg, bb, sh, ha, wx, wy, Math.max(fpW, fpD), clock, fg, hz);
          r += (lavaRGB[0] - r) * q; g += (lavaRGB[1] - g) * q; b += (lavaRGB[2] - b) * q; tEmit = Math.round(tEmit + (lavaRGB[3] - tEmit) * q);
        }
      }
      // Haze with distance.
      if (fk > 0) { r += (hr - r) * fk; g += (hg - g) * fk; b += (hb - b) * fk; }
      // What a tall span painted from this texel is (paint): a rock face (impassable rock, a ledge's
      // riser, snowfields, any terraced slope), and its height, palette and haze.
      tFace = !WATER[t] && t !== Tile.River && t !== Tile.Ford && t !== Tile.Bridge && t !== Tile.Lava && (tShare > 0 || t === Tile.Road);
      tH = av / 4; tPal = palA[idx]; tFk = fk; tTid = tid[idx]; tRock = ROCKY[t] === 1; tRoad = t === Tile.Road; tD = d; tWx = wx; tWy = wy;
      return pack(r, g, b);
    };
    /** Rock share of the last texel's look (0 grass .. 1 bare rock), and how much of a ledge's rock shows. */
    let tShare = 1, kRock = 0;
    let tFace = false, tH = 0, tPal = 0, tFk = 0, tTid = 0, tRock = false, tRoad = false, tD = 0, tWx = 0, tWy = 0, tHs = 0;
    /** The last texel's glow (0..255): lava, a lava bank (night glow pass). */
    let tEmit = 0;
    /** The last texel's snow rule (line, jitter, floor) and snow colour, for the face painted below it. */
    let tSnow = false, tLine = 0, tJit = 0, tSnowMin = 0, tSr = 0, tSg = 0, tSb = 0;
    /** The last texel was a canopy impostor: its leaf ramp, light and tree (a tall span is a wall of leaves). */
    let tCr = 0, tCg = 0, tCb = 0;   // its calmed colour
    let tLeaf = false, tLeafO = 0, tLeafL = 0, tLeafTid = 0, tLeafH = 0, tLeafTop = 1;
    /**
     * Fill rows y0..y1 of a column (and its step copies). A tall single span is a cliff face rising
     * toward us: shaded a little darker, with a lit lip on a real cliff. On rock and terraced slopes
     * (the last texel's tFace) a tall span is drawn as a layered face instead (each row its own
     * height, `rpt` rows per tile of height): strata, snow above the line, darker toward the foot,
     * so faces read as rock, never as one-colour vertical stripes.
     */
    const paint = (sx: number, y0: number, y1: number, col: number, rpt = 0) => {
      const span = y1 - y0;
      if (span > 1 && tLeaf) {
        // The side of a crown seen from afar, by each row's height on the crown (rpt / vz rows per tile: crowns are not exaggerated): the
        // crown's body lit toward its top, and below its foot (CROWN_FOOT of the top) the shade under the
        // crowns, whatever the species (the dark gaps make a grove read as trees, and a pink crown is a
        // pink cap, not a pink column to the ground). Shading per painted span (before 2026-12-13) left
        // walls painted a few rows at a time unshaded, and per-row random speckle striped them.
        const o = tLeafO, top = tLeafTop > 0.05 ? tLeafTop : 1;
        for (let row = y0, p0 = y0 * VW + sx; row < y1; row++, p0 += VW) {
          const fz = rpt > 0 ? (tLeafH - (row - y0) * vz / rpt) / top : CROWN_FOOT + (1 - CROWN_FOOT) * (1 - (row - y0) / span);
          const up = fz <= CROWN_FOOT ? 0 : (fz - CROWN_FOOT) / (1 - CROWN_FOOT);
          const lt = Math.max(0, Math.min(2.99, LEAF_LO + tLeafL * LEAF_SPAN * (0.45 + 0.55 * up)));
          const i0 = lt | 0, u = lt - i0, a = o + i0 * 3;
          let r = CANOPY[a] + (CANOPY[a + 3] - CANOPY[a]) * u, g = CANOPY[a + 1] + (CANOPY[a + 4] - CANOPY[a + 1]) * u, b = CANOPY[a + 2] + (CANOPY[a + 5] - CANOPY[a + 2]) * u;
          if (calm > 0) { const m = CALM_CROWN * calm, l = 0.85 + 0.15 * up; r += (tCr * l - r) * m; g += (tCg * l - g) * m; b += (tCb * l - b) * m; }
          const sh = fz >= CROWN_FOOT ? 0 : Math.min(0.85, 0.35 + (CROWN_FOOT - fz) / CROWN_FOOT) * (1 - 0.55 * calm);
          if (sh > 0) { r += (UNDER[0] - r) * sh; g += (UNDER[1] - g) * sh; b += (UNDER[2] - b) * sh; }
          if (tFk > 0) { r += (hr - r) * tFk; g += (hg - g) * tFk; b += (hb - b) * tFk; }
          const cc = pack(r, g, b);
          px[p0] = cc;
          for (let kk = 1; kk < step && sx + kk < VW; kk++) px[p0 + kk] = cc;
        }
        return;
      }
      if (span > 2 && tFace && rpt > 0) {
        // A trail's step faces are earth banks (plain shaded spans): stone courses on every small step
        // read as grey speckle across the path (pass 5). Its edge stones are drawn on the trail itself.
        if (tRoad) { tFace = false; return paint(sx, y0, y1, col, 0); }
        const is = (tPal * TILE_KINDS + Tile.Snow) * 3;
        for (let row = y0, o = y0 * VW + sx; row < y1; row++, o += VW) {
          let cc = col;
          if (row > y0) {
            const hr2 = tH - (row - y0) / rpt, down = (row - y0) / span;
            rockAt(hr2, tWx, tWy, tPal, down, tD, tRock);
            // The texel's hill shading carries down its face (2026-12-12): the top row alone had it,
            // which striped faces once they were sampled every couple of rows.
            let r = rR + tHs, g = rG + tHs, b = rB + tHs;
            if (tSnow) {
              // Snow lies on the face's ledges by the texel's own rule (line, wander, soft edge), row by
              // row with height, so a face and the ground above it whiten alike; a little shadowed.
              let cv = Math.max(snowCover(hr2, tLine, tJit), tSnowMin);
              cv = cv < 0.3 ? 0 : cv > 0.62 ? 1 : (cv - 0.3) / 0.32;
              if (cv > 0.01) { const sd = -6 - 8 * down; r += (tSr + sd - r) * cv; g += (tSg + sd - g) * cv; b += (tSb + sd * 0.4 - b) * cv; }
            }
            if (tFk > 0) { r += (hr - r) * tFk; g += (hg - g) * tFk; b += (hb - b) * tFk; }
            // Only as much rock as the texel itself shows: rows of bare rock under rows of grass drew
            // slopes toward the camera as red dashes (Todd 2026-12-22, the lower left corner).
            if (tShare < 1) { const q = 1 - tShare; r += ((col & 255) - r) * q; g += ((col >>> 8 & 255) - g) * q; b += ((col >>> 16 & 255) - b) * q; }
            cc = pack(r, g, b);
          }
          px[o] = cc;
          for (let kk = 1; kk < step && sx + kk < VW; kk++) px[o + kk] = cc;
        }
        return;
      }
      let face = col;
      if (span > 3) {
        const k2 = Math.max(0.8, 1 - (span - 3) * 0.025);
        face = pack((col & 255) * k2, (col >>> 8 & 255) * k2, (col >>> 16 & 255) * (k2 + 0.04));
      }
      const lip = span >= 10 ? 1 : 0;
      for (let row = y0, o = y0 * VW + sx; row < y1; row++, o += VW) {
        const cc = row - y0 < lip ? col : face;
        px[o] = cc;
        for (let kk = 1; kk < step && sx + kk < VW; kk++) px[o + kk] = cc;
      }
      if (tEmit > 0 && !tLeaf) {
        for (let row = y0, o = y0 * VW + sx; row < y1; row++, o += VW) for (let kk = 0; kk < step && sx + kk < VW; kk++) emit[o + kk] = tEmit;
        this.emitN += y1 - y0;
      }
    };
    /** Darken (k < 1) or lighten (k > 1) the top pixel of the nearer surface: a ridge line. */
    const rim = (sx: number, row: number, k: number) => {
      k += (1 - k) * 0.6 * calm;
      if (row <= 0 || row >= VH) return;
      for (let kk = 0, o = row * VW + sx; kk < step && sx + kk < VW; kk++, o++) {
        const v = px[o];
        px[o] = k < 1 ? pack((v & 255) * k, (v >>> 8 & 255) * k, (v >>> 16 & 255) * (k + 0.05))
          : pack((v & 255) + (hr - (v & 255)) * (k - 1), (v >>> 8 & 255) + (hg - (v >>> 8 & 255)) * (k - 1), (v >>> 16 & 255) + (hb - (v >>> 16 & 255)) * (k - 1));
      }
    };
    const kFlat = this.kFlat, kD = this.kD, kBase = this.kBase, kScale = this.kScale, kRes = this.kRes, kBin = this.kBin, kN = this.kN;
    // ---- towns and castles (structures.ts): real blocks in the march ----
    const nearMax = kD[kN - 1];
    const structMode = inp.hideStructures ? 0 : this.structMode;
    const act = this.activeStructs(chart, structMode, nearMax);
    // The march only stands them in the way (a flat fill, sMask): the hi-res layer draws them
    // (nearStructs). Those nearer than the party in the see-through ellipse's columns are left out,
    // so the ground behind them is there to see.
    const nAct = act.length, gTop = this.gTop, sMask = this.sMask;
    sMask.fill(0);
    const ghost = inp.ghost, gD = ghost ? ghost.d : -1, gX0 = ghost ? ghost.x - ghost.rx * 1.27 - step : 0, gX1 = ghost ? ghost.x + ghost.rx * 1.27 + 1 : 0;
    let gSkip = false;
    if (nAct) this.bucketColumns(c, step);
    const colStart = this.colStart, colList = this.colList;
    const evD = this.evD, evK = this.evK, evT = this.evT, evNx = this.evNx, evNy = this.evNy, evFu = this.evFu, evFh = this.evFh;
    const lit = inp.lit ?? 0;
    /** Struct hit by the last sTop call: active index and element (or -1). */
    let sS = -1, sE = -1;
    /** Top (altitude units, as heightAt) of the structures at chart point (x, y), depth d, or -1e9; sets sS / sE. */
    const sTop = (x: number, y: number, d: number) => {
      sS = -1; sE = -1;
      let best = -1e9;
      if (gSkip && d < gD) return best;
      for (let a = 0; a < nAct; a++) {
        const st = act[a], u = x - st.ox, v = y - st.oy, ex = st.s.ext + 0.5;
        if (u < -ex || u > ex || v < -ex || v > ex) continue;
        // (What hangs over open ground is the hi-res layer's alone: here the ground under it shows.)
        const e = structTop(st.s, u, v, Infinity, st.s.lifted);
        if (e < 0) continue;
        const el = st.s.elems[e], H = el.base + topOut.h * ivz;
        if (H > best) { best = H; sS = a; sE = e; }
      }
      return best;
    };
    /** A structure's span in this column (rows y0..y1): a flat fill under the hi-res layer, marked in sMask. */
    const paintS = (sx: number, y0: number, y1: number) => {
      const t = act[sS].s.rgb, w = act[sS].s.elems[sE].wall * 3, cc = pack(t[w], t[w + 1], t[w + 2]);
      for (let row = y0, o = y0 * VW + sx; row < y1; row++, o += VW) for (let kk = 0; kk < step && sx + kk < VW; kk++) { px[o + kk] = cc; sMask[o + kk] = 1; }
    };
    // A cold heightfield (after a jump or a quick turn, the last frame had many cells missing): spend this
    // frame's cell budget nearest first across the whole view, so the far field fills in evenly from
    // near to far, not column by column from the left with a haze wall over the rest.
    if (this.hfMiss > 64 && Number.isFinite(hf.budget)) this.prewarm(hf, c, p, fw, rt, inp.far);
    this.hfMiss = 0;
    for (let sx = 0; sx < VW; sx += step) {
      const lx = (sx + step * 0.5 - CX) / f;
      // Chart step per tile of depth along this column.
      const ax = fd.x + rd.x * lx, ay = fd.y + rd.y * lx;
      let ytop = VH, bin = 0, d = kD[0], k = 0;
      // The ground's own top (structures left out): what stands in front of a structure (nearStructs) and the sprites' bins.
      let gy = VH;
      gSkip = !!ghost && sx >= gX0 && sx <= gX1;
      // ---- near field: the tile chart ----
      // A sample that rises well above the last one is a slope facing the camera. Filling its whole
      // span with one texel painted hillsides as flat wedges with stair-stepped edges (t382u), so such
      // a step is re-marched in sub-steps, each row getting its own texel; the step after a steep
      // rise is re-marched too, so a crest between two samples isn't shaved off.
      let steep = false, dLast = -1;
      // This column's structure events: where its ray enters an element (a wall face) or crosses a
      // ridge or an apex, between samples, so thin walls and towers never slip through the march.
      let nEv = 0, ei = 0;
      if (nAct) {
        for (let m = colStart[sx], m1 = colStart[sx + 1]; m < m1 && nEv < 255; m++) {
          const pk = colList[m], a = pk >>> 16, st = act[a], el = st.s.elems[pk & 0xffff];
          if (!enterElem(el, camX - st.ox, camY - st.oy, ax, ay)) continue;
          if (gSkip && ray.t < gD) continue;
          if (ray.t > kD[0] && ray.t < nearMax) { evD[nEv] = ray.t; evK[nEv] = pk; evT[nEv] = 0; evNx[nEv] = ray.nx; evNy[nEv] = ray.ny; evFu[nEv] = ray.fu; evFh[nEv] = ray.fh; nEv++; }
          if (ray.peak === ray.peak && ray.peak > kD[0] && ray.peak < nearMax && nEv < 255) { evD[nEv] = ray.peak; evK[nEv] = pk; evT[nEv] = 1; nEv++; }
        }
        // Insertion sort by depth (a handful per column).
        for (let i = 1; i < nEv; i++) {
          const dv = evD[i], kv = evK[i], tv = evT[i], nx = evNx[i], ny = evNy[i], fu = evFu[i], fh = evFh[i];
          let j = i - 1;
          while (j >= 0 && evD[j] > dv) { evD[j + 1] = evD[j]; evK[j + 1] = evK[j]; evT[j + 1] = evT[j]; evNx[j + 1] = evNx[j]; evNy[j + 1] = evNy[j]; evFu[j + 1] = evFu[j]; evFh[j + 1] = evFh[j]; j--; }
          evD[j + 1] = dv; evK[j + 1] = kv; evT[j + 1] = tv; evNx[j + 1] = nx; evNy[j + 1] = ny; evFu[j + 1] = fu; evFh[j + 1] = fh;
        }
      }
      /** Draw the ground or structure at depth dd of this column (an event's sample); ev: the event, or -1. */
      const drawAt = (dd: number, ev: number) => {
        const x = camX + ax * dd, y = camY + ay * dd;
        if (x < 1 || y < 1 || x >= WIN - 2 || y >= WIN - 2) return;
        let hh = heightAt(x, y) + canopy(x, y, dd);
        const yb = hy + f * (ch + drop(c, dd) + h0 * vz) / dd, yg = yb - f * hh * vz / dd;
        if (yg < gy) gy = yg < 0 ? 0 : (yg + 0.5) | 0;
        const hs = sTop(x, y, dd), isS = hs > hh;
        if (isS) hh = hs;
        const ys = yb - f * hh * vz / dd;
        const yi = ys < 0 ? 0 : (ys + 0.5) | 0;
        if (yi >= ytop) return;
        const fk = dd > 16 ? 1 - Math.exp(-(dd - 16) / fogS) : 0;
        if (isS) paintS(sx, yi, ytop);
        else paint(sx, yi, ytop, texel(x, y, dd, dd < 22 ? 8 : dd < 36 ? 4 : 2, fk), f * vz / dd);
        ytop = yi; dLast = dd;
        void ev;
      };
      for (; k < kN; k++) {
        gTop[sx * KM + k] = nAct ? gy : ytop;
        d = kD[k];
        // Structure events before this sample: the ground just in front, then the face (or roof) itself.
        while (ei < nEv && evD[ei] < d) {
          const de = evD[ei];
          if (evT[ei] === 0) drawAt(de - 0.03, -1);
          drawAt(evT[ei] === 0 ? de + 0.03 : de, ei);
          ei++;
          steep = false;
          if (ytop <= 0) break;
        }
        if (ytop <= 0) break;
        const x = camX + ax * d, y = camY + ay * d;
        if (x < 1 || y < 1 || x >= WIN - 2 || y >= WIN - 2) break;
        const kb = kBin[k];
        while (bin < kb) { occ[sx * NB + bin] = nAct ? gy : ytop; bin++; }
        let hgt = heightAt(x, y) + canopy(x, y, d), hgtS = false;
        if (nAct) {
          const yg = kBase[k] - hgt * kScale[k];
          if (yg < gy) gy = yg < 0 ? 0 : (yg + 0.5) | 0;
          const hs = sTop(x, y, d); if (hs > hgt) { hgt = hs; hgtS = true; }
        }
        const ys = kBase[k] - hgt * kScale[k];
        const yi = ys < 0 ? 0 : (ys + 0.5) | 0;
        const span = ytop - yi;
        // A drawn sample after a run of hidden ones is ground seen over a nearer crest: outline the crest.
        const gap = k > 0 ? Math.max(1.6, (d - kD[k - 1]) * 2.5) : 1e9;
        const extra = span - kFlat[k];
        if (k > 0 && (extra >= 2 || (steep && span > -24))) {
          // Up close a tall face gets a sub-step (its own texel) every two rows or so, not one texel
          // smeared over a block of rows (2026-12-12); farther off ten sub-steps are plenty.
          const d0 = kD[k - 1], n = span > 10 ? Math.max(10, Math.min(d < 30 ? 24 : 10, (span + 1) >> 1)) : span > 3 ? span : 3;
          const res = kRes[k], fk0 = kFog[k - 1], fk1 = kFog[k];
          let raised = 0;
          for (let j = 1; j <= n; j++) {
            const dj = j === n ? d : d0 + (d - d0) * j / n;
            const xj = camX + ax * dj, yj = camY + ay * dj;
            let hj = j === n ? hgt : heightAt(xj, yj) + canopy(xj, yj, dj), sj = j === n && hgtS;
            if (nAct && j < n) {
              const yg = hy + f * (ch + drop(c, dj) + h0 * vz - hj * vz) / dj;
              if (yg < gy) gy = yg < 0 ? 0 : (yg + 0.5) | 0;
              const hs = sTop(xj, yj, dj); if (hs > hj) { hj = hs; sj = true; }
            }
            else if (sj) sTop(xj, yj, dj);
            const ysj = j === n ? ys : hy + f * (ch + drop(c, dj) + h0 * vz - hj * vz) / dj;
            const yij = ysj < 0 ? 0 : (ysj + 0.5) | 0;
            if (yij >= ytop) continue;
            if (dLast >= 0 && dj - dLast > gap) rim(sx, ytop, 0.8);
            if (sj) paintS(sx, yij, ytop);
            else paint(sx, yij, ytop, texel(xj, yj, dj, res, fk0 + (fk1 - fk0) * j / n), f * vz / dj);
            raised = Math.max(raised, ytop - yij);
            ytop = yij; dLast = dj;
            if (ytop <= 0) break;
          }
          steep = raised - kFlat[k] / n >= 2;
        } else if (span > 0) {
          if (dLast >= 0 && d - dLast > gap) rim(sx, ytop, 0.8);
          if (hgtS) paintS(sx, yi, ytop);
          else paint(sx, yi, ytop, texel(x, y, d, kRes[k], kFog[k]), f * vz / d);
          ytop = yi; dLast = d;
          steep = false;
        } else steep = false;
        if (ytop <= 0) break;
      }
      if (k >= kN) d = kD[kN - 1];
      this.nearTop[sx] = ytop;
      this.gN[sx] = k; this.gEnd[sx] = nAct ? gy : ytop;
      for (let kk = 0; kk < step && sx + kk < VW; kk++) this.nearEnd[sx + kk] = d;
      // ---- far field: the low-res heightfield, out to the horizon ----
      // At half horizontal resolution: an odd column takes the far rows from the column to its left.
      if (ytop > 0 && step === 1 && (sx & 1)) {
        const lb = (sx - 1) * NB;
        while (bin < NB) { const o = occ[lb + bin]; occ[sx * NB + bin] = o < ytop ? o : ytop; bin++; }
        for (let row = 0, o = sx; row < ytop; row++, o += VW) { px[o] = px[o - 1]; emit[o] = emit[o - 1]; }
        this.top[sx] = Math.min(ytop, this.top[sx - 1]);
        continue;
      }
      if (ytop > 0) {
        const far = inp.far, q = this.q, farK = inp.farStep ?? 1, fade0 = far * (1 - FAR_FADE), fadeW = far * FAR_FADE;
        let lastH = -1, stepPrev = 1, rising = false, dDrawn = dLast > 0 ? dLast : d, litS = 0, lastCol = 0;
        // The sample before: its spot (face tiles), screen row and light. Before the first, a little nearer.
        let pvX = NaN, pvY = NaN, pvS = ytop, pvL = 0;
        /** Sample the heightfield at depth dd along this column (into q). */
        const sampleAt = (dd: number) => {
          const u = dd - c.dp, L = lx * dd, dist = Math.hypot(u, L);
          const a = dist / RADIUS, cs = Math.cos(a), sn = Math.sin(a) / (dist || 1);
          q[0] = p[0] * cs + (fw[0] * u + rt[0] * L) * sn;
          q[1] = p[1] * cs + (fw[1] * u + rt[1] * L) * sn;
          q[2] = p[2] * cs + (fw[2] * u + rt[2] * L) * sn;
          const sm = hf.sample(q, dd > FAR_RESERVE_D ? farRes : 0);
          if (!sm) this.hfMiss++;
          return sm;
        };
        /** Draw a far sample if it rises above the silhouette; returns how many rows it raised. */
        const drawFar = (dd: number, h: number, sm: SkySample) => {
          // Far canopy (horizon.ts): a lumpy treeline wherever groves grow, crowns world-anchored.
          const gapD = Math.max(1, Math.min(dd * 0.045, FAR_STEP_MAX) * farK);
          let cov = 0;
          for (let i = 0; i < 4; i++) cov += sm.wt[i] * (sm.cells[i].grove ?? 0);
          let bump = 0.5;
          if (cov > 0.08) {
            const l = farLod(LUMP, gapD, 2), l0 = l | 0, z = 1 / (LUMP * (1 << l0)), b0 = vnoise(sm.x * z, sm.y * z);
            bump = b0 + (vnoise(sm.x * z / 2, sm.y * z / 2) - b0) * (l - l0);
          }
          const full = cov > 0.08 ? farCanopy(cov, bump) : 0, rise = farRise(dd, nearMax), hc = full * rise;
          const ys = hy + f * (ch + drop(c, dd) - (h - h0) * vz - hc) / dd;
          const yi = ys < 0 ? 0 : Math.round(ys);
          if (yi >= ytop) { pvX = sm.x; pvY = sm.y; pvS = ys; return 0; }
          // Draw distance (2026-12-14): toward the far edge, and for a cell computed only a few frames
          // ago, the sample melts into the sky behind it, so nothing pops into view.
          let toSky = 0;
          if (dd > fade0) { const t = Math.min(1, (dd - fade0) / fadeW); toSky = t * t * (3 - 2 * t); }
          const age = hf.frame - sm.born;
          // (Not near by: ground a few hundred tiles off fading from sky colour would read as a hole.)
          if (age < CELL_FADE && dd > 350) toSky = Math.max(toSky, (1 - age / CELL_FADE) * Math.min(1, (dd - 350) / 350));
          // A ridge seen over a nearer one: a faint lit line along the nearer crest, so ranges read
          // as layers fading into the haze instead of one flat cut-out (t382u).
          if (dd > dDrawn * 1.3 + 4) rim(sx, ytop, 1 + 0.22 * (1 - toSky));
          // Ground colour blended over the four surrounding cells (smoothstep weights, as the height).
          let c0 = 0, c1 = 0, c2 = 0, rock = 0;
          for (let i = 0; i < 4; i++) {
            const w = sm.wt[i], cell = sm.cells[i];
            if (w < 0.004) continue;
            const t = cell.water ? Tile.Sea : cell.snow ? Tile.Snow : cell.mountain ? Tile.Mountain : cell.forest ? Tile.Forest : Tile.Ground;
            if (t === Tile.Mountain) rock += w;
            const ia = (cell.palA * TILE_KINDS + t) * 3, ib = (cell.palB * TILE_KINDS + t) * 3, m = cell.mix;
            c0 += (CF[ia] + (CF[ib] - CF[ia]) * m) * w; c1 += (CF[ia + 1] + (CF[ib + 1] - CF[ia + 1]) * m) * w; c2 += (CF[ia + 2] + (CF[ib + 2] - CF[ia + 2]) * m) * w;
          }
          // Light from the slope toward the camera: rising ground is lit, the far side of a ridge never shows.
          // Smoothed along the column (pass 6): a per-sample slope lit each far sample as a flat facet.
          const lit0 = lastH < 0 ? 0 : Math.max(-10, Math.min(12, (h - lastH) * 1.3));
          litS = lastH < 0 ? lit0 : litS * 0.6 + lit0 * 0.4;
          const fade = dd >= 120 ? 0.35 : 1 - (dd / 120) * 0.65, lit = litS * fade;
          // World-anchored speckle (about 4 tiles), so faces don't stripe column by column.
          const n = hash3((q[0] * 1304) | 0, (q[1] * 1304) | 0, (q[2] * 1304) | 0) % 7 - 3;
          const nn = n * (1 - rock * 0.75) * fade * (1 - calm);
          const kc = Math.min(1, full / FAR_CANOPY_REF), mixL = FAR_MIX[sm.c.palA];
          // Where the rows under this sample lie on the ground: between it and the sample before it (unless a cube face's edge parts them).
          const sx0 = sm.x, sy0 = sm.y, same = Math.abs(pvX - sx0) + Math.abs(pvY - sy0) < 200, dx = same ? pvX - sx0 : 0, dy = same ? pvY - sy0 : 0;
          const gapY = Math.max(1, pvS - ys), fp = Math.max(step * dd / f, Math.hypot(dx, dy) / gapY * 0.5);
          /** Falling snow whitens the far land as evenly as it averages near by (dustAt); leaves stay clean, as the near crowns do. */
          const dust = snowing > 0 && !sm.c.water ? snowing * DUST_MEAN * (1 - rock * (1 - DUST_ROCK)) : 0;
          /** Treetops on one row: the biome's leaf colours over the ground colour, lit and hazed as the ground. */
          const leafAt = (row: number, m: number) => {
            const t = Math.max(0, Math.min(1, (row + 0.5 - ys) / gapY));
            farLeaf(sx0 + dx * t, sy0 + dy * t, fp, mixL, sm.c.palA, calm);
            const l = lit + (pvL - lit) * t;
            let lr = c0 + (leaf[0] - c0) * kc + l, lg = c1 + (leaf[1] - c1) * kc + l, lb = c2 + (leaf[2] - c2) * kc + l;
            if (dust > 0) { const q = dust * (1 - kc); lr += (DUST[0] - lr) * q; lg += (DUST[1] - lg) * q; lb += (DUST[2] - lb) * q; }
            lr = (lr + (hr - lr) * k) * m; lg = (lg + (hg - lg) * k) * m; lb = (lb + (hb - lb) * k) * m;
            leaf[0] = lr; leaf[1] = lg; leaf[2] = lb;
          };
          let r = c0 + lit + nn, g = c1 + lit + nn, b = c2 + lit + nn;
          // Aerial perspective on distant rock (as rockAt near by): cooler and lighter with distance.
          if (rock > 0) {
            const a = rock * (dd >= 90 ? 0.68 : dd <= 10 ? 0.25 : 0.25 + (dd - 10) / 80 * 0.43);
            r += (150 - r) * a; g += (162 - g) * a; b += (186 - b) * a;
          }
          if (dust > 0) { r += (DUST[0] - r) * dust; g += (DUST[1] - g) * dust; b += (DUST[2] - b) * dust; }
          const k0 = 1 - Math.exp(-Math.max(0, dd - 16) / fogS), k = k0 * (1 - HAZE_EASE * k0 * k0);
          r += (hr - r) * k; g += (hg - g) * k; b += (hb - b) * k;
          const col = pack(r, g, b), span = ytop - yi;
          // Lava: each row's own spot on the ground, as the leaves' (none on bare rock).
          let molten = 0;
          if (dd < LAVA_FAR && !sm.c.water) {
            if (moat) molten = 1; else for (let i = 0; i < 4; i++) if (sm.cells[i].palA === LAVA_PAL) molten += sm.wt[i];
            const t = Math.max(0, (dd - LAVA_FADE) / (LAVA_FAR - LAVA_FADE));
            molten = Math.min(1, molten * 2) * (1 - rock) * (1 - t * t * (3 - 2 * t));
          }
          const lw = dd / f, ll = Math.hypot(dx, dy), le = ll || 1, lr = Math.max(ll / gapY, lw * 0.5);
          /** Lava over row `row` of colour cc; its glow goes to the night pass. */
          const lavaAt = (row: number, cc: number) => {
            const t = Math.max(0, Math.min(1, (row + 0.5 - ys) / gapY)), wx = sx0 + dx * t, wy = sy0 + dy * t;
            const ha = lava.halo(sm.face, wx, wy, dd) * molten, s = ha > 0 || lr > 8 ? lava.share(sm.face, wx, wy, lw, lr, dx / le, dy / le, dd) * molten : 0;
            if (s <= 0.002 && ha <= 0.002) return cc;
            lavaOver(cc & 255, cc >>> 8 & 255, cc >>> 16 & 255, s, ha, wx, wy, Math.max(lw, lr), clock, k, hz);
            const e = lavaRGB[3] * (1 - toSky);
            if (e > 1) { for (let kk = 0, o = row * VW + sx; kk < step && sx + kk < VW; kk++, o++) emit[o] = e; this.emitN++; }
            return pack(lavaRGB[0], lavaRGB[1], lavaRGB[2]);
          };
          if (span > 4) {
            // A tall rise (the first far sample behind the near field's edge, or a near face): shade it
            // as a face, lit along its top and darkening down, not one flat block of colour.
            // Strata by height (world-anchored, so neighbouring columns line up: no vertical stripes).
            // The dark under a grove's crowns is only seen near by: on far hills it came and went in specks.
            const rpt = f * vz / dd, under = Math.max(0, Math.min(1, (400 - dd) / 200)) * (rise - FAR_RISE_FROM) / (1 - FAR_RISE_FROM), face = 0.2 * Math.min(1, (span - 4) / 8);
            for (let row = yi; row < ytop; row++) {
              const sb = (h - (row - yi) / rpt) * 1.2, band = Math.floor(sb), t2 = (row - yi) / span;
              // Strata with a shadowed crevice under each layer on rock, fading into the haze.
              const kk2 = row === yi ? 1.08 : 1 - face * t2 - ((band & 1 ? 0.03 : 0) + (rock > 0.5 && sb - band < 0.12 && band % 3 === 0 ? 0.05 : 0)) * (1 - k) * fade;
              let cr = r * kk2, cg = g * kk2, cb = b * (kk2 + 0.03 * t2);
              if (hc > 0) { leafAt(row, kk2); cr = leaf[0]; cg = leaf[1]; cb = leaf[2]; }
              let cc = pack(cr, cg, cb);
              // A grove's edge: leaf colour on its canopy rows only, then the shade under the crowns
              // (hazed as the rest), so a stand of autumn maples is a red cap, not a red column.
              const below = hc > 0 && under > 0 ? (row - yi) - hc * rpt * 0.6 : 0;
              if (below > 0) {
                const sh = Math.min(0.8, below / Math.max(2, hc * rpt * 0.6)) * (1 - k) * under;
                cc = pack(cr + (UNDER[0] - cr) * sh, cg + (UNDER[1] - cg) * sh, cb + (UNDER[2] - cb) * sh);
              }
              if (molten > 0) cc = lavaAt(row, cc);
              if (toSky > 0) cc = skyMix(cc, row, toSky);
              let o = row * VW + sx;
              for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = cc;
            }
          } else {
            // Todd 2026-12-13 ("the trees look really good up close, but then they're all pixelated in the
            // back"): a few rows of one far sample shade from its own colour at the top down into the colour
            // of the sample below it (treetops by their own spot: leafAt), not a stack of flat bricks.
            const r0 = col & 255, g0 = col >>> 8 & 255, b0 = col >>> 16 & 255;
            const dr = lastCol ? (lastCol & 255) - r0 : 0, dg = lastCol ? (lastCol >>> 8 & 255) - g0 : 0, db = lastCol ? (lastCol >>> 16 & 255) - b0 : 0;
            for (let row = yi; row < ytop; row++) {
              const t = (row - yi) / span * 0.6;
              let cc: number;
              if (hc > 0) { leafAt(row, 1); cc = pack(leaf[0], leaf[1], leaf[2]); }
              else cc = pack(r0 + dr * t, g0 + dg * t, b0 + db * t);
              if (molten > 0) cc = lavaAt(row, cc);
              if (toSky > 0) cc = skyMix(cc, row, toSky);
              let o = row * VW + sx;
              for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = cc;
            }
          }
          lastCol = col;
          const raised = ytop - yi;
          pvX = sx0; pvY = sy0; pvS = ys; pvL = lit;
          ytop = yi; dDrawn = dd;
          return raised;
        };
        const s0 = sampleAt(d - 4);
        if (s0) { pvX = s0.x; pvY = s0.y; }
        while (d < far) {
          while (bin < NB && BD[bin] <= d) { occ[sx * NB + bin] = ytop; bin++; }
          const s = sampleAt(d) ?? (lastH < 0 ? { h: h0, c: null } : null);
          // Looking down (lookaround.ts), the far ground is stretched over many rows: about three to a sample, or it shows as terraces.
          const stepD = Math.max(1, Math.min(Math.min(d * 0.045, FAR_STEP_MAX) * farK, hy < 0 ? 3 * d * d / (f * ch) : Infinity));
          if (s && !s.c) {
            // Far cells still loading: a hazy plain to the horizon rather than a gap of sky.
            const ys = hy + f * (ch + drop(c, d)) / d, yi = ys < 0 ? 0 : Math.round(ys);
            if (yi < ytop) {
              const col = pack(hr, hg, hb);
              for (let row = yi; row < ytop; row++) { let o = row * VW + sx; for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = col; }
              ytop = yi;
            }
          } else if (s && s.c) {
            const h = s.h;
            const ys = hy + f * (ch + drop(c, d) - (h - h0) * vz) / d;
            // A ridge's true crest usually falls between two samples, and snapping it to the sample
            // grid draws ridges as saw teeth (t298u, t382u). When this sample raises the silhouette,
            // or the one before did (the crest may lie just past it), re-march the step before it
            // in thirds and draw those too.
            let raised = 0;
            if (lastH >= 0 && (rising || ys < ytop - 1.5)) {
              for (let j = 2; j >= 1; j--) {
                const dj = d - stepPrev * j / 3, sj = sampleAt(dj);
                if (sj && sj.c) { const hj = sj.h; raised += drawFar(dj, hj, sj); lastH = hj; }
              }
              sampleAt(d);   // restore q (and the sample) for the main sample
            }
            raised += drawFar(d, h, s as SkySample);   // s is the heightfield's sample, restored above
            rising = raised >= 2;
            lastH = h;
            if (ytop <= 0) break;
          }
          d += stepD;
          stepPrev = stepD;
        }
      }
      while (bin < NB) { occ[sx * NB + bin] = ytop; bin++; }
      this.top[sx] = ytop;
      // ---- sky ----
      for (let row = 0; row < ytop; row++) {
        let o = row * VW + sx;
        const cc = inp.transparentSky ? 0 : skyRow[row];
        for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = cc;
      }
    }
    this.smoothSkyline(step, inp.transparentSky);
    lava.build(lavaNew ? 8 : undefined, lavaNew);
    hf.frame++;
    if (step > 1) {
      this.blendColumns(step);
      // Terrain shares a ray across each group, but distant buildings cast a ray per pixel.
      // Give each pixel its own depth bins so a wall cannot clip the next column of itself.
      for (let x = 0; x < VW; x += step) {
        const start = x * NB;
        for (let dx = 1; dx < step && x + dx < VW; dx++) occ.copyWithin(start + dx * NB, start, start + NB);
      }
    }
    this.nearMax = nearMax;
    // ---- towns and castles past the blocks: the far pass ----
    const t0 = performance.now();
    const far: FarStruct[] = [];
    this.farBoxes.length = 0; this.fires.length = 0;
    this.spOn = false;
    if (structMode === 0) { this.farMs = this.hiMs = 0; this.clearHi(); return; }
    for (const cs of chart.structs ?? []) {
      if (this.voxel.has(cs.s.id)) continue;
      const cc = this.toCam(cs.ox, cs.oy);
      far.push({ s: cs.s, ox: camX - cs.ox, oy: camY - cs.oy, fwx: fd.x, fwy: fd.y, rtx: rd.x, rty: rd.y, cd: cc.d, lat: cc.lat });
    }
    if (inp.farStructs) for (const fs of inp.farStructs) if (!far.some(o => o.s.id === fs.s.id)) far.push(fs);
    // Far to near, so a nearer town is painted over a farther castle.
    far.sort((a, b) => b.cd - a.cd);
    for (const fs of far) this.farStruct(fs, c, h0, fogS, lit, nearMax, hr, hg, hb);
    this.farMs = performance.now() - t0;
    const t1 = performance.now();
    this.nearStructs(c, h0, fogS, lit, hr, hg, hb, inp.ghost ?? null);
    this.hiMs = performance.now() - t1;
  }

  /**
   * One town or castle past the near march, ray-cast per screen column in true perspective with the
   * same walls and roofs as the blocks, grown about its centre by structBoost (horizon.ts). Painted over
   * the ground behind it, under the ground in front of it (the occlusion bins); then it occludes in turn.
   */
  private farStruct(fs: FarStruct, c: Cam, h0: number, fogS: number, lit: number, nearMax: number, hr: number, hg: number, hb: number) {
    const s = fs.s, f = c.f, vz = c.vz;
    // The Starforge's works grow about the middle of the whole, so far off they keep their places round it.
    const hub = s.hub, hd = hub ? hub.u * fs.fwx + hub.v * fs.fwy : 0, hl = hub ? hub.u * fs.rtx + hub.v * fs.rty : 0;
    // (Measured from its rim, so they are all back at true size before the first of them comes into the near field.)
    const dist = hub ? Math.max(0, Math.hypot(fs.cd + hd - c.dp, fs.lat + hl) - FORGE_R) + c.dp : Math.hypot(fs.cd - c.dp, fs.lat) + c.dp;
    const B = structBoost(dist, nearMax), iB = 1 / B;
    if (hub && B > 1) fs = { ...fs, ox: fs.ox - hub.u * (1 - B), oy: fs.oy - hub.v * (1 - B), cd: fs.cd + hd * (1 - B), lat: fs.lat + hl * (1 - B) };
    const ext = s.ext + 0.5, Rr = ext * 1.42 * B;
    if (fs.cd + Rr < 1) return;
    let x0 = 0, x1 = VW - 1;
    if (fs.cd - Rr > 1) {
      const l0 = fs.lat - Rr, l1 = fs.lat + Rr;
      x0 = Math.floor(CX + f * Math.min(l0 / (fs.cd - Rr), l0 / (fs.cd + Rr)));
      x1 = Math.ceil(CX + f * Math.max(l1 / (fs.cd - Rr), l1 / (fs.cd + Rr)));
    }
    if (x1 < 0 || x0 >= VW) return;
    x0 = Math.max(0, x0); x1 = Math.min(VW - 1, x1);
    const px = this.px, occ = this.occ, emit = this.emit, top = this.top, colMask = this.colMask;
    const ox = fs.ox * iB, oy = fs.oy * iB, alt0 = s.alt0;
    const base0 = (alt0 - h0) * vz, ch = c.h, hy = c.hy;
    const burn = s.kind === 'forge';
    if (s.vents) {
      const det = fs.fwx * fs.rty - fs.rtx * fs.fwy;
      for (const q of s.vents) {
        const U = q.u * B - fs.ox, V = q.v * B - fs.oy, t = (U * fs.rty - fs.rtx * V) / det;
        if (t > 4) this.fires.push({ kind: q.kind, x: CX + f * (fs.fwx * V - fs.fwy * U) / det / t, y: hy + f * (ch + drop(c, t) - base0 - B * q.h) / t, k: f * B / t, d: t, r: q.r, n: this.fires.length });
      }
    }
    const evT = this.evD, evE = this.evK, evN = this.evT, evNx = this.evNx, evNy = this.evNy, evFu = this.evFu, evFh = this.evFh;
    let bx0 = VW, bx1 = -1, by0 = VH, by1 = 0, low = 0;
    const elems = s.elems, nE = elems.length;
    for (let sx = x0; sx <= x1; sx++) {
      const lx = (sx + 0.5 - CX) / f;
      const dx = (fs.fwx + fs.rtx * lx) * iB, dy = (fs.fwy + fs.rty * lx) * iB;
      // The column's span over the raster box (slabs).
      let tIn = 1, tOut = 1e9;
      if (Math.abs(dx) < 1e-9) { if (ox < -ext || ox > ext) continue; }
      else { const a = (-ext - ox) / dx, b = (ext - ox) / dx; tIn = Math.max(tIn, Math.min(a, b)); tOut = Math.min(tOut, Math.max(a, b)); }
      if (Math.abs(dy) < 1e-9) { if (oy < -ext || oy > ext) continue; }
      else { const a = (-ext - oy) / dy, b = (ext - oy) / dy; tIn = Math.max(tIn, Math.min(a, b)); tOut = Math.min(tOut, Math.max(a, b)); }
      if (tIn >= tOut) continue;
      // Events: where the ray enters an element's wall, or crosses a ridge or apex.
      const dl = Math.hypot(dx, dy);
      let nEv = 0;
      for (let k = 0; k < nE && nEv < 253; k++) {
        const e = elems[k], qx = e.cx - ox, qy = e.cy - oy;
        const off = (qx * dy - qy * dx) / dl;
        if (off > e.bound || off < -e.bound) continue;
        if (!enterElem(e, ox, oy, dx, dy) || ray.t >= tOut || ray.t < tIn - 1) continue;
        evT[nEv] = ray.t; evE[nEv] = k; evN[nEv] = 0; evNx[nEv] = ray.nx; evNy[nEv] = ray.ny; evFu[nEv] = ray.fu; evFh[nEv] = ray.fh; nEv++;
        if (ray.peak === ray.peak && ray.peak < tOut) { evT[nEv] = ray.peak; evE[nEv] = k; evN[nEv] = 1; nEv++; }
        // Where it leaves the element (entered from the far side): the far edge of its top, so the
        // regular samples between can be sparse.
        const T = tOut + 2;
        if (enterElem(e, ox + dx * T, oy + dy * T, -dx, -dy)) { evT[nEv] = T - ray.t - 0.03 * B; evE[nEv] = k; evN[nEv] = 2; nEv++; }
      }
      if (!nEv) continue;
      for (let i = 1; i < nEv; i++) {
        const tv = evT[i], ev = evE[i], nv = evN[i], nx = evNx[i], ny = evNy[i], fu = evFu[i], fh = evFh[i];
        let j = i - 1;
        while (j >= 0 && evT[j] > tv) { evT[j + 1] = evT[j]; evE[j + 1] = evE[j]; evN[j + 1] = evN[j]; evNx[j + 1] = evNx[j]; evNy[j + 1] = evNy[j]; evFu[j + 1] = evFu[j]; evFh[j + 1] = evFh[j]; j--; }
        evT[j + 1] = tv; evE[j + 1] = ev; evN[j + 1] = nv; evNx[j + 1] = nx; evNy[j + 1] = ny; evFu[j + 1] = fu; evFh[j + 1] = fh;
      }
      const ob = sx * NB;
      let ytop = VH, tFirst = -1, bin = 0;
      /** Rows at or below this are ground nearer than depth t. */
      const occAtT = (t: number) => {
        while (bin < NB - 1 && BD[bin + 1] <= t) bin++;
        return BD[bin] <= t ? occ[ob + bin] : VH;
      };
      const lifted = s.lifted;
      if (lifted) colMask.fill(0);
      const sample = (t: number, ev: number) => {
        const u = ox + dx * t, v = oy + dy * t;
        // Top down through what stands here: a part hanging over open ground (an arch's span, a crown of
        // leaves), then what is under it, until one that stands on the ground.
        for (let cap = Infinity, layer = 0; layer < 4; layer++) {
        const e = structTop(s, u, v, cap);
        if (e < 0) return;
        const el = elems[e], hT = topOut.h, dr = drop(c, t), up = el.z0 > 0;
        const rel = base0 + B * ((el.base - alt0) * vz + hT);
        const ys = hy + f * (ch + dr - rel) / t;
        const yi = ys < 0 ? 0 : Math.round(ys);
        const lim = Math.min(ytop, occAtT(t));
        if (yi >= lim) { if (!up && yi < ytop) ytop = yi; return; }
        // Foot: the element's base (its underside when it hangs), a little lower so it never floats over far ground drawn lower.
        const yf = Math.min(lim, Math.round(hy + f * (ch + dr - base0 - B * ((el.base - alt0) * vz + el.z0) + (t > nearMax && !up ? 1.5 * B : 0)) / t));
        const ppt = f * B / t, det = ppt <= 1.6 ? 0 : ppt >= 5.1 ? 1 : (ppt - 1.6) / 3.5;
        const fk0 = t > 16 ? 1 - Math.exp(-(t - 16) / fogS) : 0;
        // Held back past the near field (as the old landmark silhouettes were), so a far castle still reads through the haze.
        const fk = fk0 * (t <= nearMax ? 1 : 0.5 + 0.5 * Math.exp(-(t - nearMax) / 150)) * (burn ? 0.72 : 1);   // (the forge is blacker than the air before it)
        const face = ev >= 0 && evN[ev] === 0 && evE[ev] === e;
        let tr = 0, tg = 0, tb = 0, hot = 0;
        if (!face) { topRGB(s, el, u, v, det); if (burn) hot = forgeHeat(hT); tr = rgbOut[0]; tg = rgbOut[1]; tb = rgbOut[2]; }
        const span = Math.max(1, yf - yi);
        if (yf > low) low = yf;
        for (let row = yi, o = yi * VW + sx; row < yf; row++, o += VW) {
          if (lifted) { if (colMask[row]) continue; colMask[row] = 1; }
          let r: number, g: number, b: number, w = 0;
          if (face) {
            const h = hT - (row - yi + 0.5) / ppt;
            w = faceRGB(s, el, evNx[ev], evNy[ev], evFu[ev], evFh[ev], h < 0 ? 0 : h, det);
            if (burn) { hot = forgeHeat(h); w = 0; }
            r = rgbOut[0]; g = rgbOut[1]; b = rgbOut[2];
            if (h < 0) { r *= 0.8; g *= 0.8; b *= 0.8; }
            if (w === 1 && lit > 0) { r += (255 - r) * lit; g += (206 - g) * lit; b += (120 - b) * lit; }
            else if (w === 2) { const q = 0.12 + 0.3 * lit; r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q; }
          } else {
            const k = span > 3 ? 1 - 0.16 * (row - yi) / span : 1;
            r = tr * k; g = tg * k; b = tb * k;
          }
          const fh = fk * (1 - 0.75 * hot);
          if (fh > 0) { r += (hr - r) * fh; g += (hg - g) * fh; b += (hb - b) * fh; }
          px[o] = pack(r, g, b);
          if (hot > 0.05) { emit[o] = 235 * hot * (1 - fh); this.emitN++; }
          else if (w && lit > 0.05) { emit[o] = (150 * lit * (1 - fk)) | 0; this.emitN++; } else emit[o] = 0;
        }
        if (up) { cap = liftAbs(el); continue; }
        if (yi < ytop) ytop = yi;
        if (tFirst < 0) tFirst = t;
        return;
        }
      };
      const t0 = Math.max(tIn, evT[0] - 0.05), topRel = base0 + B * s.top;
      let ei = 0;
      for (let t = t0; t <= tOut;) {
        while (ei < nEv && evT[ei] <= t) {
          sample(evN[ei] === 0 ? evT[ei] + 0.02 * B : evT[ei], ei);
          ei++;
        }
        sample(t, -1);
        // Nothing farther along can rise above what is drawn: done with this column.
        if (ytop <= 0 || ytop <= hy + f * (ch + drop(c, t) - topRel) / t) break;
        t += Math.max(0.3 * B, 1.8 * t / f);
      }
      if (tFirst < 0) continue;
      // It occludes what lies behind it (sprites, the sky layer): bins past its front.
      for (let k = 0; k < NB; k++) if (BD[k] > tFirst && occ[ob + k] > ytop) occ[ob + k] = ytop;
      if (ytop < top[sx]) top[sx] = ytop;
      if (sx < bx0) bx0 = sx;
      if (sx > bx1) bx1 = sx;
      if (ytop < by0) by0 = ytop;
      const yb = Math.round(hy + f * (ch + drop(c, fs.cd) - base0) / fs.cd);
      if (yb > by1) by1 = Math.min(VH, yb);
    }
    if (bx1 >= bx0) this.farBoxes.push({ id: s.id, x0: bx0, x1: bx1, y0: by0, y1: Math.max(by0 + 1, by1), d: fs.cd, foot: Math.max(by0 + 1, low) });
  }

  /** Clear last frame's hi-res layers (only the box written) and the structure occlusion profile. */
  private clearHi() {
    for (const [px, b] of [[this.hiPx, this.hiBox], [this.frontPx, this.frontBox]] as const) {
      if (b.x1 > b.x0) for (let y = b.y0; y < b.y1; y++) px.fill(0, y * HW + b.x0, y * HW + b.x1);
      b.x0 = HW; b.y0 = HH; b.x1 = 0; b.y1 = 0;
    }
    this.spN.fill(0);
  }

  /**
   * The near field's towns and castles (activeStructs) into the hi-res layer: per hi-res column, the
   * ray's entries into walls and its ridges and apexes (events), then samples a hi-res row or so
   * apart over roofs and wall tops, front to back. Hidden under the near march's ground in front of
   * them (its top row per depth step, gTop), over the ground behind (the layer covers it). Each
   * column keeps its occlusion profile for the sprites (occAt).
   */
  private nearStructs(c: Cam, h0: number, fogS: number, lit: number, hr: number, hg: number, hb: number, ghost: GroundInput['ghost']) {
    this.clearHi();
    this.hiSteps = 0;
    const act = this.act, nAct = act.length;
    for (const st of act) if (st.s.vents) for (const q of st.s.vents) {
      const p = this.toCam(st.ox + q.u, st.oy + q.v);
      if (p.d > 4) this.fires.push({ kind: q.kind, x: CX + c.f * p.lat / p.d, y: c.hy + c.f * (c.h + drop(c, p.d) - (st.s.alt0 - h0) * c.vz - q.h) / p.d, k: c.f / p.d, d: p.d, r: q.r, n: this.fires.length });
    }
    if (!nAct) return;
    this.spOn = true;
    this.bucketColumns(c, 1);
    const colStart = this.colStart, colList = this.colList;
    const f = c.f, vz = c.vz, ch = c.h, hy = c.hy, ivz = 1 / vz, step = this.step;
    // Adaptive quality: a struggling device draws every 2nd or 3rd hi-res column (still finer than the
    // march's), and at the last rung shades every 2nd row.
    const rs = step < 3 ? 1 : 2;
    const camX = this.camX, camY = this.camY, fx = this.fx, fy = this.fy, rx = this.rx, ry = this.ry;
    const kD = this.kD, kN = this.kN, gTop = this.gTop, gN = this.gN, gEnd = this.gEnd;
    const hiPx = this.hiPx, frontPx = this.frontPx, hbx = this.hiBox, fbx = this.frontBox, emit = this.emit, px = this.px;
    const spT = this.spT, spY = this.spY, spN = this.spN;
    const evD = this.evD, evK = this.evK, evT = this.evT, evNx = this.evNx, evNy = this.evNy, evFu = this.evFu, evFh = this.evFh;
    const nearMax = kD[kN - 1];
    // The highest top of any of them (rows above it are clear past where the column's top already is).
    let topRel = -1e9;
    let closeCanopy = false;
    for (const st of act) for (const el of st.s.elems) {
      topRel = Math.max(topRel, (el.base - h0) * vz + el.h + el.rh + 1);
      if (step !== 1 || closeCanopy || !ghost || st.s.kind !== 'landmark' || el.z0 <= 0) continue;
      const { d, lat } = this.toCam(st.ox + el.cx, st.oy + el.cy);
      // A broad overhang in front of the party can make hundreds of rays walk the same
      // stack of crown and branch surfaces. Use one ray per ground pixel in this view.
      closeCanopy = d + el.bound > 0 && d - el.bound < ghost.d
        && (Math.abs(lat) - el.bound) * f < Math.max(d, 0) * (VW / 2)
        && 2 * el.bound * f > Math.max(d, 0) * (VW / 2);
    }
    const hs = closeCanopy ? HI_Q : Math.min(step, 3);
    // Rays start where the tallest of them can first show above the screen's bottom, not where the ground
    // does (kD[0]): a castle wall between the camera and the party rises into view from nearer than the
    // ground, and starting at kD[0] sliced it off there (Todd 2026-12-16: "the camera slices them").
    const t00 = hy >= VH ? topRel > ch ? 0.4 : kD[0] : Math.min(kD[0], Math.max(0.4, f * (ch - topRel) / (VH - hy)));
    // Nearer than tF (a share of the way to the party) they go faint (the front layer) and hide nothing:
    // a tower roof beside the lens would otherwise fill half the screen. Their own top is fTop.
    const tF = 0.3 * c.dp;
    // The see-through ellipse, in hi-res px.
    const gX = ghost ? ghost.x * HI_Q : 0, gY = ghost ? ghost.y * HI_Q : 0, gRX = ghost ? ghost.rx * HI_Q : 1, gRY = ghost ? ghost.ry * HI_Q : 1, gD = ghost ? ghost.d : -1;
    /** Inside the see-through ellipse, with an ordered-dither edge (pixel art, no soft blur). */
    const ghostAt = (X: number, row: number) => {
      const ex = (X + 0.5 - gX) / gRX, ey = (row + 0.5 - gY) / gRY, e = ex * ex + ey * ey;
      if (e < 1) return true;
      if (e >= 1.6) return false;
      return (e - 1) / 0.6 * 16 < BAYER4[(row & 3) << 2 | (X & 3)] + 0.5;
    };
    // Per column state shared by the helpers.
    let X = 0, col = 0, ax = 0, ay = 0, ytop = HH, fTop = HH, ghostCol = false, gb = 0, gn = 0, ge = 0, j = -1, nP = 0, lastRow = VH + 1;
    let sS = -1, sE = -1, sU = 0, sV = 0, sTopT = 0, pYs = 0, pFoot = 0, sPart = 0, sNx = 0, sNy = 0, sSl = 0;
    /** Some structure here has parts hanging over open ground: every write keeps off pixels already drawn. */
    const chk = act.some(st => st.s.lifted);
    // Overlapping branches revisit long spans that have already been painted. Track coverage
    // in 32-row blocks so they can jump directly to the next pixel that needs shading.
    const blocks = Math.ceil(HH / 32);
    const hiRows = new Uint32Array(blocks), frontRows = new Uint32Array(blocks), ghostRows = new Uint32Array(blocks);
    /** The top row of the last hanging part drawn in this column (its samples step by their own rise, not ytop's). */
    let lastUp = HH;
    /** Rows (logical) the near march's ground covers in front of depth t in this column. */
    const terr = (t: number) => {
      while (j >= 0 && kD[j] > t) j--;
      while (j + 1 < kN && kD[j + 1] <= t) j++;
      return j < 0 ? VH : j + 1 < gn ? gTop[gb + j + 1] : ge;
    };
    /** The structure top under depth t of this column: sets sS / sE / sU / sV / sTopT, pYs / pFoot (logical rows); its hi-res row. */
    const probe = (t: number) => {
      const x = camX + ax * t, y = camY + ay * t;
      sS = -1;
      if (x < 1 || y < 1 || x >= WIN - 2 || y >= WIN - 2) return HH + 1;
      let best = -1e9;
      for (let a = 0; a < nAct; a++) {
        const st = act[a], u = x - st.ox, v = y - st.oy, ex = st.s.ext + 0.5;
        if (u < -ex || u > ex || v < -ex || v > ex) continue;
        const e = structTop(st.s, u, v);
        if (e < 0) continue;
        const el = st.s.elems[e], H = el.base + topOut.h * ivz;
        if (H > best) { best = H; sS = a; sE = e; sU = u; sV = v; sTopT = topOut.h; sPart = hit.part; sNx = hit.nx; sNy = hit.ny; sSl = hit.slope; }
      }
      if (sS < 0) return HH + 1;
      return probed(t);
    };
    /** Screen rows of the probed sample (sS / sE / sTopT) at depth t: pYs, pFoot (its underside when it hangs); its hi-res top row. */
    const probed = (t: number) => {
      const el = act[sS].s.elems[sE], dr = drop(c, t), base = (el.base - h0) * vz;
      pYs = hy + f * (ch + dr - base - sTopT) / t;
      pFoot = hy + f * (ch + dr - base - el.z0) / t;
      const yi = Math.round(pYs * HI_Q);
      return yi < 0 ? 0 : yi;
    };
    /** The next layer down in structure a at the probed point: under a part hanging over open ground. */
    const probeBelow = (a: number, t: number, cap: number) => {
      const e = structTop(act[a].s, sU, sV, cap);
      if (e < 0) { sS = -1; return HH + 1; }
      sS = a; sE = e; sTopT = topOut.h; sPart = hit.part; sNx = hit.nx; sNy = hit.ny; sSl = hit.slope;
      return probed(t);
    };
    /** Paint the probed sample at depth t (hi-res top row yi), down to its foot or what is drawn in front; ev: its event, or -1. */
    const paint = (t: number, yi: number, ev: number) => {
      const faint = t < tF, top0 = faint ? fTop : ytop;
      const l0 = terr(t) * HI_Q, lim = top0 < l0 ? top0 : l0;
      const st = act[sS].s, el = st.elems[sE], up = el.z0 > 0;
      // (Hidden, hanging or not, it still sets the row the next step is measured from, or the march creeps along behind it.)
      if (yi >= lim) { if (up) { lastUp = yi; return; } if (faint) { if (yi < fTop) fTop = yi; } else if (yi < ytop) ytop = yi; return; }
      let yf = Math.round(pFoot * HI_Q);
      if (yf > lim) yf = lim;
      const ppt = f / t, det = ppt <= 1.6 ? 0 : ppt >= 5.1 ? 1 : (ppt - 1.6) / 3.5, pph = ppt * HI_Q, ys = pYs * HI_Q;
      const fk = t > 16 ? 1 - Math.exp(-(t - 16) / fogS) : 0;
      const face = ev >= 0 && evT[ev] === 0 && evK[ev] === (sS << 16 | sE);
      const burn = st.kind === 'forge';
      let tr = 0, tg = 0, tb = 0, hot = 0;
      if (face) faceBegin(st, el, evNx[ev], evNy[ev], evFu[ev], evFh[ev], det, pph);
      else {
        hit.part = sPart; hit.nx = sNx; hit.ny = sNy; hit.slope = sSl;   // of this very layer, not another structure's or the one hanging above
        topRGB(st, el, sU, sV, det, pph);
        if (burn) hot = forgeHeat(sTopT);
        tr = rgbOut[0]; tg = rgbOut[1]; tb = rgbOut[2];
      }
      const gh = faint || (ghostCol && t < gD), span = yf - yi;
      let cc = 0, w = 0, shadedRow = -1;
      for (let row = yi, o = yi * HW + X; row < yf; row++, o += HW) {
        if (chk) {
          // The ellipse can send adjacent rows to different layers.
          const block = row >>> 5, mask = faint ? -1 : gh ? ghostRows[block] : 0;
          const covered = (frontRows[block] & mask) | (hiRows[block] & ~mask);
          if (covered & (1 << (row & 31))) {
            const free = ~covered & (-1 << (row & 31));
            const next = (block << 5) + (free ? 31 - Math.clz32(free & -free) : 32);
            if (next >= yf) break;
            o += (next - row - 1) * HW;
            row = next - 1;
            continue;
          }
        }
        // Each pair at reduced quality shares a colour, even if its first row was covered.
        const sampleRow = rs === 1 ? row : Math.max(yi, row & ~1);
        if (sampleRow !== shadedRow) {
          shadedRow = sampleRow;
          let r: number, g: number, b: number;
          w = 0;
          if (face) {
            const h = sTopT - (sampleRow + 0.5 - ys) / pph;
            w = faceAt(h < 0 ? 0 : h);
            if (burn) {
              // (The lens inside one of its walls: plain dark stone, not a window as big as the screen.)
              if (ev === 255) { rgbOut[0] = 34; rgbOut[1] = 25; rgbOut[2] = 30; }
              hot = forgeHeat(h); w = 0;
            }
            r = rgbOut[0]; g = rgbOut[1]; b = rgbOut[2];
            if (h < 0) { r *= 0.8; g *= 0.8; b *= 0.8; }
            if (w === 1 && lit > 0) { r += (255 - r) * lit; g += (206 - g) * lit; b += (120 - b) * lit; }
            else if (w === 2) { const q = 0.12 + 0.3 * lit; r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q; }
          } else {
            const k = span > 6 ? 1 - 0.12 * (sampleRow - yi) / span : 1;
            r = tr * k; g = tg * k; b = tb * k;
          }
          const fh = fk * (1 - 0.75 * hot);
          if (fh > 0) { r += (hr - r) * fh; g += (hg - g) * fh; b += (hb - b) * fh; }
          cc = pack(r, g, b);
        }
        // (A part hanging over open ground is drawn first: what is under it, or behind it, keeps off it.)
        const front = gh && (faint || (chk
          ? !!(ghostRows[row >>> 5] & (1 << (row & 31)))
          : ghostAt(X, row)));
        if (front) {
          frontPx[o] = cc;
          for (let kk = 1; kk < hs; kk++) frontPx[o + kk] = cc;
          if (X < fbx.x0) fbx.x0 = X; if (X + hs > fbx.x1) fbx.x1 = X + hs; if (row < fbx.y0) fbx.y0 = row; if (row >= fbx.y1) fbx.y1 = row + 1;
        } else { hiPx[o] = cc; for (let kk = 1; kk < hs; kk++) hiPx[o + kk] = cc; }
        if (chk) (front ? frontRows : hiRows)[row >>> 5] |= 1 << (row & 31);
        if (hot > 0.05 || (w && lit > 0.05)) {
          // The night glow pass (world.ts drawLavaGlow) reads the ground buffer: the lit pane goes there too.
          const lo = (row / HI_Q | 0) * VW + col, m = (hot > 0.05 ? 235 * hot * (1 - fk * 0.4) : 150 * lit * (1 - fk)) | 0;
          if (emit[lo] < m) { emit[lo] = m; px[lo] = cc; this.emitN++; }
        }
      }
      if (span > 0) {
        if (X < hbx.x0) hbx.x0 = X; if (X + hs > hbx.x1) hbx.x1 = X + hs; if (yi < hbx.y0) hbx.y0 = yi; if (yf > hbx.y1) hbx.y1 = yf;
      }
      if (up) {
        // It hangs: nothing behind is hidden by it below its underside. Then the layer under it.
        const a = sS, yb = probeBelow(a, t, liftAbs(el));
        if (sS >= 0) paint(t, yb, ev);
        sS = a;
        lastUp = yi;   // the topmost layer's own row: a lower layer's made every step look like a cliff (steps of 0.004)
        return;
      }
      if (faint) { if (yi < fTop) fTop = yi; return; }
      if (yi < ytop) ytop = yi;
      // Occlusion profile for the sprites.
      const yl = ytop / HI_Q;
      if (yl < lastRow - 0.25) {
        const sb = X * SPM;
        if (nP < SPM) { spT[sb + nP] = t; spY[sb + nP] = yl; nP++; } else spY[sb + nP - 1] = yl;
        lastRow = yl;
      }
    };
    for (X = 0; X < HW; X += hs) {
      col = X / HI_Q | 0;
      const lx = ((X + hs * 0.5) / HI_Q - CX) / f;
      ax = fx + rx * lx; ay = fy + ry * lx;
      // Where the ray enters each element (a wall face), and crosses a ridge or an apex.
      let nEv = 0, inside = false;
      for (let m = colStart[col], m1 = colStart[col + 1]; m < m1 && nEv < 254; m++) {
        const pk = colList[m], st = act[pk >>> 16], el = st.s.elems[pk & 0xffff];
        if (!enterElem(el, camX - st.ox, camY - st.oy, ax, ay)) continue;
        if (ray.t <= t00) inside = true;
        else if (ray.t < nearMax) { evD[nEv] = ray.t; evK[nEv] = pk; evT[nEv] = 0; evNx[nEv] = ray.nx; evNy[nEv] = ray.ny; evFu[nEv] = ray.fu; evFh[nEv] = ray.fh; nEv++; }
        if (ray.peak === ray.peak && ray.peak > t00 && ray.peak < nearMax) { evD[nEv] = ray.peak; evK[nEv] = pk; evT[nEv] = 1; nEv++; }
      }
      if (!nEv && !inside) continue;
      for (let i = 1; i < nEv; i++) {
        const dv = evD[i], kv = evK[i], tv = evT[i], nx = evNx[i], ny = evNy[i], fu = evFu[i], fh = evFh[i];
        let q = i - 1;
        while (q >= 0 && evD[q] > dv) { evD[q + 1] = evD[q]; evK[q + 1] = evK[q]; evT[q + 1] = evT[q]; evNx[q + 1] = evNx[q]; evNy[q + 1] = evNy[q]; evFu[q + 1] = evFu[q]; evFh[q + 1] = evFh[q]; q--; }
        evD[q + 1] = dv; evK[q + 1] = kv; evT[q + 1] = tv; evNx[q + 1] = nx; evNy[q + 1] = ny; evFu[q + 1] = fu; evFh[q + 1] = fh;
      }
      const mc = Math.min(VW - step, (col / step | 0) * step);
      gb = mc * KM; gn = gN[mc]; ge = gEnd[mc]; j = -1;
      ytop = HH; fTop = HH; nP = 0; lastRow = VH + 1; lastUp = HH;
      ghostCol = gD > 0 && Math.abs(X + 0.5 - gX) < gRX * 1.27 + 1;
      if (chk) {
        hiRows.fill(0);
        frontRows.fill(0);
        if (ghostCol) {
          ghostRows.fill(0);
          const y0 = Math.max(0, Math.floor(gY - gRY * 1.27));
          const y1 = Math.min(HH, Math.ceil(gY + gRY * 1.27));
          for (let row = y0; row < y1; row++) if (ghostAt(X, row)) ghostRows[row >>> 5] |= 1 << (row & 31);
        }
      }
      if (inside) {
        // The ray starts inside a footprint (the camera stands in a wall or house): its cut is a face toward the camera, not its roof colour down to the ground.
        const yi = probe(t00);
        if (sS >= 0) {
          const l = Math.hypot(ax, ay);
          evK[255] = sS << 16 | sE; evT[255] = 0; evNx[255] = -ax / l; evNy[255] = -ay / l; evFu[255] = lx * t00; evFh[255] = 1e3;
          paint(t00, yi, 255);
        }
      }
      let t = inside ? t00 : evD[0], tPrev = t, ei = 0, hid = 0, ks = 1.2;
      for (let guard = 0; guard < 3000; guard++) {
        this.hiSteps++;
        // Events up to here: an entry is drawn just inside its face, a ridge on it.
        while (ei < nEv && evD[ei] <= t) {
          const te = evT[ei] === 0 ? evD[ei] + 0.02 : evD[ei], yi = probe(te);
          if (sS >= 0) paint(te, yi, ei);
          if (te > tPrev) tPrev = te;
          ei++;
        }
        if (ytop <= 0) break;
        const yi = probe(t);
        if (sS < 0) {
          // Short of a sample already drawn (the loop starts on the first face's plane, which can round to
          // just outside the footprint while its entry sample, drawn a little inside, hit): step past it.
          // Ending the column here left a wall's walk and far parapet undrawn in every other column, the
          // ground showing through in stripes (2026-12-16).
          if (t < tPrev) { t = tPrev + 0.004; continue; }
          // A street or a yard: on to the next element.
          if (ei >= nEv) break;
          t = evD[ei];
          continue;
        }
        // A rise of more than a couple of rows between samples: halve the step (merlons, a cone's flank).
        // (A part hanging over open ground hides nothing below it: its samples go by its own last row.)
        const upHere = act[sS].s.elems[sE].z0 > 0;
        const cur = upHere ? lastUp : t < tF ? fTop : ytop;   // (lastUp in the faint strip by the lens too: fTop is never set by them, and every step looked like a cliff)
        if (yi < cur - 3 && t - tPrev > 0.004) { ks *= 0.5; t = tPrev + (t - tPrev) * 0.5; continue; }
        const was = cur, ysUp = pYs, footUp = pFoot;
        paint(t, yi, -1);
        tPrev = t;
        // Nothing farther along can rise above what is drawn: done with this column.
        if (ytop <= 0 || ytop / HI_Q <= hy + f * (ch + drop(c, t) - topRel) / t || t > nearMax) break;
        // About a hi-res row of ground per step; hidden stretches stride on.
        let base = t / (Math.max(2, Math.abs(pYs - hy)) * HI_Q);
        // Under a part overhead whose top is off the screen: only its underside shows, so step by that, or stride
        // on where that is off the screen too (its top's row, thousands above, made steps of a hair: a stall under the Starforge's gate).
        if (upHere && ysUp < 0 && (pYs === ysUp || pYs < 0)) base = footUp <= 0 ? 0.25 : t / (Math.max(2, Math.abs(footUp - hy)) * HI_Q);
        if (yi >= was && !upHere) {
          // Hidden: no point of this element (its tallest, merlons included) can show above the drawn
          // top before depth tUp (the curve's drop only grows with depth), nor any other before the next entry.
          const el = act[sS].s.elems[sE], yT = was / HI_Q;
          const tUp = yT > hy + 0.5 ? f * (ch + drop(c, t) - (el.base - h0) * vz - el.h - el.rh - 0.9) / (yT - hy) : Infinity;
          const tn = Math.min(ei < nEv ? evD[ei] : Infinity, t < tF ? tF : Infinity), to = tUp < tn ? tUp : tn;   // hidden behind the faint layer: not past tF
          hid = hid ? hid * 1.8 : base * 2;
          if (to === Infinity) break;
          t = tUp > t + 0.004 ? Math.max(t + 0.004, to) : t + Math.max(0.004, Math.min(0.25, hid));
          if (t - tPrev > base * 2) tPrev = t - base * 2;   // refine only near where it emerges
          continue;
        }
        hid = 0;
        // Steer the step toward about one and a half hi-res rows per sample (a roof facing the camera climbs faster than the ground).
        const rows = was - yi;
        ks *= rows < 1 ? 1.4 : rows > 2 ? 0.7 : 1;
        ks = ks < 0.1 ? 0.1 : ks > 3 ? 3 : ks;
        t += Math.max(0.004, Math.min(0.25, base * ks));
      }
      spN[X] = nP;
      for (let kk = 1; kk < hs; kk++) { spN[X + kk] = nP; spT.copyWithin((X + kk) * SPM, X * SPM, X * SPM + nP); spY.copyWithin((X + kk) * SPM, X * SPM, X * SPM + nP); }
    }
    // Just past a silhouette the march (a column or three wide) stood a structure where no hi-res ray
    // met one: those pixels take the ground or sky beside them in the row, never the march's flat fill.
    const sMask = this.sMask;
    for (let y = 0; y < VH; y++) {
      const ro = y * VW;
      for (let x = 0; x < VW; x++) {
        if (!sMask[ro + x]) continue;
        for (let dy = 0; dy < HI_Q; dy++) for (let dx = 0; dx < HI_Q; dx++) {
          const Y = y * HI_Q + dy, X = x * HI_Q + dx, o = Y * HW + X;
          if (hiPx[o] || frontPx[o]) continue;
          // The nearer side first (the sub-pixel's own half), up to a few columns away.
          let cc = px[ro + x];
          for (let r = 1; r <= 6; r++) {
            const a = dx < HI_Q / 2 ? x - r : x + r, b = dx < HI_Q / 2 ? x + r : x - r;
            if (a >= 0 && a < VW && !sMask[ro + a]) { cc = px[ro + a]; break; }
            if (b >= 0 && b < VW && !sMask[ro + b]) { cc = px[ro + b]; break; }
          }
          hiPx[o] = cc;
          if (X < hbx.x0) hbx.x0 = X; if (X >= hbx.x1) hbx.x1 = X + 1; if (Y < hbx.y0) hbx.y0 = Y; if (Y >= hbx.y1) hbx.y1 = Y + 1;
        }
      }
    }
  }

  /**
   * Towns and castles drawn as blocks this frame: on the chart's face, wholly inside the chart and in
   * front of the near field's end (the World draws the rest as far impostors). Fills this.voxel.
   */
  private activeStructs(chart: Chart, structMode: number, nearMax: number) {
    const act = this.act;
    act.length = 0;
    this.voxel.clear();
    if (structMode < 2) return act;
    for (const cs of chart.structs ?? []) {
      const e = cs.s.ext + 0.5;
      if (cs.ox - e < 2 || cs.oy - e < 2 || cs.ox + e > WIN - 3 || cs.oy + e > WIN - 3) continue;
      // The farthest corner of its raster in front of the near field's end; anything wholly behind the camera skipped.
      let dMax = -Infinity, dMin = Infinity;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const dd = this.toCam(cs.ox + sx * e, cs.oy + sy * e).d;
        if (dd > dMax) dMax = dd;
        if (dd < dMin) dMin = dd;
      }
      if (dMax > nearMax - 1 || dMax < 0) continue;
      act.push(cs);
      this.voxel.add(cs.s.id);
    }
    return act;
  }

  /** Per screen column, the elements whose footprint its ray may cross (from each element's bounding circle). */
  private bucketColumns(c: Cam, step: number) {
    const act = this.act, start = this.colStart;
    start.fill(0);
    const ranges: number[] = [];
    for (let a = 0; a < act.length; a++) {
      const st = act[a];
      st.s.elems.forEach((el, k) => {
        const cc = this.toCam(st.ox + el.cx, st.oy + el.cy), b = el.bound + 0.1;
        let x0 = 0, x1 = VW - 1;
        if (cc.d - b > 0.5) {
          const l0 = cc.lat - b, l1 = cc.lat + b;
          x0 = Math.floor(CX + c.f * Math.min(l0 / (cc.d - b), l0 / (cc.d + b)));
          x1 = Math.ceil(CX + c.f * Math.max(l1 / (cc.d - b), l1 / (cc.d + b)));
        } else if (cc.d + b < 0) return;
        if (x1 < 0 || x0 >= VW) return;
        x0 = Math.max(0, x0); x1 = Math.min(VW - 1, x1);
        ranges.push(a << 16 | k, x0, x1);
      });
    }
    // Count per marched column, then fill.
    for (let r = 0; r < ranges.length; r += 3) for (let sx = Math.floor(ranges[r + 1] / step) * step; sx <= ranges[r + 2]; sx += step) start[sx + 1]++;
    for (let sx = 0; sx < VW; sx++) start[sx + 1] += start[sx];
    const n = start[VW];
    if (this.colList.length < n) this.colList = new Int32Array(n * 2);
    const fill = new Int32Array(VW);
    for (let r = 0; r < ranges.length; r += 3) for (let sx = Math.floor(ranges[r + 1] / step) * step; sx <= ranges[r + 2]; sx += step) this.colList[start[sx] + fill[sx]++] = ranges[r];
  }

  /**
   * Adaptive quality marches every 2nd or 3rd column and repeated each one across the skipped
   * columns, which turned mountainsides into blocks two or three pixels wide (2026-12-12). Below the
   * silhouette, a skipped pixel between two similar marched ones takes the blend of the two; across an
   * edge (a ridge, a trail's border, a crown) the repeat stays, so edges stay crisp.
   */
  private blendColumns(step: number) {
    const px = this.px, top = this.top;
    for (let x0 = 0; x0 + step < VW; x0 += step) {
      const x1 = x0 + step;
      let y = top[x0] > top[x1] ? top[x0] : top[x1];
      for (let kk = 1; kk < step; kk++) if (top[x0 + kk] > y) y = top[x0 + kk];
      for (let o = y * VW; y < VH; y++, o += VW) {
        const a = px[o + x0], b = px[o + x1];
        if (a === b) continue;
        const ar = a & 255, ag = a >>> 8 & 255, ab = a >>> 16 & 255, br = b & 255, bg = b >>> 8 & 255, bb = b >>> 16 & 255;
        const dr = br - ar, dg = bg - ag, db = bb - ab;
        if ((dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db) > 60) {
          // Todd 2026-12-13 ("they're all pixelated in the back"): across an edge (a pink stand beside a
          // green one, a lit crown beside a shaded one) the skipped columns take one side or the other by
          // an ordered dither, so the edge steps across them in the two colours themselves (pixel art,
          // no smeared in-between) instead of every edge being a block two or three pixels wide.
          for (let kk = 1, bq = (y & 3) << 2; kk < step; kk++) px[o + x0 + kk] = kk * 16 > (BAYER4[bq + ((x0 + kk) & 3)] + 0.5) * step ? b : a;
          continue;
        }
        for (let kk = 1; kk < step; kk++) {
          const u = kk / step;
          px[o + x0 + kk] = (255 << 24 | (ab + db * u + 0.5 | 0) << 16 | (ag + dg * u + 0.5 | 0) << 8 | (ar + dr * u + 0.5 | 0)) >>> 0;
        }
      }
    }
  }

  /**
   * Smooth the skyline between columns that were not marched on their own (adaptive quality draws
   * every 2nd or 3rd column; at full quality odd columns borrow the far field from the left): the
   * silhouette top is interpolated between the marched neighbours instead of repeating as blocks.
   */
  private smoothSkyline(step: number, transparentSky = false) {
    const px = this.px, emit = this.emit, top = this.top, nearTop = this.nearTop, sky = this.skyRow;
    const fill = (x: number, from: number, tgt: number, src: number, ceil: number) => {
      if (tgt < from) for (let row = Math.max(0, tgt); row < from; row++) { px[row * VW + x] = px[row * VW + src]; emit[row * VW + x] = emit[row * VW + src]; }
      else for (let row = from, end = Math.min(tgt, ceil); row < end; row++) { px[row * VW + x] = transparentSky ? 0 : sky[row]; emit[row * VW + x] = 0; }
    };
    if (step === 1) {
      for (let x = 1; x < VW - 1; x += 2) {
        const a = top[x - 1], b = top[x + 1];
        if (a >= nearTop[x]) continue;             // the near field already sets this column's top
        const tgt = Math.round((a + b) / 2);
        fill(x, a, tgt, x + 1, nearTop[x]);
        top[x] = Math.min(nearTop[x], tgt);
      }
    } else {
      for (let x0 = 0; x0 < VW; x0 += step) {
        const x1 = Math.min(VW - 1, x0 + step), a = top[x0], b = x0 + step < VW ? top[x0 + step] : a;
        for (let kk = 1; kk < step && x0 + kk < VW; kk++) {
          const x = x0 + kk;
          nearTop[x] = Math.min(nearTop[x0], nearTop[x1]);
          const tgt = a === b ? a : Math.round(a + (b - a) * kk / step);
          if (tgt !== a) fill(x, a, tgt, x1, VH);
          top[x] = tgt;
        }
      }
    }
    // Despeckle the far silhouette (t382u): a ridge sampled along each column independently still
    // leaves one- to three-column spikes and notches. A 7-wide median removes those and a 1-2-1 blur
    // turns the stairs into slopes. Only where the far field sets the top; the near field is exact.
    const tgt = despeckle(top, nearTop, this.med);
    for (let x = 0; x < VW; x++) {
      const t = top[x], tg = tgt[x];
      if (tg === t) continue;
      if (tg < t) {
        const src = x === 0 ? 1 : x === VW - 1 ? VW - 2 : top[x - 1] <= top[x + 1] ? x - 1 : x + 1;
        for (let row = Math.max(0, tg); row < t; row++) { px[row * VW + x] = px[row * VW + src]; emit[row * VW + x] = emit[row * VW + src]; }
      } else for (let row = t; row < tg; row++) { px[row * VW + x] = transparentSky ? 0 : sky[row]; emit[row * VW + x] = 0; }
    }
  }

  /**
   * The ground point under a screen pixel (camera depth, lateral offset, chart coordinates), or null
   * for sky. Uses the flat-ground row inversion, which is close enough for steering taps.
   */
  pick(x: number, y: number) {
    const inp = this.input;
    if (!inp) return null;
    const c = inp.cam;
    let d = depthOfRow(c, y);
    if (!Number.isFinite(d) || d > inp.far) return null;
    // Refine for curvature: walk out until the curved ground reaches this row.
    for (let i = 0; i < 24; i++) {
      const yy = c.hy + c.f * (c.h + drop(c, d)) / d;
      if (Math.abs(yy - y) < 0.5) break;
      d *= yy > y ? 1.04 : 0.98;
    }
    const lat = (x - CX) / c.f * d;
    return { d, lat, ...this.toChart(d, lat) };
  }
}
