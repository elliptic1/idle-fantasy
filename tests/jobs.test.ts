import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { SPELLS } from '../src/content';
import { TYPES } from '../src/sprite-forge.js';
// Monster families from art.ts ARCHETYPES (art.ts needs a DOM, so the names are listed here).
const ARCHETYPES_FOR_TESTS = ['Slime', 'Beetle', 'Wisp', 'Wolf', 'Mushroom', 'Bat', 'Serpent', 'Crab', 'Imp', 'Golem', 'Treant', 'Crystal', 'Moth', 'Scorpion', 'Boar', 'Drake'];
import {
  JOB_IDS, JOB_INDEX, JOB_TIER_MAX, JOB_QUEST_FLAGS, JOBS, NEW_PARTY, STARTING_JOBS, jobOf, type JobId,
} from '../src/jobs/data';
import { bestJobLevel, jobsState, sanitizeJobsState } from '../src/jobs/state';
import {
  afterLevelUp, changeJob, grantJobUnlock, jobCatalog, jobChangeAllowed, learnedAbilities,
  jobUnlockStatus, noteTown, refreshUnlocks, setJobFlag, shardsAvailable,
} from '../src/jobs/progression';
import { migrateV3toV4 } from '../src/jobs/migrate';
import { setJobsAnalytics } from '../src/jobs/analytics';
import { chooseAction, type BattleSnapshot } from '../src/jobs/ai';
import { JobBattle, foeThreat } from '../src/jobs/battle';
import { weaknessOf, WEAKNESS_FAMILIES } from '../src/jobs/weakness';

const ELEMENTS = ['fire', 'ice', 'storm', 'holy', 'shadow', 'earth', 'slash'];
const fresh = () => E.newGame(0, 42);
const id = (j: JobId) => JOB_INDEX[j];

// ---- data -----------------------------------------------------------------------------------
test('job data: 21 valid jobs, 0-3 keep their 1.0 meaning and numbers (Thief hits a little harder since 2026-12-27)', () => {
  assert.equal(JOBS.length, 21);
  assert.equal(new Set(JOB_IDS).size, JOBS.length);
  assert.deepEqual(JOBS.slice(0, 4).map(j => j.id), ['warrior', 'knight', 'thief', 'blackmage']);
  assert.deepEqual(JOBS.slice(0, 4).map(j => j.atk), [[6, 2.4], [5, 2.1], [4.5, 2.15], [5.5, 2.3]]);
  assert.deepEqual(JOBS.slice(0, 4).map(j => j.perkKind), [0, 1, 2, 3]);
  assert.deepEqual(JOBS.slice(0, 4).map(j => j.spd), [1, 1, 1, 1]);
  assert.deepEqual(JOBS.slice(0, 4).map(j => [j.weapon, j.armor]), [['sword', 'armor'], ['spear', 'shield'], ['dagger', 'helmet'], ['staff', 'armor']]);
  for (const name of ['Warrior', 'White Mage', 'Black Mage', 'Red Mage', 'Thief', 'Paladin', 'Monk', 'Knight', 'Ranger', 'Dragoon', 'Summoner', 'Bard', 'Ninja', 'Samurai', 'Dark Knight', 'Time Mage', 'Blue Mage', 'Geomancer', 'Dancer', 'Berserker', 'Sage']) {
    assert.ok(JOBS.some(j => j.name === name), name);
  }
  assert.deepEqual([...STARTING_JOBS].sort(), ['blackmage', 'monk', 'thief', 'warrior', 'whitemage']);
  const abilityIds = new Set<string>();
  const colors = new Set<string>();
  for (const j of JOBS) {
    assert.ok(j.abilities.length >= 3 && j.abilities.length <= 8, `${j.id} has 3-8 abilities`);
    assert.ok(j.abilities.some(a => a.tier === 1 && a.lv === 1), `${j.id} learns something at Lv 1`);
    for (let k = 1; k < j.abilities.length; k++) assert.ok(j.abilities[k].lv >= j.abilities[k - 1].lv, `${j.id} abilities sorted by level`);
    for (const a of j.abilities) {
      assert.ok(!abilityIds.has(a.id), `unique ability id ${a.id}`);
      abilityIds.add(a.id);
      assert.ok(a.tier >= 1 && a.tier <= JOB_TIER_MAX && a.lv >= 1 && a.lv <= E.MAX_HERO_LEVEL && a.power > 0 && a.cd >= 1, a.id);
      if (a.element) assert.ok(ELEMENTS.includes(a.element), a.id);
      assert.ok(j.ai.includes(a.kind), `${j.id}: the AI uses ${a.kind} (${a.id})`);
    }
    for (const rule of j.ai) assert.ok([...j.abilities, ...j.adv.abilities].some(a => a.kind === rule), `${j.id}: rule ${rule} has an ability`);
    assert.ok((TYPES as string[]).includes(j.weapon) && ['armor', 'shield', 'helmet'].includes(j.armor), j.id);
    assert.ok(/^#[0-9a-f]{6}$/i.test(j.color) && /^#[0-9a-f]{6}$/i.test(j.look.main), j.id);
    colors.add(j.color);
    const skills = E.skillList(id(j.id));
    assert.equal(skills.length, 5, `${j.id} hero-level skills`);
    if (id(j.id) < 4) assert.equal(skills, SPELLS[id(j.id)]);
    for (const s of skills) assert.ok(ELEMENTS.includes(s.element));
    assert.ok(j.starting || j.unlock, `${j.id} is starting or unlockable`);
  }
  assert.equal(colors.size, JOBS.length, 'every job has its own colour');
});

test('job data: unlock prerequisites are acyclic and every job is reachable', () => {
  const order: JobId[] = [...STARTING_JOBS];
  for (let pass = 0; pass < JOBS.length; pass++) {
    for (const j of JOBS) if (!order.includes(j.id) && (j.unlock?.jobs ?? []).every(([r]) => order.includes(r))) order.push(j.id);
  }
  assert.equal(order.length, JOBS.length, `unreachable: ${JOB_IDS.filter(x => !order.includes(x))}`);
  for (const j of JOBS) for (const [, lv] of j.unlock?.jobs ?? []) assert.ok(lv >= 1 && lv <= E.MAX_HERO_LEVEL, `${j.id} prerequisite is a hero level`);
  for (const q of JOB_QUEST_FLAGS) {
    assert.ok(q.flag.startsWith('quest:'));
    assert.ok(JOBS[id(q.job)].unlock?.questOrRenown !== undefined, `${q.job} has a renown alternative`);
  }
});

// ---- unlocks ----------------------------------------------------------------------------------
test('unlocks: prerequisites, renown, quest flag or renown, shard spending, quest API', () => {
  const g = fresh();
  const st = jobsState(g);
  assert.deepEqual(st.unlocked, ['warrior', 'thief', 'blackmage', 'whitemage', 'monk']);
  assert.deepEqual(jobUnlockStatus(g, 'paladin').missing, ['a Warrior at Lv 10', 'a White Mage at Lv 10', 'beat a Lv 15 foe']);

  // Knight: a Warrior at Lv 5 + Renown 2 (free) unlocks on refresh.
  g.heroes[0].level = 5;
  assert.deepEqual(refreshUnlocks(g), []);
  g.renown = 2;
  assert.deepEqual(refreshUnlocks(g), ['knight']);

  // Red Mage: needs both mage levels, then 1 shard, spent as soon as there is one.
  g.heroes[2].level = 8; g.heroes[3].level = 8;
  const red = jobUnlockStatus(g, 'redmage');
  assert.equal(red.ready, true); assert.equal(red.shards, 1); assert.equal(red.unlocked, false);
  assert.ok(!refreshUnlocks(g).includes('redmage'), 'no shards yet');
  g.world = { p: [0, 0, 1], f: [1, 0, 0], shards: 3 } as any;
  assert.equal(shardsAvailable(g), 3);
  assert.ok(refreshUnlocks(g).includes('redmage'));
  assert.ok(st.unlocked.includes('redmage'));

  // Bard: quest flag OR renown 5.
  assert.equal(jobUnlockStatus(g, 'bard').unlocked, false);
  setJobFlag(g, 'quest:lost_verse');
  assert.ok(!st.unlocked.includes('bard'), 'left for refreshUnlocks to report');
  assert.deepEqual(refreshUnlocks(g), ['bard']);
  // Geomancer: a Monk at Lv 5 + (quest or Renown 5). Thief Alden was a Lv 5 Monk once (kept in `best`).
  st.best[1].monk = 5;
  assert.equal(jobUnlockStatus(g, 'geomancer').ready, false);
  g.renown = 5;
  assert.ok(refreshUnlocks(g).includes('geomancer'));

  // Quest API grants directly.
  assert.equal(grantJobUnlock(g, 'sage'), true);
  assert.equal(grantJobUnlock(g, 'sage'), false);
  assert.ok(jobUnlockStatus(g, 'sage').unlocked);
});

// Warrior and both mages high enough for Red Mage (1), Time Mage aside, Summoner (3) and Samurai (3).
function shardParty(shards: number) {
  const g = fresh();
  g.heroes[0].level = 15; g.heroes[3].level = 10; g.heroes[2].level = 8;
  jobsState(g).best[1].monk = 8;
  g.world = { p: [0, 0, 1], f: [1, 0, 0], shards } as any;
  return g;
}

test('shard jobs unlock on their own: cheapest first, never overspent or spent twice', () => {
  const events: any[] = [];
  setJobsAnalytics((name, params) => events.push([name, params]));
  try {
    const none = shardParty(0);
    assert.deepEqual(refreshUnlocks(none), []);
    assert.equal(jobsState(none).attuned, 0);
    // 5 shards: Red Mage (1), then Summoner (3, before Samurai by JOBS order); Samurai waits.
    const g = shardParty(5);
    assert.deepEqual(refreshUnlocks(g), ['redmage', 'summoner']);
    assert.equal(jobsState(g).attuned, 4);
    assert.equal(shardsAvailable(g), 1);
    assert.equal(g.world!.shards, 5, 'shards keep their reward bonus');
    assert.deepEqual(events.filter(e => e[0] === 'job_unlock').map(e => e[1].source), ['attune', 'attune']);
    assert.deepEqual(refreshUnlocks(g), []);
    assert.equal(jobsState(g).attuned, 4);
    g.world!.shards = 7;
    assert.deepEqual(refreshUnlocks(g), ['samurai']);
    assert.equal(shardsAvailable(g), 0);
  } finally { setJobsAnalytics(() => {}); }
});

test('level-ups and quest grants leave unlocks for refreshUnlocks to report', () => {
  const g = shardParty(1);
  afterLevelUp(g, 0);
  assert.ok(!jobsState(g).unlocked.includes('redmage'));
  grantJobUnlock(g, 'sage');
  assert.equal(jobsState(g).attuned, 0);
  assert.deepEqual(refreshUnlocks(g), ['redmage']);
});

test('all-jobs list covers every job, its needs and every ability', () => {
  const g = shardParty(0);
  const list = jobCatalog(g);
  assert.deepEqual(list.map(x => x.id), [...JOB_IDS]);
  for (const x of list) {
    const def = jobOf(JOB_INDEX[x.id]);
    assert.deepEqual([...x.abilities, ...x.adv.abilities], [...def.abilities, ...def.adv.abilities]);
    assert.equal(x.adv.name, def.adv.name);
    assert.deepEqual(x.spells, E.skillList(JOB_INDEX[x.id]));
    if (def.unlock?.shards) assert.match(x.requires, /Star Shard/);
    assert.equal(x.requires === 'Starting job', !!def.starting);
  }
  assert.equal(list[id('warrior')].status, 'Unlocked');
  assert.equal(list[id('redmage')].status, 'Needs 1 more Star Shard');
  assert.equal(list[id('summoner')].status, 'Needs 3 more Star Shards');
  assert.equal(list[id('paladin')].status, 'Locked');
  assert.match(list[id('paladin')].requires, /^To unlock: a Warrior at Lv 10, a White Mage at Lv 10, beat a Lv \d+ foe$/);
});

// ---- migration --------------------------------------------------------------------------------
test('migration: v3 saves become v4 with jobs kept, unlocked and levelled; IAP untouched', () => {
  const v3 = {
    ...E.newGame(5, 7), version: 3, renown: 3, level: 3, xp: 1234,
    heroes: [{ job: 0, level: 31 }, { job: 1, level: 30 }, { job: 2, level: 5 }, { job: 3, level: 60 }],
    iap: { granted: ['tok-1'], owned: ['com.tbse.idlefantasy.bundle.starter'] },
    modules: { quests: { version: 2, x: 1 } },
  };
  const raw = JSON.stringify(v3);
  const g = E.readSave(raw, 5);
  assert.equal(g.version, 4);
  assert.deepEqual(g.heroes.map(h => jobOf(h.job).name), ['Warrior', 'Knight', 'Thief', 'Black Mage']);
  assert.deepEqual(g.heroes.map(h => h.level), [31, 30, 5, 60]);
  assert.deepEqual(g.iap, v3.iap);
  assert.equal(g.xp, 1234);
  assert.deepEqual(g.modules!.quests, { version: 2, x: 1 }, 'other modules untouched');
  const st = jobsState(g);
  assert.ok(st.unlocked.includes('knight'), 'a 1.0 Knight stays a Knight');
  for (const s of STARTING_JOBS) assert.ok(st.unlocked.includes(s));
  // Job milestones: each hero knows its job's abilities up to its level (Warrior 31: all 5, Knight 30:
  // all 4, Thief 5: Pilfer, Slip Away, Backstab, Black Mage 60: all 8).
  assert.deepEqual([0, 1, 2, 3].map(i => learnedAbilities(g, i).length), [5, 4, 3, 8]);
  // Re-reading a v4 save is stable.
  const again = E.readSave(JSON.stringify(g), 5);
  assert.deepEqual(again.modules!.jobs, g.modules!.jobs);
  assert.deepEqual(again.heroes, g.heroes);
});

test('migration: corrupt jobs block is repaired; bad job index falls back safely', () => {
  const g = fresh();
  g.modules = { jobs: { version: 1, unlocked: ['nope', 'sage', 7], levels: 'x', flags: [1, 'quest:a'], attuned: -3 } };
  const st = sanitizeJobsState(g.modules.jobs, g);
  assert.ok(st.unlocked.includes('sage') && !st.unlocked.includes('nope' as JobId));
  assert.deepEqual(st.best, [{ warrior: 1 }, { thief: 1 }, { whitemage: 1 }, { blackmage: 1 }]);
  assert.deepEqual(st.earned, [['power_slash'], ['pilfer', 'slip_away'], ['mend'], ['ember']]);
  assert.deepEqual(st.flags, ['quest:a']);
  assert.equal(st.attuned, 0);
  const broken = { ...fresh(), heroes: [{ job: 99, level: 1 }, { job: 0, level: 1 }, { job: 0, level: 1 }, { job: 0, level: 1 }] };
  const loaded = E.readSave(JSON.stringify(broken), 1);
  assert.ok(loaded.heroes.every(h => h.job < JOBS.length), 'invalid save -> new game, never a crash');
  assert.deepEqual(migrateV3toV4({ ...fresh(), version: 3, renown: 0 }).version, 4);
});

test('migration: a v4 save with a damaged jobs block loads and stays playable', () => {
  for (const jobs of [{ version: 1, unlocked: [], levels: [null, {}, {}, {}], flags: null, attuned: 0, lastTown: null }, 'x', [1, 2], null]) {
    const g = { ...fresh(), modules: { jobs } };
    const loaded = E.readSave(JSON.stringify(g), 1);
    assert.equal(loaded.version, 4);
    assert.doesNotThrow(() => refreshUnlocks(loaded));
    E.earnXp(loaded, 1e5);
    assert.ok(loaded.heroes[0].level > 1);
    assert.ok(learnedAbilities(loaded, 0).length >= 1);
    assert.equal(changeJob(loaded, 0, 'monk', { inTown: true }).ok, true);
  }
});

test('new game: party of Warrior, Thief, White Mage, Black Mage', () => {
  assert.deepEqual(fresh().heroes.map(h => JOBS[h.job].id), NEW_PARTY);
  assert.deepEqual(NEW_PARTY, ['warrior', 'thief', 'whitemage', 'blackmage']);
});

// ---- job change -------------------------------------------------------------------------------
test('job change: party of 4 kept, town gate, locked refused, abilities follow the hero level, analytics fired', () => {
  const events: [string, any][] = [];
  setJobsAnalytics((name, params) => events.push([name, params]));
  try {
    const g = fresh();
    g.totalKills = 10;
    g.world = { p: [0, 0, 1], f: [1, 0, 0], shards: 0 } as any;
    assert.equal(jobChangeAllowed(g).ok, false);
    assert.equal(changeJob(g, 0, 'monk').ok, false, 'away from towns');
    noteTown(g, { id: 't1', name: 'Mossgate' }, [0, 0, 1]);
    assert.equal(jobChangeAllowed(g).ok, true);
    assert.equal(changeJob(g, 0, 'paladin').ok, false, 'locked');
    g.heroes[0].level = 6;
    assert.equal(changeJob(g, 0, 'monk').ok, true);
    assert.equal(g.heroes.length, 4);
    assert.equal(JOBS[g.heroes[0].job].id, 'monk');
    assert.deepEqual(learnedAbilities(g, 0).map(a => a.id), ['twin_fist', 'inner_calm'], 'a Lv 6 Monk at once');
    assert.equal(changeJob(g, 0, 'warrior', { inTown: true }).ok, true);
    assert.deepEqual(learnedAbilities(g, 0).map(a => a.id), ['power_slash', 'sunder'], 'Warrior abilities back');
    assert.equal(changeJob(g, 9, 'warrior').ok, false);
    // Far from the town: refused again.
    g.world!.p = [1, 0, 0];
    assert.equal(changeJob(g, 1, 'monk').ok, false);
    // Duplicate jobs are fine; the party never grows or shrinks.
    for (let i = 0; i < 4; i++) changeJob(g, i, 'blackmage', { inTown: true });
    assert.equal(g.heroes.length, 4);
    assert.ok(g.heroes.every(h => JOBS[h.job].id === 'blackmage'));
    assert.equal(E.count(g, 3), 4, 'perk counts by category');
    const change = events.find(e => e[0] === 'job_change')!;
    assert.deepEqual(Object.keys(change[1]).sort(), ['from_job', 'hero', 'hero_level', 'to_job', 'town']);
    assert.equal(change[1].town, 'Mossgate');
    // Lv 6 -> 10 as a Black Mage: Stone Spike (Lv 8) and Bolt (Lv 10) are milestones.
    while (g.heroes[0].level < 10) E.earnXp(g, E.levelCost(g.heroes[0].level), 'test', [0]);
    assert.deepEqual(afterLevelUp(g, 0).map(a => a.id), ['stone_spike', 'bolt']);
    assert.ok(events.some(e => e[0] === 'job_ability' && e[1].job === 'blackmage' && e[1].ability === 'bolt' && e[1].hero_level === 10));
  } finally {
    setJobsAnalytics(null);
  }
});

test('gear family: the job decides weapon and armor row types, tiers are kept', () => {
  const g = fresh();
  g.gear[1].tier = 5;
  g.heroes[0].job = id('paladin');
  assert.equal(E.gearType(g, 0), 'sword');
  assert.equal(E.gearType(g, 1), 'shield');
  g.heroes[0].job = id('berserker');
  assert.equal(E.gearType(g, 0), 'axe');
  assert.equal(E.gearType(g, 1), 'armor');
  assert.equal(g.gear[1].tier, 5);
});

// ---- AI ---------------------------------------------------------------------------------------
function snap(job: JobId, over: Partial<BattleSnapshot> = {}, tier = JOB_TIER_MAX): BattleSnapshot {
  return {
    self: 0,
    allies: [0, 1, 2, 3].map(() => ({ hp: 1, down: false, airborne: false })),
    learned: JOBS[id(job)].abilities.filter(a => a.tier <= tier),
    cooldowns: {},
    foe: { hpFrac: 1, boss: false, weak: [], own: 'earth', terrain: 'storm' },
    status: { protect: false, haste: false, slow: false, song: false, cover: false, stolen: false },
    threat: 0.02,
    ...over,
  };
}
const ai = (job: JobId, s: BattleSnapshot) => chooseAction(JOBS[id(job)], s);

test('AI: healers heal under the threshold, raise the fallen, ward against strong foes', () => {
  const low = snap('whitemage', { allies: [{ hp: 1, down: false, airborne: false }, { hp: 0.3, down: false, airborne: false }, { hp: 0.9, down: false, airborne: false }, { hp: 1, down: false, airborne: false }] });
  const heal = ai('whitemage', low);
  assert.equal(heal.rule, 'heal'); assert.equal(heal.target, 1);
  const two = snap('whitemage', { allies: [{ hp: 0.4, down: false, airborne: false }, { hp: 0.3, down: false, airborne: false }, { hp: 0.9, down: false, airborne: false }, { hp: 1, down: false, airborne: false }] });
  assert.equal(ai('whitemage', two).rule, 'healAll');
  assert.equal(ai('whitemage', snap('whitemage', {}, 1)).rule, 'attack', 'nothing to do at Lv 1 -> attack');
  const fallen = snap('whitemage', { allies: [{ hp: 1, down: false, airborne: false }, { hp: 0.2, down: false, airborne: false }, { hp: 0, down: true, airborne: false }, { hp: 1, down: false, airborne: false }] });
  const r = ai('whitemage', fallen);
  assert.equal(r.rule, 'raise'); assert.equal(r.target, 2);
  assert.equal(ai('whitemage', snap('whitemage', { foe: { hpFrac: 1, boss: true, weak: [], own: 'earth', terrain: 'storm' } })).rule, 'protect');
  assert.equal(ai('whitemage', snap('whitemage', { cooldowns: { mend: 1 }, allies: low.allies })).rule, 'magic', 'heal on cooldown');
  assert.equal(ai('paladin', snap('paladin', { allies: [{ hp: 1, down: false, airborne: false }, { hp: 0.45, down: false, airborne: false }, { hp: 1, down: false, airborne: false }, { hp: 1, down: false, airborne: false }] })).rule, 'strike', 'paladin heals only under 40%');
});

test('AI: black mages pick the elemental weakness, else the strongest spell', () => {
  const weakIce = ai('blackmage', snap('blackmage', { foe: { hpFrac: 1, boss: false, weak: ['ice'], own: 'earth', terrain: 'storm' } }, 4));
  assert.equal(weakIce.ability!.id, 'frost'); assert.equal(weakIce.element, 'ice');
  const none = ai('blackmage', snap('blackmage', {}, 8));
  assert.equal(none.ability!.id, 'void_tide');
  const cooled = ai('blackmage', snap('blackmage', { cooldowns: { void_tide: 3, inferno: 2 } }, 8));
  assert.equal(cooled.ability!.id, 'bolt');
  for (const fam of WEAKNESS_FAMILIES) for (const el of weaknessOf(fam)) assert.ok(ELEMENTS.includes(el));
  for (const fam of ARCHETYPES_FOR_TESTS) assert.ok(weaknessOf(fam).length >= 1, `${fam} has a weakness`);
});

test('AI: thieves steal once and flee only when losing; paladins cover; dragoons jump; berserkers attack', () => {
  assert.equal(ai('thief', snap('thief')).rule, 'steal');
  assert.notEqual(ai('thief', snap('thief', { status: { protect: false, haste: false, slow: false, song: false, cover: false, stolen: true } })).rule, 'steal');
  const losing = { allies: [0, 1, 2, 3].map(() => ({ hp: 0.2, down: false, airborne: false })) };
  assert.equal(ai('thief', snap('thief', { ...losing, foe: { hpFrac: 0.9, boss: false, weak: [], own: 'earth', terrain: 'storm' } })).rule, 'flee');
  assert.notEqual(ai('thief', snap('thief', { ...losing, foe: { hpFrac: 0.9, boss: true, weak: [], own: 'earth', terrain: 'storm' } })).rule, 'flee', 'never from bosses');
  assert.notEqual(ai('thief', snap('thief', { ...losing, foe: { hpFrac: 0.3, boss: false, weak: [], own: 'earth', terrain: 'storm' } })).rule, 'flee', 'not when winning');
  const cover = ai('paladin', snap('paladin', { allies: [{ hp: 0.9, down: false, airborne: false }, { hp: 1, down: false, airborne: false }, { hp: 0.2, down: false, airborne: false }, { hp: 1, down: false, airborne: false }] }));
  assert.equal(cover.rule, 'cover'); assert.equal(cover.target, 2);
  assert.equal(ai('dragoon', snap('dragoon')).rule, 'jump');
  const bz = ai('berserker', snap('berserker'));
  assert.equal(bz.rule, 'strike');
  assert.ok(JOBS[id('berserker')].berserk);
  assert.equal(ai('bard', snap('bard')).rule, 'song');
  assert.equal(ai('timemage', snap('timemage')).rule, 'haste');
  assert.equal(ai('monk', snap('monk', { allies: [{ hp: 0.3, down: false, airborne: false }, ...losing.allies.slice(1)] })).rule, 'chakra');
  assert.equal(ai('darkknight', snap('darkknight')).rule, 'sacrifice');
  assert.equal(ai('bluemage', snap('bluemage', { foe: { hpFrac: 1, boss: false, weak: ['fire'], own: 'fire', terrain: 'storm' } }, 4)).element, 'fire');
});

// ---- battle runtime ---------------------------------------------------------------------------
test('battle: foe hits hurt heroes, heals restore, KO skips turns, wipe detected, the KO\'d stay down after', () => {
  const g = fresh();
  E.earnXp(g, 1e9);
  g.renown = 9;
  g.heroes[2].level = 30; // every White Mage milestone
  const b = new JobBattle();
  b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: E.partyPower(g) + 2, seed: 3, biome: 0, atSea: false });
  assert.ok(b.threat > 0.12 && b.threat <= 1.5);
  assert.ok(foeThreat(0, 5, 1, false) < foeThreat(5, 5, 1, false));
  let hits = 0;
  for (let t = 0; t < 60 && !b.wiped(); t++) if (b.foeStep(g, 0.5)) hits++;
  assert.ok(hits > 0);
  assert.ok(b.hp.some(h => h < 1));
  // The white mage (hero 2) acts: heals or raises somebody if possible.
  if (!b.down[2]) {
    const before = b.hp.slice();
    const r = b.act(g, 2, { atk: 10, crit: false, roll: 1, special: null, foeGold: 50 }, 1);
    assert.ok(r.support || r.dmg > 0);
    if (r.choice === 'heal' || r.choice === 'healAll' || r.choice === 'raise') assert.ok(b.hp.some((h, i) => h > before[i]));
  }
  for (let t = 0; t < 400 && !b.wiped(); t++) b.foeStep(g, 1);
  assert.ok(b.wiped());
  assert.equal(b.act(g, 0, { atk: 10, crit: false, roll: 1, special: null, foeGold: 1 }, 1).skip, true, 'downed heroes skip');
  // 2026-12-11 (FF rules, vitals.ts): nobody gets up by themselves after a fight, and walking heals nothing.
  b.end(g);
  assert.ok(b.down.every(Boolean) && g.vitals!.ko.every(Boolean), 'the KO\'d stay down');
  assert.equal((b as unknown as { regen?: unknown }).regen, undefined, 'no walking regen');
});

test('battle: steal pays gold at most once, weakness boosts damage, jump lands next turn', () => {
  const g = fresh();
  g.heroes[0].job = id('thief');
  const b = new JobBattle();
  b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 0, seed: 1, biome: 0, atSea: false });
  // [steal] Steal comes up on ~30% of turns and can miss (tests/steal.test.ts); a hit pays foeGold x power.
  const tries = [];
  for (let k = 0; k < 40 && !b.robbed[0]; k++) {
    const r = b.act(g, 0, { atk: 10, crit: false, roll: 1, special: null, foeGold: 40 }, 1);
    if (r.choice === 'steal') tries.push(r);
  }
  assert.ok(tries.length >= 1 && tries.length <= 2, 'one or two attempts on the foe');
  for (const t of tries) assert.equal(t.gold, t.steal === 'hit' ? 60 : 0);
  for (let k = 0; k < 20; k++) assert.notEqual(b.act(g, 0, { atk: 10, crit: false, roll: 1, special: null, foeGold: 40 }, 1).choice, 'steal', 'no more steals off this foe');
  // Black Mage vs a fire-weak Slime: Ember (fire) is chosen and boosted.
  g.heroes[3].job = id('blackmage');
  const ember = b.act(g, 3, { atk: 10, crit: false, roll: 1, special: null, foeGold: 40 }, 1);
  assert.equal(ember.element, 'fire'); assert.ok(ember.weak);
  assert.equal(ember.dmg, Math.round(10 * 1.7 * 1.3 * 1.5));
  // Dragoon: leap, then dive.
  g.heroes[1].job = id('dragoon');
  const up = b.act(g, 1, { atk: 10, crit: false, roll: 1, special: null, foeGold: 40 }, 1);
  assert.equal(up.choice, 'jump'); assert.equal(up.dmg, 0); assert.ok(b.airborne[1]);
  const down = b.act(g, 1, { atk: 10, crit: false, roll: 1, special: null, foeGold: 40 }, 1);
  assert.equal(down.name, 'Dive'); assert.equal(down.dmg, 24); assert.ok(!b.airborne[1]);
});

test('quest API: snake_case ids and the unlockJob reward shape are accepted', async () => {
  const { applyJobReward } = await import('../src/jobs/progression');
  const { toJobId, JOB_SNAKE_IDS } = await import('../src/jobs/data');
  const snake = ['warrior', 'white_mage', 'black_mage', 'thief', 'monk', 'red_mage', 'paladin', 'knight', 'ranger', 'dragoon', 'summoner', 'bard', 'ninja', 'samurai', 'dark_knight', 'time_mage', 'blue_mage', 'geomancer', 'dancer', 'berserker', 'sage'];
  for (const s of snake) assert.ok(toJobId(s), s);
  assert.deepEqual(new Set(Object.values(JOB_SNAKE_IDS)), new Set(snake));
  const g = fresh();
  assert.equal(applyJobReward(g, { type: 'unlockJob', jobId: 'dark_knight' }), true);
  assert.ok(jobsState(g).unlocked.includes('darkknight'));
  assert.equal(applyJobReward(g, { type: 'gold', jobId: 'sage' }), false);
  assert.equal(grantJobUnlock(g, 'not_a_job'), false);
  assert.equal(jobUnlockStatus(g, 'time_mage').unlocked, false);
});

test('bestJobLevel: the highest hero level any hero has held in a job (kept after a job change)', () => {
  const g = fresh();
  assert.equal(bestJobLevel(g, 'warrior'), 1);
  assert.equal(bestJobLevel(g, 'monk'), 0, 'nobody has been a Monk yet');
  g.heroes[0].level = 12;
  assert.equal(bestJobLevel(g, 'warrior'), 12);
  jobsState(g).best[3].monk = 4;
  assert.equal(bestJobLevel(g, 'monk'), 4);
  g.totalKills = 0;
  assert.ok(changeJob(g, 0, 'monk').ok);
  assert.equal(bestJobLevel(g, 'warrior'), 12, 'Mira stays a Lv 12 Warrior on the record');
  assert.equal(bestJobLevel(g, 'monk'), 12);
});

// ---- class change (docs §12) -------------------------------------------------------------------
test('class change data: every job has a grown-up form with new abilities its AI uses', async () => {
  const ids = new Set(JOBS.flatMap(j => j.abilities.map(a => a.id)));
  const names = new Set<string>();
  for (const j of JOBS) {
    assert.ok(j.adv && j.adv.name && j.adv.name !== j.name, `${j.id} has an advanced name`);
    assert.ok(!names.has(j.adv.name), `unique advanced name ${j.adv.name}`);
    names.add(j.adv.name);
    assert.ok(j.adv.abilities.length >= 6 && j.adv.abilities.length <= 7, `${j.id} advanced abilities`);
    for (const a of j.adv.abilities) {
      assert.ok(!ids.has(a.id), `unique ability id ${a.id}`);
      ids.add(a.id);
      assert.ok(j.ai.includes(a.kind), `${j.id}: AI uses ${a.kind} (${a.id})`);
      assert.ok(((a.tier >= 1 && a.tier <= 5) || (a.tier >= 9 && a.tier <= 12)) && a.lv >= 25 && a.lv <= E.MAX_HERO_LEVEL && a.power > 0 && a.cd >= 1, a.id);
    }
  }
  // FF1-spirit mapping for the classic six
  assert.equal(jobOf(id('blackmage')).adv.name, 'Black Wizard');
  assert.equal(jobOf(id('whitemage')).adv.name, 'White Wizard');
  assert.equal(jobOf(id('redmage')).adv.name, 'Red Wizard');
  assert.equal(jobOf(id('monk')).adv.name, 'Master');
});

test('class change: needs renown, hero levels and the trial (or high renown); permanent and tracked', async () => {
  const { classChange, classChangeStatus, jobTitle, learnedAbilities, jobAbilities } = await import('../src/jobs/progression');
  const { CLASS_CHANGE } = await import('../src/jobs/data');
  const { isPromoted } = await import('../src/jobs/state');
  const g = fresh();
  const events: [string, any][] = [];
  setJobsAnalytics((n, p) => events.push([n, p]));
  try {
    assert.equal(classChangeStatus(g).eligible, false);
    assert.deepEqual(classChange(g), []);
    g.renown = CLASS_CHANGE.renown;
    for (const h of g.heroes) h.level = CLASS_CHANGE.heroLevel;
    assert.equal(classChangeStatus(g).eligible, false, 'still needs the trial');
    assert.ok(classChangeStatus(g).missing.some(m => m.includes('Proof of Courage')));
    const atk0 = E.attack(g, 0), hp0 = E.heroHp(g, 0), cap0 = E.rowCap(g, 0);
    setJobFlag(g, CLASS_CHANGE.quest);
    const s = classChangeStatus(g);
    assert.equal(s.eligible, true); assert.equal(s.trigger, 'quest');
    assert.deepEqual(classChange(g), [0, 1, 2, 3]);
    for (let i = 0; i < 4; i++) assert.ok(isPromoted(g, i));
    assert.equal(jobsState(g).cutscene, true);
    assert.equal(events.filter(e => e[0] === 'class_change').length, 4);
    assert.deepEqual(Object.keys(events.find(e => e[0] === 'class_change')![1]).sort(), ['hero', 'hero_level', 'job', 'to_class', 'trigger']);
    assert.equal(events.find(e => e[0] === 'class_change')![1].trigger, 'quest');
    // stat bump + gear access
    assert.ok(E.attack(g, 0) > atk0 * 1.2);
    assert.ok(E.heroHp(g, 0) > hp0 * 1.25);
    assert.equal(E.rowCap(g, 0), cap0 + CLASS_CHANGE.gearCap);
    // titles and abilities
    const job = jobOf(g.heroes[0].job);
    assert.equal(jobTitle(g, 0), job.adv.name);
    assert.equal(jobAbilities(g, 0).length, job.abilities.length + job.adv.abilities.length);
    assert.ok(learnedAbilities(g, 0).some(a => a.id === job.adv.abilities[0].id), 'the Lv 25 class-change ability is learned at once');
    // permanent: second call is a no-op, job changes keep it, save round trip keeps it
    assert.deepEqual(classChange(g, true), []);
    g.totalKills = 0;
    assert.ok(changeJob(g, 0, 'monk').ok);
    assert.equal(jobTitle(g, 0), 'Master');
    const back = E.readSave(JSON.stringify(g), Date.now());
    for (let i = 0; i < 4; i++) assert.ok(isPromoted(back, i));
  } finally { setJobsAnalytics(null); }
});

test('class change: renown alternative, force API and old saves without the field', async () => {
  const { classChange, classChangeStatus } = await import('../src/jobs/progression');
  const { CLASS_CHANGE } = await import('../src/jobs/data');
  const { isPromoted } = await import('../src/jobs/state');
  const g = fresh();
  g.renown = CLASS_CHANGE.questOrRenown;
  for (const h of g.heroes) h.level = CLASS_CHANGE.heroLevel - 1;
  assert.equal(classChangeStatus(g).eligible, false);
  for (const h of g.heroes) h.level = CLASS_CHANGE.heroLevel;
  assert.equal(classChangeStatus(g).trigger, 'renown');
  assert.equal(classChange(g).length, 4);
  // force for the quest thread / tests
  const f = fresh();
  assert.equal(classChange(f, true).length, 4);
  // a v4 save from before the class change (no promoted / cutscene) loads un-promoted
  const old = fresh();
  const st = jobsState(old) as any;
  delete st.promoted; delete st.cutscene;
  const loaded = E.readSave(JSON.stringify(old), Date.now());
  assert.deepEqual(jobsState(loaded).promoted, [false, false, false, false]);
  assert.equal(jobsState(loaded).cutscene, false);
  assert.equal(isPromoted(loaded, 0), false);
  // corrupted values are repaired, never truthy by accident
  const bad = sanitizeJobsState({ promoted: ['yes', 1, true, null], cutscene: 'true' }, old);
  assert.deepEqual(bad.promoted, [false, false, true, false]);
  assert.equal(bad.cutscene, false);
});

// ---- "not everybody has everything" (docs §13) --------------------------------------------------
test('strict kits: only magic jobs know spells; physical jobs get weapon skills only', async () => {
  const { isSpell, spellTier, MAGIC_JOB_IDS, PHYSICAL_JOB_IDS, SHIELD_JOB_IDS } = await import('../src/jobs/data');
  const { isMagic, PHYSICAL } = await import('../src/content');
  for (const j of JOBS) {
    const magicJob = MAGIC_JOB_IDS.includes(j.id);
    if (!magicJob) assert.deepEqual(j.magic.base, [], `${j.id} is not a magic job: no spell schools`);
    if (PHYSICAL_JOB_IDS.includes(j.id)) assert.deepEqual(j.magic.adv, [], `${j.id} is physical in both forms`);
    for (const [form, list, schools] of [['base', j.abilities, j.magic.base], ['adv', j.adv.abilities, j.magic.adv]] as const) {
      for (const a of list) {
        if (isSpell(a)) {
          assert.ok((schools as readonly string[]).includes(a.school), `${j.id} (${form}) must not cast ${a.name} (${a.school})`);
          assert.ok(spellTier(a) <= j.magic.maxTier, `${j.id}: ${a.name} is tier ${spellTier(a)} > ${j.magic.maxTier}`);
        } else if (a.school === 'dark') {
          assert.equal(j.id, 'darkknight', `${a.name}: only the Dark Knight wields the dark sword`);
          assert.ok(a.kind === 'sacrifice' || a.kind === 'drain', `${a.name}: dark sword skills cost or drain HP`);
        } else {
          assert.ok(!isMagic(a.element), `${j.id}: weapon skill ${a.name} carries magic (${a.element})`);
        }
      }
    }
    // hero-level skills (1.0 "spells"): non-mages only physical (Dark Knight: dark sword)
    if (!magicJob) for (const s of E.skillList(id(j.id))) {
      assert.ok(PHYSICAL.includes(s.element) || (j.id === 'darkknight' && s.element === 'shadow'), `${j.id}: hero skill ${s.name} is magic (${s.element})`);
    }
  }
  // every magic job really casts
  for (const m of MAGIC_JOB_IDS) assert.ok(JOBS[id(m)].abilities.some(isSpell), `${m} casts`);
  // hybrids
  const red = JOBS[id('redmage')];
  assert.ok([...red.abilities, ...red.adv.abilities].filter(isSpell).every(a => spellTier(a) === 1 && (a.school === 'white' || a.school === 'black')), 'Red Mage: low-tier white/black only');
  assert.ok(red.abilities.some(a => !isSpell(a)), 'Red Mage also fences');
  const pal = JOBS[id('paladin')];
  assert.equal(pal.abilities.filter(isSpell).length, 0, 'Paladin: no spells before the class change');
  const palSpells = pal.adv.abilities.filter(isSpell);
  assert.ok(palSpells.length > 0, 'Lightbringer learns spells after promotion');
  assert.ok(palSpells.every(a => a.school === 'white' && (a.kind === 'heal' || a.element === 'holy')), 'Lightbringer: holy / heal only');
  const dk = JOBS[id('darkknight')];
  assert.equal([...dk.abilities, ...dk.adv.abilities].filter(isSpell).length, 0, 'Dark Knight: no spells');
  assert.ok(dk.abilities.some(a => a.kind === 'sacrifice' && a.school === 'dark'), 'Dark Knight: dark sword with HP cost');
  // gear: mages never wear heavy armor or shields; only knights and paladins carry shields
  for (const j of JOBS) {
    if (MAGIC_JOB_IDS.includes(j.id)) { assert.notEqual(j.armorClass, 'heavy', `${j.id}: no heavy armor`); assert.notEqual(j.armor, 'shield', `${j.id}: no shield`); }
    if (j.armor === 'shield') assert.ok(SHIELD_JOB_IDS.includes(j.id), `${j.id}: only knights and paladins carry shields`);
  }
  assert.deepEqual(JOBS.filter(j => j.armor === 'shield').map(j => j.id).sort(), [...SHIELD_JOB_IDS].sort());
});

test('battle: a Knight never casts (weapon skill turns are physical), a Black Mage does', () => {
  const g = fresh();
  const b = new JobBattle();
  b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 1, seed: 7, biome: 0, atSea: false });
  g.heroes[0].job = id('knight');
  const knightSkill = E.skillList(id('knight'))[4];
  const k = b.act(g, 0, { atk: 10, crit: false, roll: 1, special: knightSkill, foeGold: 10 }, 1);
  assert.equal(k.spell, false, `Knight's ${k.name} is not a spell`);
  g.heroes[3].job = id('blackmage');
  const m = b.act(g, 3, { atk: 10, crit: false, roll: 1, special: null, foeGold: 10 }, 1);
  assert.equal(m.spell, true, `Black Mage's ${m.name} is a spell`);
});

test('castle sage line follows the class change state and fits a speech bubble', async () => {
  const { sageLine, classChange } = await import('../src/jobs/progression');
  const g = fresh();
  const lines = [sageLine(g)];
  assert.ok(/grow up/.test(lines[0]));
  g.renown = 8; for (const h of g.heroes) h.level = 25;
  lines.push(sageLine(g));
  assert.ok(/time to grow/.test(lines[1]));
  classChange(g);
  lines.push(sageLine(g));
  assert.ok(/grown/.test(lines[2]));
  for (const l of lines) assert.ok(l.length <= 135, `${l.length}: ${l}`);
});

test('castle sage says how many Star Shards a ready job still needs', async () => {
  const { sageLine } = await import('../src/jobs/progression');
  assert.equal(sageLine(shardParty(0)), 'I sense Red Mage awakening in you. Find 1 more Star Shard.');
});
