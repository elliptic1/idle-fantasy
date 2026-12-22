// Home is the North Pole and the Starforge the South Pole (north.ts): the Map, compass words and sun agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planet } from '../src/bigworld/gen';
import { centreGlobe, projectGlobe, viewH, viewW, type GlobeView } from '../src/bigworld/mapview';
import { bearingBetween, bearingOf, northAt, sideOf } from '../src/bigworld/north';
import { placesOf } from '../src/bigworld/places';
import { angle, bearingTo, dot, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { compassTo } from '../src/quests/talk';

const DEG = Math.PI / 180;
const out = (home: V3, a: number, deg: number) => walk(home, tangent(home, [Math.cos(a), Math.sin(a), 0.3]), deg * DEG * RADIUS).p;

test('north is toward home and south toward the Starforge, for words and the map alike', () => {
  for (const seed of [1, 7, 42, 99, 1337]) {
    const home = planet(seed).spawn, forge = placesOf(seed).find(q => q.id === 'final' || q.name === 'The Starforge');
    assert.ok(forge, 'the Starforge is in the catalog');
    for (const deg of [10, 45, 90, 135, 170]) for (const a of [0, 1, 2.5, 4]) {
      const p = out(home, a, deg);
      assert.equal(compassTo(p, home, home), 'north');
      const v: GlobeView = { c: p, u: [0, 0, 1], zoom: 1, home };
      centreGlobe(v, p);
      assert.ok(dot(v.u, bearingTo(p, home)) > 1 - 1e-9, 'the map is home up');
      // From the side: home at the globe's top, the Starforge in sight at the bottom, the same lands facing.
      const c = sideOf(p, home);
      if (deg > 20 && deg < 160) assert.ok(dot(c, p) > 0.3);
      centreGlobe(v, c);
      assert.ok(dot(home, v.u) > 0.95, 'home at the top');
      const foot = projectGlobe(v, forge.p);
      assert.ok(foot, 'the Starforge is in sight');
      assert.ok(foot.y > viewH(v) * 0.88 && Math.abs(foot.x - viewW(v) / 2) < viewW(v) * 0.12, `Starforge at the bottom (${foot.x}, ${foot.y})`);
    }
  }
});

test('by the poles north holds still: no spinning compass, no jump on the way out', () => {
  const home = planet(7).spawn, anti: V3 = [-home[0], -home[1], -home[2]];
  for (const pole of [home, anti]) {
    // Steps right round the pole itself: the same way stays north.
    const ref = northAt(pole, home);
    for (let a = 0; a < 6.3; a += 0.4) assert.ok(dot(northAt(out(pole, a, 0.01), home), ref) > 0.99);
    // Walking out from it: the sun and map turn a little at a time.
    for (const a of [0.3, 1.7, 3.1, 5]) {
      const f0 = tangent(pole, [Math.cos(a), Math.sin(a), 0.3]);
      let last: number | null = null;
      for (let d = 0; d < 6 * DEG * RADIUS; d += 100) {
        const w = walk(pole, f0, d), b = bearingOf(w.p, w.f, home);
        if (last !== null) assert.ok(Math.abs(Math.atan2(Math.sin(b - last), Math.cos(b - last))) < 2 * DEG, `at ${d}`);
        last = b;
      }
    }
  }
  // All round the grid, opposite ways are still opposite.
  const b = bearingBetween(home, out(home, 1, 0.2), home), c = bearingBetween(home, out(home, 1, -0.2), home);
  assert.ok(Math.abs(Math.abs(Math.atan2(Math.sin(b - c), Math.cos(b - c))) - Math.PI) < 1e-3);
});
