// Ambient wildlife (Todd 2026-12-13: "There's some things in the land that I think might be sheep ...
// it would be cool to have animals and birds that actually move"; later: "tiny lizards that dart across
// the ground near the party"). Visual life only: no combat, loot, quests, pathing, collision or saves.
//
//   - Sheep and cows graze in flocks by towns and on open pasture (head down, slow wander, a step aside
//     from the party).
//   - Deer and rabbits at forest edges: they bolt or hop away when the party comes near.
//   - Ducks and swans on ponds and rivers: they paddle, bob and now and then dip.
//   - Birds: flocks crossing overhead (shadows on the ground), and small flocks pecking on the ground
//     that take off when the party walks near: songbirds, crows by dungeons and lairs, gulls on coasts.
//   - Night: fireflies over meadows, forests and marsh, and the odd owl gliding over the woods.
//   - Tiny lizards: hidden in sunny ground near rocks and tufts; one darts across when the party comes
//     close, then hides again (none at night).
//
// Spawns are pure and deterministic per chunk: the same world seed and chunk coordinates always give the
// same animals at the same spots (spawnsOf). Positions are continuous face coordinates (1 unit = 1 tile)
// on the chunk's cube face. The runtime (Wildlife) keeps a fixed pool (no allocation per frame), wakes
// only the groups near the party within hard caps, updates only what is near the camera's view, and is
// only ticked from the World's draw pass: nothing runs in the background or during an offline catch-up,
// and nothing is saved. Ground animals never stand on water, lava, cliffs, mountains, steep slopes,
// rivers or the party's roads; ducks and swans only on water; birds fly anywhere.
import { CHUNK, Tile, type PoiKind } from './gen';
import { N } from './sphere';
import { ihash3 } from './noise';
import { BIOMES } from '../palettes';
/** Biome palettes (palettes.ts BIOMES). */
const PALETTES = BIOMES.length;

// ---- terrain ------------------------------------------------------------------------------------

/** What the wildlife needs of a chunk (gen.ts Chunk has all of it). */
export interface WildChunk {
  tiles: ArrayLike<number>;
  /** Altitude per tile in quarter tiles. */
  alt: ArrayLike<number>;
  /** Biome palette per tile. */
  biome: ArrayLike<number>;
  pois: readonly { kind: PoiKind; p: readonly number[] }[];
}
/** Chunks by face and chunk coordinates (the World's chart cache; tests use generateChunk). */
export type ChunkSource = (face: number, cx: number, cy: number) => WildChunk;

/** Ground animals may stand here (by tile id): open ground, woods, flowers, sand, snow. */
export const GROUND_OK = new Uint8Array(17);
for (const t of [Tile.Ground, Tile.Forest, Tile.Flowers, Tile.Sand, Tile.Snow]) GROUND_OK[t] = 1;
/** Ducks and swans may swim here: shallows and rivers (never the open sea). */
export const SWIM_OK = new Uint8Array(17);
for (const t of [Tile.Shallows, Tile.River]) SWIM_OK[t] = 1;
/** Steepest ground a grazer stands on: altitude change to a neighbour, in quarter tiles (0.5 tile per tile). */
export const STEEP_Q = 2;

export const Ground = { Ok: 0, Water: 1, Bad: 2 } as const;
export type Ground = typeof Ground[keyof typeof Ground];

/** Pure terrain lookups for face coordinates, through a chunk source. */
export class Terrain {
  constructor(readonly src: ChunkSource) {}
  private chunkAt(face: number, i: number, j: number) { return this.src(face, Math.floor(i / CHUNK), Math.floor(j / CHUNK)); }
  /** Tile id at integer face tile (i, j); -1 off the face. */
  tile(face: number, i: number, j: number) {
    if (i < 0 || j < 0 || i >= N || j >= N) return -1;
    const c = this.chunkAt(face, i, j), k = (j - Math.floor(j / CHUNK) * CHUNK) * CHUNK + (i - Math.floor(i / CHUNK) * CHUNK);
    return c.tiles[k];
  }
  alt(face: number, i: number, j: number) {
    const c = this.chunkAt(face, i, j), k = (j - Math.floor(j / CHUNK) * CHUNK) * CHUNK + (i - Math.floor(i / CHUNK) * CHUNK);
    return c.alt[k];
  }
  /** Too steep for a grazer: a 4-neighbour more than STEEP_Q quarter tiles up or down (or off the face). */
  steep(face: number, i: number, j: number) {
    if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) return true;
    const a = this.alt(face, i, j);
    return Math.abs(this.alt(face, i + 1, j) - a) > STEEP_Q || Math.abs(this.alt(face, i - 1, j) - a) > STEEP_Q
      || Math.abs(this.alt(face, i, j + 1) - a) > STEEP_Q || Math.abs(this.alt(face, i, j - 1) - a) > STEEP_Q;
  }
  /** Class of the ground at continuous face coordinates. */
  ground(face: number, x: number, y: number): Ground {
    const i = Math.floor(x), j = Math.floor(y), t = this.tile(face, i, j);
    if (t < 0) return Ground.Bad;
    if (SWIM_OK[t]) return Ground.Water;
    if (!GROUND_OK[t] || this.steep(face, i, j)) return Ground.Bad;
    return Ground.Ok;
  }
  /** A ground animal may stand at (x, y). */
  walkable(face: number, x: number, y: number) { return this.ground(face, x, y) === Ground.Ok; }
  /** A duck or swan may swim at (x, y). */
  swimmable(face: number, x: number, y: number) { return this.ground(face, x, y) === Ground.Water; }
}

// ---- kinds --------------------------------------------------------------------------------------

export const KINDS = ['sheep', 'cow', 'deer', 'rabbit', 'duck', 'swan', 'lizard', 'songbird', 'crow', 'gull', 'flyer', 'firefly', 'owl'] as const;
export type Kind = typeof KINDS[number];
/** Where a kind lives: on the ground, on water, in the air (overhead or taking off), or a night glow. */
export type Realm = 'ground' | 'water' | 'air';
export const REALM: Record<Kind, Realm> = {
  sheep: 'ground', cow: 'ground', deer: 'ground', rabbit: 'ground', lizard: 'ground',
  duck: 'water', swan: 'water',
  songbird: 'air', crow: 'air', gull: 'air', flyer: 'air', firefly: 'air', owl: 'air',
};
/** Birds that peck about on the ground until the party comes near, then take off. */
export const PERCHED = new Set<Kind>(['songbird', 'crow', 'gull']);
/** Out only by night (fireflies, owls) or only by day (lizards, perched and passing birds). */
export const NIGHT_ONLY = new Set<Kind>(['firefly', 'owl']);
export const DAY_ONLY = new Set<Kind>(['lizard', 'songbird', 'crow', 'gull', 'flyer']);

/** Hard caps on animals awake at once: ground and water animals, birds (and glows), lizards (within ground). */
export const GROUND_MAX = 40, AIR_MAX = 20, LIZARD_MAX = 3;
/** Groups wake within ACTIVE tiles of the party and sleep past SLEEP (hysteresis). */
export const ACTIVE = 40, SLEEP = 52;
/** At most this many animals choose a new walk each frame (the costly part: terrain checks). */
export const REPICK_MAX = 6;
/** How often (s) groups are woken or put to sleep. */
export const REFRESH = 0.5;
/** New chunks' spawns worked out per refresh. */
export const SPAWN_PER_REFRESH = 2;
/** Party distances (tiles) that startle: deer, rabbits, perched birds, grazers (step aside), ducks, lizards. */
export const FLEE_R: Record<Kind, number> = {
  sheep: 2.2, cow: 2.2, deer: 7, rabbit: 5, duck: 3, swan: 3, lizard: 7, songbird: 5, crow: 5.5, gull: 5, flyer: 0, firefly: 0, owl: 0,
};

/** One deterministic group from a chunk: a kind, a home point and how many. */
export interface Spawn {
  /** Stable id: `${face}:${cx}:${cy}#${k}`. */
  id: string;
  kind: Kind;
  face: number;
  /** Home (face coordinates). */
  x: number; y: number;
  /** Members' start points (face coordinates), each checked against the terrain. */
  pts: number[];
  /** Overhead flocks: heading (radians in face coordinates) of their crossing. */
  dir: number;
  /** Seed for the group's own motion. */
  h: number;
}

const unit = (h: number) => (h >>> 0) / 4294967296;
const SALT = 0x5f17d;

/** Palettes (gen.ts BIOME): 0 plains, 1 forest, 2 desert, 3 swamp, 4 tundra, 5 lava, 6 coast, 7 hills, 8 mountains, 9 veil. */
// Climates (2026-12-14): jungle 10 (songbirds, fireflies, ponds), red rock 11 and canyons 12 (lizards),
// snowy peaks 13 (deer in the pines), cold coast 14 (pasture, ponds).
const PASTURE = new Set([0, 1, 6, 7, 14]);
const WOODLAND = new Set([0, 1, 3, 4, 7, 10, 13]);
const POND = new Set([0, 1, 3, 4, 6, 7, 9, 10, 13, 14]);
const SUNNY = new Set([0, 2, 5, 6, 7, 11, 12]);
const SONG = new Set([0, 1, 3, 7, 9, 10]);
const GLOW = new Set([0, 1, 3, 7, 9, 10]);
const TOWNISH = new Set<PoiKind>(['town', 'port', 'castle']);
const GLOOMY = new Set<PoiKind>(['dungeon', 'lair', 'wreck']);

/**
 * The groups living in chunk (face, cx, cy): pure, the same for the same seed and chunk every time. A
 * light population: most chunks hold one to three groups, many none.
 */
export function spawnsOf(seed: number, face: number, cx: number, cy: number, src: ChunkSource): Spawn[] {
  const chunk = src(face, cx, cy), terr = new Terrain(src);
  const out: Spawn[] = [];
  let n = 0;
  const r = () => unit(ihash3(seed ^ SALT, face * 4096 + cx, cy, n++));
  const x0 = cx * CHUNK, y0 = cy * CHUNK;
  const tileK = (k: number) => chunk.tiles[k];
  // Tile tallies and the palette most of the chunk wears.
  const pal = new Uint16Array(PALETTES);
  let water = 0, sea = 0, forest = 0, open = 0, sand = 0;
  for (let k = 0; k < CHUNK * CHUNK; k++) {
    const t = tileK(k);
    pal[chunk.biome[k] % PALETTES]++;
    if (t === Tile.Sea) sea++;
    if (SWIM_OK[t]) water++;
    if (t === Tile.Forest) forest++;
    if (t === Tile.Sand) sand++;
    if (t === Tile.Ground || t === Tile.Flowers) open++;
  }
  let main = 0;
  for (let b = 1; b < PALETTES; b++) if (pal[b] > pal[main]) main = b;
  const at = (k: number) => ({ x: x0 + (k % CHUNK) + 0.5, y: y0 + Math.floor(k / CHUNK) + 0.5 });
  const near = (k: number, pred: (t: number) => boolean, rad: number) => {
    const i = k % CHUNK, j = Math.floor(k / CHUNK);
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const t = terr.tile(face, x0 + i + dx, y0 + j + dy);
      if (t >= 0 && pred(t)) return true;
    }
    return false;
  };
  /** The first tile matching `ok` on a seeded walk through the whole chunk (a random start, a stride prime to its size). */
  const find = (ok: (k: number) => boolean) => {
    const NN = CHUNK * CHUNK, k0 = Math.floor(r() * NN);
    for (let q = 0; q < NN; q++) { const k = (k0 + q * 389) % NN; if (ok(k)) return k; }
    return -1;
  };
  const okGround = (k: number) => terr.walkable(face, at(k).x, at(k).y);
  const okWater = (k: number) => terr.swimmable(face, at(k).x, at(k).y);
  /** Place `count` members round (hx, hy) within `rad` tiles, each on ground the kind may use. */
  const add = (kind: Kind, k: number, count: number, rad: number) => {
    const h = at(k), pts: number[] = [];
    const ok = REALM[kind] === 'water' ? (x: number, y: number) => terr.swimmable(face, x, y)
      : REALM[kind] === 'ground' || PERCHED.has(kind) ? (x: number, y: number) => terr.walkable(face, x, y) : () => true;
    for (let m = 0, tries = 0; m < count && tries < count * 8; tries++) {
      const a = r() * Math.PI * 2, d = m === 0 ? 0 : 0.6 + r() * rad;
      const x = h.x + Math.cos(a) * d, y = h.y + Math.sin(a) * d;
      if (!ok(x, y)) continue;
      pts.push(x, y); m++;
    }
    if (!pts.length) return;
    out.push({ id: `${face}:${cx}:${cy}#${out.length}`, kind, face, x: h.x, y: h.y, pts, dir: r() * Math.PI * 2, h: ihash3(seed ^ SALT, face, cx * 7919 + cy, out.length) });
  };
  const towns = chunk.pois.filter(q => TOWNISH.has(q.kind)).length;
  const gloom = chunk.pois.filter(q => GLOOMY.has(q.kind)).length;

  // Flocks and herds: by towns (farms) nearly always; on open pasture now and then.
  if (PASTURE.has(main) && open > 120 && r() < (towns ? 0.9 : 0.22)) {
    const k = find(k => tileK(k) !== Tile.Forest && okGround(k) && near(k, t => t === Tile.Ground || t === Tile.Flowers, 1));
    if (k >= 0) { const cow = r() < 0.38; add(cow ? 'cow' : 'sheep', k, cow ? 2 + Math.floor(r() * 3) : 4 + Math.floor(r() * 4), cow ? 2.6 : 2.2); }
  }
  // Forest edges: deer and rabbits on open ground beside the trees.
  if (WOODLAND.has(main) && forest > 12 && open > 24) {
    const edge = (k: number) => tileK(k) !== Tile.Forest && okGround(k) && near(k, t => t === Tile.Forest, 2);
    if (r() < 0.38) { const k = find(edge); if (k >= 0) add('deer', k, 2 + Math.floor(r() * 2), 1.8); }
    if (r() < 0.5) { const k = find(edge); if (k >= 0) add('rabbit', k, 2 + Math.floor(r() * 2), 2); }
  }
  // Ponds and rivers inland: ducks, now and then a pair of swans.
  // A shore: open sea, or a beach (the sea's edge is shallows over sand; deep water lies further out).
  const coast = sea > 8 || (sand > 60 && water > 60) || main === 6 || main === 14;
  if (POND.has(main) && water > 6 && !coast && r() < 0.6) {
    const k = find(k => okWater(k) && !near(k, t => t === Tile.Sea, 3));
    if (k >= 0) { const swan = r() < 0.3; add(swan ? 'swan' : 'duck', k, swan ? 2 : 3 + Math.floor(r() * 3), 1.5); }
  }
  // Coasts: gulls on the shore by the sea (on the sand where there is some).
  if (coast && r() < 0.6) {
    const shore = (k: number) => okGround(k) && near(k, t => t === Tile.Sea || t === Tile.Shallows, 2);
    let k = find(k => tileK(k) === Tile.Sand && shore(k));
    if (k < 0) k = find(shore);
    if (k >= 0) add('gull', k, 3 + Math.floor(r() * 3), 2);
  }
  // Crows by crypts, dungeons, lairs and wrecks.
  if (gloom && r() < 0.85) {
    const k = find(okGround);
    if (k >= 0) add('crow', k, 3 + Math.floor(r() * 2), 2);
  }
  // Songbirds pecking in meadows.
  if (SONG.has(main) && open > 80 && r() < 0.2) {
    const k = find(k => okGround(k) && tileK(k) !== Tile.Forest);
    if (k >= 0) add('songbird', k, 4 + Math.floor(r() * 3), 1.6);
  }
  // Tiny lizards in sunny, dry ground (rare): one or two hidden spots.
  if (SUNNY.has(main) && r() < 0.35) {
    const k = find(k => okGround(k) && tileK(k) !== Tile.Snow && tileK(k) !== Tile.Forest);
    if (k >= 0) add('lizard', k, 1, 0);
  }
  // A flock crossing overhead (gulls by the sea, crows by gloomy places, else songbirds' bigger cousins).
  if (main !== 5 && r() < 0.12) add('flyer', Math.floor(r() * CHUNK * CHUNK), 3 + Math.floor(r() * 3), 1.2);
  // Night: fireflies over meadows, woods and marsh; an owl over the woods.
  if (GLOW.has(main) && r() < 0.4) { const k = find(k => okGround(k) || tileK(k) === Tile.Marsh); if (k >= 0) add('firefly', k, 1, 0); }
  if (WOODLAND.has(main) && forest > 60 && r() < 0.25) { const k = find(k => tileK(k) === Tile.Forest); if (k >= 0) add('owl', k, 1, 0); }
  return out;
}

// ---- runtime --------------------------------------------------------------------------------------

export type State = 'graze' | 'idle' | 'walk' | 'flee' | 'fly' | 'hidden' | 'dart' | 'hide' | 'gone' | 'dip';

/** One pooled animal. Only the pool's own objects ever exist (no allocation while running). */
export interface Animal {
  live: boolean;
  kind: Kind;
  /** Index of its group in Wildlife.groups, and its member index. */
  g: number; m: number;
  face: number;
  x: number; y: number;
  /** Walk target. */
  tx: number; ty: number;
  /** Height above the ground (tiles): birds in the air. */
  alt: number;
  /** Air velocity (tiles/s). */
  vx: number; vy: number; vz: number;
  state: State;
  /** Seconds left in this state. */
  t: number;
  /** Seconds in this state so far (animation). */
  age: number;
  /** -1 faces left (toward -x on screen after projection), 1 right: set by the World from screen motion. */
  dir: -1 | 1;
  /** Seed for its seeded choices, and a step counter. */
  h: number; n: number;
  /** 0..1 fade (hiding lizards, birds flying off). */
  alpha: number;
  /** Moved this frame (walk animation). */
  moving: boolean;
}

interface Group {
  spawn: Spawn;
  awake: boolean;
  /** Pool slots of its members (-1: none). */
  slots: number[];
  /** Perched birds that flew off and lizards that hid stay away until the group sleeps. */
  spent: boolean;
  /** Distance to the party at the last refresh (tiles). */
  dist: number;
}

/** What the camera sees, in face coordinates: the party, the view's forward direction, and its reach. */
export interface View {
  face: number;
  x: number; y: number;
  /** Unit forward direction in face coordinates. */
  fx: number; fy: number;
  /** Tiles: farthest drawn, how far behind the party still counts (the camera stands back), half-width growth. */
  far: number; behind: number; spread: number;
}

export interface WildStats {
  ground: number; air: number; lizards: number;
  /** Animals updated and skipped (off camera) in the last update. */
  updated: number; culled: number;
  /** Walk choices made in the last update. */
  repicks: number;
  pool: number; groups: number;
}

const mkAnimal = (): Animal => ({ live: false, kind: 'sheep', g: -1, m: 0, face: 0, x: 0, y: 0, tx: 0, ty: 0, alt: 0, vx: 0, vy: 0, vz: 0, state: 'idle', t: 0, age: 0, dir: 1, h: 0, n: 0, alpha: 1, moving: false });

/** Walking pace (tiles/s), fleeing pace, and how far from home they wander. */
const PACE: Record<Kind, number> = { sheep: 0.32, cow: 0.24, deer: 0.5, rabbit: 1.4, duck: 0.35, swan: 0.25, lizard: 0.6, songbird: 0.6, crow: 0.5, gull: 0.5, flyer: 3.2, firefly: 0, owl: 1.6 };
const RUN: Record<Kind, number> = { sheep: 0.9, cow: 0.7, deer: 3.4, rabbit: 3, duck: 0.9, swan: 0.7, lizard: 5, songbird: 4.5, crow: 4, gull: 4, flyer: 3.2, firefly: 0, owl: 1.6 };
const WANDER: Record<Kind, number> = { sheep: 3.2, cow: 3.6, deer: 3, rabbit: 2.4, duck: 2.2, swan: 2.2, lizard: 3, songbird: 2, crow: 2.2, gull: 2.4, flyer: 0, firefly: 0, owl: 0 };
/** Overhead flocks: how long their crossing is (tiles), height (tiles). */
const FLIGHT_LEN = 90, FLIGHT_ALT = 7;

export class Wildlife {
  readonly terrain: Terrain;
  /** The fixed pool: GROUND_MAX + AIR_MAX animals, made once. */
  readonly pool: Animal[];
  readonly groups: Group[] = [];
  readonly stats: WildStats = { ground: 0, air: 0, lizards: 0, updated: 0, culled: 0, repicks: 0, pool: 0, groups: 0 };
  /** Spawn lists by chunk key, kept for the chunks round the party (pure, so dropping one is harmless). */
  private readonly spawnCache = new Map<string, Group[]>();
  private refreshIn = 0;
  /** Chunks round the party still to be worked out (the next update refreshes again). */
  private pending = false;
  private lastChunk = '';
  private night = 0;
  private time = 0;

  constructor(readonly seed: number, src: ChunkSource) {
    this.terrain = new Terrain(src);
    this.pool = [];
    for (let k = 0; k < GROUND_MAX + AIR_MAX; k++) this.pool.push(mkAnimal());
  }

  /** Forget everything awake (a warp, a new game, an interior): the pool stays. */
  clear() {
    for (const a of this.pool) a.live = false;
    for (const g of this.groups) { g.awake = false; g.spent = false; g.slots.fill(-1); }
    this.lastChunk = ''; this.refreshIn = 0;
  }

  /** Inside the camera's view (with a margin): only these are updated and drawn. */
  inView(v: View, face: number, x: number, y: number, margin = 3) {
    if (face !== v.face) return false;
    const dx = x - v.x, dy = y - v.y;
    const d = dx * v.fx + dy * v.fy, lat = dx * -v.fy + dy * v.fx;
    if (d < -v.behind - margin || d > v.far + margin) return false;
    return Math.abs(lat) < (d + v.behind) * v.spread + margin + 4;
  }

  /**
   * Advance by dt seconds. Called from the World's draw pass only (never in the background or an offline
   * catch-up). `night` 0..1 (owls and fireflies by night; lizards and most birds by day).
   */
  update(dt: number, v: View, night: number) {
    dt = Math.min(dt, 0.1);
    this.night = night; this.time += dt;
    const st = this.stats;
    st.updated = 0; st.culled = 0; st.repicks = 0;
    this.refreshIn -= dt;
    const key = `${v.face}:${Math.floor(v.x / CHUNK)}:${Math.floor(v.y / CHUNK)}`;
    if (this.refreshIn <= 0 || key !== this.lastChunk) { this.refresh(v); this.refreshIn = this.pending ? 0 : REFRESH; this.lastChunk = key; }
    for (const a of this.pool) {
      if (!a.live) continue;
      if (!this.inView(v, a.face, a.x, a.y)) {
        st.culled++;
        // Birds flying off and a lizard slipping away finish leaving when they pass out of view (never frozen mid-air).
        if (a.state === 'fly' && PERCHED.has(a.kind) || a.state === 'hide') this.gone(a);
        continue;
      }
      st.updated++;
      this.step(a, dt, v);
    }
    let gr = 0, air = 0, liz = 0;
    for (const a of this.pool) if (a.live) { if (REALM[a.kind] === 'air') air++; else gr++; if (a.kind === 'lizard') liz++; }
    st.ground = gr; st.air = air; st.lizards = liz; st.pool = this.pool.length; st.groups = this.groups.length;
  }

  /** The groups of the chunks round the party: wake the nearest within the caps, put far ones to sleep. */
  private refresh(v: View) {
    const ccx = Math.floor(v.x / CHUNK), ccy = Math.floor(v.y / CHUNK), R = Math.ceil(ACTIVE / CHUNK);
    const want = new Set<string>();
    let made = 0;
    this.pending = false;
    // Nearest rings first; at most SPAWN_PER_REFRESH new chunks are worked out per refresh (no stall on arrival).
    for (let ring = 0; ring <= R; ring++) for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
      const cx = ccx + dx, cy = ccy + dy;
      if (cx < 0 || cy < 0 || cx * CHUNK >= N || cy * CHUNK >= N) continue;
      const k = `${v.face}:${cx}:${cy}`;
      want.add(k);
      if (!this.spawnCache.has(k)) {
        if (made >= SPAWN_PER_REFRESH) { this.pending = true; continue; }
        made++;
        const gs = spawnsOf(this.seed, v.face, cx, cy, this.terrain.src).map(s => ({ spawn: s, awake: false, slots: new Array(s.pts.length / 2).fill(-1), spent: false, dist: Infinity }));
        this.spawnCache.set(k, gs);
        for (const g of gs) this.groups.push(g);
      }
    }
    // Chunks far behind: their groups go to sleep and are dropped (they come back the same).
    for (const [k, gs] of this.spawnCache) {
      if (want.has(k)) continue;
      for (const g of gs) this.sleep(g);
      this.spawnCache.delete(k);
      for (const g of gs) { const i = this.groups.indexOf(g); if (i >= 0) this.groups.splice(i, 1); }
      this.reindex();
    }
    for (const g of this.groups) g.dist = g.spawn.face === v.face ? Math.hypot(g.spawn.x - v.x, g.spawn.y - v.y) : Infinity;
    for (const g of this.groups) {
      if (g.awake && (g.dist > SLEEP || !this.timely(g.spawn.kind))) this.sleep(g);
      if (!g.awake && g.dist > SLEEP) g.spent = false;   // far enough: the birds come back, the lizard is out again
    }
    // Wake the nearest first, while the caps allow.
    const order = this.groups.filter(g => !g.awake && !g.spent && g.dist <= ACTIVE && this.timely(g.spawn.kind)).sort((a, b) => a.dist - b.dist);
    for (const g of order) this.wake(g);
  }

  private timely(kind: Kind) {
    if (NIGHT_ONLY.has(kind)) return this.night > 0.5;
    if (DAY_ONLY.has(kind)) return this.night < 0.5;
    return true;
  }

  private reindex() { this.groups.forEach((g, i) => { for (const s of g.slots) if (s >= 0) this.pool[s].g = i; }); }

  private counts() {
    let gr = 0, air = 0, liz = 0;
    for (const a of this.pool) if (a.live) { if (REALM[a.kind] === 'air') air++; else gr++; if (a.kind === 'lizard') liz++; }
    return { gr, air, liz };
  }

  private wake(g: Group) {
    const s = g.spawn, n = s.pts.length / 2, air = REALM[s.kind] === 'air';
    const c = this.counts();
    // Overhead flocks and glows count once per member like everyone else; a group wakes whole or not at all.
    if (air ? c.air + n > AIR_MAX : c.gr + n > GROUND_MAX) return;
    if (s.kind === 'lizard' && c.liz + n > LIZARD_MAX) return;
    const gi = this.groups.indexOf(g);
    let m = 0;
    for (let k = 0; k < this.pool.length && m < n; k++) {
      const a = this.pool[k];
      if (a.live) continue;
      a.live = true; a.kind = s.kind; a.g = gi; a.m = m; a.face = s.face;
      a.x = a.tx = s.pts[m * 2]; a.y = a.ty = s.pts[m * 2 + 1];
      a.alt = s.kind === 'flyer' ? FLIGHT_ALT : s.kind === 'owl' ? 5 : s.kind === 'firefly' ? 0.6 : 0;
      a.vx = a.vy = a.vz = 0; a.h = (s.h ^ (m * 0x9e3779b1)) >>> 0; a.n = 0; a.alpha = 1; a.moving = false; a.age = 0;
      a.dir = (a.h & 1) ? 1 : -1;
      a.state = s.kind === 'lizard' ? 'hidden' : s.kind === 'flyer' || s.kind === 'owl' || s.kind === 'firefly' ? 'fly' : 'graze';
      a.t = 1 + this.rnd(a) * 3;
      g.slots[m] = k; m++;
    }
    g.awake = true;
  }

  private sleep(g: Group) {
    for (let m = 0; m < g.slots.length; m++) { const k = g.slots[m]; if (k >= 0) this.pool[k].live = false; g.slots[m] = -1; }
    g.awake = false;
  }

  /** Flown off or hidden: out of the pool, and its group stays away until it sleeps. */
  private gone(a: Animal) {
    const g = this.groups[a.g];
    a.live = false;
    if (g) { g.slots[a.m] = -1; g.spent = true; }
  }

  /** Enter a state for t seconds (a plain function: no closure per frame). */
  private readonly to = (a: Animal, st: State, t: number) => { a.state = st; a.t = t; a.age = 0; };

  private rnd(a: Animal) { return unit(ihash3(a.h, a.n++, 0x77, 0)); }

  /** Pick a walk target within the group's range on ground the kind may use (a few seeded tries, checked along the way). */
  private pick(a: Animal, cx: number, cy: number, rad: number, away?: { x: number; y: number }, run = 0) {
    this.stats.repicks++;
    for (let q = 0; q < 6; q++) {
      let tx: number, ty: number;
      if (away) {
        // Run off away from the party (spread a little each try).
        let ax = a.x - away.x, ay = a.y - away.y;
        const l = Math.hypot(ax, ay) || 1;
        const spread = (this.rnd(a) - 0.5) * (0.8 + q * 0.5), c = Math.cos(spread), s = Math.sin(spread);
        ax /= l; ay /= l;
        tx = a.x + (ax * c - ay * s) * run; ty = a.y + (ax * s + ay * c) * run;
      } else {
        const an = this.rnd(a) * Math.PI * 2, d = 0.5 + this.rnd(a) * rad;
        tx = cx + Math.cos(an) * d; ty = cy + Math.sin(an) * d;
      }
      if (this.clearLine(a.kind, a.face, a.x, a.y, tx, ty)) { a.tx = tx; a.ty = ty; return true; }
    }
    return false;
  }

  /** The kind may stand at (x, y): water birds on water, the rest on open ground. */
  ok(kind: Kind, face: number, x: number, y: number) {
    return REALM[kind] === 'water' ? this.terrain.swimmable(face, x, y) : this.terrain.walkable(face, x, y);
  }

  /** Every point of the straight walk from (x0, y0) to (x1, y1) is fine for the kind (checked each 0.25 tile). */
  private clearLine(kind: Kind, face: number, x0: number, y0: number, x1: number, y1: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.25));
    for (let k = 1; k <= n; k++) if (!this.ok(kind, face, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)) return false;
    return true;
  }

  /** Move toward the target at `pace`; each step is checked (a blocked step stops the walk). True when there. */
  private moveTo(a: Animal, pace: number, dt: number) {
    const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
    if (d < 0.05) return true;
    const s = Math.min(d, pace * dt), nx = a.x + dx / d * s, ny = a.y + dy / d * s;
    if (!this.ok(a.kind, a.face, nx, ny)) { a.tx = a.x; a.ty = a.y; return true; }
    a.x = nx; a.y = ny; a.moving = true;
    return s >= d;
  }

  private step(a: Animal, dt: number, v: View) {
    a.age += dt; a.t -= dt; a.moving = false;
    const g = this.groups[a.g], s = g.spawn;
    const pd = a.face === v.face ? Math.hypot(a.x - v.x, a.y - v.y) : Infinity;
    const scared = pd < FLEE_R[a.kind];
    const canPick = this.stats.repicks < REPICK_MAX;
    const to = this.to;
    switch (a.kind) {
      case 'flyer': {
        // Along a straight crossing through home, wrapping round (no terrain): a flock in a loose V.
        const dx = Math.cos(s.dir), dy = Math.sin(s.dir), off = (a.m % 2 ? 1 : -1) * Math.ceil(a.m / 2);
        const u = ((this.time * PACE.flyer + (s.h % 1000) / 1000 * FLIGHT_LEN) % FLIGHT_LEN) - FLIGHT_LEN / 2 - Math.abs(off) * 0.9;
        a.x = s.x + dx * u - dy * off * 0.9; a.y = s.y + dy * u + dx * off * 0.9;
        a.alt = FLIGHT_ALT + Math.sin(this.time * 0.7 + a.m) * 0.4; a.moving = true;
        return;
      }
      case 'owl': {
        const an = this.time * 0.35 + (s.h % 628) / 100;
        a.x = s.x + Math.cos(an) * 6; a.y = s.y + Math.sin(an) * 6; a.alt = 5 + Math.sin(this.time * 0.5) * 0.6; a.moving = true;
        return;
      }
      case 'firefly': return;   // the glow drifts in the drawing (its dots are pure functions of time)
    }
    if (a.state === 'fly') {
      // Taken off: climb away from the party, fade out once far, then gone (the group is spent).
      a.x += a.vx * dt; a.y += a.vy * dt; a.alt = Math.min(9, a.alt + a.vz * dt); a.vz = Math.max(0.6, a.vz - dt * 0.8);
      a.moving = true;
      if (a.age > 3) a.alpha = Math.max(0, 1 - (a.age - 3) / 1.5);
      if (a.alpha <= 0) this.gone(a);
      return;
    }
    if (PERCHED.has(a.kind)) {
      if (scared) {
        // The whole flock goes up together.
        for (const k of g.slots) {
          if (k < 0) continue;
          const b = this.pool[k];
          if (b.state === 'fly') continue;
          let ax = b.x - v.x, ay = b.y - v.y; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
          const sp = RUN[b.kind] * (0.85 + this.rnd(b) * 0.3), tw = (this.rnd(b) - 0.5) * 0.9;
          b.vx = (ax * Math.cos(tw) - ay * Math.sin(tw)) * sp; b.vy = (ax * Math.sin(tw) + ay * Math.cos(tw)) * sp; b.vz = 3 + this.rnd(b) * 1.5;
          b.state = 'fly'; b.age = 0; b.t = 5;
        }
        return;
      }
    }
    if (a.kind === 'lizard') { this.lizard(a, g, dt, v, pd, canPick); return; }
    if (a.state === 'flee') {
      const there = this.moveTo(a, RUN[a.kind], dt);
      if (there || a.t <= 0) to(a, 'idle', 1.2 + this.rnd(a) * 2);
      return;
    }
    if (scared && canPick) {
      const run = a.kind === 'deer' ? 6 + this.rnd(a) * 3 : a.kind === 'rabbit' ? 4 + this.rnd(a) * 2 : 1.6 + this.rnd(a);
      if (this.pick(a, 0, 0, 0, v, run)) { to(a, 'flee', 4); return; }
    }
    if (a.state === 'walk') {
      if (this.moveTo(a, PACE[a.kind], dt) || a.t <= 0) to(a, this.rnd(a) < 0.65 ? 'graze' : 'idle', 1.5 + this.rnd(a) * 4);
      return;
    }
    if (a.t > 0) return;
    // Grazing and idling done: a short walk about home (or a dip on the water).
    if ((a.kind === 'duck' || a.kind === 'swan') && a.state !== 'dip' && this.rnd(a) < 0.25) { to(a, 'dip', 1.1); return; }
    if (!canPick) return;
    const far = Math.hypot(a.x - s.x, a.y - s.y) > WANDER[a.kind] * 1.6;
    if (this.pick(a, far ? s.x : a.x * 0.5 + s.x * 0.5, far ? s.y : a.y * 0.5 + s.y * 0.5, WANDER[a.kind] * (far ? 0.6 : 1))) to(a, 'walk', 8);
    else to(a, 'graze', 1 + this.rnd(a) * 2);
  }

  /** Hidden until the party is close and in view, then a quick dart or two, then it hides (gone until the group sleeps). */
  private lizard(a: Animal, g: Group, dt: number, v: View, pd: number, canPick: boolean) {
    const to = this.to;
    switch (a.state) {
      case 'hidden':
        if (pd < FLEE_R.lizard && pd > 2 && canPick) {
          // Off at a slant across the party's way: a run of 2-4 tiles.
          const side = this.rnd(a) < 0.5 ? -1 : 1;
          const ax = -v.fy * side + (a.x - v.x) / pd * 0.6, ay = v.fx * side + (a.y - v.y) / pd * 0.6;
          const len = 2 + this.rnd(a) * 2, l = Math.hypot(ax, ay) || 1;
          const tx = a.x + ax / l * len, ty = a.y + ay / l * len;
          if (this.clearLine('lizard', a.face, a.x, a.y, tx, ty)) { a.tx = tx; a.ty = ty; this.stats.repicks++; to(a, 'dart', 1.2); }
          else this.stats.repicks++;
        }
        return;
      case 'dart': {
        // Quick spurts with tiny pauses (a lizard's stop-start run).
        const burst = (a.age % 0.45) < 0.3;
        if (!burst) return;
        if (this.moveTo(a, RUN.lizard, dt) || a.t <= 0) to(a, 'hide', 0.35);
        return;
      }
      case 'hide':
        a.alpha = Math.max(0, a.t / 0.35);
        if (a.t <= 0) this.gone(a);
        return;
    }
  }
}
