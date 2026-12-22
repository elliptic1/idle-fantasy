// The ground alone from the scout camera, without a browser: before (calm 0) beside after, for each spot, as PPM.
//   npx tsx tools/scout-ground.ts <outdir> seed:east:north[:level] ...    (tiles from the start)
import { writeFileSync } from 'node:fs';
import * as E from '../src/economy';
import { offset, planet } from '../src/bigworld/gen';
import { tangent, sub } from '../src/bigworld/sphere';
const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const ctx: unknown = new Proxy({}, { get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any, set: () => true });
const G = globalThis as any;
G.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
G.ImageData ??= class { data: Uint8ClampedArray; constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(width * height * 4); } };
const { World } = await import('../src/world');
const [out, ...spots] = process.argv.slice(2), VW = 180, VH = 320;
for (const spot of spots) {
  const [seed, x, y, level = 2] = spot.split(':').map(Number);
  const w = new World({ getContext: () => ctx } as never, E.newGame(0, seed), new Proxy({}, { get: () => noop }) as never) as any;
  const p = offset(planet(seed).spawn, x, -y), f = tangent(p, sub(offset(p, 0, -50), p));
  w.jump(p, f); w.scout.set('bird', true); w.scout.level = w.scout.goal = level;
  try { w.draw(); } catch { /* sprites need a real canvas */ }
  const g3 = w.g3, inp = { ...g3.input, step: 1 }, b = Buffer.alloc(VW * 2 * VH * 3), ms: number[] = [];
  inp.hf.budget = Infinity;
  [0, undefined].forEach((calm, side) => {
    let best = 1e9;
    for (let k = 0; k < 8; k++) { const t = performance.now(); g3.render({ ...inp, calm }); best = Math.min(best, performance.now() - t); }
    ms.push(best);
    const px = new Uint8Array(g3.px.buffer);
    for (let r = 0; r < VH; r++) for (let c = 0; c < VW; c++) for (let ch = 0; ch < 3; ch++) b[(r * VW * 2 + side * VW + c) * 3 + ch] = px[(r * VW + c) * 4 + ch];
  });
  const file = `${out}/ground-${spot.replaceAll(':', '_')}.ppm`;
  writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${VW * 2} ${VH}\n255\n`), b]));
  console.log(file, 'pal', g3.input.chart.palA[80 * 160 + 80], 'ms before/after', ms.map(m => m.toFixed(1)).join(' / '));
}
