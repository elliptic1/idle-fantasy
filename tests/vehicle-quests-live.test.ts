// Live play (world.ts) for the vehicle quests from a block and the Molten Sea (Todd, 2026-12-12): the
// block's one message names the new quest, the party heads for the maker, and a party stranded on the
// Starforge's isle (an old save) gets the airship.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, cross, norm, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { isleCentre, isleDistance, MOAT_OUT, onForgeIsle } from '../src/bigworld/ember-isle';
import { crossesOcean, oceanAt, WaterKind } from '../src/bigworld/water';
import { errandId, vehicleQuest } from '../src/bigworld/vehicle-quests';
import { storyRoute } from '../src/bigworld/story-route';
import { worldAdapter } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

function around(c: V3, r: number, a: number): V3 {
  const f0 = tangent(c, Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), s = norm(cross(c, f0));
  return walk(c, [f0[0] * Math.cos(a) + s[0] * Math.sin(a), f0[1] * Math.cos(a) + s[1] * Math.sin(a), f0[2] * Math.cos(a) + s[2] * Math.sin(a)], r).p;
}
function live(seed: number, at: V3, face: V3, vehicles: E.Game['world'] extends infer W ? W extends { vehicles?: infer V } ? V : never : never) {
  const g = E.newGame(0, seed);
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextChest = 1e9; W.nextEnemy = 1e9;
  g.world!.p = at; g.world!.f = tangent(at, face);
  g.world!.vehicles = vehicles;
  const sys = new QuestSystem(g, worldAdapter(w as never), { now: () => 1e12 });
  sys.start();
  return { g, w, W, toasts, sys };
}

test('live: at the Molten Sea without the airship, one message and the "Find the airship" quest; the party heads for the sky captain', () => {
  const seed = 4242, c = isleCentre(seed)!;
  const at = around(c, MOAT_OUT + 6, 0.4);
  const { g, w, toasts, sys } = live(seed, at, c, { m: 1, canoe: 1, ship: 1 });
  for (let i = 0; i < 12 && !toasts.some(t => /Molten Sea/.test(t.title)); i++) w.update(0.25, 0);
  const t = toasts.find(x => x.title === 'The Molten Sea');
  assert.ok(t, `the message (${toasts.map(x => x.title).join(' | ')})`);
  assert.match(t!.detail, /Nothing crosses it but an airship/);
  assert.match(t!.detail, /New quest: Find the airship/);
  const town = vehicleQuest(seed, 'airship').town;
  assert.ok(t!.detail.includes(town.name), 'says where');
  const q = sys.byId(errandId('airship'));
  assert.ok(q && q.state === 'active');
  assert.equal(g.world!.dest?.id, town.id, 'the party heads for the sky captain\'s town');
  assert.equal(g.world!.dest?.vehicle, 'airship');
  // Said once per stretch of shore: more time there adds no second message or quest.
  for (let i = 0; i < 8; i++) w.update(0.25, 0);
  assert.equal(toasts.filter(x => x.title === 'The Molten Sea').length, 1);
  assert.equal(sys.quests.filter(x => x.id === errandId('airship')).length, 1);
  assert.ok(!onForgeIsle(seed, g.world!.p) && isleDistance(seed, g.world!.p) > MOAT_OUT - 1, 'never on the lava');
});

test('live: at the open sea without a ship, one message and the "Find a boat" quest', () => {
  const seed = 7, route = storyRoute(seed), a = route[3].site.p, b = route[4].giver.p;
  assert.ok(crossesOcean(seed, a, b));
  const { g, w, W, toasts, sys } = live(seed, a, b, { m: 1, canoe: 1 });
  w.update(0.25, 0);
  // Deep ocean on the walking chart near the party's way over the sea: where the coarse sea starts, then
  // the chart's own water kinds there.
  const f = tangent(a, b), len = angle(a, b) * RADIUS;
  let s0 = 0;
  while (s0 < len && !oceanAt(seed, walk(a, f, s0).p)) s0 += 25;
  const shore = walk(a, f, Math.max(0, s0 - 60)).p;
  g.world!.p = shore; g.world!.f = tangent(shore, b);
  w.update(0.05, 0);
  let sea: V3 | null = null;
  for (let s = 0; s < 120 && !sea; s += 1) {
    const q = walk(shore, tangent(shore, b), s).p;
    if (W.kindAt(q) === WaterKind.Ocean) sea = q;
  }
  assert.ok(sea, 'found the sea');
  W.noteGate(sea);
  const t = toasts.find(x => x.title === 'The open sea');
  assert.ok(t);
  assert.match(t!.detail, /cannot cross the open sea without a ship/);
  assert.match(t!.detail, /New quest: Find a boat/);
  assert.match(t!.detail, /shipwright/);
  const q = sys.byId(errandId('ship'))!;
  assert.ok(q && q.state === 'active');
  assert.equal(g.world!.dest?.vehicle, 'ship');
  assert.equal(g.world!.dest?.id, q.steps[0].targetId);
});

test('live: a party on the Starforge\'s isle without the airship (an old save) is given it, parked on the isle', () => {
  const seed = 4242, c = isleCentre(seed)!;
  const at = around(c, 3300, 1.1);
  const { g, w, toasts } = live(seed, at, c, { m: 1, canoe: 1, ship: 1 });
  for (let i = 0; i < 6; i++) w.update(0.25, 0);
  assert.ok(g.world!.vehicles?.airship, 'the airship is the party\'s');
  assert.ok(g.world!.airship && onForgeIsle(seed, g.world!.airship.p), 'parked on the isle');
  assert.ok(toasts.some(t => /Airship/.test(t.title)));
});
