// Saved job state under game.modules.jobs (docs/jobs-design.md §7). Pure: only type imports from
// economy.ts, so economy.ts can call into this without an import cycle.
import type { Game } from '../economy';
import { isJobId, JOB_IDS, JOB_LEVEL_MAX, STARTING_JOBS, jobOf, type JobId } from './data';

export const JOBS_STATE_VERSION = 1;
export const JOBS_KEY = 'jobs';

export interface JobsState {
  version: number;
  /** Job ids the party can use. */
  unlocked: JobId[];
  /** levels[hero][jobId] = job level (missing = 1). */
  levels: Partial<Record<JobId, number>>[];
  /** Quest/story flags ('quest:<name>'). */
  flags: string[];
  /** Star Shards spent attuning jobs (shards keep their reward bonus). */
  attuned: number;
  /** Last town or port arrived at, for the job-change range check. */
  lastTown: { id: string; name: string; p: [number, number, number] } | null;
  /** Class change: promoted (grown-up) heroes, permanent. */
  promoted: boolean[];
  /** A class change happened and its cutscene has not played yet. */
  cutscene: boolean;
}

const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Fresh state for a party (starting jobs + whatever the heroes already are). */
export function defaultJobsState(g: Pick<Game, 'heroes'>): JobsState {
  const st: JobsState = { version: JOBS_STATE_VERSION, unlocked: [...STARTING_JOBS], levels: [{}, {}, {}, {}], flags: [], attuned: 0, lastTown: null, promoted: [false, false, false, false], cutscene: false };
  for (const h of g.heroes) if (!st.unlocked.includes(jobOf(h.job).id)) st.unlocked.push(jobOf(h.job).id);
  return st;
}

/** Validate/repair a stored state in place-free fashion; never throws. */
export function sanitizeJobsState(raw: unknown, g: Pick<Game, 'heroes'>): JobsState {
  const st = defaultJobsState(g);
  if (!raw || typeof raw !== 'object') return st;
  const r = raw as Partial<JobsState>;
  if (Array.isArray(r.unlocked)) for (const id of r.unlocked) if (isJobId(id) && !st.unlocked.includes(id)) st.unlocked.push(id);
  if (Array.isArray(r.levels)) {
    for (let i = 0; i < 4; i++) {
      const lv = r.levels[i];
      if (!lv || typeof lv !== 'object') continue;
      for (const [k, v] of Object.entries(lv)) if (isJobId(k) && int(v, 1, JOB_LEVEL_MAX)) st.levels[i][k] = v as number;
    }
  }
  if (Array.isArray(r.flags)) st.flags = r.flags.filter((f): f is string => typeof f === 'string').slice(0, 200);
  if (int(r.attuned, 0, 10_000)) st.attuned = r.attuned as number;
  const t = r.lastTown;
  if (t && typeof t === 'object' && typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.p) && t.p.length === 3 && t.p.every(Number.isFinite)) {
    st.lastTown = { id: t.id, name: t.name, p: [t.p[0], t.p[1], t.p[2]] };
  }
  if (Array.isArray(r.promoted)) for (let i = 0; i < 4; i++) st.promoted[i] = r.promoted[i] === true;
  st.cutscene = r.cutscene === true;
  // Keep the order stable (table order) for UI and tests.
  st.unlocked.sort((x, y) => JOB_IDS.indexOf(x) - JOB_IDS.indexOf(y));
  return st;
}

/** The live jobs state for this game (created/repaired on first access and stored in the save). */
export function jobsState(g: Game): JobsState {
  g.modules ??= {};
  const cur = g.modules[JOBS_KEY] as JobsState | undefined;
  if (cur && cur.version === JOBS_STATE_VERSION && Array.isArray(cur.unlocked) && Array.isArray(cur.flags) &&
    Array.isArray(cur.levels) && cur.levels.length === 4 && cur.levels.every(l => !!l && typeof l === 'object') &&
    Number.isInteger(cur.attuned) && (cur.lastTown === null || typeof cur.lastTown === 'object') &&
    Array.isArray(cur.promoted) && cur.promoted.length === 4 && typeof cur.cutscene === 'boolean') return cur;
  const st = sanitizeJobsState(cur, g);
  g.modules[JOBS_KEY] = st;
  return st;
}

/** Job level of hero i in a job (default: the hero's current job). */
export function jobLevel(g: Game, i: number, job: number = g.heroes[i]?.job ?? 0): number {
  const lv = (g.modules?.[JOBS_KEY] as JobsState | undefined)?.levels?.[i]?.[jobOf(job).id];
  return int(lv, 1, JOB_LEVEL_MAX) ? lv as number : 1;
}

/** Best job level any hero has reached in a job (used by unlock prerequisites). */
export function bestJobLevel(g: Game, id: JobId): number {
  let best = 0;
  const st = jobsState(g);
  for (let i = 0; i < 4; i++) best = Math.max(best, st.levels[i]?.[id] ?? (st.unlocked.includes(id) && jobOf(g.heroes[i].job).id === id ? 1 : 0));
  // A job that is unlocked counts as level 1 even if nobody has used it yet.
  return Math.max(best, st.unlocked.includes(id) ? 1 : 0);
}

export const isUnlocked = (g: Game, id: JobId) => jobsState(g).unlocked.includes(id);
export const hasFlag = (g: Game, flag: string) => jobsState(g).flags.includes(flag);

/** Hero i has been through the class change (pure read; safe from economy.ts). */
export function isPromoted(g: Game, i: number): boolean {
  return (g.modules?.[JOBS_KEY] as JobsState | undefined)?.promoted?.[i] === true;
}
