/** stream.ts Chart: the render chart (WIN) rebuilds a slice at a time in the background and swaps the
 *  result in whole. The swapped-in chart must match a chart built at once, and must stay big enough
 *  that the hill and bird's-eye scout views never see its square edge (Todd's cut-off bug). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chart, PLAN_WIN, WIN } from '../src/bigworld/stream';
import { tileCenter, type V3 } from '../src/bigworld/sphere';

test('a background chart rebuild ends identical to a sync rebuild', () => {
  const seed = 7;
  const p0 = tileCenter(0, 4000, 4000) as V3;
  const bg = new Chart(seed, { background: true });
  bg.rebuild(p0);
  const p1 = tileCenter(0, 4000, 4020) as V3;   // 20 tiles on: past BG_START, short of BG_NOW
  let calls = 0;
  bg.update(p1, 1);
  assert.ok(bg.building, 'the next chart builds in the background');
  while (bg.building && calls++ < 10000) bg.update(p1, 1);
  assert.ok(!bg.building, 'the background build finishes');
  const sync = new Chart(seed, { owner: bg });
  sync.rebuild(p1);
  assert.deepEqual(bg.toChart(p1), sync.toChart(p1));
  assert.ok(Buffer.compare(Buffer.from(bg.tiles.buffer), Buffer.from(sync.tiles.buffer)) === 0, 'same tiles');
  assert.ok(Buffer.compare(Buffer.from(bg.props.buffer), Buffer.from(sync.props.buffer)) === 0, 'same props');
});

test('the render chart outsizes the walking chart and the bird\'s-eye footprint', () => {
  assert.ok(WIN >= 160 && PLAN_WIN === 96);
  const c = new Chart(7, { background: true }), w = c.companion({ size: PLAN_WIN, props: false });
  assert.equal(c.n, WIN); assert.equal(w.n, PLAN_WIN);
});
