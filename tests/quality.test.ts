// Adaptive render quality (src/bigworld/quality.ts): steps down when frames run long, back up when
// there is headroom, never flickers between two levels, and eases the draw distance instead of cutting it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FRAME_HI, LADDER, newQuality, START, tuneQuality } from '../src/bigworld/quality';
import { FAR_MAX } from '../src/bigworld/ground3d';

const run = (q: ReturnType<typeof newQuality>, ms: (t: number) => number, from: number, secs: number) => {
  for (let t = from; t < from + secs; t += 1 / 60) tuneQuality(q, ms(t), t);
  return from + secs;
};

test('a fast phone climbs to full columns and the full draw distance', () => {
  const q = newQuality();
  assert.equal(q.lvl, START);
  run(q, () => 6, 0, 20);
  assert.equal(q.lvl, 0);
  assert.equal(q.step, 1);
  assert.equal(Math.round(q.far), FAR_MAX);
  assert.ok(FAR_MAX >= 1500);
});

test('a slow phone steps down, one level per second at most', () => {
  const q = newQuality(0);
  run(q, () => 40, 0, 2.5);
  assert.ok(q.lvl >= 1 && q.lvl <= 3, `lvl ${q.lvl}`);
  run(q, () => 40, 2.5, 20);
  assert.equal(q.lvl, LADDER.length - 1);
});

test('the far distance eases, it never jumps', () => {
  const q = newQuality(0);
  let t = 0, last = q.far, worst = 0;
  for (; t < 12; t += 1 / 60) { tuneQuality(q, 40, t); worst = Math.max(worst, Math.abs(q.far - last)); last = q.far; }
  assert.ok(worst < 12, `far moved ${worst} tiles in one frame`);
  assert.ok(q.far < FAR_MAX);
});

test('no flicker: a level that is too slow is not retried right away', () => {
  // Level 1 costs 16 ms, level 2 costs 8 ms: it must settle on 2 and try 1 rarely, not every few seconds.
  const q = newQuality(2);
  let changes = 0, lvl = q.lvl;
  for (let t = 0; t < 120; t += 1 / 60) {
    tuneQuality(q, q.lvl <= 1 ? 16 : 8, t);
    if (q.lvl !== lvl) { changes++; lvl = q.lvl; }
  }
  assert.ok(16 > FRAME_HI);
  assert.ok(changes <= 10, `${changes} level changes in two minutes`);
  assert.ok(q.lvl >= 1);
});

test('columns go before distance: the horizon stays put on every rung but the last', () => {
  // Cutting distance saved 0-2 ms in a forest, half columns ~10 ms (Todd 2026-12-16: clear horizon in a forest).
  LADDER.slice(0, -1).forEach((l, i) => assert.equal(l.far, FAR_MAX, `rung ${i}`));
  assert.ok(LADDER.at(-1)!.far >= 1400);
  assert.equal(LADDER[START].far, FAR_MAX);
});
