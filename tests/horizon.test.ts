/** horizon.ts: scenery to the horizon (Todd, 2026-12-11: trees stopped short of the horizon and popped
 *  in while walking; far landmarks were too small to read). Sprites fade into canopy impostors by party
 *  distance, the far field carries a canopy where groves grow, far landmarks get a gentle size boost. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canopyAt, canopyWeight, CROWN_REACH, crownRadius, crownTop, domeAt, farCanopy, FAR_BUMP, FAR_CANOPY,
  landmarkBoost, MAX_BOOST, PROP_END, PROP_FULL, propFade, PX_FADE_HI, PX_FADE_LO,
  CLEAR_IN, nextReach, PROP_BUDGET, PROP_BUDGET_LO, REACH_MIN,
} from '../src/bigworld/horizon';
import { groveOf } from '../src/bigworld/skyline';
import { WIN } from '../src/bigworld/stream';
import { camAt, pxAt } from '../src/bigworld/view3d';
import type { SkyCell } from '../src/bigworld/gen';

test('tree sprites are full near the party and gone past PROP_END, fading smoothly between', () => {
  const px = 18;
  assert.equal(propFade(0, px), 1);
  assert.equal(propFade(PROP_FULL, px), 1);
  assert.equal(propFade(PROP_END, px), 0);
  assert.equal(propFade(PROP_END + 20, px), 0);
  // No pop: a quarter tile of walking never changes a sprite's opacity by more than a few percent.
  let last = 1;
  for (let d = 0; d <= PROP_END + 2; d += 0.25) {
    const a = propFade(d, px);
    assert.ok(a <= last + 1e-9, `fade never rises with distance (d ${d})`);
    assert.ok(last - a < 0.05, `fade step at d ${d} is ${last - a}`);
    last = a;
  }
});

test('sprites too small to read hand over to impostors by scale too', () => {
  assert.equal(propFade(10, PX_FADE_HI), 1);
  assert.equal(propFade(10, PX_FADE_LO), 0);
  assert.ok(propFade(10, (PX_FADE_HI + PX_FADE_LO) / 2) > 0 && propFade(10, (PX_FADE_HI + PX_FADE_LO) / 2) < 1);
});

test('canopy impostors are the other side of the cross-fade, never round the party, on every side of it', () => {
  for (let d = 0; d < 80; d += 3) for (const px of [1, 2, 3, 9, 18]) for (const r of [1, 0.6]) assert.ok(Math.abs(canopyWeight(d, px, r) + propFade(d, px, r) - 1) < 1e-12);
  assert.equal(canopyAt(PROP_END + 5, 9), 1, 'impostor at full height past the sprites');
  assert.equal(canopyAt(PROP_FULL - 5, 9), 0, 'sprites only, close by');
  assert.equal(canopyAt(2, 1), 0, 'a high camera keeps the party clear of impostor crowns');
  assert.equal(canopyAt(CLEAR_IN, 1), 0, 'the clearing round the party');
  // Todd 2026-12-13: "no trees are ever drawn that are behind me". canopyAt depends on the distance
  // from the party alone, so trees between the camera and the party stand like those ahead.
  assert.equal(canopyAt(30, 1), 1, 'a high camera sees crowns behind the party as well as ahead');
  assert.equal(canopyAt.length, 2, 'no camera-depth argument: nothing is cut at the party\'s depth');
});

test('sprite budget: the reach shrinks over budget, grows back under it, and the hand-over follows', () => {
  let r = 1;
  for (let k = 0; k < 100; k++) r = nextReach(r, PROP_BUDGET * 3);
  assert.equal(r, REACH_MIN, 'never below REACH_MIN');
  assert.ok(PROP_END * REACH_MIN > 20, 'sprites still stand well round the party at the smallest reach');
  for (let k = 0; k < 200; k++) r = nextReach(r, PROP_BUDGET_LO - 1);
  assert.equal(r, 1);
  assert.equal(nextReach(0.7, (PROP_BUDGET + PROP_BUDGET_LO) / 2), 0.7, 'steady inside the band (no flicker)');
  assert.equal(propFade(PROP_END * 0.6, 18, 0.6), 0, 'a smaller reach hands over sooner');
  assert.equal(canopyAt(PROP_END * 0.6 + 1, 18, 0.6), 1, 'and the impostors take the same trees');
});

test('trees fade out well inside the render chart, whatever the zoom', () => {
  // The chart (stream.ts) keeps at least WIN/2 - 16 cells round its centre; the party is near it.
  assert.ok(PROP_END < WIN / 2 - 16, `PROP_END ${PROP_END} must stay inside the chart`);
  // At the widest chase zoom the hand-over sits a long way up the screen, not right in front.
  const wide = camAt(1);
  assert.ok(pxAt(wide, wide.dp + PROP_FULL) < 4, 'trees are small by the time they start to fade');
});

test('impostor crowns: as tall as the tree, round, and within the cells read round a point', () => {
  for (let s = 0; s < 4; s++) {
    const top = crownTop(s), r = crownRadius(s);
    assert.ok(r > 0.5 && r <= CROWN_REACH, `size ${s} radius ${r}`);
    assert.equal(domeAt(top, r, 0), top);
    assert.equal(domeAt(top, r, r * r), 0);
    assert.equal(domeAt(top, r, r * r * 2), 0);
    let last = top;
    for (let k = 0.1; k < 1; k += 0.1) { const h = domeAt(top, r, (k * r) ** 2); assert.ok(h < last && h > 0); last = h; }
  }
  for (let s = 1; s < 4; s++) assert.ok(crownTop(s) > crownTop(s - 1), 'bigger trees stand taller');
  assert.ok(crownTop(2) > 4 && crownTop(2) < 5, 'a mature tree is three to four heroes tall (~4.6 tiles)');
});

test('far canopy: nothing in a clearing, a bounded lumpy treeline in a forest', () => {
  assert.equal(farCanopy(0, 0.5), 0);
  assert.equal(farCanopy(0.05, 1), 0);
  let last = 0;
  for (let c = 0.1; c <= 1; c += 0.1) { const h = farCanopy(c, 0.5); assert.ok(h >= last); last = h; }
  assert.ok(Math.abs(farCanopy(1, 0.5) - FAR_CANOPY) < 1e-9);
  assert.ok(farCanopy(1, 1) <= FAR_CANOPY + FAR_BUMP / 2 + 1e-9 && farCanopy(1, 0) >= FAR_CANOPY - FAR_BUMP / 2 - 1e-9);
});

test('far landmarks: bigger toward the horizon, yet still growing on every step toward them', () => {
  const d0 = 72;
  assert.equal(landmarkBoost(10, d0), 1);
  assert.equal(landmarkBoost(d0, d0), 1);
  assert.ok(landmarkBoost(230, d0) > 1.8, 'the destination castle ~230 tiles off is about twice its old size');
  assert.equal(landmarkBoost(1e5, d0), MAX_BOOST);
  let lastSize = Infinity, lastBoost = 0;
  for (let d = 20; d < 2000; d += 5) {
    const b = landmarkBoost(d, d0), size = b / d;   // apparent size ~ boost / distance
    assert.ok(b >= lastBoost, 'boost never shrinks with distance');
    assert.ok(size < lastSize, `apparent size must shrink with distance (d ${d})`);
    lastSize = size; lastBoost = b;
  }
});

test('grove cover of a heightfield cell: none on water, rock or snow; forests are deep groves', () => {
  const base: SkyCell = { h: 10, water: false, mountain: false, forest: false, snow: false, palA: 0, palB: 0, mix: 0 };
  assert.equal(groveOf(7, 0, 100, 100, { ...base, water: true }), 0);
  assert.equal(groveOf(7, 0, 100, 100, { ...base, mountain: true }), 0);
  assert.equal(groveOf(7, 0, 100, 100, { ...base, snow: true }), 0);
  assert.ok(groveOf(7, 0, 100, 100, { ...base, forest: true }) >= 0.8);
  let some = 0;
  for (let i = 0; i < 60; i++) {
    const g = groveOf(7, 2, i * 3, i * 5, base);
    assert.ok(g >= 0 && g <= 1);
    if (g > 0.3) some++;
  }
  assert.ok(some > 0 && some < 60, `groves and clearings both occur (${some}/60)`);
});
