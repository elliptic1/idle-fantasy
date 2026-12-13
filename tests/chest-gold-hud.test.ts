// Todd 2026-12-12: "The pulsating would be a good time to add it to the total." The World grants a chest's
// gold at once but holds it off the HUD number (signals.hold) until its own coins land (collected(token));
// a cancelled reveal lets its gold in at once (unhold). The display math is in held-counter.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { HeldCounter } from '../src/heldCounter';

const noop = () => {};
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

/** A world whose HUD gold is a HeldCounter, as in main.ts; `t` is a fake clock in ms. */
function rig() {
  const g = E.newGame(0, 7);
  g.chests = 1;   // the first chest always holds gear; start past it
  const hud = new HeldCounter(0);
  const log: string[] = [];
  let t = 0;
  const signals = new Proxy({
    hold: (_k: 'gold', n: number) => { const id = hud.hold(n, t); log.push(`hold ${id}`); return id; },
    touchHold: (id: number) => hud.touch(id, t),
    collected: (k: string, id?: number) => { log.push(`collected ${k} ${id ?? '-'}`); if (id) hud.release(id, t, g.gold); },
    unhold: (id: number) => { log.push(`unhold ${id}`); hud.drop(id); },
  } as Record<string, unknown>, { get: (o, k) => (o as any)[k] ?? noop });
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, signals as never);
  const W = w as unknown as Record<string, any>;
  /** Open chests until `n` gold chests are queued (gear chests in between are fine). */
  const openGold = (n: number) => {
    let held = 0;
    for (let i = 0; i < 40 && held < n; i++) { const before = hud.pending; W.openChest(1, null); if (hud.pending > before) held++; }
    assert.equal(held, n);
  };
  const run = (secs: number) => { for (let f = 0; f < secs * 30; f++) { t += 1000 / 30; w.update(1 / 30, 0); } };
  /** Slow frames: each update is 1/30 s of game time but `wallMs` on the clock the HUD's timeout uses. */
  const slow = (frames: number, wallMs: number) => { for (let f = 0; f < frames; f++) { t += wallMs; hud.expire(t, g.gold); w.update(1 / 30, 0); } };
  return { g, hud, log, W, w, openGold, run, slow, now: () => t };
}

test('a gold chest: real gold up at once, HUD number up only when its coins land', () => {
  const r = rig();
  const before = r.g.gold;
  r.openGold(1);
  const gained = r.g.gold - before;
  assert.ok(gained > 0, 'granted at once');
  assert.ok(r.hud.shown(r.g.gold, r.now()) <= before, 'HUD still shows the old total');
  r.run(1);
  assert.equal(r.hud.pending > 0, true, 'still flying after 1 s');
  r.run(8);
  assert.equal(r.hud.pending, 0);
  assert.equal(r.hud.shown(r.g.gold, r.now()), r.g.gold, 'settled on the real total');
  const id = r.log.find(l => l.startsWith('hold'))!.split(' ')[1];
  assert.ok(r.log.includes(`collected gold ${id}`), r.log.join(', '));
});

test('several chests queued: each released by its own landing, in order', () => {
  const r = rig();
  r.openGold(3);
  const ids = r.log.filter(l => l.startsWith('hold')).map(l => +l.split(' ')[1]);
  assert.equal(ids.length, 3);
  const pending0 = r.hud.pending;
  r.run(3.7);   // the first reveal (≤ 3.6 s) is done, the rest still queued
  assert.ok(r.hud.pending < pending0 && r.hud.pending > 0, 'only the first chest let in');
  // Three reveals take at most 3 x 3.6 s; stop soon after, before the wandering party can find another chest.
  r.run(8);
  assert.equal(r.hud.pending, 0);
  const order = r.log.filter(l => l.startsWith('collected gold')).map(l => +l.split(' ')[2]).filter(Boolean);
  assert.deepEqual(order.slice(-3), ids);
  assert.equal(r.hud.shown(r.g.gold, r.now()), r.g.gold);
});

test('a reset mid-reveal (travel, wipe) lets the held gold in at once', () => {
  const r = rig();
  r.openGold(2);
  r.run(0.5);
  r.w.reset();
  assert.equal(r.hud.pending, 0);
  assert.equal(r.hud.shown(r.g.gold, r.now()), r.g.gold);
  assert.equal(r.log.filter(l => l.startsWith('unhold')).length, 2);
});

test('a tap-skip still lands the coins (and the gold) quickly', () => {
  const r = rig();
  r.openGold(1);
  r.run(0.2);
  r.w.skipReveal();
  r.run(0.4);
  assert.equal(r.hud.pending, 0);
});

test('slow frames: holds stay alive while the world plays the reveals (no early timeout)', () => {
  const r = rig();
  r.openGold(3);
  r.slow(60, 1000);   // a minute on the wall clock, 2 s of game time: no coins have landed after the first
  assert.ok(r.hud.pending > 0, 'still held');
  assert.equal(r.log.filter(l => l.startsWith('collected gold')).length, 0);
});

test('a world that stops advancing (paused) lets the held gold in after the timeout', () => {
  const r = rig();
  r.openGold(1);
  r.hud.expire(r.now() + 9_000, r.g.gold);
  assert.equal(r.hud.pending, 0);
});
