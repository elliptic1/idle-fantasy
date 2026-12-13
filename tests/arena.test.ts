// t401u/t402u: the battle arena clear-out mask (props between and around the fighters go; the rest stay).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA_FADE, arenaLook, arenaMask, arenaStep, cleared, clearedSet } from '../src/bigworld/arena';

// A typical stage: four heroes on an arc near the feet line, a group of three ~2 units ahead.
const party = [{ side: -1.2, fwd: 0.3 }, { side: -0.4, fwd: 0 }, { side: 0.4, fwd: 0 }, { side: 1.2, fwd: 0.3 }];
const foes = [{ side: -0.9, fwd: 2.0 }, { side: 0, fwd: 2.3 }, { side: 0.9, fwd: 2.0 }];

test('Arena: the tree in the middle of the fight is cleared; trees around the clearing stay', () => {
  const m = arenaMask(party, foes);
  const props = [
    { side: 0.1, fwd: 1.1 },    // 0: right between the heroes and the big mushroom (Todd's tree)
    { side: -1.0, fwd: 2.4 },   // 1: crowding a foe
    { side: 1.9, fwd: 0.2 },    // 2: just beside the outer hero (within the margin)
    { side: 0, fwd: 3.1 },      // 3: just beyond the foes, within a fighter's margin
    { side: 0, fwd: 5 },        // 4: well behind the foes: backdrop, stays
    { side: 3.5, fwd: 1 },      // 5: off to the side: stays
    { side: -3.2, fwd: 2 },     // 6: off to the other side: stays
    { side: 0, fwd: -2 },       // 7: behind the party (between it and the camera, xray handles it): stays
  ];
  assert.deepEqual([...clearedSet(m, props)].sort(), [0, 1, 2, 3]);
});

test('Arena: no fighters, no mask; a lone foe still clears its lane', () => {
  assert.equal(arenaMask([], []), null);
  assert.equal(cleared(null, { side: 0, fwd: 1 }), false);
  const m = arenaMask(party, [{ side: 0, fwd: 1.95 }]);
  assert.ok(cleared(m, { side: 0.2, fwd: 1 }));
  assert.ok(!cleared(m, { side: 0, fwd: 4 }));
});

test('Arena: props fade and shrink out over ~0.4 s, hold through the fight, regrow once the party walks on', () => {
  let t = 0;
  t = arenaStep(t, ARENA_FADE / 2, true, false);
  const mid = arenaLook(t);
  assert.ok(mid.alpha > 0.3 && mid.alpha < 0.7 && mid.scale < 1 && mid.scale > 0.35);
  t = arenaStep(t, ARENA_FADE, true, false);
  assert.deepEqual(arenaLook(t), { alpha: 0, scale: 0.35 });
  // Victory pose: the fight is over but the party has not moved yet, so nothing grows back.
  assert.equal(arenaStep(t, 1, false, false), 1);
  t = arenaStep(t, ARENA_FADE + 0.01, false, true);
  assert.deepEqual(arenaLook(t), { alpha: 1, scale: 1 });
});
