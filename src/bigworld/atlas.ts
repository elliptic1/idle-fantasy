// The atlas (t384u/t385u): what the globe's info card says about a place or any spot the player
// taps: the lands there, a line of lore, the services in town, the threat on the way, and where the
// party will actually walk to (water and mountains snap to the nearest walkable shore or slope).
// Pure and seeded; the Map (main.ts) and the tests use it.
import { baseTerrain, biomeAt, BLOCKED, danger, displayLevel, levelOf, nearestLand, planet, regionAt, terrain, WATER } from './gen';
import { DANGER_COLOR, DANGER_LABEL, threatTier } from './glyphs';
import type { Place } from './places';
import { armoryAt } from './armories';
import { ihash } from './noise';
import { angle, RADIUS, tangent, walk, type V3 } from './sphere';

/** Plain names for the climate biomes (gen.ts BIOME order). */
export const BIOME_LABEL = ['Plains', 'Forest', 'Desert', 'Swamp', 'Tundra', 'Lava fields', 'Coast', 'Hills', 'Mountains', 'The Veil'];

/** A spot on the globe the party could be sent to. */
export interface Spot {
  /** Where the player tapped, and where the party will walk to (the same unless it snapped). */
  asked: V3; p: V3;
  /** What the tapped ground is ('Open water', 'Mountains', or the biome), and the biome at the walk's end. */
  ground: string; biome: string;
  water: boolean; blocked: boolean; snapped: boolean;
  /** The route crosses open water (the party takes a boat at the shore). */
  sails: boolean;
  region: number; regionName: string; danger: number;
}

/** Search outward for walkable land: fine near the tap, then coarse rings out to ~60,000 tiles. */
export function reachable(seed: number, q: V3): V3 | null {
  const fine = nearestLand(seed, q, 300);
  const t = terrain(seed, fine);
  if (!BLOCKED[t] && !WATER[t]) return fine;
  for (const r of [800, 2000, 5000, 12000, 30000, 60000]) {
    const steps = 48;
    let best: V3 | null = null, bd = Infinity;
    for (let a = 0; a < steps; a++) {
      const f = tangent(q, a === 0 ? [1, 0, 0] : [Math.cos(a), Math.sin(a), Math.cos(a * 1.7)]);
      for (const d of [r * 0.5, r]) {
        const c = walk(q, f, d).p, b = baseTerrain(seed, c);
        if (!BLOCKED[b] && !WATER[b] && d < bd) { bd = d; best = c; }
      }
    }
    if (best) return nearestLand(seed, best, 60, true);
  }
  return null;
}

/** Does the great circle from a to b cross open water (sampled)? */
export function crossesWater(seed: number, a: V3, b: V3, samples = 40) {
  const d = angle(a, b) * RADIUS;
  if (d < 2) return false;
  const f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  // Open sea only (lakes and shallows are waded or walked round), and more than a single sample of it.
  let sea = 0;
  for (let k = 1; k < samples; k++) if (baseTerrain(seed, walk(a, f, d * k / samples).p) === 3 && ++sea >= 2) return true;
  return false;
}

/** The hardest ground on the straight way from a to b (sampled danger, the same field the fights use). */
export function routeDanger(seed: number, a: V3, b: V3, samples = 24) {
  const spawn = planet(seed).spawn, d = angle(a, b) * RADIUS;
  let top = danger(seed, b, spawn);
  if (d < 2) return top;
  const f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  for (let k = 1; k < samples; k++) top = Math.max(top, danger(seed, walk(a, f, d * k / samples).p, spawn));
  return top;
}

/** Describe the spot under a tap; null if there is no walkable land anywhere near (never on a real planet). */
export function spotAt(seed: number, asked: V3, from?: V3): Spot | null {
  const pl = planet(seed);
  const t = terrain(seed, asked);
  const water = !!WATER[t], blocked = !!BLOCKED[t];
  const p = water || blocked ? reachable(seed, asked) : asked;
  if (!p) return null;
  const biome = BIOME_LABEL[biomeAt(seed, p, pl.spawn, pl.seaLevel)] ?? 'Wilds';
  const ground = water ? 'Open water' : t === 4 || t === 8 ? 'Mountains' : t === 11 ? 'River' : BIOME_LABEL[biomeAt(seed, asked, pl.spawn, pl.seaLevel)] ?? biome;
  const region = regionAt(seed, p);
  return {
    asked, p, ground, biome, water, blocked, snapped: p !== asked,
    sails: !!from && (water || crossesWater(seed, from, p)),
    region, regionName: pl.regions[region]?.name ?? '', danger: danger(seed, p, pl.spawn),
  };
}

/** A stable id for a tapped spot (so the Walk there destination and the notification name it). */
export const spotId = (p: V3) => `pt:${p.map(v => Math.round(v * 1e6)).join(',')}`;
/** "Plains near Briarwood" / "Lava fields": a name for the spot. */
export const spotName = (s: Spot) => `${s.biome}${s.regionName ? ` in ${s.regionName}` : ''}`;

const LORE: Record<string, string[]> = {
  town: [
    '{name} grew up around an old crossroads well. Travellers swear its bread is the best in {region}.',
    'Market day in {name} fills the square with drovers, tinkers and too many geese.',
    'The folk of {name} still ring the chapel bell at dusk, to call the shepherds home from {region}.',
    'Every roof in {name} is a different colour. Nobody remembers why, and nobody will paint theirs to match.',
  ],
  port: [
    '{name} smells of tar and salt. Ships from every coast of {region} tie up at its long stone quay.',
    'Fishers in {name} read the weather in the gulls. They are rarely wrong.',
    'The harbour master of {name} keeps a ledger of every ship that never came back.',
  ],
  castle: [
    'The banners of {name} have flown over {region} for nine generations.',
    '{name} was raised on the bones of an older fort. Its cellars go deeper than its towers are tall.',
    'Pilgrims climb to {name} to petition its court for a share of the harvest.',
  ],
  dungeon: ['Something below {name} hoards treasure and patience in equal measure.', 'Few who go down into {name} come back up the same.'],
  cave: ['Cold air breathes out of {name} even at noon.', 'Crystals in {name} hum when the party passes.'],
  tower: ['{name} leans a little further every winter, and still it stands.', 'A light burns at the top of {name}. Nobody lives there.'],
  shrine: ['Travellers leave a pebble at {name} for luck on the road.', 'The spring at {name} never freezes.'],
  ruins: ['{name} was a city once. Now foxes keep its gates.', 'Carvings at {name} show a sky with two moons.'],
  volcano: ['{name} grumbles in its sleep. The lava fields around it glow at night.', 'Smiths walk for weeks to buy the black glass of {name}.'],
};

/** A line of lore for a place (seeded, so it never changes). */
export function placeLore(seed: number, q: Pick<Place, 'n' | 'kind' | 'name' | 'region'>) {
  const list = LORE[q.kind] ?? LORE.town;
  const region = planet(seed).regions[q.region]?.name || 'these lands';
  return list[ihash(seed ^ 0x10e, q.n, 7) % list.length].replaceAll('{name}', q.name).replaceAll('{region}', region);
}

/** What a place offers (town-gen.ts builds the same buildings), with the armory's tier. */
export function placeServices(seed: number, q: Pick<Place, 'id' | 'kind' | 'tier'>): string[] {
  const arm = armoryAt(seed, q.id);
  const armory = arm ? [`Armory (Tier ${arm.tier})`] : [];
  if (q.kind === 'town' || q.kind === 'port') {
    const small = q.tier === 'hamlet';
    return ['Inn', 'Shop', ...armory, ...(small || arm ? [] : ['Smith']), 'Quest board', ...(small ? [] : ['Library']), 'Chapel', ...(q.kind === 'port' ? ['Harbour'] : [])];
  }
  if (q.kind === 'castle') return ['Royal court', 'Sage', 'Quest board'];
  if (q.kind === 'dungeon' || q.kind === 'cave' || q.kind === 'tower') return ['Treasure', 'A boss'];
  if (q.kind === 'shrine') return ['Rest'];
  return [];
}

/** "3 d 4 h" / "5 h 20 min" / "12 min": an ETA in days and hours for the info card. */
export function etaDH(sec: number) {
  if (sec < 90) return 'under a minute';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/**
 * Warn when a walk leads beyond the party (the wall by distance: the party would be beaten back
 * there). `top` is routeDanger; `display` turns a danger into the level the UI shows. Uses the same
 * tiers as the place labels (glyphs.threatTier): only Hard and Deadly ways warn.
 */
export function dangerWarning(top: number, power: number, display: (d: number) => number): string | null {
  const lv = display(top), tier = threatTier(lv, levelOf(power));
  if (tier < 2) return null;
  return `${DANGER_LABEL[tier]}: Lv ${lv} monsters on the way. The party will be beaten back until it grows stronger.`;
}

/**
 * The threat of going to a place: its own level and the highest on the way (banded), the worse of
 * the two against the party. The card header, the list row and the warning all use this.
 */
export function placeThreat(placeDanger: number, wayDanger: number, power: number) {
  const level = displayLevel(placeDanger), way = displayLevel(Math.max(placeDanger, wayDanger)), party = levelOf(power);
  const tier = threatTier(Math.max(level, way), party);
  return { level, way, party, tier, label: DANGER_LABEL[tier], color: DANGER_COLOR[tier] };
}

// ---- t391u: place states on the Map ----------------------------------------------------------

/** How a known place shows on the globe: a gold '!' (a reason to go), a gold '?' (heard of, not yet
 *  reached), or its own icon, dimmed (been there). */
export type PlaceMark = 'goal' | 'rumour' | 'visited';
export interface WhyGo { kind: 'armory' | 'quest' | 'dest'; text: string }
/** What the Map knows that could send the party somewhere. */
export interface Reasons {
  /** The next armory to visit (the tier above the last one visited). */
  armory?: { id: string; tier: number };
  /** Active quests: the place each one's current step points at (by id, or by position). */
  quests?: { title: string; id?: string; p?: V3 }[];
  /** The Walk there destination. */
  dest?: { id: string };
}

/** Why go to a place, most important first (empty: no reason beyond curiosity). */
export function whyGo(id: string, p: V3, r: Reasons): WhyGo[] {
  const out: WhyGo[] = [];
  if (r.dest?.id === id) out.push({ kind: 'dest', text: 'Your party is walking here' });
  if (r.armory?.id === id) out.push({ kind: 'armory', text: `The next armory: Tier ${r.armory.tier} gear` });
  for (const q of r.quests ?? []) {
    if (q.id === id || (!q.id && q.p && angle(q.p, p) * RADIUS < 8)) out.push({ kind: 'quest', text: `Quest: ${q.title}` });
  }
  return out;
}

/** The marker rule: a reason beats everything; otherwise heard-of is '?' and been-there is dimmed. */
export function placeMark(e: { visited: boolean; rumoured: boolean }, why: WhyGo[]): PlaceMark {
  if (why.length) return 'goal';
  return e.rumoured && !e.visited ? 'rumour' : 'visited';
}

/** "Visited just now" / "Visited 3 h ago" / "Visited 5 days ago" / "Not yet explored". */
export function visitedText(at: number | undefined, now: number) {
  if (at === undefined) return 'Not yet explored';
  const s = Math.max(0, (now - at) / 1000);
  if (s < 120) return 'Visited just now';
  if (s < 3600) return `Visited ${Math.round(s / 60)} min ago`;
  if (s < 86400) return `Visited ${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return `Visited ${d} day${d > 1 ? 's' : ''} ago`;
}

/**
 * The Map list without repeats (2026-12-10): one entry per place id, and one per place where the same
 * kind and name sit within `tiles` of each other (a catalog place and a journal entry for it, or an
 * entry recorded twice under an older id). The first entry is kept, so put catalog/visited ones first.
 */
export function dedupePlaces<T extends { id: string; kind: string; name: string; p: V3 }>(entries: T[], tiles = 3): T[] {
  const ids = new Set<string>(), out: T[] = [];
  for (const e of entries) {
    if (ids.has(e.id)) continue;
    if (out.some(o => o.kind === e.kind && o.name === e.name && angle(o.p, e.p) * RADIUS <= tiles)) continue;
    ids.add(e.id);
    out.push(e);
  }
  return out;
}
