// Gem travel (Todd, 2026-12-11): a second button beside "Walk there" takes the party there at once for
// Purple Gems (src/gemtravel.ts, World.gemTravel, main.ts gemTravelButton).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import * as V from '../src/vitals';
import { crossesOcean } from '../src/bigworld/water';
import { APPROACH_TILES, approachTiles } from '../src/bigworld/offline';
import { GEM_TRAVEL, gemTravelBlocker, gemTravelGems, gemTravelShort, payGemTravel, planGemTravel } from '../src/gemtravel';
import { gemCount, HURRY, hurryGems, WARP_TIERS } from '../src/gems';
import { STORY_WALK, WALK_IN, walkOnlyZones } from '../src/bigworld/airship';
import { placesOf, STARFORGE_ID } from '../src/bigworld/places';
import { MOAT_OUT } from '../src/bigworld/ember-isle';
import { planet } from '../src/bigworld/gen';
import { angle, RADIUS, tangent, turn, walk, type V3 } from '../src/bigworld/sphere';
import { ICONS } from '../src/ui/icons';

const H = 3600, D = 86400;
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
/** A point `d` tiles from p (a fixed bearing). */
const away = (p: V3, d: number, b: V3 = [0, 0, 1]): V3 => walk(p, tangent(p, Math.abs(p[2]) < 0.9 ? b : [1, 0, 0]), d).p;
const open = { sea: false, firm: () => true, storm: () => null, zones: [] };

// ---- price ------------------------------------------------------------------------------------
test('price: a few gems at least, sqrt of the walking hours skipped, capped', () => {
  assert.equal(gemTravelGems(0), GEM_TRAVEL.min);
  assert.equal(gemTravelGems(-5), GEM_TRAVEL.min);
  assert.equal(gemTravelGems(NaN), GEM_TRAVEL.min);
  assert.equal(gemTravelGems(10 * 60), 3);
  assert.equal(gemTravelGems(H), 5);
  assert.equal(gemTravelGems(6 * H), 8);
  assert.equal(gemTravelGems(D), 14);
  assert.equal(gemTravelGems(3 * D), 23);
  assert.equal(gemTravelGems(8 * D), 37);
  assert.equal(gemTravelGems(30 * D), GEM_TRAVEL.max);
  assert.equal(gemTravelGems(1e12), GEM_TRAVEL.max);
  assert.equal(gemTravelGems(Infinity), GEM_TRAVEL.min, 'a broken ETA never charges the cap');
  assert.equal(GEM_TRAVEL.min, 3); assert.equal(GEM_TRAVEL.max, 50);
});

test('price: monotonic, whole gems, within min..max', () => {
  let last = 0;
  for (let s = 0; s <= 40 * D; s += 600) {
    const g = gemTravelGems(s);
    assert.ok(Number.isInteger(g) && g >= GEM_TRAVEL.min && g <= GEM_TRAVEL.max, `${s}: ${g}`);
    assert.ok(g >= last, `monotonic at ${s}s`);
    last = g;
  }
});

test('price: dearer than a warp to a visited town, far cheaper than Hurry (which pays the skipped time)', () => {
  for (const [secs, warp] of [[12 * H, WARP_TIERS[0].gems], [2 * D, WARP_TIERS[1].gems], [5 * D, WARP_TIERS[2].gems], [12 * D, WARP_TIERS[3].gems]] as const) {
    assert.ok(gemTravelGems(secs) > warp, `${secs}s: ${gemTravelGems(secs)} > warp ${warp}`);
    assert.ok(gemTravelGems(secs) < hurryGems(secs), `${secs}s: ${gemTravelGems(secs)} < Hurry ${hurryGems(secs)}`);
  }
  assert.ok(gemTravelGems(10 * D) < HURRY.max);
});

// ---- affordability and payment ---------------------------------------------------------------
test('payment: exactly the price, refused (nothing taken) when short, never below zero', () => {
  const g = { gems: { n: 20 } };
  assert.equal(gemTravelShort(20, 14), 0);
  assert.equal(gemTravelShort(10, 14), 4);
  assert.equal(gemTravelShort(-3, 14), 14);
  const r = payGemTravel(g, { gems: 14 });
  assert.deepEqual(r, { ok: true, gems: 14, left: 6 });
  assert.equal(gemCount(g), 6);
  const no = payGemTravel(g, { gems: 14 });
  assert.equal(no.ok, false);
  assert.equal(!no.ok && no.short, 8);
  assert.equal(gemCount(g), 6, 'nothing taken');
  assert.deepEqual(payGemTravel(g, { gems: 6 }), { ok: true, gems: 6, left: 0 });
  assert.equal(payGemTravel(g, { gems: 3 }).ok, false);
  assert.equal(gemCount(g), 0);
  const empty: { gems?: { n: number } } = {};
  assert.equal(payGemTravel(empty, { gems: 3 }).ok, false);
  assert.equal(gemCount(empty), 0);
});

// ---- the plan: landings and restrictions ------------------------------------------------------
test('plan: an open destination lands about 30 s of walking short of it and is priced by the skipped walk', () => {
  const seed = 7, to = planet(seed).spawn, from = away(to, 5000);
  const r = planGemTravel(seed, from, to, 'Home', open);
  assert.ok(r.ok);
  assert.ok(Math.abs(r.walkIn - APPROACH_TILES) < 0.5, `walk in ${r.walkIn}`);
  assert.ok(Math.abs(r.skipped - (5000 - APPROACH_TILES)) < 1);
  assert.equal(r.gems, gemTravelGems(r.secs));
  assert.equal(r.note, undefined);
});

test('plan: right ahead there is nothing to skip; across the open sea it needs a ship', () => {
  const seed = 7, to = planet(seed).spawn;
  const r = planGemTravel(seed, away(to, 10), to, 'Home', open);
  assert.equal(r.ok, false);
  // Sea check on: find a real sea crossing from home and check the gate opens with the ship.
  const pl = planet(seed);
  let far: V3 | null = null;
  for (const q of placesOf(seed)) {
    const p = planGemTravel(seed, pl.spawn, q.p, q.name, { ...open, sea: true });
    if (!p.ok && /ship first/.test(p.reason)) { far = q.p; break; }
  }
  assert.ok(far, 'some place lies across the sea');
  assert.equal(planGemTravel(seed, pl.spawn, far!, 'X', { ...open, sea: true, vehicles: { ship: 1 } }).ok, true);
  assert.equal(planGemTravel(seed, pl.spawn, far!, 'X', { ...open, sea: true, vehicles: { airship: 1 } }).ok, true);
});

test('plan: a walk-only approach (dungeon WALK_IN, Starforge STORY_WALK) lands outside it, charges only the skipped part', () => {
  const seed = 7, zones = walkOnlyZones(seed);
  const dungeon = placesOf(seed).find(q => q.kind === 'dungeon' || q.kind === 'cave' || q.kind === 'tower')!;
  const from = away(dungeon.p, 20000);
  const r = planGemTravel(seed, from, dungeon.p, dungeon.name, { ...open, zones });
  assert.ok(r.ok);
  assert.ok(r.walkIn >= WALK_IN, `lands ${r.walkIn} tiles out`);
  for (const z of zones) assert.ok(tiles(z.p, r.land) >= z.r, 'never inside a walk-only zone');
  assert.match(r.note ?? '', /on foot/);
  const plain = planGemTravel(seed, from, dungeon.p, dungeon.name, open);
  assert.ok(plain.ok && r.skipped < plain.skipped && r.gems <= plain.gems);

  const sf = placesOf(seed).find(q => q.id === STARFORGE_ID)!;
  const s = planGemTravel(seed, away(sf.p, 30000), sf.p, sf.name, { ...open, zones });
  assert.ok(s.ok);
  assert.ok(s.walkIn >= STORY_WALK, `Starforge lands ${s.walkIn} tiles out`);
  // From outside, the Molten Sea (ember-isle.ts) is the outermost walk-only ring: gems land beyond the
  // lava and the note says why (only the airship crosses it).
  assert.ok(s.walkIn >= MOAT_OUT, `Starforge lands ${s.walkIn} tiles out, beyond the Molten Sea`);
  assert.match(s.note ?? '', /Molten Sea/);
  // Already inside the approach: nothing to buy, a clear reason.
  const inside = planGemTravel(seed, away(sf.p, STORY_WALK - 200), sf.p, sf.name, { ...open, zones });
  assert.equal(inside.ok, false);
  assert.match(!inside.ok ? inside.reason : '', /Walk there/);
});

test('plan: a storm (no-fly zone) over the place lands at its edge; rough ground backs off to firm ground', () => {
  const seed = 7, to = planet(seed).spawn, from = away(to, 9000);
  const st = { c: to, r: 1500, name: 'the Squall' };
  const r = planGemTravel(seed, from, to, 'X', { ...open, storm: p => tiles(p, st.c) < st.r ? st : null });
  assert.ok(r.ok && r.walkIn >= 1500 && /Squall/.test(r.note ?? ''));
  // Water / mountain for the first 100 tiles out: it lands on the first firm ground beyond.
  const rough = planGemTravel(seed, from, to, 'X', { ...open, firm: p => tiles(p, to) > 100 });
  assert.ok(rough.ok && rough.walkIn > 100 && rough.walkIn < 110, `${rough.ok && rough.walkIn}`);
  const none = planGemTravel(seed, from, to, 'X', { ...open, firm: () => false });
  assert.equal(none.ok, false);
});

test('plan: a port approached from any side, the sea too, is always reachable, from outside its walls with no sea between', () => {
  const seed = 7, vehicles = { ship: 1, airship: 1 };
  let outside = 0, n = 0;
  for (const q of placesOf(seed).filter(q => q.kind === 'port').slice(0, 28)) for (let k = 0; k < 4; k++) {
    const from = walk(q.p, turn(q.p, tangent(q.p, [0, 0, 1]), k * Math.PI / 2), 20000).p;
    const r = planGemTravel(seed, from, q.p, q.name, { vehicles, arrive: approachTiles(seed, q.id), zones: [], storm: () => null });
    assert.ok(r.ok, `${q.name} side ${k}: ${!r.ok ? r.reason : ''}`);
    n++;
    if (r.walkIn >= approachTiles(seed, q.id) - 1 && r.walkIn <= approachTiles(seed, q.id) + 50 && !crossesOcean(seed, r.land, q.p, 4)) outside++;
  }
  assert.ok(outside >= n * 0.95, `${outside} of ${n} land outside with a dry way in`);
});

test('blocker: no gem travel mid-battle, in a wipe, inside, or during another trip', () => {
  const idle = { battle: false, defeat: false, travel: false, inside: null };
  assert.equal(gemTravelBlocker(idle), null);
  assert.match(gemTravelBlocker({ ...idle, battle: true })!, /battle/);
  assert.ok(gemTravelBlocker({ ...idle, defeat: true }));
  assert.ok(gemTravelBlocker({ ...idle, travel: true }));
  assert.match(gemTravelBlocker({ ...idle, inside: 'Briarwood' })!, /Leave Briarwood/);
});

test('the bolt icon is an 8x8 grid like the other travel icons', () => {
  assert.equal(ICONS.bolt.length, 8);
  for (const row of ICONS.bolt) assert.equal(row.length, 8);
});

test('main.ts: the button sits next to Walk there on the place card, opens the shop when short, saves after', () => {
  const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const card = src.slice(src.indexOf('function placeTapCard'), src.indexOf('function shroudTapCard'));
  assert.ok(card.indexOf("travelButton('walk'") < card.indexOf('gemTravelButton('), 'after Walk there in the same row');
  const go = src.slice(src.indexOf('function gemTravelTo'), src.indexOf('function warpCostTo'));
  assert.match(go, /gemTravelBlocker\(\)/);
  assert.match(go, /showGemsShort\(/);
  assert.match(go, /payGemTravel\(game, plan\)/);
  assert.match(go, /save\(\)/);
});

// ---- the live World: battle refusal, the jump, no healing ---------------------------------------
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

async function world(seed = 7) {
  const { World } = await import('../src/world');
  const g = E.newGame(0, seed);
  g.hometown = true;
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e12; W.nextChest = 1e12; W.startBattle = () => {}; W.enemy = null;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  return { g, w, W, toasts };
}
const run = (w: { update(dt: number, s: number): void }, secs: number) => { for (let f = 0; f < secs * 10; f++) w.update(0.1, 0); };
/** A firm landable place a few thousand tiles from home, no sea on the way. */
function target(w: { planGemTravel(p: V3, n: string, id?: string): ReturnType<typeof planGemTravel> }, seed = 7) {
  const home = planet(seed).spawn;
  for (const q of placesOf(seed)) {
    const d = tiles(home, q.p);
    if (d < 1500 || d > 20000) continue;
    const plan = w.planGemTravel(q.p, q.name, q.id);
    if (plan.ok) return { q, plan };
  }
  throw new Error('no target');
}

test('World: refused mid-battle (nothing moves, the walk is kept)', async () => {
  const { g, w, W } = await world();
  const { q, plan } = target(w);
  const before = [...g.world!.p];
  W.battle = { foe: { name: 'Slime', boss: false }, foes: [], round: 1, wipe: 0 };
  assert.match(w.gemTravelBlocker()!, /battle/);
  assert.equal(w.gemTravel({ id: q.id, name: q.name, p: q.p }, plan), false);
  assert.deepEqual(g.world!.p, before);
  assert.equal(g.world!.dest, undefined);
});

test('World: the party lands at the plan, walks on toward the place, the KO\'d stay KO\'d (no healing)', async () => {
  const { g, w, W, toasts } = await world();
  const v = V.vitalsOf(g);
  v.hp.splice(0, 4, 0, 0.4, 0, 0.7); v.ko.splice(0, 4, true, false, true, false);
  v.mp.fill(0); V.bagOf(g).potions = 0; V.bagOf(g).feathers = 0;
  V.syncPool(g);
  const hp0 = [...v.hp], ko0 = [...v.ko], pool0 = g.hp;
  g.world!.explore = { n: 1 } as never;   // exploring ends too
  const { q, plan } = target(w);
  assert.ok(plan.ok);
  assert.ok(plan.walkIn >= approachTiles(7, q.id) - 0.5, 'lands outside the walls, a walk away');
  assert.equal(w.gemTravel({ id: q.id, name: q.name, p: q.p }, plan), true);
  assert.ok(w.gemTravelBlocker(), 'one trip at a time');
  assert.equal(g.world!.dest?.id, q.id, 'the place is the Walk there goal (the party walks in)');
  assert.equal(g.world!.explore, undefined);
  W.update(0.6, 0);   // the walk-out ends: the jump (and a step or two on toward the place)
  assert.ok(tiles(g.world!.p, plan.land) < 3, `landed ${tiles(g.world!.p, plan.land)} from the plan`);
  assert.ok(toasts.some(t => t.title === `Arrived near ${q.name}`));
  // The jump itself heals nobody (the KO'd stay down, no HP back); a party that then walks into the place it was
  // sent to (castles, towns: Todd 2026-12-12) is looked after by its church and inn like any other visit.
  assert.deepEqual(v.ko, ko0, 'the KO\'d stay down');
  assert.deepEqual(v.hp.map((h, i) => ko0[i] ? h : +h.toFixed(6)), hp0.map((h, i) => ko0[i] ? h : +h.toFixed(6)), 'no HP back');
  assert.equal(g.hp, pool0);
  run(w, 2);
  assert.ok(W.inside || w.gemTravelBlocker() === null, 'free again after arriving (or walked into the place)');
  assert.equal(g.world!.airship, undefined, 'no airship appears');
});
