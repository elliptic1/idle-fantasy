import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as V from '../src/vitals';

const noop = () => {};
// A stand-in 2D context that accepts every call (gradients and patterns included).
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

// t378u: Rally (5 Purple Gems) after a wipe: get up where the party fell, or end the rest at camp.
test('Rally: revive in place while falling, full heal while resting at camp after a wipe, raise the KO\'d on the road, nothing otherwise', () => {
  const g = E.newGame(0, 4242);
  g.heroes.forEach(h => { h.level = 20; });
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9; g.hp = 1;
  for (let f = 0; f < 5; f++) w.update(1 / 30, 0);
  assert.equal(w.rallyKind, null, 'nothing to rally from');
  assert.equal(w.rally(), false);
  // Every hero down: the fall.
  const at = [...w.pos];
  w.wipe();
  w.update(0.5, 0);
  assert.equal(w.rallyKind, 'revive');
  assert.equal(w.rally(), true);
  assert.equal(g.hp, 1);
  assert.equal(w.rallyKind, null);
  for (let f = 0; f < 90; f++) w.update(1 / 30, 0);
  assert.ok(Math.hypot(w.pos[0] - at[0], w.pos[1] - at[1], w.pos[2] - at[2]) < 0.001, 'not sent back to camp');
  // Fall all the way: respawn at camp, everyone up but weak (FF rules), resting at the fire. Rally there is a full heal.
  w.wipe();
  for (let f = 0; f < 100 && w.rallyKind !== 'heal'; f++) w.update(1 / 30, 0);
  assert.equal(w.rallyKind, 'heal');
  assert.equal(w.resting_, true, 'resting at the camp fire');
  assert.ok(g.hp! < 1);
  assert.equal(w.rally(), true);
  assert.equal(g.hp, 1);
  assert.equal(w.rallyKind, null);
  // On the road with a hero KO'd (vitals.ts): Rally raises the fallen at once.
  const v = V.vitalsOf(g);
  v.ko[1] = true; v.hp[1] = 0; V.syncPool(g);
  assert.equal(w.rallyKind, 'heal');
  assert.equal(w.rally(), true);
  assert.equal(v.ko[1], false);
  assert.equal(g.hp, 1);
  assert.equal(w.rallyKind, null);
});
