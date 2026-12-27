// World glue for t416u: turn a species into a MonsterLook and a battle name, pick the home under a
// spawn, and the lair guardians' looks. world.ts calls these from a few lines. Pure: no DOM.
import type { MonsterLook } from '../art';
import type { FaunaPick } from '../bigworld/fauna';
import { formName, formTrait, pickForm, type Form } from './forms';
import { bossOf, canSpawn, everydayOf, groupSpecies, HOME, localsOf, speciesByName, spawnSpecies, type SpawnCtx, type Species } from './species';

export function lookOf(s: Species, seed: number, size: 1 | 2 | 3 = 1, form?: Form): MonsterLook {
  // Solo giants (the Sandmaw, the Bramble Bear) are never smaller than size 2.
  const z = s.rule?.solo && size < 2 ? 2 : size;
  return { archetype: s.family, hue: form?.hue ?? s.hue, size: z, seed, special: s.special, species: s.id, trait: s.trait, hue2: s.hue2, shiny: s.rank === 'rare', body: s.body,
    ...(form ? { trait2: formTrait(s, form) } : {}) };
}

/** A fraction in 0..1 hashed from a roll (its own stream per `salt`). */
const frac01 = (roll: number, salt: number) => (Math.imul((roll >>> 0) ^ salt, 0x9e3779b1) >>> 0) / 4294967296;

/** Share of land spawns by the sea that are sea monsters come ashore (when one fits the hour). */
export const COAST_CHANCE = 0.35;

/**
 * The bestiary home of a wild spawn: the isle's mist, the sea, the high or wet ground, else the biome.
 * On land by the sea (ctx.near.sea), COAST_CHANCE of spawns (rCoast) are the sea's shore-goers instead.
 */
export function spawnHome(palette: number, sea: boolean, isle: boolean, fauna: FaunaPick, ctx?: SpawnCtx, rCoast = 1) {
  if (isle) return HOME.Isle;
  if (sea) return HOME.Sea;
  if (ctx?.near.sea && rCoast < COAST_CHANCE && localsOf(HOME.Sea).some(s => canSpawn(s, ctx))) return HOME.Sea;
  if (fauna.kind === 'biome') return palette;
  return fauna.kind === 'water' ? HOME.Riverbanks : HOME.Highlands;
}

/**
 * Who a wild fight is: the species and its look (rares come size 2, like the old elders, and sparkle).
 * `roll` picks the local as `roll % locals` did with the old content.ts rosters (the species lists
 * keep their order), so apart from the rares the same fights come up as before t416u.
 */
export function wildSpecies(home: number, fauna: FaunaPick, rRare: number, roll: number, seed: number, size: 1 | 2 | 3, ctx?: SpawnCtx) {
  // The pick keeps the old `roll % locals` index over the everyday roster (the same fights as before
  // where no rule-bound species fits); a hashed fraction spreads it over a longer rule-filtered list.
  const n = Math.max(1, everydayOf(home).length), frac = (Math.imul(roll >>> 0, 0x9e3779b1) >>> 0) / 4294967296;
  const rPick = ((roll >>> 0) % n + frac) / n, rFeature = (((roll >>> 0) >>> 7) % 1009 + 0.5) / 1009;
  // A coastal spawn (home Sea on land) is never the terrain's named local.
  const local = fauna.kind === 'biome' || (ctx && !ctx.sea && home === HOME.Sea) ? undefined : fauna.kind === 'elder' ? undefined : fauna.species.name;
  const elder = fauna.kind === 'elder' && home === HOME.Highlands ? speciesByName(fauna.species.name) : undefined;
  const species = elder ?? spawnSpecies(home, rRare, rPick, local, ctx, rFeature);
  const rare = species.rank === 'rare';
  // [forms] Half the wild ones come in one of their forms (monsters/forms.ts); a new party's gentle first
  // fights (no context) stay plain.
  const form = ctx ? pickForm(species, frac01(roll, 0x85ebca6b)) : undefined;
  const look = lookOf(species, seed, rare ? 2 : size, form);
  // "Great" is a bigger-than-usual one: not a rare, and not a giant that is always this big.
  return { species, look, rare, form, name: `${look.size === 2 && !rare && !species.rule?.solo ? 'Great ' : ''}${formName(species, form)}` };
}

/** A group member from a home's locals (never a rare, a solo giant or a hand-drawn sea monster; with a context, only what its rules allow). */
export function memberOf(home: number, r: number, seed: number, ctx?: SpawnCtx) {
  const s = groupSpecies(home, (r % 10007) / 10007, ctx);
  if (!s) return null;
  const form = pickForm(s, frac01(r, 0xc2b2ae35));
  return { look: lookOf(s, seed, 1, form), name: formName(s, form) };
}

/** A guardian lair's boss look: the home's boss species at size 3 (sea guardians keep their kraken / ghost whale art). */
export function guardianLook(home: number, seed: number, sea: boolean): MonsterLook | null {
  const s = bossOf(home);
  if (!s) return null;
  const look = lookOf(s, seed, 3);
  if (sea) look.special = seed % 2 ? 'kraken' : 'ghost';
  return look;
}
