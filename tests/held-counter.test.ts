// Chest gold lands with its coins (Todd 2026-12-12): the real total goes up when the chest opens,
// the HUD number only when the coins hit the gold box and it pulses (src/heldCounter.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HeldCounter, COUNT_MS, HOLD_TIMEOUT_MS } from '../src/heldCounter';

test('a chest\'s gold is held until its coins arrive, then counts up to the real total', () => {
  const h = new HeldCounter();
  let real = 1000;
  assert.equal(h.shown(real, 0), 1000);
  real += 250;                       // chest opens: granted at once
  const t = h.hold(250, 0);
  assert.equal(h.shown(real, 100), 1000, 'HUD unchanged while the coins fly');
  assert.equal(h.shown(real, 2500), 1000);
  assert.equal(h.release(t, 2800, real), 250);
  const mid = h.shown(real, 2800 + COUNT_MS / 2);
  assert.ok(mid > 1000 && mid < 1250, `counting up (${mid})`);
  assert.ok(h.counting(2800 + COUNT_MS / 2));
  assert.equal(h.shown(real, 2800 + COUNT_MS), 1250, 'settles on the real total');
  assert.equal(h.holding, false);
});

test('several chests in flight: each released by its own coins', () => {
  const h = new HeldCounter(0);
  let real = 100;
  real += 10; const a = h.hold(10, 0);
  real += 20; const b = h.hold(20, 0);
  real += 40; const c = h.hold(40, 0);
  assert.equal(h.shown(real, 1), 100);
  h.release(b, 2, real);
  assert.equal(h.shown(real, 2), 120);
  h.release(a, 3, real);
  assert.equal(h.shown(real, 3), 130);
  assert.equal(h.release(a, 4, real), 0, 'a token releases once');
  assert.equal(h.shown(real, 4), 130);
  h.release(c, 5, real);
  assert.equal(h.shown(real, 5), 170);
});

test('backgrounding / cancel: flush() shows the real total at once', () => {
  const h = new HeldCounter();
  const real = 500;
  h.hold(200, 0); h.hold(100, 0);
  assert.equal(h.shown(real, 10), 200);
  h.flush();
  assert.equal(h.shown(real, 11), 500, 'no count-up after a flush');
  assert.equal(h.pending, 0);
});

test('timeout backstop: a hold whose coins never land is let go', () => {
  const h = new HeldCounter(0);
  const real = 300;
  const t = h.hold(100, 0);
  h.expire(HOLD_TIMEOUT_MS - 1, real);
  assert.equal(h.shown(real, HOLD_TIMEOUT_MS - 1), 200);
  h.expire(HOLD_TIMEOUT_MS, real);
  assert.equal(h.shown(real, HOLD_TIMEOUT_MS), 300);
  assert.equal(h.release(t, HOLD_TIMEOUT_MS + 1, real), 0);
});

test('touch() restarts the timeout for a reveal that waited in the queue', () => {
  const h = new HeldCounter(0, 1000);
  const t = h.hold(50, 0);
  h.touch(t, 900);
  h.expire(1500, 150);
  assert.equal(h.shown(150, 1500), 100, 'still held');
  h.expire(1900, 150);
  assert.equal(h.shown(150, 1900), 150);
});

test('spending while coins are in flight never shows more than the real total', () => {
  const h = new HeldCounter();
  let real = 1000 + 300;              // 1000 before, chest 300 held
  const t = h.hold(300, 0);
  assert.equal(h.shown(real, 1), 1000);
  real -= 400;                        // bought something for 400 mid-flight
  assert.equal(h.shown(real, 2), 600, 'drops by the cost, not stale 1000');
  real -= 850;                        // spent below the held amount
  assert.equal(h.shown(real, 3), 0, 'clamped at 0, never negative');
  h.release(t, 4, real);
  for (let ms = 4; ms <= 4 + COUNT_MS; ms += 50) assert.ok(h.shown(real, ms) <= real);
  assert.equal(h.shown(real, 4 + COUNT_MS), 50, 'settles to the real total');
});

test('spending during the count-up snaps down rather than showing stale numbers', () => {
  const h = new HeldCounter();
  let real = 1200;
  const t = h.hold(200, 0);
  h.release(t, 100, real);
  real -= 1100;
  for (let ms = 100; ms <= 100 + COUNT_MS; ms += 30) assert.ok(h.shown(real, ms) <= real);
  assert.equal(h.shown(real, 100 + COUNT_MS), 100);
});

test('idle income while held still shows (only the chest amount lags)', () => {
  const h = new HeldCounter(0);
  let real = 1000 + 500;
  const t = h.hold(500, 0);
  real += 7;                          // idle gold tick
  assert.equal(h.shown(real, 1), 1007);
  h.release(t, 2, real);
  assert.equal(h.shown(real, 2), 1507);
});

test('nothing to hold: zero / negative amounts return no token', () => {
  const h = new HeldCounter();
  assert.equal(h.hold(0, 0), 0);
  assert.equal(h.hold(-5, 0), 0);
  assert.equal(h.holding, false);
  assert.equal(h.shown(42, 0), 42);
});
