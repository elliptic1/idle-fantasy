// Long-range routing (t388u): a coarse grid of the land around the party, built a little each
// frame, for ranges far bigger than the 96-tile chart (a horseshoe of mountains with the goal in
// its bend). The route itself is then searched tile by tile (below) and the party follows it: waypoints ~14 tiles ahead, which the chart's own planner (path.ts
// planRoute) walks to.
//
// The tile search. The coarse grid cannot see whether a switchback really connects, nor a canyon's walls,
// a river or a butte. It used to be trusted anyway: a band of tiles along the coarse route was checked, the
// cells where that stalled were blocked, and after ten guesses the party was sent to a dead end or told
// there was no way; and the tiles checked were the land BEFORE canyons and rivers were cut into it, so a
// party on a canyon's rim went round and round on routes down a wall it could not walk (Todd 2026-12-22:
// "having trouble getting down this cliff. Going around and around"). Now the coarse grid is only a hint
// for the direction: the route is an A* over the very tiles the walk uses (gen.ts groundSample), with the
// walk's own rules (climb costs, blocked terrain, and ocean access), over the whole window. A way
// that exists inside it is found, and 'nearest' means the goal really is walled in.
import { baseTerrain, broadAltitudeAt, BLOCKED, CHUNK, elevation, groundChunk, groundSample, partyTile, planet, Tile, TILE_KINDS, WATER } from './gen';
import { inMoat, nearMoat } from './ember-isle';
import { climbCost, cornerOk, flood, planRoute, TILE_COST, tooSteep, type RoutePlan } from './path';
import { angle, cross, dot, fromFace, N, norm, RADIUS, scale, sub, tangent, tileOf, walk, type V3 } from './sphere';
import { allowed, WADE_RANGE, WADE_SPEED, WaterKind, type Vehicles } from './water';

/** Cells across, and tiles per cell: 80 x 6 = 480 tiles, about 3.5 minutes of walking each way. */
export const LONG = 80;
export const CELL = 6;
/** Waypoints are picked this many tiles along the route (well inside the 96-tile chart). */
const LEAD = 30;
/** Along a route checked tile by tile, waypoints are this close: the chart planner walks to each one on the checked way. */
export const FINE_LEAD = 14;
/** Nearer leads tried, in turn, when the waypoint a lead ahead has no direct way to it on the chart (waypoint's ok). */
export const SHORT_LEADS = [10, 7, 4.5, 2.5];
/** (Corner to corner first: with a tile search to follow, two clear corners are enough of a hint.) */
const QUAD = [[0.25, 0.25], [0.75, 0.75], [0.25, 0.75], [0.75, 0.25]];
/** Coarse cell costs: a range crossed by a switchback trail (Road) is passable at about the trail's
 *  extra length (its legs zig-zag across the corridor), so it is taken when going round is longer. */
const LONG_COST = new Float32Array(TILE_KINDS).fill(1);
LONG_COST[Tile.Road] = 3;
/** Tiles across the tile search's grid (the coarse grid's span). */
export const FINE = LONG * CELL;
/** The hint: what a coarse cell of rock costs per tile (it may well have a way through the tiles do show). */
const HINT_COST = new Float32Array(TILE_KINDS).fill(1);
HINT_COST[Tile.Road] = 2; HINT_COST[Tile.Mountain] = 6;
/** Tiles kept clear of the grid's edge by a route that leaves it, and the least it must get the party on. */
const EDGE = 3, EXIT_MIN = 60;
/** A goal farther off than this is aimed at by a point this far on the way to it: a flat grid cannot place one round the globe. */
const AIM = 5000;
/** A dead end to avoid (request's `avoid`): ground within this many tiles of it is rock to the plan, except near the start. */
export const AVOID_R = 30;
const UNSAMPLED = 255;
/** Water on the way: the boats the party has, and whether the open sea may be crossed (a goal over the sea). */
export interface RouteWater { v: Vehicles | undefined; sea: boolean }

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
  /** The goal, or AIM tiles on the way to a far one (past 90 degrees the grid's projection put it behind the party, which then walked away from it). */
  private aim: V3 = [0, 0, 1];
  plan: RoutePlan | null = null;
  path: V3[] = [];
  /** The route was searched tile by tile: every step of it can be walked. */
  fine = false;
  private anchor: V3 = [0, 0, 1];
  private e1: V3 = [1, 0, 0];
  private e2: V3 = [0, 1, 0];
  private next = 0;
  private side = 0;
  private from: V3 = [0, 0, 1];
  private at = 0;
  private final = false;
  private avoid: V3[] = [];
  private water: RouteWater | null = null;
  private over = false;
  /** With `over`: ground the goal can be walked to from, just across from the plan's end (else null). */
  landing: V3 | null = null;
  // The tile search: a tile-aligned grid (like a stream.ts Chart) FINE tiles across round `from`.
  private fTile: Uint8Array | null = null;
  private fAlt!: Uint8Array;
  /** Walking class per cell (fTile with deep water the party cannot cross as Cliff), UNSAMPLED until looked at. */
  private fWalk!: Uint8Array;
  private g!: Float32Array; private came!: Int32Array; private closed!: Uint8Array;
  private heapF: number[] = []; private heapI: number[] = [];
  private hint: Float32Array | null = null;
  private target: { x: number; y: number; goal: boolean } | null = null;
  private startK = 0;
  /** The goal's own side, searched once the party's is exhausted: closed in, or open past the window? */
  private pocket: { queue: number[]; seen: Uint8Array } | null = null;
  private fFace = 0; private fai = 0; private faj = 0;
  private fAnchor: V3 = [0, 0, 1];
  private fex: V3 = [1, 0, 0]; private fey: V3 = [0, 1, 0];
  private g00 = 1; private g01 = 0; private g11 = 1; private det = 1;
  private refining = false;
  /** Planning over ground already read (restart): quick. */
  again = false;
  private readonly made: ConstructorParameters<typeof LongRoute>;
  /** The tiles come from the game's own chunks (no sampler of a test's). */
  private readonly chunky: boolean;
  private readonly one = { tile: 0, alt: 0 };

  /** sample(p): terrain under p. baseTerrain (~0.06 ms) by default: mountains, no rivers. */
  /** `corridor(p)`: p is in a pass for an optional custom sampler. */
  /** `fineSample`: tile class and altitude of a tile for the tile search (gen.groundSample by default; none with a custom `sample` unless given). */
  private readonly corridor: (p: V3) => boolean;
  private readonly fineSample: FineSampler | null;
  /** `altitude(p)`: altitude (tiles) under p for the climb costs (gen.broadAltitudeAt by default; level with a custom `sample` unless given). */
  private readonly altitude: ((p: V3) => number) | null;
  constructor(readonly seed: number, private readonly sample?: (p: V3) => number, corridor?: (p: V3) => boolean, fineSample?: FineSampler | null, altitude?: ((p: V3) => number) | null) {
    this.made = [seed, sample, corridor, fineSample, altitude];
    this.altitude = altitude !== undefined ? altitude : sample ? null : p => { const t = tileOf(p); return broadAltitudeAt(seed, t.face, t.i, t.j); };
    this.corridor = corridor ?? (() => false);
    this.chunky = fineSample === undefined && !sample;
    this.fineSample = fineSample !== undefined ? fineSample : sample ? null : (face, i, j, out) => groundSample(seed, face, i, j, out);
  }

  /**
   * Start a coarse plan from `from` toward `to`, keeping to `side`; `final`: `to` is a real destination (see planRoute).
   * `avoid`: dead ends found on the way (world.ts updateLong): the plan keeps AVOID_R tiles off each.
   * `water`: what water stops the party (none given: water is no obstacle).
   * `over`: a goal in the window with no way to it there (walled in, or only by a way round past the window) is
   * climbed over to: the plan ends where the rock between is thin and near ('nearest'), `landing` is the ground across it.
   */
  request(from: V3, to: V3, side = 0, final = false, avoid: V3[] = [], water: RouteWater | null = null, over = false) {
    this.final = final; this.water = water; this.over = over; this.landing = null;
    this.avoid = avoid.filter(a => angle(a, from) * RADIUS > AVOID_R + 6);
    this.anchor = from;
    const ref: V3 = Math.abs(from[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    this.e1 = norm(cross(ref, from));
    this.e2 = cross(from, this.e1);
    this.aim = angle(from, to) * RADIUS > AIM ? walk(from, tangent(from, sub(to, from)), AIM).p : to;
    this.goal = to; this.from = from; this.side = side;
    this.plan = null; this.path = []; this.at = 0; this.fine = false;
    this.next = 0; this.refining = false; this.target = null; this.again = false;
    this.state = 'building';
  }

  /**
   * The party has walked on from where this plan starts (it takes seconds to work out): plan again from `from`, over the
   * ground already read, which takes a moment. False when that ground does not serve (too near the window's edge, a dead
   * end to avoid close by, no tile search): request anew.
   */
  restart(from: V3): boolean {
    if (!this.fineSample || !this.goal || !this.target || this.next < LONG * LONG) return false;
    const c = this.fineCell(from), m = FINE / 4;
    if (!c || c.x < m || c.y < m || c.x >= FINE - m || c.y >= FINE - m) return false;
    if (this.avoid.some(a => angle(a, from) * RADIUS < AVOID_R + 6)) return false;
    this.from = from; this.at = 0; this.landing = null;
    this.pocket = null; this.wall = null; this.path = []; this.fine = false;
    this.refining = true; this.state = 'building'; this.again = true;
    this.beginSearch(Math.floor(c.y) * FINE + Math.floor(c.x));
    return true;
  }
  /** The goal itself lies in the window the tiles were searched in (else the plan is for the way there as far as it goes). */
  get sees() { return !!this.target?.goal; }
  /** Tiles from where the plan starts to p. */
  startedFrom(p: V3) { return angle(this.from, p) * RADIUS; }

  /** Another planner over the same ground. */
  another() { return new LongRoute(...this.made); }

  cancel() { this.state = 'idle'; this.goal = null; this.plan = null; this.path = []; this.fine = false; this.refining = false; }

  /** Surface point at (x, y) in coarse cells (cell centres at +0.5). */
  point(x: number, y: number, cx = 0.5, cy = 0.5): V3 {
    const u = (x + cx - LONG / 2) * CELL / RADIUS, v = (y + cy - LONG / 2) * CELL / RADIUS, a = this.anchor;
    return norm([a[0] + u * this.e1[0] + v * this.e2[0], a[1] + u * this.e1[1] + v * this.e2[1], a[2] + u * this.e1[2] + v * this.e2[2]]);
  }

  /** Whether p lies inside the coarse grid. */
  inGrid(p: V3) { if (dot(p, this.anchor) <= 0) return false; const c = this.cell(p); return c.x >= 0 && c.y >= 0 && c.x < LONG && c.y < LONG; }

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
      for (let c = 0; c < 4 && (c < 2 || hits || moat || !this.fineSample); c++) {
        const [u, v] = QUAD[c], q = this.point(x, y, u, v);
        const t = this.sample ? this.sample(q) : baseTerrain(this.seed, q);
        if (this.sample) hits += BLOCKED[t];
        else if (t === Tile.Sea && !this.water?.sea) hits++;
        else hits += BLOCKED[partyTile(t, t === Tile.Mountain ? this.altitude?.(q) ?? Infinity : 0)];
        if (moat && inMoat(this.seed, q)) lava++;
      }
      this.tiles[this.next] = lava ? Tile.Mountain : hits < 2 ? Tile.Ground : this.sample && this.corridor(this.point(x, y)) ? Tile.Road : Tile.Mountain;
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
    while (!this.searchStep()) if (++done >= cells || performance.now() - t0 > budgetMs) return false;   // (any step may read a new chunk: ~2 ms)
    return this.finish();
  }

  private finish() {
    this.refining = false; this.pocket = null; this.wall = null;
    this.state = 'ready';
    return true;
  }

  private planCoarse() {
    const s = this.cell(this.from), g = this.cell(this.aim);
    const start = { x: Math.max(0, Math.min(LONG - 1, Math.floor(s.x))), y: Math.max(0, Math.min(LONG - 1, Math.floor(s.y))) };
    this.plan = planRoute(this.tiles, LONG, start, g, this.side, this.final, LONG * LONG, undefined, LONG_COST, undefined, this.altitude ? { alt: this.alts, per: CELL } : undefined);
    this.path = this.plan.cells.map(c => this.point(c.x, c.y));
    this.path[0] = this.from;
    if (this.plan.kind === 'goal') this.path[this.path.length - 1] = this.goal!;
  }

  // ---- the tile search ------------------------------------------------------------------------

  /** Set up the tile grid round `from` (tile-aligned on from's face, as stream.ts Chart), the target and the hint. */
  private startFine() {
    this.refining = true; this.pocket = null; this.wall = null;
    const nn = FINE * FINE;
    if (!this.fTile) {
      this.fTile = new Uint8Array(nn); this.fAlt = new Uint8Array(nn); this.fWalk = new Uint8Array(nn);
      this.g = new Float32Array(nn); this.came = new Int32Array(nn); this.closed = new Uint8Array(nn);
    }
    this.fTile.fill(UNSAMPLED); this.fWalk.fill(UNSAMPLED);
    const t = tileOf(this.from);
    this.fFace = t.face; this.fai = t.i; this.faj = t.j;
    this.fAnchor = fromFace(t.face, t.i + 0.5, t.j + 0.5);
    this.fex = scale(sub(fromFace(t.face, t.i + 1, t.j + 0.5), fromFace(t.face, t.i, t.j + 0.5)), RADIUS);
    this.fey = scale(sub(fromFace(t.face, t.i + 0.5, t.j + 1), fromFace(t.face, t.i + 0.5, t.j)), RADIUS);
    this.g00 = dot(this.fex, this.fex); this.g01 = dot(this.fex, this.fey); this.g11 = dot(this.fey, this.fey);
    this.det = this.g00 * this.g11 - this.g01 * this.g01;
    // The goal itself when it lies in the window, whatever the coarse grid makes of it; else the last
    // point of the coarse route inside the window.
    const inside = (c: { x: number; y: number } | null) => !!c && c.x >= EDGE && c.y >= EDGE && c.x < FINE - EDGE && c.y < FINE - EDGE;
    let end = this.goal!, c = this.fineCell(end);
    const goal = inside(c);
    for (let n = this.path.length - 1; !inside(c) && n >= 0; n--) { end = this.path[n]; c = this.fineCell(end); }
    this.target = c ? { x: Math.floor(c.x), y: Math.floor(c.y), goal } : null;
    // Steps from the target back over the coarse grid: rock is dear there, not shut.
    const h = this.cell(end), clampL = (v: number) => Math.max(0, Math.min(LONG - 1, Math.floor(v)));
    const down = this.alts.map(a => -a);   // searched from the far end, so up is down
    const walk = this.tiles.map(k => k === Tile.Mountain ? Tile.Marsh : k), cost = HINT_COST.slice();
    cost[Tile.Marsh] = HINT_COST[Tile.Mountain];
    this.hint = flood(walk, LONG, { x: clampL(h.x), y: clampL(h.y) }, LONG * LONG, undefined, cost, undefined, this.altitude ? { alt: down, per: CELL } : undefined).dist;
    this.beginSearch((FINE / 2) * FINE + FINE / 2);
  }

  private beginSearch(start: number) {
    this.g.fill(Infinity); this.came.fill(-1); this.closed.fill(0);
    this.heapF = []; this.heapI = [];
    this.startK = start;
    this.look(this.startK);
    this.g[this.startK] = 0;
    this.push(this.guess(this.startK), this.startK);
  }

  private push(f: number, i: number) {
    const F = this.heapF, I = this.heapI;
    let k = F.length;
    F.push(f); I.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (F[p] <= f) break;
      F[k] = F[p]; I[k] = I[p]; k = p;
    }
    F[k] = f; I[k] = i;
  }
  private pop() {
    const F = this.heapF, I = this.heapI, top = I[0], lf = F.pop()!, li = I.pop()!, n = F.length;
    if (n) {
      let k = 0;
      for (;;) {
        const a = 2 * k + 1, b = a + 1;
        if (a >= n) break;
        const c = b < n && F[b] < F[a] ? b : a;
        if (F[c] >= lf) break;
        F[k] = F[c]; I[k] = I[c]; k = c;
      }
      F[k] = lf; I[k] = li;
    }
    return top;
  }

  /** Walking tiles left from cell k by the hint (between the coarse cells' middles), at least the straight way. */
  private guess(k: number) {
    const x = k % FINE, y = (k - x) / FINE, t = this.target!;
    const dx = Math.abs(x - t.x), dy = Math.abs(y - t.y), oct = Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    if (oct < CELL * 2) return oct;
    const c = this.cell(this.finePoint(x + 0.5, y + 0.5)), cx = c.x - 0.5, cy = c.y - 0.5, x0 = Math.floor(cx), y0 = Math.floor(cy);
    let sum = 0, w = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
      const X = x0 + a, Y = y0 + b;
      if (X < 0 || Y < 0 || X >= LONG || Y >= LONG) continue;
      const d = this.hint![Y * LONG + X], q = Math.abs(1 - a - (cx - x0)) * Math.abs(1 - b - (cy - y0));
      if (d < Infinity) { sum += d * q; w += q; }
    }
    return w > 0 ? Math.max(oct, sum / w * CELL) : oct;
  }

  /** The walking class of cell k (sampled on first look): deep water the party cannot cross is Cliff, a dead end to avoid too. */
  private look(k: number): number {
    const was = this.fWalk[k];
    if (was !== UNSAMPLED) return was;
    this.sampleFine(k);
    let t = this.sample ? this.fTile![k] : partyTile(this.fTile![k], this.fAlt[k] / 4);
    const x = k % FINE, y = (k - x) / FINE;
    if ((this.water || !this.sample) && WATER[t]) {
      // As water.ts classifyWater: deep is further than WADE_RANGE from any dry tile.
      let deep = true;
      for (let v = -WADE_RANGE; deep && v <= WADE_RANGE; v++) for (let u = -WADE_RANGE; u <= WADE_RANGE; u++) {
        const X = x + u, Y = y + v;
        if (X < 0 || Y < 0 || X >= FINE || Y >= FINE) continue;
        const q = Y * FINE + X;
        this.sampleFine(q);
        if (!WATER[this.fTile![q]]) { deep = false; break; }
      }
      const p = deep ? this.finePoint(x + 0.5, y + 0.5) : null;
      const kind = !p ? WaterKind.Shallow : t === Tile.Sea || elevation(this.seed, p) < planet(this.seed).seaLevel ? WaterKind.Ocean : WaterKind.Lake;
      const v = this.water?.v;
      const sea = this.water?.sea ?? false;
      if (kind === WaterKind.Shallow || (kind === WaterKind.Lake && !v?.canoe && !v?.ship)) t = Tile.Shallows;
      else t = (kind === WaterKind.Ocean && sea) || allowed(kind, v, sea) ? Tile.Sea : Tile.Cliff;
    }
    if (this.avoid.length && !BLOCKED[t]) {
      const p = this.finePoint(x + 0.5, y + 0.5);
      if (this.avoid.some(a => angle(p, a) * RADIUS < AVOID_R)) t = Tile.Mountain;
    }
    return this.fWalk[k] = t;
  }

  /** Cells walkable from cell i in one step, by the walk's own rules (path.ts flood): calls out(j, length). */
  private around(i: number, out: (j: number, len: number) => void) {
    const x = i % FINE, y = (i - x) / FINE, alt = this.sample ? this.fAlt : undefined;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= FINE || ny >= FINE) continue;
      const j = ny * FINE + nx, diag = !!(dx && dy);
      if (BLOCKED[this.look(j)] || tooSteep(alt, i, j, diag)) continue;
      if (diag) {
        const a = y * FINE + nx, b = ny * FINE + x;
        if (BLOCKED[this.look(a)] || BLOCKED[this.look(b)] || !cornerOk(alt, i, j, a, b)) continue;
      }
      out(j, diag ? Math.SQRT2 : 1);
    }
  }

  /** One cell of the search. True when the route is settled. */
  private searchStep(): boolean {
    const t = this.target;
    if (!t) return true;
    if (this.wall) return this.wallStep();
    if (this.pocket) return this.pocketStep();
    if (!this.heapF.length) {
      // Everything the party can walk to in the window is known. A goal a tile or so off it (in a
      // building, on a rock) counts as reached. Else: is the goal shut in, or is the way round longer than the window?
      const by = this.nearestReached(t, t.goal ? 2 : 6);
      if (by >= 0) { this.adoptFine(by, t.goal ? 'goal' : 'exit'); return true; }
      const k = t.y * FINE + t.x, seen = new Uint8Array(FINE * FINE);
      if (!t.goal) return this.settleExit();
      if (BLOCKED[this.look(k)]) return this.settleNearest();
      seen[k] = 1;
      this.pocket = { queue: [k], seen };
      return false;
    }
    const i = this.pop();
    if (this.closed[i]) return false;
    this.closed[i] = 1;
    if (Math.max(Math.abs(i % FINE - t.x), Math.abs(Math.floor(i / FINE) - t.y)) <= (t.goal ? 0 : 2)) { this.adoptFine(i, t.goal ? 'goal' : this.plan!.kind === 'goal' ? 'exit' : this.plan!.kind); return true; }
    const g0 = this.g[i], a0 = this.fAlt[i];
    this.around(i, (j, len) => {
      if (this.closed[j]) return;
      const w = this.fWalk[j], c = (len + climbCost((this.fAlt[j] - a0) / 4)) * (w === Tile.Shallows ? 1 / WADE_SPEED : TILE_COST[w]);
      if (g0 + c < this.g[j]) { this.g[j] = g0 + c; this.came[j] = i; this.push(g0 + c + this.guess(j), j); }
    });
    return false;
  }

  private pocketStep(): boolean {
    const { queue, seen } = this.pocket!, i = queue.pop();
    if (i === undefined) return this.over ? this.settleOver(seen) : this.settleNearest();
    const x = i % FINE, y = (i - x) / FINE;
    if (!this.over) if (x < EDGE || y < EDGE || x >= FINE - EDGE || y >= FINE - EDGE) return this.settleExit();
    this.around(i, j => { if (!seen[j]) { seen[j] = 1; queue.push(j); } });
    return false;
  }

  /** The reached cell nearest c within r, or -1. */
  private nearestReached(c: { x: number; y: number }, r: number) {
    let best = -1, bd = Infinity;
    for (let y = Math.max(0, Math.floor(c.y - r)); y <= Math.min(FINE - 1, c.y + r); y++) for (let x = Math.max(0, Math.floor(c.x - r)); x <= Math.min(FINE - 1, c.x + r); x++) {
      const k = y * FINE + x, d = Math.hypot(x - c.x, y - c.y) + this.g[k] * 1e-3;
      if (this.closed[k] && d < bd) { bd = d; best = k; }
    }
    return best;
  }

  /** The goal is walled in (or the party is): the reachable tile nearest it, the honest 'nearest'. */
  private settleNearest() {
    const k = this.nearestReached(this.target!, FINE);
    this.adoptFine(k < 0 ? this.startK : k, 'nearest');
    return true;
  }

  /** Over the rock (request's `over`): from ground the party reaches to ground (`side`) that leads to the goal, by the thinnest wall not far off. */
  private wall: { side: Uint8Array; d: Float32Array; row: number; best: number; bs: number } | null = null;
  private settleOver(side: Uint8Array) {
    this.wall = { side, d: new Float32Array(FINE * FINE), row: 0, best: -1, bs: Infinity };
    return false;
  }
  /** One row at a time (a frame's budget): tiles from each cell to the goal's side (two chamfer passes), then the best cell. */
  private wallStep(): boolean {
    const w = this.wall!, { side, d } = w, pass = Math.floor(w.row / FINE), r0 = w.row++ % FINE;
    const relax = (k: number, q: number, len: number) => { if (d[q] + len < d[k]) d[k] = d[q] + len; };
    const y0 = (pass === 2 ? FINE - 1 - r0 : r0) * FINE, edge = r0 === 0 || r0 === FINE - 1;
    if (pass === 0) for (let k = y0; k < y0 + FINE; k++) d[k] = side[k] ? 0 : 1e6;
    else if (pass === 1) { if (!edge) for (let k = y0 + 1; k < y0 + FINE - 1; k++) { relax(k, k - 1, 1); relax(k, k - FINE, 1); relax(k, k - FINE - 1, 1.414); relax(k, k - FINE + 1, 1.414); } }
    else if (pass === 2) { if (!edge) for (let k = y0 + FINE - 2; k > y0; k--) { relax(k, k + 1, 1); relax(k, k + FINE, 1); relax(k, k + FINE + 1, 1.414); relax(k, k + FINE - 1, 1.414); } }
    else for (let k = y0; k < y0 + FINE; k++) if (this.closed[k]) { const s = d[k] * 6 + this.g[k]; if (s < w.bs) { w.bs = s; w.best = k; } }
    if (w.row < FINE * 4) return false;
    this.wall = null;
    const best = w.best;
    if (best < 0) return this.settleNearest();
    const bx = best % FINE, by = (best - bx) / FINE, r = Math.ceil(d[best]) + 1;
    let to = -1, td = Infinity;
    for (let y = Math.max(0, by - r); y <= Math.min(FINE - 1, by + r); y++) for (let x = Math.max(0, bx - r); x <= Math.min(FINE - 1, bx + r); x++) {
      const k = y * FINE + x, e = Math.hypot(x - bx, y - by);
      if (side[k] && e < td) { td = e; to = k; }
    }
    this.adoptFine(best, 'nearest');
    if (to >= 0) this.landing = this.finePoint(to % FINE + 0.5, Math.floor(to / FINE) + 0.5);
    return true;
  }

  /** The way on lies past the window: leave it by the reached edge that bears best on the goal, on the side already taken. */
  private settleExit() {
    const c = this.fineCell(this.aim), h = FINE / 2, want = c ? Math.atan2(c.y - h, c.x - h) : 0;
    let best = -1, bs = Infinity;
    for (let k = 0; k < this.closed.length; k++) {
      const x = k % FINE, y = (k - x) / FINE;
      if (!this.closed[k] || (x > EDGE && y > EDGE && x < FINE - 1 - EDGE && y < FINE - 1 - EDGE)) continue;
      const a = Math.atan2(y - h, x - h) - want, t = Math.atan2(Math.sin(a), Math.cos(a));
      const s = Math.abs(t) + (this.side && Math.sign(t) !== this.side && Math.abs(t) > 0.3 ? Math.PI : 0) + this.g[k] * 1e-3;
      if (s < bs) { bs = s; best = k; }
    }
    if (best < 0 || this.g[best] < EXIT_MIN) return this.settleNearest();
    this.adoptFine(best, 'exit');
    return true;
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

  private sampleFine(k: number) {
    if (this.fTile![k] !== UNSAMPLED) return;
    const x = k % FINE, y = (k - x) / FINE;
    let face = this.fFace, i = this.fai + x - FINE / 2, j = this.faj + y - FINE / 2;
    if (i < 0 || j < 0 || i >= N || j >= N) { const t = tileOf(this.finePoint(x + 0.5, y + 0.5)); face = t.face; i = t.i; j = t.j; }
    else if (this.chunky) {
      // The game's own ground: the whole chunk at once, as much of it as lies in the window.
      const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), c = groundChunk(this.seed, face, cx, cy);
      const ox = cx * CHUNK - this.fai + FINE / 2, oy = cy * CHUNK - this.faj + FINE / 2;   // the chunk's corner in the window
      for (let v = Math.max(0, -oy); v < CHUNK && oy + v < FINE; v++) for (let u = Math.max(0, -ox); u < CHUNK && ox + u < FINE; u++) {
        const q = (oy + v) * FINE + ox + u, r = v * CHUNK + u;
        this.fTile![q] = c.tiles[r]; this.fAlt[q] = c.alt[r];
      }
      return;
    }
    const o = this.one;
    this.fineSample!(face, i, j, o);
    this.fTile![k] = o.tile;
    this.fAlt![k] = Math.max(0, Math.min(255, Math.round(o.alt * 4)));
  }

  /** Follow the searched route from `from` to cell k from now on. */
  private adoptFine(k: number, kind: RoutePlan['kind']) {
    const cells: V3[] = [];
    for (let i = k; i !== -1; i = this.came[i]) cells.push(this.finePoint(i % FINE + 0.5, Math.floor(i / FINE) + 0.5));
    this.path = cells.reverse();
    this.path[0] = this.from;
    if (kind === 'goal' && this.path.length > 1 && angle(this.path[this.path.length - 1], this.goal!) * RADIUS < 1.5) this.path[this.path.length - 1] = this.goal!;
    this.plan = { cells: this.plan!.cells, kind, turn: this.plan!.turn };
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
