// Todd (2026-12-14): "Give my guys lanterns or torches to carry. The magicians' staffs can turn into
// torches that shoot light, and the other two have lanterns. Make sure the shadows are accurate."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightKindOf } from '../src/lights';
import { JOB_INDEX } from '../src/jobs/data';
import { castingLight, partyLightLevel, shadowMatrix, shadowOf } from '../src/bigworld/shadows';
import { CLOSE, colAt, rowAt } from '../src/bigworld/view3d';

test('mages carry lit staffs, everyone else a lantern', () => {
  assert.equal(lightKindOf(JOB_INDEX.whitemage), 'staff');
  assert.equal(lightKindOf(JOB_INDEX.blackmage), 'staff');
  assert.equal(lightKindOf(JOB_INDEX.warrior), 'lantern');
  assert.equal(lightKindOf(JOB_INDEX.thief), 'lantern');
  assert.equal(lightKindOf(JOB_INDEX.monk), 'lantern');   // a staff, but no mage
});

test('lights come on at dusk, off by day', () => {
  assert.equal(partyLightLevel(0, 0), 0);
  assert.equal(partyLightLevel(1, 0), 1);
  assert.ok(partyLightLevel(0.3, 0.5) > 0 && partyLightLevel(0.3, 0.5) < 1);
});

test('the sun casts away from itself, longer when low', () => {
  // Sun straight ahead of the camera (same bearing): shadows fall toward the camera (d decreasing).
  const ahead = castingLight(30, 90, 90, 0, 0)!;
  assert.equal(ahead.kind, 'sun');
  assert.ok(ahead.ud < -0.99 && Math.abs(ahead.ul) < 1e-9);
  // Sun on the right: shadows fall left.
  const right = castingLight(30, 180, 90, 0, 0)!;
  assert.ok(right.ul < -0.99);
  assert.ok(castingLight(10, 90, 90, 0, 0)!.len > castingLight(60, 90, 90, 0, 0)!.len);
  // Below the horizon with no lights: no shadows. At night the party's lights cast.
  assert.equal(castingLight(-5, 90, 90, 0, 0), null);
  assert.equal(castingLight(-5, 90, 90, 0, 1)!.kind, 'lamp');
  // Overcast: fainter.
  assert.ok(castingLight(30, 90, 90, 1, 0)!.a < ahead.a);
});

test('lamp shadows point away from the party and fade at the edge of the light', () => {
  const L = castingLight(-10, 0, 0, 0, 1)!, cam = CLOSE;
  const r = shadowOf(L, cam, 3, cam.dp)!;   // a tree 3 tiles to the right of the party
  assert.ok(r.ul > 0.99);
  const far = shadowOf(L, cam, 0, cam.dp + 6.5)!, near = shadowOf(L, cam, 0, cam.dp + 2)!;
  assert.ok(far.ud > 0.99 && far.len > near.len && far.a < near.a);
  assert.equal(shadowOf(L, cam, 0, cam.dp + 20), null);
});

test('a shadow lies on the ground, its top where the light sends it', () => {
  const cam = CLOSE, d = cam.dp + 6, x = colAt(cam, d, 0), y = rowAt(cam, d, 0);
  // Falling straight away from the camera: the top of the sprite lands higher up the screen, above the feet.
  const m = shadowMatrix(cam, x, y, d, 1, { ul: 0, ud: 1, len: 1 });
  assert.equal(m[4], x); assert.equal(m[5], y);
  assert.ok(Math.abs(m[2]) < 1e-6 && m[3] > 0, 'sprite up (-y) maps to screen up');
  // Falling toward the camera: the top lands below the feet.
  assert.ok(shadowMatrix(cam, x, y, d, 1, { ul: 0, ud: -1, len: 1 })[3] < 0);
  // Falling right: the top lands to the right.
  assert.ok(shadowMatrix(cam, x, y, d, 1, { ul: 1, ud: 0, len: 1 })[2] < 0);
});

test('a long shadow falling away never climbs past where it really ends (no grey pillar in the sky)', async () => {
  const { shadowTop } = await import('../src/bigworld/shadows');
  const cam = CLOSE, s = { ul: 0, ud: 1, len: 2.6 };   // low sun behind the camera
  for (const d of [cam.dp - 2, cam.dp, cam.dp + 4, cam.dp + 20]) {
    const x = colAt(cam, d, 0), y = rowAt(cam, d, 0), k = 1;
    const m = shadowMatrix(cam, x, y, d, k, s);
    // The top of a 64-px crown lands below the horizon, near where it really falls.
    const L = 64 * k / (cam.f / d) * s.len, top = y - 64 * m[3];
    assert.ok(top > cam.hy, `d=${d}: top ${top} above horizon ${cam.hy}`);
    assert.ok(Math.abs(top - rowAt(cam, d + L, 0)) < 8, `d=${d}: lands at ${top}, ground there ${rowAt(cam, d + L, 0)}`);
    // Taller sprites are clipped below the horizon.
    assert.ok(shadowTop(cam, y, d, k, s) > cam.hy);
  }
  assert.equal(shadowTop(cam, 100, cam.dp, 1, { ud: -1, len: 2 }), -Infinity);
});
