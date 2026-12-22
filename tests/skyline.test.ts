import test from 'node:test';
import assert from 'node:assert/strict';
import { allLandmarks, BLOCKED, CHUNK, generateChunk, planet, regionAt, SKY_CELL, skyCell, tileAt, Tile, WATER, wonderOf } from '../src/bigworld/gen';
import { placeById, placesOf } from '../src/bigworld/places';
import { bearingAtX, FAN, Heightfield, landmarkBox, marchColumn, pointAt, scaleAt, screenX, visibleLandmarks } from '../src/bigworld/skyline';
import { angle, cross, dot, fromFace, norm, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';
import { oceanAt } from '../src/bigworld/water';

/** Bearing of q from p relative to `up`, computed independently of skyline.ts (tangent-plane projection). */
function bearing(p: V3, up: V3, q: V3) {
  const right = norm(cross(up, p));
  const k = dot(q, p);
  const t: V3 = [q[0] - p[0] * k, q[1] - p[1] * k, q[2] - p[2] * k];
  return Math.atan2(dot(t, right), dot(t, up));
}

/** World data for a landmark id: the place catalog, not the skyline index. */
function worldPos(seed: number, id: string): V3 {
  return placeById(seed, id)!.p;
}

test('a landmark seen at bearing X on the skyline is located at bearing X in world data (design §3.2)', () => {
  let checked = 0;
  for (const seed of [7, 1337, 4242]) {
    const pl = planet(seed);
    // Rev 7: stand a few hundred tiles from landmarks (regions are now far larger than the view), looking in eight directions.
    const lms = allLandmarks(seed);
    for (let r = 0; r < lms.length && checked < 120; r += 5) {
      const p = walk(lms[r].p, tangent(lms[r].p, [0, 0, 1]), 250 + (r % 7) * 40).p;
      for (let a = 0; a < 8; a++) {
        const north = tangent(p, [0, 0, 1]), east = norm(cross(north, p));
        const up = tangent(p, [north[0] * Math.cos(a * Math.PI / 4) + east[0] * Math.sin(a * Math.PI / 4), north[1] * Math.cos(a * Math.PI / 4) + east[1] * Math.sin(a * Math.PI / 4), north[2] * Math.cos(a * Math.PI / 4) + east[2] * Math.sin(a * Math.PI / 4)]);
        for (const s of visibleLandmarks(seed, p, up)) {
          const q = worldPos(seed, s.lm.id);
          assert.deepEqual(q, s.lm.p, 'skyline index uses the generator position');
          const b = bearing(p, up, q);
          assert.ok(Math.abs(b) <= FAN + 1e-9);
          // Screen x of the drawn landmark maps back to the world bearing (to half a pixel).
          assert.ok(Math.abs(screenX(b) - s.x) < 0.5, `${s.lm.name}: drawn at x ${s.x.toFixed(2)}, world bearing gives ${screenX(b).toFixed(2)}`);
          assert.ok(Math.abs(bearingAtX(s.x) - b) < 1e-6);
          // Distance agrees, and walking that bearing that far lands on the landmark's tile.
          assert.ok(Math.abs(angle(p, q) * RADIUS - s.d) < 1e-6);
          const at = pointAt(p, up, b, s.d);
          assert.ok(angle(at, q) * RADIUS < 0.5, `pointAt misses by ${(angle(at, q) * RADIUS).toFixed(2)} tiles`);
          // The landmark's tap box is centred on that bearing.
          const box = landmarkBox(s, 0);
          assert.ok(Math.abs(box.x + box.w / 2 - screenX(b)) < 0.5);
          checked++;
        }
      }
    }
  }
  assert.ok(checked >= 40, `checked ${checked} landmark sightings`);
});

test('every catalog place stands on walkable land, in its region, and is a POI in its chunk (rev 7)', () => {
  for (const seed of [1337]) {
    const all = placesOf(seed);
    assert.ok(all.length >= 150 && all.length <= 300, `${all.length} places`);
    // Every 8th place (each one is a fresh drainage block to generate, ~0.3 s), home and starters always.
    for (const q of all.filter((_, k) => k < 4 || k % 8 === 0)) {
      const t = tileOf(q.p);
      const tile = tileAt(seed, t.face, t.i, t.j);
      assert.ok(!BLOCKED[tile] && !WATER[tile], `${q.name} (${q.kind}) stands on a walkable tile (got ${tile})`);
      assert.equal(regionAt(seed, q.p), q.region);
      const c = generateChunk(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
      assert.ok(c.pois.some(x => x.id === q.id && x.kind === q.kind), `${q.name} is a POI in its chunk`);
    }
    // Wonders are retired: the catalog's castles, towers, volcanoes and cities are the landmarks.
    assert.equal(wonderOf(seed, 0), null);
    assert.ok(allLandmarks(seed).length >= 20);
  }
});

test('the heightfield agrees with the tile generator (mountains, sea)', () => {
  const seed = 4242;
  let mountains = 0, agree = 0, sea = 0, seaAgree = 0;
  // Rev 7: features are 100x larger, so sample windows around mountain country on this face
  // (each window is one drainage block, so it stays quick).
  const corners: [number, number][] = [];
  for (let ci = 400; ci < 51200 && corners.length < 6; ci += 1531) for (let cj = 400; cj < 51200 && corners.length < 6; cj += 1777) {
    const c = skyCell(seed, 1, ci, cj);
    if (c.mountain || (!c.water && c.h > 30)) corners.push([ci, cj]);
  }
  // And windows on a coast (continents are wide: mountain country no longer has the sea beside it).
  const wet = (ci: number, cj: number) => oceanAt(seed, fromFace(1, ci * SKY_CELL, cj * SKY_CELL));
  for (let ci = 400, n = 0; ci < 51200 && n < 2; ci += 1531) for (let cj = 400; cj < 51200 && n < 2; cj += 97) {
    if (wet(ci, cj) !== wet(ci, cj + 20)) { corners.push([ci, cj + 10]); n++; }
  }
  for (const [c0, c1] of corners) for (let ci = c0 - 60; ci < c0 + 60; ci += 2) for (let cj = c1 - 30; cj < c1 + 30; cj += 2) {
    const c = skyCell(seed, 1, ci, cj);
    // The cell is sampled at its lattice corner; compare with the tile that touches that corner.
    const t = tileAt(seed, 1, ci * SKY_CELL, cj * SKY_CELL);
    if (c.mountain) { mountains++; if (t === Tile.Mountain || t === Tile.Cliff) agree++; }
    if (c.water) { sea++; if (WATER[t]) seaAgree++; }
  }
  assert.ok(mountains >= 5 && agree / mountains > 0.8, `mountain cells ${agree}/${mountains}`);
  assert.ok(sea >= 5 && seaAgree / sea > 0.9, `sea cells ${seaAgree}/${sea}`);
});

test('walking toward a landmark makes it grow continuously, centred on the heading', () => {
  const seed = 7, pl = planet(seed);
  // Stand 600 tiles from a landmark and face it.
  const target: V3 = allLandmarks(seed)[0].p;
  assert.ok(target && pl);
  let p = walk(target, tangent(target, [0, 0, 1]), 600).p, f = tangent(p, [target[0] - p[0], target[1] - p[1], target[2] - p[2]]);
  let last = 0, steps = 0;
  while (angle(p, target) * RADIUS > 6) {
    const s = visibleLandmarks(seed, p, f).find(v => angle(v.lm.p, target!) < 1e-9);
    assert.ok(s, 'stays on the skyline while approaching');
    assert.ok(Math.abs(s.x - 90) < 1, 'straight ahead is the screen centre');
    assert.ok(s.scale > last, 'grows every step');
    assert.ok(Math.abs(s.scale - scaleAt(s.d)) < 1e-12);
    last = s.scale;
    const n = walk(p, f, Math.min(25, angle(p, target) * RADIUS - 5)); p = n.p; f = tangent(p, [target[0] - p[0], target[1] - p[1], target[2] - p[2]]);
    steps++;
  }
  assert.ok(steps >= 15);
});

test('the skyline ray march occludes: visible tops only rise with distance', () => {
  const seed = 7, pl = planet(seed), hf = new Heightfield(seed);
  const up = tangent(pl.spawn, [0, 0, 1]);
  for (let x = 1; x < 180; x += 7) {
    const col = marchColumn(hf, pl.spawn, up, x, 126);
    assert.ok(col.segs.length > 0);
    for (let k = 1; k < col.segs.length; k++) {
      assert.ok(col.segs[k].y0 < col.segs[k - 1].y0, 'each visible segment is higher than the nearer ones');
      assert.ok(col.segs[k].d > col.segs[k - 1].d);
      assert.equal(col.segs[k].y1, col.segs[k - 1].y0, 'segments stack without gaps');
    }
  }
});
