// The party moving through a dungeon (design §2.10, rev 2): no single file. All four heroes head for
// the same goal (the next stairs, chest, door) but each steers its own way down a shared flow field,
// keeping to its own lane, at its own pace, giving way to the others, glancing at torches and bones
// now and then and catching up. They stay within a few tiles of each other and funnel through
// doorways one or two at a time.
// Cheap: one BFS flow field per goal (cached), then a handful of vector ops per hero per frame.
import { distances, passable, T, type Cell, type Floor } from './interior';
import { ihash } from './noise';

export interface Walker {
  x: number; y: number;
  /** Speed factor (0.9-1.1), lane offset across the direction of travel (tiles), facing (-1 left / 1 right). */
  pace: number; lane: number; dir: number;
  /** Glancing at a feature: seconds left, and where. */
  pause: number; look: Cell | null;
  /** Seconds until this hero may glance again. */
  nextLook: number;
  moving: boolean;
  /** Walk-cycle clock (advances only while this hero walks). */
  walk: number;
}

export type Decor = 'torch' | 'bones' | 'statue';

/** Seeded dungeon decor: torches on wall faces, bones on the floor (the renderer draws the same). */
export function decorAt(f: Floor, seed: number, x: number, y: number): Decor | null {
  if (x <= 0 || y <= 0 || x >= f.w - 1 || y >= f.h - 1) return null;
  const t = f.tiles[y * f.w + x], h = ihash(seed ^ 0xdec0, x, y);
  if (t === T.Wall && f.tiles[(y + 1) * f.w + x] !== T.Wall && f.tiles[(y + 1) * f.w + x] !== undefined) return h % 6 === 0 ? 'torch' : null;
  if (t === T.Floor) return h % 47 === 0 ? 'bones' : null;
  if (t === T.Pillar) return 'statue';
  return null;
}

export class Squad {
  readonly w: Walker[] = [];
  private flow: Int16Array | null = null;
  private goal: Cell | null = null;
  private reach = 0;
  private readonly cache = new Map<string, Int16Array>();
  private features: Cell[] = [];
  private t = 0;
  /** Per hero: the cell it stands in (or is leaving), the next one, progress between them, waiting time. */
  private readonly cell: Cell[] = [];
  private readonly next: (Cell | null)[] = [];
  private readonly prog: number[] = [];
  private readonly wait: number[] = [];
  private readonly off: { x: number; y: number }[] = [];

  /** `decor` is the floor-art seed (decorAt), so heroes look at what is drawn. */
  constructor(f: Floor, start: Cell, private readonly seed: number, decor = seed) {
    const lanes = [-0.3, -0.12, 0.12, 0.3];
    // Shuffle lanes per floor so heroes don't always hold the same side.
    for (let i = 3; i > 0; i--) { const j = ihash(seed, i, 3) % (i + 1); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
    for (let i = 0; i < 4; i++) {
      this.w.push({ x: 0, y: 0, pace: 0.9 + (ihash(seed, i, 5) % 21) / 100, lane: lanes[i], dir: 1, pause: 0, look: null, nextLook: 2 + (ihash(seed, i, 7) % 50) / 10, moving: false, walk: i * 0.13 });
      this.cell.push({ x: 0, y: 0 }); this.next.push(null); this.prog.push(0); this.wait.push(0); this.off.push({ x: 0, y: 0 });
    }
    this.place(f, start);
    for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) if (decorAt(f, decor, x, y) || f.tiles[y * f.w + x] === T.Hazard || f.tiles[y * f.w + x] === T.Altar) this.features.push({ x, y });
  }

  private place(f: Floor, at: Cell) {
    const spots = Squad.around(f, at, 4);
    this.w.forEach((h, i) => {
      this.cell[i] = { ...spots[i] }; this.next[i] = null; this.prog[i] = 0; this.wait[i] = 0;
      h.x = spots[i].x; h.y = spots[i].y; h.pause = 0; h.look = null;
    });
  }

  /** Up to n distinct passable cells nearest c (c first). */
  static around(f: Floor, c: Cell, n: number): Cell[] {
    const out: Cell[] = [];
    for (let r = 0; r <= 4 && out.length < n; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || out.length >= n) continue;
      if (passable(f, c.x + dx, c.y + dy)) out.push({ x: c.x + dx, y: c.y + dy });
    }
    while (out.length < n) out.push({ ...(out[0] ?? c) });
    return out;
  }

  /** Head for a cell. `reach` 1 stops beside it (chests, a boss). Flow fields are cached per goal. */
  setGoal(f: Floor, goal: Cell, reach = 0) {
    const key = `${goal.x},${goal.y}`;
    let d = this.cache.get(key);
    if (!d) {
      d = distances(f, goal, (x, y) => passable(f, x, y) || (x === goal.x && y === goal.y));
      this.cache.set(key, d);
      if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value!);
    }
    this.flow = d; this.goal = { ...goal }; this.reach = reach;
  }

  /** Everyone back together around a cell (a failsafe; the floor is unchanged so fields stay cached). */
  reset(f: Floor, at: Cell) { this.place(f, at); }

  private dist(f: Floor, x: number, y: number) {
    if (x < 0 || y < 0 || x >= f.w || y >= f.h || !this.flow) return 9999;
    const v = this.flow[y * f.w + x];
    return v < 0 ? 9999 : v;
  }

  /** Flow distance to the goal of hero i (lower is closer), from the cell it stands in or is entering. */
  distOf(f: Floor, i: number) {
    const c = this.next[i] && this.prog[i] > 0.5 ? this.next[i]! : this.cell[i];
    return this.dist(f, c.x, c.y);
  }

  private taken(i: number, x: number, y: number) {
    for (let j = 0; j < 4; j++) {
      if (j === i) continue;
      const c = this.cell[j], n = this.next[j];
      if (c.x === x && c.y === y || n && n.x === x && n.y === y) return true;
    }
    return false;
  }

  /** Hero i picks its next cell: downhill on the field, its own way among equal choices, never into a taken cell. */
  private choose(f: Floor, i: number): Cell | null {
    const c = this.cell[i], d = this.dist(f, c.x, c.y), h = this.w[i];
    let best: Cell | null = null, bs = Infinity;
    for (const [dx, dy] of DIRS) {
      const x = c.x + dx, y = c.y + dy;
      if (!passable(f, x, y) || this.taken(i, x, y)) continue;
      // Diagonals only where both sides are open (no corner cutting).
      if (dx && dy && (!passable(f, c.x + dx, c.y) || !passable(f, c.x, c.y + dy))) continue;
      const v = this.dist(f, x, y), drop = d - v;
      // Downhill (a diagonal drops 2); after waiting a moment, also a sidestep to let someone by.
      if (drop <= 0 && !(drop === 0 && this.wait[i] > 0.5)) continue;
      // My own preferences: a seeded taste per cell and my lane side, so the four paths differ.
      const side = h.lane * (dx * (h.dir || 1) - dy);
      const score = -drop / Math.hypot(dx, dy) * 2 + (ihash(this.seed + i * 977, x, y) % 100) / 140 - side;
      if (score < bs) { bs = score; best = { x, y }; }
    }
    return best;
  }

  /**
   * Advance everyone by dt at `speed` tiles/s. Returns the index of the first hero to reach the goal
   * this frame (-1 if none).
   */
  step(f: Floor, dt: number, speed: number): number {
    this.t += dt;
    if (!this.flow || !this.goal) return -1;
    const ds = this.w.map((_, i) => this.distOf(f, i));
    const live = ds.filter(d => d < 9999), front = Math.min(...ds), back = live.length ? Math.max(...live) : front;
    let arrived = -1;
    // Nearest the goal moves first (they clear the way for the others).
    const order = [0, 1, 2, 3].sort((a, b) => ds[a] - ds[b] || a - b);
    for (const i of order) {
      const h = this.w[i];
      h.moving = false;
      const c = this.cell[i];
      if (!this.next[i] && this.dist(f, c.x, c.y) <= this.reach) { if (arrived < 0) arrived = i; this.settle(f, i, dt); continue; }
      if (h.pause > 0) {
        h.pause -= dt;
        if (h.look) h.dir = h.look.x < h.x ? -1 : h.look.x > h.x ? 1 : h.dir;
        if (h.pause <= 0) h.look = null;
        this.settle(f, i, dt);
        continue;
      }
      const d = ds[i];
      // Stay together: the front-runner waits up when far ahead, stragglers hurry.
      let sp = speed * h.pace;
      if (d === front && back - d > 5) sp = 0;
      else if (d === front && back - d > 3) sp *= 0.5;
      else if (d - front > 2) sp *= 1.3;
      if (!this.next[i]) {
        // Now and then, glance at a nearby torch, statue, bones or pool (only when not trailing).
        if ((h.nextLook -= dt) <= 0) {
          h.nextLook = 3 + (ihash(this.seed, i, Math.floor(this.t * 10)) % 60) / 10;
          if (d - front < 2) {
            const near = this.features.filter(q => Math.abs(q.x - c.x) + Math.abs(q.y - c.y) <= 2);
            if (near.length) { h.look = near[ihash(this.seed, i, Math.floor(this.t)) % near.length]; h.pause = 0.6 + (ihash(this.seed, i, 11 + Math.floor(this.t)) % 6) / 10; continue; }
          }
        }
        if (sp > 0) this.next[i] = this.choose(f, i);
        if (!this.next[i]) { this.wait[i] += dt; this.settle(f, i, dt); continue; }
        this.wait[i] = 0; this.prog[i] = 0;
      }
      const n = this.next[i]!, len = Math.hypot(n.x - c.x, n.y - c.y);
      this.prog[i] += sp * dt / len;
      if (n.x !== c.x) h.dir = n.x < c.x ? -1 : 1;
      h.moving = sp > 0;
      if (h.moving) h.walk += dt;
      if (this.prog[i] >= 1) { this.cell[i] = n; this.next[i] = null; this.prog[i] = 0; }
      this.settle(f, i, dt);
    }
    return arrived;
  }

  /** Where hero i stands: between its cells, nudged a little to its own side where there is room. */
  private settle(f: Floor, i: number, dt: number) {
    const h = this.w[i], c = this.cell[i], n = this.next[i], k = this.prog[i];
    const bx = n ? c.x + (n.x - c.x) * k : c.x, by = n ? c.y + (n.y - c.y) * k : c.y;
    // Lane offset across the way it is heading, only toward an open neighbour.
    let mx = n ? n.x - c.x : 0, my = n ? n.y - c.y : 1;
    const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    let tx = -my * h.lane, ty = mx * h.lane;
    if (!passable(f, c.x + Math.sign(Math.round(tx * 3)), c.y)) tx = 0;
    if (!passable(f, c.x, c.y + Math.sign(Math.round(ty * 3)))) ty = 0;
    const o = this.off[i], e = Math.min(1, dt * 3);
    o.x += (tx - o.x) * e; o.y += (ty - o.y) * e;
    h.x = bx + o.x; h.y = by + o.y;
  }

  /** The hero closest to the goal (the camera and encounter checks follow them). */
  lead(f: Floor) {
    let bi = 0, bd = Infinity;
    this.w.forEach((_, i) => { const d = this.distOf(f, i); if (d < bd) { bd = d; bi = i; } });
    return bi;
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

/**
 * The overworld party (design §3.1, rev 2): the loose side-by-side group from formation(), with each
 * hero drifting on its own on top of it: its own pace (a step ahead or behind while walking), a slow
 * wander across the line, and a little give-way so nobody overlaps. Seeded and allocation-free.
 */
export class Drift {
  private readonly o = [0, 1, 2, 3].map(i => ({ lat: 0, fwd: 0, tl: 0, tf: 0, next: 0.3 * i }));
  private t = 0;
  constructor(private readonly seed: number) {}

  /** Adds each hero's own drift to `spots` (lat/fwd in tiles), in place. `room` 0 = a tight pass. */
  apply(spots: { lat: number; fwd: number }[], dt: number, moving: boolean, room: number) {
    this.t += dt;
    const r = Math.max(0, Math.min(1, room)), seed = this.seed;
    this.o.forEach((h, i) => {
      if ((h.next -= dt) <= 0) {
        const k = Math.floor(this.t * 10);
        h.next = 1.8 + (ihash(seed, i, k) % 30) / 10;
        const pace = (ihash(seed, i, 5) % 21) / 100 - 0.1;   // the same per-hero pace as in dungeons
        h.tl = ((ihash(seed, i, k + 1) % 101) / 100 - 0.5) * 0.7 * r;
        h.tf = (moving ? pace * 4 : 0) + ((ihash(seed, i, k + 2) % 101) / 100 - 0.5) * 0.5 * (0.4 + 0.6 * r);
      }
      h.lat += (h.tl - h.lat) * Math.min(1, dt * 1.2);
      h.fwd += (h.tf - h.fwd) * Math.min(1, dt);
      spots[i].lat += h.lat; spots[i].fwd += h.fwd;
    });
    // Give way: push apart any two closer than 0.9 tiles.
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i], b = spots[j], dl = a.lat - b.lat, df = a.fwd - b.fwd, d = Math.hypot(dl, df);
      if (d >= 0.9) continue;
      const ul = d > 1e-4 ? dl / d : (i < j ? -1 : 1), uf = d > 1e-4 ? df / d : 0, push = (0.9 - d) / 2;
      a.lat += ul * push; a.fwd += uf * push; b.lat -= ul * push; b.fwd -= uf * push;
    }
    return spots;
  }
}
