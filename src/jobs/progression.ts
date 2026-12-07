// Job unlocks, job levels and job changes (docs/jobs-design.md §1, §3, §4). All spending is explicit:
// job levels cost XP from the shared pool, attuning costs Star Shards.
import { levelCost, skillList, type Game } from '../economy';
import { angle, RADIUS, type V3 } from '../bigworld/sphere';
import { CLASS_CHANGE, JOB_INDEX, JOB_LEVEL_MAX, JOBS, jobOf, toJobId, type Ability, type JobId } from './data';
import { bestJobLevel, isPromoted, jobLevel, jobsState } from './state';
import { trackJob } from './analytics';

// ---- unlocks -------------------------------------------------------------------------------
export interface UnlockStatus {
  unlocked: boolean;
  /** Every condition except the shard cost is met. */
  ready: boolean;
  missing: string[];
  shards: number;
  canAttune: boolean;
}

export const shardsAvailable = (g: Game) => Math.max(0, (g.world?.shards ?? 0) - jobsState(g).attuned);

export function jobUnlockStatus(g: Game, jobId: JobId | string): UnlockStatus {
  const id = toJobId(jobId);
  if (!id) return { unlocked: false, ready: false, missing: ['Unknown job'], shards: 0, canAttune: false };
  const st = jobsState(g);
  const job = JOBS[JOB_INDEX[id]];
  const u = job.unlock ?? {};
  const shards = u.shards ?? 0;
  if (st.unlocked.includes(id)) return { unlocked: true, ready: true, missing: [], shards, canAttune: false };
  const missing: string[] = [];
  for (const [req, lv] of u.jobs ?? []) if (bestJobLevel(g, req) < lv) missing.push(`${JOBS[JOB_INDEX[req]].name} Lv ${lv}`);
  if (u.renown !== undefined && g.renown < u.renown) missing.push(`Renown ${u.renown}`);
  if (u.quest && !st.flags.includes(u.quest) && !(u.questOrRenown !== undefined && g.renown >= u.questOrRenown)) {
    missing.push(u.questOrRenown !== undefined ? `Quest “${u.questTitle ?? u.quest}” or Renown ${u.questOrRenown}` : `Quest “${u.questTitle ?? u.quest}”`);
  }
  const ready = missing.length === 0;
  return { unlocked: false, ready, missing, shards, canAttune: ready && shards > 0 && shardsAvailable(g) >= shards };
}

function unlock(g: Game, id: JobId, source: 'attune' | 'quest' | 'rule' | 'migration') {
  const st = jobsState(g);
  if (st.unlocked.includes(id)) return false;
  st.unlocked.push(id);
  st.unlocked.sort((a, b) => JOB_INDEX[a] - JOB_INDEX[b]);
  trackJob('job_unlock', { job: id, source });
  return true;
}

/** Unlock every free job whose conditions are now met. Returns the newly unlocked ids. */
export function refreshUnlocks(g: Game): JobId[] {
  const out: JobId[] = [];
  // Loop: one unlock can satisfy another job's prerequisites.
  for (let changed = true; changed;) {
    changed = false;
    for (const job of JOBS) {
      const s = jobUnlockStatus(g, job.id);
      if (!s.unlocked && s.ready && s.shards === 0 && unlock(g, job.id, 'rule')) { out.push(job.id); changed = true; }
    }
  }
  return out;
}

/** Spend Star Shards to unlock a ready job. */
export function attuneJob(g: Game, id: JobId): boolean {
  const s = jobUnlockStatus(g, id);
  if (!s.canAttune) return false;
  jobsState(g).attuned += s.shards;
  unlock(g, id, 'attune');
  refreshUnlocks(g);
  return true;
}

/** Quest API: unconditional unlock. Accepts 'white_mage' or 'whitemage'; unknown ids return false. */
export function grantJobUnlock(g: Game, jobId: JobId | string, source: 'quest' | 'migration' = 'quest') {
  const id = toJobId(jobId);
  if (!id) return false;
  const done = unlock(g, id, source);
  refreshUnlocks(g);
  return done;
}

/** Quest reward handler: `{ type: 'unlockJob', jobId }` (other reward types are ignored, returns false). */
export function applyJobReward(g: Game, reward: { type?: string; jobId?: string } | null | undefined) {
  return !!reward && reward.type === 'unlockJob' && grantJobUnlock(g, reward.jobId ?? '', 'quest');
}

/** Quest API: set a story flag (e.g. 'quest:lost_verse'); free jobs it satisfies unlock at once. */
export function setJobFlag(g: Game, flag: string) {
  const st = jobsState(g);
  if (!st.flags.includes(flag)) st.flags.push(flag);
  return refreshUnlocks(g);
}

// ---- job levels ------------------------------------------------------------------------------
export const jobLevelCap = (g: Game) => Math.min(JOB_LEVEL_MAX, 2 + Math.max(0, g.renown));

/** XP to raise a job from `jl` to `jl + 1` for a hero at `heroLevel`. */
export function jobLevelCost(heroLevel: number, jl: number) {
  return Math.ceil(levelCost(Math.max(heroLevel, 3 * jl)) * (0.5 + 0.25 * jl));
}

/** Abilities of a job for hero i: the base list plus, once promoted, the grown-up form's list. */
export const jobAbilities = (g: Game, i: number, job = g.heroes[i].job): Ability[] =>
  isPromoted(g, i) ? [...jobOf(job).abilities, ...jobOf(job).adv.abilities] : jobOf(job).abilities;
export const learnedAbilities = (g: Game, i: number, job = g.heroes[i].job): Ability[] =>
  jobAbilities(g, i, job).filter(a => a.jl <= jobLevel(g, i, job));
export const nextAbility = (g: Game, i: number, job = g.heroes[i].job): Ability | undefined =>
  jobAbilities(g, i, job).filter(a => a.jl > jobLevel(g, i, job)).sort((x, y) => x.jl - y.jl)[0];
/** Index (0-4) of a hero-level skill in hero i's list (visual level of a mage's 1.0 spell). */
export function skillIndex(g: Game, i: number, s: { name: string }): number {
  const list = skillList(g.heroes[i].job);
  return Math.max(0, list.findIndex(x => x.name === s.name));
}
/** Display title of hero i's job: the grown-up form's name once promoted. */
export const jobTitle = (g: Game, i: number, job = g.heroes[i].job) => isPromoted(g, i) ? jobOf(job).adv.name : jobOf(job).name;

export function canJobLevel(g: Game, i: number) {
  const h = g.heroes[i];
  if (!h) return false;
  const jl = jobLevel(g, i);
  return jl < jobLevelCap(g) && g.xp >= jobLevelCost(h.level, jl);
}

/** Spend XP to raise hero i's current job level. Returns abilities learned, or null if not possible. */
export function jobLevelUp(g: Game, i: number): Ability[] | null {
  if (!canJobLevel(g, i)) return null;
  const h = g.heroes[i];
  const job = jobOf(h.job);
  const jl = jobLevel(g, i);
  const cost = jobLevelCost(h.level, jl);
  g.xp -= cost;
  jobsState(g).levels[i][job.id] = jl + 1;
  trackJob('job_level_up', { hero: i, job: job.id, job_level: jl + 1, cost_xp: cost });
  refreshUnlocks(g);
  return jobAbilities(g, i).filter(a => a.jl === jl + 1);
}

// ---- class change (FF1-style growing up; docs §12) ----------------------------------------------
export interface ClassChangeStatus { done: boolean; eligible: boolean; missing: string[]; trigger: 'quest' | 'renown' | null }

export function classChangeStatus(g: Game): ClassChangeStatus {
  const st = jobsState(g);
  const done = st.promoted.every(Boolean);
  const missing: string[] = [];
  if (g.renown < CLASS_CHANGE.renown) missing.push(`Renown ${CLASS_CHANGE.renown}`);
  const low = g.heroes.filter(h => h.level < CLASS_CHANGE.heroLevel).length;
  if (low) missing.push(`every hero Lv ${CLASS_CHANGE.heroLevel}`);
  const quest = st.flags.includes(CLASS_CHANGE.quest);
  const trigger = quest ? 'quest' : g.renown >= CLASS_CHANGE.questOrRenown ? 'renown' : null;
  if (!trigger) missing.push(`the trial “${CLASS_CHANGE.questTitle}” (or Renown ${CLASS_CHANGE.questOrRenown})`);
  return { done, eligible: !done && missing.length === 0, missing, trigger };
}

/**
 * Promote every hero that has not grown up yet (permanent). Returns the promoted hero indices
 * (empty if not eligible). `force` is for the quest thread / tests: skips the requirements.
 * Sets the cutscene flag so the UI plays the celebration (also after a restart).
 */
export function classChange(g: Game, force = false): number[] {
  const s = classChangeStatus(g);
  if (s.done || (!force && !s.eligible)) return [];
  const st = jobsState(g);
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (st.promoted[i]) continue;
    st.promoted[i] = true;
    out.push(i);
    const h = g.heroes[i];
    trackJob('class_change', { hero: i, job: jobOf(h.job).id, to_class: jobOf(h.job).adv.name, hero_level: h.level, job_level: jobLevel(g, i), trigger: force ? 'api' : s.trigger ?? 'api' });
  }
  if (out.length) st.cutscene = true;
  return out;
}

/** What a castle sage says (big-world interiorHooks.talk, role 'sage'). Short: it fits a speech bubble. */
export function sageLine(g: Game): string {
  const s = classChangeStatus(g);
  if (s.done) return 'You have grown into true heroes. Change jobs here whenever you wish.';
  if (s.eligible) return 'The dragon king has seen your courage. Your time to grow has come!';
  const ready = JOBS.filter(j => { const u = jobUnlockStatus(g, j.id); return !u.unlocked && u.ready; });
  if (ready.length) return `I sense ${ready[0].name} awakening in you. Attune it on the Heroes screen.`;
  return `To grow up, you need ${s.missing.join(', ')}. Jobs can be changed here.`;
}

// ---- job change ------------------------------------------------------------------------------
export const TOWN_RANGE_TILES = 80;

export interface Where { inTown?: boolean; pos?: V3 }

/** Record a town/port arrival (call from the world's town_arrived / port_arrived events). */
export function noteTown(g: Game, town: { id: string; name: string }, p: V3) {
  jobsState(g).lastTown = { id: town.id, name: town.name, p: [p[0], p[1], p[2]] };
}

/** Where job changes are allowed: in a town, near the last town visited, or before the first fight. */
export function jobChangeAllowed(g: Game, where: Where = {}): { ok: boolean; reason: string; town: string } {
  const t = jobsState(g).lastTown;
  if (where.inTown) return { ok: true, reason: '', town: t?.name ?? 'town' };
  if (g.totalKills === 0) return { ok: true, reason: '', town: 'camp' };
  const p = where.pos ?? g.world?.p;
  if (t && p && angle(t.p, p) * RADIUS <= TOWN_RANGE_TILES) return { ok: true, reason: '', town: t.name };
  return { ok: false, reason: t ? `Return to ${t.name} or visit any town to change jobs.` : 'Visit a town to change jobs.', town: '' };
}

/**
 * Change hero i to job `id`. Keeps the party at exactly four heroes, the hero's level and the
 * job levels of every job. Fails (returns a reason) when locked, away from towns, or unchanged.
 */
export function changeJob(g: Game, i: number, id: JobId, where: Where = {}): { ok: boolean; reason: string } {
  if (!Number.isInteger(i) || i < 0 || i >= g.heroes.length) return { ok: false, reason: 'No such hero.' };
  const st = jobsState(g);
  if (!st.unlocked.includes(id)) return { ok: false, reason: `${JOBS[JOB_INDEX[id]].name} is still locked.` };
  const h = g.heroes[i];
  const from = jobOf(h.job);
  if (from.id === id) return { ok: false, reason: 'Already that job.' };
  const at = jobChangeAllowed(g, where);
  if (!at.ok) return { ok: false, reason: at.reason };
  h.job = JOB_INDEX[id];
  st.levels[i][id] ??= 1;
  st.levels[i][from.id] ??= 1;
  if (g.heroes.length !== 4) throw new Error('party must stay at four heroes');
  trackJob('job_change', { hero: i, from_job: from.id, to_job: id, job_level: jobLevel(g, i), hero_level: h.level, town: at.town });
  return { ok: true, reason: '' };
}

/** Short class-change chip text: what is still missing, most important first. */
export function classChangeChip(g: Game): string | null {
  const cc = classChangeStatus(g);
  if (cc.done) return null;
  if (cc.eligible) return 'Class change: ready!';
  if (!cc.trigger) return `Class change: ${CLASS_CHANGE.questTitle} or Renown ${CLASS_CHANGE.questOrRenown}`;
  return `Class change: needs ${cc.missing[0]}`;
}
