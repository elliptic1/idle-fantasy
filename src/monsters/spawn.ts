// World glue for t416u: turn a species into a MonsterLook and a battle name, pick the home under a
// spawn, and the lair guardians' looks. world.ts calls these from a few lines. Pure: no DOM.
import type { MonsterLook } from '../art';
import type { FaunaPick } from '../bigworld/fauna';
import { bossOf, groupSpecies, HOME, localsOf, speciesByName, spawnSpecies, type Species } from './species';

export function lookOf(s: Species, seed: number, size: 1 | 2 | 3 = 1): MonsterLook {
  return { archetype: s.family, hue: s.hue, size, seed, special: s.special, species: s.id, trait: s.trait, hue2: s.hue2, shiny: s.rank === 'rare' };
}

/** The bestiary home of a wild spawn: the isle's mist, the sea, the high or wet ground, else the biome. */
export function spawnHome(palette: number, sea: boolean, isle: boolean, fauna: FaunaPick) {
  if (isle) return HOME.Isle;
  if (sea) return HOME.Sea;
  if (fauna.kind === 'biome') return palette;
  return fauna.kind === 'water' ? HOME.Riverbanks : HOME.Highlands;
}

/**
 * Who a wild fight is: the species and its look (rares come size 2, like the old elders, and sparkle).
 * `roll` picks the local as `roll % locals` did with the old content.ts rosters (the species lists
 * keep their order), so apart from the rares the same fights come up as before t416u.
 */
export function wildSpecies(home: number, fauna: FaunaPick, rRare: number, roll: number, seed: number, size: 1 | 2 | 3) {
  const n = Math.max(1, localsOf(home).length), rPick = ((roll >>> 0) % n + 0.5) / n;
  const species = fauna.kind === 'elder' ? speciesByName(fauna.species.name) ?? spawnSpecies(home, rRare, rPick)
    : spawnSpecies(home, rRare, rPick, fauna.kind === 'biome' ? undefined : fauna.species.name);
  const rare = species.rank === 'rare';
  const look = lookOf(species, seed, rare ? 2 : size);
  return { species, look, rare, name: `${look.size === 2 && !rare ? 'Great ' : ''}${species.name}` };
}

/** A group member from a home's locals (never a rare or a hand-drawn sea monster). */
export function memberOf(home: number, r: number, seed: number) {
  const s = groupSpecies(home, (r % 10007) / 10007);
  return s ? { look: lookOf(s, seed), name: s.name } : null;
}

/** A guardian lair's boss look: the home's boss species at size 3 (sea guardians keep their kraken / ghost ship art). */
export function guardianLook(home: number, seed: number, sea: boolean): MonsterLook | null {
  const s = bossOf(home);
  if (!s) return null;
  const look = lookOf(s, seed, 3);
  if (sea) look.special = seed % 2 ? 'kraken' : 'ghost';
  return look;
}
