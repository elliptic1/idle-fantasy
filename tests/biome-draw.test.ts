// Todd (2026-12-14): "the image was frozen but I could still hear them walking". The climate looks
// (palettes.ts: Emerald Jungle and four more, indices 10-14) had no entry in world.ts's per-biome light
// and weather tables, so every overworld draw threw in those lands while the walk went on. Every biome
// must draw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BIOMES } from '../src/palettes';

const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h })
    : k === 'width' ? 390 : k === 'height' ? 844 : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

test('the overworld draws in every biome look (incl. the climate looks)', () => {
  const w = new World({ width: 1080, height: 2404, getContext: () => stub } as never, E.newGame(0, 7), new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any;
  for (let i = 0; i < BIOMES.length; i++) {
    W.amb.fill(0); W.amb[i] = 1;
    assert.doesNotThrow(() => w.draw(), `${BIOMES[i].name} (${i})`);
  }
});
