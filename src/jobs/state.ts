// Saved job state under game.modules.jobs (docs/jobs-design.md §7). Pure: only type imports from
// economy.ts, so economy.ts can call into this without an import cycle.
import type { Game } from '../economy';
import { isJobId, JOB_IDS, JOB_TIER_LEVEL, JOB_TIER_MAX, JOBS, STARTING_JOBS, jobOf, type Ability, type JobId } from './data';

/**
 * v2 (2026-12-10, job milestones): job levels and their XP are gone. Abilities come at fixed hero
 * levels (data.ts JOB_TIER_LEVEL); `best` and `earned` replace v1's `levels`.
 */
export const JOBS_STATE_VERSION = 2;
export const JOBS_KEY = 'jobs';

export interface JobsState {
  version: number;
  /** Job ids the party can use. */
  unlocked: JobId[];
  /**
   * best[hero][jobId] = highest hero level this hero has reached while holding that job (the job
   * unlock prerequisites, "a Warrior at Lv 5"). Never goes down; a v1 save maps its old job level
   * to the matching milestone level so every prerequisite it had met stays met.
   */
  best: Partial<Record<JobId, number>>[];
  /** earned[hero] = ids of every ability this hero has ever learned, in any job. Never shrinks. */
  earned: string[][];
  /** Quest/story flags ('quest:<name>'). */
  flags: string[];
  /** Star Shards spent unlocking jobs (shards keep their reward bonus). */
  attuned: number;
  /** Last town or port arrived at, for the job-change range check. */
  lastTown: { id: string; name: string; p: [number, number, number] } | null;
  /** Class change: promoted (grown-up) heroes, permanent. */
  promoted: boolean[];
  /** A class change happened and its cutscene has not played yet. */
  cutscene: boolean;
}

const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const ABILITY_IDS = new Set(JOBS.flatMap(j => [...j.abilities, ...j.adv.abilities].map(a => a.id)));

/** Fresh state for a party (starting jobs + whatever the heroes already are). */
export function defaultJobsState(g: Pick<Game, 'heroes'>): JobsState {
  const st: JobsState = {
    version: JOBS_STATE_VERSION, unlocked: [...STARTING_JOBS], best: [{}, {}, {}, {}], earned: [[], [], [], []],
    flags: [], attuned: 0, lastTown: null, promoted: [false, false, false, false], cutscene: false,
  };
  for (const h of g.heroes) if (!st.unlocked.includes(jobOf(h.job).id)) st.unlocked.push(jobOf(h.job).id);
  return st;
}

/**
 * Save migration v1 -> v2: a hero keeps every ability its old job levels had taught (in every job
 * it had levelled, incl. class-change abilities once promoted), even where its hero level is still
 * below that ability's new milestone. Job XP itself was never stored apart (it was spent from the
 * shared pool), so nothing else needs refunding or dropping.
 */
function fromJobLevels(st: JobsState, levels: unknown[], promoted: boolean[]) {
  for (let i = 0; i < 4; i++) {
    const lv = levels[i];
    if (!lv || typeof lv !== 'object') continue;
    for (const [k, v] of Object.entries(lv)) {
      if (!isJobId(k) || !int(v, 1, JOB_TIER_MAX)) continue;
      const jl = v as number, job = JOBS[JOB_IDS.indexOf(k)];
      st.best[i][k] = Math.max(st.best[i][k] ?? 0, JOB_TIER_LEVEL[jl]);
      const got = [...job.abilities, ...(promoted[i] ? job.adv.abilities : [])].filter(a => a.tier <= jl);
      for (const a of got) if (!st.earned[i].includes(a.id)) st.earned[i].push(a.id);
    }
  }
}

/** Validate/repair a stored state (v1 or v2); never throws. */
export function sanitizeJobsState(raw: unknown, g: Pick<Game, 'heroes'>): JobsState {
  const st = defaultJobsState(g);
  if (!raw || typeof raw !== 'object') { syncHeroes(st, g); return st; }
  const r = raw as Partial<JobsState> & { levels?: unknown };
  if (Array.isArray(r.unlocked)) for (const id of r.unlocked) if (isJobId(id) && !st.unlocked.includes(id)) st.unlocked.push(id);
  if (Array.isArray(r.promoted)) for (let i = 0; i < 4; i++) st.promoted[i] = r.promoted[i] === true;
  if (Array.isArray(r.best)) {
    for (let i = 0; i < 4; i++) {
      const b = r.best[i];
      if (!b || typeof b !== 'object') continue;
      for (const [k, v] of Object.entries(b)) if (isJobId(k) && int(v, 1, 1000)) st.best[i][k] = v as number;
    }
  }
  if (Array.isArray(r.earned)) {
    for (let i = 0; i < 4; i++) {
      const e = r.earned[i];
      if (Array.isArray(e)) for (const id of e) if (typeof id === 'string' && ABILITY_IDS.has(id) && !st.earned[i].includes(id)) st.earned[i].push(id);
    }
  }
  // v1 (job levels): convert, keeping every ability already learned.
  if (Array.isArray(r.levels)) fromJobLevels(st, r.levels, st.promoted);
  if (Array.isArray(r.flags)) st.flags = r.flags.filter((f): f is string => typeof f === 'string').slice(0, 200);
  if (int(r.attuned, 0, 10_000)) st.attuned = r.attuned as number;
  const t = r.lastTown;
  if (t && typeof t === 'object' && typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.p) && t.p.length === 3 && t.p.every(Number.isFinite)) {
    st.lastTown = { id: t.id, name: t.name, p: [t.p[0], t.p[1], t.p[2]] };
  }
  st.cutscene = r.cutscene === true;
  // Keep the order stable (table order) for UI and tests.
  st.unlocked.sort((x, y) => JOB_IDS.indexOf(x) - JOB_IDS.indexOf(y));
  syncHeroes(st, g);
  return st;
}

/** Abilities a job teaches at hero level `level` (class-change ones only once promoted). */
export function milestoneAbilities(job: number, level: number, promoted: boolean): Ability[] {
  const j = jobOf(job);
  return [...j.abilities, ...(promoted ? j.adv.abilities : [])].filter(a => a.lv <= level);
}

/** Record what every hero has reached in its current job (best level, abilities). Idempotent. */
function syncHeroes(st: JobsState, g: Pick<Game, 'heroes'>) {
  g.heroes.forEach((h, i) => {
    if (i >= 4) return;
    const id = jobOf(h.job).id;
    if (Number.isFinite(h.level)) st.best[i][id] = Math.max(st.best[i][id] ?? 0, h.level);
    for (const a of milestoneAbilities(h.job, h.level, st.promoted[i])) if (!st.earned[i].includes(a.id)) st.earned[i].push(a.id);
  });
}

/** The live jobs state for this game (created/repaired on first access and stored in the save). */
export function jobsState(g: Game): JobsState {
  g.modules ??= {};
  const cur = g.modules[JOBS_KEY] as JobsState | undefined;
  if (cur && cur.version === JOBS_STATE_VERSION && Array.isArray(cur.unlocked) && Array.isArray(cur.flags) &&
    Array.isArray(cur.best) && cur.best.length === 4 && cur.best.every(l => !!l && typeof l === 'object') &&
    Array.isArray(cur.earned) && cur.earned.length === 4 && cur.earned.every(Array.isArray) &&
    Number.isInteger(cur.attuned) && (cur.lastTown === null || typeof cur.lastTown === 'object') &&
    Array.isArray(cur.promoted) && cur.promoted.length === 4 && typeof cur.cutscene === 'boolean') return cur;
  const st = sanitizeJobsState(cur, g);
  g.modules[JOBS_KEY] = st;
  return st;
}

/**
 * After a level up, job change or class change: record the hero's best level in its job and every
 * ability it now knows. Returns the abilities that are new to the record (for "New ability: X").
 */
export function syncMilestones(g: Game, i?: number): Ability[] {
  const st = jobsState(g);
  const out: Ability[] = [];
  g.heroes.forEach((h, k) => {
    if (k >= 4 || (i !== undefined && k !== i)) return;
    const id = jobOf(h.job).id;
    st.best[k][id] = Math.max(st.best[k][id] ?? 0, h.level);
    for (const a of milestoneAbilities(h.job, h.level, st.promoted[k])) {
      if (!st.earned[k].includes(a.id)) { st.earned[k].push(a.id); out.push(a); }
    }
  });
  return out;
}

/**
 * Job mastery rank 1-8 of hero i in a job (internal: the +3% attack per rank and spell visuals):
 * the highest base milestone tier reached, from the hero's level in its current job or its best
 * level in that job (so a v1 save's bought job levels keep their attack bonus).
 */
export function jobRank(g: Game, i: number, job: number = g.heroes[i]?.job ?? 0): number {
  const h = g.heroes[i];
  const best = (g.modules?.[JOBS_KEY] as JobsState | undefined)?.best?.[i]?.[jobOf(job).id] ?? 0;
  const lv = Math.max(best, h && h.job === job ? h.level : 0);
  let rank = 1;
  for (let t = 1; t <= JOB_TIER_MAX; t++) if (JOB_TIER_LEVEL[t] <= lv) rank = t;
  return rank;
}

/** Best hero level any hero has reached in a job (job unlock prerequisites, "a Warrior at Lv 5"). */
export function bestJobLevel(g: Game, id: JobId): number {
  const st = jobsState(g);
  let best = 0;
  for (let i = 0; i < 4; i++) {
    best = Math.max(best, st.best[i]?.[id] ?? 0);
    const h = g.heroes[i];
    if (h && jobOf(h.job).id === id) best = Math.max(best, h.level);
  }
  return best;
}

export const isUnlocked = (g: Game, id: JobId) => jobsState(g).unlocked.includes(id);
export const hasFlag = (g: Game, flag: string) => jobsState(g).flags.includes(flag);

/** Hero i has been through the class change (pure read; safe from economy.ts). */
export function isPromoted(g: Game, i: number): boolean {
  return (g.modules?.[JOBS_KEY] as JobsState | undefined)?.promoted?.[i] === true;
}
