// Far forests hold still (Todd 2026-12-20: "the trees on the hills in the distance are blinking on and off").
// Walks the party straight ahead in small steps on four seeds and counts the far field's pixels that blink.
// One leaf colour per ray-march sample blinked 0.72 / 0.93 / 0.58 / 0.41 %; a colour per ground spot
// (ground3d.ts farLeaf) 0.13 / 0.21 / 0.50 / 0.24 %.
//   FLICKER_OUT=<dir>: also write the first frames as PPM images.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as E from '../src/economy';
import { offset, planet, SKY_CELL, skyCell, Tile, tileAt } from '../src/bigworld/gen';
import { tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';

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
const VW = 180, VH = 320, out = process.env.FLICKER_OUT;
const seeds = [7, 5, 42, 4242];

test('trees on far hills do not blink as the party walks', () => {
  const all = [0, 0]; let ms = 0;
  for (const seed of seeds) {
    const g = E.newGame(0, seed);
    const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never) as any;
    // A forest spot with the most forest and hills ahead.
    const spawn = planet(seed).spawn; let p: V3 = spawn, best = -1;
    for (let r = 100; r < 3000; r += 150) for (let a = 0; a < 12; a++) {
      const q = offset(spawn, Math.cos(a * Math.PI / 6) * r, Math.sin(a * Math.PI / 6) * r);
      let n = 0; for (let k = 100; k < 700; k += 40) for (let s = -1; s <= 1; s++) { const t = tileOf(offset(q, s * k * 0.3, -k)); if (tileAt(seed, t.face, t.i, t.j) === Tile.Forest) n++; n += Math.min(1, skyCell(seed, t.face, Math.floor(t.i / SKY_CELL), Math.floor(t.j / SKY_CELL)).h / 30); }
      if (n > best) { best = n; p = q; }
    }
    const ahead = offset(p, 0, -50);
    let f = tangent(p, [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]]);
    w.jump(p, f);
    try { w.draw(); } catch { /* sprites need a real canvas; the ground is already rendered */ }
    const g3 = w.g3;
    const inp = { ...g3.input, step: 3, far: 1400 };
    inp.hf.budget = Infinity;
    const N = 60; const hist: { px: Uint8Array; top: Int16Array; near: Int16Array }[] = [], n = [0, 0], blink = [0, 0]; let fastest = Infinity;
    for (let k = 0; k < N; k++) {
      g3.render({ ...inp, p, fwd: f, right: inp.right });
      if (k > 12) { const t0 = performance.now(); g3.render({ ...inp, p, fwd: f, right: inp.right }); fastest = Math.min(fastest, performance.now() - t0); }
      const cur = new Uint8Array(g3.px.buffer).slice();
      if (out && k % 2 === 0 && k < 12) { const b = Buffer.alloc(VW * VH * 3); for (let i = 0; i < VW * VH; i++) for (let c = 0; c < 3; c++) b[i * 3 + c] = cur[i * 4 + c]; writeFileSync(`${out}/s${seed}-${k}.ppm`, Buffer.concat([Buffer.from(`P6 ${VW} ${VH} 255\n`), b])); }
      // A blink: a pixel that differs from itself 3 frames earlier and 3 later, while those two agree.
      // far: the far field. near: the last stretch of the near field, the 24 rows under it (impostor crowns).
      hist.push({ px: cur, top: g3.top.slice(), near: g3.nearTop.slice() });
      if (hist.length > 7) hist.shift();
      if (hist.length === 7) {
        const A = hist[0].px, B = hist[3].px, C = hist[6].px, { top, near } = hist[3];
        const diff = (P: Uint8Array, Q: Uint8Array, o: number) => Math.abs(P[o] - Q[o]) + Math.abs(P[o + 1] - Q[o + 1]) + Math.abs(P[o + 2] - Q[o + 2]);
        for (let x = 0; x < VW; x++) for (let y = top[x]; y < Math.min(VH, near[x] + 24); y++) {
          const o = (y * VW + x) * 4, e0 = Math.min(near[x], hist[0].near[x], hist[6].near[x]), e1 = Math.max(near[x], hist[0].near[x], hist[6].near[x]);
          if (y >= e0 && y < e1) continue;   // a near crown's moving edge
          const far = y < e0 ? 0 : 1;
          n[far]++;
          if (diff(A, B, o) > 60 && diff(C, B, o) > 60 && diff(A, C, o) < 30) blink[far]++;
        }
      }
      const m = walk(p, f, 0.1); p = m.p; f = m.f;
    }
    ms += fastest / seeds.length;
    n.forEach((c, i) => { all[i] += 100 * blink[i] / c / seeds.length; });
    console.log(`seed ${seed}: blinking far ${(100 * blink[0] / n[0]).toFixed(2)}%, near edge ${(100 * blink[1] / n[1]).toFixed(2)}%`);
  }
  console.log(`blinking far ${all[0].toFixed(2)}%, near edge ${all[1].toFixed(2)}%, render ${ms.toFixed(2)} ms`);
  assert.ok(all[0] < 0.4, `far field blinks: ${all[0].toFixed(2)}%`);
});
