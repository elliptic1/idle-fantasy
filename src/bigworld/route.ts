// Long-range routing (t388u): a coarse grid of the land around the party, built a little each
// frame, for ranges far bigger than the 96-tile chart (a horseshoe of mountains with the goal in
// its bend). The coarse route is then checked tile by tile (the crossing pass, below) and the party
// follows the checked route: waypoints ~14 tiles ahead, which the chart's own planner (path.ts
// planRoute) walks to.
//
// The crossing pass (Todd 2026-12-12: "the party keeps going UP the side of the mountain, realizes it
// can't go any farther, then comes back DOWN"). The coarse grid sees a range a switchback trail
// crosses as passable cells (6 tiles each), but not whether the trail really connects in the
// direction the route takes it, nor the walls of rock between a switchback's tiers. Waypoints 30
// tiles ahead on such a route led up a flank to a crest with no way on; the chart planner, which
// only sees 48 tiles round the party, found that out at the top and walked back down, and the next
// waypoint led up again. Now every coarse route is checked on the tiles themselves (gen.ts
// walkSample: the chunks' own tile classes and regraded heights, without the water) in a band
// along it, with the very rules the walk uses (path.ts flood: BLOCKED tiles and tooSteep steps). A
// coarse route with no way through on the tiles has the cells where the check stalls blocked and is
// planned again, until one goes through; the party is only ever handed a route it can finish.
import { altitudeAt, baseTerrain, BLOCKED, Tile, TILE_KINDS, trailCorridor, walkSample } from './gen';
import { inMoat, nearMoat } from './ember-isle';
import { flood, planRoute, TILE_COST, traceRoute, type Cell, type RoutePlan } from './path';
import { angle, cross, dot, fromFace, N, norm, RADIUS, scale, sub, tileOf, type V3 } from './sphere';

/** Cells across, and tiles per cell: 80 x 6 = 480 tiles, about 3.5 minutes of walking each way. */
export const LONG = 80;
export const CELL = 6;
/** Waypoints are picked this many tiles along the route (well inside the 96-tile chart). */
const LEAD = 30;
/** Along a route checked tile by tile, waypoints are this close: the chart planner walks to each one on the checked way. */
export const FINE_LEAD = 14;
/** Nearer leads tried, in turn, when the waypoint a lead ahead has no direct way to it on the chart (waypoint's ok). */
export const SHORT_LEADS = [10, 7, 4.5, 2.5];
const QUAD = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
/** Coarse cell costs: a range crossed by a switchback trail (Road) is passable at about the trail's
 *  extra length (its legs zig-zag across the corridor), so it is taken when going round is longer. */
const LONG_COST = new Float32Array(TILE_KINDS).fill(1);
LONG_COST[Tile.Road] = 3;
/** Tiles across the crossing pass's grid (the coarse grid's span), and its band half-widths (tiles):
 *  wide through ranges (a switchback winds across its whole 20-tile corridor), narrower elsewhere. */
export const FINE = LONG * CELL;
const BAND_HIGH = 14, BAND_LOW = 7;
/** Coarse routes tried before the crossing pass gives up (each blocks the cells where the last stalled). */
const TRIES = 10;
// One last tile search around a failed crossing, wide enough to see beyond
// the local chart on either side. Sampling still shares the frame budget.
const FLANK_RADIUS = 72;
/** A dead end to avoid (request's `avoid`): ground within this many tiles of it is rock to the plan, except near the start. */
export const AVOID_R = 30;
const UNSAMPLED = 255;

export type LongState = 'idle' | 'building' | 'ready';

/** One tile sample: its class (gen.ts Tile) and altitude (tiles). */
export type FineSampler = (face: number, i: number, j: number, out: { tile: number; alt: number }) => void;

export class LongRoute {
  readonly tiles = new Uint8Array(LONG * LONG);
  /** Altitude (tiles) at each coarse cell's centre: climbing costs (path.ts slopeCost), so a route goes round a range unless the pass is quicker. */
  readonly alts = new Float32Array(LONG * LONG);
  state: LongState = 'idle';
  /** What the route serves (the goal it was asked for) and the plan found. */
  goal: V3 | null = null;
  plan: RoutePlan | null = null;
  path: V3[] = [];
  /** The route was checked tile by tile (the crossing pass): every step of it can be walked. */
  fine = false;
  /** Coarse routes tried by the last crossing pass (1 = the first went through). */
  tries = 0;
  private anchor: V3 = [0, 0, 1];
  private e1: V3 = [1, 0, 0];
  private e2: V3 = [0, 1, 0];
  private next = 0;
  private side = 0;
  private from: V3 = [0, 0, 1];
  private at = 0;
  private final = false;
  private avoid: V3[] = [];
  // The crossing pass: a tile-aligned grid (like a stream.ts Chart) FINE tiles across round `from`.
  private fTile: Uint8Array | null = null;
  private fAlt: Uint8Array | null = null;
  private fFace = 0; private fai = 0; private faj = 0;
  private fAnchor: V3 = [0, 0, 1];
  private fex: V3 = [1, 0, 0]; private fey: V3 = [0, 1, 0];
  private g00 = 1; private g01 = 0; private g11 = 1; private det = 1;
  private queue: number[] = [];
  private qAt = 0;
  private refining = false;
  private widened = false;
  private readonly one = { tile: 0, alt: 0 };

  /** sample(p): terrain under p. baseTerrain (~0.06 ms) by default: mountains, no rivers. */
  /** `corridor(p)`: p is in a range a trail crosses (gen.trailCorridor; with a custom sampler, never unless given). */
  /** `fineSample`: tile class and altitude of a tile for the crossing pass (gen.walkSample by default; none with a custom `sample` unless given). */
  private readonly corridor: (p: V3) => boolean;
  private readonly fineSample: FineSampler | null;
  /** `altitude(p)`: altitude (tiles) under p for the climb costs (gen.altitudeAt by default; level with a custom `sample` unless given). */
  private readonly altitude: ((p: V3) => number) | null;
  constructor(readonly seed: number, private readonly sample?: (p: V3) => number, corridor?: (p: V3) => boolean, fineSample?: FineSampler | null, altitude?: ((p: V3) => number) | null) {
    this.altitude = altitude !== undefined ? altitude : sample ? null : p => { const t = tileOf(p); return altitudeAt(seed, t.face, t.i, t.j); };
    this.corridor = corridor ?? (sample ? () => false : p => trailCorridor(seed, p));
    this.fineSample = fineSample !== undefined ? fineSample : sample ? null : (face, i, j, out) => walkSample(seed, face, i, j, out);
  }

  /**
   * Start a coarse plan from `from` toward `to`, keeping to `side`; `final`: `to` is a real destination (see planRoute).
   * `avoid`: dead ends found on the way (world.ts updateLong): the plan keeps AVOID_R tiles off each.
   */
  request(from: V3, to: V3, side = 0, final = false, avoid: V3[] = []) {
    this.final = final;
    this.avoid = avoid.filter(a => angle(a, from) * RADIUS > AVOID_R + 6);
    this.anchor = from;
    const ref: V3 = Math.abs(from[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    this.e1 = norm(cross(ref, from));
    this.e2 = cross(from, this.e1);
    this.goal = to; this.from = from; this.side = side;
    this.plan = null; this.path = []; this.at = 0; this.fine = false; this.tries = 0;
    this.next = 0; this.refining = false; this.queue = []; this.qAt = 0;
    this.state = 'building';
  }

  cancel() { this.state = 'idle'; this.goal = null; this.plan = null; this.path = []; this.fine = false; this.refining = false; this.queue = []; }

  /** Surface point at (x, y) in coarse cells (cell centres at +0.5). */
  point(x: number, y: number, cx = 0.5, cy = 0.5): V3 {
    const u = (x + cx - LONG / 2) * CELL / RADIUS, v = (y + cy - LONG / 2) * CELL / RADIUS, a = this.anchor;
    return norm([a[0] + u * this.e1[0] + v * this.e2[0], a[1] + u * this.e1[1] + v * this.e2[1], a[2] + u * this.e1[2] + v * this.e2[2]]);
  }

  /** Whether p lies inside the coarse grid. */
  inGrid(p: V3) { const c = this.cell(p); return c.x >= 0 && c.y >= 0 && c.x < LONG && c.y < LONG; }

  /** Coarse grid coordinates of p (may lie outside the grid). */
  cell(p: V3) {
    const k = dot(p, this.anchor);
    const q: V3 = [p[0] / k - this.anchor[0], p[1] / k - this.anchor[1], p[2] / k - this.anchor[2]];
    return { x: dot(q, this.e1) * RADIUS / CELL + LONG / 2, y: dot(q, this.e2) * RADIUS / CELL + LONG / 2 };
  }

  /**
   * Sample terrain for up to budgetMs (or `cells` cells when given, for tests), then plan and check
   * the plan tile by tile. Returns true once the route is ready.
   */
  step(budgetMs = 2, cells = Infinity) {
    if (this.state !== 'building') return this.state === 'ready';
    const t0 = performance.now(), n = LONG * LONG;
    let done = 0;
    const moat = nearMoat(this.seed, this.point(LONG / 2, LONG / 2), FINE);
    while (this.next < n) {
      const x = this.next % LONG, y = (this.next - x) / LONG;
      // Four samples 3 tiles apart: a ridge 3+ tiles thick always hits two of them; a lone rock does not.
      let hits = 0;
      // The Molten Sea round the Starforge's isle (ember-isle.ts) is lava: a wall the walk never crosses.
      let lava = 0;
      for (const [u, v] of QUAD) { const q = this.point(x, y, u, v); hits += BLOCKED[this.sample ? this.sample(q) : baseTerrain(this.seed, q)]; if (moat && inMoat(this.seed, q)) lava++; }
      this.tiles[this.next] = lava ? Tile.Mountain : hits < 2 ? Tile.Ground : this.corridor(this.point(x, y)) ? Tile.Road : Tile.Mountain;
      this.alts[this.next] = this.altitude && !BLOCKED[this.tiles[this.next]] ? this.altitude(this.point(x, y)) : 0;
      this.next++;
      if (++done >= cells || ((done & 7) === 0 && performance.now() - t0 > budgetMs)) return false;
    }
    if (!this.refining) {
      for (const a of this.avoid) for (let k = 0; k < n; k++) {
        const x = k % LONG, y = (k - x) / LONG;
        if (angle(this.point(x, y), a) * RADIUS < AVOID_R) this.tiles[k] = Tile.Mountain;
      }
      this.planCoarse();
      if (!this.fineSample || !this.path.length) return this.finish();
      this.startFine();
    }
    // The crossing pass: sample the band along the route, then check it (and plan again if need be).
    for (;;) {
      while (this.qAt < this.queue.length) {
        this.sampleFine(this.queue[this.qAt++]);
        if (++done >= cells || ((done & 7) === 0 && performance.now() - t0 > budgetMs)) return false;
      }
      if (this.checkFine()) return this.finish();
      if (++done >= cells || performance.now() - t0 > budgetMs) return false;
    }
  }

  private finish() {
    this.refining = false; this.queue = [];
    this.state = 'ready';
    return true;
  }

  private planCoarse() {
    const s = this.cell(this.from), g = this.cell(this.goal!);
    const start = { x: Math.max(0, Math.min(LONG - 1, Math.floor(s.x))), y: Math.max(0, Math.min(LONG - 1, Math.floor(s.y))) };
    this.plan = planRoute(this.tiles, LONG, start, g, this.side, this.final, LONG * LONG, undefined, LONG_COST, undefined, this.altitude ? { alt: this.alts, per: CELL } : undefined);
    this.path = this.plan.cells.map(c => this.point(c.x, c.y));
    this.path[0] = this.from;
    if (this.plan.kind === 'goal') this.path[this.path.length - 1] = this.goal!;
    this.tries++;
  }

  // ---- the crossing pass ---------------------------------------------------------------------

  /** Set up the tile grid round `from` (tile-aligned on from's face, as stream.ts Chart) and queue the band along the route. */
  private startFine() {
    this.refining = true; this.widened = false;
    const nn = FINE * FINE;
    if (!this.fTile) { this.fTile = new Uint8Array(nn); this.fAlt = new Uint8Array(nn); }
    this.fTile.fill(UNSAMPLED);
    const t = tileOf(this.from);
    this.fFace = t.face; this.fai = t.i; this.faj = t.j;
    this.fAnchor = fromFace(t.face, t.i + 0.5, t.j + 0.5);
    this.fex = scale(sub(fromFace(t.face, t.i + 1, t.j + 0.5), fromFace(t.face, t.i, t.j + 0.5)), RADIUS);
    this.fey = scale(sub(fromFace(t.face, t.i + 0.5, t.j + 1), fromFace(t.face, t.i + 0.5, t.j)), RADIUS);
    this.g00 = dot(this.fex, this.fex); this.g01 = dot(this.fex, this.fey); this.g11 = dot(this.fey, this.fey);
    this.det = this.g00 * this.g11 - this.g01 * this.g01;
    this.queueBand();
  }

  /** Fine grid coordinates of p (cell (x, y) covers [x, x+1) x [y, y+1)), or null well off the grid. */
  fineCell(p: V3) {
    const k = dot(p, this.fAnchor);
    if (k <= 0.5) return null;
    const d: V3 = [(p[0] / k - this.fAnchor[0]) * RADIUS, (p[1] / k - this.fAnchor[1]) * RADIUS, (p[2] / k - this.fAnchor[2]) * RADIUS];
    const a = dot(d, this.fex), b = dot(d, this.fey), h = FINE / 2 + 0.5;
    return { x: h + (a * this.g11 - b * this.g01) / this.det, y: h + (b * this.g00 - a * this.g01) / this.det };
  }

  /** Surface point at fine grid coordinates (x, y). */
  finePoint(x: number, y: number): V3 {
    const u = x - (FINE / 2 + 0.5), v = y - (FINE / 2 + 0.5), a = this.fAnchor;
    return norm([a[0] + (this.fex[0] * u + this.fey[0] * v) / RADIUS, a[1] + (this.fex[1] * u + this.fey[1] * v) / RADIUS, a[2] + (this.fex[2] * u + this.fey[2] * v) / RADIUS]);
  }

  /** True near a range on the coarse grid (the cell or a neighbour is rock or a trail corridor). */
  private highAt(x: number, y: number) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = x + dx, cy = y + dy;
      if (cx < 0 || cy < 0 || cx >= LONG || cy >= LONG) continue;
      const t = this.tiles[cy * LONG + cx];
      if (t === Tile.Road || t === Tile.Mountain) return true;
    }
    return false;
  }

  private queueDisk(fx: number, fy: number, r: number, mark?: Uint8Array) {
    const x0 = Math.max(0, Math.floor(fx - r)), x1 = Math.min(FINE - 1, Math.ceil(fx + r));
    const y0 = Math.max(0, Math.floor(fy - r)), y1 = Math.min(FINE - 1, Math.ceil(fy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * FINE + x;
      if (mark?.[k] || (x - fx) ** 2 + (y - fy) ** 2 > r * r) continue;
      if (mark) mark[k] = 1;
      if (this.fTile![k] === UNSAMPLED) this.queue.push(k);
    }
  }

  /** Queue every not yet sampled fine cell within the band along the current coarse route. */
  private queueBand() {
    const cells = this.plan!.cells;
    const mark = new Uint8Array(FINE * FINE);
    const disk = (x: number, y: number, r: number) => this.queueDisk(x, y, r, mark);
    let prev: { x: number; y: number } | null = null, prevR = BAND_LOW;
    for (let n = 0; n < this.path.length; n++) {
      const c = this.fineCell(this.path[n]);
      if (!c) { prev = null; continue; }
      const r = this.highAt(cells[n].x, cells[n].y) ? BAND_HIGH : BAND_LOW;
      if (prev) {
        const len = Math.hypot(c.x - prev.x, c.y - prev.y), steps = Math.max(1, Math.ceil(len / 2));
        for (let s = 1; s <= steps; s++) disk(prev.x + (c.x - prev.x) * s / steps, prev.y + (c.y - prev.y) * s / steps, Math.max(r, prevR));
      } else disk(c.x, c.y, r);
      prev = c; prevR = r;
    }
  }

  private sampleFine(k: number) {
    const x = k % FINE, y = (k - x) / FINE;
    let face = this.fFace, i = this.fai + x - FINE / 2, j = this.faj + y - FINE / 2;
    if (i < 0 || j < 0 || i >= N || j >= N) { const t = tileOf(this.finePoint(x + 0.5, y + 0.5)); face = t.face; i = t.i; j = t.j; }
    const o = this.one;
    this.fineSample!(face, i, j, o);
    // Unsampled cells are rock to the check; a sampled cell never takes the UNSAMPLED value.
    this.fTile![k] = o.tile === UNSAMPLED ? Tile.Mountain : o.tile;
    this.fAlt![k] = Math.max(0, Math.min(255, Math.round(o.alt * 4)));
  }

  /**
   * Check the current coarse route on the tiles. True when settled (a way through, or out of tries);
   * false when a new coarse route was planned and its band queued.
   */
  private checkFine() {
    const tile = this.fTile!, alt = this.fAlt!;
    const walk = new Uint8Array(tile.length);
    for (let k = 0; k < tile.length; k++) walk[k] = tile[k] === UNSAMPLED ? Tile.Mountain : tile[k];
    for (const a of this.avoid) {
      const c = this.fineCell(a);
      if (!c) continue;
      for (let y = Math.max(0, Math.floor(c.y - AVOID_R)); y <= Math.min(FINE - 1, Math.ceil(c.y + AVOID_R)); y++)
        for (let x = Math.max(0, Math.floor(c.x - AVOID_R)); x <= Math.min(FINE - 1, Math.ceil(c.x + AVOID_R)); x++)
          if ((x + 0.5 - c.x) ** 2 + (y + 0.5 - c.y) ** 2 < AVOID_R * AVOID_R) walk[y * FINE + x] = Tile.Mountain;
    }
    const s = this.fineCell(this.from)!;
    const start: Cell = { x: Math.max(0, Math.min(FINE - 1, Math.floor(s.x))), y: Math.max(0, Math.min(FINE - 1, Math.floor(s.y))) };
    const fl = flood(walk, FINE, start, FINE * FINE, alt, TILE_COST);
    const endP = this.path[this.path.length - 1], e = this.fineCell(endP);
    const end = e && e.x >= 0 && e.y >= 0 && e.x < FINE && e.y < FINE ? { x: Math.floor(e.x), y: Math.floor(e.y) } : null;
    const reached = (c: { x: number; y: number }, r: number) => {
      let best = -1, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = Math.floor(c.x) + dx, y = Math.floor(c.y) + dy;
        if (x < 0 || y < 0 || x >= FINE || y >= FINE) continue;
        const k = y * FINE + x;
        if (fl.dist[k] < Infinity && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = k; }
      }
      return best;
    };
    // The route's end (a goal tile, or a coarse cell centre: any reached tile close by will do).
    const hit = end ? reached(end, this.plan!.kind === 'goal' ? 1 : 2) : -1;
    if (hit >= 0) { this.adoptFine(fl, hit); return true; }
    // Stalled: the last coarse cell the tiles reach; block the next few (rock or a corridor whose
    // trail does not go that way) and plan again.
    const cells = this.plan!.cells;
    let last = 0;
    for (let n = 0; n < cells.length; n++) { const c = this.fineCell(this.path[n]); if (c && reached(c, 3) >= 0) last = n; }
    if (this.tries >= TRIES || last >= cells.length - 1) return this.settleNearest(fl, end);
    let blockedAny = false;
    for (let n = last + 1; n < Math.min(cells.length, last + 4); n++) {
      const c = cells[n], k = c.y * LONG + c.x;
      if (n === cells.length - 1 && this.plan!.kind === 'goal' && n > last + 1) break;   // keep the goal itself while cells before it can go
      if (this.tiles[k] !== Tile.Mountain) { this.tiles[k] = Tile.Mountain; blockedAny = true; }
    }
    if (!blockedAny) return this.settleNearest(fl, end);
    this.planCoarse();
    if (!this.path.length) return this.settleNearest(fl, end);
    this.queueBand();
    return false;
  }

  /** No way through on the tiles: the walkable tile nearest the route's end (the honest 'nearest'). */
  private settleNearest(fl: ReturnType<typeof flood>, end: { x: number; y: number } | null) {
    const goal = end ?? (() => { const c = this.fineCell(this.goal!); return c ? { x: c.x, y: c.y } : { x: FINE / 2, y: FINE / 2 }; })();
    let best = fl.start, bd = Infinity;
    for (let k = 0; k < fl.dist.length; k++) {
      if (!(fl.dist[k] < Infinity)) continue;
      const x = k % FINE, y = (k - x) / FINE, d = Math.hypot(x - goal.x, y - goal.y) + fl.dist[k] * 1e-3;
      if (d < bd) { bd = d; best = k; }
    }
    // Repeated coarse guesses can all cross the same sheer ledge. Their narrow
    // bands never sample the walk around its end. Join the two sides with a
    // wider search before handing the party a dead end. Keep the original
    // endpoint so the next flood must still reach the far side.
    if (!this.widened && end) {
      this.widened = true;
      this.queueDisk(best % FINE, Math.floor(best / FINE), FLANK_RADIUS);
      if (this.qAt < this.queue.length) return false;
    }
    this.adoptFine(fl, best);
    this.plan = { cells: this.plan!.cells, kind: 'nearest', turn: 0 };
    return true;
  }

  /** Follow the checked route from `from` to fine cell k from now on. */
  private adoptFine(fl: ReturnType<typeof flood>, k: number) {
    const cells = traceRoute(fl, { x: k % FINE, y: Math.floor(k / FINE) });
    if (!cells.length) return;
    const last = this.path[this.path.length - 1];
    this.path = cells.map(c => this.finePoint(c.x + 0.5, c.y + 0.5));
    this.path[0] = this.from;
    if (this.plan!.kind === 'goal' && angle(this.path[this.path.length - 1], last) * RADIUS < 1.5) this.path[this.path.length - 1] = last;
    this.fine = true;
  }

  // ---- following ---------------------------------------------------------------------------

  /** The route still ahead of p (from the point after the nearest one on it): the Map's dotted line and the ETA. */
  ahead(p: V3) {
    this.track(p);
    return this.path.slice(this.at + 1);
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

  /** The point LEAD (FINE_LEAD on a checked route) tiles on along the route from where the party is (the end once close). */
  waypoint(p: V3, ok?: (q: V3) => boolean): V3 | null {
    if (!this.path.length) return null;
    this.track(p);
    const at = (lead: number) => {
      for (let i = this.at; i < this.path.length; i++) if (angle(p, this.path[i]) * RADIUS >= lead) return this.path[i];
      return this.path[this.path.length - 1];
    };
    const far = at(this.fine ? FINE_LEAD : LEAD);
    if (!ok || ok(far)) return far;
    // The point a lead ahead may lie where the party's own planner finds no direct way (a ridge the checked
    // route crosses on a step the chart calls too steep, a cell on a cliff edge): that waypoint flips between
    // a short walk and a long way round as the chart re-centres, and the party turns back and forth for ever
    // (Todd 2026-12-12). Take the farthest point on the route up to there that it can walk to straight.
    for (const lead of SHORT_LEADS) {
      const q = at(lead);
      if (ok(q)) return q;
    }
    return far;
  }

  /** Advance the nearest-point index (searching a little back and well ahead). */
  private track(p: V3) {
    let best = this.at, bd = Infinity;
    const back = this.fine ? 12 : 3, ahead = this.fine ? 60 : 40;
    for (let i = Math.max(0, this.at - back); i < Math.min(this.path.length, this.at + ahead); i++) {
      const d = angle(p, this.path[i]);
      if (d < bd) { bd = d; best = i; }
    }
    this.at = best;
  }
}
