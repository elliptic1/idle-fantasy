// The ship keeps to the water (Todd 2026-12-21: "The ship is on land"). A voyage's route (ports.ts) comes
// from a chart of ~3,200-tile cells that shows no islands, so its legs cross land every few hundred tiles.
// The pilot looks at the real tiles just ahead and leads the ship round what lies there; refloat puts a
// ship found ashore (the offline walk sails straight on; old saves) back on the water farther along.
// Pure and seeded, no DOM (tests/pilot.test.ts).
import { inMoat } from './ember-isle';
import { wetAt } from './gen';
import { angle, norm, RADIUS, tangent, walk, type V3 } from './sphere';

/** How far ahead (tiles) the pilot looks, and how often (tiles sailed) it looks again. */
export const PILOT_LOOK = 300, PILOT_EVERY = 100;
/** Farthest along the route (tiles) the water past an island is looked for. */
const REACH = 9000;
/** How far on (tiles) a new route starts; search grid (tiles a cell), its size limit (cells opened), and room kept on each side of the hull. */
const HOLD = 40, CELL = 20, MOST = 9000, SIDE = 4;

const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
const toward = (a: V3, b: V3) => tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The point `on` tiles along f and `off` tiles along s from p (flat: fine over a few thousand tiles). */
const at = (p: V3, f: V3, s: V3, on: number, off: number): V3 => {
  const a = on / RADIUS, b = off / RADIUS;
  return norm([p[0] + f[0] * a + s[0] * b, p[1] + f[1] * a + s[1] * b, p[2] + f[2] * a + s[2] * b]);
};

/** Water the ship floats on at p. */
export const floats = (seed: number, p: V3) => wetAt(seed, p) && !inMoat(seed, p);

/** Out on open water: afloat, with water all round close by and most of the way round farther out (no pond). */
function open(seed: number, p: V3) {
  if (!floats(seed, p)) return false;
  const f = tangent(p, Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), s = cross(p, f);
  let far = 0;
  for (let k = 0; k < 8; k++) {
    const c = Math.cos(k * Math.PI / 4), n = Math.sin(k * Math.PI / 4);
    if (!floats(seed, at(p, f, s, c * 8, n * 8))) return false;
    if (floats(seed, at(p, f, s, c * 60, n * 60))) far++;
  }
  return far >= 6;
}

/** Where a ship coming from `from` lies to visit the place at q: on it, or on the nearest roomy water (an isle's shore) within `most` tiles. */
export function alongside(seed: number, from: V3, q: V3, most = 48): V3 | null {
  const f = tiles(q, from) > 1e-6 ? toward(q, from) : tangent(q, Math.abs(q[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), s = cross(q, f);
  const roomy = (p: V3) => floats(seed, p) && [0, 1, 2, 3, 4, 5, 6, 7].every(k => floats(seed, at(p, f, s, 5 * Math.cos(k * Math.PI / 4), 5 * Math.sin(k * Math.PI / 4))));
  if (roomy(q)) return q;
  // Rings outward, each from the side the ship comes from.
  for (let r = 2; r <= most; r += 2) {
    const n = Math.max(4, Math.ceil(Math.PI * r / 3));
    for (let k = 0; k <= n; k++) for (const e of k ? [1, -1] : [1]) {
      const a = e * k / n * Math.PI, p = at(q, f, s, r * Math.cos(a), r * Math.sin(a));
      if (roomy(p)) return p;
    }
  }
  return null;
}

/** Is the straight run from a to b water, with room for the hull (but for the first and last few tiles)? */
export function clearRun(seed: number, a: V3, b: V3) {
  const d = tiles(a, b);
  if (d < 1e-6) return true;
  const f = toward(a, b), s = cross(a, f);
  for (let t = 3; t < d; t += 3) {
    if (!floats(seed, at(a, f, s, t, 0))) return false;
    if (t > 12 && d - t > 12 && (!floats(seed, at(a, f, s, t, SIDE)) || !floats(seed, at(a, f, s, t, -SIDE)))) return false;
  }
  return true;
}

/** Coming in to or casting off from a dock (tiles): there alone the ship may cross the shore. */
export const DOCKING = 12;
interface Voyage { from: { p: V3 }; to: { p: V3 }; route: V3[] }
export const atEnds = (v: Voyage, p: V3) => tiles(p, v.from.p) < DOCKING || tiles(p, v.to.p) < DOCKING;

/** A ship found ashore under way: moved on to the next open water of its voyage, or the mooring at its end (0: it is afloat). Tiles moved. */
export function refloatVoyage(seed: number, w: { p: V3; f: V3; voyage?: Voyage }): number {
  const v = w.voyage;
  if (!v?.route.length || atEnds(v, w.p) || floats(seed, w.p)) return 0;
  const from = w.p, got = refloat(seed, from, v.route);
  if (got) { w.p = got.p; v.route = got.route; } else { w.p = v.route[Math.max(0, v.route.length - 2)]; v.route = v.route.slice(-1); }
  const q = v.route[0];
  w.f = tiles(w.p, q) > 1e-6 ? toward(w.p, q) : tangent(w.p, w.f);
  return got ? got.tiles : tiles(from, w.p);
}

/** Points along the route from p, `step` tiles apart; `skip` is how many waypoints lie before each. */
function* along(p: V3, route: readonly V3[], step: number, reach: number): Generator<{ p: V3; skip: number; t: number }> {
  let a = p, t = 0;
  for (let k = 0; k < route.length; k++) {
    const d = tiles(a, route[k]);
    if (d > 1e-6) {
      const f = toward(a, route[k]);
      for (let u = step; u < d; u += step) { if (t + u > reach) return; yield { p: walk(a, f, u).p, skip: k, t: t + u }; }
    }
    t += d; a = route[k];
    if (t > reach) return;
    yield { p: a, skip: k, t };
  }
}

/** Waypoints on the water from p to `to`, or null when the search finds none. */
function* round(seed: number, p: V3, to: V3): Generator<void, V3[] | null> {
  const f = toward(p, to), s = cross(p, f), D = tiles(p, to), W = 4096;
  const spot = (i: number, j: number) => at(p, f, s, i * CELL, j * CELL);
  const left = (i: number, j: number) => Math.hypot(D - i * CELL, j * CELL);
  type Node = { i: number; j: number; g: number; h: number; from: Node | null };
  const best = new Map<number, number>([[0, 0]]), done = new Set<number>(), key = (i: number, j: number) => i * W + j;
  const heap: Node[] = [];
  const push = (e: Node) => { heap.push(e); let i = heap.length - 1; while (i) { const q = (i - 1) >> 1; if (heap[q].h <= heap[i].h) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].h < heap[m].h) m = l; if (r < heap.length && heap[r].h < heap[m].h) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
    }
    return top;
  };
  push({ i: 0, j: 0, g: 0, h: D, from: null });
  while (heap.length && done.size < MOST) {
    const c = pop(), k = key(c.i, c.j);
    if (done.has(k)) continue;
    done.add(k);
    if (done.size % 8 === 0) yield;
    const here = c.from ? spot(c.i, c.j) : p;
    if (left(c.i, c.j) < CELL * 1.5 && clearRun(seed, here, to)) {
      const pts = [to];
      for (let n: Node | null = c; n; n = n.from) pts.push(n.from ? spot(n.i, n.j) : p);
      pts.reverse();
      // Pulled straight wherever the water allows.
      const out: V3[] = [];
      for (let a = 0; a < pts.length - 1;) {
        let b = a + 1;
        while (b + 1 < pts.length && clearRun(seed, pts[a], pts[b + 1])) b++;
        out.push(pts[b]); a = b;
      }
      return out;
    }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = c.i + di, j = c.j + dj, n = key(i, j), g = c.g + CELL * Math.hypot(di, dj);
      if (done.has(n) || g >= (best.get(n) ?? Infinity)) continue;
      if (!clearRun(seed, here, spot(i, j))) continue;
      best.set(n, g);
      push({ i, j, g, h: g + left(i, j) * 1.3, from: c });
    }
  }
  return null;
}

/**
 * The route from p with its next stretch led round the land in the way: the same route when the way
 * ahead is clear, a new one with waypoints round the land, or null when no way round was found. The
 * route's last point is the dock, ashore: the ship is led as far as the mooring before it. A search can
 * take a second on a phone, so it yields as it goes: the ship sails on meanwhile, no farther than `hold`,
 * the clear point ahead that the new route starts from.
 */
export function* pilotSteps(seed: number, p: V3, route: V3[]): Generator<V3, V3[] | null> {
  const sea = route.slice(0, -1);
  let a = p, seen = 0, blocked = false;
  for (const q of sea) {
    const d = tiles(a, q), b = seen + d > PILOT_LOOK ? walk(a, toward(a, q), PILOT_LOOK - seen).p : q;
    if (!clearRun(seed, a, b)) { blocked = true; break; }
    seen += d; a = q;
    if (seen >= PILOT_LOOK) break;
  }
  if (!blocked) return route;
  const ahead = walk(p, toward(p, sea[0]), Math.min(HOLD, tiles(p, sea[0]))).p;
  const hold = clearRun(seed, p, ahead) && floats(seed, ahead) ? ahead : p;
  yield hold;
  // The first open water past the land; failing that (a lagoon, a walled bay) some farther on.
  let land = false, tries = 0, next = 0;
  for (const q of along(p, sea, 10, REACH)) {
    const last = q.skip === sea.length - 1 && tiles(q.p, sea[q.skip]) < 1;
    if (!last && !floats(seed, q.p)) { land = true; continue; }
    if (!last && (q.t < next || (!land && q.t < PILOT_LOOK) || !open(seed, q.p))) continue;
    const search = round(seed, hold, q.p);
    let s = search.next();
    while (!s.done) { yield hold; s = search.next(); }
    if (s.value) return [hold, ...s.value, ...route.slice(last ? q.skip + 1 : q.skip)];
    if (++tries >= 2) return null;
    next = q.t + 400;
  }
  return null;
}
/** pilotSteps in one go. */
export function pilot(seed: number, p: V3, route: V3[]): V3[] | null {
  const run = pilotSteps(seed, p, route);
  for (;;) { const s = run.next(); if (s.done) return s.value; }
}

/**
 * The first open water along the route from p (a ship ashore) and the route left from there; with
 * `past`, the first beyond the land ahead (a ship shut in). Null when there is none before the dock.
 */
export function refloat(seed: number, p: V3, route: readonly V3[], past = false): { p: V3; route: V3[]; tiles: number } | null {
  let land = !past;
  for (const q of along(p, route, 10, Infinity)) {
    if (!floats(seed, q.p)) land = true;
    else if (land && open(seed, q.p)) return { p: q.p, route: route.slice(q.skip), tiles: q.t };
  }
  return null;
}
