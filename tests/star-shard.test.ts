// Star Shards (Todd 2026-12-27): picked up from a few steps off, and gone from the world once taken.
// Fireflies seen from the airship are faint single pixels, so they don't read as loot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { drawFireflies } from '../src/bigworld/wildlife-draw';
import { tangent, walk } from '../src/bigworld/sphere';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

test('a Star Shard is taken from 3.5 tiles off, not from 6, and only once', () => {
  const g = E.newGame(0, 7), toasts: string[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const W = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  const p = W.pos, f = tangent(p, [0, 0, 1]);
  const shard = { id: 'test:shard', kind: 'shard', name: 'Test Star Shard', region: 0, p: walk(p, f, 6).p, cx: 0, cy: 0 };
  W.walkChart.pois = [shard];
  W.checkPlaces();
  assert.equal(W.explorer.shards, 0, 'too far');
  assert.equal(W.shardTaken(shard), false);
  shard.p = walk(p, f, 3.5).p;
  W.checkPlaces();
  assert.equal(W.explorer.shards, 1, 'picked up');
  assert.equal(W.shardTaken(shard), true, 'gone from the world');
  W.checkPlaces();
  assert.equal(W.explorer.shards, 1, 'once');
  assert.equal(toasts.filter(t => t === shard.name).length, 1);
});

test('fireflies from the airship: single pixels, dimmer than on foot', () => {
  const look = (aloft: boolean) => {
    let a = 1, peak = 0, size = 0;
    const c = { set globalAlpha(v: number) { a = v; }, get globalAlpha() { return a; }, fillStyle: '', fillRect: (_x: number, _y: number, w: number) => { peak = Math.max(peak, a); size = Math.max(size, w); } };
    drawFireflies(c as never, 100, 100, 1, 2, 5, 1, aloft);
    return { peak, size };
  };
  const foot = look(false), air = look(true);
  assert.equal(foot.size, 3); assert.equal(air.size, 1);
  assert.ok(air.peak > 0 && air.peak < foot.peak / 2);
});
