// Long-range routing (t388u): a coarse grid of the land around the party, built a little each
// frame, for ranges far bigger than the 96-tile chart (a horseshoe of mountains with the goal in
// its bend). The coarse route gives waypoints ~30 tiles ahead; the chart's own planner
// (path.ts planRoute) walks to each one tile by tile.
import { baseTerrain, BLOCKED, Tile, TILE_KINDS, trailCorridor } from './gen';
import { planRoute, type RoutePlan } from './path';
import { angle, cross, dot, norm, RADIUS, type V3 } from './sphere';

/** Cells across, and tiles per cell: 80 x 6 = 480 tiles, about 3.5 minutes of walking each way. */
export const LONG = 80;
export const CELL = 6;
/** Waypoints are picked this many tiles along the route (well inside the 96-tile chart). */
const LEAD = 30;
const QUAD = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
/** Coarse cell costs: a range crossed by a switchback trail (Road) is passable at about the trail's
 *  extra length (its legs zig-zag across the corridor), so it is taken when going round is longer. */
const LONG_COST = new Float32Array(TILE_KINDS).fill(1);
LONG_COST[Tile.Road] = 3;

export type LongState = 'idle' | 'building' | 'ready';

export class LongRoute {
  readonly tiles = new Uint8Array(LONG * LONG);
  state: LongState = 'idle';
  /** What the route serves (the goal it was asked for) and the plan found. */
  goal: V3 | null = null;
  plan: RoutePlan | null = null;
  path: V3[] = [];
  private anchor: V3 = [0, 0, 1];
  private e1: V3 = [1, 0, 0];
  private e2: V3 = [0, 1, 0];
  private next = 0;
  private side = 0;
  private from: V3 = [0, 0, 1];
  private at = 0;
  private final = false;

  /** sample(p): terrain under p. baseTerrain (~0.06 ms) by default: mountains, no rivers. */
  /** `corridor(p)`: p is in a range a trail crosses (gen.trailCorridor; with a custom sampler, never unless given). */
  private readonly corridor: (p: V3) => boolean;
  constructor(readonly seed: number, private readonly sample?: (p: V3) => number, corridor?: (p: V3) => boolean) {
    this.corridor = corridor ?? (sample ? () => false : p => trailCorridor(seed, p));
  }

  /** Start a coarse plan from `from` toward `to`, keeping to `side`; `final`: `to` is a real destination (see planRoute). */
  request(from: V3, to: V3, side = 0, final = false) {
    this.final = final;
    this.anchor = from;
    const ref: V3 = Math.abs(from[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    this.e1 = norm(cross(ref, from));
    this.e2 = cross(from, this.e1);
    this.goal = to; this.from = from; this.side = side;
    this.plan = null; this.path = []; this.at = 0;
    this.next = 0;
    this.state = 'building';
  }

  cancel() { this.state = 'idle'; this.goal = null; this.plan = null; this.path = []; }

  /** Surface point at (x, y) in coarse cells (cell centres at +0.5). */
  point(x: number, y: number, cx = 0.5, cy = 0.5): V3 {
    const u = (x + cx - LONG / 2) * CELL / RADIUS, v = (y + cy - LONG / 2) * CELL / RADIUS, a = this.anchor;
    return norm([a[0] + u * this.e1[0] + v * this.e2[0], a[1] + u * this.e1[1] + v * this.e2[1], a[2] + u * this.e1[2] + v * this.e2[2]]);
  }

  /** Coarse grid coordinates of p (may lie outside the grid). */
  cell(p: V3) {
    const k = dot(p, this.anchor);
    const q: V3 = [p[0] / k - this.anchor[0], p[1] / k - this.anchor[1], p[2] / k - this.anchor[2]];
    return { x: dot(q, this.e1) * RADIUS / CELL + LONG / 2, y: dot(q, this.e2) * RADIUS / CELL + LONG / 2 };
  }

  /**
   * Sample terrain for up to budgetMs (or `cells` cells when given, for tests), then plan. Returns
   * true once the route is ready.
   */
  step(budgetMs = 2, cells = Infinity) {
    if (this.state !== 'building') return this.state === 'ready';
    const t0 = performance.now(), n = LONG * LONG;
    let done = 0;
    while (this.next < n) {
      const x = this.next % LONG, y = (this.next - x) / LONG;
      // Four samples 3 tiles apart: a ridge 3+ tiles thick always hits two of them; a lone rock does not.
      let hits = 0;
      for (const [u, v] of QUAD) hits += BLOCKED[this.sample ? this.sample(this.point(x, y, u, v)) : baseTerrain(this.seed, this.point(x, y, u, v))];
      this.tiles[this.next] = hits < 2 ? Tile.Ground : this.corridor(this.point(x, y)) ? Tile.Road : Tile.Mountain;
      this.next++;
      if (++done >= cells || ((done & 7) === 0 && performance.now() - t0 > budgetMs)) return false;
    }
    const s = this.cell(this.from), g = this.cell(this.goal!);
    const start = { x: Math.max(0, Math.min(LONG - 1, Math.floor(s.x))), y: Math.max(0, Math.min(LONG - 1, Math.floor(s.y))) };
    this.plan = planRoute(this.tiles, LONG, start, g, this.side, this.final, LONG * LONG, undefined, LONG_COST);
    this.path = this.plan.cells.map(c => this.point(c.x, c.y));
    this.path[0] = this.from;
    if (this.plan.kind === 'goal') this.path[this.path.length - 1] = this.goal!;
    this.state = 'ready';
    return true;
  }

  /** Tiles from p to the route's end, following the route from the nearest point on it. */
  remaining(p: V3) {
    this.track(p);
    let d = angle(p, this.path[this.at] ?? p) * RADIUS;
    for (let i = this.at + 1; i < this.path.length; i++) d += angle(this.path[i - 1], this.path[i]) * RADIUS;
    return d;
  }

  /** Distance (tiles) from p to the nearest route point near where the party last was. */
  offRoute(p: V3) {
    this.track(p);
    return this.path.length ? angle(p, this.path[this.at]) * RADIUS : Infinity;
  }

  /** The point LEAD tiles on along the route from where the party is (the end once close). */
  waypoint(p: V3): V3 | null {
    if (!this.path.length) return null;
    this.track(p);
    for (let i = this.at; i < this.path.length; i++) if (angle(p, this.path[i]) * RADIUS >= LEAD) return this.path[i];
    return this.path[this.path.length - 1];
  }

  /** Advance the nearest-point index (searching a little back and well ahead). */
  private track(p: V3) {
    let best = this.at, bd = Infinity;
    for (let i = Math.max(0, this.at - 3); i < Math.min(this.path.length, this.at + 40); i++) {
      const d = angle(p, this.path[i]);
      if (d < bd) { bd = d; best = i; }
    }
    this.at = best;
  }
}
