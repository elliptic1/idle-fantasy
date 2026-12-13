// t382u: distant ridges were jagged (saw teeth, flat green blocks against the haze). The far
// silhouette is despeckled across columns, and the heightfield blends heights and colours smoothly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { despeckle } from '../src/bigworld/ground3d';
import { planet } from '../src/bigworld/gen';
import { Heightfield } from '../src/bigworld/skyline';
import { walk, type V3 } from '../src/bigworld/sphere';

const N = 60;
const ceil = new Int16Array(N).fill(320);

test('despeckle: one- to three-column spikes and notches go, a broad hill stays', () => {
  const top = new Int16Array(N).fill(120);
  for (let x = 30; x < 50; x++) top[x] = 90;          // a broad hill, 20 columns wide
  top[10] = 70;                                         // a one-column spike
  top[14] = 70; top[15] = 72; top[16] = 71;             // a three-column spike
  top[40] = 115;                                        // a notch in the hill
  const out = despeckle(top, ceil, new Int16Array(N));
  assert.ok(out[10] >= 118 && out[15] >= 118, `spikes removed (${out[10]}, ${out[15]})`);
  assert.ok(Math.abs(out[40] - 90) <= 1, `notch filled (${out[40]})`);
  for (let x = 33; x < 47; x++) assert.ok(Math.abs(out[x] - 90) <= 1, `hill kept at ${x}: ${out[x]}`);
});

test('despeckle: a stair edge becomes a slope, and the near field is left alone', () => {
  const top = new Int16Array(N).fill(120);
  for (let x = 30; x < N; x++) top[x] = 100;
  const near = new Int16Array(N).fill(320);
  near[5] = 110; top[5] = 110;                          // the near field sets this column's top
  const out = despeckle(top, near, new Int16Array(N));
  assert.equal(out[5], 110);
  assert.ok(out[29] < 120 && out[29] > 100 && out[30] < 120 && out[30] > 100, `edge softened (${out[29]}, ${out[30]})`);
  for (let x = 0; x < N; x++) assert.ok(out[x] <= near[x], 'never below the near field');
});

test('heightfield: smooth heights and colour weights between cells', () => {
  const seed = 4242, hf = new Heightfield(seed);
  let p: V3 = planet(seed).spawn, f: V3 = [0, 0, 1];
  // Walk ~3 cells in quarter-tile steps: heights stay between their four cells, weights sum to 1,
  // and no step jumps (bilinear tents and nearest-cell colours did).
  let prev = -1;
  for (let i = 0; i < 200; i++) {
    const s = hf.sample(p)!;
    assert.ok(s, 'cells load');
    const sum = s.wt[0] + s.wt[1] + s.wt[2] + s.wt[3];
    assert.ok(Math.abs(sum - 1) < 1e-5, `weights sum to 1 (${sum})`);
    const hs = s.cells.map(c => c.h);
    assert.ok(s.h >= Math.min(...hs) - 1e-6 && s.h <= Math.max(...hs) + 1e-6, 'height within its cells');
    if (prev >= 0) assert.ok(Math.abs(s.h - prev) < 4, `continuous (${prev} -> ${s.h})`);
    prev = s.h;
    const w = walk(p, f, 0.25); p = w.p; f = w.f;
  }
});
