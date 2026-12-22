// Slopes toward the camera are not striped row by row (Todd 2026-12-22: "artifacts in the lower left corner"):
// a canyon ramp drew bare rock rows between grass rows, a field of red dashes along the bottom of the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { fromFace, sub, tangent } from '../src/bigworld/sphere';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
g0.ImageData ??= class { data: Uint8ClampedArray; constructor(a: any, public width: number, public height: number) { this.data = typeof a === 'number' ? new Uint8ClampedArray(a * width * 4) : a; if (typeof a === 'number') { this.height = width; this.width = a; } } };
const { World } = await import('../src/world');

test('a canyon ramp toward the camera has no one-row dashes', () => {
  const VW = 180, p = fromFace(2, 428042.5, 346329.5), a = Math.PI / 4;
  const w = new World({ getContext: () => fakeCtx } as never, E.newGame(0, 42), new Proxy({}, { get: () => noop }) as never) as any;
  w.jump(p, tangent(p, sub(fromFace(2, 428042.5 + Math.cos(a) * 4, 346329.5 + Math.sin(a) * 4), p)));
  try { w.draw(); } catch { /* sprites need a real canvas; the ground is already rendered */ }
  w.g3.render({ ...w.g3.input, step: 1 });
  const px = new Uint8Array(w.g3.px.buffer);
  const diff = (o: number, q: number) => Math.abs(px[o] - px[q]) + Math.abs(px[o + 1] - px[q + 1]) + Math.abs(px[o + 2] - px[q + 2]);
  // A dash: a run of 5 or more pixels unlike the rows above and below, which match (a lone pixel is a blade of grass).
  let dashes = 0, n = 0;
  for (let y = 245; y < 295; y++) for (let x = 0, run = 0; x <= VW; x++, n++) {
    const o = (y * VW + x) * 4, up = o - VW * 4, dn = o + VW * 4;
    if (x < VW && diff(o, up) > 45 && diff(o, dn) > 45 && diff(up, dn) < 30) run++;
    else { if (run >= 5) dashes += run; run = 0; }
  }
  const share = dashes / n * 100;
  console.log(`one-row dashes ${share.toFixed(2)} %`);
  assert.ok(share < 0.5, `${share.toFixed(2)} % of the slope's pixels`);
});
