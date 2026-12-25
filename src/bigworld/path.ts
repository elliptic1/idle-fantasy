// A* on the local chart (design §3): 8 neighbours, octile heuristic, node cap, best-partial fallback.
import { BLOCKED, SLOPE_MAX, Tile, TILE_KINDS } from './gen';

/**
 * Cost of a step onto each kind of tile (mountains pass 4): roads and mountain trails are a little
 * cheaper, so a walk over a range takes the switchback trail and a walk across country keeps to roads.
 */
export const TILE_COST = new Float32Array(TILE_KINDS).fill(1);
TILE_COST[Tile.Road] = 0.75;
TILE_COST[Tile.Quicksand] = 2;
/**
 * Steepest step between neighbouring tiles that a walk takes (quarter tiles, as chart altitudes):
 * SLOPE_MAX, plus rounding. A switchback's tiers can lie side by side with a wall of rock between
 * them; this keeps routes on the trail instead of up the wall.
 */
const STEP_Q = SLOPE_MAX * 4 + 1, STEP_QD = SLOPE_MAX * 4 * Math.SQRT2 + 1;
/** True if the step from cell i to neighbour j (diagonal or not) is too steep to walk; never without altitudes. */
export const tooSteep = (alt: ArrayLike<number> | undefined, i: number, j: number, diag: boolean) =>
  !!alt && Math.abs(alt[j] - alt[i]) > (diag ? STEP_QD : STEP_Q);

/**
 * Walking cost of a rise (mountains-wide, Todd 2026-12-12: "climbing a mountain is probably slower than
 * walking around it"): each tile of altitude climbed costs CLIMB_K tiles of level walking, each tile
 * descended DESCEND_K. The planners add it to every step, and the walk (world.ts) goes at
 * 1 / slopeCost(rise per tile), so a route's cost is its walking time and the ETA matches the walk:
 * a route goes round a range unless the pass over it is truly quicker.
 */
export const CLIMB_K = 1.6, DESCEND_K = 0.35;
/** Walking time per tile (x level ground) at `rise` tiles of altitude per tile walked (negative: downhill). */
export const slopeCost = (rise: number) => 1 + (rise > 0 ? CLIMB_K * rise : -DESCEND_K * rise);
/** Extra cost (tiles of level walking) of a step that rises dh tiles. */
export const climbCost = (dh: number) => (dh > 0 ? CLIMB_K * dh : -DESCEND_K * dh);
/** Altitudes for the climb cost only (no step refused), `per` tiles per grid cell: the long route's coarse grid. */
export interface Climb { alt: ArrayLike<number>; per: number }

/**
 * A diagonal step from cell i to cell j past side cells a and b (mountains-wide): the walk going corner to
 * corner really passes through one of them, with straight steps in and out, so one must allow both (a
 * wall of rock between two tiers of a switchback, at either side cell, left the walk sliding up the wrong
 * tier or circling its own cell when the planners and the line of sight took the laxer diagonal step).
 */
export const cornerOk = (alt: ArrayLike<number> | undefined, i: number, j: number, a: number, b: number) =>
  !alt || (!tooSteep(alt, i, a, false) && !tooSteep(alt, a, j, false)) || (!tooSteep(alt, i, b, false) && !tooSteep(alt, b, j, false));

export interface Cell { x: number; y: number }
const SQRT2 = Math.SQRT2;

/** `alt` (quarter tiles): steps steeper than SLOPE_MAX are not taken (tooSteep), as in flood. */
export function astar(tiles: Uint8Array, size: number, start: Cell, goal: Cell, maxNodes = 6000, alt?: ArrayLike<number>): Cell[] {
  const n = size * size;
  const g = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const s = start.y * size + start.x, t = goal.y * size + goal.x;
  const h = (i: number) => {
    const dx = Math.abs(i % size - goal.x), dy = Math.abs(Math.floor(i / size) - goal.y);
    return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
  };
  // Binary heap of (f, index).
  const heapF: number[] = [], heapI: number[] = [];
  const push = (f: number, i: number) => {
    let k = heapF.length;
    heapF.push(f); heapI.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[k] = heapF[p]; heapI[k] = heapI[p];
      k = p;
    }
    heapF[k] = f; heapI[k] = i;
  };
  const pop = () => {
    const top = heapI[0];
    const lf = heapF.pop()!, li = heapI.pop()!;
    if (heapF.length) {
      let k = 0;
      for (;;) {
        const a = 2 * k + 1, b = a + 1;
        if (a >= heapF.length) break;
        const c = b < heapF.length && heapF[b] < heapF[a] ? b : a;
        if (heapF[c] >= lf) break;
        heapF[k] = heapF[c]; heapI[k] = heapI[c];
        k = c;
      }
      heapF[k] = lf; heapI[k] = li;
    }
    return top;
  };
  g[s] = 0;
  push(h(s), s);
  let best = s, bestH = h(s), expanded = 0;
  while (heapF.length && expanded < maxNodes) {
    const i = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    expanded++;
    const hi = h(i);
    if (hi < bestH) { bestH = hi; best = i; }
    if (i === t) { best = i; break; }
    const x = i % size, y = (i - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (closed[j] || BLOCKED[tiles[j]]) continue;
        // No corner cutting past blocked tiles.
        if (dx && dy && (BLOCKED[tiles[y * size + nx]] || BLOCKED[tiles[ny * size + x]])) continue;
        if (tooSteep(alt, i, j, !!(dx && dy))) continue;
        if (dx && dy && !cornerOk(alt, i, j, y * size + nx, ny * size + x)) continue;
        const ng = g[i] + (dx && dy ? SQRT2 : 1) + (alt ? climbCost((alt[j] - alt[i]) / 4) : 0);
        if (ng < g[j]) { g[j] = ng; from[j] = i; push(ng + h(j), j); }
      }
    }
  }
  const out: Cell[] = [];
  for (let i = best; i !== -1; i = from[i]) out.push({ x: i % size, y: Math.floor(i / size) });
  return out.reverse();
}

/** Water the party wades or sails over (walkTiles in water.ts): a sight line between two dry cells never crosses it. */
const wet = (t: number) => t === Tile.Shallows || t === Tile.Sea;
const cellAt = (tiles: Uint8Array, size: number, x: number, y: number) => {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx < 0 || cy < 0 || cx >= size || cy >= size ? -1 : tiles[cy * size + cx];
};

/**
 * True if the straight segment between two chart points crosses no blocked cell. From dry ground to dry
 * ground it also crosses no water (Todd 2026-12-16): the walk aims at the farthest route node in sight,
 * and a sight line over a bay had the party wade out, or board the ship, for a few feet to cut a corner
 * of the beach. Lines that start or end in the water (a ford, a party already afloat) may cross it.
 */
export function lineClear(tiles: Uint8Array, size: number, x0: number, y0: number, x1: number, y1: number, alt?: ArrayLike<number>, crossWater = false) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d * 2.5));
  const dry = !crossWater && !wet(cellAt(tiles, size, x0, y0)) && !wet(cellAt(tiles, size, x1, y1));
  let last = -1;
  for (let k = 0; k <= steps; k++) {
    const x = Math.floor(x0 + (x1 - x0) * k / steps), y = Math.floor(y0 + (y1 - y0) * k / steps);
    if (x < 0 || y < 0 || x >= size || y >= size) return false;
    const i = y * size + x;
    if (BLOCKED[tiles[i]] || (dry && wet(tiles[i]))) return false;
    // A wall of rock between two tiers of a switchback (no blocked tile, just a step) blocks the line too.
    if (last >= 0 && i !== last) {
      const lx = last % size, ly = (last - lx) / size, diag = lx !== x && ly !== y;
      if (tooSteep(alt, last, i, diag)) return false;
      // Past a corner: by a side cell the walk can step into and out of (cornerOk), and not blocked.
      if (diag && (BLOCKED[tiles[ly * size + x]] || BLOCKED[tiles[y * size + lx]] || !cornerOk(alt, last, i, ly * size + x, y * size + lx))) return false;
    }
    last = i;
  }
  return true;
}

/**
 * Every cell reachable from start (Dijkstra, octile steps, no corner cutting), at most maxNodes
 * of them. A blocked start cell is still expanded, so a party standing on a cliff edge walks off it.
 */
export interface Flood { size: number; dist: Float32Array; from: Int32Array; start: number }
export function flood(tiles: Uint8Array, size: number, start: Cell, maxNodes = size * size, alt?: ArrayLike<number>, cost: ArrayLike<number> = TILE_COST, path?: ArrayLike<number>, climb?: Climb): Flood {
  // Climbing costs (slopeCost): the chart's altitudes (quarter tiles), or a coarse grid's own.
  const ca = climb ? climb.alt : alt, cs = climb ? 1 / climb.per : 0.25;
  const n = size * size;
  const dist = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const s = start.y * size + start.x;
  const heapF: number[] = [], heapI: number[] = [];
  const push = (f: number, i: number) => {
    let k = heapF.length;
    heapF.push(f); heapI.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[k] = heapF[p]; heapI[k] = heapI[p];
      k = p;
    }
    heapF[k] = f; heapI[k] = i;
  };
  const pop = () => {
    const top = heapI[0];
    const lf = heapF.pop()!, li = heapI.pop()!;
    if (heapF.length) {
      let k = 0;
      for (;;) {
        const a = 2 * k + 1, b = a + 1;
        if (a >= heapF.length) break;
        const c = b < heapF.length && heapF[b] < heapF[a] ? b : a;
        if (heapF[c] >= lf) break;
        heapF[k] = heapF[c]; heapI[k] = heapI[c];
        k = c;
      }
      heapF[k] = lf; heapI[k] = li;
    }
    return top;
  };
  dist[s] = 0;
  push(0, s);
  let expanded = 0;
  while (heapF.length && expanded < maxNodes) {
    const i = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    expanded++;
    const x = i % size, y = (i - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (closed[j] || BLOCKED[tiles[j]]) continue;
        if (dx && dy && (BLOCKED[tiles[y * size + nx]] || BLOCKED[tiles[ny * size + x]])) continue;
        if (tooSteep(alt, i, j, !!(dx && dy))) continue;
        if (dx && dy && !cornerOk(alt, i, j, y * size + nx, ny * size + x)) continue;
        // A trail cell off its drawn path (Chart.path, pass 6) costs as open ground: the party keeps to the path.
        const cj = path && tiles[j] === Tile.Road && !path[j] ? cost[Tile.Ground] : cost[tiles[j]];
        const nd = dist[i] + ((dx && dy ? SQRT2 : 1) + (ca ? climbCost((ca[j] - ca[i]) * cs) : 0)) * cj;
        if (nd < dist[j]) { dist[j] = nd; from[j] = i; push(nd, j); }
      }
    }
  }
  // Cells pushed but never expanded (node cap) are not known to be reachable by a final route.
  for (let i = 0; i < n; i++) if (!closed[i]) dist[i] = Infinity;
  return { size, dist, from, start: s };
}

/** The route from the flood's start to cell (start first), or [] if the cell was not reached. */
export function traceRoute(fl: Flood, c: Cell): Cell[] {
  const i0 = c.y * fl.size + c.x;
  if (!(fl.dist[i0] < Infinity)) return [];
  const out: Cell[] = [];
  for (let i = i0; i !== -1; i = fl.from[i]) out.push({ x: i % fl.size, y: Math.floor(i / fl.size) });
  return out.reverse();
}

export interface RoutePlan {
  /** Cells from start to the chosen end. */
  cells: Cell[];
  /** 'goal': the goal itself; 'exit': toward the goal by way of the chart edge (around an obstacle
   *  wider than the chart); 'nearest': no way to the goal, this is the reachable cell closest to it. */
  kind: 'goal' | 'exit' | 'nearest';
  /** Signed angle (rad) between the straight bearing to the goal and the chosen exit (0 otherwise). */
  turn: number;
}

/** True if the walkable region around (x, y) does not reach the chart's border (steps too steep to walk, given `alt`, wall it in too). */
function enclosed(tiles: Uint8Array, size: number, x: number, y: number, alt?: ArrayLike<number>) {
  const seen = new Uint8Array(size * size), stack = [y * size + x];
  seen[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop()!, cx = i % size, cy = (i - cx) / size;
    if (cx === 0 || cy === 0 || cx === size - 1 || cy === size - 1) return false;
    for (const j of [i - 1, i + 1, i - size, i + size]) if (!seen[j] && !BLOCKED[tiles[j]] && !tooSteep(alt, i, j, false)) { seen[j] = 1; stack.push(j); }
  }
  return true;
}

/** Exit score added per tile of climb to a chart-edge exit (radians of bearing): 20 tiles up weighs like 0.4 rad off course. */
const EXIT_CLIMB = 0.02;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Plan a walk toward goal on a size x size chart (design §3, t388u). The goal may lie outside the
 * chart. Reachable goal: the shortest route. Otherwise the route leaves by the reachable edge cell
 * whose bearing is closest to the goal's, keeping to `side` (+1 / -1, the sign of `turn`) once a
 * detour is under way, so a long range is walked round one way instead of dithering. With no way
 * out and no way to the goal, the route ends at the reachable cell nearest the goal.
 * `final`: the goal is a real place to reach (a Walk there destination, a chest), not a point on
 * the way. Then a goal in rock, or in a valley the mountains close round within the chart, ends at
 * the nearest reachable cell instead of a detour off the chart.
 * `alt` (chart altitudes, quarter tiles): steps steeper than SLOPE_MAX are not walked (tooSteep).
 */
export function planRoute(tiles: Uint8Array, size: number, start: Cell, goal: { x: number; y: number }, side = 0, final = false, maxNodes = size * size, alt?: ArrayLike<number>, cost: ArrayLike<number> = TILE_COST, path?: ArrayLike<number>, climb?: Climb): RoutePlan {
  const fl = flood(tiles, size, start, maxNodes, alt, cost, path, climb);
  const gx = Math.floor(goal.x), gy = Math.floor(goal.y);
  const inside = gx >= 0 && gy >= 0 && gx < size && gy < size;
  if (inside && fl.dist[gy * size + gx] < Infinity) return { cells: traceRoute(fl, { x: gx, y: gy }), kind: 'goal', turn: 0 };
  // Reachable cell nearest the goal (ties: the shorter walk).
  let near = fl.start, nearD = Infinity;
  const oct = (dx: number, dy: number) => { dx = Math.abs(dx); dy = Math.abs(dy); return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy); };
  for (let i = 0; i < fl.dist.length; i++) {
    if (!(fl.dist[i] < Infinity)) continue;
    const d = oct(i % size - goal.x, Math.floor(i / size) - goal.y) + fl.dist[i] * 1e-3;
    if (d < nearD) { nearD = d; near = i; }
  }
  const sx = start.x, sy = start.y;
  // A goal that cannot be reached and is not worth a detour off the chart: in a valley ringed by
  // mountains that close within the chart, or in rock. Then the nearest point is the honest answer.
  const walled = final && inside && (BLOCKED[tiles[gy * size + gx]] || enclosed(tiles, size, gx, gy, alt));
  if (!walled) {
    const want = Math.atan2(goal.y - sy, goal.x - sx);
    const e0 = 2, e1 = size - 3;
    let best = -1, bestS = Infinity, bestT = 0;
    for (let i = 0; i < fl.dist.length; i++) {
      if (!(fl.dist[i] < Infinity)) continue;
      const x = i % size, y = (i - x) / size;
      if (x !== e0 && x !== e1 && y !== e0 && y !== e1) continue;
      if (Math.hypot(x - sx, y - sy) < 10) continue;
      const t = wrap(Math.atan2(y - sy, x - sx) - want);
      // Keep to the committed side unless this exit is nearly straight on.
      // An exit high up a range (its altitude over the start's) costs a little: what lies past the
      // chart's edge is unknown, and a climb toward it may well end at a wall (the long route checks).
      const up = alt ? Math.max(0, alt[i] - alt[fl.start]) / 4 : 0;
      const s = Math.abs(t) + (side && Math.sign(t) !== side && Math.abs(t) > 0.3 ? Math.PI : 0) + fl.dist[i] * 1e-4 + up * EXIT_CLIMB;
      if (s < bestS) { bestS = s; best = i; bestT = t; }
    }
    if (best >= 0) {
      return { cells: traceRoute(fl, { x: best % size, y: Math.floor(best / size) }), kind: 'exit', turn: bestT };
    }
  }
  return { cells: traceRoute(fl, { x: near % size, y: Math.floor(near / size) }), kind: 'nearest', turn: 0 };
}
