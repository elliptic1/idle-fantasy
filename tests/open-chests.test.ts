// Opened chests (Todd, 2026-12-10: "sitting there open and empty"; 2026-12-12: "What's up with all these
// treasure chests ... They look open"): an opened chest stays open and empty for a short while, then fades
// out and is gone; only a few are ever kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { ageOpenChests, OPEN_CHEST_FADE, OPEN_CHEST_LIFE, OPEN_CHEST_MAX, openChestAlpha, openChestNear, openChestsShown, recordOpenChest, sanitizeOpenChests } from '../src/bigworld/openChests';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { openGround } from './open-ground';

const noop = () => {};
// A canvas stand-in deep enough for World.draw() (as in tap-foe.test.ts): every call returns a chainable stub.
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const fakeCtx = stub;
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

/** A world whose party is standing on a chest; returns once it has been opened. */
function openOne() {
  const g = E.newGame(0, 4242);
  openGround(g);   // away from the home town: a party that strolls in stops the world's clock
  const w = new World({ width: 0, height: 0, getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  let p: V3 = [...(W.pos as V3)] as V3;
  W.treasure = { p, tier: 3 };
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  // The party keeps walking: keep the chest under its feet until it is opened (p: where that was).
  for (let f = 0; f < 30 * 3 && W.treasure; f++) { p = [...(W.pos as V3)] as V3; W.treasure.p = p; w.update(1 / 30, 0); }
  return { g, w, W, p };
}

test('an opened chest stays a while where it was, open and empty, and is not a target or a tap any more', () => {
  const { g, w, W, p } = openOne();
  assert.equal(W.treasure, null, 'opened');
  assert.equal(g.chests, 1);
  assert.equal(g.openChests?.length, 1, 'kept in the save');
  assert.ok(angle(g.openChests![0].p, p) < 1e-9, 'at the spot it was opened');
  assert.equal(g.openChests![0].tier, 3);
  // While its reveal plays the reveal draws it; afterwards the world draws it open (chest(ctx, true)).
  for (let f = 0; f < 30 * 8 && W.opening; f++) w.update(1 / 30, 0);
  assert.equal(W.opening, null);
  assert.equal(openChestsShown(g, W.opening?.p).length, 1, 'drawn as an open, empty chest');
  assert.equal(openChestsShown(g, p).length, 0, 'not twice while its own reveal is on screen');
  w.draw();
  assert.ok(!(W.tapBoxes as { kind: string }[]).some(b => b.kind === 'chest'), 'no tap box: nothing left to take');
  // Standing on it for a long while: never opened again, never a detour target again.
  for (let f = 0; f < 30 * 20; f++) w.update(1 / 30, 0);
  assert.equal(g.chests, 1, 'cannot be opened or looted again');
  assert.equal(W.treasure, null, 'not a target');
  assert.equal(g.openChests?.length, 1);
  // ...then it fades out and is gone (the list empties, nothing drawn).
  for (let f = 0; f < 30 * (OPEN_CHEST_LIFE + 2); f++) { w.update(1 / 30, 0); if (W.treasure) W.treasure = null; }
  assert.equal(g.openChests?.length ?? 0, 0, 'gone after OPEN_CHEST_LIFE seconds');
  assert.equal(openChestsShown(g, null).length, 0);
});

test('an opened chest fades in its last seconds and is never solid', () => {
  const c = { p: [1, 0, 0] as V3, tier: 1, age: 0 };
  assert.equal(openChestAlpha(c), 1);
  c.age = OPEN_CHEST_LIFE - OPEN_CHEST_FADE; assert.equal(openChestAlpha(c), 1);
  c.age = OPEN_CHEST_LIFE - OPEN_CHEST_FADE / 2; assert.ok(Math.abs(openChestAlpha(c) - 0.5) < 1e-9);
  c.age = OPEN_CHEST_LIFE; assert.equal(openChestAlpha(c), 0);
  const g = { openChests: [c] };
  ageOpenChests(g, 0.1);
  assert.equal(g.openChests.length, 0);
  // Never solid: with opened chests lying right beside the party, none is a footprint (nearFeet).
  const { W } = openOne();
  const before = (W.nearFeet(W.walkChart.toChart(W.pos)) as unknown[]).length;
  for (let i = 0; i < 4; i++) recordOpenChest(W.game, [W.pos[0], W.pos[1], W.pos[2]], 1);
  assert.equal((W.nearFeet(W.walkChart.toChart(W.pos)) as unknown[]).length, before, 'opened chests add no footprint');
});

test('no new chest spawns on top of an opened one', () => {
  const { g, W, p } = openOne();
  assert.ok(openChestNear(g, p));
  assert.ok(!openChestNear(g, [p[0] + 10 / RADIUS, p[1], p[2]].map((v, _i, a) => v / Math.hypot(...a)) as V3));
  // The wander-find path refuses a spot right beside an open chest too.
  W.treasure = null;
  assert.ok(openChestNear(g, [p[0] + 0.5 / RADIUS, p[1], p[2]].map((v, _i, a) => v / Math.hypot(...a)) as V3));
});

test('open chests persist through save and load', () => {
  const { g } = openOne();
  assert.equal(g.openChests?.length, 1);
  const back = E.readSave(JSON.stringify(g), g.stamp);
  assert.deepEqual(back.openChests, g.openChests);
  const again = E.readSave(JSON.stringify(back), back.stamp);
  assert.deepEqual(again.openChests, g.openChests);
});

test('migration: an old save (no list) starts with none; junk is dropped; the list stays small', () => {
  const g = E.newGame(0, 99);
  const old = JSON.parse(JSON.stringify(g));
  delete old.openChests;
  assert.deepEqual(E.readSave(JSON.stringify(old), g.stamp).openChests, []);
  old.openChests = [{ p: [1, 0, 0], tier: 2, age: 3 }, { p: [1, 0], tier: 1, age: 1 }, { p: [0, 'x', 1], tier: 1, age: 1 }, null, { p: [0, 1, 0], tier: 99, age: 5 }];
  assert.deepEqual(E.readSave(JSON.stringify(old), g.stamp).openChests, [{ p: [1, 0, 0], tier: 2, age: 3 }, { p: [0, 1, 0], tier: 8, age: 5 }]);
  // An old save's pile of ageless chests (up to 64, kept for ever) is gone at once.
  old.openChests = Array.from({ length: 64 }, (_, i) => ({ p: [Math.cos(i), Math.sin(i), 0], tier: 1 }));
  assert.deepEqual(E.readSave(JSON.stringify(old), g.stamp).openChests, []);
  assert.deepEqual(sanitizeOpenChests('nope'), []);
  const h = {};
  for (let i = 0; i < OPEN_CHEST_MAX + 10; i++) recordOpenChest(h, [Math.cos(i), Math.sin(i), 0], 1);
  assert.equal((h as { openChests: unknown[] }).openChests.length, OPEN_CHEST_MAX, 'oldest dropped first');
});
