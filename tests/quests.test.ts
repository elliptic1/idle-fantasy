// Quest module tests (docs/quests-design.md §10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { EventBus } from '../src/bigworld/events';
import type { Poi, Region } from '../src/bigworld/gen';
import type { JournalEntry } from '../src/bigworld/explore';
import { norm, type V3 } from '../src/bigworld/sphere';
import type { QuestWorld } from '../src/quests/adapter';
import { QuestSystem, loadQuestSave, questKey } from '../src/quests/engine';
import { generateBoard, generateDailies, generateWeeklies, makeQuest, rosterTypes } from '../src/quests/generate';
import { dayKey, msUntilNextDay, msUntilNextWeek, weekKey, zonedCalendar } from '../src/quests/calendar';
import { MAIN, beat, beatId } from '../src/quests/story';
import { LEGS } from '../src/bigworld/pacing';
import { STARFORGE_ID } from '../src/bigworld/places';
import { SIDE_CHAINS } from '../src/quests/side';
import { setQuestAnalyticsSink, type QuestEventName, type QuestEventParams } from '../src/quests/analytics';
import { ACTIVE_ONLY, FAMILY_LANDS, KINDS, OFFLINE_KILL_CAP, type BoardTown, type Quest } from '../src/quests/types';

// ---- a small fake world ---------------------------------------------------------------------
const P = (x: number, y: number, z: number) => norm([x, y, z]);
function fakeRegions(): Region[] {
  const out: Region[] = [];
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    out.push({ id: i, p: P(Math.cos(a), Math.sin(a), 0.2), level: i, sea: false, palette: i, name: `Land ${i}`, guardian: 'G' });
  }
  out.push({ id: 10, p: P(0, 0, 1), level: 2, sea: true, palette: 6, name: 'The Glass Sea', guardian: 'Kraken' });
  out.push({ id: 11, p: P(0, 0, -1), level: 3, sea: true, palette: 6, name: 'Kesh Deeps', guardian: 'Kraken' });
  return out;
}
const POIS: Poi[] = [
  { id: '0:1:1:0', kind: 'town', p: P(1, 0.01, 0.2), name: 'Mossgate', region: 0 },
  { id: '0:1:2:0', kind: 'town', p: P(1, 0.03, 0.2), name: 'Brindleford', region: 0 },
  { id: '0:2:1:0', kind: 'dungeon', p: P(1, 0.02, 0.21), name: 'The Sunken Vault', region: 0 },
  { id: '0:2:2:0', kind: 'dungeon', p: P(1, 0.025, 0.19), name: 'The Gloom Barrow', region: 0 },
  { id: '0:3:1:0', kind: 'landmark', p: P(1, -0.01, 0.2), name: 'The Weeping Stone', region: 0 },
  { id: '0:3:2:0', kind: 'landmark', p: P(1, -0.02, 0.2), name: 'The Moon Well', region: 0 },
  { id: '0:4:1:0', kind: 'wreck', p: P(1, 0, 0.25), name: 'Wreck of the Merry Anchor', region: 0 },
];

interface Fake extends QuestWorld { bus: EventBus; at: V3; reg: number; entries: JournalEntry[]; bias: V3 | null }
function fakeWorld(seed = 42): Fake {
  const bus = new EventBus();
  const w: Fake = {
    seed, bus, at: P(1, 0, 0.2), reg: 0, entries: [], bias: null,
    regions: fakeRegions(),
    pos: () => w.at,
    region: () => w.reg,
    levelAt: () => 1.4,
    poisNear: () => POIS.map(p => ({ ...p })),
    journal: () => w.entries,
    events: bus,
    getBias: () => w.bias,
    setBias: p => { w.bias = p; },
  };
  return w;
}

const NY = zonedCalendar('America/New_York');
const MON = Date.UTC(2026, 11, 7, 15, 0); // Monday 2026-12-07 10:00 EST

function setup(opts: { seed?: number; now?: number; game?: E.Game } = {}) {
  const world = fakeWorld(opts.seed);
  const game = opts.game ?? E.newGame(0, opts.seed ?? 42);
  const clock = { t: opts.now ?? MON };
  const notes: string[] = [];
  const sys = new QuestSystem(game, world, { now: () => clock.t, calendar: NY, notify: n => notes.push(n.title) });
  sys.start();
  return { world, game, clock, sys, notes };
}

function events() {
  const seen: { name: QuestEventName; p: QuestEventParams }[] = [];
  setQuestAnalyticsSink((name, p) => seen.push({ name, p }));
  return seen;
}

/** Drive the world so the quest's current step moves by one event. */
function nudge(f: Fake, q: Quest, k: number) {
  const o = q.steps[q.step];
  const id = `x:${q.id}:${q.step}:${k}`;
  switch (o.kind) {
    case 'kill': f.bus.emit('kill', { monsterType: o.monsterType ?? 'Slime', regionId: f.reg, dangerTier: 1, atSea: false, size: 1 }); break;
    case 'sea_kill': f.bus.emit('sea_monster_killed', { monsterType: o.monsterType ?? 'Serpent', regionId: f.reg, dangerTier: 1 }); break;
    case 'discover': f.bus.emit('landmark_reached', { id, kind: 'landmark', name: 'X', regionId: f.reg }); break;
    case 'town': f.bus.emit(o.port ? 'port_arrived' : 'town_arrived', { id: o.targetId ?? id, name: 'T', regionId: f.reg, first: true, fastTravel: false }); break;
    case 'clear': case 'dungeon': f.bus.emit('dungeon_cleared', { id: o.targetId ?? id, name: 'D', regionId: f.reg }); break;
    case 'wreck': f.bus.emit('wreck_cleared', { id: o.targetId ?? id, name: 'W', regionId: f.reg }); break;
    case 'vehicle': f.bus.emit('vehicle_unlocked', { id: o.vehicle!, town: 'T' }); break;
    case 'boss': f.bus.emit('boss_defeated', { id: 'lair', name: 'B', regionId: f.reg, sea: false, level: 1 }); break;
    case 'ocean': f.bus.emit('ocean_crossed', { distance: o.minDistance ?? 999 }); break;
    case 'shard': f.bus.emit('shard_found', { id, name: 'S', counted: true, total: 1 }); break;
    case 'landmark': f.bus.emit('landmark_reached', { id: o.targetId ?? id, kind: 'landmark', name: 'L', regionId: f.reg }); break;
    default: throw new Error(`nudge: ${o.kind}`);
  }
}
function finish(f: Fake, sys: QuestSystem, q: Quest) {
  for (let k = 0; q.state === 'active' && k < 2000; k++) {
    const o = q.steps[q.step];
    if (o.kind === 'reach') { f.at = o.p!; sys.tick(); continue; }
    if (o.kind === 'armory') { const st = E.armoryState(sys.game); st.visited = Math.max(st.visited, o.tier!); sys.tick(); continue; }
    if (o.kind === 'travel') { f.at = norm([f.at[0], f.at[1] + 30 / 5215, f.at[2]]); sys.tick(); continue; }
    if (o.kind === 'region') { f.reg = o.regionId ?? f.regions.find(r => r.palette === o.family)!.id; sys.tick(); continue; }
    nudge(f, q, k);
  }
  assert.equal(q.state, 'ready', `${q.id} finished`);
}

// ---- 1. generation determinism --------------------------------------------------------------
const TOWN: BoardTown = { townId: '0:1:1:0', name: 'Mossgate', regionId: 0, p: POIS[0].p, port: false };
const PORT: BoardTown = { ...TOWN, port: true, name: 'Mossharbor' };

function wellFormed(q: Quest) {
  assert.ok(q.id && q.title && q.steps.length >= 1, q.id);
  for (const o of q.steps) {
    assert.ok(KINDS.includes(o.kind), `${q.id} kind ${o.kind}`);
    assert.ok(Number.isInteger(o.count) && o.count >= 1, `${q.id} count`);
    assert.ok(o.label.length > 3, `${q.id} label`);
  }
  assert.ok(q.reward.xpMin > 0 && q.reward.goldMin > 0);
}

test('quest generation is deterministic per (seed, town, period) and well-formed', () => {
  const w = fakeWorld(42);
  const a = generateBoard(w, TOWN, 20000), b = generateBoard(fakeWorld(42), TOWN, 20000);
  assert.deepEqual(a, b, 'same seed + town + day = same board');
  assert.equal(a.length, 4);
  assert.notDeepEqual(generateBoard(w, TOWN, 20001).map(q => q.title + q.steps[0].label), a.map(q => q.title + q.steps[0].label), 'next day differs');
  assert.notDeepEqual(generateBoard(fakeWorld(43), TOWN, 20000), a, 'other seed differs');
  const port = generateBoard(w, PORT, 20000);
  assert.equal(port.length, 5);
  const types = new Set<string>();
  for (let d = 0; d < 60; d++) {
    for (const q of [...generateBoard(w, TOWN, d), ...generateBoard(w, PORT, d)]) {
      wellFormed(q);
      types.add(q.type);
      assert.ok(q.id.startsWith(`b:${TOWN.townId}:${d}:`));
      const targets = q.steps.map(o => o.targetId).filter(Boolean);
      assert.ok(!targets.includes(TOWN.townId), 'never sends you to the town you are in');
    }
  }
  for (const t of ['hunt', 'explore', 'clear', 'rescue', 'escort', 'deliver', 'bounty', 'salvage', 'voyage']) assert.ok(types.has(t), `type ${t} appears`);
  // Hunts only ask for monsters that spawn in the town's lands.
  for (const q of generateBoard(w, TOWN, 7).filter(q => q.type === 'hunt')) assert.ok(rosterTypes(0).includes(q.steps[0].monsterType!));

  for (let d = 19000; d < 19100; d++) {
    const ds = generateDailies(42, d);
    assert.deepEqual(ds, generateDailies(42, d));
    assert.equal(ds.length, 3);
    assert.ok(ds.filter(q => ACTIVE_ONLY.has(q.steps[0].kind)).length <= 1, 'at most one active-play daily');
    ds.forEach(wellFormed);
    const ws = generateWeeklies(42, d);
    assert.equal(ws.length, 2);
    ws.forEach(wellFormed);
  }
  assert.notDeepEqual(generateDailies(42, 19000), generateDailies(42, 19001));
});

test('real planet: a board near spawn is deterministic and points at real places', async () => {
  const { planet, danger } = await import('../src/bigworld/gen');
  const { poisAround } = await import('../src/quests/adapter');
  const seed = 12345, pl = planet(seed);
  const world = { seed, regions: pl.regions, levelAt: (p: V3) => danger(seed, p, pl.spawn), poisNear: (p: V3, r: number) => poisAround(seed, p, r) };
  const town = poisAround(seed, pl.spawn, 3).find(q => q.kind === 'town')!;
  assert.ok(town, 'a town near spawn');
  const bt: BoardTown = { townId: town.id, name: town.name, regionId: town.region, p: town.p, port: false };
  const a = generateBoard(world, bt, 20500);
  assert.deepEqual(a, generateBoard(world, bt, 20500));
  const ids = new Set(poisAround(seed, town.p, 2).map(q => q.id));
  for (const q of a) { wellFormed(q); for (const o of q.steps) if (o.targetId) assert.ok(ids.has(o.targetId), `${o.targetId} is a real POI`); }
});

// ---- 2. events -> progress, 3. claim -------------------------------------------------------
test('main quest 1: walking there completes the step, beats queue, ready (not auto-claimed), claim pays out', () => {
  const seen = events();
  const { world, game, sys } = setup();
  const q = sys.byId('main:1')!;
  assert.ok(q && q.state === 'active');
  // The home armory comes first (armories on the main quest, 2026-12-11); walking in completes it.
  assert.equal(q.steps[0].kind, 'armory');
  assert.equal(q.steps[0].tier, 1);
  E.armoryState(game).visited = 1;
  sys.tick();
  assert.equal(q.step, 1);
  assert.equal(q.steps[1].kind, 'reach');
  assert.equal(sys.nextBeat()?.id, beatId(1, 'intro'));
  assert.equal(sys.tracked?.id, 'main:1', 'the main quest is tracked by default');
  // Kills and other towns do nothing; standing at the place does.
  world.bus.emit('kill', { monsterType: 'Wolf', regionId: 0, dangerTier: 0, atSea: false, size: 1 });
  world.bus.emit('town_arrived', { id: '0:1:1:0', name: 'Mossgate', regionId: 0, first: true, fastTravel: false });
  assert.equal(q.state, 'active');
  world.at = q.steps[1].p!;
  sys.tick();
  assert.equal(q.state, 'ready');
  assert.equal(game.xpTotal, 0, 'nothing is auto-claimed');
  assert.ok(sys.badge);
  const gold0 = game.gold;
  const r = sys.claim('main:1')!;
  assert.ok(r.xp > 0 && r.gold > 0);
  assert.ok(game.gold >= gold0 + r.gold);
  assert.equal(sys.claim('main:1'), null, 'claiming twice is a no-op');
  assert.ok(sys.byId('main:2'), 'next main quest issued');
  assert.ok(sys.st.pendingBeats.includes(beatId(1, 'outro')) && sys.st.pendingBeats.includes(beatId(2, 'intro')));
  const names = seen.map(e => e.name);
  for (const n of ['quest_accept', 'quest_progress', 'quest_complete', 'quest_claim'] as const) assert.ok(names.includes(n), n);
  const claim = seen.find(e => e.name === 'quest_claim')!.p;
  assert.deepEqual([claim.quest_id, claim.quest_type, claim.source], ['main:1', 'story', 'story']);
  setQuestAnalyticsSink(null);
});

test('objective filters: monster type, family, distinct towns, delivery target, ocean distance, ports', () => {
  const { world, sys } = setup();
  const add = (steps: Quest['steps']) => { const q = makeQuest(`t:${Math.random()}`, 'board', 'test', 'T', '', 1, steps, { xpMin: 1, goldMin: 1 }); sys.st.quests.push(q); return q; };
  const hunt = add([{ kind: 'kill', count: 2, monsterType: 'Wolf', family: 3, label: 'Wolves in fens' }]);
  world.bus.emit('kill', { monsterType: 'Wolf', regionId: 0, dangerTier: 1, atSea: false, size: 1 });
  world.bus.emit('kill', { monsterType: 'Slime', regionId: 3, dangerTier: 1, atSea: false, size: 1 });
  assert.equal(hunt.have, 0, 'wrong family / wrong type do not count');
  world.bus.emit('kill', { monsterType: 'wolf', regionId: 3, dangerTier: 1, atSea: false, size: 1 });
  assert.equal(hunt.have, 1, 'type match is case-insensitive');
  const towns = add([{ kind: 'town', count: 2, distinct: true, label: 'two towns' }]);
  for (const id of ['a', 'a', 'b']) world.bus.emit('town_arrived', { id, name: id, regionId: 0, first: false, fastTravel: true });
  assert.equal(towns.state, 'ready', 'distinct towns (fast travel counts)');
  const voyage = add([{ kind: 'ocean', count: 1, minDistance: 150, label: 'cross' }, { kind: 'town', count: 1, port: true, notId: 'home', label: 'port' }]);
  world.bus.emit('ocean_crossed', { distance: 90 });
  assert.equal(voyage.step, 0, 'short crossing does not count');
  world.bus.emit('ocean_crossed', { distance: 151 });
  world.bus.emit('town_arrived', { id: 'z', name: 'z', regionId: 0, first: false, fastTravel: false });
  world.bus.emit('port_arrived', { id: 'home', name: 'home', regionId: 0, first: false, fastTravel: false });
  assert.equal(voyage.state, 'active', 'towns and the home port do not count');
  world.bus.emit('port_arrived', { id: 'other', name: 'other', regionId: 0, first: false, fastTravel: false });
  assert.equal(voyage.state, 'ready');
  const deliver = add([{ kind: 'town', count: 1, targetId: 'brindle', label: 'deliver' }]);
  world.bus.emit('town_arrived', { id: 'elsewhere', name: 'e', regionId: 0, first: false, fastTravel: false });
  assert.equal(deliver.state, 'active');
  world.bus.emit('town_arrived', { id: 'brindle', name: 'b', regionId: 0, first: false, fastTravel: false });
  assert.equal(deliver.state, 'ready');
});

test('board: accept up to the limit, only near the town, abandon, refresh never re-offers taken quests', () => {
  const seen = events();
  const { world, sys } = setup();
  assert.equal(sys.board(), null, 'no board before visiting a town');
  world.at = P(1, 0.0099, 0.2); // rev 7: the planet is 100x larger, so stand right by the town (~50 tiles)
  world.entries.push({ id: TOWN.townId, kind: 'town', name: 'Mossgate', region: 0, p: TOWN.p, at: 1 });
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  const b = sys.board()!;
  assert.equal(b.offers.length, 4);
  assert.ok(b.inRange);
  const first = b.offers[0].id;
  assert.ok(sys.accept(first));
  assert.ok(!sys.board()!.offers.some(o => o.id === first), 'accepted offer leaves the board');
  assert.equal(sys.tracked?.id, first, 'accepting tracks the quest');
  for (const o of sys.board()!.offers) sys.accept(o.id);
  assert.equal(sys.activeOf('board').length, 4);
  // Same day, other board: the limit holds.
  world.bus.emit('town_arrived', { id: 'other', name: 'Other', regionId: 0, first: false, fastTravel: false });
  const ob = sys.board()!;
  assert.ok(ob.full && !sys.accept(ob.offers[0].id), 'limited number of active board quests');
  assert.ok(sys.abandon(first));
  assert.equal(sys.activeOf('board').length, 3);
  assert.ok(seen.some(e => e.name === 'quest_abandon' && e.p.quest_id === first && e.p.source === 'board'));
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  assert.ok(!sys.board()!.offers.some(o => o.id === first), 'an abandoned offer is not offered again the same day');
  world.at = P(0, 1, 0);
  const far = sys.board()!;
  assert.ok(!far.inRange && far.distance > 80);
  assert.equal(sys.abandon('main:1'), false, 'the main story cannot be abandoned');
  setQuestAnalyticsSink(null);
});

// ---- 4. rollover with DST and timezone changes ---------------------------------------------
test('calendar: local midnight across DST in New York and Lord Howe, Monday weeks', () => {
  const h = 3_600_000;
  // Spring forward, Sunday 2026-03-08 (23 h day).
  const sat = Date.UTC(2026, 2, 8, 4, 59); // Sat 23:59 EST
  const sun = Date.UTC(2026, 2, 8, 5, 1);  // Sun 00:01 EST
  assert.equal(dayKey(sun, NY) - dayKey(sat, NY), 1);
  assert.equal(dayKey(Date.UTC(2026, 2, 9, 3, 59), NY), dayKey(sun, NY), 'Sun 23:59 EDT is still Sunday');
  assert.equal(dayKey(Date.UTC(2026, 2, 9, 4, 1), NY), dayKey(sun, NY) + 1, 'Mon 00:01 EDT is Monday');
  assert.equal(msUntilNextDay(Date.UTC(2026, 2, 8, 5, 0), NY), 23 * h);
  // Fall back, Sunday 2026-11-01 (25 h day).
  assert.equal(msUntilNextDay(Date.UTC(2026, 10, 1, 4, 0), NY), 25 * h);
  // Lord Howe Island: DST ends Sunday 2026-04-05, clocks go back 30 minutes (24.5 h day).
  const LH = zonedCalendar('Australia/Lord_Howe');
  assert.equal(msUntilNextDay(Date.UTC(2026, 3, 4, 13, 0), LH), 24.5 * h);
  // Weeks start Monday at local midnight. 2026-12-06 is a Sunday.
  assert.equal(weekKey(Date.UTC(2026, 11, 7, 4, 59), NY), dayKey(Date.UTC(2026, 10, 30, 12), NY), 'Sun 23:59 belongs to the week of Mon 30 Nov');
  assert.equal(weekKey(Date.UTC(2026, 11, 7, 5, 1), NY), dayKey(Date.UTC(2026, 11, 7, 12), NY), 'Mon 00:01 starts a new week');
  assert.equal(msUntilNextWeek(Date.UTC(2026, 11, 6, 17, 0), NY), 12 * h, 'Sun noon EST: 12 h to Monday 00:00');
  // A zone change is just a different calendar for the same instant.
  const TOKYO = zonedCalendar('Asia/Tokyo');
  assert.equal(dayKey(MON, TOKYO), dayKey(MON, NY) + 1, '10:00 Monday in NY is already Tuesday in Tokyo');
});

test('daily/weekly rollover: local midnight, ready ones survive, clock moving backwards never regenerates', () => {
  const { world, sys, clock } = setup();
  const d0 = sys.st.dailyIds.slice();
  const w0 = sys.st.weeklyIds.slice();
  assert.equal(d0.length, 3);
  assert.equal(w0.length, 2);
  const done = sys.byId(d0[0])!;
  finish(world, sys, done);
  clock.t = Date.UTC(2026, 11, 8, 4, 59); // Mon 23:59 EST
  assert.equal(sys.rollover(), false);
  clock.t = Date.UTC(2026, 11, 8, 5, 1);  // Tue 00:01 EST
  assert.equal(sys.rollover(), true);
  assert.notDeepEqual(sys.st.dailyIds, d0);
  assert.deepEqual(sys.st.weeklyIds, w0, 'weekly unchanged mid-week');
  assert.ok(sys.byId(d0[0])?.state === 'ready', 'finished-but-unclaimed daily is kept');
  assert.ok(!sys.byId(d0[1]), 'unfinished daily expired');
  // Flying west: the local date goes back a day. Nothing regenerates.
  const d1 = sys.st.dailyIds.slice();
  clock.t = Date.UTC(2026, 11, 7, 20, 0);
  assert.equal(sys.rollover(), false);
  assert.deepEqual(sys.st.dailyIds, d1);
  // Next Monday local midnight: new weeklies.
  clock.t = Date.UTC(2026, 11, 14, 5, 1);
  sys.rollover();
  assert.notDeepEqual(sys.st.weeklyIds, w0);
});

// ---- 5. streak -------------------------------------------------------------------------------
test('streak: consecutive local days, same-day no double count, gap resets, bonus capped at +50%', () => {
  const seen = events();
  const { world, sys, clock } = setup();
  const day = (n: number) => Date.UTC(2026, 11, 7 + n, 17, 0); // noon EST
  const completeOne = () => { const q = sys.quests.find(x => x.source === 'daily' && x.state === 'active')!; finish(world, sys, q); };
  completeOne();
  assert.equal(sys.st.streak.count, 1);
  completeOne();
  assert.equal(sys.st.streak.count, 1, 'two dailies on one day count once');
  clock.t = day(1); sys.rollover(); completeOne();
  assert.equal(sys.st.streak.count, 2);
  clock.t = day(2); sys.rollover(); completeOne();
  assert.equal(sys.st.streak.count, 3);
  assert.ok(Math.abs(sys.streakBonus - 0.3) < 1e-9);
  clock.t = day(4); sys.rollover();
  assert.equal(sys.streak, 0, 'a missed day shows a broken streak');
  completeOne();
  assert.equal(sys.st.streak.count, 1, 'gap resets to 1');
  assert.equal(sys.st.streak.best, 3);
  sys.st.streak = { count: 9, lastDay: sys.today, best: 9 };
  assert.equal(sys.streakBonus, 0.5, 'capped');
  const q = sys.quests.find(x => x.source === 'daily')!;
  const base = sys.rewardFor({ ...q, source: 'board' });
  const boosted = sys.rewardFor(q);
  assert.ok(boosted.gold >= Math.floor(base.gold * 1.5) - 1, 'streak bonus applies to dailies');
  assert.ok(seen.some(e => e.name === 'daily_streak' && e.p.streak === 3 && e.p.source === 'daily'));
  setQuestAnalyticsSink(null);
});

// ---- 6. offline progress ---------------------------------------------------------------------
test('offline: capped deterministic credit for hunts/travel/places, active-only never moves, credited once, never claimed', () => {
  const { world, game, sys, clock } = setup();
  const add = (id: string, steps: Quest['steps']) => { const q = makeQuest(id, 'board', 'test', id, '', 1, steps, { xpMin: 1, goldMin: 1 }); sys.st.quests.push(q); return q; };
  const kills = add('k', [{ kind: 'kill', count: 1000, label: 'kills' }]);
  const typed = add('ty', [{ kind: 'kill', count: 1000, monsterType: 'Wolf', label: 'wolves' }]);
  const walk = add('w', [{ kind: 'travel', count: 500, label: 'walk' }]);
  const disc = add('d', [{ kind: 'discover', count: 2, label: 'discover' }]);
  const dung = add('dg', [{ kind: 'dungeon', count: 1, label: 'dungeon' }]);
  const sea = add('s', [{ kind: 'sea_kill', count: 1, label: 'sea' }]);
  const away = (k: number, walked: number): E.Away => ({ seconds: 7200, effective: 7200, xp: 1, gold: 1, kills: k, loot: [], level: 1, capped: false, walked, found: [] });
  game.pending = away(400, 300);
  clock.t += 1000;
  world.entries.unshift({ id: 'old', kind: 'landmark', name: 'Old', region: 0, p: P(1, 0, 0), at: 0 });
  world.entries.unshift({ id: 'new1', kind: 'landmark', name: 'N1', region: 0, p: P(1, 0, 0), at: clock.t - 10 });
  world.entries.unshift({ id: 'new2', kind: 'island', name: 'N2', region: 0, p: P(1, 0, 0), at: clock.t - 10 });
  world.entries.unshift({ id: 'dg1', kind: 'dungeon', name: 'D', region: 0, p: P(1, 0, 0), at: clock.t - 10 });
  sys.syncOffline();
  assert.equal(kills.have, 100, '25% of offline kills');
  assert.equal(typed.have, 25, 'typed hunts get a quarter of that');
  assert.equal(walk.have, 300);
  assert.equal(disc.state, 'ready', 'places from the offline walk count (old journal entries do not)');
  assert.equal(dung.have, 0, 'dungeons need active play');
  assert.equal(sea.have, 0, 'sea monsters need active play');
  assert.equal(game.xpTotal, 0, 'never auto-claimed');
  sys.syncOffline();
  assert.equal(kills.have, 100, 'the same away summary is credited once');
  game.pending = away(800, 300);
  sys.syncOffline();
  assert.equal(kills.have, 200, 'a growing summary credits only the new part');
  game.pending = away(100_000, 300);
  sys.syncOffline();
  assert.equal(kills.have, 200 + OFFLINE_KILL_CAP, 'per-sync cap');
  game.pending = null;
  sys.syncOffline();
  assert.deepEqual(sys.st.off, { kills: 0, walked: 0 }, 'reset after collect');
  // Determinism: the same inputs give the same result on a fresh system.
  const again = setup();
  const k2 = makeQuest('k', 'board', 't', 'k', '', 1, [{ kind: 'kill', count: 1000, label: 'k' }], { xpMin: 1, goldMin: 1 });
  again.sys.st.quests.push(k2);
  again.game.pending = away(400, 0);
  again.sys.syncOffline();
  assert.equal(k2.have, 100);
});

// ---- 7. save migration ----------------------------------------------------------------------
test('save: old saves without quest data load with defaults; quest state round-trips; garbage is dropped', async () => {
  const { placeForRegion } = await import('../src/bigworld/place');
  const v2 = {
    version: 2, seed: 1337, xp: 100, gold: 50, xpTotal: 100, goldTotal: 50, distance: 0, x: 0, z: 0,
    heroes: [0, 1, 2, 3].map(job => ({ job, level: 5 })), gear: Array.from({ length: 12 }, () => ({ level: 1, tier: 1 })),
    region: 1, unlocked: 1, kills: [24, 3, 0, 0, 0, 0, 0, 0, 0, 0], totalKills: 30, chests: 1,
    muted: false, music: true, introSeen: true, stamp: Date.now(), pending: null, iap: { granted: [], owned: [] },
  };
  const g = E.readSave(JSON.stringify(v2), Date.now(), (r, s) => ({ ...placeForRegion(s, r) }));
  assert.equal(g.version, E.newGame(0, 1).version, 'migrated to the current save version (4 since jobs)');
  assert.equal(g.modules?.quests, undefined, 'a 1.0 save has no quest data');
  const st = loadQuestSave(g, 5);
  assert.equal(st.version, 1);
  assert.deepEqual(st.quests, []);
  assert.equal(st.journalMark, 5, 'existing journal is never credited');
  assert.deepEqual((g.modules as Record<string, unknown>).quests, st);
  // A v3 save from 1.1.0 (modules exists, no quests key) also loads.
  const v3 = E.newGame(0, 7); v3.modules = { other: { version: 1 } };
  assert.equal(loadQuestSave(v3, 0).story.chapter, 0);
  // Full system round trip through JSON + readSave.
  const { sys, game } = setup({ game: g });
  sys.st.titles.push('Salt-Stained');
  const back = E.readSave(JSON.stringify(game), Date.now());
  const st2 = loadQuestSave(back, 0);
  assert.deepEqual(st2.titles, ['Salt-Stained']);
  assert.deepEqual(st2.quests.map(q => q.id), sys.st.quests.map(q => q.id));
  // A version-0 state (no version field) merges over defaults.
  const old = E.newGame(0, 9); old.modules = { quests: { titles: ['Old'], quests: 'nope', streak: 3 } };
  const st3 = loadQuestSave(old, 0);
  assert.deepEqual(st3.titles, ['Old']);
  assert.deepEqual(st3.quests, []);
  assert.deepEqual(st3.streak, { count: 0, lastDay: -1, best: 0 });
  // Malformed quests are dropped, valid ones kept.
  const bad = E.newGame(0, 9);
  bad.modules = { quests: { version: 1, quests: [{ id: 'x', source: 'evil', steps: [] }, { id: 'ok', source: 'board', type: 'hunt', title: 'Ok', steps: [{ kind: 'kill', count: 3, label: 'k' }], step: 0, have: 1, state: 'active', reward: { xpMin: 1, goldMin: 1 } }, null] } };
  assert.deepEqual(loadQuestSave(bad, 0).quests.map(q => q.id), ['ok']);
});

// ---- 8. story and side data -----------------------------------------------------------------
test('story and side data: 9 main quests in 7 chapters on the pacing table, bosses in person, every beat resolves, 10 titled side chains', () => {
  assert.equal(MAIN.length, LEGS.length);
  MAIN.forEach((m, i) => {
    assert.equal(m.n, i + 1);
    assert.equal(m.chapter, LEGS[i].chapter);
    assert.ok(m.steps.length >= 1 && m.steps.length <= 4, `quest ${m.n} steps`);
    assert.ok(beat(beatId(m.n, 'intro')) && beat(beatId(m.n, 'outro')), `quest ${m.n} beats`);
    for (const l of [...m.intro, ...m.outro]) assert.ok(l.text.length > 5 && l.text.length < 200, 'short lines');
    // Every leg past the tutorial ends in a boss fought in person; report-back legs end with a return.
    if (LEGS[i].site !== 'town' && LEGS[i].site !== 'castle') assert.ok(m.steps.some(s => s.role === 'boss'), `quest ${m.n} boss`);
    if (LEGS[i].ret) assert.equal(m.steps.at(-1)!.role, 'return', `quest ${m.n} reports back`);
  });
  assert.deepEqual([...new Set(MAIN.map(m => m.chapter))], [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(MAIN.find(m => m.title === 'Proof of Courage')?.n, 5);
  assert.deepEqual(SIDE_CHAINS.map(s => s.family), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (const s of SIDE_CHAINS) {
    assert.ok(s.steps.length >= 3 && s.steps.length <= 4);
    assert.equal(s.reward.title, undefined, 'no titles');
    assert.ok((s.reward.gems ?? 0) >= 1 && (s.reward.gems ?? 0) <= 3, 'a few gems');
    assert.ok(s.reward.gearTier !== undefined, 'a gear piece');
    for (const o of s.steps) if (o.monsterType) assert.ok(rosterTypes(s.family).includes(o.monsterType), `${o.monsterType} spawns in family ${s.family}`);
  }
});

test('side chains: offered on entering a family, start, abandon restarts, finish pays XP, gold, gems and gear once', () => {
  const { world, game, sys, notes } = setup();
  assert.equal(sys.st.side['0'], 'offered', 'meadow chain offered at once');
  world.reg = 4;
  world.bus.emit('region_entered', { regionId: 4, name: 'Land 4', biome: 4, sea: false, level: 4 });
  assert.equal(sys.st.side['4'], 'offered');
  assert.ok(notes.some(n => n.includes('Frostbitten')));
  // The offered card previews the real reward: XP, gold, gems and a gear tier, the same numbers the
  // started quest will pay.
  const pre = sys.sideRewardPreview(4)!;
  assert.ok(pre.xp > 0 && pre.gold > 0 && pre.gearTier > 0);
  assert.equal(pre.gems, 2);
  assert.ok(!('title' in pre));
  assert.equal(sys.sideRewardPreview('nope'), null);
  assert.ok(sys.startSide(4));
  assert.deepEqual(sys.rewardFor(sys.byId('side:4')!), pre);
  assert.ok(sys.startSide(0));
  assert.equal(sys.startSide(0), false);
  assert.ok(sys.abandon('side:4'));
  assert.equal(sys.st.side['4'], 'offered');
  const q = sys.byId('side:0')!;
  world.reg = 0;
  finish(world, sys, q);
  const gems0 = game.gems?.n ?? 0, gold0 = game.gold, pre0 = sys.rewardFor(q);
  const order: string[] = [];
  sys.onClaimed = () => order.push('hook');
  const r = sys.claim('side:0', p => order.push(`paid ${p.gems}`))!;
  assert.deepEqual(order, ['paid 1', 'hook'], 'the reward popup comes before the claim hook');
  assert.equal(r.gems, 1);
  assert.equal(game.gems?.n, gems0 + 1, 'gems paid');
  assert.ok(r.gear, 'a gear piece');
  assert.ok(game.gold >= gold0 + pre0.gold, 'gold paid');
  assert.equal(sys.st.titles.length, 0, 'no title earned');
  assert.equal(sys.st.title, null);
  assert.equal(sys.claim('side:0'), null, 'paid once');
  assert.equal(sys.st.side['0'], 'done');
  assert.ok(sys.st.cosmetics.includes('banner:0'));
});

test('old saves: titles are ignored, a side quest started for a title pays the new gems reward', () => {
  const game = E.newGame(0, 42);
  const { sys } = setup({ game });
  assert.ok(sys.startSide(0));
  const q = sys.byId('side:0')!;
  q.reward = { xpMin: 12, goldMin: 12, gearTier: 0, title: 'Picnic Paladin' };   // as saved before 2026-12-13
  sys.st.titles.push('Lantern-Keeper'); sys.st.title = 'Lantern-Keeper';
  const r = sys.rewardFor(q);
  assert.equal(r.gems, 1);
  assert.ok(!('title' in r));
  const again = setup({ game }).sys;   // reload: leftover title fields load without error
  assert.deepEqual(again.st.titles, ['Lantern-Keeper']);
});

// ---- 9. heading bias -------------------------------------------------------------------------
test('head toward quest: bias follows the tracked objective, cleared when off or already there', () => {
  const { world, sys } = setup();
  const q = makeQuest('go', 'board', 'explore', 'Go', '', 1, [{ kind: 'dungeon', count: 1, targetId: 'dg', p: P(0, 1, 0), label: 'go' }], { xpMin: 1, goldMin: 1 });
  sys.st.quests.push(q);
  sys.track('go');
  sys.tick();
  assert.equal(world.bias, null, 'off by default');
  sys.setAutopilot(true);
  sys.tick();
  assert.deepEqual(world.bias, P(0, 1, 0));
  world.at = P(0, 1, 0);
  sys.tick();
  assert.equal(world.bias, null, 'arrived: no bias');
  world.at = P(1, 0, 0.2);
  sys.tick();
  assert.ok(world.bias);
  sys.setAutopilot(false);
  assert.equal(world.bias, null, 'switched off clears it');
  // Family targets resolve to the nearest region of that family and stop once there.
  sys.setAutopilot(true);
  const fam = makeQuest('f', 'story', 'story', 'F', '', 1, [{ kind: 'region', count: 1, family: 5, label: 'reach' }], { xpMin: 1, goldMin: 1 });
  sys.st.quests.push(fam);
  (sys as unknown as { resolveStep(q: Quest): void }).resolveStep(fam);
  sys.track('f');
  sys.tick();
  assert.deepEqual(world.bias, world.regions[5].p);
  world.reg = 5;
  sys.tick();
  assert.equal(fam.state, 'ready', 'being in the region completes it');
  assert.notDeepEqual(world.bias, world.regions[5].p);
  // A bias set by someone else is never cleared by the quest module.
  sys.setAutopilot(false);
  world.bias = P(0, 0, 1);
  sys.tick();
  assert.deepEqual(world.bias, P(0, 0, 1));
});

// ---- regressions from review ----------------------------------------------------------------
test('review fixes: known wrecks, empty surroundings, clock-back board, fast-travel deliveries, proximity landmarks', () => {
  // Looted wrecks are never offered; a town with nothing around still builds a board without throwing.
  const w = fakeWorld(42);
  const known = { ...w, isKnown: (id: string) => id === '0:4:1:0' };
  for (let d = 0; d < 40; d++) for (const q of generateBoard(known, PORT, d)) assert.ok(!q.steps.some(o => o.targetId === '0:4:1:0'));
  const empty = { ...w, poisNear: () => [] as Poi[] };
  for (let d = 0; d < 40; d++) { const b = generateBoard(empty, TOWN, d); assert.ok(b.length >= 1 && b.length <= 4); b.forEach(wellFormed); }

  const { world, sys, clock } = setup();
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  const today = sys.board()!.offers.map(o => o.id);
  clock.t -= 86_400_000;
  assert.deepEqual(sys.board()!.offers.map(o => o.id), today, 'setting the clock back shows the same board');
  clock.t += 86_400_000;

  const add = (steps: Quest['steps']) => { const q = makeQuest(`r:${Math.random()}`, 'board', 'deliver', 'D', '', 1, steps, { xpMin: 1, goldMin: 1 }); sys.st.quests.push(q); return q; };
  const deliver = add([{ kind: 'town', count: 1, targetId: 'brindle', label: 'deliver' }]);
  world.bus.emit('town_arrived', { id: 'brindle', name: 'B', regionId: 0, first: false, fastTravel: true });
  assert.equal(deliver.state, 'active', 'fast travel does not deliver');
  world.bus.emit('town_arrived', { id: 'brindle', name: 'B', regionId: 0, first: false, fastTravel: false });
  assert.equal(deliver.state, 'ready', 'walking in does');

  const visit = add([{ kind: 'landmark', count: 1, targetId: 'lm-known', p: P(0, 1, 0), label: 'visit' }]);
  sys.tick();
  assert.equal(visit.state, 'active');
  world.at = P(0, 1, 0);
  sys.tick();
  assert.equal(visit.state, 'ready', 'arriving at an already-discovered landmark completes the step');
});

test('review fixes: overnight offline credit lands on today\'s dailies; first install ignores an old away summary', () => {
  const { game, sys, clock } = setup();
  const yesterday = sys.st.dailyIds.slice();
  clock.t = Date.UTC(2026, 11, 8, 13, 0); // next morning
  game.pending = { seconds: 36000, effective: 30000, xp: 1, gold: 1, kills: 400, loot: [], level: 1, capped: false, walked: 600, found: [] };
  sys.syncOffline();
  assert.notDeepEqual(sys.st.dailyIds, yesterday, 'rolled over before crediting');
  const travel = sys.quests.find(q => q.source === 'daily' && q.steps[0].kind === 'travel');
  if (travel) assert.ok(travel.have > 0 || travel.state === 'ready', 'today\'s travel daily got the walk');

  const g = E.newGame(0, 5);
  g.pending = { seconds: 36000, effective: 30000, xp: 1, gold: 1, kills: 999, loot: [], level: 1, capped: false, walked: 600, found: [] };
  assert.deepEqual(loadQuestSave(g, 0).off, { kills: 999, walked: 600 });
});

test('old saves: travel and ocean quests in "tiles" load reading "paces"', () => {
  const q = (id: string, kind: string, label: string, blurb: string) => ({ id, source: 'board', type: 't', title: 'T', blurb, steps: [{ kind, count: 1, label }], step: 0, have: 0, state: 'active', reward: { xpMin: 1, goldMin: 1 } });
  const g = E.newGame(0, 9);
  g.modules = { quests: { version: 1, quests: [
    q('t', 'travel', 'Travel 300 tiles', 'Stretch those legs.'),
    q('o', 'ocean', 'Cross 200+ tiles of ocean', '"Across" means at least 200 tiles of open sea.'),
    q('k', 'kill', 'k', 'Count the warm tiles.'),
  ] } };
  const [t, o, k] = loadQuestSave(g, 0).quests;
  assert.equal(t.steps[0].label, 'Travel 300 paces');
  assert.equal(o.steps[0].label, 'Cross 200+ paces of ocean');
  assert.equal(o.blurb, '"Across" means at least 200 paces of open sea.');
  assert.equal(k.blurb, 'Count the warm tiles.');
});

test('review fixes: malformed side map and objectives are repaired on load', () => {
  const g = E.newGame(0, 9);
  const side0 = { id: 'side:0', source: 'side', type: 'side', title: 'S', steps: [{ kind: 'kill', count: 3, label: 'k' }], step: 0, have: 0, state: 'active', reward: { xpMin: 1, goldMin: 1 } };
  const evil = { ...side0, id: 'b:x', source: 'board', steps: [{ kind: 'kill', count: 3, label: 'k', monsterType: 7 }] };
  g.modules = { quests: { version: 1, quests: [side0, evil], side: { 0: 'offered', 3: 'active' } } };
  const st = loadQuestSave(g, 0);
  assert.deepEqual(st.quests.map(q => q.id), ['side:0'], 'non-string monsterType dropped');
  assert.equal(st.side['0'], 'active', 'a side quest present means its chain is active');
  assert.equal(st.side['3'], 'offered', 'an active chain without its quest is offered again');
});

// ---- job unlocks (jobs branch bridge) -------------------------------------------------------
test('job unlocks: reward unlocks queue until the jobs bridge is wired, then deliver once; flags are readable', async () => {
  const { setQuestJobsBridge } = await import('../src/quests/jobs-bridge');
  const { questFlags, hasQuestFlag } = await import('../src/quests/flags');
  const { JOB_CHAINS } = await import('../src/quests/side');
  setQuestJobsBridge(null);
  const { world, game, sys } = setup();
  // Job trials are offered on entering their family's lands and grant the jobs branch's exact flags.
  assert.deepEqual(JOB_CHAINS.map(c => c.reward.unlocks![0]), [
    { type: 'flag', flag: 'quest:lost_verse' }, { type: 'flag', flag: 'quest:pact_of_stone' },
    { type: 'flag', flag: 'quest:oath_of_shadow' }, { type: 'flag', flag: 'quest:trial_of_the_spire' },
  ]);
  for (const c of JOB_CHAINS) for (const o of c.steps) if (o.monsterType) assert.ok(rosterTypes(c.family).includes(o.monsterType));
  world.reg = 3;
  world.bus.emit('region_entered', { regionId: 3, name: 'Fen', biome: 3, sea: false, level: 3 });
  assert.equal(sys.st.side['job:lost_verse'], 'offered');
  const trialPre = sys.sideRewardPreview('job:lost_verse')!;
  assert.ok(trialPre.xp > 0 && trialPre.gold > 0);
  assert.equal(trialPre.gems, 2);
  assert.deepEqual(trialPre.unlocks, [{ type: 'flag', flag: 'quest:lost_verse' }]);
  assert.ok(sys.startSide('job:lost_verse'));
  const trial = sys.byId('side:job:lost_verse')!;
  assert.equal(trial.type, 'job_trial');
  finish(world, sys, trial);
  const r = sys.claim(trial.id)!;
  assert.deepEqual(r.unlocks, [{ type: 'flag', flag: 'quest:lost_verse' }]);
  assert.ok(hasQuestFlag(game, 'quest:lost_verse'), 'flag readable without the bridge');
  assert.ok(questFlags(game).completedQuests.has('side:job:lost_verse'));
  assert.equal(questFlags(game).typeCounts['side:job_trial'], 1);
  // A direct unlockJob reward (extensible union).
  const q = makeQuest('b:x', 'board', 'hunt', 'X', '', 1, [{ kind: 'kill', count: 1, label: 'k' }], { xpMin: 1, goldMin: 1, unlocks: [{ type: 'unlockJob', jobId: 'redmage' }] });
  sys.st.quests.push(q);
  finish(world, sys, q);
  sys.claim('b:x');
  assert.equal(sys.st.jobGrants.length, 2, 'queued while the jobs module is not wired');
  const got: string[] = [];
  setQuestJobsBridge({ unlockJob: (_g, id) => got.push(`job:${id}`), setFlag: (_g, f) => got.push(`flag:${f}`) });
  assert.deepEqual(got, ['flag:quest:lost_verse', 'job:redmage'], 'delivered on registration');
  assert.equal(sys.st.jobGrants.length, 0);
  setQuestJobsBridge({ unlockJob: (_g, id) => got.push(`again:${id}`) });
  assert.equal(got.length, 2, 'delivered exactly once');
  setQuestJobsBridge(null);
  // Old quest saves without the new fields get defaults.
  const old = E.newGame(0, 3); old.modules = { quests: { version: 1, titles: ['T'] } };
  const st = loadQuestSave(old, 0);
  assert.deepEqual([st.flags, st.completedQuests, st.jobGrants, st.typeCounts], [[], [], [], {}]);
});

test('jobs wired: a claimed trial and an old save’s queued grant unlock their jobs on the next refresh', async () => {
  const { setQuestJobsBridge } = await import('../src/quests/jobs-bridge');
  const { jobsQuestBridge, refreshUnlocks } = await import('../src/jobs/progression');
  const { jobsState } = await import('../src/jobs/state');
  try {
    setQuestJobsBridge(jobsQuestBridge);
    const { world, game, sys } = setup();
    world.reg = 3;
    world.bus.emit('region_entered', { regionId: 3, name: 'Fen', biome: 3, sea: false, level: 3 });
    assert.ok(sys.startSide('job:lost_verse'));
    const trial = sys.byId('side:job:lost_verse')!;
    finish(world, sys, trial);
    sys.claim(trial.id);
    assert.ok(!jobsState(game).unlocked.includes('bard'), 'refreshUnlocks reports it');
    assert.deepEqual(refreshUnlocks(game), ['bard']);
    // A save from before the wiring: the grant is still queued, and installing the quests delivers it.
    const old = E.newGame(0, 3);
    old.modules = { quests: { version: 1, flags: ['quest:lost_verse'], jobGrants: [{ type: 'flag', flag: 'quest:lost_verse' }] } };
    const loaded = setup({ game: old });
    assert.equal(loaded.sys.st.jobGrants.length, 0);
    assert.deepEqual(refreshUnlocks(old), ['bard']);
  } finally { setQuestJobsBridge(null); }
});

test('farm mode suppresses the quest heading bias', () => {
  const { world, game, sys } = setup();
  const q = makeQuest('fm', 'board', 'clear', 'F', '', 1, [{ kind: 'dungeon', count: 1, targetId: 'dg', p: P(0, 1, 0), label: 'go' }], { xpMin: 1, goldMin: 1 });
  sys.st.quests.push(q);
  sys.track('fm');
  sys.setAutopilot(true);
  game.world = { p: world.at, f: P(0, 0, 1) };
  sys.tick();
  assert.ok(world.bias);
  (game.world as { farm?: boolean }).farm = true;
  sys.tick();
  assert.equal(world.bias, null);
});

test('Proof of Courage (main quest 5): no Renown gate; the boss and the claim set quest:proof_of_courage', async () => {
  const { setQuestJobsBridge } = await import('../src/quests/jobs-bridge');
  const { hasQuestFlag } = await import('../src/quests/flags');
  const m = MAIN.find(c => c.title === 'Proof of Courage')!;
  assert.ok(m.steps.some(s => s.role === 'boss'), 'the trial needs active play');
  const got: string[] = [];
  setQuestJobsBridge({ unlockJob: () => {}, setFlag: (_g, f) => got.push(f) });
  const { world, game, sys } = setup();
  game.renown = 0;
  E.armoryState(game).visited = E.MAX_TIER;   // every armory walked into: no armory steps in the way
  game.world = { p: world.at, f: P(0, 0, 1), vehicles: { canoe: 1, ship: 1, airship: 1, m: 1 } };   // nor a vehicle's maker
  sys.st.quests = sys.st.quests.filter(q => q.source !== 'story');
  sys.st.story.chapter = m.n - 1;
  sys.tick();
  const q = sys.byId(`main:${m.n}`)!;
  assert.ok(q, 'issued at once: the distance rings gate the story, not Renown');
  assert.equal(sys.storyGate(), null);
  // The boss is a dungeon clear: credit while away never moves it.
  const boss = q.steps.findIndex(o => o.kind === 'dungeon');
  for (const o of q.steps.slice(0, boss)) { world.at = o.p!; sys.tick(); }   // the stops on the road, in order
  assert.equal(q.step, boss, 'parked at the boss door');
  world.bus.emit('dungeon_cleared', { id: 'elsewhere', name: 'D', regionId: 0 });
  assert.equal(q.step, boss, 'another dungeon does not count');
  finish(world, sys, q);
  sys.claim(q.id);
  assert.ok(hasQuestFlag(game, 'quest:proof_of_courage'));
  assert.deepEqual(got, ['quest:proof_of_courage']);
  assert.ok(sys.byId(`main:${m.n + 1}`), 'story continues');
  setQuestJobsBridge(null);
});

test('the last main quest is the Starforge at the antipode; after it the story is done and the world stays open', () => {
  const { world, sys } = setup();
  sys.st.quests = sys.st.quests.filter(q => q.source !== 'story');
  sys.st.story.chapter = MAIN.length - 1;
  sys.tick();
  const q = sys.byId(`main:${MAIN.length}`)!;
  assert.ok(q.steps.some(o => o.targetId === STARFORGE_ID), 'the final site is the Starforge');
  finish(world, sys, q);
  sys.claim(q.id);
  assert.ok(sys.st.story.done);
  sys.tick();
  assert.equal(sys.mainQuest, null, 'free roam: no main quest');
});

test('town interiors: the quest board and townsfolk speak for quests; nothing is accepted or claimed; other hooks still run', async () => {
  const { installQuestTalk, compassTo } = await import('../src/quests/talk');
  const { world, sys } = setup();
  const notes: string[] = [];
  const hooks: { talk?: import('../src/quests/talk').TalkHook } = { talk: role => role === 'smith' ? { line: 'old hook' } : null };
  installQuestTalk(hooks, sys, n => notes.push(n.detail));
  const place = { id: TOWN.townId, kind: 'town' as const, name: 'Mossgate', regionId: 0, ruler: '', npc: 'Board' };
  world.entries.push({ id: TOWN.townId, kind: 'town', name: 'Mossgate', region: 0, p: TOWN.p, at: 1 });
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  const before = sys.st.quests.length;
  const r = hooks.talk!('board', place)!;
  assert.match(r.line, /4 notices posted/);
  r.action!();
  assert.match(notes[0], /4 posted\. Open Quests/);
  assert.equal(sys.st.quests.length, before, 'the board never accepts by itself');
  // A finished quest: the board says so, and it stays unclaimed.
  const q = sys.st.quests.find(x => x.source === 'daily')!;
  finish(world, sys, q);
  assert.match(hooks.talk!('board', place)!.line, /done! Claim/);
  assert.equal(q.state, 'ready');
  assert.match(hooks.talk!('innkeeper', place)?.line ?? '', /errand/);
  assert.match(hooks.talk!('priest', place)?.line ?? '', /Next for you/);
  assert.equal(hooks.talk!('smith', place)?.line, 'old hook', 'unhandled roles fall through to the previous hook');
  assert.equal(hooks.talk!('sage', { ...place, kind: 'castle' }), null, 'the trial sage stays silent outside the trial');
  // Compass words are relative to the planet's north pole (home).
  assert.equal(compassTo(P(1, 0, 0), P(1, 0, 0.1), P(0, 0, 1)), 'north');
  assert.equal(compassTo(P(1, 0, 0), P(1, 0.1, 0), P(0, 0, 1)), 'east');
});

// ---- quest Go button -------------------------------------------------------------------------
test('Go: tracks the quest, turns head to quest on, wins over Walk there; Stop turns it off', () => {
  const { world, sys } = setup();
  let dest: { id: string; name: string; p: V3; story?: boolean } | null = { id: 'elsewhere', name: 'Elsewhere', p: P(0, 0, 1) };
  world.destination = () => dest;
  world.setDestination = d => { dest = d; };
  const q = makeQuest('go', 'board', 'explore', 'Go', '', 1, [{ kind: 'landmark', count: 1, targetId: '0:3:2:0', p: P(0, 1, 0), label: 'Reach The Moon Well' }], { xpMin: 1, goldMin: 1 });
  sys.st.quests.push(q);
  const daily = sys.st.quests.find(x => x.source === 'daily')!;
  assert.equal(sys.canGo(daily), false, 'a daily with no place gets no Go');
  assert.equal(sys.go(daily.id), false);
  assert.equal(sys.canGo(q), true);
  assert.equal(sys.heading(q), false);
  assert.equal(sys.go('go'), true);
  assert.equal(sys.st.tracked, 'go');
  assert.equal(sys.st.autopilot, true);
  assert.equal(dest, null, 'an explicit Go replaces an earlier Walk there');
  assert.deepEqual(world.bias, P(0, 1, 0), 'the party leans toward it at once');
  assert.equal(sys.heading(q), true);
  assert.equal(sys.headingQuest()?.id, 'go');
  assert.equal(sys.goName(q), 'The Moon Well');
  sys.stopGoing();
  assert.equal(sys.st.autopilot, false);
  assert.equal(world.bias, null);
  assert.equal(sys.heading(q), false);
  // Already there: nothing to walk to, no Go.
  world.at = P(0, 1, 0);
  assert.equal(sys.canGo(q), false);
});

test('Go on another quest: the story walk steps aside; Stop on the story pauses its walk until Go', () => {
  const { world, sys } = setup();
  let dest: { id: string; name: string; p: V3; story?: boolean; then?: unknown[] } | null = null;
  world.destination = () => dest as never;
  world.setDestination = d => { dest = d; };
  const story = makeQuest('main:99', 'story', 'story', 'Word', '', 1, [{ kind: 'reach', count: 1, targetId: 'brook', p: P(0, -1, 0), label: 'Walk to Brookmere' }], { xpMin: 1, goldMin: 1 });
  sys.st.quests = sys.st.quests.filter(x => x.source !== 'story');
  sys.st.quests.unshift(story);
  sys.tick();
  assert.equal(dest?.story, true, 'the story walks on its own');
  assert.equal(sys.headingQuest()?.id, story.id);
  assert.equal(sys.goName(story), 'Brookmere', 'falls back to the place in the sentence');
  const side = makeQuest('side:x', 'side', 'side', 'Picnic', '', 1, [{ kind: 'landmark', count: 1, family: 5, p: P(0, 1, 0), label: 'Return the embers to a landmark' }], { xpMin: 1, goldMin: 1 });
  sys.st.quests.push(side);
  assert.equal(sys.go(side.id), true);
  sys.tick();
  assert.equal(dest, null, 'the story walk steps aside');
  assert.deepEqual(world.bias, P(0, 1, 0));
  assert.equal(sys.goName(side), FAMILY_LANDS[5]);
  // Back to the story, then Stop: its walk waits.
  assert.equal(sys.go(story.id), true);
  sys.tick();
  assert.equal(dest?.story, true);
  sys.stopGoing();
  sys.tick();
  assert.equal(dest, null, 'Stop holds the story walk');
  assert.equal(sys.headingQuest(), null);
  assert.equal(sys.go(story.id), true);
  sys.tick();
  assert.equal(dest?.story, true, 'Go resumes it');
});

test('board: an errand already active is not offered again (another day or town rolls the same one)', () => {
  const { world, sys } = setup();
  world.at = P(1, 0.0099, 0.2);
  world.entries.push({ id: TOWN.townId, kind: 'town', name: 'Mossgate', region: 0, p: TOWN.p, at: 1 });
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  const offer = sys.board()!.offers[0];
  assert.ok(sys.accept(offer.id));
  // The same errand again under another day's id (as tomorrow's board or a neighbour's could roll it).
  const again = { ...structuredClone(offer), id: offer.id.replace(/:\d+:(\d+)$/, ':99999:$1') };
  (sys as any).boardCache.offers.push(again);
  assert.ok(!sys.board()!.offers.some(o => o.id === again.id), 'the duplicate errand is hidden');
  assert.equal(questKey(again), questKey(offer));
});

test('board: a quest the party has far outgrown drops on its own; one taken back home stays', () => {
  const { world, sys, notes } = setup();
  world.at = P(1, 0.0099, 0.2);
  world.entries.push({ id: TOWN.townId, kind: 'town', name: 'Mossgate', region: 0, p: TOWN.p, at: 1 });
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  const id = sys.board()!.offers[0].id;
  assert.ok(sys.accept(id));
  assert.equal(sys.byId(id)!.tier, 1);
  world.at = P(0, 1, 0);       // far off; the quest's own places stay at its old level
  const here = (lv: number) => { world.levelAt = p => p === world.at ? lv : 1.4; };
  here(3.9);                   // two levels on: still kept
  sys.tick();
  assert.ok(sys.byId(id), 'a modest gap keeps the quest');
  here(4.2);                   // three levels on: dropped, with a note, and the tracker moves on
  sys.tick();
  assert.equal(sys.byId(id), undefined);
  assert.ok(notes.includes('Quest dropped'));
  assert.notEqual(sys.st.tracked, id);
  assert.ok(sys.byId('main:1'), 'the story quest never drops');
});

test('outlevelled quests disappear: board offers, taken board quests and side offers (Todd 2026-12-22)', () => {
  const { world, game, sys, notes } = setup();
  world.at = P(1, 0.0099, 0.2);
  world.entries.push({ id: TOWN.townId, kind: 'town', name: 'Mossgate', region: 0, p: TOWN.p, at: 1 });
  world.bus.emit('town_arrived', { id: TOWN.townId, name: 'Mossgate', regionId: 0, first: false, fastTravel: false });
  const offers = sys.board()!.offers.length;
  assert.ok(offers > 1 && sys.sideOffers().length > 0, 'a new party sees them');
  const id = sys.board()!.offers[0].id;
  assert.ok(sys.accept(id));
  for (const h of game.heroes) h.level = 40;
  sys.tick();                  // still in the same easy lands
  assert.equal(sys.byId(id), undefined);
  assert.ok(notes.includes('Quest dropped'));
  assert.equal(sys.board()!.offers.length, 0);
  assert.equal(sys.sideOffers().length, 0);
  assert.ok(sys.byId('main:1') && sys.activeOf('daily').length, 'story and dailies stay');
  world.levelAt = () => 7;     // lands that suit the party: side quests are back
  assert.ok(sys.sideOffers().length > 0);
});

test('flying over a quest\'s place does not reach it: the step waits for the party on the ground (Todd 2026-12-27)', () => {
  const f = setup();
  const at = P(0, 1, 0);
  for (const kind of ['landmark', 'reach'] as const) {
    const q = makeQuest(`air:${kind}`, 'side', 'side', 'Air', '', 1, [{ kind, count: 1, targetId: `air-${kind}`, p: at, label: 'Go there' }], { xpMin: 1, goldMin: 1 });
    q.state = 'active';
    f.sys.st.quests.push(q);
  }
  const done = () => f.sys.st.quests.filter(q => q.id.startsWith('air:') && q.state === 'active').length;
  f.game.world = { p: at, f: P(1, 0, 0), flight: { to: at, name: 'Far' } } as E.Game['world'];
  f.world.at = at;
  f.sys.tick();
  assert.equal(done(), 2, 'both still open in the air');
  f.game.world!.flight = undefined;
  f.sys.tick();
  assert.equal(done(), 0, 'both reached on the ground');
});
