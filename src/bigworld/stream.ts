// Chunk cache + a 160x160 local tangent chart around the party (design §2.4).
// Chart cells are tile steps of the anchor face, so away from face edges the chart is an exact
// 1:1 copy of face tiles; across an edge, cells are nearest-sampled through the 3D position.
import { BLOCKED, partyTile, CHUNK, chunkKey, generateChunk, isSeaAt, lmPins, NO_LEVEL, seaStructure, structsOfChunk, terrain, Tile, WATER, type Chunk, type Poi } from './gen';
import { CODE_NONE, type Structure } from './structures';
import { ihash } from './noise';
import { crowdAt, layoutPropsSteps, Prop } from './flora';
import { DARK_PLACES } from './tree-species';
import { CLIMB, G1 } from './slopes';
import { dot, fromFace, N, RADIUS, sub, tileOf, scale, type V3 } from './sphere';

/**
 * Cells across the view's chart. The near field (ground3d.ts) is drawn from it and the low-res
 * heightfield takes over past its edge, so it has to cover what the camera sees round the party. 96
 * did for the chase view, but the raised scout camera (scoutcam.ts: about 90 tiles across at the party
 * in the bird's-eye view) saw past its side edges right beside the party, and the chart's square
 * edge, turned with the view, showed as a hard stair-stepped diagonal with coarse ground beyond it
 * (Todd, 2026-12-10: "The camera cuts it off on the bottom left."). 160 keeps that edge well ahead of
 * the party at every stop and heading. The party's own walking keeps a 96-cell chart (PLAN_WIN).
 */
export const WIN = 160;
/** Cells across the party's walking chart (routes, line of sight, the places it heads for). */
export const PLAN_WIN = 96;
/** Focus drift (cells, per axis) that rebuilds a chart at once (the walking chart, as ever). */
const RECENTER = 16;
/**
 * A background chart (the view's) starts building its successor at this drift, a slice per update,
 * and swaps it in whole; past BG_NOW a build still running is finished at once, and a jump past it
 * (a warp, the World Map) rebuilds at once.
 */
const BG_START = 12, BG_NOW = 32;
/**
 * Milliseconds of background building per update, so a recentre never stalls a frame. A caller short of frame
 * time passes less (world.ts: the build then takes more frames); past BG_HURRY it gets this much regardless,
 * so it is done before BG_NOW would finish it in one long frame.
 */
export const BUILD_MS = 3;
const BG_HURRY = 22;
const CACHE_MAX = 72;

export interface ChartOptions {
  /** Cells across (default WIN). */
  size?: number;
  /** Lay out trees, rocks and reeds (default true). */
  props?: boolean;
  /** Build recentred charts across frames (default false: at once). */
  background?: boolean;
  /** The chart this one belongs to: chunks come from it (its cache, and its chunk() if replaced). */
  owner?: Chart;
}

export interface ChartPoi extends Poi { cx: number; cy: number }
/** A town or castle on the chart (structures.ts): its local origin (the place's tile centre) in chart coordinates. */
export interface ChartStruct { s: Structure; ox: number; oy: number }

export class Chart {
  tiles!: Uint8Array;
  biome!: Uint8Array;
  palA!: Uint8Array;
  palB!: Uint8Array;
  mix!: Uint8Array;
  tid!: Uint32Array;
  /** Clustered props per cell (flora.ts Prop), laid out once per rebuild. */
  props!: Uint8Array;
  /** Tree size class per cell (trees.ts TreeSize), laid out with the props. */
  tsize!: Uint8Array;
  /** Tree species code per cell (tree-species.ts speciesCode, 0: none), laid out with the props. */
  tspec!: Uint8Array;
  /** Cube face and face tile of each cell. */
  cFace!: Uint8Array;
  cI!: Int32Array;
  cJ!: Int32Array;
  /** Altitude × 4 per cell (design §2.5.2). */
  alt!: Uint8Array;
  /** Water level × 4 of a lake cell (Chunk.wl, never above alt), NO_LEVEL elsewhere: where the water is drawn. */
  wl!: Uint8Array;
  /**
   * Pass 6: the trail as drawn and preferred, 0..255 per cell. A trail's tiles can spread into broad
   * patches at hairpins and crests; this keeps a path about two tiles wide along their centre line
   * (thinned skeleton 255, its four neighbours on the trail PATH_SIDE), so it reads as a winding path.
   */
  path!: Uint8Array;
  /** Hillshade per cell (−32..32), lit from the chart's upper left (design §2.5.2). */
  shade!: Int8Array;
  pois: ChartPoi[] = [];
  /** Towns and castles whose raster reaches this chart, on the chart's own face (huge landmarks). */
  structs: ChartStruct[] = [];
  anchor: V3 = [0, 0, 1];
  face = 4; ai = 0; aj = 0;
  /** Tangent vectors (in tiles) of one step in i and in j at the anchor. */
  ex: V3 = [1, 0, 0]; ey: V3 = [0, 1, 0];
  private g00 = 1; private g01 = 0; private g11 = 1; private det = 1;
  private cache = new Map<string, Chunk>();
  private pins = lmPins.n;
  private built = false;
  /** The next chart, being built a slice per update (it shares the chunk cache), then swapped in. */
  private back: Chart | null = null;
  private next: Generator<void, void, void> | null = null;

  /** Cells across; the centre cell's middle (chart coordinates). */
  readonly n: number;
  private readonly half: number;
  private readonly withProps: boolean;
  private readonly background: boolean;
  private readonly owner: Chart | null;

  constructor(readonly seed: number, o: ChartOptions = {}) {
    const n = this.n = o.size ?? WIN, nn = n * n;
    this.half = n / 2 + 0.5;
    this.withProps = o.props ?? true;
    this.background = o.background ?? false;
    this.owner = o.owner ?? null;
    if (this.owner) this.cache = this.owner.cache;
    this.tiles = new Uint8Array(nn); this.biome = new Uint8Array(nn); this.palA = new Uint8Array(nn); this.palB = new Uint8Array(nn);
    this.mix = new Uint8Array(nn); this.tid = new Uint32Array(nn); this.props = new Uint8Array(nn); this.tsize = new Uint8Array(nn); this.tspec = new Uint8Array(nn);
    this.cFace = new Uint8Array(nn); this.cI = new Int32Array(nn); this.cJ = new Int32Array(nn);
    this.alt = new Uint8Array(nn); this.wl = new Uint8Array(nn); this.path = new Uint8Array(nn); this.shade = new Int8Array(nn);
  }

  /** Another chart over the same chunks (a different size or role). */
  companion(o: Omit<ChartOptions, 'owner'>) { return new Chart(this.seed, { ...o, owner: this }); }

  chunk(face: number, cx: number, cy: number): Chunk {
    if (this.owner) return this.owner.chunk(face, cx, cy);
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
    return { tile: c.tiles[k], alt: c.alt[k] / 4, palette: c.biome[k], chunk: c };
  }

  /**
   * Keep the chart round `p` and warm the chunk cache (at most one new chunk per call). A chart is
   * rebuilt at once past RECENTER; a background chart builds its successor a slice (BUILD_MS) per
   * call from BG_START and swaps it in whole, finishing it at once past BG_NOW.
   */
  update(p: V3, budgetMs = BUILD_MS) {
    // A landmark was pinned (an old quest's target, gen.ts pinLandmarks): chunks made before then lack it.
    if (this.pins !== lmPins.n) {
      this.pins = lmPins.n;
      if (!this.owner) { this.cache.clear(); if (this.offset(p) !== Infinity) { this.rebuild(p); return; } }
    }
    let off = this.offset(p);
    if (!this.background) {
      if (off > RECENTER) { this.rebuild(p); return; }
    } else {
      if (off > BG_NOW && this.next) { this.buildSome(Infinity); off = this.offset(p); }
      if (off > BG_NOW) { this.rebuild(p); return; }
      if (!this.next && off > BG_START) {
        this.back ??= new Chart(this.seed, { size: this.n, props: this.withProps, owner: this.owner ?? this });
        this.next = this.back.steps(p);
      }
      if (this.next) { this.buildSome(off > BG_HURRY ? Math.max(budgetMs, BUILD_MS) : budgetMs); return; }
    }
    const t = tileOf(p);
    const cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK);
    for (let r = 1, rMax = Math.min(3, Math.ceil(this.half / CHUNK)); r <= rMax; r++) {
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

  /** How far p is from the chart's centre (cells, the larger axis); Infinity before the first build. */
  private offset(p: V3) {
    const c = this.built ? this.toChart(p) : null;
    return c ? Math.max(Math.abs(c.x - this.half), Math.abs(c.y - this.half)) : Infinity;
  }

  /** True while the next chart is being built in the background. */
  get building() { return !!this.next; }

  /** Run the background build for up to `ms`; swap the new chart in when it is done. */
  private buildSome(ms: number) {
    const t0 = performance.now();
    while (this.next) {
      if (this.next.next().done) { this.next = null; this.adopt(this.back!); return; }
      if (performance.now() - t0 >= ms) return;
    }
  }

  /** Swap every per-chart field with `o` (its arrays are reused by the next background build). */
  private adopt(o: Chart) {
    const a = this as unknown as Record<string, unknown>, b = o as unknown as Record<string, unknown>;
    for (const k of SWAP) { const v = a[k]; a[k] = b[k]; b[k] = v; }
  }

  /** Build the chart round p now (and drop any background build). */
  rebuild(p: V3) {
    this.next = null;
    const steps = this.steps(p);
    while (!steps.next().done) { /* run to the end */ }
  }

  /** The chart build in slices (yields every few rows): rebuild runs it at once, update across frames. */
  private *steps(p: V3): Generator<void, void, void> {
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
    const structs: Structure[] = [];
    const get = (face: number, cx: number, cy: number) => {
      const key = (face * 256 + cx) * 256 + cy;
      let c = local.get(key);
      if (!c) {
        c = this.chunk(face, cx, cy);
        local.set(key, c);
        if (face === this.face) for (const st of structsOfChunk(this.seed, face, cx, cy)) if (!structs.includes(st)) structs.push(st);
        // The sea's landmarks (sea3d.ts): drawn like the rest, but no tile knows of them.
        if (face === this.face) for (const q of c.pois) { const st = seaStructure(this.seed, q); if (st) structs.push(st); }
        for (const q of c.pois) {
          const cc = this.toChart(q.p);
          if (cc && cc.x >= 0 && cc.y >= 0 && cc.x < this.n && cc.y < this.n) pois.push({ ...q, cx: cc.x, cy: cc.y });
        }
      }
      return c;
    };
    const seedFace = this.seed ^ Math.imul(this.face + 1, 0x9e3779b1);
    for (let cj = 0; cj < this.n; cj++) {
      if ((cj & 7) === 7) yield;
      for (let ci = 0; ci < this.n; ci++) {
        let face = this.face;
        let i = this.ai + ci - this.n / 2, j = this.aj + cj - this.n / 2;
        let fs = seedFace;
        if (i < 0 || j < 0 || i >= N || j >= N) {
          const q = tileOf(this.fromChart(ci + 0.5, cj + 0.5));
          face = q.face; i = q.i; j = q.j;
          fs = this.seed ^ Math.imul(face + 1, 0x9e3779b1);
        }
        const c = get(face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
        const s = (j - c.cy * CHUNK) * CHUNK + (i - c.cx * CHUNK);
        const d = cj * this.n + ci;
        this.tiles[d] = c.tiles[s];
        this.biome[d] = c.biome[s];
        this.palA[d] = c.palA[s];
        this.palB[d] = c.palB[s];
        this.mix[d] = c.mix[s];
        this.alt[d] = c.alt[s];
        this.wl[d] = c.wl?.[s] ?? NO_LEVEL;   // hand-built chunks (tests) carry no levels
        this.tid[d] = ihash(fs, i, j);
        this.cFace[d] = face; this.cI[d] = i; this.cJ[d] = j;
      }
    }
    this.pois = pois;
    const half = this.n / 2;
    this.structs = structs.map(st => ({ s: st, ox: st.i - this.ai + half + 0.5, oy: st.j - this.aj + half + 0.5 }));
    if (this.withProps) {
      const places = pois.map(q => ({ x: q.cx, y: q.cy, dark: DARK_PLACES.has(q.kind) }));
      yield* layoutPropsSteps({ seed: this.seed, w: this.n, h: this.n, tiles: this.tiles, face: this.cFace, i: this.cI, j: this.cJ, palA: this.palA, palB: this.palB, mix: this.mix, tid: this.tid, places, biome: this.biome }, this.props, this.tsize, this.tspec);
    }
    const alt = this.alt, shade = this.shade, props = this.props, tiles = this.tiles, tid = this.tid;
    for (let y = 0; y < this.n; y++) for (let x = 0; x < this.n; x++) {
      if (x === 0 && (y & 31) === 31) yield;
      const k = y * this.n + x;
      const dx = alt[x < this.n - 1 ? k + 1 : k] - alt[x > 0 ? k - 1 : k];
      const dy = alt[y < this.n - 1 ? k + this.n : k] - alt[y > 0 ? k - this.n : k];
      // Gentle ground is lit more strongly than its slope, so hills and dunes read as such (2026-12-24).
      const lit = -(dx + dy) * 0.9, soft = CLIMB[tiles[k]] ? Math.sign(lit) * Math.min(Math.abs(lit) * 1.6, 9) : 0;
      shade[k] = Math.max(-32, Math.min(32, Math.round(lit + soft)));
      // Boulders and outcrops on climbable mountainsides (slopes.ts): a steep walkable cell sometimes
      // carries a rock, so the slope reads as rough ground (not up in the snow: no scattered cubes).
      const grade = Math.hypot(dx, dy) / 8;
      if (!props[k] && CLIMB[tiles[k]] && tiles[k] !== Tile.Snow && grade > G1 && grade < 3 && tid[k] % 7 === 0) props[k] = Prop.Rock;
    }
    // No trees or boulders in a town's streets and gardens or round its walls (structures.ts).
    if (this.withProps) for (const { s: st, ox, oy } of this.structs) {
      const S = 2 * st.ext + 1, x0 = Math.round(ox - 0.5) - st.ext, y0 = Math.round(oy - 0.5) - st.ext;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const cx = x0 + x, cy = y0 + y;
        if (cx < 0 || cy < 0 || cx >= this.n || cy >= this.n || st.code[y * S + x] === CODE_NONE) continue;
        props[cy * this.n + cx] = 0;
      }
    }
    yield* trailPathSteps(tiles, this.path, this.n);
  }

  /** Chart coordinates of a surface point (cell (ci, cj) covers [ci, ci+1) x [cj, cj+1)). */
  toChart(p: V3) {
    const k = dot(p, this.anchor);
    if (k <= 0.5) return null;
    const d: V3 = [(p[0] / k - this.anchor[0]) * RADIUS, (p[1] / k - this.anchor[1]) * RADIUS, (p[2] / k - this.anchor[2]) * RADIUS];
    const v = this.dir(d);
    return { x: this.half + v.x, y: this.half + v.y };
  }

  /** Chart-space components of a tangent vector given in tiles. */
  dir(t: V3) {
    const a = dot(t, this.ex), b = dot(t, this.ey);
    return { x: (a * this.g11 - b * this.g01) / this.det, y: (b * this.g00 - a * this.g01) / this.det };
  }

  fromChart(x: number, y: number): V3 {
    const u = x - this.half, v = y - this.half;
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
      if (x >= 0 && y >= 0 && x < this.n && y < this.n) return this.tiles[y * this.n + x];
    }
    return terrain(this.seed, p);
  }

  /** Biome palette under a surface point (chart only; 0 outside). */
  paletteAt(p: V3): number {
    const c = this.toChart(p);
    if (c) {
      const x = Math.floor(c.x), y = Math.floor(c.y);
      if (x >= 0 && y >= 0 && x < this.n && y < this.n) return this.biome[y * this.n + x];
    }
    return 0;
  }

  /** Palette blend under a surface point: { a, b, t } (t toward b), or null outside the chart. */
  blendAt(p: V3) {
    const c = this.toChart(p);
    if (!c) return null;
    const x = Math.floor(c.x), y = Math.floor(c.y);
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return null;
    const k = y * this.n + x;
    return { a: this.palA[k], b: this.palB[k], t: this.mix[k] / 255 };
  }

  /** Altitude (0..ALT_MAX) under a surface point, or -1 outside the chart. */
  altAt(p: V3) {
    const c = this.toChart(p);
    if (!c) return -1;
    const x = Math.floor(c.x), y = Math.floor(c.y);
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return -1;
    return this.alt[y * this.n + x] / 4;
  }

  /** Share of inland water, marsh alone and snow, in a (2r+1)² box around p. */
  wetness(p: V3, r = 6) {
    const c = this.toChart(p);
    if (!c) return { wet: 0, marsh: 0, snow: 0 };
    const x0 = Math.floor(c.x), y0 = Math.floor(c.y);
    let n = 0, wet = 0, marsh = 0, snow = 0;
    for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) {
      if (x < 0 || y < 0 || x >= this.n || y >= this.n) continue;
      const i = y * this.n + x, t = this.tiles[i];
      n++;
      if (t === Tile.Snow) snow++;
      else if (t === Tile.Marsh) { marsh++; wet++; }
      else if ((WATER[t] && !this.saltwaterCell(i)) || t === Tile.River || t === Tile.Ford) wet++;
    }
    return n ? { wet: wet / n, marsh: marsh / n, snow: snow / n } : { wet: 0, marsh: 0, snow: 0 };
  }

  /**
   * Monster variety spawn rules (monsters/species.ts nearKinds): tiles of salt water, lava,
   * forest, sand and snow within r tiles of p, and how many tiles were looked at.
   */
  terrainCounts(p: V3, r = 8) {
    const out = { n: 0, sea: 0, lava: 0, forest: 0, sand: 0, snow: 0 };
    const c = this.toChart(p);
    if (!c) return out;
    const x0 = Math.floor(c.x), y0 = Math.floor(c.y);
    for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) {
      if (x < 0 || y < 0 || x >= this.n || y >= this.n) continue;
      const i = y * this.n + x, t = this.tiles[i];
      out.n++;
      if (this.saltwaterCell(i)) out.sea++;
      else if (t === Tile.Lava) out.lava++;
      else if (t === Tile.Forest) out.forest++;
      else if (t === Tile.Sand) out.sand++;
      else if (t === Tile.Snow) out.snow++;
    }
    return out;
  }

  /** Sea tiles and marine shallows. Inland lakes and wide rivers also use Tile.Shallows. */
  private saltwaterCell(i: number) {
    const t = this.tiles[i];
    return t === Tile.Sea || (t === Tile.Shallows && this.wl[i] === NO_LEVEL
      && isSeaAt(this.seed, fromFace(this.cFace[i], this.cI[i] + 0.5, this.cJ[i] + 0.5)));
  }

  saltwater(p: V3) {
    const c = this.toChart(p);
    if (!c) return false;
    const x = Math.floor(c.x), y = Math.floor(c.y);
    return x >= 0 && y >= 0 && x < this.n && y < this.n && this.saltwaterCell(y * this.n + x);
  }

  /** Props (trees, rocks, reeds...) within r tiles of p: 0 in a clearing (encounters prefer those). */
  crowd(p: V3, r = 3) {
    const c = this.toChart(p);
    return c ? crowdAt(this.props, this.n, this.n, c.x, c.y, r) : 0;
  }

  partyBlocked(p: V3) {
    const t = this.tileAt(p);
    if (t !== Tile.Mountain) return BLOCKED[partyTile(t, 0)] === 1;
    const alt = this.altAt(p);
    return BLOCKED[partyTile(t, alt >= 0 ? alt : this.globalTile(p).alt)] === 1;
  }

  blocked(p: V3) { return BLOCKED[this.tileAt(p)] === 1; }
  water(p: V3) { return WATER[this.tileAt(p)] === 1; }
}

/** Chart fields swapped in whole when a background build finishes (Chart.adopt). */
const SWAP = ['tiles', 'biome', 'palA', 'palB', 'mix', 'tid', 'props', 'tsize', 'tspec', 'cFace', 'cI', 'cJ', 'alt', 'wl', 'path', 'shade',
  'pois', 'structs', 'anchor', 'face', 'ai', 'aj', 'ex', 'ey', 'g00', 'g01', 'g11', 'det', 'built'];

/** Weight of a trail cell beside the path's centre line (path, 0..255), and of one beside that (the soft edge). */
export const PATH_SIDE = 170, PATH_EDGE = 70;
/**
 * The drawn path of the trails in a chart (Chart.path): Zhang-Suen thinning of the Road cells to a
 * one-cell centre line, then its 4-neighbours on the trail at PATH_SIDE. A few passes over the chart's cells
 * on each chart rebuild (not per frame).
 */
export function trailPath(tiles: Uint8Array, out: Uint8Array, size = WIN) {
  const steps = trailPathSteps(tiles, out, size);
  while (!steps.next().done) { /* run to the end */ }
}

/** trailPath in slices (yields after each thinning pass), for the background chart build. */
function* trailPathSteps(tiles: Uint8Array, out: Uint8Array, W: number): Generator<void, void, void> {
  // Own buffers: a background build's thinning can be paused while another chart builds.
  const thin = new Uint8Array(W * W), drop: number[] = [];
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
      yield;
    }
    if (!changed) break;
  }
  out.fill(0);
  for (let k = 0; k < W * W; k++) {
    if (!thin[k]) continue;
    out[k] = 255;
    for (const j of [k - 1, k + 1, k - W, k + W]) if (j >= 0 && j < W * W && tiles[j] === Tile.Road && out[j] < PATH_SIDE) out[j] = PATH_SIDE;
  }
  // Mountains-wide (Todd 2026-12-12: wider paths up the mountains): a second row of full dirt either
  // side of the centre line where the trail is that wide, so the drawn path is about five tiles across.
  for (let k = 0; k < W * W; k++) if (out[k] === PATH_SIDE) thin[k] = 2;
  for (let k = 0; k < W * W; k++) {
    if (thin[k] !== 2) continue;
    for (const j of [k - 1, k + 1, k - W, k + W]) if (j >= 0 && j < W * W && tiles[j] === Tile.Road && out[j] < PATH_SIDE) out[j] = PATH_SIDE;
  }
  // A soft outer edge (Todd 2026-12-12: the trail was a thin line the party spilled off): trail cells
  // next to the path's sides fade the dirt out into the ground (ground3d blends by this weight).
  for (let k = 0; k < W * W; k++) {
    if (out[k] !== PATH_SIDE) continue;
    for (const j of [k - 1, k + 1, k - W, k + W]) if (j >= 0 && j < W * W && tiles[j] === Tile.Road && out[j] < PATH_EDGE) out[j] = PATH_EDGE;
  }
}
