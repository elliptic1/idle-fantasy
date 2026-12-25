// Water traversal (Todd, 2026-12-11): "In some parts of the game, there are marshes with very shallow
// water. Players don't need to get in a boat for that; they can just be in the water up to their legs
// or waist, and they would move slower. However, they would only need the boat on a big lake or in the
// ocean. For a lake, make it like a canoe, but a tiny bit bigger. For the ocean, make it a really nice
// big boat, like a ship."
//
// Pure helpers, no DOM. The tiles stay as gen.ts makes them (Shallows / Sea / Marsh / Ford); this
// module reads them as three kinds of water:
//   shallow  marsh, fords, ponds, river edges and every water cell within WADE_RANGE of the shore:
//            the heroes wade (legs to waist deep), at WADE_SPEED. Always allowed.
//   lake     deeper inland water (no sea tile in it, above sea level): the party wades, or takes the canoe if unlocked.
//   ocean    deeper water of the world ocean (a Sea tile in it, or below sea level): the ship.
// Open ocean requires a ship. The airship flies over everything.
import { BLOCKED, partyTile, coarseElevation, planet, Tile, TILE_KINDS, WATER } from './gen';
import { TILE_COST } from './path';
import { angle, RADIUS, tangent, walk, type V3 } from './sphere';

export const WaterKind = { Land: 0, Shallow: 1, Lake: 2, Ocean: 3 } as const;
export type WaterKind = typeof WaterKind[keyof typeof WaterKind];
export type Vessel = 'canoe' | 'ship';
export type VehicleId = 'canoe' | 'ship' | 'airship';
/** How the party is travelling right now. */
export type Mode = 'foot' | 'wade' | 'canoe' | 'ship' | 'air';

/** Water within this many tiles (Chebyshev) of dry land is shallow enough to wade. */
export const WADE_RANGE = 2;
/** Walking speed in wading water (x the ground's own speed). */
export const WADE_SPEED = 0.55;
/** Speed factors afloat: the canoe paddles at walking pace, the ship sails a little faster. */
export const CANOE_SPEED = 1;
export const SHIP_SPEED = 1.3;
/** The airship cruises this much faster than walking, and only for walks longer than FLY_MIN tiles. */
export const AIR_SPEED = 2.5;
export const FLY_MIN = 160;

/** Unlocked vehicles, as saved (WorldSave.vehicles). `m` marks a save the migration has looked at. */
export interface Vehicles { canoe?: 1; ship?: 1; airship?: 1; m?: 1 }

export const has = (v: Vehicles | undefined, id: VehicleId) => !!v?.[id];

/**
 * May the party be on water of this kind (on foot or afloat; not flying)? `aboard` (ports.ts, Todd
 * 2026-12-15): the ship is boarded only where it is docked, so the open sea is a wall to a party on foot
 * even once it has the ship; pass whether the party is aboard it (default: yes, the old rule).
 */
export function allowed(kind: WaterKind, v: Vehicles | undefined, aboard = true): boolean {
  if (kind === WaterKind.Ocean) return !!v?.ship && aboard;
  return true;
}

/** The vessel for deep water of this kind (null on land and in the shallows). */
export const vesselFor = (kind: WaterKind): Vessel | null => kind === WaterKind.Lake ? 'canoe' : kind === WaterKind.Ocean ? 'ship' : null;

/** The vehicle that opens water of this kind (for messages). */
export const neededFor = (kind: WaterKind): VehicleId | null => vesselFor(kind);

/** Speed factor of travelling over water of this kind (1 on land: the tile's own speed applies). */
export function waterSpeed(kind: WaterKind, wet: boolean, canoe = true) {
  if (kind === WaterKind.Shallow) return wet ? WADE_SPEED : 1;
  if (kind === WaterKind.Lake) return canoe ? CANOE_SPEED : WADE_SPEED;
  if (kind === WaterKind.Ocean) return SHIP_SPEED;
  return 1;
}

/** How the party travels over a cell of this kind (flying aside). */
export function modeFor(kind: WaterKind, wet: boolean): Mode {
  if (kind === WaterKind.Lake) return 'canoe';
  if (kind === WaterKind.Ocean) return 'ship';
  if (kind === WaterKind.Shallow && wet) return 'wade';
  return 'foot';
}

/** Step cost (A*, flood) on the walking tiles of walkTiles(): wading costs what it takes in time. */
export const WALK_COST = (() => {
  const c = new Float32Array(TILE_KINDS);
  c.set(TILE_COST);
  c[Tile.Shallows] = 1 / WADE_SPEED;
  c[Tile.Sea] = 1 / SHIP_SPEED;
  return c;
})();

export interface WaterMap {
  /** WaterKind per cell. */
  kind: Uint8Array;
  /** Wading depth per cell, 0 (dry) .. 1 (waist deep): how far up the heroes the water line comes. */
  depth: Float32Array;
}

/**
 * Classify a square chart of tiles. `isSea(i)` answers for one cell of a deep body with no Sea tile in
 * it (a coastal shelf of Shallows tiles is ocean below sea level; a lake sits above it): one call per
 * such body. Cells past the chart's edge count as water, so open water at the edge never reads as a
 * shore.
 */
export function classifyWater(tiles: Uint8Array, size: number, isSea: (i: number) => boolean, out?: WaterMap): WaterMap {
  const n = size * size;
  const kind = out?.kind.length === n ? out.kind : new Uint8Array(n);
  const depth = out?.depth.length === n ? out.depth : new Float32Array(n);
  // Chebyshev distance to dry land, capped (two chamfer passes, all eight neighbours weigh 1).
  const CAP = WADE_RANGE + 1;
  const dist = new Uint8Array(n);
  for (let i = 0; i < n; i++) dist[i] = WATER[tiles[i]] ? CAP : 0;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= size || y >= size ? CAP : dist[y * size + x];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    if (!dist[i]) continue;
    dist[i] = Math.min(dist[i], at(x - 1, y) + 1, at(x - 1, y - 1) + 1, at(x, y - 1) + 1, at(x + 1, y - 1) + 1);
  }
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) {
    const i = y * size + x;
    if (!dist[i]) continue;
    dist[i] = Math.min(dist[i], at(x + 1, y) + 1, at(x + 1, y + 1) + 1, at(x, y + 1) + 1, at(x - 1, y + 1) + 1);
  }
  kind.fill(WaterKind.Land); depth.fill(0);
  for (let i = 0; i < n; i++) {
    const t = tiles[i];
    if (t === Tile.Quicksand) { kind[i] = WaterKind.Shallow; depth[i] = 0.9; }
    else if (t === Tile.Marsh) { kind[i] = WaterKind.Shallow; depth[i] = 0.25; }
    else if (t === Tile.Ford || t === Tile.River) { kind[i] = WaterKind.Shallow; depth[i] = 0.45; }
    else if (WATER[t] && dist[i] <= WADE_RANGE) { kind[i] = WaterKind.Shallow; depth[i] = dist[i] <= 1 ? 0.5 : 0.8; }
  }
  // Deep bodies: label each (8-connected) and decide lake or ocean once per body.
  const seen = new Uint8Array(n), stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || !WATER[tiles[s]] || dist[s] <= WADE_RANGE) continue;
    const body: number[] = [];
    let sea = false;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      body.push(i);
      if (tiles[i] === Tile.Sea) sea = true;
      const x = i % size, y = (i - x) / size;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (seen[j] || !WATER[tiles[j]] || dist[j] <= WADE_RANGE) continue;
        seen[j] = 1; stack.push(j);
      }
    }
    const k = sea || isSea(s) ? WaterKind.Ocean : WaterKind.Lake;
    for (const i of body) { kind[i] = k; depth[i] = 1; }
  }
  return { kind, depth };
}

/**
 * The tiles the party walks on, for routing (path.ts reads BLOCKED and the cost table): deep water it
 * may not enter becomes Cliff (blocked), deep water it may cross becomes Sea (afloat), wading water
 * stays Shallows (slow, WALK_COST). Flying needs no tiles.
 */
export function walkTiles(tiles: Uint8Array, w: WaterMap, v: Vehicles | undefined, out?: Uint8Array, aboard = true, alt?: ArrayLike<number>): Uint8Array {
  const n = tiles.length, o = out?.length === n ? out : new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = tiles[i], k = w.kind[i];
    if (!WATER[t]) o[i] = partyTile(t, (alt?.[i] ?? Infinity) / 4);
    else if (k === WaterKind.Shallow || (k === WaterKind.Lake && !v?.canoe && !v?.ship)) o[i] = Tile.Shallows;
    else o[i] = allowed(k as WaterKind, v, aboard) ? Tile.Sea : Tile.Cliff;
  }
  return o;
}

/** Is this walking tile passable (the routing view of walkTiles)? */
export const passableWalk = (t: number) => !BLOCKED[t];

/** Ground the airship may set down on: open land (no water, marsh, ford, rock or river). */
export const landableTile = (t: number) => !BLOCKED[t] && !WATER[t] && t !== Tile.Marsh && t !== Tile.Ford && t !== Tile.Quicksand;

/**
 * Should the party fly (the airship) rather than walk this far? Only with the airship, only for a walk
 * longer than FLY_MIN tiles (it is faster then: AIR_SPEED and no fights), and only from open ground.
 */
export const shouldFly = (v: Vehicles | undefined, tiles: number, onOpenGround: boolean) => has(v, 'airship') && tiles > FLY_MIN && onOpenGround;

/** The nearest landable cell to (cx, cy) on a square chart (rings out to r cells, an edge cell kept clear), or null. */
export function landingCell(tiles: Uint8Array, size: number, cx: number, cy: number, r = 24): { x: number; y: number } | null {
  cx = Math.floor(cx); cy = Math.floor(cy);
  for (let k = 0; k <= r; k++) for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== k) continue;
    const x = cx + dx, y = cy + dy;
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
    if (landableTile(tiles[y * size + x])) return { x, y };
  }
  return null;
}

/** One stretch of flight: straight along the great circle toward `to`, over whatever lies below. */
export function flyToward(p: V3, to: V3, tiles: number): V3 {
  const left = angle(p, to) * RADIUS;
  if (left <= tiles) return to;
  return walk(p, tangent(p, [to[0] - p[0], to[1] - p[1], to[2] - p[2]]), tiles).p;
}

/**
 * Kind of water at one point, without a chart (offline walk, migration, tests). `tileAt` gives the
 * tile at a point; land within WADE_RANGE makes it shallow.
 */
export function waterKindAt(seed: number, p: V3, tileAt: (q: V3) => number, elevation?: (q: V3) => number): WaterKind {
  const t = tileAt(p);
  if (t === Tile.Marsh || t === Tile.Quicksand || t === Tile.Ford || t === Tile.River) return WaterKind.Shallow;
  if (!WATER[t]) return WaterKind.Land;
  const f = tangent(p, Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  for (let r = 1; r <= WADE_RANGE; r++) for (let a = 0; a < 8; a++) {
    const q = walk(p, rotate(p, f, a * Math.PI / 4), r * (a % 2 ? Math.SQRT2 : 1)).p;
    if (!WATER[tileAt(q)]) return WaterKind.Shallow;
  }
  if (t === Tile.Sea) return WaterKind.Ocean;
  const e = elevation ? elevation(p) : coarseElevation(seed, p);
  return e < planet(seed).seaLevel ? WaterKind.Ocean : WaterKind.Lake;
}

/** Rotate tangent f about the normal p by `a` radians. */
function rotate(p: V3, f: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  const r: V3 = [p[1] * f[2] - p[2] * f[1], p[2] * f[0] - p[0] * f[2], p[0] * f[1] - p[1] * f[0]];
  return [f[0] * c + r[0] * s, f[1] * c + r[1] * s, f[2] * c + r[2] * s];
}

/** Is the world ocean under p at world scale (coarse: no tile detail)? */
export const oceanAt = (seed: number, p: V3) => coarseElevation(seed, p) < planet(seed).seaLevel;

/**
 * Does the great circle from a to b cross the world ocean (coarse samples every `step` tiles)? The
 * main story uses it to place the ship quest before the first leg that needs one.
 */
export function crossesOcean(seed: number, a: V3, b: V3, step = 1500, cap = 600) {
  const d = angle(a, b) * RADIUS;
  if (d < 1) return oceanAt(seed, a);
  const n = Math.max(2, Math.min(cap, Math.ceil(d / step)));
  const f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  for (let k = 0; k <= n; k++) if (oceanAt(seed, walk(a, f, d * k / n).p)) return true;
  return false;
}
