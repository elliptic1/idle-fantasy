// Todd: the "Treasure spotted" banner in the middle of the screen was annoying. A spotted chest now
// gets no centre label at all; it glints on the map and a small chip under the HUD fades by itself,
// driven by World.treasureCue (bumped once per newly spotted chest). Treasure behaviour is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

test('a spotted chest shows no centre label and bumps the cue once per chest', () => {
  const g = E.newGame(0, 4242);
  const toasts: string[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  let chests = 0, prev: unknown = null, framesWithChest = 0;
  const seq0 = w.treasureCue.seq;
  for (let f = 0; f < 30 * 240; f++) {
    w.update(1 / 30, 0);
    const t = W.treasure;
    if (t && t !== prev) chests++;
    prev = t;
    if (t) {
      framesWithChest++;
      assert.ok(!/spotted|treasure|crate/i.test(w.status.label), `no centre label for a chest (got "${w.status.label}")`);
      // A chest at a place or stash names it (chestSites.ts siteCue): "Treasure at the Old Waystone".
      assert.match(w.treasureCue.label, /nearby|^Treasure (at|by) /);
    }
  }
  assert.ok(chests > 0 && framesWithChest > 0, 'a chest turned up');
  assert.equal(w.treasureCue.seq - seq0, chests, 'one cue per newly spotted chest, never per frame');
  assert.ok(!toasts.some(t => /spotted/i.test(t)), 'no "spotted" toast either');
});
