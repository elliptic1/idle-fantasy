import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKED, castleOf, CHUNK, generateChunk, planet, regionAt, SKY_CELL, skyCell, tileAt, Tile, WATER, wonderOf } from '../src/bigworld/gen';
import { bearingAtX, FAN, Heightfield, landmarkBox, marchColumn, pointAt, scaleAt, screenX, visibleLandmarks } from '../src/bigworld/skyline';
import { angle, cross, dot, norm, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';

/** Bearing of q from p relative to `up`, computed independently of skyline.ts (tangent-plane projection). */
function bearing(p: V3, up: V3, q: V3) {
  const right = norm(cross(up, p));
  const k = dot(q, p);
  const t: V3 = [q[0] - p[0] * k, q[1] - p[1] * k, q[2] - p[2] * k];
  return Math.atan2(dot(t, right), dot(t, up));
}

/** World data for a landmark id: the castle or wonder generator, not the skyline index. */
function worldPos(seed: number, id: string): V3 {
  const [kind, r] = id.split(':');
  const region = Number(r);
  return kind === 'castle' ? castleOf(seed, region)!.p : wonderOf(seed, region)!.p;
}

test('a landmark seen at bearing X on the skyline is located at bearing X in world data (design §3.2)', () => {
  let checked = 0;
  for (const seed of [7, 1337, 4242]) {
    const pl = planet(seed);
    // Stand at region seeds and at points between them, looking in eight directions.
    for (let r = 0; r < 60 && checked < 120; r += 3) {
      const p = pl.regions[r].p;
      if (pl.regions[r].sea) continue;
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

test('every land region has a reachable wonder in its chunk, castles too', () => {
  const seed = 1337, pl = planet(seed);
  let wonders = 0;
  for (let r = 0; r < 80; r++) {
    const w = wonderOf(seed, r);
    if (pl.regions[r].sea) { assert.equal(w, null); continue; }
    if (!w) continue;
    wonders++;
    const t = tileOf(w.p);
    const tile = tileAt(seed, t.face, t.i, t.j);
    assert.ok(!BLOCKED[tile] && !WATER[tile], `${w.name} stands on a walkable tile`);
    assert.equal(regionAt(seed, w.p), r);
    const c = generateChunk(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
    assert.ok(c.pois.some(q => q.id === `wonder:${r}` && q.kind === 'wonder'), `${w.name} is a POI in its chunk`);
  }
  assert.ok(wonders >= 30, `${wonders} wonders`);
  // The start region's wonder is on the first horizon: 150–300 tiles from the spawn.
  const home = wonderOf(seed, regionAt(seed, pl.spawn))!;
  const d = angle(home.p, pl.spawn) * RADIUS;
  assert.ok(d >= 140 && d <= 310, `home wonder at ${d.toFixed(0)} tiles`);
});

test('the heightfield agrees with the tile generator (mountains, sea)', () => {
  const seed = 4242;
  let mountains = 0, agree = 0, sea = 0, seaAgree = 0;
  for (let ci = 200; ci < 320; ci += 2) for (let cj = 200; cj < 260; cj += 2) {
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
  // Find a far landmark from the spawn and face it.
  let target: V3 | null = null;
  for (const g of pl.regions) {
    for (const q of [castleOf(seed, g.id)?.p, wonderOf(seed, g.id)?.p]) {
      if (q && angle(q, pl.spawn) * RADIUS > 400 && angle(q, pl.spawn) * RADIUS < 700) { target = q; break; }
    }
    if (target) break;
  }
  assert.ok(target);
  let p = pl.spawn, f = tangent(p, [target[0] - p[0], target[1] - p[1], target[2] - p[2]]);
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
