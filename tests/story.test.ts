// Main story pacing (design §12): the 30-day walk to the Starforge, the boss gate, stalls,
// local notification planning, and placing old saves on the new story.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { EventBus } from '../src/bigworld/events';
import { danger, planet } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { campsOf, unlockCamp } from '../src/bigworld/camps';
import { LEGS, PLANET_SCALE, IDLE_PACE, STORY_DAYS } from '../src/bigworld/pacing';
import { STARFORGE_ID, placeById } from '../src/bigworld/places';
import { angle, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { storyRoute, wayRound } from '../src/bigworld/story-route';
import { etaSeconds, roadPace } from '../src/bigworld/travel';
import { poisAround, type QuestWorld, type StoryDest } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
import { hasQuestFlag } from '../src/quests/flags';
import { MAIN } from '../src/quests/story';
import { STORY_SPINE } from '../src/quests/types';
import { forecast } from '../src/notify/forecast';
import { afterQuiet, DEFAULT_NOTIFY, isQuiet, MAX_PLANNED, NOTIFY_IDS, planNotifications, type ForecastEvent } from '../src/notify/plan';
import { simulateStory } from '../tools/story-sim';

// ---- the tuning table ----------------------------------------------------------------------
test('tuning table: legs in order, tutorial minutes away, then ~1 day, then 5-7 day legs to the antipode in ~30 days', () => {
  assert.equal(PLANET_SCALE, 100);
  assert.equal(STORY_DAYS, 30);
  for (let k = 1; k < LEGS.length; k++) assert.ok(LEGS[k].day >= LEGS[k - 1].day, `leg ${k + 1} in order`);
  const tut = LEGS.filter(l => l.chapter === 1);
  assert.ok(tut.length >= 2 && tut.length <= 4, 'two to four tutorial quests');
  for (const l of tut) assert.ok(l.tiles! / IDLE_PACE < 30 * 60, `tutorial leg ${l.n}: a few minutes' walk`);
  const long = LEGS.filter(l => l.chapter >= 3);
  for (let k = 1; k < long.length; k++) { const gap = long[k].day - long[k - 1].day; assert.ok(gap >= 5 && gap <= 7, `leg ${long[k].n}: ${gap} days`); }
  assert.equal(LEGS.at(-1)!.site, 'final');
  // The route sits on the real planet: the sites go outward and end at the Starforge near the antipode.
  for (const seed of [7, 1337, 42]) {
    const route = storyRoute(seed), spawn = planet(seed).spawn;
    assert.equal(route.length, LEGS.length);
    assert.equal(route.at(-1)!.site.id, STARFORGE_ID);
    assert.ok(angle(route.at(-1)!.site.p, spawn) / Math.PI > 0.93, 'Starforge near the antipode');
    for (const leg of route.filter(r => r.spec.s && r.spec.s < 1)) assert.ok(Math.abs(wayRound(seed, leg.site.p) - leg.spec.s!) < 0.1, `quest ${leg.spec.n} site at ~${leg.spec.s}`);
    // Ch2 is hours of straight travel from home: the rest of its day is levelling up to its threat.
    const ch2 = etaSeconds(seed, spawn, route[3].site.p) / 86400;
    assert.ok(ch2 > 0.05 && ch2 < 1, `ch2 ~${ch2.toFixed(2)} days`);
  }
});

// ---- the 30-day sim --------------------------------------------------------------------------
// (Seed 42, not 1337: there the walk to Veilbrook City can board a ship round the world: IDLE-150.)
for (const seed of [7, 42]) {
  test(`30-day story sim (seed ${seed}): a player who checks in 1-2 times a day finishes in about a month, with a few stalls`, () => {
    const r = simulateStory(seed, 36);
    assert.ok(r.finished !== null, 'the Starforge falls');
    assert.ok(r.finished! >= 24 && r.finished! <= 33, `finished on day ${r.finished!.toFixed(1)}`);
    assert.equal(r.legs.length, MAIN.length);
    assert.ok(r.legs.filter(l => l.chapter === 1).every(l => l.day < 1), 'the tutorial is done on day 1');
    assert.ok(r.legs[3].day >= 0.5 && r.legs[3].day <= 3, `chapter 2 on day ${r.legs[3].day.toFixed(1)}`);
    for (let k = 5; k < r.legs.length; k++) {
      const gap = r.legs[k].day - r.legs[k - 1].day;
      // (The last quest is flown: the airship came with the one before.)
      assert.ok(gap >= (k === r.legs.length - 1 ? 0.5 : 2) && gap <= 9, `quest ${r.legs[k].n} took ${gap.toFixed(1)} days`);
    }
    // A few stalls at most; seed 7's single one went away when steep slopes became cliff (mountains
    // pass 3: the away walk takes other ground), so none is fine too. The quest days are unchanged.
    assert.ok(r.stalls >= 0 && r.stalls <= 12, `stalls ${r.stalls}`);
    assert.equal(r.offlineBossFights, 0, 'a main boss is never fought while away');
  });
}

test('offline and idle are not quite enough: a player who never spends, or never comes back, does not finish', () => {
  const ns = simulateStory(7, 36, 'nospend');
  assert.equal(ns.finished, null);
  // (2026-12-27: gear adds up to +60%, not x120, and heroes level up by themselves, so not spending costs about two
  // weeks instead of stopping the party at quest 4: the last quest falls on day 46, the spender's on day 30.)
  assert.ok(ns.legs.length < MAIN.length, `never-spending player finished ${ns.legs.length} quests`);
  assert.ok(!ns.legs[7] || ns.legs[7].day > 31, `never-spending player's quest 8 on day ${ns.legs[7]?.day.toFixed(1)}, when the spender's story is over`);
  const idle = simulateStory(7, 34, 'idle');
  assert.equal(idle.finished, null);
  assert.ok(idle.legs.length < MAIN.length - 3, `idle player finished ${idle.legs.length} quests`);
});

// ---- boss gate and stalls ------------------------------------------------------------------------
test('boss gate: an idle walk parks the party safely at the boss door and never fights it', () => {
  const seed = 7, route = storyRoute(seed), leg = route[4];
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  g.heroes.forEach(h => h.level = 45);
  g.gear.forEach(r => { r.tier = 6; });
  // Start a few hours short of the door.
  const p = walk(leg.site.p, tangent(leg.site.p, planet(seed).spawn), -3000).p;
  g.world.p = p; g.world.f = tangent(p, leg.site.p);
  g.world.dest = { id: leg.site.id, name: leg.site.name, p: leg.site.p, story: true, hold: true };
  const r = offlineWalk(g, 2 * 86400, 1e12, Infinity, { coarse: true });
  assert.equal(r.arrived, leg.site.name);
  assert.ok(angle(g.world.p, leg.site.p) * RADIUS < 5, 'waiting at the door');
  assert.ok(g.world.dest?.hold, 'the door stays the destination');
  assert.ok(r.journal?.some(j => /waits for you/.test(j.text)));
  // Staying put for days longer changes nothing: the boss is the player's.
  offlineWalk(g, 3 * 86400, 1e12 + 2 * 86400_000, Infinity, { coarse: true });
  assert.ok(angle(g.world.p, leg.site.p) * RADIUS < 5);
});

test('stall: when power < threat the party stops pushing on, farms the last safe ground, and says where it is stuck', () => {
  const seed = 7, route = storyRoute(seed), spawn = planet(seed).spawn;
  const weak = E.newGame(0, seed);
  weak.world = freshWorld(seed);
  const target = route[5].site;
  weak.world.dest = { id: target.id, name: target.name, p: target.p, story: true };
  const r = offlineWalk(weak, 30 * 86400, 1e12, Infinity, { coarse: true });
  assert.ok((r.stalled ?? 0) > 120 * 3600, `stalled ${Math.round((r.stalled ?? 0) / 3600)} h of 24`);
  assert.ok(r.stuck, 'stuck near a named place');
  assert.ok(danger(seed, weak.world.p, spawn) <= E.partyPower(weak) + 1, 'stopped where the party can still win');
  // Stronger (upgraded) parties get much farther in the same time (distance levels, 2026-12-12: the wall sits at the ring where power < level, so a fresh party is held at Lv 3-4 for days).
  const strong = E.newGame(0, seed);
  strong.world = freshWorld(seed);
  strong.heroes.forEach(h => h.level = 45);
  strong.gear.forEach(r => { r.tier = 6; });
  strong.world.dest = { ...weak.world.dest };
  const s = offlineWalk(strong, 30 * 86400, 1e12, Infinity, { coarse: true });
  assert.ok(s.walked > r.walked * 1.5, `upgraded party walked ${s.walked} vs ${r.walked}`);
  // Stalled time is paid at STALL_RATE: the away rewards of a stuck day are smaller.
  const a = E.newGame(0, seed), b = E.newGame(0, seed);
  a.world = freshWorld(seed); b.world = freshWorld(seed);
  // (distance levels, 2026-12-12: a fresh party out-grows the early rings on the way to quest 6, so send it for the far side)
  const far = route[8].site;
  b.world.dest = { id: far.id, name: far.name, p: far.p, story: true };
  a.stamp = b.stamp = 1e12;
  E.settleAbsence(a, 1e12 + 3 * 86400_000);
  E.settleAbsence(b, 1e12 + 3 * 86400_000);
  assert.ok((b.pending!.stalled ?? 0) > 0);
});

// ---- notifications ----------------------------------------------------------------------------
const EST = () => -300; // UTC-5, minutes east
const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour + 5, 0); // local EST hour

test('notifications: quiet hours 10pm-8am move to 8am; priority, one per id, a small cap; off means none', () => {
  assert.ok(isQuiet(at(7, 23), DEFAULT_NOTIFY, EST));
  assert.ok(isQuiet(at(7, 3), DEFAULT_NOTIFY, EST));
  assert.ok(!isQuiet(at(7, 8), DEFAULT_NOTIFY, EST));
  assert.ok(!isQuiet(at(7, 21.5), DEFAULT_NOTIFY, EST));
  assert.equal(afterQuiet(at(7, 23), DEFAULT_NOTIFY, EST), at(8, 8));
  assert.equal(afterQuiet(at(8, 2), DEFAULT_NOTIFY, EST), at(8, 8));
  assert.equal(afterQuiet(at(7, 15), DEFAULT_NOTIFY, EST), at(7, 15));
  const now = at(7, 12);
  const ev: ForecastEvent[] = [
    { at: at(7, 11), kind: 'arrive', place: 'Past' },                       // already happened
    { at: at(7, 18), kind: 'milestone', place: 'Gloomspire', pct: 0.25 },
    { at: at(8, 1), kind: 'arrive', place: 'Brindleford' },                // night: moved to 8am
    { at: at(8, 3), kind: 'boss', place: 'Gloomspire' },                   // night: 8am too, and wins
    { at: at(8, 14), kind: 'milestone', place: 'Gloomspire', pct: 0.5 },
    { at: at(9, 9), kind: 'milestone', place: 'Gloomspire', pct: 0.75 },
    { at: at(9, 10), kind: 'stuck', place: 'Old Fen' },
  ];
  const plan = planNotifications(ev, DEFAULT_NOTIFY, now, EST);
  assert.ok(plan.length <= MAX_PLANNED);
  assert.deepEqual(plan.map(p => p.kind), ['milestone', 'boss', 'milestone', 'milestone']);
  assert.equal(plan[1].at, at(8, 8));
  assert.equal(plan[1].title, 'Your party is about to reach Gloomspire');
  assert.equal(plan[0].title, '25% of the way to Gloomspire');
  assert.equal(new Set(plan.map(p => p.id)).size, plan.length, 'distinct ids');
  assert.equal(plan[0].id, NOTIFY_IDS.milestone);
  for (const p of plan) assert.ok(!isQuiet(p.at, DEFAULT_NOTIFY, EST), 'never in quiet hours');
  assert.deepEqual(planNotifications(ev, { ...DEFAULT_NOTIFY, on: false }, now, EST), []);
  // Messages carry the place names.
  const one = planNotifications([{ at: at(7, 13), kind: 'stuck', place: 'Old Fen' }], DEFAULT_NOTIFY, now, EST);
  assert.equal(one[0].title, 'Your party is stuck near Old Fen');
  assert.match(one[0].body, /upgrade/);
  assert.equal(planNotifications([{ at: at(7, 13), kind: 'arrive', place: 'Brookmere' }], DEFAULT_NOTIFY, now, EST)[0].title, 'Your party is about to reach Brookmere');
});

test('notification forecast: the same walk run ahead predicts leg milestones and the boss door, without touching the save', () => {
  const seed = 7, route = storyRoute(seed), leg = route[4];
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  g.heroes.forEach(h => h.level = 45);
  g.gear.forEach(r => { r.tier = 6; });
  const p = walk(leg.site.p, tangent(leg.site.p, planet(seed).spawn), -60_000).p;
  g.world.p = p; g.world.f = tangent(p, leg.site.p);
  // Castle camps: a party that walked out this far has made camp on the way (a wipe regroups there, not at home).
  const here = danger(seed, p, planet(seed).spawn);
  for (const c of campsOf(seed)) if (c.danger <= here && angle(c.p, p) * RADIUS < 150_000) unlockCamp(seed, g.world, c.id);
  g.world.dest = { id: leg.site.id, name: leg.site.name, p: leg.site.p, story: true, hold: true };
  const before = JSON.stringify(g);
  const now = 1e12;
  const ev = forecast(g, now);
  assert.equal(JSON.stringify(g), before, 'the save is untouched');
  assert.deepEqual(ev.filter(e => e.kind === 'milestone').map(e => e.pct), [0.25, 0.5, 0.75]);
  const boss = ev.find(e => e.kind === 'boss')!;
  assert.ok(boss, 'boss door predicted');
  assert.equal(boss.place, leg.site.name);
  const hours = (boss.at - now) / 3600_000;
  const eta = etaSeconds(seed, p, leg.site.p, 32, E.partyLevel(g)) / roadPace(g.world.dest) / 3600;   // [level-gap] the party's own pace
  assert.ok(hours > eta * 0.6 && hours < eta * 1.6, `boss in ${hours.toFixed(0)} h, ETA ${eta.toFixed(0)} h`);
  for (let k = 1; k < ev.length; k++) assert.ok(ev[k].at >= ev[k - 1].at, 'in time order');
  // A weak party heading far out: the forecast says it gets stuck.
  const weak = E.newGame(0, seed);
  weak.world = freshWorld(seed);
  weak.world.dest = { id: route[5].site.id, name: route[5].site.name, p: route[5].site.p, story: true };
  assert.ok(forecast(weak, now).some(e => e.kind === 'stuck'));
  // No destination (free roam): nothing to forecast.
  const free = E.newGame(0, seed);
  free.world = freshWorld(seed);
  assert.deepEqual(forecast(free, now), []);
});

// ---- save migration ------------------------------------------------------------------------------
function realWorld(seed: number, at: V3) {
  const pl = planet(seed);
  let dest: StoryDest | null = null;
  const w: QuestWorld & { at: V3 } = {
    seed, at, regions: pl.regions,
    pos: () => w.at,
    region: () => 0,
    levelAt: p => danger(seed, p, pl.spawn),
    poisNear: (p, r) => poisAround(seed, p, r),
    journal: () => [],
    events: new EventBus(),
    getBias: () => null,
    setBias: () => {},
    destination: () => dest,
    setDestination: d => { dest = d; },
  };
  return w;
}
function system(g: E.Game, at: V3) {
  const world = realWorld(g.seed, at);
  const sys = new QuestSystem(g, world, { now: () => 1e12, notify: () => {} });
  sys.start();
  return { sys, world };
}

test('save migration: new games start at quest 1; old-spine saves land on a sensible quest by place and power; nothing breaks', () => {
  const seed = 7, spawn = planet(seed).spawn, route = storyRoute(seed);
  // New game.
  const g0 = E.newGame(0, seed);
  g0.world = freshWorld(seed);
  const a = system(g0, spawn);
  assert.equal(a.sys.st.story.v, STORY_SPINE);
  assert.equal(a.sys.mainQuest?.id, 'main:1');
  assert.ok(a.world.destination!()?.story, 'the story sets "Walk there" on its own');
  // An old 1.x save (spine v1, chapter 4 of the old story), still at home with a weak party.
  const old = E.newGame(0, seed);
  old.world = freshWorld(seed);
  old.modules = { quests: { version: 1, story: { chapter: 4, done: false, beats: [] }, quests: [{ id: 'story:5', source: 'story', type: 'story', title: 'Old', steps: [{ kind: 'kill', count: 3, label: 'kill' }], step: 0, have: 0, state: 'active', reward: { xpMin: 1, goldMin: 1 } }] } };
  const raw = E.readSave(JSON.stringify(old), 1e12);
  const b = system(raw, spawn);
  assert.equal(b.sys.st.story.v, STORY_SPINE);
  // (distance levels, 2026-12-12: quest 4's site is a Lv 2 ring, within even a fresh party's power, so it counts as done too)
  assert.equal(b.sys.st.story.chapter, 4, 'tutorial and the Lv 2 quest 4 counted as done');
  assert.equal(b.sys.mainQuest?.id, 'main:5');
  assert.equal(b.sys.byId('story:5'), undefined, 'the old story quest is gone');
  // A strong old save far out along the route lands past the class-change trial (and keeps it).
  const far = E.newGame(0, seed);
  far.world = freshWorld(seed);
  far.heroes.forEach(h => h.level = 60);
  far.gear.forEach(r => { r.tier = 8; });
  const there = route[6].site.p;
  far.world.p = there;
  far.modules = { quests: { version: 1, story: { chapter: 9, done: false, beats: [] }, quests: [] } };
  const c = system(E.readSave(JSON.stringify(far), 1e12), there);
  assert.ok(c.sys.st.story.chapter >= 5, `placed at chapter index ${c.sys.st.story.chapter}`);
  assert.ok(c.sys.mainQuest && Number(c.sys.mainQuest.id.split(':')[1]) <= MAIN.length);
  assert.ok(hasQuestFlag(c.sys.game, 'quest:proof_of_courage') || c.sys.st.flags.includes('quest:proof_of_courage'), 'class change kept');
  // Placing happens once: a round trip through the save keeps the placed chapter.
  const again = E.readSave(JSON.stringify(c.sys.game), 1e12);
  const d = system(again, there);
  assert.equal(d.sys.st.story.chapter, c.sys.st.story.chapter);
  // The story's places exist in the catalog.
  for (const leg of route) { assert.ok(placeById(seed, leg.site.id)); assert.ok(placeById(seed, leg.giver.id)); }
});
