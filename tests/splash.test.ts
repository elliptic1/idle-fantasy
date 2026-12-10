// t420u: the splash on every launch and long resume, at least 1 s, tap to skip after that;
// the splash party (tools/hero-front-sheet.ts) next to the untouched sword.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { RESUME_SPLASH_AFTER_MS, SPLASH_HOLD_MS, SPLASH_MIN_MS, splashAutoDone, splashOnResume, splashSkippable } from '../src/splash';

test('resume shows the splash only after more than 5 minutes away', () => {
  assert.equal(RESUME_SPLASH_AFTER_MS, 300_000);
  assert.equal(splashOnResume(null, 1e9), false, 'cold launch is handled by boot');
  assert.equal(splashOnResume(0, 299_999), false);
  assert.equal(splashOnResume(0, 300_000), false);
  assert.equal(splashOnResume(0, 300_001), true);
});

test('at least 1 s on screen; a tap skips it after that', () => {
  assert.equal(SPLASH_MIN_MS, 1000);
  assert.equal(splashSkippable(0), false);
  assert.equal(splashSkippable(999), false);
  assert.equal(splashSkippable(1000), true);
});

test('a returning player fades in by itself once the art is ready; a new game waits for a tap', () => {
  assert.ok(SPLASH_HOLD_MS >= SPLASH_MIN_MS);
  assert.equal(splashAutoDone(SPLASH_HOLD_MS, true, true), true);
  assert.equal(splashAutoDone(SPLASH_HOLD_MS - 1, true, true), false);
  assert.equal(splashAutoDone(60_000, false, true), false, 'stays up while loading');
  assert.equal(splashAutoDone(60_000, true, false), false, 'new game: tap to begin');
});

test('the splash party sheet has 4 heroes x 8 frames (idle + blink) and the sword layer is unchanged', () => {
  const size = (f: string) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(size('public/title/party-run-sheet.png'), [44, 96], 'fallback run sheet');
  assert.deepEqual(size('public/title/splash-heroes.png'), [56 * 8, 76 * 4], 'front-facing party, 56x76 frames');
  const sword = createHash('sha256').update(readFileSync('public/title/title-sword-180x320.png')).digest('hex');
  assert.equal(sword, SWORD_SHA, 'Todd: keep the centre sword exactly as it is');
});

const SWORD_SHA = '4836c0f044d893beba91da7868712bca85ba875eb1aa22b64d2a6f1063f82306';
