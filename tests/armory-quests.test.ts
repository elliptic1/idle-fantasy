// Armories on the main quest (Todd, 2026-12-11): "While you're doing the quest, your next quest
// objective will be to visit the next level armory, and then you can start to have stronger weapons
// after that. This is so people don't go through the game and totally miss one of the armories."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { EventBus } from '../src/bigworld/events';
import { danger, planet } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { armoriesOf, armoryHintText, armoryOf, armoryStock, storyArmories, walkText } from '../src/bigworld/armories';
import { placeById } from '../src/bigworld/places';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { storyRoute, wayRound } from '../src/bigworld/story-route';
import { poisAround, type QuestWorld, type StoryDest } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
import { MAIN } from '../src/quests/story';
import { current, type Quest } from '../src/quests/types';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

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
function system(g: E.Game, at = planet(g.seed).spawn) {
  g.world ??= freshWorld(g.seed);
  const world = realWorld(g.seed, at);
  const sys = new QuestSystem(g, world, { now: () => 1e12, notify: noop });
  sys.start();
  return { sys, world };
}
const visit = (g: E.Game, tier: number) => { const st = E.armoryState(g); st.visited = Math.max(st.visited, tier); };

/** Play the main story through, step by step: walk to each place, walk into each armory, clear each boss. */
function playStory(seed: number) {
  const g = E.newGame(0, seed);
  const { sys, world } = system(g);
  const order: number[] = [];
  const perQuest: { id: string; tiers: number[] }[] = [];
  for (let guard = 0; guard < 400 && !sys.st.story.done; guard++) {
    const q = sys.mainQuest as Quest;
    if (q.state === 'ready') { sys.claim(q.id); sys.tick(); continue; }
    if (perQuest.at(-1)?.id !== q.id) perQuest.push({ id: q.id, tiers: q.steps.filter(o => o.kind === 'armory').map(o => o.tier!) });
    const o = current(q)!;
    if (o.kind === 'armory') {
      // Standing at the town is not enough: the step needs the party to walk into the armory.
      world.at = o.p!;
      sys.tick();
      assert.equal(current(q), o, `armory ${o.tier} is not done by standing outside`);
      const d = world.destination!()!;
      assert.equal(d.armory, o.tier, 'auto-walk heads for the armory');
      assert.ok(d.hold && d.story);
      order.push(o.tier!);
      visit(g, o.tier!);
      sys.tick();
      assert.notEqual(current(q), o, `walking into armory ${o.tier} completes the step`);
      continue;
    }
    if (o.kind === 'vehicle') {
      // Water traversal (vehicle-quests.ts): the maker's talk gives the canoe, ship or airship.
      world.at = o.p!;
      sys.tick();
      ((g.world!.vehicles ??= { m: 1 }) as Record<string, number>)[o.vehicle!] = 1;
      world.events.emit('vehicle_unlocked', { id: o.vehicle!, town: 'T' });
      continue;
    }
    world.at = o.p!;
    sys.tick();
    if (current(q) === o && o.kind === 'dungeon') world.events.emit('dungeon_cleared', { id: o.targetId!, name: 'D', regionId: 0 });
    sys.tick();
  }
  assert.ok(sys.st.story.done, 'the story finishes');
  return { order, perQuest, g };
}

for (const seed of [7, 1337, 4242]) {
  test(`main quest chain (seed ${seed}): visits every armory tier, 1 to 8, in order, each on its stretch of the road`, () => {
    const route = storyRoute(seed);
    const owned = storyArmories(seed, route.map(l => [l.giver.p, l.site.p]));
    assert.equal(owned.length, MAIN.length);
    assert.deepEqual(owned.flat(), [1, 2, 3, 4, 5, 6, 7, 8], 'every tier, in order, once');
    assert.deepEqual(owned[0], [1], 'quest 1 starts at the home armory and goes no farther');
    // No quest drags the party far beyond its own road for an armory (the last quest takes the rest).
    for (let k = 0; k < owned.length - 1; k++) {
      const far = Math.max(wayRound(seed, route[k].giver.p), wayRound(seed, route[k].site.p));
      for (const t of owned[k]) assert.ok(wayRound(seed, armoryOf(seed, t)!.place.p) <= far * 1.25 + 0.0021, `T${t} on quest ${k + 1}'s road`);
    }
    const { order, perQuest, g } = playStory(seed);
    assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 7, 8], 'the quests walked into every armory in order');
    assert.deepEqual(perQuest.map(p => p.tiers), owned, 'each quest carries its own armories');
    assert.equal(E.armoryState(g).visited, E.MAX_TIER);
  });
}

test("each tier's stock opens only after the visit; the quest step and the shop both wait for it", () => {
  const g = E.newGame(0, 7);
  g.gold = 1e6;
  const { sys } = system(g);
  const q = sys.mainQuest as Quest;
  assert.equal(current(q)!.kind, 'armory');
  assert.equal(current(q)!.tier, 1);
  assert.match(current(q)!.label, /^Visit the Tier 1 armory in /);
  // Tier 2 can't be bought anywhere before armory 2 is walked into.
  visit(g, 1);
  sys.tick();
  assert.ok(g.gear.every((_, i) => !E.armoryHas(g, i)), 'no Tier 2 yet');
  assert.equal(E.buyAt(g, 0, 2), true, 'buyAt is the shop counter: it works once you are there');
  g.gear[0].tier = 1;
  visit(g, 2);
  assert.ok(g.gear.some((_, i) => E.armoryHas(g, i)), 'armory 2 visited: Tier 2 is in reach');
  assert.equal(armoryStock(g, 2).length, g.gear.length, 'every row has Tier 2 stock');
});

test('the quest walks the party into the armory: live auto-walk enters the town and that completes the step', () => {
  const seed = 7, g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const toasts: string[] = [], shops: { tier: number }[] = [];
  const signals = new Proxy({}, {
    get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : k === 'armoryShop' ? (s: { tier: number }) => shops.push(s) : noop,
  }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  const a = armoryOf(seed, 2)!.place;
  E.armoryState(g).visited = 1;
  W.setDestination({ id: a.id, name: `${a.name} armory`, p: a.p, story: true, hold: true, armory: 2 });
  assert.equal(g.world!.dest!.armory, 2, 'the armory stop is saved with the destination');
  g.world!.p = a.p;
  W.steerToDest(true);
  assert.ok(W.inside, 'walked into the armory town');
  assert.equal(W.inside.plan.armory, 2);
  assert.equal(E.armoryState(g).visited, 2, 'the armory is visited (quest step done, Tier 2 unlocked)');
  assert.ok(toasts.some(t => t.includes(armoryOf(seed, 3)!.place.name)), 'armory 3 is rumoured');
});

test('away: the story walk parks at the armory and waits for you to shop (no passing it by)', () => {
  const seed = 7, g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  E.armoryState(g).visited = 1;
  const a = armoryOf(seed, 2)!.place;
  const near: V3 = g.world.p;
  g.world.dest = { id: a.id, name: `${a.name} armory`, p: a.p, story: true, hold: true, armory: 2, then: [{ id: 'x', name: 'Beyond', p: storyRoute(seed)[8].site.p }] };
  g.heroes.forEach(h => h.level = 40);
  const r = offlineWalk(g, 3 * 86400, 1e12, Infinity, { coarse: true });
  assert.equal(r.arrived, `${a.name} armory`);
  assert.ok(angle(g.world.p, a.p) * RADIUS < 10, 'parked at the armory town');
  assert.equal(g.world.dest?.id, a.id, 'the walk does not go on past it');
  assert.ok(r.journal?.some(j => /Tier 2 gear waits for you/.test(j.text)));
  assert.ok(angle(near, a.p) > 0);
});

test('old saves: tiers up to the best are kept; the active main quest gets only the armories still owed', () => {
  const seed = 7;
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  g.gear[3].tier = 4; g.level = 2;
  delete (g.modules as Record<string, unknown>).armories;
  // An active quest 5 issued before armory steps existed (no armory steps in it).
  const route = storyRoute(seed), leg = route[6];   // distance levels (2026-12-12): Tier 5's armory (~Lv 26, a third of the way round) lies on the way to quest 7's site (s = 0.6), not quest 5's (s = 0.2)
  g.modules = { ...g.modules, quests: { version: 1, story: { chapter: 4, done: false, beats: [], v: 2 }, quests: [{
    id: 'main:7', source: 'story', type: 'story', title: 'Proof of Courage', blurb: '', tier: 7,
    steps: [{ kind: 'reach', count: 1, targetId: leg.site.id, p: leg.site.p, label: 'Walk to it' }, { kind: 'dungeon', count: 1, targetId: leg.site.id, p: leg.site.p, label: 'Boss' }, { kind: 'reach', count: 1, targetId: leg.giver.id, p: leg.giver.p, label: 'Report' }],
    step: 0, have: 0, state: 'active', reward: { xpMin: 1, goldMin: 1 }, acceptedAt: 1,
  }] } };
  const back = E.readSave(JSON.stringify(g), 1e12);
  const st = E.armoryState(back);
  assert.deepEqual([st.visited, st.known], [4, 5], 'no loss of access: Tier 4 still on sale, armory 5 heard of');
  const { sys } = system(back, route[3].site.p);
  const q = sys.byId('main:7')!;
  const tiers = q.steps.filter(o => o.kind === 'armory').map(o => o.tier);
  assert.ok(tiers.length >= 1 && tiers.every(t => t! > 4), `only armories not yet visited: ${tiers}`);
  assert.deepEqual(tiers, [...tiers].sort((a, b) => a! - b!), 'in tier order');
  assert.equal(tiers[0], 5, 'the next armory comes first');
  // Loading again adds nothing twice.
  const again = system(E.readSave(JSON.stringify(sys.game), 1e12), route[3].site.p);
  assert.deepEqual(again.sys.byId('main:7')!.steps.filter(o => o.kind === 'armory').map(o => o.tier), tiers);
  // A save that has visited every armory gets no armory steps at all.
  const done = E.newGame(0, seed);
  E.armoryState(done).visited = 8;
  assert.ok(!system(done).sys.mainQuest!.steps.some(o => o.kind === 'armory'));
});

test("Heroes screen hint: 'Tier 3 armory: Duskport, 2 days' walk'", () => {
  const a = { tier: 3, place: { ...armoriesOf(7)[2].place, name: 'Duskport' } };
  assert.equal(armoryHintText(a, 2 * 86400).title, 'Tier 3 armory: Duskport, 2 days’ walk');
  assert.equal(armoryHintText(a, 5 * 3600).title, 'Tier 3 armory: Duskport, 5 hours’ walk');
  assert.match(armoryHintText(a, 60).detail, /main quest leads you past it/);
  assert.equal(armoryHintText(null, 0).title, 'Every armory visited');
  assert.equal(walkText(20 * 60), 'under an hour’s walk');
  assert.equal(walkText(3600), '1 hour’s walk');
  assert.equal(walkText(30 * 3600), '30 hours’ walk');
  assert.equal(walkText(40 * 3600), '2 days’ walk');
  assert.equal(walkText(26 * 3600 + 86400 * 0), '26 hours’ walk');
  assert.equal(walkText(1.2 * 86400 + 12 * 3600), '2 days’ walk');
});

// Todd 2026-12-23: the party went in and out of Hearthstead over and over. The new road (2026-12-22) moved the
// armories, but a quest finished on its old road kept its step for the old town, which has no armory now.
test('old saves: an armory step for a town that is no longer that armory is dropped, not walked into for ever', () => {
  const seed = 1337, old = placeById(seed, 'pl:217')!;   // Tier 3's town on the straight road
  assert.notEqual(armoryOf(seed, 3)!.place.id, old.id);
  const stale = { kind: 'armory' as const, count: 1, tier: 3, targetId: old.id, p: old.p, label: `Visit the Tier 3 armory in ${old.name}` };
  const load = (road: number | undefined, steps: 'more' | 'last') => {
    const g = E.newGame(0, seed);
    g.world = freshWorld(seed);
    E.armoryState(g).visited = 2;
    const site = storyRoute(seed)[4].site;
    const rest = [{ kind: 'dungeon', count: 1, targetId: site.id, p: site.p, label: 'Boss' }];
    g.modules = { ...g.modules, quests: { version: 1, story: { chapter: 4, done: false, beats: [], v: 2, ...(road ? { road } : {}) }, quests: [{
      id: 'main:5', source: 'story', type: 'story', title: 'Q', blurb: '', tier: 3, steps: steps === 'more' ? [stale, ...rest] : [stale],
      step: 0, have: 0, state: 'active', reward: { xpMin: 1, goldMin: 1 }, acceptedAt: 1,
    }] } };
    // Beside the quest's dungeon: it is finished on the old road (layRoad leaves it alone).
    const { sys, world } = system(E.readSave(JSON.stringify(g), 1e12), site.p);
    sys.tick();
    return { q: sys.byId('main:5')!, dest: world.destination!() };
  };
  for (const road of [undefined, 2]) {
    const { q, dest } = load(road, 'more');
    assert.ok(q.steps.every(o => o.kind !== 'armory' || o.targetId === armoryOf(seed, o.tier!)!.place.id), 'every armory step names a real armory');
    assert.notEqual(dest?.id, old.id, 'the party is not sent back to the old town');
  }
  assert.equal(load(undefined, 'more').q.steps.length, 1, 'the quest carries on with its own next step');
  assert.equal(current(load(2, 'last').q)!.targetId, armoryOf(seed, 3)!.place.id, 'the only step left goes to the real armory');
});
