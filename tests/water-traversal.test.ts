// Water traversal (Todd, 2026-12-11): wading in shallow water and marsh, the canoe for lakes, the
// ship for the ocean, the airship over everything; deep water shut until each vehicle's main quest.
import { harbourAt, harbours, landOf, type Harbour } from '../src/bigworld/ports';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, planet, Tile } from '../src/bigworld/gen';
import { flood, planRoute } from '../src/bigworld/path';
import { offlineWalk } from '../src/bigworld/offline';
import { freshWorld } from '../src/bigworld/migrate';
import { homeOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { storyRoute } from '../src/bigworld/story-route';
import { LEGS, STORY_DAYS } from '../src/bigworld/pacing';
import {
  AIR_SPEED, allowed, CANOE_SPEED, classifyWater, crossesOcean, FLY_MIN, flyToward, landableTile, landingCell, modeFor, oceanAt,
  SHIP_SPEED, shouldFly, vesselFor, WADE_RANGE, WADE_SPEED, walkTiles, WALK_COST, WaterKind, waterSpeed, type Vehicles,
} from '../src/bigworld/water';
import { AIRSHIP_LEG, firstOceanLeg, legStretches, makerLines, migrateVehicles, unlock, vehicleQuests } from '../src/bigworld/vehicle-quests';

const S = 48;
const at = (x: number, y: number) => y * S + x;
/**
 * A test chart: ground everywhere; a round lake (r 9) on the left; the sea on the right (Sea tiles
 * past x = 38, a shelf of Shallows from x = 33); a small pond (r 2); a marsh patch; a ford.
 */
function chart() {
  const t = new Uint8Array(S * S).fill(Tile.Ground);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if ((x - 12) ** 2 + (y - 14) ** 2 < 81) t[at(x, y)] = Tile.Shallows;     // lake
    if ((x - 14) ** 2 + (y - 38) ** 2 <= 4) t[at(x, y)] = Tile.Shallows;      // pond
    if (x >= 33) t[at(x, y)] = x >= 38 ? Tile.Sea : Tile.Shallows;            // coast and sea
    if (x >= 22 && x <= 25 && y >= 30 && y <= 33) t[at(x, y)] = Tile.Marsh;
  }
  t[at(26, 4)] = Tile.Ford;
  return t;
}
const noSea = () => false;

test('water kinds: marsh, fords, ponds and the water by the shore are shallow; lake middles are lake; the sea is ocean', () => {
  const t = chart(), w = classifyWater(t, S, noSea);
  assert.equal(w.kind[at(23, 31)], WaterKind.Shallow, 'marsh');
  assert.equal(w.kind[at(26, 4)], WaterKind.Shallow, 'ford');
  assert.equal(w.kind[at(14, 38)], WaterKind.Shallow, 'a pond is shallow all through');
  assert.equal(w.kind[at(4, 14)], WaterKind.Shallow, 'the lake edge is wadeable');
  assert.equal(w.kind[at(12, 14)], WaterKind.Lake, 'the lake middle is deep');
  assert.equal(w.kind[at(33, 20)], WaterKind.Shallow, 'the beach shallows');
  assert.equal(w.kind[at(44, 20)], WaterKind.Ocean, 'the open sea');
  assert.equal(w.kind[at(36, 20)], WaterKind.Ocean, 'the shelf past wading range is part of the ocean body');
  assert.equal(w.kind[at(28, 20)], WaterKind.Land);
  // Wading depth rises from the shore: knees, then the waist; marsh is shallower still.
  assert.ok(w.depth[at(33, 20)] < w.depth[at(34, 20)], 'deeper a step further out');
  assert.ok(w.depth[at(23, 31)] < w.depth[at(33, 20)], 'marsh is shallower than the sea edge');
  assert.equal(w.depth[at(28, 20)], 0);
  // Every water cell within WADE_RANGE of land is shallow.
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
    if (t[at(x, y)] !== Tile.Shallows) continue;
    let near = 99;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < S && yy < S && t[at(xx, yy)] !== Tile.Shallows && t[at(xx, yy)] !== Tile.Sea) near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
    }
    if (near <= WADE_RANGE) assert.equal(w.kind[at(x, y)], WaterKind.Shallow, `(${x}, ${y}) is ${near} from land`);
  }
});

test('water kinds: a deep body with no Sea tile is ocean when below sea level (the probe), else a lake', () => {
  const t = new Uint8Array(S * S).fill(Tile.Ground);
  for (let y = 0; y < S; y++) for (let x = 20; x < S; x++) t[at(x, y)] = Tile.Shallows;   // a wide shelf, no Sea tile in the chart
  let asked = 0;
  const ocean = classifyWater(t, S, () => { asked++; return true; });
  assert.equal(ocean.kind[at(40, 20)], WaterKind.Ocean);
  assert.equal(asked, 1, 'one probe per body');
  const lake = classifyWater(t, S, noSea);
  assert.equal(lake.kind[at(40, 20)], WaterKind.Lake);
  // Past the chart's edge counts as water: open water at the edge never reads as a shore.
  assert.notEqual(ocean.kind[at(S - 1, 20)], WaterKind.Shallow);
});

test('speeds: wading ~0.55x, marsh keeps its own tile speed, the canoe paddles, the ship sails', () => {
  assert.ok(Math.abs(WADE_SPEED - 0.55) < 1e-9);
  assert.equal(waterSpeed(WaterKind.Shallow, true), WADE_SPEED);
  assert.equal(waterSpeed(WaterKind.Shallow, false), 1, 'marsh and fords: the tile speed table applies');
  assert.equal(waterSpeed(WaterKind.Land, false), 1);
  assert.equal(waterSpeed(WaterKind.Lake, true), CANOE_SPEED);
  assert.equal(waterSpeed(WaterKind.Ocean, true), SHIP_SPEED);
  assert.ok(SHIP_SPEED > CANOE_SPEED && CANOE_SPEED > WADE_SPEED);
  assert.ok(AIR_SPEED > SHIP_SPEED);
});

test('vehicle by water: wade in the shallows, the canoe on lakes, the ship on the ocean', () => {
  assert.equal(modeFor(WaterKind.Shallow, true), 'wade');
  assert.equal(modeFor(WaterKind.Shallow, false), 'foot', 'marsh and fords: the world draws the wading line from the depth');
  assert.equal(modeFor(WaterKind.Land, false), 'foot');
  assert.equal(modeFor(WaterKind.Lake, true), 'canoe');
  assert.equal(modeFor(WaterKind.Ocean, true), 'ship');
  assert.equal(vesselFor(WaterKind.Lake), 'canoe');
  assert.equal(vesselFor(WaterKind.Ocean), 'ship');
  assert.equal(vesselFor(WaterKind.Shallow), null);
  assert.equal(vesselFor(WaterKind.Land), null);
});

test('path cost: wading costs its time, so a walk keeps to dry ground unless the water saves a lot', () => {
  assert.ok(Math.abs(WALK_COST[Tile.Shallows] - 1 / WADE_SPEED) < 1e-6);
  // A strip of wading water across the straight line, with dry ground a short way round.
  const t = new Uint8Array(S * S).fill(Tile.Ground);
  for (let y = 0; y < 30; y++) for (let x = 20; x < 26; x++) t[at(x, y)] = Tile.Shallows;
  const w = walkTiles(t, classifyWater(t, S, noSea), {});
  const wet = flood(w, S, { x: 10, y: 10 }, S * S, undefined, WALK_COST);
  const dry = flood(t.map(() => Tile.Ground), S, { x: 10, y: 10 }, S * S, undefined, WALK_COST);
  assert.ok(wet.dist[at(36, 10)] > dry.dist[at(36, 10)] + 2, 'crossing the shallows costs more than the same steps on land');
  // Short way round (gap at y >= 30): taken rather than wading 6 tiles.
  const r = planRoute(w, S, { x: 10, y: 26 }, { x: 36, y: 26 }, 0, true, S * S, undefined, WALK_COST);
  const wading = r.cells.filter(c => t[at(c.x, c.y)] === Tile.Shallows).length;
  assert.equal(r.kind, 'goal');
  assert.equal(wading, 0, 'round the end of the strip, not through it');
});

test('lakes are wadeable on foot and open ocean requires a ship', () => {
  const t = chart(), wm = classifyWater(t, S, noSea);
  const blockedFor = (v: Vehicles) => walkTiles(t, wm, v);
  const none = blockedFor({}), canoe = blockedFor({ canoe: 1 }), ship = blockedFor({ canoe: 1, ship: 1 });
  assert.equal(none[at(12, 14)], Tile.Shallows, 'wade across the lake without the canoe');
  assert.equal(canoe[at(12, 14)], Tile.Sea, 'paddle across the lake with the canoe');
  assert.ok(BLOCKED[canoe[at(44, 20)]], 'the ocean stays shut with only the canoe');
  assert.ok(!BLOCKED[ship[at(44, 20)]], 'the ocean opens with the ship');
  for (const v of [{}, { canoe: 1 }] as Vehicles[]) assert.ok(!BLOCKED[blockedFor(v)[at(4, 14)]] && !BLOCKED[blockedFor(v)[at(23, 31)]], 'wading water is always open');
  assert.equal(allowed(WaterKind.Lake, { ship: 1 }), true, 'a ship party may cross lakes too');
  assert.equal(allowed(WaterKind.Ocean, { canoe: 1 }), false);
  // The canoe makes the direct route faster. Walking can still go round or wade across.
  const deep = (c: { x: number; y: number }) => wm.kind[at(c.x, c.y)] === WaterKind.Lake;
  const round = planRoute(none, S, { x: 1, y: 14 }, { x: 24, y: 14 }, 0, true, S * S, undefined, WALK_COST);
  assert.equal(round.kind, 'goal');
  assert.ok(round.cells.every(c => !BLOCKED[none[at(c.x, c.y)]]));
  const over = planRoute(canoe, S, { x: 1, y: 14 }, { x: 24, y: 14 }, 0, true, S * S, undefined, WALK_COST);
  assert.ok(over.cells.some(deep), 'over the lake by canoe');
  assert.ok(over.cells.length <= round.cells.length);
  // The sea: no way to an island without the ship (the walk stops at the shore).
  const toSea = planRoute(canoe, S, { x: 28, y: 20 }, { x: 46, y: 20 }, 0, true, S * S, undefined, WALK_COST);
  assert.equal(toSea.kind, 'nearest');
  assert.ok(!toSea.cells.some(c => wm.kind[at(c.x, c.y)] === WaterKind.Ocean));
  assert.equal(planRoute(ship, S, { x: 28, y: 20 }, { x: 46, y: 20 }, 0, true, S * S, undefined, WALK_COST).kind, 'goal');
});

test('party routes climb steep rock and ford rivers but avoid lava, high summits and walls', () => {
  const tiles = Uint8Array.of(Tile.Ground, Tile.Cliff, Tile.River, Tile.Ground, Tile.Lava, Tile.Mountain, Tile.Wall, Tile.Mountain, Tile.Snow);
  const alt = Uint8Array.of(0, 32, 8, 0, 0, 172, 0, 80, 180);
  const walking = walkTiles(tiles, classifyWater(tiles, 3, noSea), {}, undefined, false, alt);
  assert.deepEqual([...walking], [Tile.Ground, Tile.Ground, Tile.Ford, Tile.Ground, Tile.Lava, Tile.Mountain, Tile.Wall, Tile.Ground, Tile.Snow]);
  const route = planRoute(walking, 3, { x: 0, y: 0 }, { x: 2, y: 0 }, 0, true, 9, undefined, WALK_COST, undefined, { alt, per: 4 });
  assert.equal(route.kind, 'goal');
  assert.deepEqual(route.cells, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }]);
  assert.equal(planRoute(walking, 3, { x: 0, y: 0 }, { x: 2, y: 1 }, 0, true).kind, 'nearest');
});

test('unlocks: the ship brings lakes with it, the airship everything', () => {
  const v: Vehicles = {};
  assert.equal(unlock(v, 'canoe'), true);
  assert.equal(unlock(v, 'canoe'), false, 'only once');
  const s: Vehicles = {}; unlock(s, 'ship');
  assert.deepEqual({ canoe: s.canoe, ship: s.ship }, { canoe: 1, ship: 1 });
  const a: Vehicles = {}; unlock(a, 'airship');
  assert.deepEqual({ canoe: a.canoe, ship: a.ship, airship: a.airship }, { canoe: 1, ship: 1, airship: 1 });
});

test('airship: flies only with the airship, only far walks, only from open ground; the flight goes straight over anything', () => {
  assert.equal(shouldFly({}, 5000, true), false);
  assert.equal(shouldFly({ ship: 1, canoe: 1 }, 5000, true), false);
  assert.equal(shouldFly({ airship: 1 }, FLY_MIN - 1, true), false, 'a short walk walks');
  assert.equal(shouldFly({ airship: 1 }, 5000, false), false, 'never from water, marsh or rock');
  assert.equal(shouldFly({ airship: 1 }, 5000, true), true);
  // Straight along the great circle, step by step, whatever lies below (seed 7: home to the far side of an ocean).
  const seed = 7, a = homeOf(seed).p;
  const route = storyRoute(seed), b = route[4].giver.p;
  assert.ok(crossesOcean(seed, a, b), 'the test flight crosses the sea');
  const axis = (() => { const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(...c); return c.map(x => x / l); })();
  let p: V3 = a, steps = 0, overSea = 0;
  const total = angle(a, b) * RADIUS;
  while (angle(p, b) > 1e-9 && steps < 400) {
    p = flyToward(p, b, total / 300);
    steps++;
    if (oceanAt(seed, p)) overSea++;
    assert.ok(Math.abs(p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]) * RADIUS < 1, 'never off the straight line');
  }
  assert.ok(angle(p, b) < 1e-9, 'arrives');
  assert.ok(overSea > 0, 'flew over open sea');
});

test('landing: the airship sets down on the nearest open ground, never water, marsh, ford or rock', () => {
  const t = chart();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (x >= 27 && x <= 30 && y >= 18 && y <= 22) t[at(x, y)] = Tile.Mountain;
  for (const [x, y] of [[12, 14], [44, 20], [23, 31], [26, 4], [28, 20], [14, 38], [3, 3]]) {
    const c = landingCell(t, S, x, y)!;
    assert.ok(c, `a landing near (${x}, ${y})`);
    assert.ok(landableTile(t[at(c.x, c.y)]), `(${c.x}, ${c.y}) is open ground`);
    const r = Math.max(Math.abs(c.x - x), Math.abs(c.y - y));
    for (let dy = -r + 1; dy < r; dy++) for (let dx = -r + 1; dx < r; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 1 && yy >= 1 && xx < S - 1 && yy < S - 1) assert.ok(!landableTile(t[at(xx, yy)]), 'nothing nearer was open');
    }
  }
  assert.ok([Tile.Shallows, Tile.Sea, Tile.Marsh, Tile.Ford, Tile.Mountain, Tile.Cliff, Tile.River].every(k => !landableTile(k)));
  assert.equal(landingCell(new Uint8Array(S * S).fill(Tile.Sea), S, 20, 20), null, 'open sea all round: keep flying');
});

for (const seed of [7, 1337, 4242]) {
  test(`main quest layout (seed ${seed}): walkable on foot before each vehicle, canoe early, ship mid, airship ~3/4`, () => {
    const route = storyRoute(seed), vq = vehicleQuests(seed);
    const [canoe, ship, air] = vq;
    assert.deepEqual(vq.map(v => v.id), ['canoe', 'ship', 'airship']);
    assert.ok(canoe.leg <= ship.leg && ship.leg < air.leg, 'canoe, then ship, then airship');
    assert.ok(canoe.leg <= 4, 'the canoe comes early (main quest 4 at the latest)');
    assert.ok(ship.leg <= 6, 'the ship by the middle of the story');
    assert.equal(ship.leg, Math.min(6, firstOceanLeg(seed)), 'and before the first quest whose road crosses the sea');
    assert.equal(air.leg, AIRSHIP_LEG);
    const frac = LEGS[air.leg - 1].day / STORY_DAYS;
    assert.ok(frac >= 0.6 && frac <= 0.85, `airship about three quarters in (${frac})`);
    // Before the ship: no stretch of the main road crosses the ocean, and the makers' towns are reached
    // from the stop before them without crossing it either.
    for (let k = 0; k < ship.leg - 1; k++) for (const [a, b] of legStretches(seed, k)) assert.ok(!crossesOcean(seed, a, b), `main quest ${k + 1} keeps to land`);
    const before = (leg: number) => leg <= 1 ? homeOf(seed).p : route[leg - 2].spec.ret ? route[leg - 2].giver.p : route[leg - 2].site.p;
    for (const v of [canoe, ship]) assert.ok(!crossesOcean(seed, before(v.leg), v.town.p, 300), `${v.id} town ${v.town.name} reached on foot`);
    for (const v of vq) assert.ok(v.town.kind === 'town' || v.town.kind === 'port');
    assert.equal(new Set(vq.map(v => v.town.id)).size, 3, 'three different towns');
    for (const v of vq) assert.ok(makerLines(v.id, v.town.name).lines.length >= 3);
  });
}

test('migration: grants only what an old save is already past; never strands; once only', () => {
  const seed = 7, vq = vehicleQuests(seed), home = homeOf(seed).p;
  const atHome = { chapter: 0, done: false, pos: home, under: WaterKind.Land };
  const fresh = migrateVehicles(seed, undefined, atHome);
  assert.deepEqual(fresh, { m: 1 }, 'a new game has nothing yet');
  const canoe = vq[0], ship = vq[1], air = vq[2];
  const past = (ch: number) => migrateVehicles(seed, undefined, { ...atHome, chapter: ch });
  assert.ok(!past(canoe.leg - 1).canoe, 'not before its quest is done');
  assert.ok(past(canoe.leg).canoe, 'canoe once its quest is claimed');
  assert.ok(!past(canoe.leg).ship || ship.leg <= canoe.leg);
  assert.ok(past(ship.leg).ship && past(ship.leg).canoe);
  assert.ok(!past(air.leg - 1).airship);
  assert.ok(past(air.leg).airship);
  const done = migrateVehicles(seed, undefined, { ...atHome, chapter: 9, done: true });
  assert.ok(done.canoe && done.ship && done.airship);
  // Standing on deep water it could not otherwise be on: the vessel for it.
  const onLake = migrateVehicles(seed, undefined, { ...atHome, under: WaterKind.Lake });
  assert.ok(onLake.canoe && !onLake.ship);
  const atSea = migrateVehicles(seed, undefined, { ...atHome, under: WaterKind.Ocean });
  assert.ok(atSea.ship && atSea.canoe);
  // Across the ocean from home (sailed there in the old free boat): the ship.
  const far = storyRoute(seed)[4].giver.p;
  assert.ok(crossesOcean(seed, home, far));
  assert.ok(migrateVehicles(seed, undefined, { ...atHome, pos: far }).ship);
  // Only once: a save already looked at is left alone, and earlier unlocks are kept.
  assert.deepEqual(migrateVehicles(seed, { m: 1 }, { ...atHome, chapter: 9, done: true }), { m: 1 });
  assert.deepEqual(migrateVehicles(seed, { canoe: 1 }, atHome), { canoe: 1, m: 1 });
});

test('offline: without the ship the sea stops the walk (and says so); the ship sails on; the airship flies farther', () => {
  const seed = 77, from = storyRoute(seed)[3].site.p, home = landOf(seed, from), far = (h: Harbour) => angle(harbourAt(seed, h).p, from) * RADIUS;
  // The nearest harbour on another landmass (no way round on foot).
  const port = harbours(seed).filter(h => h.land !== home).sort((a, b) => far(a) - far(b))[0];
  const target = { id: port.id, name: port.name, p: harbourAt(seed, port).p };
  assert.ok(crossesOcean(seed, from, target.p), 'this stretch crosses the ocean');
  const run = (v: Vehicles, hours = 48) => {
    const g = E.newGame(0, seed);
    g.world = freshWorld(seed);
    g.heroes.forEach(h => h.level = 60);
    g.gear.forEach(r => { r.tier = 8; });
    g.world.p = from; g.world.f = tangent(from, target.p);
    g.world.vehicles = { m: 1, ...v };
    g.world.dest = { id: target.id, name: target.name, p: target.p, story: true };
    const r = offlineWalk(g, hours * 3600, 1e12, Infinity, { coarse: true });
    return { r, gone: angle(from, g.world.p) * RADIUS, left: angle(g.world.p, target.p) * RADIUS, g };
  };
  const foot = run({}), sail = run({ canoe: 1, ship: 1 }), fly = run({ canoe: 1, ship: 1, airship: 1 });
  assert.match(foot.r.halted ?? '', /needs a ship/);
  assert.ok(!oceanAt(seed, foot.g.world!.p), 'stopped on land');
  assert.ok(sail.left < foot.left - 1000, 'the ship gets much farther');
  assert.ok(run({ canoe: 1, ship: 1, airship: 1 }, 6).left < run({ canoe: 1, ship: 1 }, 6).left, 'the airship is faster still');
  assert.ok(fly.r.journal?.some(j => /airship/.test(j.text)));
  void walk; void planet;
});

test('quest engine: the vehicle quest starts with a walk to the maker (held there), and the gift completes it', async () => {
  const { QuestSystem } = await import('../src/quests/engine');
  const { EventBus } = await import('../src/bigworld/events');
  const { MAIN } = await import('../src/quests/story');
  const seed = 7, pl = planet(seed), canoe = vehicleQuests(seed)[0];
  const bus = new EventBus();
  let dest: import('../src/quests/adapter').StoryDest | null = null;
  const game = E.newGame(0, seed);
  game.world = freshWorld(seed);
  game.world.vehicles = { m: 1 };
  const world: import('../src/quests/adapter').QuestWorld = {
    seed, regions: pl.regions, pos: () => game.world!.p, region: () => 0, levelAt: () => 1, poisNear: () => [], journal: () => [],
    events: bus, getBias: () => null, setBias: () => {}, destination: () => dest, setDestination: d => { dest = d; },
  };
  const sys = new QuestSystem(game, world, { now: () => 1e12 });
  sys.start();
  sys.st.quests = sys.st.quests.filter(q => q.source !== 'story');
  sys.st.story.chapter = canoe.leg - 1;
  sys.tick();
  const q = sys.byId(`main:${canoe.leg}`)!;
  assert.ok(q && MAIN.some(m => m.n === canoe.leg));
  assert.equal(q.steps[q.step].kind, 'vehicle', 'first: talk to the boatwright');
  assert.equal(q.steps[q.step].vehicle, 'canoe');
  assert.equal(q.steps[q.step].targetId, canoe.town.id);
  assert.match(q.steps[q.step].label, /boatwright/);
  assert.equal(dest?.id, canoe.town.id);
  assert.ok(dest?.hold && dest.vehicle === 'canoe', 'the walk holds at the town for the talk');
  // Standing in the town does not complete it: only the talk (the unlock) does.
  game.world.p = canoe.town.p; sys.tick();
  assert.equal(q.steps[q.step].kind, 'vehicle');
  game.world.vehicles.canoe = 1;
  bus.emit('vehicle_unlocked', { id: 'canoe', town: canoe.town.name });
  assert.notEqual(q.steps[q.step]?.kind, 'vehicle', 'done: on with the quest');
  // Idempotent: a reload does not add the step again once the canoe is had.
  const n = q.steps.length;
  sys.start();
  assert.equal(sys.byId(`main:${canoe.leg}`)!.steps.length, n);
});
