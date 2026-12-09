// The atlas (t384u/t385u): what the globe's info card says about a place or any spot the player
// taps: the lands there, a line of lore, the services in town, the threat on the way, and where the
// party will actually walk to (water and mountains snap to the nearest walkable shore or slope).
// Pure and seeded; the Map (main.ts) and the tests use it.
import { baseTerrain, biomeAt, BLOCKED, danger, nearestLand, planet, regionAt, terrain, WATER } from './gen';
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
 * Warn when a walk leads beyond the party's power (the wall by distance: the party would be beaten
 * back there). `top` is routeDanger; `display` turns a danger into the level the UI shows.
 */
export function dangerWarning(top: number, power: number, display: (d: number) => number): string | null {
  const over = top - power;
  if (over <= 1) return null;
  return `${over > 2 ? 'Deadly' : 'Dangerous'}: Lv ${display(top)} monsters on the way. The party will be beaten back until it grows stronger.`;
}
