import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOW_K, bowSunFactor, bowView, compassBearing, PRIMARY, sunPosition, wrapDeg } from '../src/bigworld/rainbow.ts';
import { CLOSE, CX, VW } from '../src/bigworld/view3d.ts';
import { norm, turn, type V3 } from '../src/bigworld/sphere.ts';

const DEC10 = 343, JUN21 = 171;

test('the sun rises in the east, stands due south at noon and sets in the west', () => {
  const noon = sunPosition(12.5, DEC10);
  assert.ok(Math.abs(noon.az - 180) < 1, `noon az ${noon.az}`);
  assert.ok(noon.elev > 24 && noon.elev < 29, `December noon ${noon.elev}`);
  assert.ok(sunPosition(12.5, JUN21).elev > 70, 'June noon is high');
  const morning = sunPosition(9, DEC10), evening = sunPosition(16, DEC10);
  assert.ok(morning.az > 100 && morning.az < 180, `morning az ${morning.az}`);
  assert.ok(evening.az > 180 && evening.az < 260, `evening az ${evening.az}`);
  assert.ok(sunPosition(23, DEC10).elev < 0, 'night is below the horizon');
});

test('compass bearings: north is toward home, east is to its right', () => {
  const p: V3 = norm([1, 0, 0.2]);
  const north: V3 = norm([-0.2, 0, 1]);
  assert.ok(Math.abs(compassBearing(p, north, [0, 0, 1])) < 1e-6 || Math.abs(compassBearing(p, north, [0, 0, 1]) - 360) < 1e-6);
  for (const deg of [45, 90, 180, 270]) {
    const f = turn(p, north, deg * Math.PI / 180);
    assert.ok(Math.abs(wrapDeg(compassBearing(p, f, [0, 0, 1]) - deg)) < 1e-6, `turned ${deg}`);
  }
});

test('the bow is fixed to the antisolar bearing, not the view', () => {
  const sun = { elev: 15, az: 225 };   // mid-afternoon, low sun to the south-west
  const anti = 45;
  const facing = bowView(sun, anti, CLOSE.f, CLOSE.hy, VW, CX)!;
  assert.ok(facing, 'facing away from the sun: a bow');
  assert.ok(Math.abs(facing.cx - CX) < 1e-9, 'centred straight ahead');
  assert.ok(Math.abs(facing.cy - (CLOSE.hy + 15 * BOW_K)) < 1e-9, 'centre below the horizon by the sun elevation');
  // Turn right 10°: the bow slides left on screen, by the camera's own projection.
  const right = bowView(sun, anti + 10, CLOSE.f, CLOSE.hy, VW, CX)!;
  assert.ok(right.cx < facing.cx - 30, `slides left (${right.cx})`);
  // Turned 90° or 180°: out of view.
  assert.equal(bowView(sun, anti + 90, CLOSE.f, CLOSE.hy, VW, CX), null);
  assert.equal(bowView(sun, anti + 180, CLOSE.f, CLOSE.hy, VW, CX), null);
  assert.equal(bowView(sun, anti - 90, CLOSE.f, CLOSE.hy, VW, CX), null);
});

test('the bow and the sun are never in the same view', () => {
  const halfFov = Math.atan(CX / CLOSE.f) * 180 / Math.PI;
  for (let view = 0; view < 360; view += 2) {
    const sun = { elev: 10, az: 200 };
    const sunRel = Math.abs(wrapDeg(sun.az - view));
    if (sunRel <= halfFov) assert.equal(bowView(sun, view, CLOSE.f, CLOSE.hy, VW, CX), null, `view ${view}`);
  }
});

test('no bow with the sun high, set, or behind thick cloud; full strength with a low sun', () => {
  assert.equal(bowSunFactor(PRIMARY + 1), 0);
  assert.equal(bowSunFactor(-3), 0);
  assert.equal(bowSunFactor(15), 1);
  assert.ok(bowSunFactor(39) > 0 && bowSunFactor(39) < 1, 'fades out near 42°');
});
