// World rev 7 (design §11.8): the planet grew 100x and places come from a seeded catalog. A save from an
// older world keeps its seed (the same seed lays out the new world, deterministically), its heroes,
// gold, gear, renown, shards, quests and IAP ledger. Only the walk is re-laid: the party starts again
// at home knowing home and the three nearby places, and the old fog, journal and dungeon progress
// (which pointed at places that no longer exist) are cleared. A new game gets the same start.
import type { WorldSave } from './explore';
import { planet } from './gen';
import { placesOf } from './places';
import { tangent } from './sphere';

export const WORLD_GEN = 7;

/** The world a new game (or a re-laid one) starts with: at home, home visited, the starters rumoured. */
export function freshWorld(seed: number, keep?: Pick<WorldSave, 'shards' | 'tutorial'>): WorldSave {
  const pl = planet(seed), [home, ...rest] = placesOf(seed);
  const now = Date.now();
  return {
    p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]), gen: WORLD_GEN,
    journal: [{ id: home.id, kind: home.kind, name: home.name, region: home.region, p: home.p, at: now }],
    rumored: rest.slice(0, 3).map(q => q.id),
    ...(keep?.shards ? { shards: keep.shards } : {}),
    ...(keep?.tutorial != null ? { tutorial: keep.tutorial } : {}),
  };
}

/** Bring a save's world to rev 7. Returns true if it changed (the caller saves). Never throws. */
export function migrateWorld(g: { seed: number; world?: WorldSave }): boolean {
  const w = g.world;
  if (w && w.gen === WORLD_GEN) return false;
  try {
    g.world = freshWorld(g.seed, w);
    if (w) g.world.relaid = Date.now();   // main.ts tells the player once
  } catch (err) {
    console.error('world migration failed; keeping the old world', err);
    return false;
  }
  return true;
}
