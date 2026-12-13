// Todd (2026-12-10 21:27): "The party keeps spinning around."
//
// Measured on big-world 70a931e (headless and here): a group the party would rather not fight, standing
// ahead of it, made the whole party (and with it the chase camera) swing round. An 'avoid' group sent it
// running directly away (a ~170° about-face) for a couple of tiles; once the group counted as fled, the
// party swung ~170° back and walked past it anyway (one placement: 1650° in 14 s, four and a half turns). The "walk on past" berth point for an 'ignore'
// group was laid off the party's own current heading, so it turned as the party turned, a feedback
// loop that swung the heading back and forth (21 reversals in 14 s). These tests walk the real World
// past such groups and bound how much the party turns: no about-face (swing < 110°), no spinning
// (all turning < 200°, 260° for a charging chaser it dodges), no back and forth (<= 8 reversals: the
// idle meander alone makes about 5), and never through the group without a fight. All fail on 70a931e.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, cross, dot, norm, RADIUS, type V3 } from '../src/bigworld/sphere';
import { openGround } from './open-ground';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;
const DT = 1 / 30, DEG = Math.PI / 180;

function makeWorld(seed: number) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 30;
  // Clear of the walled home town. (The about-face bound is sensitive to the spot on base code too: at 90
  // tiles out, seed 4242's 'avoid at (6, 0)' swings 119 degrees with or without towns.)
  openGround(g, 40);
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { w, g, W: w as unknown as Record<string, any> };
}

/** Signed turn a -> b about p (radians, + = right... the sign only needs to be consistent). */
function turned(p: V3, a: V3, b: V3) { return Math.atan2(dot(cross(a, b), p), dot(a, b)); }

type Case = { seed: number; fwd: number; side: number; choice: 'ignore' | 'avoid'; chase?: boolean };

/** Plant a group of the given choice ahead of a walking party, run 14 s; heading statistics. */
function pass(c: Case) {
  const { w, W, g } = makeWorld(c.seed);
  W.nextChest = 1e9;
  for (let f = 0; f < 30 * 6; f++) { w.update(DT, 0); W.battle = null; }   // settle, walking
  W.nextEnemy = 0; W.spawnWaits = 9;
  for (let f = 0; f < 30 * 40 && !W.enemy; f++) { w.update(DT, 0); W.battle = null; W.nextEnemy = W.enemy ? 1e9 : 0; W.spawnWaits = 9; }
  const e = W.enemy;
  assert.ok(e, `a group spawned (seed ${c.seed})`);
  W.nextEnemy = 1e9;
  e.p = W.ahead(c.fwd, c.side); e.pick = { choice: c.choice, why: 'test' }; e.traits = c.chase ? { temper: 'aggressive', aggro: 20, speed: 0.1 } : undefined; e.chase = c.chase ? { outcome: 'escaped', t: 0, ambush: false } : undefined; e.tapped = false;
  let abs = 0, net = 0, lo = 0, hi = 0, fought = false, overlap = 0;
  // Back and forth: reversals of the turn direction, counting only legs of at least 3°.
  let flips = 0, leg = 0, legSign = 0;
  let f0 = g.world!.f as V3;
  for (let f = 0; f < 30 * 14; f++) {
    w.update(DT, 0);
    if (W.battle) { fought = true; break; }
    const p = g.world!.p as V3, f1 = g.world!.f as V3;
    const d = turned(p, f0, f1); f0 = f1;
    abs += Math.abs(d); net += d; lo = Math.min(lo, net); hi = Math.max(hi, net);
    if (Math.abs(d) > 1e-6) {
      const sg = Math.sign(d);
      if (sg === legSign || !legSign) { leg += Math.abs(d); legSign = sg; }
      else { if (leg > 3 * DEG) flips++; leg = Math.abs(d); legSign = sg; }
    }
    if (W.enemy && W.touchingFoe()) overlap++;
  }
  return { abs: abs / DEG, swing: (hi - lo) / DEG, fought, overlap, flips };
}

const CASES: Case[] = [];
for (const seed of [4242, 77]) {
  for (const choice of ['avoid', 'ignore'] as const) for (const [fwd, side] of [[6, 0], [5, 1.2], [5, -0.6], [7, -2], [3, 0.4]]) CASES.push({ seed, fwd, side, choice });
  // A chaser the party outruns, ahead of it and behind it.
  for (const [fwd, side] of [[5, 0.3], [-3, 0.5]]) CASES.push({ seed, fwd, side, choice: 'avoid', chase: true });
}

test('spin: walking past a group it will not fight, the party never about-faces or swings back and forth', () => {
  const rows = CASES.map(c => ({ c, r: pass(c) }));
  for (const { c, r } of rows) console.log(JSON.stringify(c), `abs ${r.abs.toFixed(0)}° swing ${r.swing.toFixed(0)}° flips ${r.flips} fought ${r.fought} overlap ${r.overlap}`);
  for (const { c, r } of rows) {
    const tag = `${c.choice} at (${c.fwd}, ${c.side}) seed ${c.seed}`;
    assert.ok(r.swing < 110, `${tag}: heading swung through ${r.swing.toFixed(0)}° (an about-face)`);
    assert.ok(r.abs < (c.chase ? 260 : 200), `${tag}: turned ${r.abs.toFixed(0)}° in all in 14 s (spinning / back and forth)`);
    assert.ok(r.flips <= 8, `${tag}: ${r.flips} turn reversals in 14 s (back and forth)`);
    assert.equal(r.overlap, 0, `${tag}: walked into the group without a fight`);
  }
});
