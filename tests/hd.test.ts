import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, forgePalette, TYPES } from '../src/sprite-forge.js';
import { POSE, hdPose, hdHand, legacyPose } from '../src/hero-hd';

test('hi-res poses: every id maps to a 1.0 pose, walk has 8 frames, grips stay near the body', () => {
  const ids = [0, 1, 2, 3, 4, 5, POSE.WIND, POSE.STRIKE, POSE.FOLLOW, POSE.FLINCH, POSE.BLOCK, POSE.KO, POSE.VICTORY, POSE.CHEER, POSE.THRUST, POSE.KNEEL,
    ...[0, 1, 2, 3].map(i => POSE.IDLE + i), ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => POSE.WALK + i)];
  for (const p of ids) {
    const lp = legacyPose(p);
    assert.ok(lp >= 0 && lp <= 5, `pose ${p} -> ${lp}`);
    const [x, y] = hdHand(p);
    assert.ok(Math.abs(x) <= 8 && y <= 0 && y >= -24, `grip of pose ${p}: ${x},${y}`);
  }
  // 1.0 ids keep their old grips (party.ts and old callers)
  assert.deepEqual(hdHand(4), [5, -21]);
  assert.deepEqual(hdHand(5), [5, -13]);
  // the 8 walk frames are distinct and loop (contact frames 0 and 4 mirror the legs)
  const keys = new Set([0, 1, 2, 3, 4, 5, 6, 7].map(i => JSON.stringify(hdPose(POSE.WALK + i))));
  assert.equal(keys.size, 8);
  assert.equal(hdPose(POSE.WALK).fl.fwd, -hdPose(POSE.WALK + 4).fl.fwd);
  // grown-ups hold the weapon ADULT_LIFT higher
  assert.equal(hdHand(POSE.STRIKE, true)[1], hdHand(POSE.STRIKE)[1] - 3);
});

test('battle stance: the weapon hand is out beside the body, clear of the widest cloak', () => {
  for (let i = 0; i < 4; i++) {
    assert.ok(hdHand(POSE.GUARD + i)[0] >= 7.5);
    assert.equal(legacyPose(POSE.GUARD + i), 0);
  }
});

test('forge: hand-held gear carries hi-res design parameters, the rest does not', () => {
  for (const type of TYPES) for (const level of [1, 9, 60, 300, 1500]) for (const tier of [1, 4, 8]) {
    const it = generate(`hd:${type}`, type, level, tier);
    const held = ['sword', 'dagger', 'axe', 'spear', 'staff', 'shield'].includes(type);
    assert.equal(!!it.hd, held, `${type} ${level}`);
    if (!it.hd) continue;
    assert.equal(it.hd.tier, it.tier);
    for (const k of ['metal', 'fit', 'wrap', 'gem'] as const) assert.equal(forgePalette(it.hd.mats[k])?.length, 4, `${type} ${k}`);
    assert.equal(it.hd.shift.length, 2);
  }
});
