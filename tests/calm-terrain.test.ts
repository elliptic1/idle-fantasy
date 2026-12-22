// The land from up high is calm (Todd 2026-12-22: "make the terrain easier to look at and cleaner at this altitude"):
// no confetti of single trees, blades and stones at bird's-eye, nothing changed on foot, nothing blinking on the walk.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { offset, planet } from '../src/bigworld/gen';
import { calmAt } from '../src/bigworld/horizon';
import { scoutCamera } from '../src/bigworld/scoutcam';
import { sub, tangent, walk } from '../src/bigworld/sphere';
import { CLOSE, WIDE } from '../src/bigworld/view3d';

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
const VW = 180, VH = 320, ROWS = 300;   // the rows above the bottom bar

/** A world at a wooded mountainside, and its ground input at a scout level. */
function at(seed: number, x: number, y: number) {
  const w = new World({ getContext: () => ctx } as never, E.newGame(0, seed), new Proxy({}, { get: () => noop }) as never) as any;
  const p = offset(planet(seed).spawn, x, -y), f = tangent(p, sub(offset(p, 0, -50), p));
  w.jump(p, f);
  try { w.draw(); } catch { /* sprites need a real canvas; the ground is already rendered */ }
  w.g3.input.hf.budget = Infinity;
  return { g3: w.g3, inp: { ...w.g3.input, step: 1, far: 1400 }, p, f };
}
const diff = (a: Uint8Array, i: number, b: Uint8Array, j: number) => Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]);
const shot = (g3: any, inp: object) => { g3.render(inp); return new Uint8Array(g3.px.buffer).slice(); };

test('calm starts above the walking views and is full at bird\'s-eye', () => {
  const px = (level: number) => { const c = scoutCamera(CLOSE, level); return c.f / c.dp; };
  for (const c of [CLOSE, WIDE]) assert.equal(calmAt(c.f / c.dp), 0);
  assert.ok(calmAt(px(1)) > 0.2 && calmAt(px(1)) < 0.8);
  assert.equal(calmAt(px(2)), 1);
  for (let l = 0; l < 2; l += 0.1) assert.ok(calmAt(px(l + 0.1)) >= calmAt(px(l)));
});

test('from bird\'s-eye the land is calm and holds still; on foot it is drawn as before', () => {
  const { g3, inp, p, f } = at(7, -900, 700);
  for (const cam of [CLOSE, scoutCamera(CLOSE, 2)]) g3.render({ ...inp, cam });
  inp.hf.frame += 100;   // the far cells just computed have faded in
  assert.deepEqual(shot(g3, { ...inp, cam: CLOSE }), shot(g3, { ...inp, cam: CLOSE, calm: 0 }), 'the walking view changed');
  const cam = scoutCamera(CLOSE, 2);
  const rough = (px: Uint8Array) => {   // share of neighbouring pixels that jump in colour
    let n = 0, c = 0;
    for (let y = 110; y < ROWS; y++) for (let x = 1; x < VW; x++) { const o = (y * VW + x) * 4; n++; if (diff(px, o, px, o - 4) > 60) c++; }
    return 100 * c / n;
  };
  const before = rough(shot(g3, { ...inp, cam, calm: 0 })), after = rough(shot(g3, { ...inp, cam }));
  console.log(`rough pixels ${before.toFixed(1)}% -> ${after.toFixed(1)}%`);
  assert.ok(after < before * 0.6, `still busy: ${before.toFixed(1)}% -> ${after.toFixed(1)}%`);
  // A blink: a pixel unlike itself 2 frames before and after, while those two agree.
  const blink = (calm?: number) => {
    let q = p, h = f, n = 0, c = 0; const hist: Uint8Array[] = [];
    for (let k = 0; k < 16; k++) {
      hist.push(shot(g3, { ...inp, cam, calm, p: q, fwd: h }));
      if (hist.length > 5) hist.shift();
      if (hist.length === 5) for (let o = 110 * VW * 4; o < ROWS * VW * 4; o += 4) { n++; if (diff(hist[0], o, hist[2], o) > 60 && diff(hist[4], o, hist[2], o) > 60 && diff(hist[0], o, hist[4], o) < 30) c++; }
      const m = walk(q, h, 0.15); q = m.p; h = m.f;
    }
    return 100 * c / n;
  };
  const b0 = blink(0), b1 = blink();
  console.log(`blinking pixels ${b0.toFixed(2)}% -> ${b1.toFixed(2)}%`);
  assert.ok(b1 <= b0 * 0.7, `blinks more than it should: ${b0.toFixed(2)}% -> ${b1.toFixed(2)}%`);
});
