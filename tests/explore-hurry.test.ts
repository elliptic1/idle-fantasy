// Explore This Area, far off (Todd 2026-12-13): the trip to the area is a journey like Go Here: the
// "-> Area · 2 h" bar, the same Hurry options and gem prices, the long offline road; on arrival the
// party starts exploring exactly as before (exploremode.ts EXPLORE_GO, world.ts exploreArea).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import * as G from '../src/gems';
import { applyHurry, hurryEta, hurryQuotes } from '../src/hurry';
import { freshWorld, migrateWorld } from '../src/bigworld/migrate';
import { placesOf } from '../src/bigworld/places';
import { etaSeconds } from '../src/bigworld/travel';
import { offlineWalk } from '../src/bigworld/offline';
import { approaching, EXPLORE_GO, exploreDest, migrateApproach, newExplore, pickWaypoint } from '../src/bigworld/exploremode';
import { regionAt } from '../src/bigworld/gen';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';

const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
const SEED = 7;

/** A strong party at home (no danger halts on the road) and a place `lo..hi` seconds of walking away. */
function strongGame(lo: number, hi: number) {
  const g = E.newGame(0, SEED);
  for (const h of g.heroes) h.level = 60;
  g.gear.forEach(r => { r.level = 120; r.tier = 6; });
  g.world = freshWorld(SEED);
  const from = g.world.p;
  const t = placesOf(SEED).find(q => { const s = etaSeconds(SEED, from, q.p, 12); return s > lo && s < hi; });
  assert.ok(t, 'a spot at that distance');
  return { g, t: t! };
}
/** Explore This Area on a spot `lo..hi` away, as World.exploreArea sets it: the first leg, under EXPLORE_GO. */
function exploreTrip(lo: number, hi: number) {
  const { g, t } = strongGame(lo, hi);
  const w = g.world!, name = 'Testvale';
  w.explore = newExplore(t.p, name, regionAt(SEED, t.p));
  // Far off, the first waypoint is the nearest part of the area not yet seen (nothing seen here yet).
  const first = pickWaypoint(w.explore, w.p, null, { seen: () => false, passable: () => true, rnd: () => 0.5 })!;
  w.explore.n = 1; w.explore.way.push(first);
  w.dest = { id: EXPLORE_GO, name, p: first };
  return { g, t, name, first };
}
/** The same journey chosen with Go Here (a place at the same spot): no exploring. */
function goHereTwin(g: E.Game) {
  const c: E.Game = structuredClone(g), w = c.world!;
  w.explore = undefined;
  w.dest = { id: 'pl:twin', name: 'Twin', p: g.world!.dest!.p };
  return c;
}
const tiers = (qs: ReturnType<typeof hurryQuotes>) => qs.map(q => ({ kind: q.kind, label: q.label, secs: q.secs, gems: q.gems, eta: q.eta, xp: q.xp, gold: q.gold, chests: q.chests }));

test('the trip leg id is not an explore-mode id (so the bar shows the ETA and Hurry), but counts as exploring', () => {
  assert.equal(EXPLORE_GO.startsWith('explore'), false);
  assert.equal(exploreDest(EXPLORE_GO), true);
  assert.equal(exploreDest('explore:3'), true);
  assert.equal(exploreDest('pl:4'), false);
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  // The HUD bar's explore chip (no ETA, no Hurry) is only for waypoints in the area.
  assert.match(main, /if \(xp && d\.id\.startsWith\('explore'\)\) \{\s*hb\.hidden = true;/);
});

test('Explore This Area far off: an ETA and Hurry options identical in cost and tiers to Go Here', () => {
  for (const [lo, hi] of [[2 * 3600, 6 * 3600], [10 * 3600, 30 * 3600], [2.2 * 86400, 6 * 86400]]) {
    const { g } = exploreTrip(lo, hi);
    assert.ok(approaching(g.world!));
    const eta = hurryEta(g);
    assert.ok(eta > G.HURRY.minSecs, `an ETA over an hour (${Math.round(eta)} s)`);
    const twin = goHereTwin(g);
    assert.equal(eta, hurryEta(twin), 'same ETA as Go Here to the same spot');
    const qs = hurryQuotes(g), qt = hurryQuotes(twin);
    assert.ok(qs.length >= 1 && qs.some(q => q.kind === 'arrive'), 'Hurry options offered');
    if (lo >= G.HURRY.fourHFrom) assert.equal(qs[0].kind, 'skip', 'a skip tier too on a long trip');
    assert.deepEqual(tiers(qs), tiers(qt));
    assert.deepEqual(qs.map(q => q.gems), G.hurryOptions(eta).map(o => o.gems));
  }
});

test('Hurry a skip on the trip: walks on, spends the quoted gems like Go Here, still heading to explore', () => {
  const { g, name } = exploreTrip(10 * 3600, 30 * 3600);
  const twin = goHereTwin(g);
  const [skip] = hurryQuotes(g), [skipT] = hurryQuotes(twin);
  assert.equal(skip.gems, skipT.gems);
  G.earnGems(g, 100); G.earnGems(twin, 100);
  const gems0 = G.gemCount(g), xp0 = g.xpTotal, gold0 = g.gold;
  const r = applyHurry(g, skip, 1e12), rt = applyHurry(twin, skipT, 1e12);
  assert.ok(r.ok && rt.ok, !r.ok ? r.reason : '');
  if (!r.ok || !rt.ok) return;
  assert.equal(r.arrived, false);
  assert.equal(G.gemCount(g), gems0 - skip.gems);
  assert.equal(G.gemCount(g), G.gemCount(twin), 'the same gems spent as Go Here');
  assert.equal(g.xpTotal, xp0 + skip.xp);
  assert.equal(g.gold, gold0 + skip.gold);
  assert.equal(g.world!.dest?.id, EXPLORE_GO, 'still on the way to the area');
  assert.equal(g.world!.explore?.name, name);
  assert.ok(hurryEta(g) < skip.eta - 2 * 3600, `eta ${Math.round(skip.eta)} -> ${Math.round(hurryEta(g))}`);
});

test('Hurry Arrive now on the trip: the party is at the area and exploring starts (next waypoint inside it)', () => {
  const { g, t, name } = exploreTrip(3 * 3600, 30 * 3600);
  const arrive = hurryQuotes(g).find(q => q.kind === 'arrive')!;
  assert.equal(arrive.gems, hurryQuotes(goHereTwin(g)).find(q => q.kind === 'arrive')!.gems);
  G.earnGems(g, arrive.gems);
  const gems0 = G.gemCount(g);
  const r = applyHurry(g, arrive, 1e12);
  assert.ok(r.ok && r.arrived, !r.ok ? r.reason : 'arrived');
  assert.equal(G.gemCount(g), gems0 - arrive.gems);
  const w = g.world!, st = w.explore!;
  assert.ok(st && !st.done, 'still exploring');
  assert.match(w.dest!.id, /^explore:\d+$/, `a waypoint of the area (${w.dest!.id})`);
  assert.equal(w.dest!.name, name);
  assert.ok(st.n >= 2, 'the roaming has begun');
  assert.ok(tiles(w.p, t.p) < st.r + 80, `at the area (${Math.round(tiles(w.p, t.p))} tiles from its heart)`);
  assert.ok(tiles(w.dest!.p, t.p) <= st.r + 1, 'the next waypoint is inside the area');
  assert.equal(approaching(w), false);
});

test('offline catch-up: the party reaches the area while away and starts exploring', () => {
  const { g, t, name } = exploreTrip(2 * 3600, 6 * 3600);
  const eta = hurryEta(g);
  // A short absence: still on the way (the long road, not the tile-by-tile explore walk).
  const short: E.Game = structuredClone(g);
  const r0 = offlineWalk(short, 1800, 1e12);
  assert.ok(r0.walked > 1000, `walked ${r0.walked} tiles in half an hour`);
  assert.equal(short.world!.dest?.id, EXPLORE_GO);
  // A long one: there, and exploring.
  const r = offlineWalk(g, eta * 3 + 3600, 1e12);
  assert.equal(r.arrived, name);
  const w = g.world!;
  assert.match(w.dest!.id, /^explore:/, `exploring (${w.dest!.id})`);
  assert.ok(w.explore && w.explore.n >= 2);
  assert.ok(tiles(w.p, t.p) < w.explore.r + 80, 'at the area');
  assert.ok(r.journal?.some(n => n.text === `Reached ${name}: the party starts exploring.`));
});

test('offline, a short trip on foot: reaches the area and explores it tile by tile in the same absence', () => {
  const { g } = strongGame(0, 1e9);
  const w = g.world!;
  // A spot ~300 tiles off (inside the tile-by-tile walk).
  const c = placesOf(SEED).map(q => q.p).find(p => { const d = tiles(w.p, p); return d > 250 && d < 450; });
  assert.ok(c, 'a spot ~300 tiles away');
  w.explore = newExplore(c!, 'Nearvale', regionAt(SEED, c!));
  const first = pickWaypoint(w.explore, w.p, null, { seen: () => false, passable: () => true, rnd: () => 0.5 })!;
  w.explore.n = 1; w.explore.way.push(first);
  w.dest = { id: EXPLORE_GO, name: 'Nearvale', p: first };
  const r = offlineWalk(g, 6 * 3600, 1e12);
  assert.equal(w.explore.n > 2 || !!w.explore.done, true, `explored on (legs ${w.explore.n})`);
  assert.ok(r.walked > 300);
});

test('Go Here is unchanged: it ends exploring and the trip leg', () => {
  const { g } = exploreTrip(2 * 3600, 6 * 3600);
  const src = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  assert.match(src, /walkTo\(id: string, name: string, target: V3\) \{\s*this\.game\.world!\.explore = undefined;/);
  // A quest's walk (setDestination with another id) ends it too.
  assert.match(src, /if \(!d\.id\.startsWith\('explore'\)\) w\.explore = undefined;/);
  assert.equal(approaching(goHereTwin(g).world!), false);
});

test('saves: the trip leg round-trips through JSON, and an old save still on its first leg far off is migrated', () => {
  const { g } = exploreTrip(2 * 3600, 6 * 3600);
  const back = JSON.parse(JSON.stringify(g)) as E.Game;
  migrateWorld(back);
  assert.equal(back.world!.dest?.id, EXPLORE_GO);
  assert.deepEqual(back.world!.explore, g.world!.explore);
  // Before this change the trip was the area's first waypoint, 'explore:1'.
  const old = JSON.parse(JSON.stringify(g)) as E.Game;
  old.world!.dest!.id = 'explore:1';
  migrateWorld(old);
  assert.equal(old.world!.dest?.id, EXPLORE_GO, 'migrated to the trip leg');
  assert.ok(hurryQuotes(old).length >= 1, 'and it gets Hurry');
  // Inside the area already, or further along: left alone.
  const inside = structuredClone(old);
  inside.world!.dest!.id = 'explore:1'; inside.world!.p = inside.world!.explore!.c;
  assert.equal(migrateApproach(inside.world as never), false);
  assert.equal(inside.world!.dest!.id, 'explore:1');
  const later = structuredClone(old);
  later.world!.dest!.id = 'explore:4'; later.world!.explore!.n = 4;
  assert.equal(migrateApproach(later.world as never), false);
});

// ---- the live World ------------------------------------------------------------------------------
const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'measureText' ? () => ({ width: 10 }) : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as any).DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

async function liveWorld() {
  const { World } = await import('../src/world');
  const g = E.newGame(0, SEED);
  g.hometown = true;
  for (const h of g.heroes) h.level = 60;
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e12; W.nextChest = 1e12; W.startBattle = () => {}; W.enemy = null;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  return { g, w, W, toasts };
}

test('World: Explore This Area far off sets the trip leg (ETA, Hurry) and arriving starts the roaming', async () => {
  const { g, w, W } = await liveWorld();
  const home = g.world!.p;
  const t = placesOf(SEED).find(q => { const s = etaSeconds(SEED, home, q.p, 12); return s > 3 * 3600 && s < 30 * 3600; })!;
  w.exploreArea(t.p);
  const wd = g.world!;
  assert.equal(wd.dest?.id, EXPLORE_GO, 'a journey, not an explore waypoint');
  assert.equal(wd.dest?.name, wd.explore?.name);
  assert.equal(wd.explore?.n, 1);
  assert.ok(hurryEta(g) > G.HURRY.minSecs);
  assert.deepEqual(tiers(hurryQuotes(g)), tiers(hurryQuotes(goHereTwin(g))));
  // Near the area (Explore This Area right here): no trip leg, the roaming starts at once (as before).
  const { g: g2, w: w2 } = await liveWorld();
  w2.exploreArea(g2.world!.p);
  assert.match(g2.world!.dest?.id ?? '', /^explore:1$/);
  // Arrive (the Hurry/offline walk puts the party by the waypoint; resync as main.ts does).
  wd.p = wd.dest!.p;
  W.jump(wd.p, wd.f);
  for (let k = 0; k < 20 && wd.dest?.id === EXPLORE_GO; k++) W.update(0.1, 0);
  assert.match(wd.dest?.id ?? '', /^explore:\d+$/, `exploring on arrival (${wd.dest?.id})`);
  assert.ok((wd.explore?.n ?? 0) >= 2);
});
