// World Map: the card for a tapped spot sits on the globe and never hides the pin it describes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tapCardLayout, tilesAway } from '../src/ui/mapTap.ts';

const G = 296;   // globe height at 412 px wide (CSS px)

test('card stays at the bottom while the pin is clear of it', () => {
  assert.deepEqual(tapCardLayout(60, G, 120), { side: 'bottom', nudge: 0 });
  assert.deepEqual(tapCardLayout(150, G, 120), { side: 'bottom', nudge: 0 });
});

test('a pin under the bottom card moves the card to the top edge, and back only when needed', () => {
  assert.deepEqual(tapCardLayout(250, G, 120), { side: 'top', nudge: 0 });
  // Dragging the globe: no flapping while the pin is clear of the top card.
  assert.deepEqual(tapCardLayout(160, G, 120, 'top'), { side: 'top', nudge: 0 });
  assert.deepEqual(tapCardLayout(140, G, 120, 'top'), { side: 'top', nudge: 0 });
  assert.deepEqual(tapCardLayout(60, G, 120, 'top'), { side: 'bottom', nudge: 0 });
});

test('small phone: a card taller than half the globe turns the globe so the pin shows above it', () => {
  const h = 259, card = 180;   // 360x640: globe 259 px, card 180 px
  const lay = tapCardLayout(130, h, card);   // a place centred on the globe
  assert.equal(lay.side, 'bottom');
  const after = 130 + lay.nudge;
  assert.ok(after >= 0 && after < h - card - 12 + 1, `pin at ${after} sits in the free strip above the card`);
});

test('far side or not yet laid out: keep the current edge', () => {
  assert.deepEqual(tapCardLayout(null, G, 120, 'top'), { side: 'top', nudge: 0 });
  assert.deepEqual(tapCardLayout(100, G, 0), { side: 'bottom', nudge: 0 });
});

test('distance line', () => {
  assert.equal(tilesAway(1), 'You are here');
  assert.equal(tilesAway(40586.7), '40,587 tiles away');
});
