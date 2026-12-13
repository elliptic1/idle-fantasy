// Job milestones (2026-12-10, Todd: "So it says level up and job level up with the same experience.
// Just keep level up and the job happens at certain levels."). One XP pool, one level per hero; each
// job teaches its abilities at set hero levels; switching jobs gives the new job's abilities up to the
// hero's level at once and never loses what was learned; v1 job-level saves keep every ability.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as E from '../src/economy';
import { ADV_LEVELS, CLASS_CHANGE, JOB_INDEX, JOB_TIER_LEVEL, JOBS, jobOf, type JobId } from '../src/jobs/data';
import { JOBS_STATE_VERSION, jobRank, jobsState, sanitizeJobsState } from '../src/jobs/state';
import {
  abilityLadder, afterLevelUp, changeJob, classChange, jobUnlockStatus, learnedAbilities, milestoneText,
  nextAbility, refreshUnlocks, upcomingAbilities,
} from '../src/jobs/progression';
import { levelUpDetail } from '../src/ui/levelToast';

const fresh = () => { const g = E.newGame(0, 42); g.totalKills = 0; return g; };
const ids = (xs: { id: string }[]) => xs.map(a => a.id);
const levelTo = (g: E.Game, i: number, lv: number) => { g.renown = Math.max(g.renown, 10); E.earnXp(g, 1e12); while (g.heroes[i].level < lv) assert.ok(E.levelUp(g, i)); };

test('one hero level, no cap (Todd 2026-12-11; was 65); every milestone is well below the antipode\'s Lv ~65 foes', () => {
  assert.ok(E.MAX_HERO_LEVEL >= 999, 'only an engine bound');
  const g = fresh();
  g.renown = 0;
  assert.equal(E.levelCap(g), E.MAX_HERO_LEVEL);
  const top = Math.max(...JOBS.flatMap(j => [...j.abilities, ...j.adv.abilities].map(a => a.lv)));
  assert.equal(top, 45, 'the last job ability comes at Lv 45');
});

test('milestone table: base Lv 1/5/10/20/30, class change Lv 25/35/45 (25/35 for two), at most 10 levels apart, all under the cap', () => {
  assert.deepEqual([1, 2, 4, 6, 8].map(t => JOB_TIER_LEVEL[t]), [1, 5, 10, 20, 30]);
  assert.deepEqual(ADV_LEVELS[3], [25, 35, 45]);
  assert.deepEqual(ADV_LEVELS[2], [25, 35]);
  for (const j of JOBS) {
    for (const a of j.abilities) assert.equal(a.lv, JOB_TIER_LEVEL[a.tier], `${j.id} ${a.id}`);
    for (const a of j.adv.abilities) {
      assert.ok(a.lv >= CLASS_CHANGE.heroLevel, 'class-change abilities come after the class change level');
    }
    assert.deepEqual(j.adv.abilities.map(a => a.lv), ADV_LEVELS[j.adv.abilities.length], `${j.id} class-change levels`);
    const lvs = [...new Set([...j.abilities, ...j.adv.abilities].map(a => a.lv))].sort((x, y) => x - y);
    assert.equal(lvs[0], 1, `${j.id} teaches something at Lv 1`);
    for (let k = 1; k < lvs.length; k++) assert.ok(lvs[k] - lvs[k - 1] <= 10, `${j.id}: ${lvs[k - 1]} -> ${lvs[k]} is at most 10 levels`);
    assert.ok(lvs[lvs.length - 1] <= E.MAX_HERO_LEVEL);
  }
});

test('levelling up teaches each job ability exactly at its milestone, once', () => {
  const g = fresh(); // Mira, Warrior
  assert.deepEqual(ids(learnedAbilities(g, 0)), ['power_slash']);
  assert.equal(nextAbility(g, 0)!.id, 'sunder');
  const got: string[] = [];
  E.earnXp(g, 1e12);
  for (let lv = 2; lv <= 30; lv++) {
    assert.ok(E.levelUp(g, 0) || g.heroes[0].level >= E.levelCap(g));
    if (g.heroes[0].level < lv) { g.renown += 1; assert.ok(E.levelUp(g, 0)); }
    const fresh = afterLevelUp(g, 0);
    for (const a of fresh) { assert.equal(a.lv, lv, `${a.name} comes at Lv ${a.lv}`); got.push(a.id); }
  }
  assert.deepEqual(got, ['sunder', 'brace', 'twin_cleave', 'last_stand']);
  assert.deepEqual(afterLevelUp(g, 0), [], 'nothing twice');
  assert.equal(nextAbility(g, 0), undefined, 'a Lv 30 Warrior knows every base ability');
  assert.deepEqual(ids(learnedAbilities(g, 0)), ids(jobOf(0).abilities));
});

test('the Heroes / Job screens list upcoming unlocks by level ("Lv 10: Brace")', () => {
  const g = fresh();
  g.heroes[0].level = 7;
  assert.deepEqual(upcomingAbilities(g, 0).map(milestoneText), ['Lv 10: Brace', 'Lv 20: Twin Cleave', 'Lv 30: Last Stand']);
  // Another job's ladder for the same hero (the job picker): what it gives at once, and what is next.
  const monk = JOB_INDEX.monk;
  assert.deepEqual(ids(learnedAbilities(g, 0, monk)), ['twin_fist', 'inner_calm']);
  assert.deepEqual(upcomingAbilities(g, 0, monk).map(milestoneText), ['Lv 10: Rising Palm', 'Lv 20: Hundred Blows']);
  const ladder = abilityLadder(g, 0);
  assert.deepEqual(ladder.map(x => [x.ability.lv, x.have, x.adv]), [[1, true, false], [5, true, false], [10, false, false], [20, false, false], [25, false, true], [30, false, false], [35, false, true]]);
});

test('job switching: the new job\'s abilities up to the hero\'s level come at once; nothing earned is lost', () => {
  const g = fresh();
  levelTo(g, 0, 12); // Warrior: Power Slash, Sunder, Brace
  afterLevelUp(g, 0);
  assert.ok(changeJob(g, 0, 'monk').ok);
  assert.deepEqual(ids(learnedAbilities(g, 0)), ['twin_fist', 'inner_calm', 'rising_palm'], 'a Lv 12 Monk at once');
  const st = jobsState(g);
  for (const id of ['power_slash', 'sunder', 'brace', 'twin_fist', 'inner_calm', 'rising_palm']) assert.ok(st.earned[0].includes(id), `${id} on the record`);
  // Level as a Monk, then back to Warrior: the Warrior keeps all it had and gains what Lv 21 brings.
  levelTo(g, 0, 21);
  assert.deepEqual(ids(afterLevelUp(g, 0)), ['hundred_blows']);
  assert.ok(changeJob(g, 0, 'warrior').ok);
  assert.deepEqual(ids(learnedAbilities(g, 0)), ['power_slash', 'sunder', 'brace', 'twin_cleave']);
  assert.ok(st.earned[0].includes('hundred_blows'), 'monk abilities stay on the record');
  const before = st.earned[0].length;
  assert.ok(changeJob(g, 0, 'thief').ok);
  assert.ok(st.earned[0].length >= before, 'the record never shrinks');
  // Unlock prerequisites use the best level held in a job, kept after a change.
  g.renown = 2;
  refreshUnlocks(g);
  assert.ok(jobUnlockStatus(g, 'knight').unlocked, 'a Warrior at Lv 5 (and renown 2) unlocks the Knight');
});

test('class change: grown-up abilities from Lv 25 on, only once promoted; switching jobs gives them too', () => {
  const g = fresh();
  g.renown = 10;
  g.heroes.forEach((_, i) => levelTo(g, i, 30));
  const adv = jobOf(0).adv.abilities;
  assert.ok(!learnedAbilities(g, 0).some(a => adv.includes(a)), 'not before the class change');
  assert.deepEqual(classChange(g, true), [0, 1, 2, 3]);
  assert.ok(learnedAbilities(g, 0).some(a => a.id === adv[0].id), 'Lv 25 one at once (hero is 30)');
  assert.ok(!learnedAbilities(g, 0).some(a => a.id === adv[1].id), 'Lv 35 one later');
  levelTo(g, 0, 35);
  assert.deepEqual(ids(afterLevelUp(g, 0)), [adv[1].id]);
  // A grown-up Lv 45 hero becoming a White Mage gets White Wizard abilities up to 45 at once.
  levelTo(g, 0, 45);
  assert.ok(changeJob(g, 0, 'whitemage').ok);
  assert.deepEqual(ids(learnedAbilities(g, 0).filter(a => jobOf(JOB_INDEX.whitemage).adv.abilities.includes(a))), ['full_mend', 'rebirth', 'holy_lance']);
});

// ---- save migration (jobs state v1 -> v2) ----------------------------------------------------------
function v1Save(levels: Partial<Record<JobId, number>>[], heroLevels: number[], promoted = [false, false, false, false]) {
  const g = E.newGame(0, 99);
  g.renown = 4;
  g.heroes.forEach((h, i) => { h.level = heroLevels[i]; });
  g.modules = { ...g.modules, jobs: { version: 1, unlocked: ['warrior', 'thief', 'blackmage', 'whitemage', 'monk', 'knight'], levels, flags: ['quest:a'], attuned: 2, lastTown: null, promoted, cutscene: false } };
  return g;
}
/** The v1 attack formula: +3% per job level above 1. */
const v1Attack = (g: E.Game, i: number, jl: number) => E.attack(g, i) / (1 + 0.03 * (jobRank(g, i) - 1)) * (1 + 0.03 * (jl - 1));

test('migration v1 -> v2: every ability already earned is kept, levels untouched, job XP dropped', () => {
  // Mira bought Warrior JL 8 at hero Lv 10 (Last Stand is a Lv 30 milestone now); Alden had Monk JL 4
  // but is a Thief now; Tavi a White Mage JL 2; Iona never bought a job level.
  const g = v1Save([{ warrior: 8 }, { thief: 2, monk: 4 }, { whitemage: 2 }, {}], [10, 9, 3, 7]);
  const raw = JSON.stringify(g);
  const old = JSON.parse(raw);
  const loaded = E.readSave(raw, 1);
  const st = jobsState(loaded);
  assert.equal(st.version, JOBS_STATE_VERSION);
  assert.equal(JOBS_STATE_VERSION, 2, 'jobs state version bumped');
  assert.equal('levels' in st, false, 'job levels are gone');
  assert.deepEqual(loaded.heroes.map(h => h.level), [10, 9, 3, 7], 'no hero loses levels');
  assert.equal(loaded.xp, old.xp, 'the shared XP pool is untouched');
  assert.deepEqual(ids(learnedAbilities(loaded, 0)), ids(jobOf(0).abilities), 'Mira keeps all five Warrior abilities at Lv 10');
  assert.deepEqual(ids(learnedAbilities(loaded, 1)), ['pilfer', 'slip_away', 'backstab'], 'Thief JL 2 -> Backstab kept');
  assert.deepEqual(ids(learnedAbilities(loaded, 1, JOB_INDEX.monk)), ['twin_fist', 'inner_calm', 'rising_palm'], 'Monk JL 4 kept for a later switch');
  assert.deepEqual(ids(learnedAbilities(loaded, 2)), ['mend', 'revive'], 'Tavi keeps Revive at Lv 3');
  assert.deepEqual(ids(learnedAbilities(loaded, 3)), ['ember', 'frost'], 'Iona gets what Lv 7 teaches');
  // Everything else is kept.
  assert.deepEqual(st.unlocked, old.modules.jobs.unlocked.sort((a: JobId, b: JobId) => JOB_INDEX[a] - JOB_INDEX[b]));
  assert.deepEqual(st.flags, ['quest:a']);
  assert.equal(st.attuned, 2);
  // Prerequisites met with job levels stay met (Ninja: Thief JL 4 + Monk JL 4 -> a Monk at Lv 10).
  assert.ok(jobUnlockStatus(loaded, 'ninja').missing.every(m => !m.includes('Monk')), 'Monk JL 4 counts as a Monk at Lv 10');
  // Attack keeps the bought job-level bonus.
  assert.ok(Math.abs(E.attack(loaded, 0) - v1Attack(loaded, 0, 8)) < 1e-9);
  // Switching to the Monk and back loses nothing.
  loaded.totalKills = 0;
  assert.ok(changeJob(loaded, 0, 'monk').ok && changeJob(loaded, 0, 'warrior').ok);
  assert.deepEqual(ids(learnedAbilities(loaded, 0)), ids(jobOf(0).abilities));
  // Round trip: a v2 save reads back identically.
  const again = E.readSave(JSON.stringify(loaded), 1);
  assert.deepEqual(again.modules!.jobs, loaded.modules!.jobs);
});

test('migration v1 -> v2: a promoted hero keeps its class-change abilities; corrupt levels are ignored', () => {
  const g = v1Save([{ warrior: 5 }, { thief: 99 }, 'x' as any, { nope: 3 } as any], [26, 26, 26, 26], [true, true, true, true]);
  const st = sanitizeJobsState(g.modules!.jobs, g);
  const adv = jobOf(0).adv.abilities;
  assert.ok(st.earned[0].includes(adv[0].id) && st.earned[0].includes(adv[1].id), 'Champion JL 5 abilities kept');
  assert.ok(!st.earned[1].includes('blade_storm'), 'out-of-range job level is ignored');
  assert.deepEqual(Object.keys(st.best[3]), ['blackmage']);
});

test('migration from a pre-jobs (v3) save: abilities follow the hero level', () => {
  const v3 = { ...E.newGame(5, 7), version: 3, renown: 3, level: 3, heroes: [{ job: 0, level: 22 }, { job: 1, level: 4 }, { job: 2, level: 1 }, { job: 3, level: 10 }] };
  const g = E.readSave(JSON.stringify(v3), 5);
  assert.equal(jobsState(g).version, JOBS_STATE_VERSION);
  assert.deepEqual([0, 1, 2, 3].map(i => learnedAbilities(g, i).length), [4, 1, 2, 3]);
});

// ---- the one "Level up!" toast -----------------------------------------------------------------------
test('toast: one "Level up!" with a "New ability: X" line per milestone', () => {
  assert.equal(levelUpDetail([{ who: 'Mira', level: 4, abilities: [] }]), 'Mira is now Lv 4.');
  assert.equal(levelUpDetail([{ who: 'Mira', level: 5, abilities: ['Sunder'] }]), 'Mira is now Lv 5.\nNew ability: Sunder');
  assert.equal(levelUpDetail([{ who: 'Mira', level: 3, abilities: [], spell: 'Fire' }]), 'Mira is now Lv 3.\nNew spell: Fire');
  assert.equal(
    levelUpDetail([{ who: 'Mira', level: 10, abilities: ['Brace'] }, { who: 'Iona', level: 6, abilities: [] }]),
    'Mira Lv 10 · Iona Lv 6\nNew ability: Brace (Mira)',
  );
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /title: 'Level up!'/);
  assert.doesNotMatch(main, /learned \$\{learned\.name\}!/, 'no separate "learned" toast');
});

test('no job-level UI is left: no "Job level", "JL", job level cap or job-level buttons', () => {
  const files = ['src/main.ts', 'src/afford.ts', ...readdirSync(new URL('../src/ui', import.meta.url)).map(f => `src/ui/${f}`), ...readdirSync(new URL('../src/jobs', import.meta.url)).filter(f => f.endsWith('.ts')).map(f => `src/jobs/${f}`)];
  for (const f of files.filter(f => f.endsWith('.ts'))) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const code = src.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n');
    assert.doesNotMatch(code, /Job level|job level|JL \$\{|`JL|'JL|Job Lv|jobLevelUp|canJobLevel|jobLevelCap|jobLevelCost|raiseJob|jobBtn|jl-\$\{/, `${f} still has job-level UI or logic`);
  }
});
