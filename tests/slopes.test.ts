// Climbable mountainsides (Todd: "Not the best visual representation of climbing up the side of a
// mountain"): terraced ledges, snow by altitude (bigworld/slopes.ts); trails are graded ground (gen.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB, G0, G1, ledgeHeight, ledgeWobble, snowCover, STEP, stepPhase, terraced, terraceK, TREAD } from '../src/bigworld/slopes';
import { Tile } from '../src/bigworld/gen';

test('terraces: continuous, never descending, equal to the slope at each step edge', () => {
  let last = terraced(0);
  for (let h = 0; h <= 40; h += 0.01) {
    const t = terraced(h);
    assert.ok(t >= last - 1e-9, `descends at ${h}`);
    assert.ok(t - last < 0.05, `jumps at ${h}`);
    assert.ok(Math.abs(t - h) <= STEP, `stays within a step of the slope at ${h}`);
    last = t;
  }
  for (let i = 0; i < 10; i++) assert.ok(Math.abs(terraced(i * STEP) - i * STEP) < 1e-9);
});

test('terraces: flat treads and steep risers', () => {
  // Across a tread the height barely climbs; across a riser it climbs most of a step.
  const tread = terraced(TREAD * STEP * 0.95) - terraced(0);
  const riser = terraced(STEP * 0.999) - terraced(TREAD * STEP);
  assert.ok(tread < 0.15 * STEP && riser > 0.85 * STEP, `${tread} ${riser}`);
  assert.ok(stepPhase(STEP * 0.3) < TREAD && stepPhase(STEP * 0.8) >= TREAD);
});

test('terraces: only steep ground, fading in with the grade', () => {
  assert.equal(terraceK(0), 0);
  assert.equal(terraceK(G0), 0);
  assert.equal(terraceK(G1), 1);
  assert.equal(ledgeHeight(13.37, terraceK(0.2)), 13.37, 'gentle ground is untouched');
  assert.ok(terraceK((G0 + G1) / 2) > 0.3 && terraceK((G0 + G1) / 2) < 0.7);
  // The wobble shifts the ledges but keeps them on the slope.
  for (let h = 0; h < 20; h += 0.37) assert.ok(Math.abs(ledgeHeight(h, 1, ledgeWobble(h * 3, h)) - h) <= STEP + 1e-9);
});

test('climbable ground terraces; graded trails, impassable mountains and cliffs never do', () => {
  for (const t of [Tile.Ground, Tile.Forest, Tile.Flowers, Tile.Snow]) assert.equal(CLIMB[t], 1);
  for (const t of [Tile.Road, Tile.Mountain, Tile.Cliff, Tile.Sea, Tile.Shallows, Tile.River]) assert.equal(CLIMB[t], 0);
});

test('snow thickens with height', () => {
  let last = -1;
  for (let h = 0; h < 60; h += 0.5) { const c = snowCover(h, 30, 0); assert.ok(c >= last); last = c; }
  assert.equal(snowCover(10, 30, 1), 0, 'well below the line: none');
  assert.equal(snowCover(50, 30, -1), 1, 'well above: full');
});
