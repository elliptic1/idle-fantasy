// Region-exclusive monsters (t416u). Todd: "I want it to be that you're interested in going to a new
// place because of the monsters that you'll see there."
//
// Every monster the party can meet in the wild is a Species with one home. A home is a bestiary
// region: the ten biome palettes (content.ts REGIONS order), the Highlands and Riverbanks (the
// altitude and water fauna of bigworld/fauna.ts, which live wherever the land is high or wet), the
// Open Sea, and the Secret Isle. A home's spawn table yields only its own locals, plus its rare
// variant about 2% of the time (with a sparkle tell). Area bosses live at the guardian lairs.
//
// `family` is the body archetype (art.ts ARCHETYPES): it keeps kill quests ("defeat 5 Imps"),
// weaknesses, turn speed and the quest engine's monster types working unchanged. Each biome's
// species use exactly that biome's content.ts roster families, one species per family, so the
// quests that ask for a biome's monster types can always be fulfilled there. The look is the
// family's body in the species' own palette (hue, accent hue2) plus a trait overlay drawn on top
// (monsters/traits.ts: horns, frost, coral...), so a Coral Crab and a Sand Hermit never read as recolours.
// Stats stay level-based (combat.groupHp at the region's danger level), so the progression curve is
// untouched. Pure: no DOM.
//
// This file is the types and the spawn rules. The monsters themselves are in roster.ts, land by land; how
// to add one, and the index of all of them: docs/monsters.md.
import { HOME, HOMES } from './homes';
import { SPECIES } from './roster';
export { HOME, HOMES, HOME_COUNT, type Home } from './homes';
export { SPECIES } from './roster';

export type Trait = 'horns' | 'crown' | 'spikes' | 'leaf' | 'flame' | 'frost' | 'crystal' | 'eyes' | 'shell' | 'stars'
  | 'wings' | 'fins' | 'moss' | 'bubbles' | 'rocks' | 'glow' | 'petals' | 'spots' | 'coral' | 'mask';
export type Rank = 'local' | 'rare' | 'boss';

export interface Species {
  id: string;
  name: string;
  /** Bestiary region (HOMES index). */
  home: number;
  rank: Rank;
  /** Body archetype (art.ts ARCHETYPES). */
  family: number;
  hue: number;
  /** Accent hue for the trait overlay (default: a complement of hue). */
  hue2?: number;
  trait?: Trait;
  /** Hand-drawn sea monsters (bigworld/sprites.ts). */
  special?: 'kraken' | 'ghost';
  /** One line for the bestiary. */
  note: string;
  /** Monster variety: its own body plan (monsters/bodies.ts) instead of the family's body. */
  body?: string;
  /** Monster variety: when and where it may appear (no rule: whenever its home spawns). */
  rule?: SpawnRule;
  /** Its attack's name in battle (default: the family's). */
  attack?: string;
}

// ---- spawn rules (monster variety, Todd 2026-12-12) ----------------------------------------------
// "Some monsters only at night, some only in the day; some only in the desert, the forest, the ocean,
// the lava fields, the mountains." A species' home already pins its land (a desert species' home is
// the Amber Dunes palette, a mountain species' the Highlands); its rule narrows that further, all as
// data checked by one pure function (canSpawn) that the spawn table, group members and tests share.

export type TimeOfDay = 'day' | 'night' | 'any';
/** Terrain that must be close to the spawn (world.ts counts the tiles around it: nearKinds). */
export type NearKind = 'sea' | 'lava' | 'forest' | 'sand' | 'snow';
export interface SpawnRule {
  /** Only by day, or only at night (default any). */
  time?: TimeOfDay;
  /** Needs this terrain within a few tiles (lava pools, deep forest, open sand, the sea). */
  near?: NearKind;
  /** Sea species: 'sea' only out on the water (sailing; the default for Open Sea species), 'shore' also on land by the sea. */
  water?: 'sea' | 'shore';
  /** Highlands: the lowest normalised altitude (fauna.ts scale, 0..1) it lives at. */
  minAlt?: number;
  /** Too big for company: always alone, and never smaller than size 2. */
  solo?: boolean;
}
/** Where and when a spawn happens. */
export interface SpawnCtx {
  night: boolean;
  /** The spawn point is on the open ocean. */
  sea: boolean;
  /** Inland water stays off the coastal spawn table, including at river mouths. */
  freshwater?: boolean;
  /** Terrain kinds close to the spawn point. */
  near: Partial<Record<NearKind, boolean>>;
  /** Normalised altitude of the spawn point (0..1; 0 on water). */
  alt: number;
}
/** Night for the spawn tables: the sky's darkness (sky.ts DayLight.night) past half. */
export const isNight = (light: { night: number }) => light.night >= 0.5;
/** Tiles round the spawn point that count as "near" (world.ts terrainNear). */
export const NEAR_RADIUS = 8;
/**
 * Which terrain kinds are near, from tile counts in the (2 NEAR_RADIUS + 1)^2 window round the spawn:
 * any lava or a little sea is enough (they are the point of those monsters); forest, sand and snow
 * must be a real share of the ground.
 */
export function nearKinds(c: { n: number; sea: number; lava: number; forest: number; sand: number; snow: number }): SpawnCtx['near'] {
  const n = Math.max(1, c.n);
  return { sea: c.sea >= 3, lava: c.lava >= 1, forest: c.forest / n >= 0.12, sand: c.sand / n >= 0.2, snow: c.snow / n >= 0.15 };
}

/** May species s appear at a spawn like c? (Its home was already chosen: this is the rule on top.) */
export function canSpawn(s: Species, c: SpawnCtx): boolean {
  const r = s.rule;
  if (s.home === HOME.Sea && !c.sea && !(r?.water === 'shore' && c.near.sea && !c.freshwater)) return false;
  if (s.home !== HOME.Sea && c.sea) return false;
  if (!r) return true;
  if (r.time === 'night' && !c.night) return false;
  if (r.time === 'day' && c.night) return false;
  if (r.water === 'sea' && !c.sea) return false;
  if (r.near && !c.near[r.near]) return false;
  if (r.minAlt !== undefined && c.alt < r.minAlt) return false;
  return true;
}
const NEAR_WORDS: Record<NearKind, string> = { sea: 'by the sea', lava: 'near the lava', forest: 'deep in the trees', sand: 'out on the open sand', snow: 'in the snow' };
/** Where and when to look, for the bestiary ("Only at night, near the lava."), or '' for an everyday local. */
export function ruleHint(s: Species): string {
  const r = s.rule;
  if (s.home === HOME.Sea && s.rank === 'boss') return 'At guardian lairs in the open sea.';
  const water = r?.water === 'shore' ? 'in the open sea or along the coast' : s.home === HOME.Sea ? 'only in the open sea' : '';
  const bits = [water, r?.time === 'night' ? 'only at night' : r?.time === 'day' ? 'only by day' : '',
    r?.near ? NEAR_WORDS[r.near] : '', r?.minAlt !== undefined ? (r.minAlt >= 0.45 ? 'high on the mountains' : 'up in the mountains') : ''].filter(Boolean);
  if (!bits.length) return '';
  const t = bits.join(', ');
  return t[0].toUpperCase() + t.slice(1) + '.';
}

/** Spawns whenever its home does: any time, no terrain or altitude need, fits in a group. */
export const everyday = (s: Species) => !s.rule || (!s.rule.near && !s.rule.minAlt && !s.rule.solo && (s.rule.time ?? 'any') === 'any');


const BY_ID = new Map(SPECIES.map(s => [s.id, s]));
const BY_NAME = new Map(SPECIES.map(s => [s.name, s]));
export const speciesById = (id: string | undefined) => id ? BY_ID.get(id) : undefined;
export const speciesByName = (name: string) => BY_NAME.get(name);

const byHome = (home: number, rank: Rank) => SPECIES.filter(s => s.home === home && s.rank === rank);
const LOCALS = HOMES.map((_, h) => byHome(h, 'local'));
const RARES = HOMES.map((_, h) => byHome(h, 'rare'));
export const localsOf = (home: number) => LOCALS[home] ?? [];
export const raresOf = (home: number) => RARES[home] ?? [];
export const bossOf = (home: number) => SPECIES.find(s => s.home === home && s.rank === 'boss');
export const speciesOf = (home: number) => SPECIES.filter(s => s.home === home);
/** The kinds of monster (family names) a home yields at any hour: quest boards ask for these. */
export const homeFamilies = (home: number) => [...new Set(EVERYDAY[home].map(s => s.family))];
/** A home's locals that spawn whenever it does (no time, terrain or altitude need): group members and spawns without a context. */
const EVERYDAY = HOMES.map((_, h) => LOCALS[h].filter(everyday));
export const everydayOf = (home: number) => EVERYDAY[home] ?? [];

/** Chance that a fight is a home's rare variant (t416u: "about 2% of fights", with a sparkle tell). */
export const RARE_CHANCE = 0.02;

/**
 * The spawn table: who a wild fight is, from two rolls in 0..1. `home` is the bestiary region under
 * the spawn; `local` optionally names the local the terrain already chose (the Highlands' and
 * Riverbanks' altitude / wetness species, bigworld/fauna.ts). Only the home's locals and rares come out.
 */
export function spawnSpecies(home: number, rRare: number, rPick: number, local?: string, ctx?: SpawnCtx, rFeature = 1): Species {
  const rares = raresOf(home), all = localsOf(home);
  // With a spawn context: every local whose rule fits it; without: the everyday ones.
  const locals = ctx ? all.filter(s => canSpawn(s, ctx)) : everydayOf(home);
  const pick = <T>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(rPick * a.length))];
  const rareOk = ctx ? rares.filter(s => canSpawn(s, ctx)) : rares;
  if (rareOk.length && rRare < RARE_CHANCE) return pick(rareOk);
  if (!locals.length) return pick(rares.length ? rares : all.length ? all : [SPECIES[0]]);
  const named = local ? locals.find(s => s.name === local) : undefined;
  if (named) {
    // A Highlands or Riverbanks local the terrain chose: half the time one of the home's rule-bound
    // species that fits here instead (the yeti above the snow line, the heron by day).
    const featured = locals.filter(s => s.rule && s !== named);
    return featured.length && rFeature < 0.5 ? featured[Math.min(featured.length - 1, Math.floor(rFeature * 2 * featured.length))] : named;
  }
  return pick(locals);
}

/** A home's locals for a group member (no rares, solo giants or hand-drawn sea monsters; with a context, only those its rule allows). */
export function groupSpecies(home: number, r: number, ctx?: SpawnCtx) {
  const locals = (ctx ? localsOf(home).filter(s => canSpawn(s, ctx)) : everydayOf(home)).filter(s => !s.special && !s.rule?.solo);
  return locals.length ? locals[Math.min(locals.length - 1, Math.floor(r * locals.length))] : undefined;
}
