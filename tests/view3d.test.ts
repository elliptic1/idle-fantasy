import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE, WIDE, PARTY_Y, PITCH, camAt, colAt, depthOfRow, drop, formation, horizonRow, pxAt, rowAt } from '../src/bigworld/view3d';

test('chase camera: tilted behind and above the party, which stands on its row at the close scale', () => {
  for (const c of [CLOSE, WIDE, camAt(0.5)]) {
    assert.ok(Math.abs(rowAt(c, c.dp) - PARTY_Y) < 1e-6, 'party feet on PARTY_Y');
    const pitch = Math.atan2(c.h, c.dp) * 180 / Math.PI;
    assert.ok(pitch >= 35 && pitch <= 45, `pitch ${pitch.toFixed(1)}°`);
  }
  assert.equal(Math.round(Math.atan2(CLOSE.h, CLOSE.dp) * 180 / Math.PI), PITCH);
  // Close view: ~18 px per tile at the party, heroes at 1x; the wide view halves it.
  assert.ok(Math.abs(pxAt(CLOSE, CLOSE.dp) - 18) < 1e-6);
  assert.ok(Math.abs(pxAt(WIDE, WIDE.dp) - 9) < 1e-6);
  assert.equal(CLOSE.heroScale, 1);
  assert.ok(WIDE.heroScale < CLOSE.heroScale);
});

test('ground pixels get smaller toward the horizon, and the horizon is visible above the party', () => {
  const c = CLOSE;
  let lastY = Infinity, lastPx = Infinity;
  for (let d = depthOfRow(c, 320); d < 400; d *= 1.15) {
    const y = rowAt(c, d), px = pxAt(c, d);
    assert.ok(px < lastPx, 'farther ground is drawn smaller');
    if (d < c.d1) { assert.ok(y < lastY, 'farther ground sits higher on screen'); lastY = y; }
    lastPx = px;
  }
  const hz = horizonRow(c);
  assert.ok(hz > 60 && hz < 130, `horizon at row ${hz.toFixed(1)}`);
  assert.ok(PARTY_Y - hz > 100, 'plenty of ground between the party and the horizon');
});

test('the planet curves away: far ground drops below the flat plane, and tall far things still clear the horizon', () => {
  const c = CLOSE;
  assert.equal(drop(c, c.dp), 0);
  assert.ok(drop(c, c.dp + 50) > 0);
  for (let d = c.dp + 1; d < 1000; d += 7) assert.ok(drop(c, d + 7) > drop(c, d), 'drop grows with distance');
  // Flat ground at 120 tiles is below where a flat world would put it.
  assert.ok(rowAt(c, 120) > c.hy + c.f * c.h / 120);
  // A 40-tile peak 500 tiles out is visible above the horizon line.
  assert.ok(rowAt(c, 500, 40) < horizonRow(c) - 2, 'far peaks stand above the horizon');
  // Columns: the centre line is the screen centre; lateral offsets scale with 1/depth.
  assert.equal(colAt(c, 20, 0), 90);
  assert.ok(Math.abs(colAt(c, 40, 2) - 90) < Math.abs(colAt(c, 20, 2) - 90));
});

test('the four heroes walk abreast (not single file) and fold into a 2x2 in narrow passes', () => {
  for (let t = 0; t < 30; t += 0.7) {
    const open = formation(t, 1, 0);
    const lats = open.map(s => s.lat);
    // Abreast: spread wide sideways, shallow in depth.
    assert.ok(Math.max(...lats) - Math.min(...lats) > 3, 'line is wide');
    const fwds = open.map(s => s.fwd);
    assert.ok(Math.max(...fwds) - Math.min(...fwds) < 1, 'line is shallow');
    for (let i = 1; i < 4; i++) assert.ok(lats[i] - lats[i - 1] > 0.9, 'heroes keep their gaps');
    // A one-tile pass: two columns, everyone inside about ±0.8 tiles.
    const pass = formation(t, 0, 0);
    for (const s of pass) assert.ok(Math.abs(s.lat) < 0.85, `squeezed in: ${s.lat.toFixed(2)}`);
    const rows = new Set(pass.map(s => Math.round(s.fwd)));
    assert.ok(rows.size >= 2, 'folded into two rows');
  }
  // Turning swings the group round to face the heading.
  const turned = formation(0, 1, 0.5);
  assert.ok(turned[0].fwd > turned[3].fwd, 'facing right, the line pivots: the left hero ahead, the right hero behind');
});
