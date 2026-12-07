// Deterministic procedural planet for Idle Fantasy 1.1 ("Big World", design rev 2).
// Everything is a pure function of (worldSeed, point on the sphere).
import { ADJECTIVES, REGIONS } from '../content';
import { fbm3, ihash, ridge3, u01 } from './noise';
import { angle, dot, FACES, fromFace, N, norm, RADIUS, tileCenter, tileOf, type V3 } from './sphere';

export const CHUNK = 32;
export const CHUNKS_PER_FACE = N / CHUNK;
export const SAFE_RADIUS = 6;

export const Tile = { Ground: 0, Road: 1, Shallows: 2, Sea: 3, Mountain: 4, Forest: 5, Flowers: 6, Sand: 7, Cliff: 8 } as const;
export type Tile = typeof Tile[keyof typeof Tile];
/** Impassable: mountains and cliffs only. Water is crossed by boat. */
export const BLOCKED = new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 1]);
export const WATER = new Uint8Array([0, 0, 1, 1, 0, 0, 0, 0, 0]);

// Tuned with tools/planet-stats.ts: ~40% ocean, ~6% of land impassable, ~8% Dread.
export const OCEAN_SHARE = 0.4;
const SHALLOW = 0.022;
const BEACH = 0.009;
/** Smooth fields are sampled on a global lattice every LATTICE tiles of face coordinates and
 *  interpolated per tile. That is ~16x cheaper per chunk and still a pure function of the tile. */
const LATTICE = 4;

export type PoiKind = 'town' | 'port' | 'dungeon' | 'landmark' | 'shard' | 'lair' | 'island' | 'wreck' | 'marvel' | 'castle' | 'wonder';
export interface Poi { id: string; kind: PoiKind; p: V3; name: string; region: number }

// ---- fields ------------------------------------------------------------------------------
/** Raw elevation at unit vector p. */
export function elevation(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const cont = fbm3(seed ^ 0x1234567, x / 2600, y / 2600, z / 2600, 4);
  const detail = fbm3(seed ^ 0x7654321, x / 170, y / 170, z / 170, 2);
  return cont * 0.82 + detail * 0.18;
}

export function isSeaAt(seed: number, p: V3) { return elevation(seed, p) < planet(seed).seaLevel; }

const NF = 5; // fields per lattice point: elevation, ridge, pass, trail, moisture
function latticePoint(seed: number, face: number, li: number, lj: number, out: Float32Array, o: number) {
  const p = fromFace(face, li * LATTICE, lj * LATTICE);
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  out[o] = elevation(seed, p);
  out[o + 1] = ridge3(seed ^ 0x2468ace, x / 150, y / 150, z / 150);
  out[o + 2] = fbm3(seed ^ 0x13579b, x / 700, y / 700, z / 700, 2);
  out[o + 3] = fbm3(seed ^ 0x51ed27, x / 620, y / 620, z / 620, 2);
  out[o + 4] = fbm3(seed ^ 0x9e3779, x / 320, y / 320, z / 320, 2);
}

function classify(seed: number, sea: number, f: ArrayLike<number>, ds: number, i: number, j: number): Tile {
  let e = f[0];
  if (ds < 40) e += (40 - ds) / 40 * 0.08;
  if (e < sea) return e > sea - SHALLOW ? Tile.Shallows : Tile.Sea;
  const h = e - sea;
  if (h < BEACH) return Tile.Sand;
  if (ds >= SAFE_RADIUS && h > 0.025 && f[1] > 0.9 && f[2] > 0.5) return f[1] > 0.935 ? Tile.Mountain : Tile.Cliff;
  if (Math.abs(f[3] - 0.5) < 0.0045) return Tile.Road;
  if (f[4] > 0.575) return Tile.Forest;
  if (f[4] < 0.43 && (ihash(seed ^ 0xf10, i, j) & 15) === 0) return Tile.Flowers;
  return Tile.Ground;
}

const one = new Float32Array(4 * NF);
/** Terrain of tile (face, i, j). Identical to what generateChunk produces for that tile. */
export function tileAt(seed: number, face: number, i: number, j: number): Tile {
  const pl = planet(seed);
  return classify(seed, pl.seaLevel, tileFields(seed, face, i, j), angle(tileCenter(face, i, j), pl.spawn) * RADIUS, i, j);
}

function tileFields(seed: number, face: number, i: number, j: number) {
  const li = Math.floor(i / LATTICE), lj = Math.floor(j / LATTICE);
  latticePoint(seed, face, li, lj, one, 0);
  latticePoint(seed, face, li + 1, lj, one, NF);
  latticePoint(seed, face, li, lj + 1, one, 2 * NF);
  latticePoint(seed, face, li + 1, lj + 1, one, 3 * NF);
  const u = ((i + 0.5) - li * LATTICE) / LATTICE, v = ((j + 0.5) - lj * LATTICE) / LATTICE;
  const f = new Float32Array(NF);
  for (let k = 0; k < NF; k++) {
    const a = one[k] + (one[NF + k] - one[k]) * u;
    const b = one[2 * NF + k] + (one[3 * NF + k] - one[2 * NF + k]) * u;
    f[k] = a + (b - a) * v;
  }
  return f;
}

/** Terrain under unit vector p. */
export function terrain(seed: number, p: V3): Tile {
  const t = tileOf(p);
  return tileAt(seed, t.face, t.i, t.j);
}

/** Danger field D(p) (design §4.1). */
export function danger(seed: number, p: V3, spawn: V3) {
  const theta = angle(p, spawn);
  const s = theta / Math.PI;
  // Rises steadily from the start (≈1.3 at 1,200 tiles, 3.6 a quarter of the way round, 11 at the
  // antipode), so a party that never spends meets its frontier early (design §4.5).
  const base = 11 * Math.pow(s, 0.8);
  // Local variation fades in over the first 3,000 tiles, so there are no easy valleys near the start.
  const w = Math.min(1, theta * RADIUS / 3000);
  if (w === 0) return 0;
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const n = fbm3(seed ^ 0xd00d, x / 1500, y / 1500, z / 1500, 2);
  return Math.max(0, base + w * (5 * (n - 0.5) + 3 * dread(seed, p)));
}

/** 0..1 strength of a Dread zone / Maelstrom at p. */
export function dread(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const r = ridge3(seed ^ 0xdead5, x / 1900, y / 1900, z / 1900);
  return Math.min(1, Math.max(0, (r - 0.945) / 0.03));
}

// ---- planet: spawn + regions ------------------------------------------------------------
export interface Region {
  id: number; p: V3; level: number; sea: boolean; palette: number; name: string; guardian: string;
}
export interface Planet { seed: number; seaLevel: number; spawn: V3; regions: Region[]; buckets: Map<number, number[]>; lairs: Map<number, V3>; castles: Map<number, Castle | null>; wonders: Map<number, Wonder | null> }

export const REGION_COUNT = 400;
const BUCKETS = 16;
const planets = new Map<number, Planet>();

function randomUnit(h1: number, h2: number): V3 {
  const z = u01(h1) * 2 - 1;
  const phi = u01(h2) * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

function findSpawn(seed: number, sea: number): V3 {
  for (let k = 0; k < 4000; k++) {
    const p = randomUnit(ihash(seed, k, 11), ihash(seed, k, 12));
    const e = elevation(seed, p);
    if (e < sea + 0.05) continue;
    // Inland: sea must be at least ~60 tiles away in every compass direction.
    let inland = true;
    for (let a = 0; a < 8 && inland; a++) {
      const q = offset(p, Math.cos(a * Math.PI / 4) * 60, Math.sin(a * Math.PI / 4) * 60);
      if (elevation(seed, q) < sea) inland = false;
    }
    if (inland && open(seed, sea, p)) return p;
  }
  return [0, 0, 1];
}

/**
 * The start must not sit in a pocket walled in by mountains (the start area itself is kept clear,
 * so a spawn inside a massif would be an enclosed clearing). Cast 16 rays from the clearing's edge
 * out to 90 tiles, ignoring the clearing, and require at least 6 to be free of mountains and cliffs.
 */
function open(seed: number, sea: number, p: V3) {
  let clear = 0;
  for (let a = 0; a < 16; a++) {
    let ok = true;
    for (let r = SAFE_RADIUS - 2; r <= 90 && ok; r += 1) {
      const q = offset(p, Math.cos(a * Math.PI / 8) * r, Math.sin(a * Math.PI / 8) * r);
      const t = tileOf(q);
      if (BLOCKED[rawTile(seed, sea, t.face, t.i, t.j)]) ok = false;
    }
    if (ok) clear++;
  }
  return clear >= 6;
}

/** Tile type ignoring the start clearing (usable while the planet is being built). */
function rawTile(seed: number, sea: number, face: number, i: number, j: number) {
  return classify(seed, sea, tileFields(seed, face, i, j), 1e9, i, j);
}

/** Point `dx`, `dy` tiles from p in a local (arbitrary but fixed) tangent frame. */
export function offset(p: V3, dx: number, dy: number): V3 {
  const ref: V3 = Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const ex = norm([ref[1] * p[2] - ref[2] * p[1], ref[2] * p[0] - ref[0] * p[2], ref[0] * p[1] - ref[1] * p[0]]);
  const ey: V3 = [p[1] * ex[2] - p[2] * ex[1], p[2] * ex[0] - p[0] * ex[2], p[0] * ex[1] - p[1] * ex[0]];
  return norm([
    p[0] + (ex[0] * dx + ey[0] * dy) / RADIUS,
    p[1] + (ex[1] * dx + ey[1] * dy) / RADIUS,
    p[2] + (ex[2] * dx + ey[2] * dy) / RADIUS,
  ]);
}

const NOUNS = [
  ['Downs', 'Meadows', 'Vale', 'Fields'], ['Wood', 'Weald', 'Thicket', 'Forest'],
  ['Dunes', 'Barrens', 'Sands', 'Waste'], ['Fen', 'Marsh', 'Mire', 'Bog'],
  ['Crest', 'Snowfield', 'Tundra', 'Peaks'], ['Ruins', 'Ashlands', 'Cinders', 'Scorch'],
  ['Shoals', 'Reefs', 'Strand', 'Tidelands'], ['Steppe', 'Spires', 'Heights', 'Plateau'],
  ['Crater', 'Starfield', 'Glimmer', 'Shardlands'], ['Rim', 'Veil', 'Hollows', 'Gloaming'],
];
const SYL = ['kesh', 'vor', 'lun', 'mar', 'tir', 'osk', 'hal', 'zen', 'rua', 'bel', 'dra', 'quen', 'ith', 'sol', 'ny', 'ar'];
const SEA_WORDS = ['Sea', 'Deeps', 'Gulf', 'Expanse', 'Waters', 'Main', 'Sound', 'Abyss'];
const SEA_ADJ = ['Glass', 'Grey', 'Singing', 'Drowned', 'Pearl', 'Storm', 'Silver', 'Moonlit', 'Sunken', 'Whale', 'Amber', 'Starless'];
const SEA_BOSSES = ['Kraken Matriarch', 'Hollow Galleon', 'Abyssal Leviathan', 'Tidecrown Crab', 'Storm Serpent', 'Drift Jelly Queen'];

const word = (h: number) => {
  const a = SYL[h % 16], b = SYL[(h % 16 + 1 + (h >>> 4) % 15) % 16];
  return a[0].toUpperCase() + a.slice(1) + b;
};

export function planet(seed: number): Planet {
  const hit = planets.get(seed);
  if (hit) return hit;
  const els: number[] = [];
  for (let k = 0; k < 3000; k++) els.push(elevation(seed, randomUnit(ihash(seed ^ 0x5ea, k, 1), ihash(seed ^ 0x5ea, k, 2))));
  els.sort((a, b) => a - b);
  const seaLevel = els[Math.floor(els.length * OCEAN_SHARE)];
  const spawn = findSpawn(seed, seaLevel);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const rot = u01(ihash(seed, 5, 5)) * Math.PI * 2;
  const regions: Region[] = [];
  for (let i = 0; i < REGION_COUNT; i++) {
    const y = 1 - 2 * (i + 0.5) / REGION_COUNT;
    const r = Math.sqrt(1 - y * y);
    const h = ihash(seed ^ 0xa11ce, i, 1);
    const phi = i * golden + rot + (u01(h) - 0.5) * 0.25;
    const yy = y + (u01(h >>> 3 ^ 0x5bd1) - 0.5) * 0.02;
    const p = norm([r * Math.cos(phi), yy, r * Math.sin(phi)]);
    regions.push({ id: i, p, level: 0, sea: false, palette: 0, name: '', guardian: '' });
  }
  // The region nearest spawn is the starting region; snap its seed to the spawn.
  let first = 0;
  for (const g of regions) if (dot(g.p, spawn) > dot(regions[first].p, spawn)) first = g.id;
  regions[first].p = spawn;
  for (const g of regions) {
    const h = ihash(seed ^ 0xbeef, g.id, 2);
    g.level = g.id === first ? 0 : danger(seed, g.p, spawn);
    g.sea = g.id !== first && elevation(seed, g.p) < seaLevel;
    const jitter = h % 4 === 0 ? -1 : h % 4 === 1 ? 1 : 0;
    g.palette = g.id === first ? 0 : Math.max(0, Math.min(9, Math.round(g.level * 0.82) + jitter));
    if (g.sea) {
      const sw = SEA_WORDS[(h >>> 6) % SEA_WORDS.length];
      g.name = (h >>> 9) % 3 === 0 ? `${word(h >>> 12)} ${sw}` : `The ${SEA_ADJ[(h >>> 12) % SEA_ADJ.length]} ${sw}`;
      g.guardian = SEA_BOSSES[(h >>> 16) % SEA_BOSSES.length];
    } else {
      const noun = NOUNS[g.palette][(h >>> 6) % 4];
      const lead = (h >>> 9) % 3;
      g.name = g.id === first ? REGIONS[0].name
        : lead === 0 ? `${word(h >>> 12)} ${noun}`
        : lead === 1 ? `The ${ADJECTIVES[g.palette][(h >>> 12) % 4]} ${noun}`
        : `${ADJECTIVES[g.palette][(h >>> 12) % 4]}${['wick', 'more', 'reach', 'mark'][(h >>> 15) % 4]} ${noun}`;
      g.guardian = REGIONS[g.palette].bossName;
    }
  }
  const pl: Planet = { seed, seaLevel, spawn, regions, buckets: new Map(), lairs: new Map(), castles: new Map(), wonders: new Map() };
  planets.set(seed, pl);
  return pl;
}

function candidates(pl: Planet, p: V3) {
  const t = tileOf(p);
  const bi = Math.floor(t.i / (N / BUCKETS)), bj = Math.floor(t.j / (N / BUCKETS));
  const key = (t.face * BUCKETS + bi) * BUCKETS + bj;
  let list = pl.buckets.get(key);
  if (!list) {
    const c = fromFace(t.face, (bi + 0.5) * N / BUCKETS, (bj + 0.5) * N / BUCKETS);
    list = pl.regions.map(r => r.id).sort((a, b) => dot(pl.regions[b].p, c) - dot(pl.regions[a].p, c)).slice(0, 10);
    pl.buckets.set(key, list);
  }
  return list;
}

/** Width in tiles of the blend band centred on each region border (design §2.8 rev 4): ~2.7 min of walking. */
export const BLEND_BAND = 360;

/**
 * Weights of every region near p: 1 for the nearest, 1 - smoothstep(gap / half band) for the others,
 * where gap is the distance (tiles) to the bisector with the nearest. Continuous everywhere, also
 * where three regions meet.
 */
function regionWeights(seed: number, p: V3) {
  const pl = planet(seed);
  const q = warpRegion(seed, p);
  const ids = candidates(pl, q);
  const ang = ids.map(id => Math.acos(Math.max(-1, Math.min(1, dot(pl.regions[id].p, q)))));
  let near = 0;
  for (let k = 1; k < ids.length; k++) if (ang[k] < ang[near]) near = k;
  const out: { id: number; w: number }[] = [];
  for (let k = 0; k < ids.length; k++) {
    const s = Math.min(1, (ang[k] - ang[near]) / 2 * RADIUS / (BLEND_BAND / 2));
    const w = 1 - s * s * (3 - 2 * s);
    if (w > 0) out.push({ id: ids[k], w });
  }
  out.sort((x, y) => y.w - x.w || (x.id === ids[near] ? -1 : y.id === ids[near] ? 1 : x.id - y.id));
  return out;
}

/** Nearest region `a`, the next strongest `b` and the mix `t` toward b (0.5 on the border, 0 beyond half a band). */
export function regionBlend(seed: number, p: V3) {
  const ws = regionWeights(seed, p);
  const a = ws[0].id, b = ws.length > 1 ? ws[1].id : a, wb = ws.length > 1 ? ws[1].w : 0;
  return { a, b, t: wb / (ws[0].w + wb) };
}

/** Biome palette weights at p (regions summed per palette), strongest first, normalised to sum 1. */
export function paletteBlend(seed: number, p: V3) {
  const pl = planet(seed);
  const m = new Map<number, number>();
  let sum = 0;
  for (const { id, w } of regionWeights(seed, p)) { const pal = pl.regions[id].palette; m.set(pal, (m.get(pal) ?? 0) + w); sum += w; }
  return [...m].map(([pal, w]) => ({ pal, w: w / sum })).sort((x, y) => y.w - x.w || x.pal - y.pal);
}

function warpRegion(seed: number, p: V3): V3 {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const k = 70 / RADIUS;
  return norm([
    p[0] + (fbm3(seed ^ 0x111, x / 400, y / 400, z / 400, 2) - 0.5) * k,
    p[1] + (fbm3(seed ^ 0x222, x / 400, y / 400, z / 400, 2) - 0.5) * k,
    p[2] + (fbm3(seed ^ 0x333, x / 400, y / 400, z / 400, 2) - 0.5) * k,
  ]);
}

/** Region id at p (noise-warped Voronoi). */
export function regionAt(seed: number, p: V3) {
  return regionBlend(seed, p).a;
}

/** Guardian lair of a region: the walkable tile nearest its seed (water for sea regions). */
export function lairOf(seed: number, id: number): V3 {
  const pl = planet(seed);
  const hit = pl.lairs.get(id);
  if (hit) return hit;
  const g = pl.regions[id];
  let found = g.p;
  search: for (let r = 1; r < 400; r += 3) {
    for (let a = 0; a < 12; a++) {
      const q = offset(g.p, Math.cos(a * Math.PI / 6) * r, Math.sin(a * Math.PI / 6) * r);
      const t = terrain(seed, q);
      if (BLOCKED[t]) continue;
      if (g.sea ? t === Tile.Sea : !WATER[t] && regionAt(seed, q) === id) { found = q; break search; }
    }
  }
  const t = tileOf(found);
  found = tileCenter(t.face, t.i, t.j);
  pl.lairs.set(id, found);
  return found;
}

// ---- castles (design §2.10) ----------------------------------------------------------------
export interface Castle {
  region: number; p: V3; name: string; ruler: string; title: 'King' | 'Queen';
  /** Ruined castles are dungeons (3 floors, the fallen ruler as boss); haunted ones too, with ghosts. */
  ruined: boolean; haunted: boolean;
}
const CASTLE_A = ['Amber', 'Thorn', 'Silver', 'Raven', 'Lion', 'Frost', 'Ember', 'Gull', 'Star', 'Iron', 'Rose', 'Moon', 'Oak', 'Storm', 'Briar', 'Gold'];
const CASTLE_B = ['hold', 'keep', 'spire', 'crown', 'wall', 'gard', 'helm', 'tower'];
const KINGS = ['Aldric', 'Bramwell', 'Corin', 'Davor', 'Edmund', 'Fenwick', 'Garrow', 'Hollis', 'Ivor', 'Jory', 'Kestrel', 'Leopold'];
const QUEENS = ['Aveline', 'Brisa', 'Celestine', 'Dalia', 'Elowen', 'Fiora', 'Gwenna', 'Hester', 'Isolde', 'Juniper', 'Katrin', 'Liora'];

/** The castle of a region, or null. About a third of land regions have one; the start region always does. */
export function castleOf(seed: number, id: number): Castle | null {
  const pl = planet(seed);
  if (pl.castles.has(id)) return pl.castles.get(id)!;
  const g = pl.regions[id];
  const h = ihash(seed ^ 0xca57, id, 0);
  const home = regionAt(seed, pl.spawn) === id;
  let out: Castle | null = null;
  if (!g.sea && (home || h % 3 === 0)) {
    const lair = lairOf(seed, id);
    const from = home ? pl.spawn : g.p;
    const a0 = (h >>> 4) % 12;
    let found: V3 | null = null;
    search: for (let r = home ? 40 : 30; r < 320; r += 4) {
      for (let a = 0; a < 12; a++) {
        const ang = (a0 + a) * Math.PI / 6;
        const q = offset(from, Math.cos(ang) * r, Math.sin(ang) * r);
        const t = terrain(seed, q);
        if (BLOCKED[t] || WATER[t] || regionAt(seed, q) !== id) continue;
        if (angle(q, lair) * RADIUS < 30 || angle(q, pl.spawn) * RADIUS < 20) continue;
        found = q; break search;
      }
    }
    if (found) {
      const t = tileOf(found);
      const queen = (h >>> 9) % 2 === 1;
      const ruined = !home && g.level > 4 && (h >>> 11) % 2 === 1;
      out = {
        region: id, p: tileCenter(t.face, t.i, t.j),
        name: `${ruined ? 'Ruins of ' : 'Castle '}${CASTLE_A[(h >>> 13) % 16]}${CASTLE_B[(h >>> 17) % 8]}`,
        ruler: (queen ? QUEENS : KINGS)[(h >>> 20) % 12], title: queen ? 'Queen' : 'King',
        ruined, haunted: ruined && (h >>> 24) % 3 !== 0,
      };
    }
  }
  pl.castles.set(id, out);
  return out;
}

// ---- wonders and the skyline (design §3.2) --------------------------------------------------
export type WonderKind = 'tree' | 'obelisk' | 'peak' | 'volcano' | 'tower' | 'crystal';
/** Wonder kind per biome palette (Sunpetal … Veilward). */
export const WONDER_BY_PAL: WonderKind[] = ['tree', 'tree', 'obelisk', 'tree', 'peak', 'volcano', 'obelisk', 'tower', 'crystal', 'tower'];
/** Skyline height in tiles (exaggerated for silhouette). */
export const WONDER_HEIGHT: Record<WonderKind | 'castle', number> = { tree: 48, obelisk: 44, peak: 72, volcano: 64, tower: 60, crystal: 42, castle: 30 };
export interface Wonder { region: number; p: V3; kind: WonderKind; name: string }
const WONDER_NAMES: Record<WonderKind, string[]> = {
  tree: ['The Elder Tree', 'The Great Oak', 'The Hollow Willow', 'The Thousand-Year Ash', 'The Lantern Tree', 'The Sky Elm'],
  obelisk: ['The Sun Obelisk', 'The Coral Spire', 'The Needle of Dawn', 'The Tide Pillar', 'The Glass Needle', 'The Sand Clock'],
  peak: ['The Ice Fang', 'The White Throne', 'Frostspire Peak', 'The Rime Horn', 'Mount Hush', 'The Glacier Crown'],
  volcano: ['Mount Cinder', 'The Ash Crown', 'The Burning Hill', 'Mount Ember', 'The Red Maw', 'The Smoking Cone'],
  tower: ['The Wind Tower', 'The Sky Spire', 'The Veiled Tower', 'The Tower of Hours', 'The Last Lighthouse', 'The Grey Spire'],
  crystal: ['The Star Crystal', 'The Fallen Prism', 'The Shard Monolith', 'The Singing Crystal', 'The Moonstone', 'The Glimmer Spire'],
};

/** The wonder of a land region (one each): a tall, named, reachable landmark seen from far away. */
export function wonderOf(seed: number, id: number): Wonder | null {
  const pl = planet(seed);
  if (pl.wonders.has(id)) return pl.wonders.get(id)!;
  const g = pl.regions[id];
  const h = ihash(seed ^ 0x3d0e, id, 0);
  const home = regionAt(seed, pl.spawn) === id;
  let out: Wonder | null = null;
  if (!g.sea) {
    const from = home ? pl.spawn : g.p;
    const castle = castleOf(seed, id);
    const a0 = (h >>> 4) % 16;
    let found: V3 | null = null;
    search: for (let r = home ? 150 : 60 + (h >>> 8) % 120; r < (home ? 300 : 400); r += 6) {
      for (let a = 0; a < 16; a++) {
        const ang = (a0 + a) * Math.PI / 8;
        const q = offset(from, Math.cos(ang) * r, Math.sin(ang) * r);
        const t = terrain(seed, q);
        if (BLOCKED[t] || WATER[t] || regionAt(seed, q) !== id) continue;
        if (castle && angle(q, castle.p) * RADIUS < 60) continue;
        if (angle(q, lairOf(seed, id)) * RADIUS < 30) continue;
        found = q; break search;
      }
    }
    if (found) {
      const t = tileOf(found);
      const kind = WONDER_BY_PAL[g.palette];
      out = { region: id, p: tileCenter(t.face, t.i, t.j), kind, name: WONDER_NAMES[kind][(h >>> 12) % 6] };
    }
  }
  pl.wonders.set(id, out);
  return out;
}

export interface Landmark { id: string; kind: WonderKind | 'castle'; p: V3; name: string; region: number; height: number }
/** Skyline landmarks of a region: its castle and its wonder. */
export function landmarksOf(seed: number, id: number): Landmark[] {
  const out: Landmark[] = [];
  const c = castleOf(seed, id);
  if (c) out.push({ id: `castle:${id}`, kind: 'castle', p: c.p, name: c.name, region: id, height: WONDER_HEIGHT.castle });
  const w = wonderOf(seed, id);
  if (w) out.push({ id: `wonder:${id}`, kind: w.kind, p: w.p, name: w.name, region: id, height: WONDER_HEIGHT[w.kind] });
  return out;
}

/** Skyline heightfield cell size in tiles (design §3.2). */
export const SKY_CELL = 16;
export interface SkyCell { h: number; water: boolean; mountain: boolean; forest: boolean; palA: number; palB: number; mix: number }
const skyOne = new Float32Array(NF);
/** Low-res heightfield cell (face, ci, cj): sampled at its lattice corner from the same fields as the tiles. */
export function skyCell(seed: number, face: number, ci: number, cj: number): SkyCell {
  const pl = planet(seed);
  latticePoint(seed, face, ci * SKY_CELL / LATTICE, cj * SKY_CELL / LATTICE, skyOne, 0);
  const e = skyOne[0], ridge = skyOne[1], pass = skyOne[2], moist = skyOne[4];
  const p = fromFace(face, ci * SKY_CELL, cj * SKY_CELL);
  const pb = paletteBlend(seed, p);
  const palA = pb[0].pal, palB = pb.length > 1 ? pb[1].pal : palA;
  const mix = pb.length > 1 ? pb[1].w / (pb[0].w + pb[1].w) : 0;
  if (e < pl.seaLevel) return { h: 0, water: true, mountain: false, forest: false, palA, palB, mix };
  const lift = e - pl.seaLevel;
  const mountain = lift > 0.025 && ridge > 0.9 && pass > 0.5;
  // Hills follow elevation; ranges rise with the ridge field (exaggerated for silhouette).
  let h = Math.min(lift, 0.3) * 50;
  if (lift > 0.02 && pass > 0.42) h += Math.max(0, ridge - 0.86) * 900;
  const forest = !mountain && moist > 0.575;
  if (forest) h += 4;
  return { h, water: false, mountain, forest, palA, palB, mix };
}

// ---- chunks ------------------------------------------------------------------------------
export interface Chunk {
  face: number; cx: number; cy: number; tiles: Uint8Array;
  /** Dithered palette per tile (props, tile identity). */
  biome: Uint8Array;
  /** Blend per tile: palette A, palette B, and mix toward B in 0..255 (ground colour lerp). */
  palA: Uint8Array; palB: Uint8Array; mix: Uint8Array;
  pois: Poi[];
}
export const chunkKey = (face: number, cx: number, cy: number) => `${face}:${cx}:${cy}`;

const TOWN_A = ['Moss', 'Brindle', 'Amber', 'Lantern', 'Frost', 'Cinder', 'Coral', 'Wind', 'Star', 'Veil', 'Oak', 'Thistle', 'Copper', 'Willow', 'Raven', 'Hearth'];
const TOWN_B = ['gate', 'ford', 'haven', 'brook', 'hollow', 'stead', 'mere', 'watch', 'cross', 'fall', 'wick', 'rest'];
const PORT_B = ['harbor', 'quay', 'port', 'mouth', 'pier', 'bay'];
const DUNGEON_A = ['Sunken', 'Whispering', 'Forgotten', 'Gloom', 'Crystal', 'Ember', 'Drowned', 'Hollow', 'Starless', 'Broken'];
const DUNGEON_B = ['Vault', 'Barrow', 'Grotto', 'Catacomb', 'Mine', 'Crypt', 'Warren', 'Sanctum'];
const LANDMARKS = ['Weeping Stone', 'Old Waystone', 'Giant\'s Chair', 'Sky Arch', 'Singing Pillar', 'Moon Well', 'Fallen Colossus', 'Twin Spires', 'Hermit\'s Bell', 'Ember Shrine', 'Glass Tree', 'Wanderer\'s Cairn'];
const ISLANDS = ['Gull\'s Rest', 'Turtle Isle', 'Lonely Key', 'Palm Atoll', 'Smuggler\'s Cay', 'Bell Rock', 'Moon Isle', 'Crab Key', 'Lantern Isle', 'Mermaid\'s Comb'];
const MARVELS = ['Drowned Bell', 'Coral Arch', 'Leviathan\'s Rib', 'Old Lighthouse', 'Singing Reef', 'Whale Graveyard', 'Sunken Statue', 'Glass Whirl'];
const WRECKS = ['Wreck of the Gilded Gull', 'Wreck of the Merry Anchor', 'Wreck of the Sea Lantern', 'Wreck of the Last Promise', 'Wreck of the Brass Dolphin', 'Wreck of the Grey Widow'];

export function poiName(kind: PoiKind, h: number, region: Region) {
  switch (kind) {
    case 'town': return TOWN_A[h % 16] + TOWN_B[(h >>> 5) % 12];
    case 'port': return TOWN_A[h % 16] + PORT_B[(h >>> 5) % 6];
    case 'dungeon': return `The ${DUNGEON_A[(h >>> 3) % 10]} ${DUNGEON_B[(h >>> 9) % 8]}`;
    case 'landmark': return `The ${LANDMARKS[(h >>> 4) % LANDMARKS.length]}`;
    case 'shard': return `${ADJECTIVES[region.palette][h % 4]} Star Shard`;
    case 'island': return ISLANDS[(h >>> 4) % ISLANDS.length];
    case 'wreck': return WRECKS[(h >>> 4) % WRECKS.length];
    case 'marvel': return `The ${MARVELS[(h >>> 4) % MARVELS.length]}`;
    case 'lair': return `${region.guardian}'s ${region.sea ? 'Maelstrom' : 'Lair'}`;
    case 'castle': return `Castle of ${region.name}`;
    case 'wonder': return `Wonder of ${region.name}`;
  }
}

export function generateChunk(seed: number, face: number, cx: number, cy: number): Chunk {
  const pl = planet(seed);
  const tiles = new Uint8Array(CHUNK * CHUNK);
  const biome = new Uint8Array(CHUNK * CHUNK);
  const i0 = cx * CHUNK, j0 = cy * CHUNK;
  const L = CHUNK / LATTICE + 1;
  const lat = new Float32Array(L * L * NF);
  for (let lj = 0; lj < L; lj++) for (let li = 0; li < L; li++) {
    latticePoint(seed, face, i0 / LATTICE + li, j0 / LATTICE + lj, lat, (lj * L + li) * NF);
  }
  const nearSpawn = angle(tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2), pl.spawn) * RADIUS < 90;
  const f = new Float32Array(NF);
  let water = 0;
  for (let j = 0; j < CHUNK; j++) {
    const lj = Math.floor(j / LATTICE), v = (j + 0.5 - lj * LATTICE) / LATTICE;
    for (let i = 0; i < CHUNK; i++) {
      const li = Math.floor(i / LATTICE), u = (i + 0.5 - li * LATTICE) / LATTICE;
      const o00 = (lj * L + li) * NF, o10 = o00 + NF, o01 = o00 + L * NF, o11 = o01 + NF;
      for (let k = 0; k < NF; k++) {
        const a = lat[o00 + k] + (lat[o10 + k] - lat[o00 + k]) * u;
        const b = lat[o01 + k] + (lat[o11 + k] - lat[o01 + k]) * u;
        f[k] = a + (b - a) * v;
      }
      const ds = nearSpawn ? angle(tileCenter(face, i0 + i, j0 + j), pl.spawn) * RADIUS : 1e9;
      const t = classify(seed, pl.seaLevel, f, ds, i0 + i, j0 + j);
      tiles[j * CHUNK + i] = t;
      water += WATER[t];
    }
  }
  // Biome blend (design §2.8 rev 4): palette weights and a 40-tile noise field sampled every 8 tiles
  // on the global lattice and interpolated per tile. The two strongest palettes give the colour mix,
  // pushed by the noise mid-band so the next biome arrives in organic fingers, not a straight ramp.
  const G = 5, STEP = CHUNK / (G - 1);
  const gw: Map<number, number>[] = [];
  const gn = new Float32Array(G * G);
  for (let gj = 0; gj < G; gj++) for (let gi = 0; gi < G; gi++) {
    const q = fromFace(face, i0 + gi * STEP, j0 + gj * STEP);
    const m = new Map<number, number>();
    for (const { pal, w } of paletteBlend(seed, q)) m.set(pal, w);
    gw.push(m);
    gn[gj * G + gi] = fbm3(seed ^ 0xb1e4d, q[0] * RADIUS / 40, q[1] * RADIUS / 40, q[2] * RADIUS / 40, 2);
  }
  const palA = new Uint8Array(CHUNK * CHUNK), palB = new Uint8Array(CHUNK * CHUNK), mixArr = new Uint8Array(CHUNK * CHUNK);
  const acc = new Map<number, number>();
  for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
    const fx = i / STEP, fy = j / STEP;
    const gi = Math.min(G - 2, Math.floor(fx)), gj = Math.min(G - 2, Math.floor(fy));
    const u = fx - gi, v = fy - gj;
    acc.clear();
    const add = (m: Map<number, number>, w: number) => { if (w > 0) for (const [k, x] of m) acc.set(k, (acc.get(k) ?? 0) + x * w); };
    const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
    add(gw[gj * G + gi], w00);
    add(gw[gj * G + gi + 1], w10);
    add(gw[(gj + 1) * G + gi], w01);
    add(gw[(gj + 1) * G + gi + 1], w11);
    let a = 0, wa = -1, b = 0, wb = -1, wc = 0;
    for (const [k, w] of acc) {
      if (w > wa || (w === wa && k < a)) { wc = Math.max(wc, wb); b = a; wb = wa; a = k; wa = w; }
      else if (w > wb || (w === wb && k < b)) { wc = Math.max(wc, wb); b = k; wb = w; }
      else wc = Math.max(wc, w);
    }
    if (wb < 0) { b = a; wb = 0; }
    // Mix toward b, measured above a third palette's weight so it is 0 where b and a third tie
    // (no jump where three biomes meet) and 0.5 where a and b tie.
    const den = wa + wb - 2 * wc;
    const t = den > 1e-6 ? (wb - wc) / den : 0;
    // The noise pushes toward the higher palette id, so both sides of the 50% line agree (no seam there).
    const n = gn[gj * G + gi] * w00 + gn[gj * G + gi + 1] * w10 + gn[(gj + 1) * G + gi] * w01 + gn[(gj + 1) * G + gi + 1] * w11;
    const up = b > a ? 1 : -1;
    const tn = Math.max(0, Math.min(1, t + up * (n - 0.5) * 0.7 * Math.min(1, t / 0.2)));
    const k = j * CHUNK + i;
    palA[k] = a; palB[k] = b; mixArr[k] = Math.round(tn * 255);
    // The tile itself joins the neighbouring biome when the noisy mix beats 0.5 ± a per-tile jitter.
    const jitter = (ihash(seed ^ 0xb10e, i0 + i, j0 + j) & 255) / 255;
    // Decided toward the higher palette id too, so ownership agrees on both sides of the 50% line.
    const hi = b > a ? b : a, lo = b > a ? a : b, tHi = b > a ? tn : 1 - tn;
    biome[k] = tHi > 0.35 + jitter * 0.3 ? hi : lo;
  }

  const pois: Poi[] = [];
  const sea = water > CHUNK * CHUNK / 2;
  const h = ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy);
  const want: PoiKind[] = [];
  if (sea) {
    if (h % 1000 < 83) want.push('island');
    if ((h >>> 10) % 1000 < 100) want.push('wreck');
    if ((h >>> 20) % 1000 < 125) want.push('marvel');
  } else {
    if (h % 1000 < 100) want.push('town');
    if ((h >>> 10) % 1000 < 125) want.push('dungeon');
    if ((h >>> 20) % 1000 < 200) want.push('landmark');
  }
  if (ihash(seed ^ 0x5a5d, face * CHUNKS_PER_FACE + cx, cy) % 1000 < 8) want.unshift('shard');
  const placed: { i: number; j: number }[] = [];
  want.slice(0, 2).forEach((kind, k) => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ph = ihash(seed ^ 0x9071, (face * CHUNKS_PER_FACE + cx) * 8 + k, cy * 16 + attempt);
      const i = 3 + ph % 26, j = 3 + (ph >>> 8) % 26;
      const t = tiles[j * CHUNK + i];
      if (BLOCKED[t]) continue;
      const wet = WATER[t] === 1;
      if ((kind === 'wreck' || kind === 'marvel') !== wet && kind !== 'shard') continue;
      if (kind === 'island' && wet) continue;
      if (placed.some(q => Math.abs(q.i - i) + Math.abs(q.j - j) < 10)) continue;
      const p = tileCenter(face, i0 + i, j0 + j);
      if (angle(p, pl.spawn) * RADIUS < 14) continue;
      let real = kind;
      if (kind === 'town') {
        // Coastal towns are ports.
        for (let a = 0; a < 8; a++) {
          const ii = i + Math.round(Math.cos(a * Math.PI / 4) * 3), jj = j + Math.round(Math.sin(a * Math.PI / 4) * 3);
          if (ii >= 0 && jj >= 0 && ii < CHUNK && jj < CHUNK && WATER[tiles[jj * CHUNK + ii]]) { real = 'port'; break; }
        }
      }
      const region = regionAt(seed, p);
      placed.push({ i, j });
      pois.push({ id: `${face}:${cx}:${cy}:${k}`, kind: real, p, name: poiName(real, ph >>> 3, pl.regions[region]), region });
      break;
    }
  });
  // Guardian lairs whose tile falls in this chunk.
  for (const id of candidates(pl, tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2))) {
    const l = lairOf(seed, id);
    const t = tileOf(l);
    if (t.face === face && Math.floor(t.i / CHUNK) === cx && Math.floor(t.j / CHUNK) === cy) {
      pois.push({ id: `lair:${id}`, kind: 'lair', p: l, name: poiName('lair', 0, pl.regions[id]), region: id });
    }
    const c = castleOf(seed, id);
    if (c) {
      const ct = tileOf(c.p);
      if (ct.face === face && Math.floor(ct.i / CHUNK) === cx && Math.floor(ct.j / CHUNK) === cy) {
        pois.push({ id: `castle:${id}`, kind: 'castle', p: c.p, name: c.name, region: id });
      }
    }
    const wd = wonderOf(seed, id);
    if (wd) {
      const wt = tileOf(wd.p);
      if (wt.face === face && Math.floor(wt.i / CHUNK) === cx && Math.floor(wt.j / CHUNK) === cy) {
        pois.push({ id: `wonder:${id}`, kind: 'wonder', p: wd.p, name: wd.name, region: id });
      }
    }
  }
  return { face, cx, cy, tiles, biome, palA, palB, mix: mixArr, pois };
}

/** Nearest walkable land tile to p, searched in rings (used for spawns and placement). */
export function nearestLand(seed: number, p: V3, maxR = 300): V3 {
  for (let r = 0; r <= maxR; r += 2) {
    const steps = Math.max(1, Math.round(r * 1.5));
    for (let a = 0; a < steps; a++) {
      const q = r ? offset(p, Math.cos(a / steps * Math.PI * 2) * r, Math.sin(a / steps * Math.PI * 2) * r) : p;
      const t = terrain(seed, q);
      if (!BLOCKED[t] && !WATER[t]) {
        const tt = tileOf(q);
        return tileCenter(tt.face, tt.i, tt.j);
      }
    }
  }
  return p;
}

export { FACES };
