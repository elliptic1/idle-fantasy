// Ships and ports (Todd 2026-12-15): the party boards the ship only where it is docked, sails, and leaves
// it docked where it goes ashore; the walk routes via the ship (walk to it, sail, walk in), the ship's
// berth persists in saves (old saves dock it at the nearest harbour), and the ship is never stuck on the
// wrong side of the water for good.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { offlineWalk } from '../src/bigworld/offline';
import { freshWorld } from '../src/bigworld/migrate';
import { nameKnown } from '../src/bigworld/known-names';
import { placesOf } from '../src/bigworld/places';
import { baseTerrain, BLOCKED, planet, Tile, WATER } from '../src/bigworld/gen';
import {
  AT_DOCK, berth, dockedAt, harbourAt, harbourById, harbourOf, harbours, homeHarbour, landOf, nextSeaTry, planSea, routeTiles,
  SEA_TRIES, seaGrid, seaOpts, seaRoute, settleShip, type SeaTries,
} from '../src/bigworld/ports';
import { angle, RADIUS, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { crossesOcean, WaterKind } from '../src/bigworld/water';
import { HOME, speciesById } from '../src/monsters/species';

// A short crossing on seed 7 (ports.ts is seeded): a dock on the great landmass and the nearest dock on
// an island across the same sea, about 1,400 tiles of sailing apart.
const SEED = 7, MAIN = 'dock:100451:100452', ISLE = 'dock:100453:100452';
const fixture = () => {
  const a = harbourById(SEED, MAIN), b = harbourById(SEED, ISLE);
  assert.ok(a && b, 'the fixture harbours exist (ports.ts generation changed: pick a new pair)');
  return { a: a!, b: b!, A: harbourAt(SEED, a!).p, B: harbourAt(SEED, b!).p };
};
const tiles = (p: V3, q: V3) => angle(p, q) * RADIUS;

test('harbours: the port towns and a dock on every coast, on walkable shore with the sea beside it', () => {
  const g = seaGrid(SEED), list = harbours(SEED);
  const ports = placesOf(SEED).filter(q => q.kind === 'port');
  assert.ok(list.filter(h => h.place).length >= ports.length * 0.8, 'nearly every port town is a harbour (not those on an inland lake)');
  assert.ok(list.length > 20 * ports.length, `far more harbours than port towns (${list.length})`);
  // Every landmass, down to the smallest islet the grid sees, has a harbour.
  const lands = new Set<number>();
  for (let c = 0; c < g.ocean.length; c++) if (!g.ocean[c]) lands.add(g.comp[c]);
  const served = new Set(list.map(h => h.land));
  for (const l of lands) assert.ok(served.has(l), `landmass ${l} has a harbour`);
  // The dock spots: walkable land, water within a few tiles.
  for (const h of list.filter((_, i) => i % 300 === 0)) {
    const { p, moor } = harbourAt(SEED, h);
    const t = baseTerrain(SEED, p);
    assert.ok(!BLOCKED[t] && !WATER[t], `${h.name}: the dock is on open ground`);
    assert.ok(tiles(p, moor) < 12, `${h.name}: the ship lies just off the dock`);
  }
});

test('planSea: walk within a landmass; across the water walk to the ship, sail to the harbour by the destination', () => {
  const { a, b, A, B } = fixture();
  assert.notEqual(landOf(SEED, A), landOf(SEED, B), 'the island is another landmass');
  // Within one landmass: no sailing.
  const inland = walk(A, tangent(A, B), -600).p;
  assert.equal(landOf(SEED, inland), landOf(SEED, A));
  assert.deepEqual(planSea(SEED, inland, A, a), { sail: false, why: 'one landmass: walk' });
  // Across: board where the ship is docked, land at the island's dock.
  const plan = planSea(SEED, inland, B, a);
  assert.ok(plan.sail, 'sails');
  if (!plan.sail) return;
  assert.equal(plan.board.id, a.id, 'boards where the ship is');
  assert.equal(plan.land.id, b.id, 'lands at the harbour by the destination');
  assert.equal(plan.moved, false);
  assert.ok(tiles(plan.route[plan.route.length - 1], B) < 1, 'the route ends at the dock');
  assert.ok(tiles(plan.route[0], A) < 12, 'and starts off the boarding dock');
  const sea = routeTiles(A, plan.route);
  assert.ok(sea > tiles(A, B) * 0.9 && sea < 4000, `a short crossing (${Math.round(sea)} tiles)`);
});

test('planSea: a ship the party cannot walk to (another landmass) is sent round to a harbour on the party\'s side', () => {
  const { a, b, A, B } = fixture();
  // The ship lies at the island; the party is on the great landmass and wants the island.
  const inland = walk(A, tangent(A, B), -600).p;
  const plan = planSea(SEED, inland, B, b);
  assert.ok(plan.sail);
  if (!plan.sail) return;
  assert.equal(plan.moved, true, 'the ship comes round');
  assert.equal(plan.board.land, landOf(SEED, inland), 'to the party\'s own landmass');
  // Nothing to do at all for a ship already on the party's side.
  const back = planSea(SEED, B, A, b);
  assert.ok(back.sail && back.board.id === b.id && !back.moved && back.land.land === a.land);
});

test('the sea in the way: the tries run out, never loop, and a voyage that got nearer starts them again', () => {
  const { A, B } = fixture();
  const t: SeaTries = { id: 'x', tries: 0, best: 5000 };
  assert.deepEqual(seaOpts(SEED, t, B), {}, 'try 0: plain');
  assert.ok(nextSeaTry(SEED, t, A, B));
  assert.equal(seaOpts(SEED, t, B).force, true, 'try 1: sail anyway');
  assert.ok(nextSeaTry(SEED, t, A, B));
  const o2 = seaOpts(SEED, t, B);
  assert.ok(o2.force && o2.boardAt && tiles(harbourAt(SEED, o2.boardAt).p, A) < 1, 'try 2: the ship comes to the party');
  assert.ok(nextSeaTry(SEED, t, A, B));
  assert.ok(seaOpts(SEED, t, B).landAt, 'try 3: ashore by the destination');
  assert.ok(nextSeaTry(SEED, t, A, B), 'try 4: the last resort (free sailing)');
  assert.equal(t.tries, SEA_TRIES);
  assert.equal(nextSeaTry(SEED, t, A, B), false, 'then nothing more: the walk stops as near as it can');
  dockedAt(t, 4900);
  assert.equal(t.tries, SEA_TRIES, 'docking no nearer keeps the count');
  dockedAt(t, 4000);
  assert.equal(t.tries, 0, 'docking much nearer starts again');
});

test('old saves: the ship docks at the harbour nearest the party on its landmass; afloat, it sails on to a harbour', () => {
  const { A, B } = fixture();
  const got = settleShip(SEED, walk(A, tangent(A, B), -600).p, false);
  assert.ok(got && 'ship' in got);
  if (!got || !('ship' in got)) return;
  const h = harbourOf(SEED, got.ship)!;
  assert.equal(h.land, landOf(SEED, A));
  assert.ok(tiles(got.ship.p, A) < 3000, 'near the party');
  // Out on the open sea between the two docks (in the old free boat): a voyage to the nearest harbour.
  const mid = walk(A, tangent(A, B), tiles(A, B) / 2).p;
  const sea = settleShip(SEED, mid, true, B);
  assert.ok(sea && 'voyage' in sea, 'afloat: a voyage');
  if (sea && 'voyage' in sea) assert.ok(sea.voyage.route.length >= 1 && sea.voyage.to.h.startsWith('dock:'));
});

/** A game on seed 7 with the ship, the party at p heading for q (a strong party: no fights decide anything). */
function game(p: V3, q: V3, name = 'the island') {
  const g = E.newGame(0, SEED);
  g.world = freshWorld(SEED);
  g.heroes.forEach(h => h.level = 60);
  g.gear.forEach(r => { r.tier = 8; });
  g.world.p = p; g.world.f = tangent(p, q);
  g.world.vehicles = { m: 1, canoe: 1, ship: 1 };
  g.world.dest = { id: 'test:dest', name, p: q };
  return g;
}

test('offline: walk to the ship, board, sail, dock at the island and walk in; the berth persists and the way back starts at it', () => {
  const { a, b, A, B } = fixture();
  const start = walk(A, tangent(A, B), -400).p, goal = walk(B, tangent(A, B), 40).p;
  assert.equal(landOf(SEED, goal), landOf(SEED, B));
  const g = game(start, goal);
  g.world!.ship = { h: a.id, p: A };
  const r = offlineWalk(g, 86400, 1e12, Infinity, { coarse: true });
  assert.equal(r.voyages, 1, 'one voyage');
  assert.ok((r.sailed ?? 0) > 500, `sailed (${r.sailed})`);
  assert.ok(r.journal?.some(j => j.text.startsWith(`Boarded the ship at ${a.name}`)), 'boarded where it was docked');
  assert.ok(r.journal?.some(j => j.text === `The ship docked at ${b.name}.`), 'docked at the island');
  assert.equal(r.arrived, 'the island');
  assert.equal(g.world!.ship?.h, b.id, 'the ship stays where the party left it');
  assert.equal(g.world!.voyage, undefined);
  // Saved and loaded: the berth is kept.
  const saved = JSON.parse(JSON.stringify(g.world));
  assert.deepEqual(saved.ship, g.world!.ship);
  // The way back starts at the ship, docked at the island.
  const g2 = game(g.world!.p, start, 'home');
  g2.world!.ship = saved.ship;
  const r2 = offlineWalk(g2, 86400, 1e12, Infinity, { coarse: true });
  assert.ok(r2.journal?.some(j => j.text.startsWith(`Boarded the ship at ${b.name}`)), 'boards at the island, where it was left');
  assert.equal(harbourOf(SEED, g2.world!.ship!)?.land, landOf(SEED, A), 'and leaves it back on the great landmass');
  assert.equal(r2.arrived, 'home');
});

test('offline: the ship docked far off on the party\'s side: the walk goes thousands of tiles to it first', () => {
  const { a, b, A, B } = fixture();
  // 2,500 tiles inland, straight back from the dock (dry going all the way).
  const start = walk(A, tangent(A, harbourAt(SEED, a).moor), -2500).p;
  assert.equal(landOf(SEED, start), a.land);
  assert.ok(!crossesOcean(SEED, start, walk(start, tangent(start, A), tiles(start, A) - 60).p, 400), 'a dry walk to the dock');
  const g = game(start, walk(B, tangent(A, B), 40).p);
  g.world!.ship = { h: a.id, p: A };
  const r = offlineWalk(g, 2 * 86400, 1e12, Infinity, { coarse: true });
  const texts = r.journal?.map(j => j.text) ?? [];
  assert.ok(texts[0]?.startsWith(`Boarded the ship at ${a.name}`), `walked to the ship and boarded there first (${texts.join(' / ')})`);
  assert.ok(texts.includes(`The ship docked at ${b.name}.`));
  assert.ok(r.walked > tiles(start, A) + 1000, 'the walk to the ship counts');
  assert.equal(r.arrived, 'the island');
});

test('offline: the ship on the far side of the water comes round; the party is never stranded', () => {
  const { a, b, A, B } = fixture();
  // Party on the great landmass, ship at the island, destination on the island: no walking to the ship.
  const g = game(walk(A, tangent(A, B), -300).p, walk(B, tangent(A, B), 40).p);
  g.world!.ship = { h: b.id, p: B };
  const r = offlineWalk(g, 86400, 1e12, Infinity, { coarse: true });
  assert.ok(r.journal?.some(j => /The ship was sent round/.test(j.text)), 'sent round');
  assert.equal(r.arrived, 'the island');
  void a; void AT_DOCK;
});

// ---- live play (world.ts) -----------------------------------------------------------------------
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

async function live(g: E.Game) {
  const { World } = await import('../src/world');
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextChest = 1e9; W.nextEnemy = 1e9;
  return { w, W, toasts };
}

test('live: a canoe meets freshwater monsters and a ship meets open-sea monsters', async () => {
  const start = planet(SEED).spawn;
  const g = game(start, [0, 0, 1]);
  g.totalKills = 50;
  const { w, W } = await live(g);
  W.withinWalls = () => false;
  W.icebergs = () => [];
  w.chart.props.fill(0);
  W.boat = true;
  for (const [tile, vessel, water, home] of [
    [Tile.Shallows, 'canoe', WaterKind.Lake, HOME.Riverbanks],
    [Tile.Sea, 'ship', WaterKind.Ocean, HOME.Sea],
  ] as const) {
    // A wide inland river and the open sea are both water to the renderer.
    w.chart.tiles.fill(tile);
    W.walkChart.tiles.fill(tile);
    W.waterKey = '';
    W.reachFl = null;
    W.enemy = null;
    W.nextEnemy = 0;
    W.vessel = vessel;
    if (vessel === 'ship') {
      const dock = { h: 'anchor', p: start };
      g.world!.voyage = { from: dock, to: dock, name: 'the coast', route: [] };
    }
    assert.equal(w.kindAt(w.pos), water);
    assert.equal(w.chart.terrainCounts(w.pos).sea > 0, vessel === 'ship');
    assert.equal(w.chart.wetness(w.pos).wet, vessel === 'ship' ? 0 : 1);
    W.explore();
    assert.ok(W.enemy, `an encounter from the ${vessel}`);
    const members = W.enemy.group ?? [W.enemy];
    for (const member of members) assert.equal(speciesById(member.look.species)?.home, home);
  }
});

test('live: on foot the open sea is a wall even with the ship; the party boards only at the ship\'s dock', async () => {
  const { a, A, B } = fixture();
  const g = game(A, walk(B, tangent(A, B), 40).p);
  g.world!.ship = { h: a.id, p: A };
  const { w, W, toasts } = await live(g);
  // Open sea just off this coast: a wall on foot.
  let sea: V3 | null = null;
  for (let s = 2; s < 40 && !sea; s++) { const q = walk(A, tangent(A, B), s).p; if (W.kindAt(q) === WaterKind.Ocean) sea = q; }
  assert.ok(sea, 'open sea off the dock');
  assert.equal(W.gated(sea), true, 'not on foot');
  // At the dock, with the destination across: aboard.
  for (let i = 0; i < 20 && !g.world!.voyage; i++) w.update(0.25, 0);
  assert.ok(g.world!.voyage, 'set sail from the dock');
  assert.equal(g.world!.ship, undefined, 'the ship has left its berth');
  assert.ok(toasts.some(t => t.title === 'All aboard'));
  assert.equal(W.gated(sea), false, 'aboard, the sea is open');
  assert.equal(W.travelMode, 'ship');
});

test('live: planning a sea trip, the harbourmaster names the port it sails to: known from then on', async () => {
  const { a, A } = fixture();
  // A port town over the water.
  const port = placesOf(SEED).find(q => {
    if (q.kind !== 'port' || landOf(SEED, q.p) === landOf(SEED, A)) return false;
    const t = planSea(SEED, A, q.p, a);
    return t.sail && t.land.place === q.id;
  })!;
  assert.ok(port, 'a port to sail to');
  const g = game(A, port.p);
  g.world!.ship = { h: a.id, p: A };
  const { W } = await live(g);
  g.world!.rumored = [];
  W.sea = null;   // planned anew
  assert.equal(nameKnown(g, port.id), false);
  assert.ok(W.seaTrip({ id: port.id, name: port.name, p: port.p }), 'by sea');
  assert.equal(nameKnown(g, port.id), true);
});

test('live: under sail it docks at the island, the party steps ashore and the ship stays there (and after a reload)', async () => {
  const { a, b, A, B } = fixture();
  const goal = walk(B, tangent(A, B), 40).p;
  const g = game(A, goal);
  g.world!.ship = { h: a.id, p: A };
  const { w, W, toasts } = await live(g);
  for (let i = 0; i < 20 && !g.world!.voyage; i++) w.update(0.25, 0);
  const v = g.world!.voyage!;
  assert.ok(v && v.to.h === b.id);
  // A reload mid-voyage sails on.
  const saved = JSON.parse(JSON.stringify(g));
  const g2 = Object.assign(E.newGame(0, SEED), saved) as E.Game;
  const { w: w2 } = await live(g2);
  assert.ok(g2.world!.voyage && g2.world!.voyage.to.h === b.id, 'still at sea after a reload');
  // Close to the island (the last stretch): sail in and dock.
  const near = v.route[v.route.length - 2] ?? v.route[0];
  g2.world!.voyage!.route = g2.world!.voyage!.route.slice(-2);
  g2.world!.p = walk(near, tangent(near, B), -6).p;
  for (let i = 0; i < 200 && g2.world!.voyage; i++) w2.update(0.25, 0);
  assert.equal(g2.world!.voyage, undefined, 'docked');
  assert.equal(g2.world!.ship?.h, b.id, 'the ship stays at the island');
  assert.ok(tiles(g2.world!.p, B) < AT_DOCK, 'ashore at the dock');
  void W; void toasts; void w;
});

test('live: an old save with the ship but no berth docks it at the nearest harbour; the walk then heads to it', async () => {
  const { A, B } = fixture();
  const start = walk(A, tangent(A, B), -300).p;
  const g = game(start, walk(B, tangent(A, B), 40).p);
  assert.equal(g.world!.ship, undefined);
  const { w, W, toasts } = await live(g);
  assert.ok(g.world!.ship, 'docked on load');
  const h = harbourOf(SEED, g.world!.ship!)!;
  assert.equal(h.land, landOf(SEED, start), 'on the party\'s own landmass');
  assert.ok(toasts.some(t => t.title === 'The ship is docked'));
  w.update(0.05, 0);
  const goal = W.seaGoal(g.world!.dest) as V3 | null;
  assert.ok(goal && tiles(goal, harbourAt(SEED, h).p) < 1, 'the walk goes to the ship first');
});

test('resume during an offline crossing shows the ship immediately and keeps the remaining route', async () => {
  const { a, A, B } = fixture();
  const g = game(A, walk(B, tangent(A, B), 40).p);
  g.world!.ship = { h: a.id, p: A };
  const { w, W } = await live(g);
  offlineWalk(g, 3600, 1e12, 600, { coarse: true });
  const voyage = g.world!.voyage;
  assert.ok(voyage);
  w.resync();
  assert.equal(w.travelMode, 'ship');
  assert.equal(W.boatT, 1);
  assert.equal(g.world!.voyage, voyage);
  assert.equal(g.world!.ship, undefined);
  w.jump(A, tangent(A, B));
  assert.equal(g.world!.voyage, undefined);
  assert.deepEqual(g.world!.ship, voyage.from);
});

test('reopening a stranded save reunites the party with its docked ship', async () => {
  const { a, b, A, B } = fixture();
  const mid = seaRoute(SEED, a, b)![1];
  const g = game(mid, B);
  g.world!.ship = { h: a.id, p: A };
  const { w } = await live(g);
  assert.equal(w.kindAt(mid), WaterKind.Ocean);
  assert.equal(w.travelMode, 'ship');
  assert.ok(g.world!.voyage);
  assert.equal(g.world!.ship, undefined);
});

test('opening in the shallows shows wading depth before the first update', async () => {
  const { a, A, B } = fixture();
  const g = game(A, B);
  g.world!.ship = { h: a.id, p: A };
  const { w } = await live(g);
  const shore = Array.from({ length: 40 }, (_, i) => walk(A, tangent(A, B), i / 2).p)
    .find(p => w.kindAt(p) === WaterKind.Shallow);
  assert.ok(shore);
  g.world!.p = shore;
  const reopened = await live(g);
  assert.equal(reopened.w.travelMode, 'wade');
  assert.equal(g.world!.ship?.h, a.id);
});

test('live: a swipe or a tap steers the ship, the coast stops it, and it then sails on to its harbour', async () => {
  const { a, b, A, B } = fixture();
  const g = game(A, walk(B, tangent(A, B), 40).p);
  g.world!.ship = { h: a.id, p: A };
  const { w, W } = await live(g);
  for (let i = 0; i < 20 && !g.world!.voyage; i++) w.update(0.25, 0);
  const save = g.world!, v = save.voyage!, dest = save.dest;
  assert.ok(v);
  // Out at sea.
  save.p = v.route[Math.floor((v.route.length - 1) / 2)];
  w.update(0.05, 0);
  const course = save.f, from = save.p;
  for (let i = 0; i < 8; i++) w.update(0.25, 1);
  const steered = save.f;
  assert.ok(angle(steered, course) > 0.5, 'the course does not overwrite the swipe');
  w.update(0.25, 0);
  assert.ok(angle(save.f, steered) < 0.01, 'keeps the new heading after release');
  assert.ok(tiles(from, save.p) > 0.5, 'sails while steered');
  assert.equal(save.dest, dest, 'the destination stays');
  const back = walk(save.p, save.f, -200).p;
  w.headToward(back, 'the water', false, {});
  w.update(0.25, 0);
  assert.ok(angle(save.f, tangent(save.p, [back[0] - save.p[0], back[1] - save.p[1], back[2] - save.p[2]])) < 0.05, 'a tap turns it too');
  assert.equal(save.dest, dest);
  for (let i = 0; i < 30; i++) w.update(0.25, 0);
  assert.equal(W.shipManual, false, 'back on course');
  assert.equal(v.to.h, b.id);
  assert.ok(tiles(v.route[v.route.length - 1], B) < 1, 'the new course ends at the harbour');
  // Steered at the shore: it never leaves the water.
  save.p = v.route[v.route.length - 2];
  w.update(0.05, 0);
  assert.ok(WATER[W.chart.tileAt(save.p)], 'afloat off the dock');
  w.headToward(walk(B, tangent(save.p, [B[0] - save.p[0], B[1] - save.p[1], B[2] - save.p[2]]), 30).p, 'over there', false, {});
  for (let i = 0; i < 20; i++) { w.update(0.25, 0); assert.ok(WATER[W.chart.tileAt(save.p)], 'stops at the coast'); }
  // Let go: it docks.
  for (let i = 0; i < 300 && save.voyage; i++) w.update(0.25, 0);
  assert.equal(save.voyage, undefined, 'docked');
  assert.equal(save.ship?.h, b.id);
});

test('live: under sail the ship goes round a wreck and an enemy, finds the wreck, and meets only sea creatures', async () => {
  const { speciesById, HOME } = await import('../src/monsters/species');
  const { a, A, B } = fixture();
  const g = game(A, walk(B, tangent(A, B), 40).p);
  g.world!.ship = { h: a.id, p: A };
  const { w, W } = await live(g);
  for (let i = 0; i < 20 && !g.world!.voyage; i++) w.update(0.25, 0);
  const save = g.world!, v = save.voyage!, mid = v.route[Math.floor(v.route.length / 2)];
  save.p = walk(mid, tangent(mid, [B[0] - mid[0], B[1] - mid[1], B[2] - mid[2]]), 5).p;
  w.update(0.05, 0);
  // Every wild group met from the ship is of the sea.
  const seen = new Set<string>();
  for (let i = 0; i < 150; i++) {
    W.enemy = null; W.nextEnemy = 0; W.spawnWaits = 9; W.explore(0);
    const e = W.enemy;
    if (!e) continue;
    assert.ok(W.chart.water(e.p), 'in the water');
    for (const l of [e.look, ...(e.group ?? []).map((m: any) => m.look)]) { seen.add(l.species); assert.equal(speciesById(l.species)?.home, HOME.Sea, l.species); }
  }
  assert.ok(seen.size >= 5, `met ${[...seen].join()}`);
  // An enemy dead ahead, and a marvel further on.
  const foe = { p: w.ahead(12), look: { archetype: 7, hue: 8, size: 1, seed: 3, species: 'giant-crab' }, name: 'Giant Crab', boss: false, level: 1, traits: { temper: 'passive', aggro: 0, speed: 1 }, pick: { choice: 'ignore', why: 'urgent' } };
  const marvel = { id: 'qa:marvel', kind: 'marvel', name: 'The Test Spire', p: w.ahead(30), region: 0, cx: 0, cy: 0 };
  W.nextEnemy = 1e9; W.enemy = foe;
  W.walkChart.pois.push(marvel);
  let nf = Infinity, nm = Infinity, sailed = 0, last = save.p;
  for (let i = 0; i < 400 && tiles(save.p, marvel.p) < 60 && sailed < 50; i++) {
    if (!W.walkChart.pois.includes(marvel)) W.walkChart.pois.push(marvel);
    w.update(0.1, 0);
    sailed += tiles(last, save.p); last = save.p;
    nf = Math.min(nf, tiles(save.p, foe.p)); nm = Math.min(nm, tiles(save.p, marvel.p));
    assert.ok(!W.battle, 'no fight with what it sails past');
  }
  assert.ok(sailed > 45, `sails on (${sailed})`);
  assert.ok(nf > 2.8 && nf < 8, `round the enemy (${nf})`);
  assert.ok(nm > 4 && nm < 8, `round the marvel (${nm})`);
  assert.ok(W.explorer.known(marvel.id), 'found from alongside');
  // Tapped, the ship goes for it and fights alongside, not on top of it.
  const { engageOnTap } = await import('../src/bigworld/fieldtap');
  const prey: any = { ...foe, p: w.ahead(12) };
  engageOnTap(prey); W.enemy = prey;
  for (let i = 0; i < 100 && !W.battle; i++) w.update(0.1, 0);
  assert.ok(W.battle, 'fights the tapped enemy');
  assert.ok(tiles(save.p, prey.p) > 2.2, `from alongside (${tiles(save.p, prey.p)})`);
});

// IDLE-125: icebergs (formations.ts) are only drawn, so the ship has to keep off them itself.
test('live: the ship sails round an iceberg on its course, on its own and at the helm, and nothing surfaces inside one', async () => {
  const { formationOfChunk } = await import('../src/bigworld/gen');
  const { HULL } = await import('../src/bigworld/seaway');
  const { floats } = await import('../src/bigworld/pilot');
  // An iceberg with open water all round it.
  const G = Math.PI * (3 - Math.sqrt(5)), ring = (c: V3, a: number, d: number) => { const e = tangent(c, [0, 0, 1]); return walk(c, turn(c, e, a), d).p; };
  let berg: ReturnType<typeof formationOfChunk> = null;
  for (let m = 0; m < 3000 && !berg; m++) {
    const z = 1 - 2 * (m + 0.5) / 3000, r = Math.sqrt(1 - z * z), t = tileOf([r * Math.cos(G * m), r * Math.sin(G * m), z] as V3);
    for (let q = 0; q < 9 && !berg; q++) {
      const f = formationOfChunk(SEED, t.face, Math.floor(t.i / 96) * 3 + q % 3, Math.floor(t.j / 96) * 3 + Math.floor(q / 3));
      if (f?.name === 'iceberg' && [30, 60, 90].every(d => Array.from({ length: 12 }, (_, k) => k * Math.PI / 6).every(a => floats(SEED, ring(f.p, a, d))))) berg = f;
    }
  }
  assert.ok(berg, 'an iceberg on open sea');
  const { a, b, A, B } = fixture();
  for (const helm of [false, true]) {
    const from = ring(berg.p, 1, 45), to = ring(berg.p, 1 + Math.PI, 60);
    const g = game(from, B), save = g.world!;
    save.voyage = { from: { h: a.id, p: A }, to: { h: b.id, p: B }, name: b.name, route: [to, walk(to, tangent(to, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]), 20).p, B] };
    save.f = tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
    const { w, W } = await live(g);
    let near = Infinity, sailed = 0, last = save.p;
    for (let i = 0; i < 1500 && tiles(save.p, to) > 12 && sailed < 140; i++) {
      W.enemy = null; W.nextEnemy = 1e9;
      if (helm && i % 10 === 0) w.headToward(to, 'the water', false, {});
      w.update(0.1, 0);
      sailed += tiles(last, save.p); last = save.p;
      near = Math.min(near, tiles(save.p, berg.p));
    }
    assert.ok(near > berg.R + HULL - 0.5, `clear of the ice (${near.toFixed(1)} of ${(berg.R + HULL).toFixed(1)}, helm ${helm})`);
    assert.ok(near < berg.R + HULL + 8, `it was in the way (${near.toFixed(1)})`);
    assert.ok(tiles(save.p, to) <= 12, `and past it (${tiles(save.p, to).toFixed(0)} tiles left, helm ${helm})`);
    if (helm) continue;
    // Stopped close by, facing it: no group springs up in the ice.
    save.p = ring(berg.p, 1, berg.R + 6); save.f = tangent(save.p, [berg.p[0] - save.p[0], berg.p[1] - save.p[1], berg.p[2] - save.p[2]]);
    w.update(0.01, 0);
    for (let i = 0; i < 60; i++) {
      W.enemy = null; W.nextEnemy = 0; W.spawnWaits = 9; W.explore(0);
      if (W.enemy) assert.ok(tiles(W.enemy.p, berg.p) > berg.R, 'a group in the ice');
    }
  }
});

test('live: a voyage left ashore on an island is back on the water at once, and sails on without touching land', async () => {
  const { floats } = await import('../src/bigworld/pilot');
  const hs = harbours(SEED);
  let hit: { a: typeof hs[0]; b: typeof hs[0]; route: V3[]; p: V3 } | null = null;
  for (let i = 0; i < 40 && !hit; i++) {
    const a = hs[i], b = hs.find(h => h !== a && h.sea === a.sea && angle(harbourAt(SEED, h).p, harbourAt(SEED, a).p) * RADIUS > 9000);
    const route = b && seaRoute(SEED, a, b);
    if (!b || !route || route.length < 4) continue;
    const f = tangent(route[1], [route[2][0] - route[1][0], route[2][1] - route[1][1], route[2][2] - route[1][2]]);
    for (let t = 20; t < angle(route[1], route[2]) * RADIUS; t += 20) { const p = walk(route[1], f, t).p; if (!floats(SEED, p)) { hit = { a, b, route: route.slice(2), p }; break; } }
  }
  assert.ok(hit, 'a route over an island');
  const g = game(hit.p, harbourAt(SEED, hit.b).p), save = g.world!;
  save.voyage = { from: { h: hit.a.id, p: harbourAt(SEED, hit.a).p }, to: { h: hit.b.id, p: harbourAt(SEED, hit.b).p }, name: hit.b.name, route: hit.route };
  const { w, W } = await live(g);
  assert.equal(w.travelMode, 'ship');
  assert.ok(WATER[W.chart.tileAt(save.p)], 'on the water from the first frame');
  const from = save.p;
  for (let i = 0; i < 1600 && save.voyage; i++) { w.update(0.25, 0); assert.ok(WATER[W.chart.tileAt(save.p)], `afloat (${i})`); }
  assert.ok(angle(from, save.p) * RADIUS > 200, 'sails on');
});
