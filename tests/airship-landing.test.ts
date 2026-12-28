// The airship must not trivialise the game (Todd, 2026-12-11, airship.ts): it lands only on clear open
// ground, walk-only approaches are walked, storms are flown round, the parked airship stays where it
// set down (and in the save), there are no fights in the air, and it has its own flight theme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BIOME, biomeAt, planet, terrain, Tile, WATER } from '../src/bigworld/gen';
import { homeOf, placesOf, STARFORGE_ID } from '../src/bigworld/places';
import { angle, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { horizonRow, PARTY_Y } from '../src/bigworld/view3d';
import { freshWorld } from '../src/bigworld/migrate';
import {
  AT_SHIP, bestLanding, flightPath, LAND_TILES, landingVeto, NEVER_BIOMES, parkNear, pathTiles, planTrip, STOP_RANGE, stopLanding, STORM_MARGIN, stormAt, storms,
  STORY_WALK, TOWN_CLEAR, WALK_IN,
} from '../src/bigworld/airship';
import { airshipEta, etaSeconds, IDLE_PACE } from '../src/bigworld/travel';
import { hurryEta } from '../src/hurry';
import { AIR_SPEED, FLY_MIN, type Vehicles } from '../src/bigworld/water';
import { musicContextOf } from '../src/bigworld/music-context';
import { Director } from '../src/music/director';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => {
    if (k === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    if (k === 'measureText') return (text: string) => ({ width: text.length * 4 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
    if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1 });
    if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return noop;
  },
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { DOMMatrix?: unknown }).DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const { offlineWalk } = await import('../src/bigworld/offline');

const ALL: Vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
/** The tile and its four neighbours are open grass or plains, and it is no water. */
function clear(seed: number, p: V3) {
  const f = tangent(p, Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const r: V3 = [p[1] * f[2] - p[2] * f[1], p[2] * f[0] - p[0] * f[2], p[0] * f[1] - p[1] * f[0]];
  return [p, walk(p, f, 1).p, walk(p, r, 1).p, walk(p, [-f[0], -f[1], -f[2]], 1).p, walk(p, [-r[0], -r[1], -r[2]], 1).p]
    .every(q => LAND_TILES.has(terrain(seed, q)) && !WATER[terrain(seed, q)]);
}

for (const seed of [7, 1337]) {
  test(`planner (seed ${seed}): never lands on an invalid tile; the flight keeps out of the storms`, () => {
    const home = homeOf(seed).p, list = placesOf(seed);
    const picks = [1, 5, 9, 13, 21, 34, 55, 89, 144].map(i => list[i % list.length]);
    let flew = 0;
    for (const q of picks) {
      const trip = planTrip(seed, home, q.p, home, ALL);
      if (!trip.fly) continue;
      flew++;
      const land = trip.land!;
      assert.equal(landingVeto(seed, land), null, `landing for ${q.name} passes every rule`);
      assert.ok(clear(seed, land), `landing for ${q.name} is clear grass or plains (tile ${terrain(seed, land)})`);
      assert.ok(![Tile.Forest, Tile.Mountain, Tile.Sand, Tile.Marsh, Tile.Cliff, Tile.River, Tile.Sea, Tile.Shallows].includes(terrain(seed, land) as never));
      assert.ok(!NEVER_BIOMES.has(biomeAt(seed, land, planet(seed).spawn, planet(seed).seaLevel)));
      assert.ok(tiles(land, q.p) >= (q.kind === 'town' || q.kind === 'port' || q.kind === 'castle' || q.kind === 'shrine' ? TOWN_CLEAR : WALK_IN) - 0.5, `not on ${q.name} itself`);
      // The legs join up: (walk to the airship,) fly, walk in.
      assert.equal(trip.legs.find(l => l.mode === 'fly')!.to, land);
      assert.ok(tiles(trip.legs[trip.legs.length - 1].to, q.p) < 1e-3);
      // The flight: every sample of it outside every storm.
      let p = home;
      for (const w of trip.route!) {
        const n = Math.max(2, Math.ceil(tiles(p, w) / 2000));
        for (let k = 0; k <= n; k++) {
          const s = walk(p, tangent(p, [w[0] - p[0], w[1] - p[1], w[2] - p[2]]), tiles(p, w) * k / n).p;
          assert.equal(stormAt(seed, s), null, `flight to ${q.name} keeps out of the storms`);
        }
        p = w;
      }
    }
    assert.ok(flew >= 5, `most far trips fly (${flew})`);
  });
}

test('storms: a few no-fly zones, never over home or a place; a flight through one bends round it', () => {
  const seed = 7, list = storms(seed), home = homeOf(seed).p;
  assert.ok(list.length >= 8 && list.length <= 24);
  for (const s of list) {
    assert.ok(tiles(s.c, home) > s.r);
    for (const q of placesOf(seed)) assert.ok(tiles(q.p, s.c) > s.r, `${q.name} is not under ${s.name}`);
  }
  // Straight across the middle of a storm: the route bends, lands at the far side and never enters it.
  const s = list[0], f = tangent(s.c, [0, 0, 1]);
  const a = walk(s.c, f, -(s.r + 3000)).p, b = walk(s.c, f, s.r + 3000).p;
  assert.ok(stormAt(seed, s.c));
  const route = flightPath(seed, a, b);
  assert.ok(route.length >= 2, 'a waypoint round the storm');
  assert.ok(tiles(route[route.length - 1], b) < 1e-6);
  assert.ok(pathTiles(a, route) > tiles(a, b), 'the way round is longer');
  let p = a;
  for (const w of route) {
    for (let k = 0; k <= 40; k++) assert.ok(tiles(walk(p, tangent(p, [w[0] - p[0], w[1] - p[1], w[2] - p[2]]), tiles(p, w) * k / 40).p, s.c) > s.r - 1, 'outside the storm');
    p = w;
  }
  assert.ok(STORM_MARGIN > 0);
});

test('walk-only: dungeon and cave approaches, and the Starforge, end in a walking leg', () => {
  const seed = 7, home = homeOf(seed).p;
  const caves = placesOf(seed).filter(q => q.kind === 'dungeon' || q.kind === 'cave' || q.kind === 'ruins' || q.kind === 'tower').filter(q => tiles(home, q.p) > 5000).slice(0, 5);
  assert.ok(caves.length >= 3);
  for (const q of caves) {
    const trip = planTrip(seed, home, q.p, home, ALL);
    assert.ok(trip.fly, `${q.name} is flown to`);
    const last = trip.legs[trip.legs.length - 1];
    assert.equal(last.mode, 'walk', `${q.name}: parked and walked in`);
    assert.ok(last.tiles >= WALK_IN - 0.5, `${q.name}: walked at least ${WALK_IN} tiles (${last.tiles.toFixed(0)})`);
  }
  const forge = placesOf(seed).find(q => q.id === STARFORGE_ID)!;
  const trip = planTrip(seed, home, forge.p, home, ALL);
  assert.ok(trip.fly);
  assert.ok(trip.legs[trip.legs.length - 1].tiles >= STORY_WALK - 1, 'the last stretch to the Starforge is walked');
  // Every landing it picks passes every rule.
  for (const q of caves) assert.equal(landingVeto(seed, bestLanding(seed, q.p, ALL)!.p), null);
});

test('planner: no airship, a short walk, or the airship parked out of the way all walk', () => {
  const seed = 7, home = homeOf(seed).p, far = placesOf(seed).find(q => tiles(home, q.p) > 50000 && q.kind === 'town')!;
  assert.equal(planTrip(seed, home, far.p, null, { m: 1, ship: 1, canoe: 1 }).fly, false);
  const near = walk(home, tangent(home, [0, 0, 1]), FLY_MIN - 10).p;
  assert.equal(planTrip(seed, home, near, home, ALL).fly, false, 'a short walk walks');
  // Parked on the far side of the world from both ends: walking back to it costs more than it saves.
  const away = walk(home, tangent(home, [1, 0, 0]), 400000).p;
  const t = planTrip(seed, home, walk(home, tangent(home, [-1, 0, 0]), 3000).p, away, ALL);
  assert.equal(t.fly, false);
  // Parked a little way off: the trip starts with a walk back to it.
  const parked = parkNear(seed, walk(home, tangent(home, [0, 1, 0]), 300).p, ALL)!;
  const t2 = planTrip(seed, home, far.p, parked, ALL);
  assert.ok(t2.fly);
  assert.equal(t2.legs[0].mode, 'walk');
  assert.ok(tiles(t2.legs[0].to, parked) < 1e-6, 'walk to where it is parked');
  assert.equal(t2.legs[1].mode, 'fly');
});

test('airship ETA uses the remaining flight waypoints and the walk from the landing', () => {
  const seed = 7, g = E.newGame(0, seed);
  const w = g.world = freshWorld(seed);
  const from = w.p;
  const land = walk(from, w.f, 30_000).p;
  const to = walk(from, w.f, 31_000).p;
  const detour = walk(from, tangent(from, [0, 0, 1]), -15_000).p;
  w.dest = { id: 'quest-stop', name: 'Quest stop', p: to };
  w.flight = { to, name: w.dest.name, land, route: [detour, land] };
  const level = E.partyLevel(g);
  const walkIn = etaSeconds(seed, land, to, 12, level);
  const cruise = IDLE_PACE * AIR_SPEED;
  const expected = (tiles(from, detour) + tiles(detour, land)) / cruise + walkIn;
  assert.equal(hurryEta(g), expected);
  assert.equal(airshipEta(seed, land, to, { ...w.flight, route: [land] }, 12, level), walkIn);

  // The autopilot replans after steering and saved flights can omit their route.
  delete w.flight.route;
  const replanned = flightPath(seed, from, land);
  assert.equal(hurryEta(g), pathTiles(from, replanned) / cruise + walkIn);

  // A destination change can precede the flight reroute by a frame.
  w.dest.p = detour;
  assert.equal(hurryEta(g), etaSeconds(seed, from, detour, 12, level));
});

test('offline: the same trip (walk to the airship, fly with no fights, park, walk in); the parked airship is saved', () => {
  const seed = 7, home = homeOf(seed).p;
  const dest = placesOf(seed).filter(q => q.kind === 'dungeon' || q.kind === 'cave').find(q => tiles(home, q.p) > 20000 && tiles(home, q.p) < 200000)!;
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  g.heroes.forEach(h => h.level = 60);
  g.gear.forEach(r => { r.tier = 8; });
  const parked = parkNear(seed, walk(home, tangent(home, [0, 1, 0]), 200).p, ALL)!;
  g.world.vehicles = { ...ALL };
  g.world.airship = { p: parked };
  g.world.p = home; g.world.f = tangent(home, dest.p);
  g.world.dest = { id: dest.id, name: dest.name, p: dest.p };
  const r = offlineWalk(g, 3 * 86400, 1e12, Infinity, { coarse: true });
  assert.equal(r.flights, 1, 'boarded once');
  assert.ok((r.flown ?? 0) > tiles(home, dest.p) * 0.9, 'flew most of the way');
  assert.ok(r.journal!.some(j => /Took the airship/.test(j.text)));
  assert.ok(r.journal!.some(j => /set down on clear ground/.test(j.text)));
  const at = g.world.airship!.p;
  assert.ok(at && tiles(at, dest.p) >= WALK_IN - 0.5, 'parked outside the approach');
  assert.equal(landingVeto(seed, at), null);
  assert.equal(r.arrived, dest.name, 'and walked in');
  // The save keeps where it is parked.
  const back = JSON.parse(JSON.stringify(g));
  assert.deepEqual(back.world.airship.p, at);
});

test('offline: even a flight aimed at the gate leaves the quest approach for live play', () => {
  const seed = 7, home = homeOf(seed);
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const w = g.world;
  w.vehicles = { ...ALL };
  w.p = walk(home.p, tangent(home.p, [0, 1, 0]), 2000).p;
  w.flight = { to: home.p, name: home.name, land: home.p, route: [home.p] };
  w.dest = { id: home.id, name: home.name, p: home.p, story: true };
  const r = offlineWalk(g, 86400, 1e12, Infinity, { coarse: true, approach: true });
  assert.ok(tiles(w.airship!.p, home.p) >= 68);
  assert.ok(tiles(w.p, home.p) >= 67);
  assert.ok(r.approachAfter !== undefined);
  assert.equal(w.dest?.id, home.id);
});

test('offline: no fights in the air (a party far too weak for the land below flies over it unharmed)', () => {
  const seed = 7, home = homeOf(seed).p;
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const far = placesOf(seed).filter(q => q.kind === 'town').sort((a, b) => tiles(home, b.p) - tiles(home, a.p))[0];
  const land = bestLanding(seed, far.p, ALL)!.p;
  g.world.vehicles = { ...ALL };
  g.world.p = walk(home, tangent(home, far.p), 100000).p;   // mid-flight, over dangerous country
  g.world.flight = { to: far.p, name: far.name, land, route: flightPath(seed, g.world.p, land) };
  g.world.dest = { id: far.id, name: far.name, p: far.p };
  const r = offlineWalk(g, 3600, 1e12, Infinity, { coarse: true });
  assert.ok((r.flown ?? 0) > 1000, 'flew on');
  assert.equal(r.wipes, 0, 'no fights up there');
  assert.ok(!r.ambushes && !r.fled);
  assert.ok(g.world.flight, 'still in the air after an hour');
});

function liveWorld(seed = 7) {
  const g = E.newGame(0, seed);
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextChest = 1e9;
  return { g, w, W, toasts, signals };
}

test('live: walks to the parked airship, flies (no battles, the flight theme), lands on clear ground, parks; save and load keep it', () => {
  const seed = 7;
  const { g, w, W, toasts, signals } = liveWorld(seed);
  const home = g.world!.p;
  // A clear spot a few tiles off, and a destination some 500 tiles away (far enough to fly).
  const parked = parkNear(seed, walk(home, g.world!.f, 12).p, ALL)!;
  const target = parkNear(seed, walk(home, g.world!.f, 520).p, ALL)!;
  const dest = { id: 'test:far', name: 'Far Meadow', p: walk(target, tangent(target, g.world!.f), 2).p };
  g.world!.vehicles = { ...ALL };
  g.world!.airship = { p: parked };
  g.world!.dest = { id: dest.id, name: dest.name, p: dest.p };
  W.nextEnemy = 0;   // tempt the random fights
  const director = new Director();
  let boardedAt: V3 | null = null;
  let flewAt = -1, landedAt = -1, battleInAir = false, themeInAir = new Set<string>(), afterTheme = '';
  for (let i = 0; i < 4000 && landedAt < 0; i++) {
    w.update(0.25, 0);
    if (W.battle) { if (W.flight) battleInAir = true; W.battle = null; W.nextEnemy = W.clock; }   // fights on foot are not this test's business
    const amb = w.ambience;
    const d = director.update(musicContextOf(amb) as never, i * 0.25);
    if (W.flight && flewAt < 0) { flewAt = i; boardedAt = g.world!.p; }
    if (W.flight && W.flight.alt > 0.5) themeInAir.add(d.theme);
    if (flewAt >= 0 && !W.flight && landedAt < 0) { landedAt = i; afterTheme = director.update(musicContextOf(w.ambience) as never, i * 0.25 + 0.25).theme; }
  }
  assert.ok(flewAt > 0, 'took off');
  assert.ok(tiles(home, parked) > AT_SHIP + 2 && tiles(boardedAt!, parked) <= AT_SHIP + 0.5, 'walked back to the parked airship to board it');
  assert.ok(toasts.some(t => /All aboard/.test(t.title)));
  assert.ok(landedAt > flewAt, 'landed');
  assert.equal(battleInAir, false, 'no battles in the air');
  assert.deepEqual([...themeInAir], ['airship'], 'the flight theme plays while airborne');
  assert.notEqual(afterTheme, 'airship', 'and gives way on landing');
  const at = g.world!.airship!.p;
  assert.equal(landingVeto(seed, at), null, 'parked on clear ground');
  assert.ok(clear(seed, at));
  assert.ok(tiles(at, dest.p) < 60, 'near the destination');
  assert.ok(tiles(g.world!.p, at) < 2, 'the party stepped off there');
  // Save and load: the parked airship is where it was left.
  const g2 = JSON.parse(JSON.stringify(g));
  const w2 = new World({ getContext: () => fakeCtx } as never, g2, signals) as unknown as Record<string, any>;
  assert.deepEqual(g2.world.airship.p, at);
  assert.deepEqual(w2.parkedShip(), at);
  assert.equal(w2.flight, null);
});

test('live: a save made mid-flight flies on to its landing after a reload', () => {
  const seed = 7;
  const { g, w, W, signals } = liveWorld(seed);
  const home = g.world!.p;
  const parked = parkNear(seed, home, ALL)!;
  const target = parkNear(seed, walk(home, g.world!.f, 520).p, ALL)!;
  const dest = { id: 'test:far', name: 'Far Meadow', p: target };
  g.world!.vehicles = { ...ALL };
  g.world!.airship = { p: parked };
  g.world!.p = parked;
  g.world!.dest = { id: dest.id, name: dest.name, p: dest.p };
  for (let i = 0; i < 400 && !W.flight; i++) w.update(0.25, 0);
  assert.ok(W.flight, 'in the air');
  for (let i = 0; i < 40; i++) w.update(0.25, 0);
  const save = JSON.parse(JSON.stringify(g));
  assert.ok(save.world.flight?.land, 'the landing is saved');
  assert.equal(save.world.airship, undefined, 'not parked while it flies');
  const w2 = new World({ getContext: () => fakeCtx } as never, save, signals) as unknown as Record<string, any>;
  assert.ok(w2.flight);
  assert.deepEqual(w2.flight.land, save.world.flight.land);
});

test('music: the flight theme plays while flying, crossfades straight in and out, and a battle still takes over', () => {
  const d = new Director();
  const base = { scene: 'world' as const, area: 0, danger: 0, atSea: false, inTown: false, port: false, inDungeon: false, dread: false, inBattle: false, battleKind: 'normal' as const, boss: false, blend: null };
  assert.equal(d.update(base, 0).theme, 'meadow');
  const up = d.update({ ...base, flying: true }, 1);
  assert.equal(up.theme, 'airship', 'takes over at once on take-off (no settle wait)');
  assert.equal(d.update({ ...base, flying: true, atSea: true }, 5).theme, 'airship', 'over the sea too');
  assert.equal(d.update({ ...base, flying: true, weather: 'rain', rainTheme: true }, 6).theme, 'airship', 'and through the rain');
  const down = d.update(base, 9);
  assert.equal(down.theme, 'meadow', 'back to the land on landing, at once');
  const fight = d.update({ ...base, inBattle: true }, 10);
  assert.equal(fight.theme, 'meadowBattle', 'a fight right after landing gets battle music at once');
  assert.equal(fight.transition, 'stinger');
});

test('tapping the parked balloon from a walk boards and flies even without a destination', () => {
  const { g, w, W } = liveWorld();
  const save = g.world!;
  save.vehicles = { ...ALL };
  save.airship = { p: walk(save.p, save.f, 12).p };
  W.parkedHit = { x: 90, y: 180, k: 0.5 };
  W.nextEnemy = 1e9;
  w.headToward(save.airship.p, 'the hills', false, {});
  assert.ok(w.tap(90, 96));
  assert.ok(!W.hold);
  for (let i = 0; i < 500 && !save.flight; i++) w.update(0.25, 0);
  assert.ok(save.flight);
  assert.ok(!save.airship);
});

test('ground tap in flight pauses for a walk, then boards for the original route', () => {
  const { g, w, W } = liveWorld();
  const save = g.world!;
  save.vehicles = { ...ALL };
  const land = parkNear(g.seed, save.p, ALL)!;
  const far = parkNear(g.seed, walk(land, tangent(land, save.f), 1800).p, ALL)!;
  const onward = { id: 'far', name: 'Far Meadow', p: far, then: [{ id: 'home', name: 'Home', p: save.p }] };
  save.dest = onward;
  save.p = land;
  W.takeOff(far, onward.name, far, [far]);
  W.nextEnemy = 1e9;
  W.g3.pick = () => ({ d: W.camera.dp + 5, lat: 0, x: 1, y: 1 });
  assert.ok(w.tap(100, 95));
  assert.deepEqual(save.dest?.stop?.onward, onward);
  for (let i = 0; i < 400 && save.flight; i++) w.update(0.25, 0);
  assert.ok(save.airship);
  for (let i = 0; i < 120; i++) w.update(0.25, 0);
  assert.ok(save.airship && save.dest?.stop);
  // (Time for a cave or a landmark on the way back: the party goes inside those to claim them.)
  for (let i = 0; i < 1600 && !save.flight; i++) w.update(0.25, 0);
  assert.ok(save.flight);
  assert.deepEqual(save.dest, onward);
});

test('ground tap in flight lands by the tap in any country, and says so when it cannot', () => {
  const { g, w, W, toasts } = liveWorld();
  const save = g.world!, seed = g.seed, pl = planet(seed);
  save.vehicles = { ...ALL };
  const towns = placesOf(seed).filter(q => q.kind === 'town');
  // Mid-flight spots all over the world where the trip planner's landing is far off.
  const spots = towns.slice(0, 80).map((q, i) => walk(q.p, tangent(q.p, towns[(i * 13 + 5) % towns.length].p), 3000).p)
    .filter(p => tiles(p, bestLanding(seed, p, ALL, { exact: false })!.p) > 1000);
  const wood = spots.find(p => biomeAt(seed, p, pl.spawn, pl.seaLevel) === BIOME.Forest && stopLanding(seed, p))!;
  const sea = spots.find(p => WATER[terrain(seed, p)] && !stopLanding(seed, p))!;
  assert.ok(wood && sea);
  const fly = (p: V3) => {
    const to = towns[40].p;
    save.p = p; save.f = tangent(p, to);
    save.dest = { id: 'far', name: 'Far', p: to };
    W.takeOff(to, 'Far', to, [to]);
    W.flight.alt = 1; W.flight.phase = 1;
  };
  fly(sea);
  assert.ok(w.tap(90, 250));   // on the airship itself: land right here
  assert.equal(save.dest?.id, 'far', 'flies on over open sea');
  assert.match(toasts.at(-1)!.title, /Nowhere to land/);
  fly(wood);
  assert.ok(w.tap(90, 250));
  assert.ok(save.dest?.stop);
  for (let i = 0; i < 400 && save.flight; i++) w.update(0.25, 0);
  assert.ok(save.airship, 'down within 100 seconds');
  assert.ok(tiles(save.airship!.p, wood) <= STOP_RANGE + 30);
  assert.equal(landingVeto(seed, save.airship!.p), null);
});

test('offline: a saved ground stop counts down once before resuming the same flight', () => {
  const g = E.newGame(0, 7);
  const save = g.world = freshWorld(g.seed);
  save.vehicles = { ...ALL };
  const far = placesOf(g.seed).find(q => tiles(save.p, q.p) > 50000 && planTrip(g.seed, save.p, q.p, save.p, ALL).fly)!;
  const onward = { id: far.id, name: far.name, p: far.p };
  save.airship = { p: save.p };
  save.dest = { id: 'airship-stop', name: 'Meadow', p: save.p, stop: { seconds: 45, onward } };
  offlineWalk(g, 20, 1e12, Infinity, { coarse: true });
  assert.equal(save.dest?.stop?.seconds, 25);
  offlineWalk(g, 90, 1e12, Infinity, { coarse: true });
  assert.deepEqual(save.dest, onward);
  assert.ok(save.flight);
});

test('airship steering changes course and keeps the destination for the autopilot', () => {
  const { g, w, W } = liveWorld();
  const save = g.world!, start = save.p, forward = save.f;
  const to = walk(start, forward, 1800).p;
  save.dest = { id: 'far', name: 'Far Meadow', p: to };
  W.takeOff(to, 'Far Meadow', to, [to]);
  W.flight.alt = 1;
  W.flight.phase = 1;

  w.update(0.25, 1);
  assert.ok(angle(w.heading, forward) > 0.1, 'the cruise route does not overwrite the swipe');
  const steered = w.heading;
  w.update(0.25, 0);
  assert.ok(angle(w.heading, steered) < 0.001, 'keeps the new heading after release');
  for (let i = 0; i < 25; i++) w.update(0.25, 0);
  assert.equal(W.flight.manual, false);
  assert.equal(save.dest.id, 'far');
  assert.ok(save.flight?.route?.length);
});

test('zooming in during flight brings the crew closer and stays below scout view', () => {
  const { g, w, W } = liveWorld();
  const to = walk(w.pos, w.heading, 1800).p;
  g.world!.dest = { id: 'far', name: 'Far Meadow', p: to };
  W.takeOff(to, 'Far Meadow', to, [to]);
  for (let i = 0; i < 17; i++) w.update(0.25, 0);
  assert.equal(W.scout.goal, 1, 'the view climbs with the ship');
  const farScale = W.airFrame().scale;

  w.zoomBy(8, true);
  w.scoutRelease();
  for (let i = 0; i < 10; i++) w.update(0.25, 0);
  w.draw();
  assert.ok(W.scout.goal === 0 && W.scout.level < 0.01, 'down low with the ship');
  assert.ok(W.airFrame().scale >= farScale * 2);
  for (const hero of W.heroAt) {
    assert.ok(hero.x > 12 && hero.x < 168 && hero.y > 80 && hero.y < 290, 'crew stays inside the close view');
  }
  assert.equal(w.zoomLevel, 0, 'airship zoom leaves the walking preference alone');
});

/** Aloft on a long flight over flat ground, with a draw to settle the frame. */
function aloft() {
  const world = liveWorld(), { g, w, W } = world;
  const to = walk(w.pos, w.heading, 1800).p;
  g.world!.dest = { id: 'far', name: 'Far Meadow', p: to };
  W.takeOff(to, 'Far Meadow', to, [to]);
  for (let i = 0; i < 20; i++) w.update(0.25, 0);
  w.draw();
  return world;
}

test('zoomed all the way in, the view is on deck: crew in view, horizon over the bow, no jolt from the land below', () => {
  const { w, W } = aloft();
  w.zoomBy(64, true); w.scoutRelease();
  for (let i = 0; i < 20; i++) w.update(0.25, 0);
  W.zoom = W.flight.zoom;   // (eased over drawn frames)
  w.draw();
  const f = W.airFrame(), horizon = horizonRow(w.camera), deckRow = PARTY_Y - f.lift * f.scale;
  for (const hero of W.heroAt) assert.ok(hero.x > 20 && hero.x < 160 && hero.y > 130 && hero.y < 275, `a hero at ${hero.x}, ${hero.y}`);
  assert.ok(horizon > 85 && horizon < deckRow - 48 * f.scale + 20, `horizon at row ${horizon}`);
  assert.ok(W.overDeck(W.heroAt[0].x, W.heroAt[0].y - 10) && !W.overDeck(90, 100), 'the crew is on the ship, the sky is not');
  const row = W.heroAt[0].y;
  W.h0 -= 6; w.draw();   // the ground under the ship steps up
  assert.ok(Math.abs(W.heroAt[0].y - row) < 1, `a cliff underneath moves the crew from ${row} to ${W.heroAt[0].y}`);
  w.zoomBy(1 / 4, true); w.scoutRelease();
  for (let i = 0; i < 20; i++) w.update(0.25, 0);
  W.zoom = W.flight.zoom;
  assert.equal(W.onDeck, 0, 'pinching out shows the whole airship again');
});

test('the zoom is the airship\'s height: out climbs, in sinks toward the ground, landing gives the walking view back', () => {
  const { w, W } = aloft();
  const at = (level: number) => {
    w.zoomBy(Math.pow(2, W.scout.goal - level), true); w.scoutRelease();
    for (let i = 0; i < 20; i++) w.update(0.25, 0);
    w.draw();
    const px = w.camera.f / w.camera.dp, f = W.airFrame();
    return { level: W.scout.level, tiles: f.over / px, scale: f.scale };
  };
  const views = [4, 3, 2, 1, 0].map(at);
  assert.deepEqual(views.map(v => v.level), [4, 3, 2, 1, 0]);
  for (let i = 1; i < 5; i++) assert.ok(views[i].tiles < views[i - 1].tiles / 1.7, `height ${views[i - 1].tiles.toFixed(1)} then ${views[i].tiles.toFixed(1)} tiles`);
  assert.ok(views[0].scale > views[4].scale * 0.5, 'the ship stays easy to see');
  at(2); at(2);   // (out of the closest view first, then up)
  assert.equal(W.airView, 2, 'the next flight climbs back to here');
  w.scoutLeaveMap();
  assert.equal(W.scout.level, 2, 'the map opened and closed: still up there');
  W.flight.land = w.pos; W.flight.route = [w.pos]; W.flight.checked = true; W.flight.phase = 2;
  for (let i = 0; i < 40; i++) { W.nextEnemy = 1e9; w.update(0.25, 0); W.battle = null; }
  assert.equal(W.flight, null);
  assert.equal(W.scout.goal, 0, 'the walking view again');
});

test('high up, the airship holds its height over a mountain; it climbs only when the mountain nears it', () => {
  const { w, W } = aloft();
  const real = W.g3.altAt.bind(W.g3);
  let hill = 0;
  W.g3.altAt = (c: unknown, x: number, y: number) => real(c, x, y) + hill;
  const cross = (height: number) => {   // up one side, 8 s, and down the other
    const h: number[] = [], rows: number[] = [];
    for (let i = 0; i <= 80; i++) { hill = height * Math.sin(Math.PI * i / 80); W.clock += 0.1; w.draw(); h.push(W.h0); rows.push(W.heroAt[0].y); }
    hill = 0;
    return { rise: Math.max(...h) - Math.min(...h), row: Math.max(...rows) - Math.min(...rows) };
  };
  w.zoomBy(1 / 2, true); w.scoutRelease();
  for (let i = 0; i < 20; i++) w.update(0.25, 0);
  const high = cross(40);
  assert.ok(high.rise < 5, `rose ${high.rise.toFixed(1)} tiles over a mountain of 40`);
  assert.ok(high.row < 1, 'and stays put on the screen');
  w.zoomBy(4, true); w.scoutRelease();
  for (let i = 0; i < 20; i++) w.update(0.25, 0);
  W.zoom = 0; w.draw();
  assert.ok(cross(40).rise > 25, 'skimming the land, it has to climb over');
});
