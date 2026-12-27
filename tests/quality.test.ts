// Adaptive render quality (src/bigworld/quality.ts): steps down when frames run long, back up when
// there is headroom, never flickers between two levels, and eases the draw distance instead of cutting it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FRAME_HI, GAIN, LADDER, newQuality, START, tuneQuality } from '../src/bigworld/quality';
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

test('columns go before distance: the horizon stays put down to third columns', () => {
  // Cutting distance saved 0-2 ms in a forest, half columns ~10 ms (Todd 2026-12-16: clear horizon in a forest).
  LADDER.slice(0, 3).forEach((l, i) => assert.equal(l.far, FAR_MAX, `rung ${i}`));
  // Quarter columns only below everything else (Todd 2026-12-27: for a phone that drops frames on every other rung).
  assert.deepEqual(LADDER.map(l => l.step), [1, 2, 3, 3, 4]);
  assert.ok(LADDER.at(-1)!.far >= 1400);
  assert.equal(LADDER[START].far, FAR_MAX);
});

// Todd 2026-12-27 ("decrease the frame rate drops by 50% so it stays at 60 fps more often"). A frame is
// dropped here when its work passes FRAME_HI: the browser needs the rest of the 16.7 ms to show it.
/** A phone whose half-column frame costs `half` ms, `share` of it the ground render; full columns cost `full` times that; frame i takes `noise(i)` more of its work. */
const phone = (half: number, share: number, full: number, secs: number, noise: (i: number) => number = () => 0) => {
  const q = newQuality();
  let dropped = 0, climbs = 0, atFull = 0, lvl = q.lvl, i = 0;
  for (let t = 0; t < secs; t += 1 / 60, i++) {
    const k = q.lvl === 0 ? full : q.lvl === 1 ? 1 : 1 / 1.44, ms = half * k * (1 + noise(i));
    q.ground = half * share * (q.lvl === 0 ? (full - 1) / share + 1 : k);
    if (ms > FRAME_HI) dropped++;
    if (q.lvl === 0) atFull++;
    tuneQuality(q, ms, t);
    if (q.lvl < lvl) climbs++;
    lvl = q.lvl;
  }
  return { q, dropped, climbs, atFull, frames: i };
};

test('no climb to a level that would not fit: full columns cost 1.7x half columns', () => {
  // 8.5 ms on half columns is 14.5 on full: the old ladder (up under 9 ms, whatever was above) went up,
  // dropped frames for a second, came down and tried again four times every two minutes, all session.
  const r = phone(8.5, 0.8, 1 + 0.8 * GAIN[0], 300);
  assert.equal(r.climbs, 0);
  assert.equal(r.dropped, 0);
  assert.equal(r.q.lvl, 1);
  // With room to spare it still climbs, and stays.
  const fast = phone(6, 0.8, 1 + 0.8 * GAIN[0], 60);
  assert.equal(fast.q.lvl, 0);
  assert.equal(fast.dropped, 0);
});

test('a climb that turns out too slow is undone within half a second and not tried again for minutes', () => {
  // This phone pays 2.4x for full columns, not the 1.7x expected: one try teaches it.
  const r = phone(6.5, 0.8, 2.4, 240);
  assert.equal(r.climbs, 1);
  assert.ok(r.atFull <= 0.5 * 60, `${r.atFull} frames on full columns`);
  assert.ok(r.dropped <= 0.5 * 60, `${r.dropped} frames dropped in four minutes`);
  assert.equal(r.q.lvl, 1);
  // It asks again now and then (the land changes), each time less often.
  const long = phone(6.5, 0.8, 2.4, 3600);
  assert.ok(long.climbs >= 2 && long.climbs <= 5, `${long.climbs} tries in an hour`);
  assert.ok(long.dropped <= 5 * 0.5 * 60, `${long.dropped} frames dropped in an hour`);
});

test('uneven frames count: a level whose average fits but whose slow frames do not is left', () => {
  // 10 ms with every fifth frame at 20: a 12 ms average (the old ladder held it under 14) with a fifth of the frames dropped.
  const r = phone(10, 0.8, 1.7, 30, i => i % 5 === 0 ? 1 : 0);
  assert.ok(r.q.lvl >= 2, `lvl ${r.q.lvl}`);
  assert.ok(r.dropped < 0.05 * r.frames, `${r.dropped} of ${r.frames} frames dropped`);
});

test('one long frame now and then (a new chunk of the world) does not cost a level', () => {
  const r = phone(9, 0.8, 1.7, 120, i => i % 180 === 90 ? 3 : 0);
  assert.equal(r.q.lvl, 1);
  assert.equal(r.climbs, 0);
});
