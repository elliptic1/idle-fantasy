// Vehicle quests from a block, and the Molten Sea (Todd, 2026-12-12): "There should be a reason you need
// the airship, and lava could be it. Nothing but the airship can cross lava, so the final island that's
// glowing red at the bottom of the world should be reachable ONLY by airship." And: "The first time
// you try to cross the ocean and get the 'can't cross the ocean' message, a 'get the boat' quest should
// pop up ... Same with the airship: the first time lava blocks you, you get a quest to go get the airship."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, Tile, terrain, WATER, planet } from '../src/bigworld/gen';
import { homeOf, placeById, placesOf, STARFORGE_ID } from '../src/bigworld/places';
import { angle, cross, norm, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { freshWorld } from '../src/bigworld/migrate';
import { storyRoute } from '../src/bigworld/story-route';
import { campsOf } from '../src/bigworld/camps';
import { bestLanding, landingVeto, MOAT_WALL, planTrip, STORY_WALK, walkCost } from '../src/bigworld/airship';
import {
  crossesMoat, inMoat, isleCentre, isleDistance, ISLE_R, MOAT_OUT, MOAT_WOB, onForgeIsle,
} from '../src/bigworld/ember-isle';
import { classifyWater, crossesOcean, passableWalk, walkTiles, type Vehicles } from '../src/bigworld/water';
import { errandId, errandTown, vehicleQuest, vehicleQuests } from '../src/bigworld/vehicle-quests';
import { planGemTravel } from '../src/gemtravel';
import { LongRoute } from '../src/bigworld/route';
import { EventBus, type WorldEvents } from '../src/bigworld/events';
import type { QuestWorld, StoryDest } from '../src/quests/adapter';

const SEEDS = [4242, 7, 42, 11, 1];
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
/** The point r tiles from c on bearing a (radians, from a fixed tangent). */
function around(c: V3, r: number, a: number): V3 {
  const f0 = tangent(c, Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), s = norm(cross(c, f0));
  const d: V3 = [f0[0] * Math.cos(a) + s[0] * Math.sin(a), f0[1] * Math.cos(a) + s[1] * Math.sin(a), f0[2] * Math.cos(a) + s[2] * Math.sin(a)];
  return walk(c, d, r).p;
}

// ---- the Molten Sea --------------------------------------------------------------------------

test('Molten Sea: a closed ring of lava round the Starforge on every seed (no gap a walk could take)', () => {
  for (const seed of SEEDS) {
    const c = isleCentre(seed)!;
    assert.ok(c && tiles(c, placeById(seed, STARFORGE_ID)!.p) < 1e-6, 'the isle is the Starforge\'s');
    assert.ok(tiles(c, planet(seed).spawn) > 0.9 * Math.PI * RADIUS, 'at the far side of the world (the red glow)');
    // Two closed circles of blocked tiles 1.5+ tiles apart inside the ring: no 8-connected way across.
    for (const r of [ISLE_R + MOAT_WOB + 2, MOAT_OUT - MOAT_WOB - 2]) {
      const n = Math.ceil(2 * Math.PI * r / 0.5);
      let open = 0;
      for (let k = 0; k < n; k++) if (!BLOCKED[terrain(seed, around(c, r, k / n * 2 * Math.PI))]) open++;
      assert.equal(open, 0, `seed ${seed}: the ring at ${r} tiles is closed`);
    }
    // Lava, not rock: most of the ring is Tile.Lava (land and sea alike), and the shores either side are not.
    let lava = 0;
    for (let k = 0; k < 360; k++) if (terrain(seed, around(c, (ISLE_R + MOAT_OUT) / 2, k / 360 * 2 * Math.PI)) === Tile.Lava) lava++;
    assert.ok(lava > 300, `seed ${seed}: the ring is lava (${lava}/360)`);
    let shore = 0;
    for (let k = 0; k < 90; k++) for (const r of [ISLE_R - 3, MOAT_OUT + 3]) if (terrain(seed, around(c, r, k / 90 * 2 * Math.PI)) === Tile.Lava) shore++;
    assert.equal(shore, 0, 'the lava stops at its shores');
  }
});

test('lava gating per vehicle: no walk, wade, canoe or ship crosses lava; only the airship', () => {
  // The routing view (water.ts walkTiles): lava is no water, so no vessel opens it; it stays blocked.
  const t = new Uint8Array([Tile.Lava, Tile.Sea, Tile.Lava, Tile.Sea]);
  const w = classifyWater(t, 2, () => true);
  for (const v of [{}, { m: 1, canoe: 1 }, { m: 1, canoe: 1, ship: 1 }, { m: 1, canoe: 1, ship: 1, airship: 1 }] as Vehicles[]) {
    const out = walkTiles(t, w, v);
    assert.equal(out[0], Tile.Lava);
    assert.ok(!passableWalk(out[0]), 'lava is a wall to the walk whatever the party has');
  }
  assert.ok(BLOCKED[Tile.Lava] && !WATER[Tile.Lava], 'lava is blocked and is not water (no boat)');
  const seed = 4242, c = isleCentre(seed)!, out = around(c, MOAT_OUT + 400, 1), inn = around(c, ISLE_R - 400, 1);
  assert.ok(crossesMoat(seed, out, c) && crossesMoat(seed, c, out), 'in and out both cross');
  assert.ok(crossesMoat(seed, out, around(c, MOAT_OUT + 400, 1 + Math.PI)), 'straight over the isle crosses it twice');
  assert.ok(!crossesMoat(seed, inn, c) && !crossesMoat(seed, out, around(c, MOAT_OUT + 400, 1.05)), 'on one side it does not');
  // The airship's walking costs: a walk across is a wall; flying is the way.
  assert.ok(walkCost(seed, out, c) >= tiles(out, c) * MOAT_WALL);
  const all: Vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
  const foot = planTrip(seed, out, c, null, { m: 1, canoe: 1, ship: 1 });
  assert.equal(foot.fly, false); assert.equal(foot.why, 'no airship');
  const fly = planTrip(seed, out, c, out, all);
  assert.ok(fly.fly && fly.land && onForgeIsle(seed, fly.land), 'the airship flies over the lava and lands on the isle');
  // Gem travel never lands on the isle from outside.
  const gem = planGemTravel(seed, around(c, 9000, 2), c, 'The Starforge', { vehicles: all, sea: false });
  assert.ok(!gem.ok || (!onForgeIsle(seed, gem.land) && isleDistance(seed, gem.land) > MOAT_OUT), 'gems stop outside the Molten Sea');
  // The long-range planner's coarse grid sees the ring as a wall.
  const L = new LongRoute(seed);
  L.request(around(c, ISLE_R + 20, 0.3), around(c, ISLE_R + 20, 0.3), 0, true);
  let lavaCells = 0;
  while (!L.step(50)) { /* build */ }
  const grid = (L as unknown as { tiles: Uint8Array }).tiles;
  for (let k = 0; k < grid.length; k++) if (grid[k] === Tile.Mountain) lavaCells++;
  assert.ok(lavaCells > 100, `the grid round the ring blocks it (${lavaCells} cells)`);
});

test('offline walk: the Molten Sea stops a walk to the Starforge (and says so); the airship gets there', async () => {
  const { offlineWalk } = await import('../src/bigworld/offline');
  const seed = 4242, c = isleCentre(seed)!, sf = placeById(seed, STARFORGE_ID)!;
  // A start on dry land with no sea between it and the lava (so the lava is what stops it).
  let a = 0;
  while (crossesOcean(seed, around(c, MOAT_OUT + 300, a), around(c, ISLE_R, a), 50)) a += 0.2;
  const from = around(c, MOAT_OUT + 300, a);
  const run = (v: Vehicles, coarse = true) => {
    const g = E.newGame(0, seed);
    g.world = freshWorld(seed);
    // Strong enough for the Lv 60 lands (no wipe sends it home).
    g.heroes.forEach(h => h.level = 99);
    g.gear.forEach(r => { r.tier = 12; });
    g.world.p = from; g.world.f = tangent(from, c);
    g.world.vehicles = { m: 1, ...v };
    g.world.dest = { id: sf.id, name: sf.name, p: sf.p };
    const r = offlineWalk(g, coarse ? 2 * 86400 : 3600, 1e12, Infinity, { coarse });
    return { r, g };
  };
  for (const [v, coarse] of [[{}, true], [{ canoe: 1, ship: 1 }, true], [{}, false]] as [Vehicles, boolean][]) {
    const { r, g } = run(v, coarse);
    assert.equal(r.wipes, 0);
    assert.ok(r.journal?.some(j => /Molten Sea/.test(j.text)), 'the journal says why');
    if (!coarse) assert.ok(r.walked > 100 && isleDistance(seed, g.world!.p) < MOAT_OUT + 70, 'walked up to the shore, tile by tile');
    assert.match(r.halted ?? '', /Molten Sea/, `stopped by the lava (${JSON.stringify(v)})`);
    assert.equal(r.blocked, 'airship');
    assert.ok(!onForgeIsle(seed, g.world!.p), 'still outside');
  }
  const { r, g } = run({ canoe: 1, ship: 1, airship: 1 });
  assert.ok(onForgeIsle(seed, g.world!.p), 'on the isle by air');
  assert.ok(r.arrived === sf.name || tiles(g.world!.p, sf.p) < STORY_WALK + 60, 'at or walking in to the Starforge');
  assert.ok(r.journal?.some(j => /airship/.test(j.text)));
});

test('the isle is airship-reachable on every seed: a landing inside the lava, on clear ground, outside the walk-only stretch', () => {
  const all: Vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
  for (const seed of SEEDS) {
    const sf = placeById(seed, STARFORGE_ID)!;
    const L = bestLanding(seed, sf.p, all, { exact: true });
    assert.ok(L, `seed ${seed}: somewhere to land`);
    assert.ok(onForgeIsle(seed, L!.p) && !inMoat(seed, L!.p), 'inside the Molten Sea');
    assert.equal(landingVeto(seed, L!.p), null);
    assert.ok(tiles(L!.p, sf.p) >= STORY_WALK - 1, 'the last stretch is still walked');
    // And from anywhere outside, the trip there flies.
    const t = planTrip(seed, homeOf(seed).p, sf.p, homeOf(seed).p, all);
    assert.ok(t.fly && t.land && onForgeIsle(seed, t.land), `seed ${seed}: flies from home and lands on the isle`);
  }
});

test('nothing else is locked: every place, camp, lair and story stop but the Starforge lies well outside the lava', () => {
  for (const seed of SEEDS) {
    const c = isleCentre(seed)!;
    for (const q of placesOf(seed)) {
      if (q.id === STARFORGE_ID) continue;
      assert.ok(isleDistance(seed, q.p) > MOAT_OUT + 200, `seed ${seed}: ${q.name} is not on the isle or by the lava`);
    }
    for (const k of campsOf(seed)) {
      const d = isleDistance(seed, k.p);
      // The last ring's camp by the Starforge may be the isle's own checkpoint; none is in or by the ring.
      assert.ok(d < ISLE_R - 200 || d > MOAT_OUT + 200, `seed ${seed}: camp ${k.name} at ${Math.round(d)} is clear of the lava`);
      if (d < ISLE_R) assert.equal(k.ring, 12, 'only the last ring\'s camp may be on the isle');
    }
    for (const p of planet(seed).lairs.values()) if (p) assert.ok(isleDistance(seed, p as V3) > MOAT_OUT + 200);
    // The main story's road up to the last leg never crosses the lava; the makers' towns are outside.
    const route = storyRoute(seed);
    let prev = homeOf(seed).p;
    for (const leg of route.slice(0, -1)) {
      assert.ok(!crossesMoat(seed, prev, leg.giver.p) && !crossesMoat(seed, leg.giver.p, leg.site.p), `seed ${seed}: ${leg.site.name}`);
      prev = leg.site.p;
    }
    for (const v of vehicleQuests(seed)) assert.ok(!onForgeIsle(seed, v.town.p));
    void c;
  }
});

// ---- the quests from a block --------------------------------------------------------------------

async function questRig(seed = 7, vehicles: Vehicles = { m: 1 }) {
  const { QuestSystem } = await import('../src/quests/engine');
  const bus = new EventBus();
  let dest: StoryDest | null = null;
  const game = E.newGame(0, seed);
  game.world = freshWorld(seed);
  game.world.vehicles = { ...vehicles };
  const pl = planet(seed);
  const world: QuestWorld = {
    seed, regions: pl.regions, pos: () => game.world!.p, region: () => 0, levelAt: () => 1, poisNear: () => [], journal: () => [],
    events: bus, getBias: () => null, setBias: () => {}, destination: () => dest, setDestination: d => { dest = d; },
  };
  const sys = new QuestSystem(game, world, { now: () => 1e12 });
  sys.start();
  const block = (id: 'ship' | 'airship') => { const e: WorldEvents['vehicle_blocked'] = { id, p: game.world!.p as [number, number, number] }; bus.emit('vehicle_blocked', e); return e; };
  return { sys, bus, game, world, block, dest: () => dest, setDest: (d: StoryDest | null) => { dest = d; } };
}

test('quest from a block: the first open-sea block issues "Find a boat", tracked, the party heads to the shipwright', async () => {
  const seed = 7, r = await questRig(seed);
  r.setDest({ id: 'pl:somewhere', name: 'Over the sea', p: around(homeOf(seed).p, 9000, 1) });
  const e = r.block('ship');
  assert.equal(e.quest, 'Find a boat');
  assert.ok(e.fresh, 'new');
  const q = r.sys.byId(errandId('ship'))!;
  assert.ok(q && q.state === 'active' && q.source === 'side');
  const o = q.steps[q.step];
  const town = errandTown(seed, 'ship', r.game.world!.p);
  assert.equal(o.kind, 'vehicle'); assert.equal(o.vehicle, 'ship'); assert.equal(o.targetId, town.id);
  assert.match(o.label, /shipwright/);
  assert.equal(e.town, town.name);
  assert.equal(r.sys.tracked?.id, q.id, 'tracked');
  assert.ok(r.sys.st.autopilot && e.tracked, 'the quest takes the party there');
  const d = r.dest()!;
  assert.equal(d.id, town.id); assert.equal(d.vehicle, 'ship'); assert.ok(d.hold, 'held at the town for the talk');
  assert.ok(r.sys.target(q), 'a map / compass target');
  // It does not take a side quest slot.
  assert.equal(r.sys.sideSlots(), r.sys.activeOf('side').filter(x => x.id !== q.id).length);
});

test('quest from a block: never twice; persisted in the save; done once the ship is had', async () => {
  const seed = 7, r = await questRig(seed);
  r.block('ship');
  const e2 = r.block('ship');
  assert.equal(e2.quest, 'Find a boat'); assert.ok(!e2.fresh, 'said again, not issued again');
  assert.equal(r.sys.quests.filter(q => q.id === errandId('ship')).length, 1);
  // Save and load: still there, still once.
  const { QuestSystem } = await import('../src/quests/engine');
  const g2 = JSON.parse(JSON.stringify(r.game));
  const sys2 = new QuestSystem(g2, { ...r.world, pos: () => g2.world.p }, { now: () => 1e12 });
  sys2.start();
  assert.equal(sys2.quests.filter(q => q.id === errandId('ship')).length, 1);
  assert.equal(sys2.st.side['vehicle:ship'], 'active');
  assert.equal(sys2.byId(errandId('ship'))!.steps[0].vehicle, 'ship');
  // The talk gives the ship: the quest is done, and claimed it stays done (no new one on a later block).
  r.game.world!.vehicles = { m: 1, canoe: 1, ship: 1 };
  r.bus.emit('vehicle_unlocked', { id: 'ship', town: 'X' });
  assert.equal(r.sys.byId(errandId('ship'))!.state, 'ready');
  assert.ok(r.sys.claim(errandId('ship')));
  assert.equal(r.sys.st.side['vehicle:ship'], 'done');
  r.game.world!.vehicles = { m: 1 };   // (even were the ship lost somehow)
  assert.equal(r.block('ship').quest, undefined);
  assert.ok(!r.sys.byId(errandId('ship')));
});

test('quest from a block: never issued when the vehicle is already the party\'s (old saves too)', async () => {
  for (const v of [{ m: 1, canoe: 1, ship: 1 }, { m: 1, canoe: 1, ship: 1, airship: 1 }] as Vehicles[]) {
    const r = await questRig(7, v);
    const e = r.block('ship');
    assert.equal(e.quest, undefined);
    assert.ok(!r.sys.byId(errandId('ship')));
    if (v.airship) { assert.equal(r.block('airship').quest, undefined); assert.ok(!r.sys.byId(errandId('airship'))); }
  }
  // An old save not yet looked at by the vehicle migration, already past the ship's main quest: granted, so no quest.
  const r = await questRig(7, {});
  assert.ok(r.game.world!.vehicles?.m, 'migrated on start');
});

test('quest from a block: the first lava block issues "Find the airship" at the sky captain\'s town, even off the quests\' order', async () => {
  const seed = 7, r = await questRig(seed);
  assert.ok(r.sys.st.story.chapter < vehicleQuest(seed, 'airship').leg - 1, 'long before the airship\'s main quest');
  const e = r.block('airship');
  assert.equal(e.quest, 'Find the airship'); assert.ok(e.fresh);
  const q = r.sys.byId(errandId('airship'))!, o = q.steps[0];
  assert.equal(o.vehicle, 'airship');
  assert.equal(o.targetId, vehicleQuest(seed, 'airship').town.id);
  assert.match(o.label, /sky captain/);
  assert.equal(r.dest()?.vehicle, 'airship');
  // A ship block on the way (the sky captain is across the sea) adds the boat quest too; once the ship
  // is had, the party goes on with the airship's.
  const e2 = r.block('ship');
  assert.equal(e2.quest, 'Find a boat');
  r.game.world!.vehicles = { m: 1, canoe: 1, ship: 1 };
  r.bus.emit('vehicle_unlocked', { id: 'ship', town: 'X' });
  assert.equal(r.sys.byId(errandId('ship'))!.state, 'ready');
  assert.equal(r.sys.tracked?.id, errandId('airship'), 'back on the airship\'s quest');
  assert.equal(r.dest()?.vehicle, 'airship');
});

test('quest from a block: when the main quest is already on its way to that maker, no second quest', async () => {
  const seed = 7, r = await questRig(seed);
  const ship = vehicleQuest(seed, 'ship');
  r.sys.st.quests = r.sys.st.quests.filter(q => q.source !== 'story');
  r.sys.st.story.chapter = ship.leg - 1;
  r.game.world!.vehicles = { m: 1, canoe: 1 };   // from the quest before
  r.sys.tick();
  const main = r.sys.mainQuest!;
  assert.equal(main.steps[main.step].vehicle, 'ship');
  const e = r.block('ship');
  assert.equal(e.quest, main.title); assert.ok(!e.fresh);
  assert.ok(!r.sys.byId(errandId('ship')));
});

test('quest from a block: the offline walk stopped by the sea issues it on the next open', async () => {
  const seed = 7, r = await questRig(seed);
  r.game.pending = { ...(r.game.pending ?? { seconds: 0, effective: 0, xp: 0, gold: 0, kills: 0, loot: [], level: 1, capped: false }), blocked: 'ship' };
  r.sys.syncOffline();
  assert.ok(r.sys.byId(errandId('ship')));
});

test('errand town: a party across the sea from the shipwright is sent to a town it can walk to', () => {
  const seed = 7, route = storyRoute(seed), target = route[4].giver;
  const ship = vehicleQuest(seed, 'ship');
  const t = errandTown(seed, 'ship', target.p);
  if (crossesOcean(seed, target.p, ship.town.p, 300)) assert.ok(!crossesOcean(seed, target.p, t.p, 300), 'on this side of the sea');
  else assert.equal(t.id, ship.town.id);
  assert.equal(errandTown(seed, 'ship', homeOf(seed).p).id, ship.town.id, 'from home: the main quest\'s shipwright');
  assert.equal(errandTown(seed, 'airship', target.p).id, vehicleQuest(seed, 'airship').town.id);
});
