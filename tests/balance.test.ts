import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampHit, dealtCap, dealtFloor, painScaleClamped, topUp, DEALT_MAX, DEALT_MIN, PAIN_FLOOR } from '../src/jobs/balance';

test('balance: cap keeps total dealt within 1.25x dps*elapsed (+slack)', () => {
  const dps = 100;
  let dealt = 0, t = 0;
  // a burst-heavy party trying to deal 3x its dps every 0.5 s
  for (let k = 0; k < 40; k++) {
    t += 0.5;
    const d = clampHit(300 * 0.5 * 3, dealt, dps, t);
    dealt += d;
    assert.ok(dealt <= dealtCap(dps, t) + 1, `over cap at ${t}`);
  }
  assert.ok(dealt / (dps * t) <= DEALT_MAX + 0.02);
});

test('balance: floor tops a support-only party up to 0.85x (lagged one interval)', () => {
  const dps = 100, lag = 1.2;
  let dealt = 0;
  for (let k = 1; k <= 200; k++) dealt += topUp(dealt, dps, k / 10, lag);
  assert.ok(dealt >= dealtFloor(dps, 20, lag) - 1e-6);
  assert.ok(dealt / (dps * 20) >= DEALT_MIN * (1 - lag / 20) - 1e-6);
  assert.equal(topUp(0, dps, 1.0, lag), 0, 'no top-up inside the first interval');
});

test('balance: ordinary hits pass through untouched; damaging hits show at least 1', () => {
  assert.equal(clampHit(50, 0, 100, 1), 50);
  assert.equal(clampHit(0, 0, 100, 1), 0);
  assert.equal(clampHit(999, 1e9, 100, 1), 1);
});

test('balance: protect/slow never cut drain below x0.7', () => {
  assert.equal(painScaleClamped(0.3), PAIN_FLOOR);
  assert.equal(painScaleClamped(0.85), 0.85);
  assert.equal(painScaleClamped(1), 1);
});
