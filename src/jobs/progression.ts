// Job unlocks, job milestones and job changes (docs/jobs-design.md §1, §3, §4). There are no job
// levels (2026-12-10, Todd: "Just keep level up and the job happens at certain levels"): a job's
// abilities come at fixed hero levels (data.ts JOB_TIER_LEVEL). Attuning costs Star Shards.
import { milestoneFoeLevel } from '../bigworld/gen';
import { skillList, type Game } from '../economy';
import { angle, RADIUS, type V3 } from '../bigworld/sphere';
import { CLASS_CHANGE, JOB_INDEX, JOBS, jobOf, toJobId, type Ability, type JobId } from './data';
import { bestJobLevel, isPromoted, jobsState, syncMilestones } from './state';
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
  for (const [req, lv] of u.jobs ?? []) if (bestJobLevel(g, req) < lv) missing.push(`a ${JOBS[JOB_INDEX[req]].name} at Lv ${lv}`);
  if (u.renown !== undefined && g.renown < u.renown) missing.push(`beat a Lv ${milestoneFoeLevel(u.renown)} foe`);
  if (u.quest && !st.flags.includes(u.quest) && !(u.questOrRenown !== undefined && g.renown >= u.questOrRenown)) {
    missing.push(u.questOrRenown !== undefined ? `Quest “${u.questTitle ?? u.quest}” or beat a Lv ${milestoneFoeLevel(u.questOrRenown)} foe` : `Quest “${u.questTitle ?? u.quest}”`);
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
  syncMilestones(g);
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

// ---- job milestones --------------------------------------------------------------------------
/** Every ability of a job for hero i, in unlock order: the base list plus, once promoted, the grown-up form's. */
export const jobAbilities = (g: Game, i: number, job = g.heroes[i].job): Ability[] =>
  (isPromoted(g, i) ? [...jobOf(job).abilities, ...jobOf(job).adv.abilities] : jobOf(job).abilities);
/**
 * Abilities hero i uses in a job: those whose milestone level it has reached, plus any it earned
 * before (a v1 save's bought job levels; never lost). Switching jobs gives the new job's abilities
 * up to the hero's level at once.
 */
export const learnedAbilities = (g: Game, i: number, job = g.heroes[i].job): Ability[] => {
  const lv = g.heroes[i].level, earned = jobsState(g).earned[i] ?? [];
  return jobAbilities(g, i, job).filter(a => a.lv <= lv || earned.includes(a.id));
};
/** Abilities still to come in a job, in level order (the "Lv 15: Inferno" lists). */
export const upcomingAbilities = (g: Game, i: number, job = g.heroes[i].job): Ability[] => {
  const known = new Set(learnedAbilities(g, i, job).map(a => a.id));
  return jobAbilities(g, i, job).filter(a => !known.has(a.id)).sort((x, y) => x.lv - y.lv);
};
export const nextAbility = (g: Game, i: number, job = g.heroes[i].job): Ability | undefined => upcomingAbilities(g, i, job)[0];
/**
 * A job's whole milestone ladder for hero i: base abilities, then (marked) the class-change ones,
 * each with its level and whether the hero has it. For the Hero sheet and the job picker.
 */
export function abilityLadder(g: Game, i: number, job = g.heroes[i].job): { ability: Ability; adv: boolean; have: boolean }[] {
  const known = new Set(learnedAbilities(g, i, job).map(a => a.id));
  const j = jobOf(job);
  return [...j.abilities.map(a => ({ ability: a, adv: false })), ...j.adv.abilities.map(a => ({ ability: a, adv: true }))]
    .map(x => ({ ...x, have: known.has(x.ability.id) }))
    .sort((x, y) => x.ability.lv - y.ability.lv || Number(x.adv) - Number(y.adv));
}
/** "Lv 15: Inferno" */
export const milestoneText = (a: Ability) => `Lv ${a.lv}: ${a.name}`;
/** Index (0-4) of a hero-level skill in hero i's list (visual level of a mage's 1.0 spell). */
export function skillIndex(g: Game, i: number, s: { name: string }): number {
  const list = skillList(g.heroes[i].job);
  return Math.max(0, list.findIndex(x => x.name === s.name));
}
/** Display title of hero i's job: the grown-up form's name once promoted. */
export const jobTitle = (g: Game, i: number, job = g.heroes[i].job) => isPromoted(g, i) ? jobOf(job).adv.name : jobOf(job).name;

/**
 * Call after hero i gained levels: records them and returns the job abilities that are new to the
 * hero (for the "Level up!" toast's "New ability: X" line).
 */
export function afterLevelUp(g: Game, i: number): Ability[] {
  const got = syncMilestones(g, i);
  for (const a of got) trackJob('job_ability', { hero: i, job: jobOf(g.heroes[i].job).id, ability: a.id, hero_level: g.heroes[i].level });
  refreshUnlocks(g);
  return got;
}

// ---- class change (FF1-style growing up; docs §12) ----------------------------------------------
export interface ClassChangeStatus { done: boolean; eligible: boolean; missing: string[]; trigger: 'quest' | 'renown' | null }

export function classChangeStatus(g: Game): ClassChangeStatus {
  const st = jobsState(g);
  const done = st.promoted.every(Boolean);
  const missing: string[] = [];
  if (g.renown < CLASS_CHANGE.renown) missing.push(`beat a Lv ${milestoneFoeLevel(CLASS_CHANGE.renown)} foe`);
  const low = g.heroes.filter(h => h.level < CLASS_CHANGE.heroLevel).length;
  if (low) missing.push(`every hero Lv ${CLASS_CHANGE.heroLevel}`);
  const quest = st.flags.includes(CLASS_CHANGE.quest);
  const trigger = quest ? 'quest' : g.renown >= CLASS_CHANGE.questOrRenown ? 'renown' : null;
  if (!trigger) missing.push(`the trial “${CLASS_CHANGE.questTitle}” (or beat a Lv ${milestoneFoeLevel(CLASS_CHANGE.questOrRenown)} foe)`);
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
    trackJob('class_change', { hero: i, job: jobOf(h.job).id, to_class: jobOf(h.job).adv.name, hero_level: h.level, trigger: force ? 'api' : s.trigger ?? 'api' });
  }
  if (out.length) { st.cutscene = true; syncMilestones(g); }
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
 * Change hero i to job `id`. Keeps the party at exactly four heroes and the hero's level; the new
 * job's abilities up to that level come at once, and nothing learned in other jobs is lost.
 * Fails (returns a reason) when locked, away from towns, or unchanged.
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
  syncMilestones(g, i);
  h.job = JOB_INDEX[id];
  syncMilestones(g, i);
  if (g.heroes.length !== 4) throw new Error('party must stay at four heroes');
  trackJob('job_change', { hero: i, from_job: from.id, to_job: id, hero_level: h.level, town: at.town });
  return { ok: true, reason: '' };
}

/** Short class-change chip text: what is still missing, most important first. */
export function classChangeChip(g: Game): string | null {
  const cc = classChangeStatus(g);
  if (cc.done) return null;
  if (cc.eligible) return 'Class change: ready!';
  if (!cc.trigger) return `Class change: ${CLASS_CHANGE.questTitle} or a Lv ${milestoneFoeLevel(CLASS_CHANGE.questOrRenown)} win`;
  return `Class change: needs ${cc.missing[0]}`;
}
