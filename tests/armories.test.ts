// t381u: armories are real town shops. Armory N is a town in the tier-N lands; the party starts
// knowing armory 1 (home); walking into armory N reveals armory N+1; tiers are bought only there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { armoriesOf, armoryOf, armoryStock, autoBuy, bandStart } from '../src/bigworld/armories';
import { homeOf, placeDanger, placesOf } from '../src/bigworld/places';
import { townFloor } from '../src/bigworld/town-gen';
import { angle } from '../src/bigworld/sphere';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

for (const seed of [7, 1337, 4242]) {
  test(`armory towns (seed ${seed}): one per tier, home first, each in its tier's lands, further out as tiers rise`, () => {
    const list = armoriesOf(seed);
    assert.deepEqual(list.map(a => a.tier), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(new Set(list.map(a => a.place.id)).size, 8, 'eight different towns');
    assert.ok(list.every(a => a.place.kind === 'town' || a.place.kind === 'port'));
    assert.equal(list[0].place.id, homeOf(seed).id, 'armory 1 is the start town');
    const home = homeOf(seed).p;
    for (const a of list.slice(1)) {
      const d = placeDanger(seed, a.place);
      assert.ok(E.tierCap(d) >= Math.min(a.tier, 7), `T${a.tier} at danger ${d.toFixed(2)} (band from ${bandStart(a.tier).toFixed(2)})`);
    }
    assert.ok(angle(home, list[7].place.p) > angle(home, list[1].place.p) * 5, 'the last armory is far beyond the second');
    assert.deepEqual(armoriesOf(seed), list, 'deterministic');
  });
}

test('a new party knows armory 1 and has bought nothing; tiers are not sold from the Heroes screen', () => {
  const g = E.newGame(0, 7);
  assert.deepEqual({ ...E.armoryState(g) }, { ...E.ARMORY_DEFAULTS, version: 1 });
  g.gold = 1e6; g.level = 6;
  assert.ok(g.gear.every((_, i) => !E.armoryHas(g, i)));
  assert.equal(E.buyTiers(g), 0);
});

test('old saves: every tier up to their best is known and visited, the next one is heard of', () => {
  const g = E.newGame(0, 7);
  g.gear[3].tier = 4; g.level = 2;   // tierCap(2) = 2, best gear tier 4
  delete (g.modules as Record<string, unknown>).armories;
  const back = E.readSave(JSON.stringify(g), g.stamp);
  const st = E.armoryState(back);
  assert.equal(st.visited, 4);
  assert.equal(st.known, 5);
  assert.equal(st.auto, false);
  assert.ok(back.gear.some((_, i) => E.armoryHas(back, i)), 'tiers up to 4 can still be bought');
  // A save that already has the block is left alone.
  assert.equal(E.armoryState(E.readSave(JSON.stringify(back), back.stamp)).visited, 4);
});

test('stock and auto-buy: armory N sells Tier N for every row below it, auto-buy takes the cheapest it can afford', () => {
  const g = E.newGame(0, 7);
  const stock = armoryStock(g, 3);
  assert.equal(stock.length, 12);
  assert.ok(stock.every(x => x.price === E.tierCost(x.slot, g.gear[x.slot], 3)));
  const cheapest = Math.min(...stock.map(x => x.price));
  g.gold = cheapest * 2 + 1;
  const bought = autoBuy(g, 3);
  assert.equal(bought.length, 2);
  assert.ok(bought.every(i => g.gear[i].tier === 3 && g.gear[i].level === 1));
  assert.ok(g.gold < cheapest);
});

test('an armory hamlet has its armory, and the party heads there first', () => {
  const seed = 7, a = armoriesOf(seed).find(x => x.place.tier === 'hamlet')!;
  assert.ok(a, 'seed 7 has a hamlet armory');
  const plan = { id: a.place.id, kind: 'town' as const, theme: 'town' as const, name: a.place.name, floors: 1, level: 2, seed, region: a.place.region, palette: 0, tier: 'hamlet' as const };
  const plain = townFloor(plan, 100);
  assert.ok(!plain.buildings!.some(b => b.kind === 'armory'), 'an ordinary hamlet has none');
  const f = townFloor({ ...plan, armory: a.tier }, 100);
  assert.ok(f.buildings!.some(b => b.kind === 'armory'));
  assert.equal(f.stops[0].kind, 'smith');
});

function world(seed = 7) {
  const g = E.newGame(0, seed);
  const toasts: string[] = [], shops: { tier: number; first: boolean }[] = [];
  const signals = new Proxy({}, {
    get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title)
      : k === 'armoryShop' ? (s: { tier: number; first: boolean }) => shops.push(s) : noop,
  }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  return { g, w, W, toasts, shops };
}
const enter = (W: Record<string, any>, seed: number, tier: number) => {
  const a = armoryOf(seed, tier)!.place;
  return W.enterInterior({ id: a.id, kind: a.kind, name: a.name, region: a.region, p: a.p });
};

test('walking into armory N: visited, armory N+1 heard of (rumour, journal note, toast), the shop opens at the counter', () => {
  const { g, w, W, toasts, shops } = world();
  assert.equal(W.nextArmory().tier, 1);
  assert.ok(enter(W, 7, 2));
  const st = E.armoryState(g);
  assert.equal(st.visited, 2);
  assert.equal(st.known, 3);
  const next = armoryOf(7, 3)!.place;
  assert.ok(w.explorer.rumored(next.id), 'armory 3 is on the Map');
  assert.ok(g.world!.rumours!.some(r => r.text.includes(next.name) && r.text.includes('Tier 3')));
  assert.ok(toasts.some(t => t.includes(next.name)));
  assert.equal(W.nextArmory().tier, 3);
  for (let f = 0; f < 30 * 90 && !shops.length; f++) w.update(1 / 30, 0);
  assert.deepEqual(shops.map(s => [s.tier, s.first]), [[2, true]], 'the shop opened once, NEW on the first visit');
  // The party waits at the counter while the shop is open, and walks on when it closes.
  const stop = W.inside.stop;
  for (let f = 0; f < 30 * 20; f++) w.update(1 / 30, 0);
  assert.equal(W.inside?.stop, stop, 'still at the counter');
  W.shopHold = 0;
  for (let f = 0; f < 30 * 120 && W.inside?.stop === stop; f++) w.update(1 / 30, 0);
  assert.notEqual(W.inside?.stop, stop);
  assert.equal(E.armoryState(g).seen, 2);
});

test('time at the open shop is not taken from the visit, and the party walks on as soon as it closes', () => {
  const { w, W, shops } = world();
  assert.ok(enter(W, 7, 2));
  for (let f = 0; f < 30 * 90 && !shops.length; f++) w.update(1 / 30, 0);
  const s = W.inside, stop = s.stop, left = s.visitMax - s.time;
  for (let f = 0; f < 30 * 60; f++) w.update(1 / 30, 0);
  assert.equal(s.stop, stop, 'at the counter');
  assert.ok(Math.abs(s.visitMax - s.time - left) < 1, `${left.toFixed(1)} s were left, now ${(s.visitMax - s.time).toFixed(1)}`);
  W.shopHold = 0;   // the player closes the shop (main.ts)
  let t = 0;
  for (; t < 60 && W.inside === s && s.stop === stop; t += 1 / 30) w.update(1 / 30, 0);
  assert.ok(t < 5, `walked on after ${t.toFixed(1)} s`);
});

test('with auto-buy on, the party buys what it can afford at the counter instead of opening the shop', () => {
  const { g, w, W, shops } = world();
  const st = E.armoryState(g);
  st.auto = true;
  g.gold = 2_000;
  enter(W, 7, 2);
  for (let f = 0; f < 30 * 90 && g.gear.every(r => r.tier === 1); f++) w.update(1 / 30, 0);
  assert.ok(g.gear.some(r => r.tier === 2), 'bought Tier 2 gear');
  assert.equal(shops.length, 0);
});

test('an ordinary town smith sells no tiers, and points to the next armory', () => {
  const { g, w, W, shops } = world();
  g.gold = 1e6;
  const tiers = g.gear.map(r => r.tier);
  const other = placesOf(7).find(p => (p.kind === 'town' || p.kind === 'port') && p.tier !== 'hamlet' && !armoriesOf(7).some(a => a.place.id === p.id))!;
  W.enterInterior({ id: other.id, kind: other.kind, name: other.name, region: other.region, p: other.p });
  for (let f = 0; f < 30 * 120 && W.inside; f++) w.update(1 / 30, 0);
  assert.deepEqual(g.gear.map(r => r.tier), tiers);
  assert.equal(shops.length, 0);
});
