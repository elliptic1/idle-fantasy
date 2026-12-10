// Globe fog of war (2026-12-10): the World Map's cloud layer. Clouds cover every region the party has
// not been to (explore.ts keeps the visited-region bitset in the save); over open sea they break up so
// the water and the odd island show through; tall peaks poke out above them; and at the far side of
// the world a red glow beats through them (the Starforge, the final dungeon at the antipode, places.ts).
//
// The mask is a small cube-map (FOG_M cells per face edge, a few thousand tiles each), rebuilt only when
// the visited set changes and blurred for a soft edge; the renderer samples it bilinearly and breaks
// the edge up with world-locked cloud noise. Pure: no DOM.
import { planet, REGION_COUNT } from './gen';
import { faceCoords, faceOf, fromFace, N, type V3 } from './sphere';

/** Mask cells per cube-face edge (~8,500 tiles each: a region is about five across). */
export const FOG_M = 96;
const CELLS = 6 * FOG_M * FOG_M;

/** Seeded per-cell facts that never change: the region under the cell and whether it is sea. */
interface Base { region: Uint16Array; sea: Uint8Array }
const bases = new Map<number, Base>();

/**
 * The region nearest each cell centre. Regions lie on a Fibonacci sphere ordered by their y, so only a
 * window of indices around the cell's y can be nearest (plus the home region, which was moved onto the
 * spawn). Unwarped: the borders are a few thousand tiles off gen.ts regionAt, which the soft cloud
 * edge hides (and stamped clearings around where the party has walked make up for).
 */
function base(seed: number): Base {
  let b = bases.get(seed);
  if (b) return b;
  const pl = planet(seed), regs = pl.regions;
  let home = 0;
  for (const r of regs) if (r.p === pl.spawn || (r.p[0] === pl.spawn[0] && r.p[1] === pl.spawn[1] && r.p[2] === pl.spawn[2])) home = r.id;
  const region = new Uint16Array(CELLS), sea = new Uint8Array(CELLS);
  const W = 110;
  for (let f = 0, o = 0; f < 6; f++) for (let j = 0; j < FOG_M; j++) for (let i = 0; i < FOG_M; i++, o++) {
    const p = fromFace(f, (i + 0.5) / FOG_M * N, (j + 0.5) / FOG_M * N);
    const c = Math.round((1 - p[1]) * REGION_COUNT / 2 - 0.5);
    let best = home, bd = p[0] * regs[home].p[0] + p[1] * regs[home].p[1] + p[2] * regs[home].p[2];
    for (let k = Math.max(0, c - W); k <= Math.min(REGION_COUNT - 1, c + W); k++) {
      const q = regs[k].p, d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      if (d > bd) { bd = d; best = k; }
    }
    region[o] = best;
    sea[o] = regs[best].sea ? 1 : 0;
  }
  b = { region, sea };
  if (bases.size > 2) bases.clear();
  bases.set(seed, b);
  return b;
}

const idx = (f: number, i: number, j: number) => (f * FOG_M + j) * FOG_M + i;
const cellOf = (p: V3) => {
  const f = faceOf(p), fc = faceCoords(p, f);
  return { f, i: Math.min(FOG_M - 1, Math.max(0, Math.floor(fc.a / N * FOG_M))), j: Math.min(FOG_M - 1, Math.max(0, Math.floor(fc.b / N * FOG_M))) };
};

/** Box blur within each face (edges clamp), `passes` times. */
function blur(a: Float32Array, passes: number) {
  const t = new Float32Array(a.length);
  for (let n = 0; n < passes; n++) {
    for (let f = 0; f < 6; f++) for (let j = 0; j < FOG_M; j++) for (let i = 0; i < FOG_M; i++) {
      const l = Math.max(0, i - 1), r = Math.min(FOG_M - 1, i + 1);
      t[idx(f, i, j)] = (a[idx(f, l, j)] + a[idx(f, i, j)] + a[idx(f, r, j)]) / 3;
    }
    for (let f = 0; f < 6; f++) for (let j = 0; j < FOG_M; j++) for (let i = 0; i < FOG_M; i++) {
      const d = Math.max(0, j - 1), u = Math.min(FOG_M - 1, j + 1);
      a[idx(f, i, j)] = (t[idx(f, i, d)] + t[idx(f, i, j)] + t[idx(f, i, u)]) / 3;
    }
  }
}

export class CloudFog {
  /** 0 clear (visited) … 1 cloud, per cell, blurred. */
  readonly cover = new Float32Array(CELLS);
  /** 0 land … 1 sea, per cell, blurred (open sea is only partly cloudy). */
  readonly sea = new Float32Array(CELLS);
  /** What the mask was last built from (the renderer keys its pixel cache on it). */
  key = '';
  private readonly base: Base;

  constructor(readonly seed: number) {
    this.base = base(seed);
    for (let o = 0; o < CELLS; o++) this.sea[o] = this.base.sea[o];
    blur(this.sea, 2);
    this.cover.fill(1);
  }

  /**
   * Rebuild the mask when what the party has seen changes: clear over visited regions, and in a
   * small clearing around each point in `clear` (where it stands, its trail, the places it has been).
   */
  update(seen: (region: number) => boolean, version: string, clear: readonly V3[]) {
    if (version === this.key) return false;
    this.key = version;
    const cov = this.cover, reg = this.base.region;
    const memo = new Map<number, boolean>();
    for (let o = 0; o < CELLS; o++) {
      const r = reg[o];
      let s = memo.get(r);
      if (s === undefined) { s = seen(r); memo.set(r, s); }
      cov[o] = s ? 0 : 1;
    }
    for (const p of clear) {
      const c = cellOf(p);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = c.i + di, j = c.j + dj;
        if (i >= 0 && j >= 0 && i < FOG_M && j < FOG_M) cov[idx(c.f, i, j)] = 0;
      }
    }
    blur(cov, 2);
    return true;
  }

  /** Cloud cover (0..1) and sea share (0..1) at face coordinates (a, b in 0..N), bilinear. */
  sample(f: number, a: number, b: number, out: { cover: number; sea: number }) {
    const u = Math.min(FOG_M - 1, Math.max(0, a / N * FOG_M - 0.5)), v = Math.min(FOG_M - 1, Math.max(0, b / N * FOG_M - 0.5));
    const i0 = Math.floor(u), j0 = Math.floor(v), i1 = Math.min(FOG_M - 1, i0 + 1), j1 = Math.min(FOG_M - 1, j0 + 1);
    const tu = u - i0, tv = v - j0;
    const o00 = idx(f, i0, j0), o10 = idx(f, i1, j0), o01 = idx(f, i0, j1), o11 = idx(f, i1, j1);
    const c = this.cover, s = this.sea;
    out.cover = (c[o00] * (1 - tu) + c[o10] * tu) * (1 - tv) + (c[o01] * (1 - tu) + c[o11] * tu) * tv;
    out.sea = (s[o00] * (1 - tu) + s[o10] * tu) * (1 - tv) + (s[o01] * (1 - tu) + s[o11] * tu) * tv;
    return out;
  }

  /** Cloud cover at a surface point (0 clear … 1 cloud). */
  coverAt(p: V3) {
    const f = faceOf(p), fc = faceCoords(p, f);
    return this.sample(f, fc.a, fc.b, { cover: 0, sea: 0 }).cover;
  }
}

const fogs = new Map<number, CloudFog>();
export function cloudFog(seed: number) {
  let f = fogs.get(seed);
  if (!f) { f = new CloudFog(seed); fogs.clear(); fogs.set(seed, f); }
  return f;
}

// ---- cloud noise: world-locked value noise, octaves added as the view zooms in ----------------

// Lattice values from a seeded permutation table (fast: table lookups, no multiplies).
const PERM = new Uint8Array(512), VAL = new Float32Array(256);
{
  let h = 0x9e3779b9;
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) VAL[i] = rnd();
}
const hash3 = (x: number, y: number, z: number) => VAL[PERM[PERM[PERM[x & 255] + (y & 255)] + (z & 255)]];

function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hash3(xi, yi, zi), b = hash3(xi + 1, yi, zi), c = hash3(xi, yi + 1, zi), d = hash3(xi + 1, yi + 1, zi);
  const e = hash3(xi, yi, zi + 1), f = hash3(xi + 1, yi, zi + 1), g = hash3(xi, yi + 1, zi + 1), h = hash3(xi + 1, yi + 1, zi + 1);
  const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (h - g) * fx;
  const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
  return y1 + (y2 - y1) * fz;
}

/** Base frequency of the cloud noise on the unit sphere: puffs ~a sixth of the globe's radius. */
const CLOUD_F0 = 5;
/** Octaves worth adding at a zoom (finer ones would be under a map pixel), 3..7. */
export const cloudOctaves = (zoom: number) => Math.max(3, Math.min(7, Math.floor(Math.log2(45 * zoom / CLOUD_F0)) + 1));

/** Cloud noise (0..1, mean ~0.5) at a unit-sphere point, with `oct` octaves. */
export function cloudNoise(p: V3, oct: number, seed = 0) {
  let s = 0, amp = 0.5, fr = CLOUD_F0, norm = 0;
  const o = (seed & 1023) * 1.37;
  for (let k = 0; k < oct; k++) {
    s += vnoise(p[0] * fr + o + k * 17.1, p[1] * fr - k * 9.3, p[2] * fr + k * 5.7) * amp;
    norm += amp; amp *= 0.5; fr *= 2.03;
  }
  return s / norm;
}

/**
 * How opaque the clouds are at a point: `cover` from the mask (0 visited … 1 not), `sea` the open-sea
 * share, `n` the cloud noise, `band` the terrain height band (globe-terrain.ts; peaks of 8+ rise
 * above the clouds). Unexplored land is nearly hidden (thin spots hint at what is below); unexplored
 * sea is broken cloud with clear gaps.
 */
export function cloudAlpha(cover: number, sea: number, n: number, band: number) {
  if (cover <= 0.001) return 0;
  // The edge of the known world: a soft, wispy front rather than the mask's blurred cells.
  const e = cover + (n - 0.5) * 0.7;
  const edge = e <= 0.3 ? 0 : e >= 0.75 ? 1 : (e - 0.3) / 0.45;
  if (edge <= 0) return 0;
  const land = Math.min(1, Math.max(0, 0.9 + (n - 0.5) * 0.9));
  const t = Math.min(1, Math.max(0, (n - 0.47) / 0.14));
  const water = t * t * (3 - 2 * t) * 0.94;
  let a = (land + (water - land) * sea) * edge * edge * (3 - 2 * edge);
  // Peaks above the cloud deck.
  if (band >= 11) a *= 0.03;
  else if (band === 10) a *= 0.3;
  else if (band === 9) a *= 0.8;
  return a;
}

/** The red glow's strength (0..1) at angular distance `cosA` (dot with the glow's centre): a hot core and a wide faint halo. */
export const GLOW_RADIUS = 0.07;
export const glowAt = (cosA: number) => {
  if (cosA < 0.9) return 0;
  const d2 = (1 - cosA) * 2;
  return Math.min(1, Math.exp(-d2 / (GLOW_RADIUS * GLOW_RADIUS)) + 0.3 * Math.exp(-d2 / (0.15 * 0.15)));
};
/** Heartbeat pulse (0.25..1): two beats, then a rest, every ~1.6 s. */
export function glowPulse(t: number) {
  const ph = (t % 1.6) / 1.6;
  const beat = (c: number) => Math.exp(-((ph - c) * (ph - c)) / 0.012);
  return 0.25 + 0.75 * Math.min(1, beat(0.1) + 0.7 * beat(0.3));
}
