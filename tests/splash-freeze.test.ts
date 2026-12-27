// Todd (2026-12-11): "I can still hear them fighting in the background while I'm looking at the
// splash screen ... no gameplay until they tap on that splash screen." Root cause: worldRuns() let
// the world step whenever the hometown opening was done, `playing` or not, so for every returning
// player the party walked, fought and played battle sounds under the title splash (cold start and
// resume alike). main.ts now passes `splash: splashUp`, and nothing runs until the tap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { finishHometown, hometownPending, worldRuns } from '../src/hometown/plan';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

/** A world with every signal recorded (sounds, music, toasts, saves...). */
async function newWorld(seed = 7, returning = true) {
  const { World } = await import('../src/world');
  const g = E.newGame(0, seed);
  if (returning) { g.introSeen = true; finishHometown(g); }
  const calls: [string, unknown][] = [];
  const signals = new Proxy({}, { get: (_t, k) => (a: unknown) => { calls.push([String(k), a]); return k === 'anchor' ? null : undefined; } }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  const state = { playing: false, townScene: false, splash: false };
  let ticks = 0;
  // main.ts frame(): the world steps only when worldRuns() says so (20 frames a second here).
  const run = (seconds: number) => { for (let k = 0; k < seconds * 20; k++) if (worldRuns(g, state)) { w.update(0.05, 0); ticks++; } };
  const snap = () => JSON.stringify({ p: g.world!.p, gold: g.gold, xp: g.xpTotal, clock: W.clock, ticks, enemy: W.enemy ? { hp: W.enemy.hp } : null, fighting: w.fighting, heroes: g.heroes.map(h => h.hp ?? null) });
  return { g, w, W, state, run, snap, calls, ticks: () => ticks };
}

test('returning player, cold start: nothing moves, fights, earns or sounds while the splash is up', async () => {
  const t = await newWorld();
  t.state.splash = true;   // boot(): the title is up, `playing` false
  const before = t.snap();
  t.run(90);
  assert.equal(t.snap(), before, 'party position, enemy HP, gold, XP, world clock and tick count unchanged');
  assert.equal(t.ticks(), 0, 'no sim tick at all');
  assert.deepEqual(t.calls.filter(([k]) => k === 'sound' || k === 'music'), [], 'no combat (or any) sound or music from the world');
  // The tap: onStart clears the splash, startGame sets playing. Now the world runs (and fights).
  t.state.splash = false; t.state.playing = true;
  t.run(30);
  assert.ok(t.ticks() > 0);
  assert.notEqual(t.snap(), before, 'after the tap the party gets going');
});

test('resume with the splash showing: the sim freezes mid-fight and resumes after the tap', async () => {
  const t = await newWorld(11);
  t.state.playing = true;
  for (let s = 0; s < 120 && !t.w.fighting; s++) t.run(1);
  assert.ok(t.w.fighting, 'in a fight before going away');
  // resumeSplash(): playing false, splashUp true.
  t.state.playing = false; t.state.splash = true;
  const before = t.snap(), sounds = t.calls.length;
  t.run(60);
  assert.equal(t.snap(), before, 'frozen mid-fight: enemy HP, hero HP, position, gold, XP, clock');
  assert.equal(t.calls.length, sounds, 'no sounds, music or other world signals while the splash is up');
  t.state.splash = false; t.state.playing = true;
  t.run(5);
  assert.notEqual(t.snap(), before);
});

test('first run: splash, tap, story and hometown opening, and only then does the party move', async () => {
  const t = await newWorld(3, false);
  const { g, state, run, snap } = t;
  assert.equal(hometownPending(g), true);
  const p0 = JSON.stringify(g.world!.p);
  state.splash = true; run(30);                       // the title, untapped
  assert.equal(t.ticks(), 0);
  state.splash = false; state.townScene = true;       // tap: the prologue over the held hometown
  run(60);
  g.introSeen = true; run(60);                        // story done: the hometown scene plays
  assert.equal(t.ticks(), 0, 'no movement until the opening ends');
  assert.equal(JSON.stringify(g.world!.p), p0);
  assert.deepEqual(t.calls.filter(([k]) => k === 'sound' || k === 'music'), []);
  finishHometown(g); state.townScene = false; state.playing = true;   // onDone -> startGame
  const before = snap();
  run(20);
  assert.notEqual(JSON.stringify(g.world!.p), p0, 'the party walks off');
  assert.notEqual(snap(), before);
});

test('worldRuns: the splash holds every game; the rest is as before', () => {
  const g = E.newGame(0, 9);
  finishHometown(g);
  for (const playing of [false, true]) assert.equal(worldRuns(g, { playing, townScene: false, splash: true }), false);
  assert.equal(worldRuns(g, { playing: true, townScene: false, splash: false }), true);
  assert.equal(worldRuns(g, { playing: false, townScene: false }), true, 'prologue replay from settings: runs as before');
});

test('main.ts: the splash flag is up from boot until the tap, on resume too, and feeds the frame loop', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const boot = main.slice(main.indexOf('function boot()'), main.indexOf('function startAudio'));
  assert.ok(boot.indexOf('splashUp = true') >= 0 && boot.indexOf('splashUp = true') < boot.indexOf('showTitle('));
  const onStart = boot.slice(boot.indexOf('onStart:'));
  assert.ok(onStart.indexOf('splashUp = false') < onStart.indexOf('startGame()'));
  const resume = main.slice(main.indexOf('function resumeSplash'), main.indexOf('// ---- input'));
  assert.ok(resume.indexOf('splashUp = true') < resume.indexOf('showTitle('));
  assert.match(resume.slice(resume.indexOf('onStart')), /splashUp = false/);
  const frame = main.slice(main.indexOf('function frame('), main.indexOf('if (now >= hudTime)'));
  assert.match(frame, /worldRuns\(game, \{ playing, townScene, splash: splashUp \}\)/);
  assert.equal((main.match(/world\.update\(/g) ?? []).length, 1, 'the frame loop is the only thing that steps the world');
  assert.equal((frame.match(/world\.update\(/g) ?? []).length, 1);
  // Battle / overworld music follows the world only once playing (after the tap).
  assert.match(frame, /if \(playing && track !== 'camp'\)/);
});
