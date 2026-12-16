// Landmarks thinned (Todd 2026-12-16: fewer, more elaborate; quiet walks are part of the game):
// at most one per LM_BLOCK x LM_BLOCK chunks, and a landmark an unfinished quest points at stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, generateChunk, landmarkKept, LM_BLOCK, pinLandmarks, planet } from '../src/bigworld/gen';
import { tileOf } from '../src/bigworld/sphere';

test('landmarks: at most one per block of chunks, and about one per block on land', () => {
  const seed = 7, t = tileOf(planet(seed).spawn);
  const bx = Math.floor(t.i / CHUNK / LM_BLOCK) * LM_BLOCK, by = Math.floor(t.j / CHUNK / LM_BLOCK) * LM_BLOCK;
  let blocks = 0, withOne = 0;
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    let n = 0;
    for (let i = 0; i < LM_BLOCK; i++) for (let j = 0; j < LM_BLOCK; j++)
      n += generateChunk(seed, t.face, bx + a * LM_BLOCK + i, by + b * LM_BLOCK + j).pois.filter(q => q.kind === 'landmark').length;
    assert.ok(n <= 1, `${n} landmarks in one block`);
    blocks++; if (n) withOne++;
  }
  assert.ok(withOne >= blocks * 0.4, `${withOne} of ${blocks} blocks hold a landmark`);
});

test('landmarks: one an old quest points at is kept (pinned)', () => {
  const seed = 7, t = tileOf(planet(seed).spawn), cx0 = Math.floor(t.i / CHUNK), cy0 = Math.floor(t.j / CHUNK);
  // A chunk whose roll gave a landmark before the thinning but which the thinning drops.
  let dropped: [number, number] | null = null;
  for (let i = 0; i < 12 && !dropped; i++) for (let j = 0; j < 12 && !dropped; j++) {
    const cx = cx0 + i, cy = cy0 + j;
    if (landmarkKept(seed, t.face, cx, cy)) continue;
    pinLandmarks([`${t.face}:${cx}:${cy}:0`]);
    const lm = generateChunk(seed, t.face, cx, cy).pois.find(q => q.kind === 'landmark');
    if (lm) dropped = [cx, cy]; // the roll and the terrain gave one once pinned
  }
  assert.ok(dropped, 'a pinned chunk brings its landmark back');
});
