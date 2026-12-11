// The sky turns as one (Todd, 2026-12-10: "The moon in the sky doesn't move with the sky.").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearingStep, moonPosition, SKY_STARS, skyPoint, type SkyView } from '../src/bigworld/celestial.ts';
import { bowView, sunPosition } from '../src/bigworld/rainbow.ts';
import { CLOSE, CX, VW } from '../src/bigworld/view3d.ts';

const DEC10 = 343;
const view = (az: number): SkyView => ({ az, f: CLOSE.f, hy: CLOSE.hy, cx: CX });

test('the moon and every star shift by the same amount when the view turns', () => {
  const moon = moonPosition(sunPosition(0, DEC10));
  const a = view(moon.az), b = view(moon.az + 5);
  const m0 = skyPoint(moon.az, moon.elev, a)!, m1 = skyPoint(moon.az, moon.elev, b)!;
  assert.ok(m1.x < m0.x - 10, `turning right slides the moon left (${m0.x} -> ${m1.x})`);
  // A star at the moon's height next to it moves with it, pixel for pixel near the centre.
  const s0 = skyPoint(moon.az + 2, moon.elev, a)!, s1 = skyPoint(moon.az + 2, moon.elev, b)!;
  assert.ok(Math.abs((m1.x - m0.x) - (s1.x - s0.x)) < 1, 'star and moon keep their spacing');
  assert.ok(Math.abs(m0.y - m1.y) < 0.5, 'a pure turn does not lift the moon');
});

test('the moon and the rainbow use the same projection as the stars', () => {
  const sun = sunPosition(16, DEC10), v = view(sun.az + 180);
  const bow = bowView(sun, v.az, v.f, v.hy, VW, CX)!;
  const anti = skyPoint(sun.az + 180, 0, v)!;
  assert.ok(Math.abs(bow.cx - anti.x) < 0.5, 'the rainbow centre sits on the antisolar bearing');
});

test('the moon rides an arc opposite the sun: rises at dusk, highest at midnight, sets at dawn', () => {
  const dusk = moonPosition(sunPosition(17.5, DEC10)), mid = moonPosition(sunPosition(0.5, DEC10)), dawn = moonPosition(sunPosition(7.2, DEC10));
  assert.ok(mid.elev > dusk.elev && mid.elev > dawn.elev, `midnight ${mid.elev}, dusk ${dusk.elev}, dawn ${dawn.elev}`);
  assert.ok(dusk.az > 45 && dusk.az < 135, `rises in the east (${dusk.az})`);
  assert.ok(mid.az > 135 && mid.az < 225, `south at midnight (${mid.az})`);
  assert.ok(mid.elev > 8, 'high enough to stand in the chase view at night');
  assert.ok(skyPoint(mid.az, mid.elev, view(mid.az))!.y > 0, 'inside the frame when faced');
});

test('stars cover the whole sky round, so turning never empties it', () => {
  for (let az = 0; az < 360; az += 15) {
    const v = view(az);
    const seen = SKY_STARS.filter(s => { const q = skyPoint(s.az, s.elev, v, 40); return q && q.x >= 0 && q.x < VW && q.y >= 0 && q.y < CLOSE.hy; }).length;
    assert.ok(seen >= 12, `bearing ${az}: ${seen} stars`);
  }
});

test('bearingStep takes the short way round', () => {
  assert.equal(bearingStep(350, 10), 20);
  assert.equal(bearingStep(10, 350), -20);
});
