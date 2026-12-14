// Globe terrain (design §11.2, world rev 7): the whole planet's biomes and heights for the Map, so the
// globe shows oceans, coasts, plains, forests, hills, mountains, deserts, snow, swamps and lava before
// the party has walked there. A lazy cube-map at several levels of detail: level 0 (32 cells per face
// edge) is built up front, finer levels fill in a few thousand cells per frame where the view needs
// them, and a pixel whose cell is not ready yet uses the coarser one. Pure: no DOM.
import { coarseElevation, mapLookAt, planet } from './gen';
import { fromFace, N } from './sphere';

/** Cells per face edge at level 0; level k has BASE << k. */
export const BASE = 32;
export const MAX_LEVEL = 9;
// Room for the reveal's pre-computed fine levels (globe-warm.ts) as well as the Map's lazy cells.
const CAP = 2_500_000;

/** Height band of a cell: 0 deep sea, 1 sea, 2 shallows, 3 beach/lowland, 4.. higher land (0.03 lift each). */
export function band(lift: number) {
  if (lift < -0.06) return 0;
  if (lift < -0.015) return 1;
  if (lift < 0) return 2;
  return Math.min(15, 3 + Math.floor(lift / 0.03));
}

export class GlobeTerrain {
  private cells = new Map<number, number>();
  private readonly sea: number;
  private readonly spawn;
  /** Cells computed this frame (reset by frame()). */
  private spent = 0;
  budget = 2500;

  constructor(readonly seed: number) {
    const pl = planet(seed);
    this.sea = pl.seaLevel; this.spawn = pl.spawn;
    for (let f = 0; f < 6; f++) for (let j = 0; j < BASE; j++) for (let i = 0; i < BASE; i++) this.compute(0, f, i, j);
  }

  /** Cells held (tests; memory watch). */
  get size() { return this.cells.size; }

  /** Forget the cells finer than level 'from' (the reveal's pre-computed detail, once it has played). */
  dropFiner(from: number) {
    const per = 6 * 16384 * 16384;
    for (const key of [...this.cells.keys()]) if (Math.floor(key / per) > from) this.cells.delete(key);
  }

  /** Start a new frame's budget for fine cells. Returns true if the last frame left cells missing. */
  frame() { const missed = this.spent >= this.budget; this.spent = 0; return missed; }

  private key(k: number, f: number, i: number, j: number) { return ((k * 6 + f) * 16384 + i) * 16384 + j; }

  private compute(k: number, f: number, i: number, j: number) {
    const n = BASE << k, s = N / n;
    const p = fromFace(f, (i + 0.5) * s, (j + 0.5) * s);
    const e = coarseElevation(this.seed, p);
    const v = mapLookAt(this.seed, p, this.spawn, this.sea, e) * 16 + band(e - this.sea);
    if (this.cells.size >= CAP) this.cells.clear();
    this.cells.set(this.key(k, f, i, j), v);
    return v;
  }

  /**
   * Cell at face coordinates (a, b in 0..N) at level k (biome * 16 + band), or the nearest coarser
   * level that is ready. Also returns the level used and the cell indices (for texture hashing).
   */
  at(f: number, a: number, b: number, k: number): { v: number; k: number; i: number; j: number } {
    for (let l = k; l >= 0; l--) {
      const n = BASE << l, i = Math.min(n - 1, Math.floor(a / N * n)), j = Math.min(n - 1, Math.floor(b / N * n));
      const v = this.cells.get(this.key(l, f, i, j));
      if (v !== undefined) return { v, k: l, i, j };
      if (l === 0 || this.spent < this.budget) {
        this.spent++;
        return { v: this.compute(l, f, i, j), k: l, i, j };
      }
    }
    return { v: 0, k: 0, i: 0, j: 0 };
  }
}

/** Level of detail for a view zoom: cells about one map pixel across (map radius 90 px). */
export const levelFor = (zoom: number) => Math.max(0, Math.min(MAX_LEVEL, Math.round(Math.log2(4.4 * zoom))));

const cache = new Map<number, GlobeTerrain>();
export function globeTerrain(seed: number) {
  let t = cache.get(seed);
  if (!t) { t = new GlobeTerrain(seed); cache.clear(); cache.set(seed, t); }
  return t;
}
