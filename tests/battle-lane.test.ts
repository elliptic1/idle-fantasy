// t299u: props between the party and the foes fade out during a fight on the map, and come back after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANE_FADE, laneAlpha, laneBox, laneStep, overlaps } from '../src/bigworld/lane';
import { stageFeet, stagePx } from '../src/projection';

// A lone foe at the usual distance and the four heroes on their arc (projection.ts STAGE).
const foes = [stageFeet(0, 1.95)];
const heroes = [stageFeet(-1.1, 0.4), stageFeet(-0.4, 0.15), stageFeet(0.4, 0.15), stageFeet(1.1, 0.4)];

test('battle lane: spans the foes and the party with margins', () => {
  const lane = laneBox(foes, heroes)!;
  for (const f of [...foes, ...heroes]) assert.ok(f.x > lane.x0 && f.x < lane.x1 && f.y <= lane.y1 && f.y > lane.y0, JSON.stringify(f));
  assert.ok(lane.y0 < foes[0].y - 40, 'room above the foe for its sprite');
  assert.equal(laneBox([], []), null);
});

test('battle lane: a tree between the party and the foe fades; trees off to the side stay', () => {
  const lane = laneBox(foes, heroes)!;
  const between = { x0: 84, x1: 100, y0: 180, y1: 222 };   // Todd's screenshot: right in the middle
  const aside = { x0: 0, x1: 12, y0: 150, y1: 200 };
  const behind = { x0: 80, x1: 100, y0: 60, y1: 100 };     // far behind the foes
  assert.ok(overlaps(between, lane));
  assert.equal(laneAlpha(between, lane, 1), 0);
  assert.equal(laneAlpha(aside, lane, 1), 1);
  assert.equal(laneAlpha(behind, lane, 1), 1);
  assert.equal(laneAlpha(between, null, 1), 1, 'no fight, no fade');
});

test('battle lane: the fade takes about a quarter second each way', () => {
  assert.ok(LANE_FADE >= 0.2 && LANE_FADE <= 0.3);
  let t = 0, s = 0;
  while (t < 1) { t = laneStep(t, 1 / 60, true); s += 1 / 60; }
  assert.ok(Math.abs(s - LANE_FADE) < 0.03, `out in ${s.toFixed(3)} s`);
  let back = 0;
  while (t > 0) { t = laneStep(t, 1 / 60, false); back += 1 / 60; }
  assert.ok(Math.abs(back - LANE_FADE) < 0.03, `back in ${back.toFixed(3)} s`);
  const lane = laneBox(foes, heroes)!, box = { x0: 84, x1: 100, y0: 180, y1: 222 };
  assert.ok(laneAlpha(box, lane, 0.5) > 0 && laneAlpha(box, lane, 0.5) < 1, 'eases, no pop');
  assert.equal(laneStep(0.3, -1, true), 0.3, 'negative dt is ignored');
});

test('battle lane: Peaceful View\'s miniature fight clears the cactus among the fighters, not the ones around it', () => {
  // Drawn as world.ts does: scaled by k round the party's feet, which stand on row `y`.
  const mini = { k: 0.5, y: 236 }, lane = laneBox(foes, heroes)!;
  const drawn = (p: { x: number; y: number }) => ({ x: 90 + (p.x - 90) * mini.k, y: mini.y + (p.y - 248) * mini.k });
  for (const f of [...foes, ...heroes]) {
    const q = drawn(f), back = stagePx(q.x, q.y, mini);
    assert.ok(Math.abs(back.x - f.x) < 1e-9 && Math.abs(back.y - f.y) < 1e-9);
  }
  const at = (x: number, y: number) => {   // a cactus 10 px wide and 40 tall, feet at canvas (x, y)
    const a = stagePx(x - 5, y - 40, mini), b = stagePx(x + 5, y, mini);
    return laneAlpha({ x0: a.x, y0: a.y, x1: b.x, y1: b.y }, lane, 1);
  };
  const foe = drawn(foes[0]);
  assert.equal(at(foe.x, foe.y + 6), 0, 'standing among them');
  assert.equal(at(foe.x + 60, foe.y), 1, 'off to the side of the small fight');
  assert.equal(at(foe.x, foe.y - 40), 1, 'well behind the foes');
});
