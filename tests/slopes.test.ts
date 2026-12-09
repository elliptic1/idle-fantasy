// Climbable mountainsides (Todd: "Not the best visual representation of climbing up the side of a
// mountain"): terraced ledges, snow by altitude and switchback trails (bigworld/slopes.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB, G0, G1, ledgeHeight, ledgeWobble, snowCover, STEP, stepPhase, terraced, terraceK, TRAIL_HALF, TRAIL_MAX_TRAVERSE, trailHeading, trailOffset, TREAD } from '../src/bigworld/slopes';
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
  assert.equal(ledgeHeight(13.37, 0.2), 13.37, 'gentle ground is untouched');
  assert.ok(terraceK((G0 + G1) / 2) > 0.3 && terraceK((G0 + G1) / 2) < 0.7);
  // The wobble shifts the ledges but keeps them on the slope.
  for (let h = 0; h < 20; h += 0.37) assert.ok(Math.abs(ledgeHeight(h, 5, ledgeWobble(h * 3, h)) - h) <= STEP + 1e-9);
});

test('climbable ground terraces; impassable mountains and cliffs never do', () => {
  for (const t of [Tile.Ground, Tile.Road, Tile.Forest, Tile.Flowers, Tile.Snow]) assert.equal(CLIMB[t], 1);
  for (const t of [Tile.Mountain, Tile.Cliff, Tile.Sea, Tile.Shallows, Tile.River]) assert.equal(CLIMB[t], 0);
});

test('snow thickens with height', () => {
  let last = -1;
  for (let h = 0; h < 60; h += 0.5) { const c = snowCover(h, 30, 0); assert.ok(c >= last); last = c; }
  assert.equal(snowCover(10, 30, 1), 0, 'well below the line: none');
  assert.equal(snowCover(50, 30, -1), 1, 'well above: full');
});

test('switchbacks: following the trail heading climbs the slope and stays on the line', () => {
  for (const [grade, alongY, rise] of [[0.8, true, 1], [2.5, false, -1], [6, true, -1]] as [number, boolean, number][]) {
    // A plane rising `grade` per tile along +u (rise 1) or -u (rise -1); start on a trail line.
    const height = (uu: number) => 40 + grade * uu * rise;
    let u = 3, s = trailLineS(height(3), 0);
    let h0 = height(u), worst = 0;
    for (let k = 0; k < 400; k++) {
      const gx = alongY ? s : u, gy = alongY ? u : s;
      const d = trailHeading(gx, gy, height(u), grade, alongY, rise, rise);
      const du = alongY ? d[1] : d[0], ds = alongY ? d[0] : d[1];
      assert.ok(Math.abs(ds) <= TRAIL_MAX_TRAVERSE * Math.abs(du) + 1.6, 'never straight across the slope');
      u += du * 0.05; s += ds * 0.05;
      if (k > 40) worst = Math.max(worst, Math.abs(trailOffset(alongY ? s : u, alongY ? u : s, height(u), alongY)));
    }
    assert.ok(height(u) > h0 + 0.5, `climbed (grade ${grade}): ${h0.toFixed(1)} -> ${height(u).toFixed(1)}`);
    if (grade * 1.2 <= TRAIL_MAX_TRAVERSE) assert.ok(worst < TRAIL_HALF * 3, `kept to the trail: ${worst.toFixed(2)}`);
  }
});

/** A point on a trail line at height h (the line through s = 0 at the bottom of its zig). */
function trailLineS(h: number, m: number) {
  for (let s = -10; s < 10; s += 0.001) if (Math.abs(trailOffset(s, 0, h, true)) < 0.002) return s + m;
  return 0;
}
