// The place catalog (design §11.3, world rev 7): about 240 named places per world, seeded from the
// player's world seed. Towns (hamlets, towns, walled cities), ports, castles, dungeons, caves,
// towers, shrines, ruins and volcanoes, spread over the land with a denser ring near home. They are
// what the Map lists and draws; chunks pick up the ones whose tile they contain (gen.ts).
// Pure and deterministic: no terrain beyond baseTerrain (so building the catalog never recurses into
// the hydrology), cached per seed.
import {
  baseTerrain, biomeAt, BIOME, BLOCKED, CASTLE_A, CASTLE_B, chunkKey, CHUNK, coarseElevation, danger, DUNGEON_A, DUNGEON_B, KINGS,
  offset, planet, PORT_B, QUEENS, randomUnit, regionAt, TOWN_A, TOWN_B, WATER, WONDER_NAMES, type Castle,
} from './gen';
import { ihash, u01 } from './noise';
import { angle, RADIUS, tileCenter, tileOf, type V3 } from './sphere';

export type PlaceKind = 'town' | 'port' | 'castle' | 'dungeon' | 'cave' | 'tower' | 'shrine' | 'ruins' | 'volcano';
export type PlaceTier = 'hamlet' | 'town' | 'city';
export interface Place {
  id: string; n: number; kind: PlaceKind; p: V3; name: string; region: number;
  /** Towns and ports: size (town-gen.ts). */
  tier?: PlaceTier;
  /** The starting town. */
  home?: true;
  /** Castles and ruins: the court (gen.ts Castle). */
  castle?: Castle;
}
export const PLACE_KINDS: PlaceKind[] = ['town', 'port', 'castle', 'dungeon', 'cave', 'tower', 'shrine', 'ruins', 'volcano'];
export const isPlaceKind = (k: string): k is PlaceKind => (PLACE_KINDS as string[]).includes(k);
/** Places per world (Todd: on the order of 150-300). */
export const PLACE_TARGET = 240;
/** Share of each kind (the rest of the catalog after home and the starters). */
const QUOTA: Record<PlaceKind, number> = { town: 0.3, port: 0.12, castle: 0.1, dungeon: 0.15, cave: 0.08, tower: 0.06, shrine: 0.09, ruins: 0.06, volcano: 0.04 };

interface Catalog { list: Place[]; byId: Map<string, Place>; byChunk: Map<string, Place[]>; byRegion: Map<number, Place[]> }
const catalogs = new Map<number, Catalog>();

const SYL = ['kesh', 'vor', 'lun', 'mar', 'tir', 'osk', 'hal', 'zen', 'rua', 'bel', 'dra', 'quen', 'ith', 'sol', 'ny', 'ar'];
const word = (h: number) => { const a = SYL[h % 16], b = SYL[(h % 16 + 1 + (h >>> 4) % 15) % 16]; return a[0].toUpperCase() + a.slice(1) + b; };
const CAVE_B = ['Cave', 'Grotto', 'Hollow', 'Deep', 'Caverns', 'Tunnels'];
const TOWER_N = ['Spire', 'Tower', 'Needle', 'Watch', 'Belfry', 'Lantern'];
const SHRINE_A = ['Dawn', 'the Tide', 'the Wanderer', 'Embers', 'the Moon', 'Quiet Waters', 'the Old Oak', 'Stars', 'the First Bell', 'Mercy'];

function nameFor(kind: PlaceKind, h: number, tier?: PlaceTier): string {
  switch (kind) {
    case 'town': return `${TOWN_A[h % 16]}${TOWN_B[(h >>> 4) % 12]}${tier === 'city' && (h >>> 9) % 3 === 0 ? ' City' : ''}`;
    case 'port': return `${TOWN_A[h % 16]}${PORT_B[(h >>> 4) % PORT_B.length]}`;
    case 'castle': return `Castle ${CASTLE_A[h % 16]}${CASTLE_B[(h >>> 4) % 8]}`;
    case 'ruins': return `Ruins of ${CASTLE_A[h % 16]}${CASTLE_B[(h >>> 4) % 8]}`;
    case 'dungeon': return `The ${DUNGEON_A[h % DUNGEON_A.length]} ${DUNGEON_B[(h >>> 4) % DUNGEON_B.length]}`;
    case 'cave': return `${word(h)} ${CAVE_B[(h >>> 8) % CAVE_B.length]}`;
    case 'tower': return (h >>> 7) % 2 ? `Tower of ${word(h)}` : `The ${CASTLE_A[h % 16]} ${TOWER_N[(h >>> 4) % TOWER_N.length]}`;
    case 'shrine': return `Shrine of ${SHRINE_A[h % SHRINE_A.length]}`;
    case 'volcano': return (h >>> 6) % 2 ? WONDER_NAMES.volcano[h % 6] : `Mount ${word(h)}`;
  }
}

/** A walkable land tile near p (baseTerrain), or null. Ports want water within a few tiles. */
function snap(seed: number, p: V3, coast: boolean, maxR = 900): V3 | null {
  for (let r = 0; r <= maxR; r += r < 60 ? 3 : 12) {
    const steps = r ? Math.min(48, Math.max(8, Math.round(r / 6))) : 1;
    for (let a = 0; a < steps; a++) {
      const q = r ? offset(p, Math.cos(a / steps * Math.PI * 2) * r, Math.sin(a / steps * Math.PI * 2) * r) : p;
      const t = baseTerrain(seed, q);
      if (BLOCKED[t] || WATER[t]) continue;
      if (coast) {
        let wet = false;
        for (let k = 0; k < 8 && !wet; k++) if (WATER[baseTerrain(seed, offset(q, Math.cos(k * Math.PI / 4) * 3, Math.sin(k * Math.PI / 4) * 3))]) wet = true;
        if (!wet) continue;
      }
      // Room to stand: the tiles around must be walkable too.
      let open = 0;
      for (let k = 0; k < 8; k++) { const tt = baseTerrain(seed, offset(q, Math.cos(k * Math.PI / 4) * 2, Math.sin(k * Math.PI / 4) * 2)); if (!BLOCKED[tt]) open++; }
      if (open < 6) continue;
      const t2 = tileOf(q);
      return tileCenter(t2.face, t2.i, t2.j);
    }
  }
  return null;
}

/** Direction (radians, offset() frame) toward sea within ~3,000 tiles, or null (an inland site). */
function seaward(seed: number, sea: number, p: V3): number | null {
  for (const r of [400, 1000, 2000, 3000]) for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    if (coarseElevation(seed, offset(p, Math.cos(a) * r, Math.sin(a) * r)) < sea) return a;
  }
  return null;
}
/** Walk from p toward the sea and settle on the shore (a port site), or null. */
function shore(seed: number, sea: number, p: V3, a: number): V3 | null {
  for (let r = 0; r <= 3600; r += 40) {
    if (coarseElevation(seed, offset(p, Math.cos(a) * r, Math.sin(a) * r)) >= sea + 0.002) continue;
    // Near the coarse coastline: scan the real tiles along the ray for the last land before water.
    let land: V3 | null = null;
    for (let d = Math.max(0, r - 900); d <= r + 900; d += 3) {
      const q = offset(p, Math.cos(a) * d, Math.sin(a) * d), t = baseTerrain(seed, q);
      if (WATER[t] && land) { const t2 = tileOf(land); return tileCenter(t2.face, t2.i, t2.j); }
      land = BLOCKED[t] || WATER[t] ? null : q;
    }
    return null;
  }
  return null;
}

function build(seed: number): Catalog {
  const pl = planet(seed), sea = pl.seaLevel, spawn = pl.spawn;
  const rnd = (k: number, salt: number) => u01(ihash(seed ^ 0x9ace, k, salt));
  const sites: { p: V3; kind?: PlaceKind; tier?: PlaceTier; home?: true }[] = [];
  // Home: a town beside the starting clearing. Then three starters a few hours' walk away.
  const home = snap(seed, offset(spawn, 22, 6), false) ?? spawn;
  sites.push({ p: home, kind: 'town', tier: 'town', home: true });
  const starters: [PlaceKind, PlaceTier?][] = [['town', 'hamlet'], ['dungeon'], ['shrine']];
  starters.forEach(([kind, tier], k) => {
    for (let t = 0; t < 12; t++) {
      const a = (rnd(k, 1) + k / 3 + t * 0.07) * Math.PI * 2, r = 6000 + rnd(k, 2 + t) * 9000;
      const q = snap(seed, offset(spawn, Math.cos(a) * r, Math.sin(a) * r), false, 600);
      if (q && sites.every(s => angle(s.p, q) * RADIUS > 3000)) { sites.push({ p: q, kind, tier }); return; }
    }
  });
  // The rest: a seeded Poisson-disk over the land, closer together near home so the opening has
  // places to find. The spacing shrinks until about PLACE_TARGET fit.
  const cand: { p: V3; s: number; h: number }[] = [];
  for (let k = 0; k < 6000; k++) {
    const p = randomUnit(ihash(seed ^ 0x91ace, k, 1), ihash(seed ^ 0x91ace, k, 2));
    if (coarseElevation(seed, p) < sea + 0.01) continue;
    cand.push({ p, s: angle(p, spawn) / Math.PI, h: ihash(seed ^ 0x91ace, k, 3) });
  }
  cand.sort((a, b) => a.h - b.h);
  const fixed = sites.length;
  let chosen: V3[] = [];
  const dotv = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let sep0 = 0.16; sep0 > 0.03; sep0 *= 0.93) {
    const got: V3[] = [];
    const near = (s: number) => sep0 * (0.2 + 0.8 * Math.min(1, s / 0.12));
    for (const c of cand) {
      const cs = Math.cos(near(c.s));
      let ok = true;
      for (let k = 0; k < fixed && ok; k++) if (dotv(sites[k].p, c.p) > cs) ok = false;
      for (let k = 0; k < got.length && ok; k++) if (dotv(got[k], c.p) > cs) ok = false;
      if (!ok) continue;
      got.push(c.p);
      if (got.length >= PLACE_TARGET - fixed + 20) break;
    }
    chosen = got;
    if (got.length >= PLACE_TARGET - fixed) break;
  }
  for (const p of chosen.slice(0, PLACE_TARGET - fixed)) sites.push({ p });

  // Kinds: ports on coasts, volcanoes in the lava belts, one castle per region at most.
  const total = sites.length - fixed;
  const left = Object.fromEntries(PLACE_KINDS.map(k => [k, Math.round(QUOTA[k] * total)])) as Record<PlaceKind, number>;
  const list: Place[] = [];
  const names = new Set<string>();
  const castled = new Set<number>();
  sites.forEach((site, n) => {
    const h = ihash(seed ^ 0x51ce, n, 7);
    const region = regionAt(seed, site.p);
    let kind = site.kind;
    let at: V3 | null = site.p;
    if (!kind) {
      const toSea = left.port > 0 && h % 10 < 6 ? seaward(seed, sea, site.p) : null;
      const biome = biomeAt(seed, site.p, spawn, sea);
      if (toSea !== null) kind = 'port';
      else if (biome === BIOME.Lava && left.volcano > 0) kind = 'volcano';
      else {
        const pool = PLACE_KINDS.filter(k => k !== 'port' && k !== 'volcano' && left[k] > 0 && !((k === 'castle' || k === 'ruins') && castled.has(region)));
        const sum = pool.reduce((a, k) => a + left[k], 0);
        let roll = u01(ihash(h, n, 0x2b)) * sum;
        kind = pool.find(k => (roll -= left[k]) < 0) ?? 'town';
      }
      left[kind] = Math.max(0, left[kind] - 1);
      at = kind === 'port' ? shore(seed, sea, site.p, toSea!) : snap(seed, site.p, false);
      if (!at && kind === 'port') { kind = 'town'; at = snap(seed, site.p, false); }
      if (!at) return;
    }
    if ((kind === 'castle' || kind === 'ruins') && castled.has(region)) kind = 'town';
    let tier = site.tier;
    if ((kind === 'town' || kind === 'port') && !tier) {
      const r = u01(ihash(h, n, 0x77));
      tier = kind === 'port' ? (r < 0.3 ? 'city' : 'town') : r < 0.18 ? 'city' : r < 0.6 ? 'town' : 'hamlet';
    }
    let name = '';
    for (let t = 0; t < 40 && (!name || names.has(name)); t++) name = nameFor(kind, ihash(seed ^ 0x4a3e, n, t), tier);
    if (names.has(name)) name = `${name} ${word(ihash(seed, n, 99))}`;
    names.add(name);
    const place: Place = { id: `pl:${n}`, n, kind, p: at!, name, region };
    if (tier) place.tier = tier;
    if (site.home) place.home = true;
    if (kind === 'castle' || kind === 'ruins') {
      castled.add(region);
      const queen = (h >>> 9) % 2 === 1;
      place.castle = {
        region, p: at!, name, ruler: (queen ? QUEENS : KINGS)[(h >>> 20) % 12], title: queen ? 'Queen' : 'King',
        ruined: kind === 'ruins', haunted: kind === 'ruins' && (h >>> 24) % 3 !== 0,
      };
    }
    list.push(place);
  });
  const cat: Catalog = { list, byId: new Map(), byChunk: new Map(), byRegion: new Map() };
  for (const q of list) {
    cat.byId.set(q.id, q);
    const t = tileOf(q.p), key = chunkKey(t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
    (cat.byChunk.get(key) ?? cat.byChunk.set(key, []).get(key)!).push(q);
    (cat.byRegion.get(q.region) ?? cat.byRegion.set(q.region, []).get(q.region)!).push(q);
  }
  return cat;
}

function catalog(seed: number) {
  let c = catalogs.get(seed);
  if (!c) { c = build(seed); catalogs.set(seed, c); }
  return c;
}

/** Every place in the world (home first, then the starters). */
export const placesOf = (seed: number) => catalog(seed).list;
export const placeById = (seed: number, id: string) => catalog(seed).byId.get(id);
export const placesInChunk = (seed: number, face: number, cx: number, cy: number) => catalog(seed).byChunk.get(chunkKey(face, cx, cy)) ?? [];
export const placesInRegion = (seed: number, region: number) => catalog(seed).byRegion.get(region) ?? [];
/** The castle or ruined castle of a region (at most one), or null. */
export function castleIn(seed: number, region: number): Castle | null {
  return placesInRegion(seed, region).find(q => q.castle)?.castle ?? null;
}
/** The starting town. */
export const homeOf = (seed: number) => catalog(seed).list[0];
/** Danger at a place (design §4.1). */
export const placeDanger = (seed: number, q: Place) => danger(seed, q.p, planet(seed).spawn);

/**
 * The place a rumour points to (design §11.4): somewhere not yet known, a bit beyond the farthest
 * place the party knows of (so discovery pushes outward), and not too far from whoever tells it.
 * `h` seeds the pick. Null when every place is known.
 */
export function pickRumour(seed: number, from: V3, known: (id: string) => boolean, h: number): Place | null {
  const all = placesOf(seed), home = all[0].p;
  let frontier = 0;
  for (const q of all) if (known(q.id)) frontier = Math.max(frontier, angle(home, q.p));
  let best: Place | null = null, bs = Infinity;
  for (const q of all) {
    if (known(q.id)) continue;
    const out = angle(home, q.p) - frontier, d = angle(from, q.p);
    // Best between just inside the frontier and ~0.25 rad (~130,000 tiles, a couple of days) beyond it.
    const off = out < -0.04 ? -0.04 - out : out > 0.25 ? out - 0.25 : 0;
    const s = d * 2 + off * 4 + u01(ihash(h, q.n, 3)) * 0.12;
    if (s < bs) { bs = s; best = q; }
  }
  return best;
}
