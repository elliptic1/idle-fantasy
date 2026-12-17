// Explore mode (2026-12-10, Todd): "Explore this area" on the World Map sends the party wandering an
// area around a tapped spot on organic random walks until most of it is charted, then it rests
// there. The walk is a chain of waypoints, each picked when the last is reached: nearby, inside the
// area, on passable ground, toward fog not yet lifted (and unvisited places), mostly ahead (no
// doubling back), with a little randomness. Far from the area, the first legs simply head for it.
// Pure: the world (live) and the offline walker give it what the party has seen and where it can go.
import { offset } from './gen';
import { angle, cross, dot, norm, RADIUS, tangent, type V3 } from './sphere';

/** Radius of an explored area in tiles (a few 32-tile chunks: ~40 minutes of idle walking). */
export const EXPLORE_R = 100;
/** The area counts as explored once this share of it has been seen. */
export const EXPLORE_DONE = 0.85;
/** Hard stop on the number of legs (a walled-off area can never reach EXPLORE_DONE). */
/** Offline, an explore walk goes tile by tile (fog and all) for up to this many tiles. */
export const EXPLORE_FINE_TILES = 3000;
export const EXPLORE_MAX_LEGS = 160;
/** Spacing of the coverage samples (tiles). */
const SAMPLE = 8;
/** Waypoints are this far from the party (tiles). */
const STEPS = [16, 26, 38];

export interface ExploreState {
  /** Centre and radius (tiles) of the area, and its region's name (the HUD says "Exploring …"). */
  c: V3; r: number; name: string; region: number;
  /** Legs walked so far, and the most recent waypoints (newest last) so it does not double back. */
  n: number; way: V3[];
  /** When the area counted as explored (ms); the reward is paid once (`paid`). */
  done?: number; paid?: 1;
  /** Share seen when it finished. */
  pct?: number;
  /**
   * Todd 2026-12-16: "after an area is explored they should go off to the next quest location", live
   * and offline. The walk the party was on when exploring began (the main story's chained walk, a Walk
   * there), taken up again when the area is done (exploreDone).
   */
  after?: import('./explore').WorldSave['dest'];
}

/**
 * The area is explored: back to the walk the party was on before (`after`), or none, for the quests to
 * steer (live; quests/engine.ts steerStory). The state stays until the reward is paid (world.ts).
 */
export function exploreDone(w: { dest?: ExploreState['after']; explore?: ExploreState }) {
  const st = w.explore;
  w.dest = st?.after ? structuredClone(st.after) : undefined;
  if (st) st.after = undefined;
}

export interface ExploreEnv {
  /** Has the party seen the ground at p (its fog lifted)? */
  seen(p: V3): boolean;
  /** Can the party stand at p (not sea, not cliff or mountain)? */
  passable(p: V3): boolean;
  /** Places worth a look that the party has not visited yet. */
  pois?: readonly V3[];
  /** Randomness in [0, 1). */
  rnd(): number;
}

/**
 * Explore This Area on a far-off spot (Todd 2026-12-13): the trip to the area is a plain journey, like
 * Go Here (the "-> Area · 2 h" bar, Hurry with gems, the long offline road, arrival), under this
 * destination id. It does not start with 'explore' on purpose: the explore-only paths (the "Exploring"
 * chip, the tile-by-tile offline walk) begin once the party reaches it, at the first waypoint of the area.
 */
export const EXPLORE_GO = 'to-explore';

/** Is this destination part of exploring (the trip to the area, a waypoint in it, or resting there)? */
export const exploreDest = (id: string | undefined) => !!id && (id.startsWith('explore:') || id === EXPLORE_GO);

/** On the trip to an area to explore (not there yet)? */
export const approaching = (w: { explore?: ExploreState; dest?: { id: string } }) => !!w.explore && !w.explore.done && w.dest?.id === EXPLORE_GO;

/**
 * Saves from before the trip leg: a party still on its first leg toward an area it is outside of was
 * heading there; that leg becomes the trip (so it gets the ETA and Hurry). True if it changed.
 */
export function migrateApproach(w: { p: V3; explore?: ExploreState; dest?: { id: string; p: V3 } }) {
  const st = w.explore, d = w.dest;
  if (!st || st.done || st.n !== 1 || d?.id !== 'explore:1' || !Array.isArray(w.p)) return false;
  if (angle(w.p, st.c) * RADIUS <= st.r) return false;
  d.id = EXPLORE_GO;
  return true;
}

export function newExplore(c: V3, name: string, region: number, r = EXPLORE_R): ExploreState {
  return { c: norm(c), r, name, region, n: 0, way: [] };
}

/** Coverage sample points: a grid every SAMPLE tiles over the disc (cached per area). */
const grids = new Map<string, V3[]>();
export function samplePoints(c: V3, r: number): V3[] {
  const key = `${c.map(v => v.toFixed(7)).join()}|${r}`;
  let g = grids.get(key);
  if (g) return g;
  g = [];
  const n = Math.floor(r / SAMPLE);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    if ((i * i + j * j) * SAMPLE * SAMPLE > r * r) continue;
    g.push(offset(c, i * SAMPLE, j * SAMPLE));
  }
  if (grids.size > 8) grids.clear();
  grids.set(key, g);
  return g;
}

/** Share (0..1) of the area the party has seen. */
export function coverage(st: Pick<ExploreState, 'c' | 'r'>, env: Pick<ExploreEnv, 'seen' | 'passable'>): number {
  let seen = 0, all = 0;
  for (const p of samplePoints(st.c, st.r)) {
    if (!env.passable(p)) continue;   // sea and cliffs inside the area do not count against it
    all++;
    if (env.seen(p)) seen++;
  }
  return all ? seen / all : 1;
}

const inside = (st: Pick<ExploreState, 'c' | 'r'>, p: V3, slack = 0) => angle(st.c, p) * RADIUS <= st.r + slack;

/** How much unseen ground there is around p (0..1): p and eight probes 10 tiles out. */
function unseenAround(p: V3, env: ExploreEnv, st: Pick<ExploreState, 'c' | 'r'>) {
  let n = 0, all = 0;
  const probes: V3[] = [p];
  for (let k = 0; k < 8; k++) probes.push(offset(p, Math.cos(k * Math.PI / 4) * 10, Math.sin(k * Math.PI / 4) * 10));
  for (const q of probes) {
    if (!inside(st, q, 6) || !env.passable(q)) continue;
    all++;
    if (!env.seen(q)) n++;
  }
  return all ? n / 9 : 0;
}

/**
 * The next waypoint from `from` (heading `heading`, a unit tangent, if known), or null when there is
 * nothing left worth walking to. Candidates lie on a few rings around the party; the best mixes
 * unseen ground (most), an unvisited place nearby, keeping on roughly ahead, staying clear of recent
 * waypoints, and a little chance. With nothing unseen within reach, it heads for the nearest unseen
 * part of the area (which is also how a far-off area is reached in the first place).
 */
export function pickWaypoint(st: ExploreState, from: V3, heading: V3 | null, env: ExploreEnv): V3 | null {
  const h = heading ? tangent(from, heading) : null;
  let best: V3 | null = null, bs = -Infinity;
  if (inside(st, from, 20)) {
    const turn0 = env.rnd() * Math.PI * 2;
    for (let k = 0; k < 20; k++) {
      const a = turn0 + k / 20 * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      for (const d of STEPS) {
        const q = offset(from, dx * d, dy * d);
        if (!inside(st, q) || !env.passable(q)) continue;
        const u = unseenAround(q, env, st);
        if (u <= 0) continue;
        let s = u * 3;
        if (env.pois?.some(o => angle(o, q) * RADIUS < 14 && inside(st, o))) s += 0.8;
        if (h) {
          const dir = tangent(from, [q[0] - from[0], q[1] - from[1], q[2] - from[2]]);
          s += 0.5 * dot(dir, h);
        }
        for (const w of st.way.slice(-8)) if (angle(w, q) * RADIUS < 18) s -= 0.9;
        s += env.rnd() * 0.5 + (d === STEPS[1] ? 0.15 : 0);
        if (s > bs) { bs = s; best = q; }
      }
    }
  }
  if (best) return best;
  // Nothing unseen nearby (or the area is still ahead): the nearest unseen, reachable part of it.
  let bd = Infinity;
  for (const p of samplePoints(st.c, st.r)) {
    if (env.seen(p) || !env.passable(p)) continue;
    if (st.way.some(w => angle(w, p) * RADIUS < 4)) continue;   // tried that one: it did not lift (walled off)
    const d = angle(from, p);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** Done: most of it seen, or nowhere left to go, or walked long enough. */
export function exploreFinished(st: ExploreState, env: ExploreEnv) {
  return st.n >= EXPLORE_MAX_LEGS || coverage(st, env) >= EXPLORE_DONE;
}

/**
 * One step of the chain, at a reached waypoint (live and offline): either the next waypoint (and it is
 * remembered), or the area is finished (`done` stamped, with the share seen). Returns the waypoint.
 */
export function advanceExplore(st: ExploreState, from: V3, heading: V3 | null, env: ExploreEnv, now: number): V3 | null {
  if (st.done) return null;
  const q = exploreFinished(st, env) ? null : pickWaypoint(st, from, heading, env);
  if (!q) { st.done = now; st.pct = Math.round(coverage(st, env) * 100); return null; }
  st.n++;
  st.way.push(q.map(v => Math.round(v * 1e7) / 1e7) as V3);
  if (st.way.length > 24) st.way.splice(0, st.way.length - 24);
  return q;
}

/** Points on the area's edge (for the dashed circle on the globe): `n` of them, evenly spaced. */
export function areaRing(c: V3, r: number, n = 96): V3[] {
  const ref: V3 = Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm(cross(c, ref)), e2 = cross(c, e1), a = r / RADIUS;
  const out: V3[] = [];
  for (let k = 0; k < n; k++) {
    const t = k / n * Math.PI * 2, s = Math.sin(a), co = Math.cos(a);
    out.push(norm([c[0] * co + (e1[0] * Math.cos(t) + e2[0] * Math.sin(t)) * s, c[1] * co + (e1[1] * Math.cos(t) + e2[1] * Math.sin(t)) * s, c[2] * co + (e1[2] * Math.cos(t) + e2[2] * Math.sin(t)) * s]));
  }
  return out;
}
