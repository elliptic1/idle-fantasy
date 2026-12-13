// t377u: the Map's Party button flies the view to the party (shortest arc, eased, a gentle zoom-in)
// instead of jumping there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centreGlobe, PARTY_ZOOM, planFly, stepFly, ZOOM_MAX, type GlobeView } from '../src/bigworld/mapview';
import { dot, norm, type V3 } from '../src/bigworld/sphere';

const ang = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const view = (c: V3, zoom = 6): GlobeView => { const v = { c, u: [0, 0, 1] as V3, zoom }; centreGlobe(v, c); return v; };

test('flies along the shortest arc, eased, and lands centred and closer', () => {
  const v = view(norm([1, 0, 0.2])), party = norm([0.6, 0.8, 0.1]);
  const f = planFly(v, party, Math.max(v.zoom, PARTY_ZOOM));
  assert.ok(f.dur >= 0.6 && f.dur <= 1.2, `duration ${f.dur}`);
  const total = ang(v.c, party);
  let prev = total, steps = 0, maxStep = 0;
  while (stepFly(v, f, 1 / 60)) {
    const left = ang(v.c, party);
    assert.ok(left <= prev + 1e-9, 'never moves away from the party');
    maxStep = Math.max(maxStep, prev - left);
    assert.ok(Math.abs(dot(v.u, v.c)) < 1e-6, 'up stays tangent');
    prev = left; steps++;
  }
  assert.ok(steps > 30, `animated over ${steps} frames`);
  assert.ok(maxStep < total / 10, 'no jump in a single frame');
  assert.ok(ang(v.c, party) < 1e-9);
  assert.equal(v.zoom, PARTY_ZOOM);
  assert.ok(PARTY_ZOOM / 6 >= 1.2 && PARTY_ZOOM / 6 <= 1.5);
});

test('keeps a closer zoom, clamps to the limits, and handles the far side of the globe', () => {
  const v = view(norm([0, 1, 0]), 40);
  const f = planFly(v, norm([0, -1, 0.001]), ZOOM_MAX * 4);
  while (stepFly(v, f, 1 / 60)) assert.ok(Number.isFinite(v.zoom) && v.zoom <= ZOOM_MAX && v.c.every(Number.isFinite));
  assert.ok(ang(v.c, norm([0, -1, 0.001])) < 1e-9);
  assert.equal(v.zoom, ZOOM_MAX);
  assert.ok(f.dip > 0, 'a long flight pulls back mid-way');
});

test('reduced motion lands at once; already centred gives a small pulse', () => {
  const v = view(norm([0, 0.3, 1]));
  const f = planFly(v, norm([1, 0, 0]), PARTY_ZOOM, true);
  assert.equal(f.dur, 0);
  assert.equal(stepFly(v, f, 0), false);
  assert.ok(ang(v.c, [1, 0, 0]) < 1e-9);
  const p = planFly(v, v.c, v.zoom);
  assert.ok(p.pulse > 0 && p.dur <= 0.4);
  let peak = v.zoom;
  while (stepFly(v, p, 1 / 60)) peak = Math.max(peak, v.zoom);
  assert.ok(peak > PARTY_ZOOM * 1.05 && peak < PARTY_ZOOM * 1.2, `pulse peak ${peak}`);
  assert.equal(v.zoom, PARTY_ZOOM);
});
