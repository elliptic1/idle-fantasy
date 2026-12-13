// Save v3 -> v4 (docs/jobs-design.md §7). Pure: economy.ts calls this from readSave().
import type { Game } from '../economy';
import { JOBS_KEY, sanitizeJobsState } from './state';

/**
 * v3 (1.1 Big World) -> v4 (jobs). Hero job indices keep their meaning (Warrior, Knight,
 * Rogue -> Thief, Arcanist -> Black Mage), so heroes map to their nearest new job unchanged.
 * Starting jobs plus every job a hero holds are unlocked; each hero knows its job's abilities up
 * to its level at once (job milestones, data.ts JOB_TIER_LEVEL).
 * Everything else in the save (pools, gear, IAP ledger, world, modules) is untouched.
 */
export function migrateV3toV4(v3: any): Game {
  const g = v3 as Game;
  (g as any).version = 4;
  g.modules ??= {};
  g.modules[JOBS_KEY] = sanitizeJobsState(g.modules[JOBS_KEY], g);
  return g;
}
