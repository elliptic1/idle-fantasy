// Chunk cache + a 96x96 local tangent chart around the party (design §2.4).
// Chart cells are tile steps of the anchor face, so away from face edges the chart is an exact
// 1:1 copy of face tiles; across an edge, cells are nearest-sampled through the 3D position.
import { BLOCKED, CHUNK, chunkKey, generateChunk, terrain, Tile, WATER, type Chunk, type Poi } from './gen';
import { ihash } from './noise';
import { crowdAt, layoutProps, Prop } from './flora';
import { CLIMB, G1 } from './slopes';
import { dot, fromFace, N, RADIUS, sub, tileOf, scale, type V3 } from './sphere';

export const WIN = 96;
const HALF = WIN / 2 + 0.5;
const RECENTER = 16;
const CACHE_MAX = 64;

export interface ChartPoi extends Poi { cx: number; cy: number }

export class Chart {
  readonly tiles = new Uint8Array(WIN * WIN);
  readonly biome = new Uint8Array(WIN * WIN);
  readonly palA = new Uint8Array(WIN * WIN);
  readonly palB = new Uint8Array(WIN * WIN);
  readonly mix = new Uint8Array(WIN * WIN);
  readonly tid = new Uint32Array(WIN * WIN);
  /** Clustered props per cell (flora.ts Prop), laid out once per rebuild. */
  readonly props = new Uint8Array(WIN * WIN);
  /** Tree size class per cell (trees.ts TreeSize), laid out with the props. */
  readonly tsize = new Uint8Array(WIN * WIN);
  private readonly cFace = new Uint8Array(WIN * WIN);
  readonly cI = new Int32Array(WIN * WIN);
  readonly cJ = new Int32Array(WIN * WIN);
  /** Altitude × 4 per cell (design §2.5.2). */
  readonly alt = new Uint8Array(WIN * WIN);
  /**
   * Pass 6: the trail as drawn and preferred, 0..255 per cell. A trail's tiles can spread into broad
   * patches at hairpins and crests; this keeps a path about two tiles wide along their centre line
   * (thinned skeleton 255, its four neighbours on the trail PATH_SIDE), so it reads as a winding path.
   */
  readonly path = new Uint8Array(WIN * WIN);
  /** Hillshade per cell (−32..32), lit from the chart's upper left (design §2.5.2). */
  readonly shade = new Int8Array(WIN * WIN);
  pois: ChartPoi[] = [];
  anchor: V3 = [0, 0, 1];
  face = 4; ai = 0; aj = 0;
  /** Tangent vectors (in tiles) of one step in i and in j at the anchor. */
  ex: V3 = [1, 0, 0]; ey: V3 = [0, 1, 0];
  private g00 = 1; private g01 = 0; private g11 = 1; private det = 1;
  private cache = new Map<string, Chunk>();
  private built = false;

  constructor(readonly seed: number) {}

  chunk(face: number, cx: number, cy: number) {
    const key = chunkKey(face, cx, cy);
    let c = this.cache.get(key);
    if (c) {
      this.cache.delete(key);
      this.cache.set(key, c);
      return c;
    }
    c = generateChunk(this.seed, face, cx, cy);
    this.cache.set(key, c);
    while (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    return c;
  }

  get cached() { return this.cache.size; }

  /** Places in every cached chunk (the chart keeps ~64 chunks warm around the party): for the horizon. */
  cachedPois(): Poi[] {
    const out: Poi[] = [];
    for (const c of this.cache.values()) for (const q of c.pois) out.push(q);
    return out;
  }

  /** Tile and palette under p straight from the chunk cache (no chart; used by the offline walk). */
  globalTile(p: V3) {
    const t = tileOf(p);
    const c = this.chunk(t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
    const k = (t.j - c.cy * CHUNK) * CHUNK + (t.i - c.cx * CHUNK);
    return { tile: c.tiles[k], palette: c.biome[k], chunk: c };
  }

  /** Recentre when needed and warm the cache (at most one new chunk per call). */
  update(p: V3) {
    const c = this.built ? this.toChart(p) : null;
    if (!c || Math.abs(c.x - HALF) > RECENTER || Math.abs(c.y - HALF) > RECENTER) { this.rebuild(p); return; }
    const t = tileOf(p);
    const cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK);
    for (let r = 1; r <= 2; r++) {
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const x = cx + i, y = cy + j;
          if (x < 0 || y < 0 || x >= N / CHUNK || y >= N / CHUNK) continue;
          if (!this.cache.has(chunkKey(t.face, x, y))) { this.chunk(t.face, x, y); return; }
        }
      }
    }
  }

  rebuild(p: V3) {
    const t = tileOf(p);
    this.face = t.face; this.ai = t.i; this.aj = t.j;
    this.anchor = fromFace(t.face, t.i + 0.5, t.j + 0.5);
    this.ex = scale(sub(fromFace(t.face, t.i + 1, t.j + 0.5), fromFace(t.face, t.i, t.j + 0.5)), RADIUS);
    this.ey = scale(sub(fromFace(t.face, t.i + 0.5, t.j + 1), fromFace(t.face, t.i + 0.5, t.j)), RADIUS);
    this.g00 = dot(this.ex, this.ex); this.g01 = dot(this.ex, this.ey); this.g11 = dot(this.ey, this.ey);
    this.det = this.g00 * this.g11 - this.g01 * this.g01;
    this.built = true;
    // Chunks touched by this rebuild, keyed numerically (avoids a string key per cell).
    const local = new Map<number, Chunk>();
    const pois: ChartPoi[] = [];
    const get = (face: number, cx: number, cy: number) => {
      const key = (face * 256 + cx) * 256 + cy;
      let c = local.get(key);
      if (!c) {
        c = this.chunk(face, cx, cy);
        local.set(key, c);
        for (const q of c.pois) {
          const cc = this.toChart(q.p);
          if (cc && cc.x >= 0 && cc.y >= 0 && cc.x < WIN && cc.y < WIN) pois.push({ ...q, cx: cc.x, cy: cc.y });
        }
      }
      return c;
    };
    const seedFace = this.seed ^ Math.imul(this.face + 1, 0x9e3779b1);
    for (let cj = 0; cj < WIN; cj++) {
      for (let ci = 0; ci < WIN; ci++) {
        let face = this.face;
        let i = this.ai + ci - WIN / 2, j = this.aj + cj - WIN / 2;
        let fs = seedFace;
        if (i < 0 || j < 0 || i >= N || j >= N) {
          const q = tileOf(this.fromChart(ci + 0.5, cj + 0.5));
          face = q.face; i = q.i; j = q.j;
          fs = this.seed ^ Math.imul(face + 1, 0x9e3779b1);
        }
        const c = get(face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
        const s = (j - c.cy * CHUNK) * CHUNK + (i - c.cx * CHUNK);
        const d = cj * WIN + ci;
        this.tiles[d] = c.tiles[s];
        this.biome[d] = c.biome[s];
        this.palA[d] = c.palA[s];
        this.palB[d] = c.palB[s];
        this.mix[d] = c.mix[s];
        this.alt[d] = c.alt[s];
        this.tid[d] = ihash(fs, i, j);
        this.cFace[d] = face; this.cI[d] = i; this.cJ[d] = j;
      }
    }
    this.pois = pois;
    layoutProps({ seed: this.seed, w: WIN, h: WIN, tiles: this.tiles, face: this.cFace, i: this.cI, j: this.cJ, palA: this.palA, palB: this.palB, mix: this.mix, tid: this.tid }, this.props, this.tsize);
    const alt = this.alt, shade = this.shade, props = this.props, tiles = this.tiles, tid = this.tid;
    for (let y = 0; y < WIN; y++) for (let x = 0; x < WIN; x++) {
      const k = y * WIN + x;
      const dx = alt[x < WIN - 1 ? k + 1 : k] - alt[x > 0 ? k - 1 : k];
      const dy = alt[y < WIN - 1 ? k + WIN : k] - alt[y > 0 ? k - WIN : k];
      shade[k] = Math.max(-32, Math.min(32, Math.round(-(dx + dy) * 0.9)));
      // Boulders and outcrops on climbable mountainsides (slopes.ts): a steep walkable cell sometimes
      // carries a rock, so the slope reads as rough ground (not up in the snow: no scattered cubes).
      const grade = Math.hypot(dx, dy) / 8;
      if (!props[k] && CLIMB[tiles[k]] && tiles[k] !== Tile.Snow && grade > G1 && grade < 3 && tid[k] % 7 === 0) props[k] = Prop.Rock;
    }
    trailPath(tiles, this.path);
  }

  /** Chart coordinates of a surface point (cell (ci, cj) covers [ci, ci+1) x [cj, cj+1)). */
  toChart(p: V3) {
    const k = dot(p, this.anchor);
    if (k <= 0.5) return null;
    const d: V3 = [(p[0] / k - this.anchor[0]) * RADIUS, (p[1] / k - this.anchor[1]) * RADIUS, (p[2] / k - this.anchor[2]) * RADIUS];
    const v = this.dir(d);
    return { x: HALF + v.x, y: HALF + v.y };
  }

  /** Chart-space components of a tangent vector given in tiles. */
  dir(t: V3) {
    const a = dot(t, this.ex), b = dot(t, this.ey);
    return { x: (a * this.g11 - b * this.g01) / this.det, y: (b * this.g00 - a * this.g01) / this.det };
  }

  fromChart(x: number, y: number): V3 {
    const u = x - HALF, v = y - HALF;
    const q: V3 = [
      this.anchor[0] + (this.ex[0] * u + this.ey[0] * v) / RADIUS,
      this.anchor[1] + (this.ex[1] * u + this.ey[1] * v) / RADIUS,
      this.anchor[2] + (this.ex[2] * u + this.ey[2] * v) / RADIUS,
    ];
    const l = Math.hypot(q[0], q[1], q[2]);
    return [q[0] / l, q[1] / l, q[2] / l];
  }

  /** Tile type under a surface point (falls back to the pure generator outside the chart). */
  tileAt(p: V3): number {
    const c = this.toChart(p);
    if (c) {
      const x = Math.floor(c.x), y = Math.floor(c.y);
      if (x >= 0 && y >= 0 && x < WIN && y < WIN) return this.tiles[y * WIN + x];
    }
    return terrain(this.seed, p);
  }

  /** Biome palette under a surface point (chart only; 0 outside). */
  paletteAt(p: V3): number {
    const c = this.toChart(p);
    if (c) {
      const x = Math.floor(c.x), y = Math.floor(c.y);
      if (x >= 0 && y >= 0 && x < WIN && y < WIN) return this.biome[y * WIN + x];
    }
    return 0;
  }

  /** Palette blend under a surface point: { a, b, t } (t toward b), or null outside the chart. */
  blendAt(p: V3) {
    const c = this.toChart(p);
    if (!c) return null;
    const x = Math.floor(c.x), y = Math.floor(c.y);
    if (x < 0 || y < 0 || x >= WIN || y >= WIN) return null;
    const k = y * WIN + x;
    return { a: this.palA[k], b: this.palB[k], t: this.mix[k] / 255 };
  }

  /** Altitude (0..ALT_MAX) under a surface point, or -1 outside the chart. */
  altAt(p: V3) {
    const c = this.toChart(p);
    if (!c) return -1;
    const x = Math.floor(c.x), y = Math.floor(c.y);
    if (x < 0 || y < 0 || x >= WIN || y >= WIN) return -1;
    return this.alt[y * WIN + x] / 4;
  }

  /** Share of water/river/marsh cells, of marsh alone and of snow, in a (2r+1)² box around p. */
  wetness(p: V3, r = 6) {
    const c = this.toChart(p);
    if (!c) return { wet: 0, marsh: 0, snow: 0 };
    const x0 = Math.floor(c.x), y0 = Math.floor(c.y);
    let n = 0, wet = 0, marsh = 0, snow = 0;
    for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) {
      if (x < 0 || y < 0 || x >= WIN || y >= WIN) continue;
      const t = this.tiles[y * WIN + x];
      n++;
      if (t === Tile.Snow) snow++;
      else if (t === Tile.Marsh) { marsh++; wet++; } else if (WATER[t] || t === Tile.River || t === Tile.Ford) wet++;
    }
    return n ? { wet: wet / n, marsh: marsh / n, snow: snow / n } : { wet: 0, marsh: 0, snow: 0 };
  }

  /** Props (trees, rocks, reeds...) within r tiles of p: 0 in a clearing (encounters prefer those). */
  crowd(p: V3, r = 3) {
    const c = this.toChart(p);
    return c ? crowdAt(this.props, WIN, WIN, c.x, c.y, r) : 0;
  }

  blocked(p: V3) { return BLOCKED[this.tileAt(p)] === 1; }
  water(p: V3) { return WATER[this.tileAt(p)] === 1; }
}

/** Weight of a trail cell beside the path's centre line (path, 0..255). */
export const PATH_SIDE = 140;
const thin = new Uint8Array(WIN * WIN), drop: number[] = [];
/**
 * The drawn path of the trails in a chart (Chart.path): Zhang-Suen thinning of the Road cells to a
 * one-cell centre line, then its 4-neighbours on the trail at PATH_SIDE. A few passes over 96x96 cells
 * on each chart rebuild (not per frame).
 */
export function trailPath(tiles: Uint8Array, out: Uint8Array) {
  const W = WIN;
  for (let k = 0; k < W * W; k++) thin[k] = tiles[k] === Tile.Road ? 1 : 0;
  for (let it = 0; it < 24; it++) {
    let changed = false;
    for (let pass = 0; pass < 2; pass++) {
      drop.length = 0;
      for (let y = 1; y < W - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = y * W + x;
        if (!thin[k]) continue;
        const p2 = thin[k - W], p3 = thin[k - W + 1], p4 = thin[k + 1], p5 = thin[k + W + 1];
        const p6 = thin[k + W], p7 = thin[k + W - 1], p8 = thin[k - 1], p9 = thin[k - W - 1];
        const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (b < 2 || b > 6) continue;
        const a = (!p2 && p3 ? 1 : 0) + (!p3 && p4 ? 1 : 0) + (!p4 && p5 ? 1 : 0) + (!p5 && p6 ? 1 : 0)
          + (!p6 && p7 ? 1 : 0) + (!p7 && p8 ? 1 : 0) + (!p8 && p9 ? 1 : 0) + (!p9 && p2 ? 1 : 0);
        if (a !== 1) continue;
        if (pass === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)) continue;
        drop.push(k);
      }
      for (const k of drop) thin[k] = 0;
      if (drop.length) changed = true;
    }
    if (!changed) break;
  }
  out.fill(0);
  for (let k = 0; k < W * W; k++) {
    if (!thin[k]) continue;
    out[k] = 255;
    for (const j of [k - 1, k + 1, k - W, k + W]) if (j >= 0 && j < W * W && tiles[j] === Tile.Road && out[j] < PATH_SIDE) out[j] = PATH_SIDE;
  }
}
