import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InteriorTrail } from '../src/bigworld/interior-trail';

test('interior followers walk through the same corners between tile arrivals', () => {
  const trail = new InteriorTrail({ x: 0, y: 0 });
  const positions = () => trail.party().map(({ x, y }) => [x, y]);
  trail.walk(1, 0, 1);
  trail.walk(2, 0, 1);
  trail.walk(2, 0.5, 0.5);
  assert.deepEqual(positions(), [[2, 0.5], [1.5, 0], [0.5, 0], [0, 0]]);
  trail.walk(2, 1, 0.5);
  assert.deepEqual(positions(), [[2, 1], [2, 0], [1, 0], [0, 0]]);
  trail.walk(2, 1.5, 0.5);
  assert.deepEqual(positions(), [[2, 1.5], [2, 0.5], [1.5, 0], [0.5, 0]]);
});
