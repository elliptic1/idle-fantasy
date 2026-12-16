// Todd: "when you come back to the game, you see the splash screen and it says tap to start, but then
// it immediately goes to the next thing. So I want it to wait until you actually tap. And then it can
// show me the screen about what happened while I was away."
// Root cause: showTitle() ran a 100 ms timer that called begin(true) once a returning player's
// splash had been up 2.2 s (splashAutoDone, `auto: game.introSeen` / `auto: true` on resume), so it
// left without any tap and the away summary followed at once. Now only SplashGate (src/splash.ts)
// can leave the splash, and it opens only for a genuine tap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPLASH_ARM_MS, SPLASH_MIN_MS, SplashGate } from '../src/splash';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ARMED = SPLASH_MIN_MS + SPLASH_ARM_MS;
/** A full tap of pointer `id` from `down` to `up` ms. */
const tap = (g: SplashGate, down: number, up = down + 80, id = 1) => { g.pointerDown(id, down); return g.pointerUp(id, up); };

test('the arm delay is about 300 ms after the splash becomes tappable', () => {
  assert.equal(SPLASH_ARM_MS, 300);
  assert.equal(SPLASH_MIN_MS, 1000);
});

test('without a tap the splash never advances, however long it is up', () => {
  const g = new SplashGate(0);
  for (let t = 0; t <= 10 * 60_000; t += 100) assert.equal(g.passed, false);
  assert.equal(g.armed(10 * 60_000), true, 'armed, but still waiting');
  assert.equal(g.passed, false);
});

test('a genuine tap after arming starts the game, once', () => {
  const g = new SplashGate(0);
  assert.equal(tap(g, ARMED), true);
  assert.equal(g.passed, true);
  assert.equal(tap(g, ARMED + 500), false, 'a second tap does nothing');
});

test('a touch that began before the splash was tappable is ignored, even if it lifts later', () => {
  const g = new SplashGate(0);
  assert.equal(tap(g, 0, ARMED + 2000), false, 'down at 0 (the launch touch), up long after arming');
  assert.equal(tap(g, SPLASH_MIN_MS - 1, ARMED + 10), false);
  assert.equal(g.passed, false);
  assert.equal(tap(g, ARMED + 3000), true, 'a fresh tap still works');
});

test('taps within the arm delay are ignored', () => {
  const g = new SplashGate(0);
  assert.equal(tap(g, SPLASH_MIN_MS, SPLASH_MIN_MS + 50), false, 'right as it becomes tappable');
  assert.equal(tap(g, ARMED - 1, ARMED + 50), false, 'down 1 ms before arming');
  assert.equal(g.passed, false);
  assert.equal(tap(g, ARMED, ARMED + 50), true);
});

test('a pointerup with no matching pointerdown is ignored', () => {
  const g = new SplashGate(0);
  assert.equal(g.pointerUp(7, ARMED + 100), false, 'stray pointerup');
  g.pointerDown(1, ARMED + 200);
  assert.equal(g.pointerUp(2, ARMED + 250), false, 'up of a different pointer');
  assert.equal(g.pointerUp(1, ARMED + 260), false, 'the down was consumed by the mismatched up');
  g.pointerDown(3, ARMED + 300);
  g.pointerCancel(3);
  assert.equal(g.pointerUp(3, ARMED + 350), false, 'cancelled / dragged off the splash');
  assert.equal(g.passed, false);
});

test('backgrounding disarms; coming back re-arms 300 ms later, so the touch that reopened the app never counts', () => {
  const g = new SplashGate(0);
  g.pointerDown(1, ARMED + 100);   // finger down, then the app goes away
  g.hide();
  assert.equal(g.pointerUp(1, ARMED + 150), false);
  assert.equal(tap(g, ARMED + 200), false, 'nothing counts while hidden');
  const back = 60_000;
  g.show(back);
  assert.equal(tap(g, back, back + 100), false, 'the reopening touch');
  assert.equal(tap(g, back + SPLASH_ARM_MS - 1, back + SPLASH_ARM_MS + 50), false);
  assert.equal(tap(g, back + SPLASH_ARM_MS), true);
});

test('a splash built while the page is hidden arms only after it is shown', () => {
  const g = new SplashGate(0, false);
  assert.equal(g.armed(60_000), false);
  assert.equal(tap(g, 60_000), false);
  g.show(70_000);
  assert.equal(g.armed(70_000 + SPLASH_ARM_MS - 1), false);
  assert.equal(tap(g, 70_000 + SPLASH_ARM_MS), true);
});

test('Enter/Space count only once armed and never on key repeat', () => {
  const g = new SplashGate(0);
  assert.equal(g.key(SPLASH_MIN_MS), false);
  assert.equal(g.key(ARMED, true), false, 'auto-repeat');
  assert.equal(g.key(ARMED), true);
  assert.equal(g.key(ARMED + 1), false, 'once');
});

test('the title screen leaves only through the gate: no auto-advance timer, no tap-on-pointerdown', () => {
  const intro = read('src/intro.ts');
  const title = intro.slice(intro.indexOf('export function showTitle('), intro.indexOf('// Prologue'));
  assert.doesNotMatch(title, /splashAutoDone|opts\.auto|begin\(true\)/);
  assert.doesNotMatch(read('src/splash.ts'), /splashAutoDone|SPLASH_HOLD_MS/);
  const calls = title.match(/\bbegin\(\)/g) ?? [];
  assert.equal(calls.length, 3, 'pointerup, key and AT click');
  for (const m of title.matchAll(/if \(([^)]*\([^)]*\)[^)]*)\) begin\(\)/g)) assert.match(m[1], /gate\.(pointerUp|key)\(/);
  const down = title.slice(title.indexOf("addEventListener('pointerdown'"), title.indexOf("addEventListener('pointerup'"));
  assert.doesNotMatch(down, /begin\(/, 'pointerdown alone never starts');
  // The tick timer only redraws the prompt.
  const tick = title.slice(title.indexOf('const tick = window.setInterval'), title.indexOf('const begin'));
  assert.doesNotMatch(tick, /begin|onStart/);
});

test('the "While you were away" summary comes only after the start tap', () => {
  const main = read('src/main.ts');
  assert.doesNotMatch(main, /\bauto: /, 'no caller asks the splash to leave by itself');
  // Cold start: startGame (which calls collectAway) runs only from the title's onStart.
  const boot = main.slice(main.indexOf('function boot()'), main.indexOf('function startAudio'));
  assert.ok(boot.indexOf('onStart:') < boot.indexOf('startGame()'));
  const startGame = main.slice(main.indexOf('function startGame'), main.indexOf('function startGame') + 1500);
  assert.match(startGame, /if \(game\.pending\) collectAway\(\)/);
  // Resume: the splash clears `playing`; the summary is shown from its onStart, i.e. after the tap.
  const resume = main.slice(main.indexOf('function resumeSplash'), main.indexOf('// ---- input'));
  assert.ok(resume.indexOf('playing = false') < resume.indexOf('showTitle('));
  assert.match(resume.slice(resume.indexOf('onStart')), /if \(playing && game\.pending\) collectAway\(\)/);
  // updateActivity credits offline time as before but never shows the summary over a splash.
  const act = main.slice(main.indexOf('function updateActivity'), main.indexOf('function syncNotifications'));
  assert.ok(act.indexOf('resumeSplash()') < act.indexOf('settleAway(game'), 'offline credit still computed on resume');
  assert.match(act, /if \(playing && !splashUp && game\.pending\) collectAway\(\)/);
});
