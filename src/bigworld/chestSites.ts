// Where overworld chests are (Todd, 2026-12-13: "I think there are way too many treasure chests just out
// in the world, on the land and in the woods. This is typically not where you find treasure chests, just
// out in the wilderness."). Until now a chest popped up a little ahead of the party every minute or so,
// on whatever ground was there: meadows, woods, bare plains. Now every overworld chest has a reason to be
// where it is:
//  - Site chests: beside a place worth a look. Landmarks (an old waystone, a fallen colossus...), ruins,
//    caves, dungeons, towers, volcanoes and wonders (a stash by the way in), guardian lairs (the monster
//    camp's hoard), islands (buried on the beach), wrecks and sea marvels (a crate washed up beside them).
//    Towns and castles keep their own chests inside (town-gen.ts, castle-gen.ts); dungeons too.
//  - Stashes: rare, out in the wilds, but never alone: always beside a small prop that says why it is
//    there (an abandoned cart, a cold campfire, a grave, a fallen adventurer). The prop is drawn whether
//    or not the chest is still there.
// Both are fixed points of the world seed (the same place always has the same chest), opened once and
// then empty for SITE_REFILL (g.world.siteChests remembers when). Site chests hold more than the old
// roadside chests did (SITE_RICH): fewer chests, the same gold over a walk (tools/chest-sim.ts).
//
// 2026-12-14, fewer still (Todd: "treasure chests are for dungeons and castles and stuff, not just for being
// out on the land"). tools/econ-sim.ts: a day-7 party walking its outgrown home lands opened ~55 overworld
// chests an hour (52 of them beside landmarks), and on the sea a crate by every wreck and marvel, ~50 an hour;
// chests were nearly half of all live gold. Now only places that keep treasure hold a chest outside: ruins,
// dungeon and cave mouths, old towers, a guardian's camp (lair) and some wrecks. Landmarks, wonders, volcanoes,
// islands and sea marvels hold none, and a stash in the wilds is a rare find (STASH_CHANCE). Dungeons and
// castles keep their own chests inside.
// Pure: no DOM, no World (world.ts spawns, draws and opens them).
import { unknownPhrase } from './known-names';
import { ihash } from './noise';
import { angle, fromFace, N, RADIUS, tileOf, type V3 } from './sphere';
import { offset, terrain, Tile, type PoiKind } from './gen';

export type StashProp = 'cart' | 'campfire' | 'grave' | 'fallen';
export const STASH_PROPS: StashProp[] = ['cart', 'campfire', 'grave', 'fallen'];
export const STASH_LABEL: Record<StashProp, string> = {
  cart: 'an abandoned cart', campfire: 'a cold campfire', grave: 'an old grave', fallen: 'a fallen adventurer',
};

/** A chest the world holds at a fixed spot. `spots`: where it may stand, best first (the caller picks the first walkable one). */
export type ChestSite =
  | { id: string; kind: 'poi'; poi: string; poiKind: PoiKind; name: string; spots: V3[]; rich: number }
  | { id: string; kind: 'stash'; prop: StashProp; propP: V3; spots: V3[]; rich: number };

/**
 * Places that hold a chest outside, and how likely one is there (by place id). Everything not listed (towns,
 * ports, castles, camps, springs, shrines, shards, and since 2026-12-14 landmarks, wonders, volcanoes, islands
 * and sea marvels) has none outside.
 */
export const SITE_CHANCE: Partial<Record<PoiKind, number>> = {
  ruins: 1, dungeon: 1, lair: 1, cave: 0.5, tower: 0.5, wreck: 0.35,
};
/**
 * Gold in a site chest, in old roadside chests (chestGold units before CHEST_GOLD_BONUS). Calibrated with
 * tools/chest-sim.ts so a walk pays about the same chest gold as before with far fewer chests.
 */
export const SITE_RICH = 2.4;
/** One site chest in this many holds gear (one roadside chest in 12 did): the same gear over a walk. */
export const SITE_GEAR = 6;
/** A stash in the wilds is a modest find: a traveller's purse, not a hoard. */
export const STASH_RICH = 1.2;
/** Lairs (a guardian's camp) and islands hold a little more. */
const KIND_RICH: Partial<Record<PoiKind, number>> = { lair: 1.25, ruins: 1.1 };
/** Tiles within which the party spots a site's chest and walks over to it (a chest-perk hero, further). */
export const SITE_SPOT = 32;
/** Seconds after a chest is opened before the party looks for the next one. */
export const SITE_BREATHER = 30;
/** Tiles from the place's centre to its chest (beside the sprite, not under it). */
export const SITE_GAP = 3;
/** A wreck's hull reaches further out (sea3d.ts): its crate floats clear of it. */
export const WRECK_GAP = 6;

/** Stashes: one chance per STASH_CELL x STASH_CELL tiles of a cube face, STASH_CHANCE of them hold one (a rare hidden cache: 0.2 before 2026-12-14). */
export const STASH_CELL = 128;
export const STASH_CHANCE = 0.05;
/** Prop beside its chest (tiles). */
export const STASH_GAP = 1.6;

/** A site's chest is empty this long after it was opened (ms), then something new has turned up. */
export const SITE_REFILL = 12 * 3600_000;
/** At most this many opened sites are remembered (the oldest forgotten first: they have long refilled). */
export const SITE_KEEP = 400;

const u = (h: number) => (h >>> 0) / 4294967296;
const strHash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Ring of candidate spots round `p` at `r` tiles, starting at a seeded bearing. */
function ring(p: V3, r: number, h: number, n = 8): V3[] {
  const a0 = u(h) * Math.PI * 2, out: V3[] = [];
  for (let k = 0; k < n; k++) { const a = a0 + k * Math.PI * 2 / n; out.push(offset(p, Math.cos(a) * r, Math.sin(a) * r)); }
  return out;
}

/** The chest beside a place, or null (the place holds none outside). */
export function siteOfPoi(seed: number, poi: { id: string; kind: PoiKind | string; p: V3; name: string }): ChestSite | null {
  const chance = SITE_CHANCE[poi.kind as PoiKind];
  if (!chance) return null;
  const h = ihash(seed ^ 0xc4e57, strHash(poi.id), 1);
  if (u(h) >= chance) return null;
  const kind = poi.kind as PoiKind, gap = kind === 'wreck' ? WRECK_GAP : SITE_GAP;
  return { id: `poi:${poi.id}`, kind: 'poi', poi: poi.id, poiKind: kind, name: poi.name, spots: [...ring(poi.p, gap, h >>> 3), ...ring(poi.p, gap + 1.5, h >>> 5)], rich: SITE_RICH * (KIND_RICH[kind] ?? 1) };
}

/** The stash in cell (face, ci, cj), or null. */
export function stashInCell(seed: number, face: number, ci: number, cj: number): ChestSite | null {
  const n = Math.floor(N / STASH_CELL);
  if (ci < 0 || cj < 0 || ci >= n || cj >= n) return null;
  const h = ihash(seed ^ 0x57a54, face * n + ci, cj);
  if (u(h) >= STASH_CHANCE) return null;
  const h2 = ihash(seed ^ 0x2b0b, face * n + ci, cj);
  const m = 16, span = STASH_CELL - 2 * m;
  const i = ci * STASH_CELL + m + (h2 % span), j = cj * STASH_CELL + m + ((h2 >>> 12) % span);
  const propP = fromFace(face, i + 0.5, j + 0.5);
  // Out in the open where it can be seen (a roadside, a clearing, a beach), never deep in the woods,
  // in a marsh or the water, on rock or snow.
  const id = `stash:${face}:${ci}:${cj}`;
  let ok = openGround.get(id);
  if (ok === undefined) {
    ok = STASH_GROUND.has(terrain(seed, propP));
    if (openGround.size > 4096) openGround.clear();
    openGround.set(id, ok);
  }
  if (!ok) return null;
  const prop = STASH_PROPS[(h >>> 7) % STASH_PROPS.length];
  return { id, kind: 'stash', prop, propP, spots: ring(propP, STASH_GAP, h2 >>> 3, 6), rich: STASH_RICH };
}
/** Ground a stash may stand on (its prop's tile). */
export const STASH_GROUND = new Set<number>([Tile.Ground, Tile.Road, Tile.Flowers, Tile.Sand]);
const openGround = new Map<string, boolean>();

/** Stashes within `r` tiles of p (the cell under p and its neighbours on the same face). */
export function stashesNear(seed: number, p: V3, r: number): ChestSite[] {
  const t = tileOf(p), ci = Math.floor(t.i / STASH_CELL), cj = Math.floor(t.j / STASH_CELL), out: ChestSite[] = [];
  const reach = Math.ceil(r / STASH_CELL);
  for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
    const s = stashInCell(seed, t.face, ci + di, cj + dj);
    if (s && s.kind === 'stash' && angle(s.propP, p) * RADIUS <= r) out.push(s);
  }
  return out;
}

// ---- opened sites (g.world.siteChests: site id -> when it was opened, ms) ----------------------------
type Holder = { siteChests?: Record<string, number> };

/** True while the site's chest is still empty (opened less than SITE_REFILL ago). */
export function siteEmpty(w: Holder, id: string, now: number) {
  const t = w.siteChests?.[id];
  return t !== undefined && now - t < SITE_REFILL && now >= t;
}

/** Remember the site's chest was opened `now` (keeps at most SITE_KEEP, refilled ones dropped first). */
export function markSiteOpened(w: Holder, id: string, now: number) {
  const all = (w.siteChests ??= {});
  delete all[id];
  all[id] = now;
  const ids = Object.keys(all);
  if (ids.length > SITE_KEEP) {
    ids.sort((a, b) => all[a] - all[b]);
    for (const k of ids.slice(0, ids.length - SITE_KEEP)) delete all[k];
  }
}

/** Load repair: a map of site id -> finite ms; anything else (or nothing: saves from before 2026-12-13) gives {}. */
export function sanitizeSiteChests(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  const ok = Object.entries(v as Record<string, unknown>).filter(([k, t]) => typeof k === 'string' && /^(poi|stash):/.test(k) && typeof t === 'number' && Number.isFinite(t) && t >= 0);
  ok.sort((a, b) => (a[1] as number) - (b[1] as number));
  for (const [k, t] of ok.slice(-SITE_KEEP)) out[k] = t as number;
  return out;
}

/** What the "treasure nearby" cue says for a site (`named`: the party knows the place's name, known-names.ts). */
export function siteCue(s: ChestSite, named = true) {
  return s.kind === 'stash' ? `Treasure by ${STASH_LABEL[s.prop]}` : !named ? `Treasure at ${unknownPhrase(s.poiKind)}` : `Treasure at ${s.name.replace(/^The /, 'the ')}`;
}
