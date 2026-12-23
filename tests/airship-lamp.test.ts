// Todd 2026-12-22: from the airship at night, rocks threw long shadows as if the lanterns stood on the ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castingLight, LAMP_H, shadowOf } from '../src/bigworld/shadows';
import { CLOSE } from '../src/bigworld/view3d';

const lenAt = (h: number | undefined, r: number) => shadowOf(castingLight(-10, 0, 0, 0, 1, h)!, CLOSE, r, CLOSE.dp)!.len;

test('lamps up on the airship cast shorter shadows than lanterns carried on foot', () => {
  for (const r of [1, 3, 6]) {
    assert.equal(lenAt(undefined, r), lenAt(LAMP_H, r));
    assert.ok(lenAt(LAMP_H + 3, r) < lenAt(LAMP_H, r) / 2, `at ${r} tiles`);
    assert.ok(lenAt(LAMP_H + 3, r) < lenAt(LAMP_H + 1, r), 'the higher, the shorter');
  }
  // Still away from the light, and longer farther out.
  assert.ok(lenAt(LAMP_H + 3, 6) > lenAt(LAMP_H + 3, 2));
});
