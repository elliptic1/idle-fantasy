// Todd 2026-12-13: "I saw water on the side of a mountain... the water shouldn't be on the side of the
// mountain." Lake tiles were drawn at their own ground's height, so a lake sloped with the land and, where
// mountains-wide's bigger flanks rose out of a lake laid out on the LAYOUT ranges, it was drawn up the
// mountainside (up to 42 tiles up, seed 7). A lake now lies flat at its level and ends where the ground
// rises above it (gen.ts LAKE_BANK). Rivers still follow the ground: rapids and falls are fine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, CHUNKS_PER_FACE, chunkTerrain, NO_LEVEL, planet, Tile } from '../src/bigworld/gen';
import { tileOf } from '../src/bigworld/sphere';

test('lakes lie flat at their level and never climb a mountainside (seeds 3, 5, 7, 4242)', () => {
  for (const seed of [3, 5, 7, 4242]) {
    const t0 = tileOf(planet(seed).spawn), R = 8;
    const ccx = Math.floor(t0.i / CHUNK), ccy = Math.floor(t0.j / CHUNK);
    let lake = 0, up = 0, tilted = 0;
    for (let cy = Math.max(0, ccy - R); cy <= Math.min(CHUNKS_PER_FACE - 1, ccy + R); cy++)
      for (let cx = Math.max(0, ccx - R); cx <= Math.min(CHUNKS_PER_FACE - 1, ccx + R); cx++) {
        const c = chunkTerrain(seed, t0.face, cx, cy);
        for (let k = 0; k < CHUNK * CHUNK; k++) {
          if (c.wl[k] === NO_LEVEL || c.tiles[k] !== Tile.Shallows) continue;
          lake++;
          // Drawn at its level: the ground under it no more than LAKE_BANK (1.5 tiles) above.
          if (c.alt[k] - c.wl[k] > 1.5 * 4 + 1) up++;
          // Flat: a lake neighbour is at the same level (or another lake's, a tile off at most).
          const i = k % CHUNK, j = (k / CHUNK) | 0;
          for (const k2 of [i + 1 < CHUNK ? k + 1 : -1, j + 1 < CHUNK ? k + CHUNK : -1])
            if (k2 >= 0 && c.wl[k2] !== NO_LEVEL && c.tiles[k2] === Tile.Shallows && Math.abs(c.wl[k] - c.wl[k2]) > 4) tilted++;
        }
      }
    console.log(`  seed ${seed}: ${lake} lake tiles, ${up} on ground above the water, ${tilted} tilted`);
    assert.ok(lake > 0, `seed ${seed}: lakes near home`);
    assert.equal(up, 0, `seed ${seed}: lake tiles on ground above the water`);
    assert.equal(tilted, 0, `seed ${seed}: lake tiles a tile above or below their neighbour`);
  }
});
