// Battle callouts were centred at most 14 px from the canvas edge whatever their width, so a long
// one over an edge hero could lose a pixel or two (seen live: "Power Slash" starting at x=-1).
// Callouts now clamp by their own measured width.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floatX } from '../src/party';

test('a callout near either edge is moved in just enough to show all of it', () => {
  for (const w of [10, 30, 44, 60, 90]) {
    for (const x of [-20, 0, 14, 90, 166, 180, 200]) {
      const c = floatX(x, w);
      assert.ok(c - w / 2 >= 0 && c + w / 2 <= 180, `w=${w} x=${x} -> ${c}`);
    }
  }
  // Where the old fixed clamp (14..166) cut a 40 px word in half, it is now whole.
  const w = 40;
  assert.ok(166 + w / 2 > 180, 'the old clamp let it run off the right edge');
  assert.ok(floatX(166, w) + w / 2 <= 180);
  // In the middle nothing moves.
  assert.equal(floatX(90, w), 90);
  assert.equal(floatX(120, w), 120);
  // Wider than the view: centred.
  assert.equal(floatX(170, 200), 90);
});
