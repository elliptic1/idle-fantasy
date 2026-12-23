// Falling snow lies on the land itself (Todd 2026-12-23: "this pattern on the ground is ... moving with my party and
// moving in weird directions"): the dusting at a spot is the same wherever the camera stands and however it turns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { offset, planet, Tile, WATER } from '../src/bigworld/gen';
import { dustAt } from '../src/bigworld/ground3d';
import { WIN } from '../src/bigworld/stream';
import { sub, tangent } from '../src/bigworld/sphere';
import { CLOSE, rowAt } from '../src/bigworld/view3d';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const ctx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const G = globalThis as any;
G.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
G.ImageData ??= class { data: Uint8ClampedArray; constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(width * height * 4); } };
const { World } = await import('../src/world');
const VW = 180;

test('the dusting drawn on the ground is the one that belongs to that spot, on every heading', () => {
  const w = new World({ getContext: () => ctx } as never, E.newGame(0, 7), new Proxy({}, { get: () => noop }) as never) as any;
  const p = planet(7).spawn;
  for (const [ex, ny] of [[0, 50], [35, 35], [50, 0], [-35, -35]]) {
    const f = tangent(p, sub(offset(p, ex, ny), p));
    w.jump(p, f);
    try { w.draw(); } catch { /* sprites need a real canvas; the ground is already rendered */ }
    const g3 = w.g3, inp = { ...g3.input, step: 1, cam: CLOSE }, chart = inp.chart;
    const shot = (snowing: number) => { g3.render({ ...inp, snowing }); return new Uint8Array(g3.px.buffer).slice(); };
    const dry = shot(0), snow = shot(1);
    const spots: number[][] = [];
    for (let d = CLOSE.dp - 1; d < CLOSE.dp + 5; d += 0.25) for (let lat = -2; lat <= 2; lat += 0.25) {
      const q = g3.toChart(d, lat), t = chart.tiles[(q.y | 0) * WIN + (q.x | 0)];
      if (WATER[t] || t === Tile.River) continue;
      const x = Math.round(VW / 2 + lat * CLOSE.f / d), y = Math.round(rowAt(CLOSE, d, g3.altAt(chart, q.x, q.y) - inp.h0));
      if (x < 0 || x >= VW || y < 0 || y >= 320) continue;
      const o = (y * VW + x) * 4;
      spots.push([(snow[o] - dry[o]) / (231 - dry[o]), q.x + chart.ai, q.y + chart.aj, lat, d]);
    }
    /** How well the drawn dusting matches the dust at the spots `at` names (correlation). */
    const match = (at: (s: number[]) => number[]) => {
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (const s of spots) { const [x, y] = at(s), want = dustAt(x, y, 0, 1), got = s[0]; n++; sx += got; sy += want; sxx += got * got; syy += want * want; sxy += got * want; }
      return (sxy - sx * sy / n) / Math.sqrt((sxx - sx * sx / n) * (syy - sy * sy / n));
    };
    const pc = g3.toChart(CLOSE.dp, 0), own = match(s => [s[1], s[2]]), unturned = match(s => [pc.x + chart.ai + s[3], pc.y + chart.aj - s[4]]);
    console.log(`heading ${ex},${ny}: ${spots.length} spots, own ground ${own.toFixed(2)}, camera's axes ${unturned.toFixed(2)}`);
    assert.ok(spots.length > 100 && own > 0.6 && own > unturned + 0.3, `the snow does not lie on its own ground: ${own.toFixed(2)}`);
  }
});

test('no pattern in the lighting mesh is placed by unturned camera coordinates', () => {
  const src = readFileSync(new URL('../src/dimensional/lighting.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /site\.xz\s*\+\s*weather/);
});
