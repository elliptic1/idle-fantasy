// Mountains pass 6: the drawn trail is a narrow path along the trail's centre line (Chart.path), even
// where the trail's tiles spread into broad patches, and trails cross a range at a saddle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altitudeOf, planet, summitKeep, Tile, tileAt } from '../src/bigworld/gen';
import { PATH_SIDE, trailPath, WIN } from '../src/bigworld/stream';
import { tileCenter } from '../src/bigworld/sphere';

test('a broad patch of trail is drawn as a narrow path along its centre line', () => {
  const tiles = new Uint8Array(WIN * WIN).fill(Tile.Ground), out = new Uint8Array(WIN * WIN);
  // A 12-tile-wide patch, 40 long.
  for (let y = 30; y < 70; y++) for (let x = 20; x < 32; x++) tiles[y * WIN + x] = Tile.Road;
  trailPath(tiles, out);
  for (let y = 36; y < 64; y++) {
    let centre = 0, side = 0;
    for (let x = 0; x < WIN; x++) { const v = out[y * WIN + x]; if (v === 255) centre++; else if (v === PATH_SIDE) side++; }
    assert.ok(centre >= 1 && centre <= 2, `row ${y}: ${centre} centre cells`);
    // Mountains-wide: two rows of full dirt either side of the centre line (about five across).
    assert.ok(centre + side >= 4 && centre + side <= 6, `row ${y}: path ${centre + side} cells wide in a 12-wide patch`);
  }
  for (let k = 0; k < WIN * WIN; k++) if (out[k]) assert.equal(tiles[k], Tile.Road, 'only on the trail');
});

test('a narrow winding trail stays one unbroken path', () => {
  const tiles = new Uint8Array(WIN * WIN).fill(Tile.Ground), out = new Uint8Array(WIN * WIN);
  for (let y = 10; y < 86; y++) { const x0 = Math.round(48 + 14 * Math.sin(y / 9)); tiles[y * WIN + x0] = tiles[y * WIN + x0 + 1] = Tile.Road; }
  trailPath(tiles, out);
  for (let y = 12; y < 84; y++) {
    let n = 0;
    for (let x = 0; x < WIN; x++) if (out[y * WIN + x] === 255) n++;
    assert.ok(n >= 1, `row ${y} keeps its centre line`);
  }
});

test('a range is crossed at a saddle: no summit massif over a carrying trail corridor', () => {
  const seed = 4242, pl = planet(seed), sea = pl.seaLevel;
  // The pass-4 crossing (tests/mountains4.test.ts): trail tiles high on the range.
  const FACE = 1, CI = 443375, CJ = 242360;
  let onTrail = 0, saddle = 0;
  for (let y = -40; y < 40; y += 2) for (let x = -40; x < 40; x += 2) {
    if (tileAt(seed, FACE, CI + x, CJ + y) !== Tile.Road) continue;
    const p = tileCenter(FACE, CI + x, CJ + y);
    const f = [sea + 0.1, 0.95, 0.7];   // core fields: only the position decides the saddle
    onTrail++;
    if (summitKeep(seed, sea, f, p) === 0) saddle++;
  }
  assert.ok(onTrail > 20 && saddle / onTrail > 0.9, `${saddle} of ${onTrail} trail tiles lie in a saddle`);
  // Away from the trails the summit stands: the core rises well above the plain range height.
  assert.ok(altitudeOf(sea + 0.1, 1, 0.7, sea, 1) - altitudeOf(sea + 0.1, 1, 0.7, sea, 0) > 15);
});
