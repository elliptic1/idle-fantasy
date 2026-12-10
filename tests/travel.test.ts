// Map / quest-board travel wording (Todd could not tell "Travel" from "Head there"): Warp is the
// instant jump to a visited town, Walk there sets the heading; a failed warp says why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { ICONS } from '../src/ui/icons';
import { TRAVEL, travelLabel, warpable } from '../src/ui/travel';

test('travel wording: Warp vs Walk there, with icons and one-line hints', () => {
  // t378u: a warp shows its Purple Gem price when it has one.
  assert.equal(travelLabel('warp'), 'Warp');
  assert.equal(travelLabel('warp', 6), 'Warp · 6');
  assert.equal(travelLabel('walk'), 'Walk there');
  assert.match(TRAVEL.warp.hint, /^Warp: instantly return to a town or camp you.ve visited, for Purple Gems$/);
  assert.equal(TRAVEL.walk.hint, 'Walk there: the party sets off toward it');
  for (const k of ['town', 'port', 'castle', 'camp']) assert.ok(warpable(k), k);
  for (const k of ['dungeon', 'wreck', 'lair', 'shrine']) assert.ok(!warpable(k), k);
  for (const n of [TRAVEL.warp.icon, TRAVEL.walk.icon]) { assert.equal(ICONS[n].length, 8); assert.equal(ICONS[n][0].length, 8); }
});

test('a failed warp has a reason (no silent no-op)', async () => {
  const noop = () => {};
  const fakeCtx: unknown = new Proxy({}, { get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop, set: () => true });
  const g0 = globalThis as unknown as { document?: unknown };
  g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
  (globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  const { World } = await import('../src/world');
  const w = new World({ getContext: () => fakeCtx } as never, E.newGame(0, 4242), new Proxy({}, { get: () => noop }) as never) as unknown as Record<string, any>;
  assert.match(w.warpBlocker('town:nowhere'), /visited/);
  assert.equal(w.fastTravel('town:nowhere'), false);
  const j = w.explorer.journal as { id: string; kind: string }[];
  j.push({ id: 'dungeon:x', kind: 'dungeon', name: 'X', region: 0, p: w.pos } as never);
  assert.match(w.warpBlocker('dungeon:x'), /Walk there/);
  j.push({ id: 'town:y', kind: 'town', name: 'Y', region: 0, p: w.pos } as never);
  assert.equal(w.warpBlocker('town:y'), null);
  w.travel = { id: 'town:y' };
  assert.match(w.warpBlocker('town:y'), /Already warping/);
});
