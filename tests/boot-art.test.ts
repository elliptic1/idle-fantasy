// The title picture is on screen before the game loads (src/start.ts), and hands over to the live title.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mayResume, RELAUNCH_WINDOW_MS } from '../src/resumeAfterUpdate';
import { SPLASH_ARM_MS, SPLASH_MIN_MS, SplashGate } from '../src/splash';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the page starts with start.ts, which pulls the game in only after the picture', () => {
  const html = read('index.html'), start = read('src/start.ts');
  assert.match(html, /<script type="module" src="\/src\/start\.ts">/);
  assert.match(html, /<img id="boot-art" src="\.\/title\/boot\.png"/);
  assert.doesNotMatch(start, /^import .*'\.\/main'/m);
  assert.ok(start.indexOf('await showBootArt()') < start.indexOf("import('./main')"));
  const png = readFileSync(new URL('../public/title/boot.png', import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [360, 640], 'the title party canvas size');
});

test('a possible update relaunch holds the picture back until the native side answers', () => {
  const now = 1e12, prev = { vc: 5, at: now - 1000, playing: true };
  assert.equal(mayResume(true, null, now), true);
  assert.equal(mayResume(false, prev, now), true);
  assert.equal(mayResume(false, { ...prev, playing: false }, now), false);
  assert.equal(mayResume(false, { ...prev, at: now - RELAUNCH_WINDOW_MS - 1 }, now), false);
  assert.equal(mayResume(false, null, now), false);
});

test('time under the picture counts, but a tap from before the live title never starts the game', () => {
  const slow = new SplashGate(100, true, 3000);   // the game took 2.9 s to load
  slow.pointerDown(1, 3001);
  assert.equal(slow.pointerUp(1, 3000 + SPLASH_ARM_MS), false);
  assert.equal(slow.armed(3000 + SPLASH_ARM_MS), true);
  const quick = new SplashGate(100, true, 300);
  assert.equal(quick.armed(100 + SPLASH_MIN_MS + SPLASH_ARM_MS - 1), false);
  assert.equal(quick.armed(100 + SPLASH_MIN_MS + SPLASH_ARM_MS), true);
});
