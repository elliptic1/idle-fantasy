// Ships and ports (Todd 2026-12-15): "Right now the boat just appears whenever the party touches water,
// which breaks immersion. Change it to work like classic console RPGs": the party boards the ship only
// where it is docked (a port), sails, and leaves it docked where it went ashore; to use it again the
// party walks back to it.
//
// Pure and seeded, no DOM (the live walk in world.ts and the offline walk in offline.ts plan with the
// same helpers, so a voyage is the same either way):
//   the sea grid  a coarse grid on the cube (SEA_G cells a face edge, ~3,200 tiles a cell): ocean or
//                 land per cell (coarseElevation), labelled into landmasses and seas (8-connected).
//   harbours      the catalog's port towns (places.ts) plus small docks ("Landing", "Pier", ...) along
//                 every coast, at least one per landmass and sea it touches, about DOCK_GAP cells apart.
//   sea routes    A* over the sea grid's cells between two harbours, pulled straight where open water allows.
//   planSea       the trip: walk to the ship's harbour, sail to the harbour nearest the destination on its
//                 landmass, walk in. When the ship is somewhere the party cannot walk to (fast travel, a
//                 warp, the airship, a wipe's camp), the harbourmaster sends for it: it comes round to the
//                 nearest harbour on the party's landmass. So the ship is never on the wrong side of the
//                 water for good, and every destination a ship can reach stays reachable.
// The grid is coarse: a strait or an isthmus narrower than a cell can fool it. The live walk backs it up
// (world.ts): ocean met on foot sends the party to the ship anyway, and when even that fails the ship
// comes to an anchorage at the party's shore or lands right by the destination (anchorage below).
import { baseTerrain, coarseElevation, planet, TOWN_A, wetAt } from './gen';
import { ihash } from './noise';
import { placesOf, snap } from './places';
import { angle, fromFace, N, RADIUS, tangent, tileOf, walk, type V3 } from './sphere';

/** Sea grid cells along a face edge (N / SEA_G = 3,200 tiles a cell at PLANET_SCALE 100). */
export const SEA_G = 256;
const CELLS = 6 * SEA_G * SEA_G;
/** Docks of the same landmass and sea keep at least this many cells (Chebyshev) between them. */
export const DOCK_GAP = 2;
/** A sail forced within one landmass (planSea) lands at least this many tiles nearer the destination. */
export const GAIN_MIN = 300;
/** Harbours nearest the party weighed as where to board when the ship is sent round (planSea). */
const CANDIDATES = 60;
/** Board or go ashore within this many tiles of the harbour. */
export const AT_DOCK = 3;

export interface Harbour {
  id: string; name: string;
  /** The coast cell (land) and the sea cell beside it on the sea grid. */
  cell: number; seaCell: number;
  /** Landmass and sea labels (sea grid components). */
  land: number; sea: number;
  /** A port town of the catalog (places.ts id), or a small dock. */
  place?: string;
  /** The dock (a walkable shore tile) and the mooring (water a few tiles out), worked out on first use. */
  at?: { p: V3; moor: V3 };
}

interface SeaGrid {
  ocean: Uint8Array;
  /** Component label per cell: landmasses on land cells, seas on ocean cells. */
  comp: Int32Array;
  harbours: Harbour[];
  byId: Map<string, Harbour>;
  /** Harbours per sea. */
  perSea: Map<number, number>;
}
const grids = new Map<number, SeaGrid>();

const cellIndex = (face: number, i: number, j: number) => (face * SEA_G + j) * SEA_G + i;
/** Sea grid cell under p. */
export function cellOf(p: V3): number {
  const t = tileOf(p), k = SEA_G / N;
  return cellIndex(t.face, Math.min(SEA_G - 1, Math.floor(t.i * k)), Math.min(SEA_G - 1, Math.floor(t.j * k)));
}
const cellParts = (c: number) => { const i = c % SEA_G, r = (c - i) / SEA_G, j = r % SEA_G; return { face: (r - j) / SEA_G, i, j }; };
/** Centre of a cell (fromFace past a face's edge lands on the face beyond, so neighbours work across edges). */
const centreAt = (face: number, i: number, j: number) => fromFace(face, (i + 0.5) * N / SEA_G, (j + 0.5) * N / SEA_G);
export function cellCentre(c: number): V3 { const { face, i, j } = cellParts(c); return centreAt(face, i, j); }
/** The (up to) eight cells round c, across face edges too. */
function neighbours(c: number, out: number[]) {
  out.length = 0;
  const { face, i, j } = cellParts(c);
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!di && !dj) continue;
    const a = i + di, b = j + dj;
    let n: number;
    if (a >= 0 && b >= 0 && a < SEA_G && b < SEA_G) n = cellIndex(face, a, b);
    else { n = cellOf(centreAt(face, a, b)); if (n === c) continue; }
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

function build(seed: number): SeaGrid {
  const sea = planet(seed).seaLevel;
  const ocean = new Uint8Array(CELLS);
  for (let c = 0; c < CELLS; c++) { const { face, i, j } = cellParts(c); ocean[c] = coarseElevation(seed, centreAt(face, i, j)) < sea ? 1 : 0; }
  // Components: flood each landmass and each sea (8-connected).
  const comp = new Int32Array(CELLS).fill(-1), nb: number[] = [], stack: number[] = [];
  let next = 0;
  for (let s = 0; s < CELLS; s++) {
    if (comp[s] >= 0) continue;
    const id = next++, wet = ocean[s];
    comp[s] = id; stack.push(s);
    while (stack.length) {
      const c = stack.pop()!;
      for (const n of neighbours(c, nb)) if (comp[n] < 0 && ocean[n] === wet) { comp[n] = id; stack.push(n); }
    }
  }
  const harbours: Harbour[] = [], byId = new Map<string, Harbour>();
  const covered = new Set<string>();
  const add = (h: Harbour) => {
    harbours.push(h); byId.set(h.id, h);
    const { face, i, j } = cellParts(h.cell);
    for (let dj = -DOCK_GAP; dj <= DOCK_GAP; dj++) for (let di = -DOCK_GAP; di <= DOCK_GAP; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < SEA_G && b < SEA_G) covered.add(`${h.land}:${h.sea}:${cellIndex(face, a, b)}`);
    }
  };
  // The catalog's port towns first: they are the named harbours.
  for (const q of placesOf(seed)) {
    if (q.kind !== 'port') continue;
    let land = cellOf(q.p), wet = -1;
    if (ocean[land]) { wet = land; land = neighbours(wet, nb).find(n => !ocean[n]) ?? -1; }
    else wet = nearestOcean(land, ocean, nb);
    if (land < 0 || wet < 0) continue;   // a port on an inland lake: no ship comes there
    add({ id: `port:${q.id}`, name: q.name, cell: land, seaCell: wet, land: comp[land], sea: comp[wet], place: q.id, at: { p: q.p, moor: moorOf(seed, q.p, cellCentre(wet)) } });
  }
  // Docks along every coast: coast cells in a seeded order, one wherever no harbour of the same
  // landmass and sea is within DOCK_GAP cells. Every landmass gets one on every sea it touches.
  const coast: { c: number; wet: number; h: number }[] = [];
  for (let c = 0; c < CELLS; c++) {
    if (ocean[c]) continue;
    for (const n of neighbours(c, nb)) if (ocean[n]) { coast.push({ c, wet: n, h: ihash(seed ^ 0xd0c5, c, n) }); }
  }
  coast.sort((a, b) => a.h - b.h || a.c - b.c);
  let k = 0;
  for (const e of coast) {
    const land = comp[e.c], wet = comp[e.wet];
    if (covered.has(`${land}:${wet}:${e.c}`)) continue;
    add({ id: `dock:${e.c}:${e.wet}`, name: dockName(e.h, k++), cell: e.c, seaCell: e.wet, land, sea: wet });
  }
  const perSea = new Map<number, number>();
  for (const h of harbours) perSea.set(h.sea, (perSea.get(h.sea) ?? 0) + 1);
  return { ocean, comp, harbours, byId, perSea };
}

const DOCK_B = ['Landing', 'Pier', 'Jetty', 'Quay', 'Moorings', 'Wharf', 'Slipway', 'Dock'];
const dockName = (h: number, k: number) => `${TOWN_A[h % TOWN_A.length]}${k % 3 === 0 ? 'wood' : k % 3 === 1 ? 'stone' : 'gull'} ${DOCK_B[(h >>> 5) % DOCK_B.length]}`;

/** An ocean cell within two rings of land cell c (the nearest first), or -1. */
function nearestOcean(c: number, ocean: Uint8Array, nb: number[]): number {
  const ring1 = neighbours(c, nb).slice();
  const hit = ring1.find(n => ocean[n]);
  if (hit !== undefined) return hit;
  const nb2: number[] = [];
  for (const n of ring1) { const w = neighbours(n, nb2).find(m => ocean[m]); if (w !== undefined) return w; }
  return -1;
}

/** The sea grid of a world (built once per seed: about a tenth of a second). */
export function seaGrid(seed: number): SeaGrid {
  let g = grids.get(seed);
  if (!g) { if (grids.size > 4) grids.clear(); g = build(seed); grids.set(seed, g); }
  return g;
}

export const harbours = (seed: number) => seaGrid(seed).harbours;
/** The sea grid is already built (music asks landOf only then, never paying for the build itself). */
export const seaGridReady = (seed: number) => grids.has(seed);
export const harbourById = (seed: number, id: string) => seaGrid(seed).byId.get(id);

/** Landmass under p (a coast point whose cell reads as sea takes its nearest land cell's), or -1. */
export function landOf(seed: number, p: V3): number {
  const g = seaGrid(seed), c = cellOf(p);
  if (!g.ocean[c]) return g.comp[c];
  let best = -1, bd = Infinity;
  for (const n of neighbours(c, [])) if (!g.ocean[n]) { const d = angle(cellCentre(n), p); if (d < bd) { bd = d; best = g.comp[n]; } }
  return best;
}

/** The dock spot (a walkable shore tile) and the mooring of a harbour, worked out once. */
export function harbourAt(seed: number, h: Harbour): { p: V3; moor: V3 } {
  if (h.at) return h.at;
  const L = cellCentre(h.cell), S = cellCentre(h.seaCell), sea = planet(seed).seaLevel;
  // Along the line from the land cell's centre to the sea cell's: the last point above sea level.
  const d = angle(L, S) * RADIUS, f = tangent(L, [S[0] - L[0], S[1] - L[1], S[2] - L[2]]);
  let shore = walk(L, f, d / 2).p;
  for (let t = 0; t <= d; t += 50) {
    const q = walk(L, f, t).p;
    if (coarseElevation(seed, q) < sea) break;
    shore = q;
  }
  const p = snap(seed, shore, true, 900, baseTerrain) ?? snap(seed, shore, false, 900, baseTerrain) ?? shore;
  h.at = { p, moor: moorOf(seed, p, S) };
  return h.at;
}

/** Water a few tiles off the dock (toward `seaward`): where the ship lies, and a voyage's first and last waypoint. */
function moorOf(seed: number, p: V3, seaward: V3): V3 {
  const f0 = tangent(p, [seaward[0] - p[0], seaward[1] - p[1], seaward[2] - p[2]]);
  for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
    const c = Math.cos(a), s = Math.sin(a);
    // Rotate f0 about p by a (right-handed about the normal).
    const r: V3 = [p[1] * f0[2] - p[2] * f0[1], p[2] * f0[0] - p[0] * f0[2], p[0] * f0[1] - p[1] * f0[0]];
    const f = tangent(p, [f0[0] * c + r[0] * s, f0[1] * c + r[1] * s, f0[2] * c + r[2] * s]);
    for (let t = 2; t <= 8; t++) {
      const q = walk(p, f, t).p;
      if (wetAt(seed, q)) return walk(p, f, Math.min(8, t + 2)).p;
    }
  }
  return walk(p, f0, 4).p;
}

/** Tiles from a to b. */
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

/**
 * An anchorage: a harbour made on the spot at the shore nearest p (the fallbacks: the ship comes to a
 * party the sea cuts off from it, or lands right by a destination no harbour serves). Null with no sea
 * within two cells.
 */
export function anchorage(seed: number, p: V3, toward?: V3): Harbour | null {
  const g = seaGrid(seed), c0 = cellOf(p), nb: number[] = [];
  let land = c0, wet = -1;
  if (!g.ocean[c0] && toward) {
    // The sea toward `toward` (the way the walk was going), a sea with other harbours on it first.
    const ring = new Set<number>(), nb2: number[] = [];
    for (const n of neighbours(c0, nb).slice()) { ring.add(n); for (const m of neighbours(n, nb2)) ring.add(m); }
    let bs = -Infinity;
    for (const c of ring) {
      if (!g.ocean[c]) continue;
      const sc = ((g.perSea.get(g.comp[c]) ?? 0) > 1 ? 10 : 0) - angle(cellCentre(c), toward);
      if (sc > bs) { bs = sc; wet = c; }
    }
  }
  if (wet >= 0) { /* chosen above */ }
  else if (g.ocean[c0]) {
    // The land cell nearest p (as landOf reads it), so an anchorage is on the party's own landmass.
    wet = c0; land = -1;
    let bd = Infinity;
    for (const n of neighbours(c0, nb)) if (!g.ocean[n]) { const d = angle(cellCentre(n), p); if (d < bd) { bd = d; land = n; } }
  } else wet = nearestOcean(c0, g.ocean, nb);
  if (land < 0 || wet < 0) return null;
  const spot = snap(seed, p, true, 300, baseTerrain) ?? p;
  return { id: 'anchor', name: 'an anchorage', cell: land, seaCell: wet, land: g.comp[land], sea: g.comp[wet], at: { p: spot, moor: moorOf(seed, spot, cellCentre(wet)) } };
}

/** A ship out at sea at p (an old save afloat in the free boat of old): a harbour standing for it, or null on land. */
export function atSea(seed: number, p: V3): Harbour | null {
  const g = seaGrid(seed), c = cellOf(p);
  if (!g.ocean[c]) return null;
  return { id: 'anchor', name: 'the open sea', cell: c, seaCell: c, land: -1, sea: g.comp[c], at: { p, moor: p } };
}

/** The harbourmaster says where the ship boards and lands: those port towns are known by name (known-names.ts). */
export function heardOfPorts(ex: { addRumour(id: string): boolean }, plan: { board: Harbour; land: Harbour }) {
  for (const h of [plan.board, plan.land]) if (h.place) ex.addRumour(h.place);
}

/** The ship as saved (WorldSave.ship): the harbour it is docked at (an id, or 'anchor') and the dock spot. */
export interface ShipSave { h: string; p: V3; /** An anchorage's sea cell (the sea it lies on). */ s?: number }
/** The harbour a saved ship lies at (an anchorage rebuilt from its spot). */
export function harbourOf(seed: number, s: ShipSave): Harbour | null {
  const h = harbourById(seed, s.h);
  if (h) return h;
  const a = anchorage(seed, s.p, typeof s.s === 'number' && s.s >= 0 && s.s < CELLS ? cellCentre(s.s) : undefined);
  if (a) a.at = { p: s.p, moor: a.at!.moor };   // it lies where it anchored
  return a;
}
/** The ship docked at harbour h, as saved. */
export const berth = (seed: number, h: Harbour): ShipSave => h.id === 'anchor' ? { h: h.id, p: harbourAt(seed, h).p, s: h.seaCell } : { h: h.id, p: harbourAt(seed, h).p };
/** Where a saved ship is docked: its harbour's spot (an old harbour id gone: the saved spot). */
export const shipSpot = (seed: number, s: ShipSave): V3 => { const h = harbourById(seed, s.h); return h ? harbourAt(seed, h).p : s.p; };

/** The harbour nearest p among those `ok` lets through (all by default), or null. */
export function nearestHarbour(seed: number, p: V3, ok: (h: Harbour) => boolean = () => true): Harbour | null {
  let best: Harbour | null = null, bd = Infinity;
  for (const h of harbours(seed)) {
    if (!ok(h)) continue;
    const d = angle(h.at?.p ?? cellCentre(h.cell), p);
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}

/** Where an old save's ship (no harbour yet) is docked: the harbour nearest the party on its own landmass. */
export function homeHarbour(seed: number, p: V3): Harbour | null {
  const lp = landOf(seed, p), g = seaGrid(seed);
  // Not on an inland sea no other harbour lies on (a dead end for the ship).
  return nearestHarbour(seed, p, h => h.land === lp && (g.perSea.get(h.sea) ?? 0) > 1) ?? nearestHarbour(seed, p, h => h.land === lp) ?? nearestHarbour(seed, p);
}

const routes = new Map<string, V3[] | null>();
/**
 * The sea route from harbour a to harbour b: the mooring, the sea grid's cells in between (A* on open
 * sea, pulled straight where the water allows), b's mooring and b's dock. Null when no sea joins them.
 */
export function seaRoute(seed: number, a: Harbour, b: Harbour): V3[] | null {
  const A = harbourAt(seed, a), B = harbourAt(seed, b);
  const key = `${seed}|${a.id}|${b.id}|${A.p.join()}|${B.p.join()}`;
  if (routes.has(key)) return routes.get(key)!?.slice() ?? null;
  if (routes.size > 64) routes.clear();
  let out: V3[] | null = null;
  if (a.sea === b.sea) {
    const cells = seaPath(seed, a.seaCell, b.seaCell);
    if (cells) out = [A.moor, ...pull(seed, cells.map(cellCentre)), B.moor, B.p];
  }
  routes.set(key, out);
  return out?.slice() ?? null;
}

/** A* over open-sea cells from s to t (both in one sea), or null. */
function seaPath(seed: number, s: number, t: number): number[] | null {
  const g = seaGrid(seed);
  if (s === t) return [s];
  const goal = cellCentre(t), cost = new Map<number, number>([[s, 0]]), from = new Map<number, number>();
  const heap: [number, number][] = [[angle(cellCentre(s), goal), s]], nb: number[] = [];
  const push = (e: [number, number]) => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [, c] = pop();
    if (c === t) {
      const path = [t];
      for (let k = t; from.has(k);) { k = from.get(k)!; path.push(k); }
      return path.reverse();
    }
    const cc = cost.get(c)!, pc = cellCentre(c);
    for (const n of neighbours(c, nb)) {
      if (!g.ocean[n]) continue;
      const pn = cellCentre(n), nc = cc + angle(pc, pn);
      if (nc < (cost.get(n) ?? Infinity)) { cost.set(n, nc); from.set(n, c); push([nc + angle(pn, goal), n]); }
    }
  }
  return null;
}

/** Drop the waypoints a straight run over open sea (coarse samples every ~400 tiles) can skip. */
function pull(seed: number, pts: V3[]): V3[] {
  if (pts.length < 3) return pts;
  const sea = planet(seed).seaLevel;
  const open = (a: V3, b: V3) => {
    const d = tiles(a, b), f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    for (let t = 400; t < d; t += 400) if (coarseElevation(seed, walk(a, f, t).p) >= sea) return false;
    return true;
  };
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !open(pts[i], pts[j])) j--;
    out.push(pts[j]); i = j;
  }
  return out;
}

/** Tiles along a route. */
export const routeTiles = (from: V3, route: readonly V3[]) => { let d = 0, a = from; for (const q of route) { d += tiles(a, q); a = q; } return d; };

export type SeaPlan =
  | { sail: false; why: string }
  | { sail: true; board: Harbour; land: Harbour; route: V3[]; moved: boolean };

export interface SeaOpts {
  /** The walk found no way on foot (the sea met on the way): sail even within one landmass. */
  force?: boolean;
  /** Board here (the ship come to an anchorage at the party). */
  boardAt?: Harbour | null;
  /** Go ashore here (an anchorage by the destination). */
  landAt?: Harbour | null;
}

/**
 * The sea in the way of a walk, try by try (seaTries): each time the open sea stops the walk on foot
 * the count goes up, so the fallbacks run out and never loop:
 *   0  plain: sail only between landmasses
 *   1  sail anyway (the grid saw land where the walk found sea), from the ship's harbour
 *   2  the ship comes to an anchorage at the party's shore and sails from there
 *   3  and goes ashore at an anchorage right by the destination
 *   4  the last resort, the old rule for this one destination: the ship shadows the party along the
 *      coast and takes it across wherever the walk meets the sea, and stays where it steps ashore
 *      (the coarse walks cannot always find their way round a great inland sea on foot; this way no
 *      destination is ever harder to reach than it was before ports)
 * A voyage that docks GAIN_MIN tiles nearer starts the count again.
 */
export const SEA_TRIES = 4;
/** The last try: free sailing for this destination (see SEA_TRIES). */
export const freeSail = (t: SeaTries | null | undefined) => !!t && t.tries >= SEA_TRIES;
export interface SeaTries { id: string; tries: number; best: number; anchor?: ShipSave }
export function seaOpts(seed: number, t: SeaTries | null, to: V3): SeaOpts {
  if (!t || !t.tries || freeSail(t)) return {};
  const boardAt = t.tries >= 2 && t.anchor ? harbourOf(seed, t.anchor) : null;
  return { force: true, boardAt, landAt: t.tries >= 3 ? anchorage(seed, to) : null };
}
/** The next try (the sea met again): false once they have run out. `party` anchors the ship from the second try. */
export function nextSeaTry(seed: number, t: SeaTries, party: V3, to?: V3): boolean {
  if (t.tries >= SEA_TRIES) return false;
  t.tries++;
  // The ship anchors off the very spot the party stands on (it is at the water's edge).
  if (t.tries === 2) { const a = anchorage(seed, party, to); if (a) t.anchor = { h: a.id, p: party, s: a.seaCell }; }
  return true;
}
/** Docked `left` tiles from the destination: a voyage that got GAIN_MIN tiles nearer starts the tries again. */
export function dockedAt(t: SeaTries, left: number) {
  if (left < t.best - GAIN_MIN) { t.best = left; t.tries = 0; t.anchor = undefined; }
}

/**
 * The trip from `from` to `to` with the ship docked at `ship` (planSea): no sailing when both lie on one
 * landmass (unless `force`). Otherwise board at the ship's harbour, or (when the party cannot walk to it:
 * another landmass, or a sea that reaches no harbour by the destination) the harbour nearest the party
 * on its own landmass, the ship sent round to it (`moved`); sail to the harbour nearest `to` on `to`'s
 * landmass on that sea (any harbour on that sea nearest `to` when none is), and walk in.
 */
export function planSea(seed: number, from: V3, to: V3, ship: Harbour | null, o: SeaOpts = {}): SeaPlan {
  const lp = landOf(seed, from), ld = landOf(seed, to);
  if (!o.force && lp === ld && lp >= 0) return { sail: false, why: 'one landmass: walk' };
  const all = harbours(seed), at = (h: Harbour) => h.at?.p ?? cellCentre(h.cell);
  // Where to go ashore, per sea: the two harbours nearest `to` on its landmass (two, so a harbour is
  // never its own landing); with none there (an islet the grid has no dock for), any harbour nearer to
  // `to` than the party is.
  const best = new Map<number, [Harbour, number][]>();
  const offer = (h: Harbour) => {
    const d = angle(at(h), to), l = best.get(h.sea) ?? best.set(h.sea, []).get(h.sea)!;
    l.push([h, d]); l.sort((a, b) => a[1] - b[1]); if (l.length > 2) l.length = 2;
  };
  if (o.landAt) offer(o.landAt);
  else {
    for (const h of all) if (h.land === ld && ld >= 0) offer(h);
    if (!best.size) { const far = angle(from, to); for (const h of all) if (angle(at(h), to) < far) offer(h); }
  }
  // A forced sail (one landmass) must land well nearer `to` than the party is: never to and fro between two docks.
  const far = angle(from, to) - (o.force && !o.landAt ? GAIN_MIN / RADIUS : -Infinity);
  const landingFor = (b: Harbour) => best.get(b.sea)?.find(([h, d]) => h !== b && d < far)?.[0] ?? null;
  // Board at the ship when the party can walk to it and its sea reaches a landing; else at the harbour
  // nearest the party on its own landmass that does (the ship is sent round to it).
  let board: Harbour | null = null, land: Harbour | null = null;
  const mine = (h: Harbour) => h.land === lp || (h.id === 'anchor' && lp < 0);
  if (o.boardAt) { board = o.boardAt; land = landingFor(board); }
  else if (ship && mine(ship)) { land = landingFor(ship); if (land) board = ship; }
  if (!board && !o.boardAt) {
    // The harbour (of the CANDIDATES nearest the party) whose trip is shortest: the walk to it plus what
    // is left from where it lands.
    const all1 = all.filter(mine).map(h => [h, angle(at(h), from)] as const).sort((a, b) => a[1] - b[1]);
    // None of the nearest on a sea that reaches a landing (a great landmass whose nearest docks are on an
    // inland sea): any harbour on the landmass that does (Todd 2026-12-17: the party walked the coast for good).
    for (const cands of [all1.slice(0, CANDIDATES), all1.slice(CANDIDATES)]) {
      let bs = Infinity;
      for (const [h, dh] of cands) {
        const l = landingFor(h);
        if (!l) continue;
        const sc = dh + angle(at(l), to);
        if (sc < bs) { bs = sc; board = h; land = l; }
      }
      if (board) break;
    }
  }
  if (!board || !land) return { sail: false, why: board ? 'no harbour across the water' : 'no harbour on this landmass' };
  const route = seaRoute(seed, board, land);
  if (!route) return { sail: false, why: 'no sea joins the harbours' };
  const moved = !ship || board.id !== ship.id || angle(at(board), at(ship)) * RADIUS > 1;
  return { sail: true, board, land, route, moved };
}

/** A voyage as saved (WorldSave.voyage): where the ship set out from, where it docks, and the waypoints left. */
export interface VoyageSave { from: ShipSave; to: ShipSave; name: string; route: V3[] }

/** Set sail on a plan: the voyage to save (the ship leaves its harbour: WorldSave.ship is cleared by the caller). */
export function voyageOf(seed: number, plan: Extract<SeaPlan, { sail: true }>): VoyageSave {
  return { from: berth(seed, plan.board), to: berth(seed, plan.land), name: plan.land.name, route: plan.route.slice() };
}

/**
 * Sail `step` tiles along a voyage's waypoints straight on (the offline walk, and the live walk's last
 * resort when the coast is in the way): the new position and heading, and whether it is at the dock.
 * Waypoints passed are dropped from `v.route`.
 */
export function sailOn(v: VoyageSave, p: V3, step: number): { p: V3; f: V3 | null; docked: boolean } {
  let left = step, f: V3 | null = null;
  while (v.route.length) {
    const q = v.route[0], d = tiles(p, q);
    if (d > left) {
      f = tangent(p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      p = walk(p, f, left).p; f = tangent(p, f);
      return { p, f, docked: false };
    }
    left -= d;
    if (d > 1e-9) f = tangent(q, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
    p = q; v.route.shift();
  }
  return { p: v.to.p, f, docked: true };
}

/**
 * Where the ship is when the save has none (an old save from the free boat of old, or the ship just
 * given): out on the open sea (`afloat`), a voyage on to the harbour nearest where the party was going
 * (`dest`, else nearest the party) on that sea; else docked at the harbour nearest the party on its own
 * landmass. Null when there is no harbour at all.
 */
export function settleShip(seed: number, p: V3, afloat: boolean, dest?: V3): { ship: ShipSave } | { voyage: VoyageSave } | null {
  if (afloat) {
    const here = atSea(seed, p);
    const to = here && nearestHarbour(seed, dest ?? p, h => h.sea === here.sea);
    const route = here && to ? seaRoute(seed, here, to) : null;
    if (here && to && route) return { voyage: voyageOf(seed, { sail: true, board: here, land: to, route, moved: false }) };
  }
  const h = homeHarbour(seed, p);
  return h ? { ship: berth(seed, h) } : null;
}
