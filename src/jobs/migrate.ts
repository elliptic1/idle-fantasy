// Save v3 -> v4 (docs/jobs-design.md §7). Pure: economy.ts calls this from readSave().
import type { Game } from '../economy';
import { JOB_LEVEL_MAX, jobOf } from './data';
import { JOBS_KEY, sanitizeJobsState } from './state';

/**
 * v3 (1.1 Big World) -> v4 (jobs). Hero job indices keep their meaning (Warrior, Knight,
 * Rogue -> Thief, Arcanist -> Black Mage), so heroes map to their nearest new job unchanged.
 * Starting jobs plus every job a hero holds are unlocked, and each hero's current job starts at
 * job level min(cap, 1 + floor(heroLevel / 15)) so veteran parties are not reset to 1.
 * Everything else in the save (pools, gear, IAP ledger, world, modules) is untouched.
 */
export function migrateV3toV4(v3: any): Game {
  const g = v3 as Game;
  (g as any).version = 4;
  g.modules ??= {};
  const st = sanitizeJobsState(g.modules[JOBS_KEY], g);
  const cap = Math.min(JOB_LEVEL_MAX, 2 + Math.max(0, Math.floor(g.renown ?? 0)));
  g.heroes.forEach((h, i) => {
    const id = jobOf(h.job).id;
    st.levels[i][id] = Math.max(st.levels[i][id] ?? 1, Math.min(cap, 1 + Math.floor(h.level / 15)));
  });
  g.modules[JOBS_KEY] = st;
  return g;
}
