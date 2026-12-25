// Todd, 2026-12-10: "What is that big status bar?" (the combined party HP pool under the heroes),
// then "I don't need the overall party health meter at the bottom." The combined bar is gone in
// every state (fight, wipe, walking hurt, full HP); each hero's own HP bar (party.ts) stays
// in fights only (Todd, 2026-12-24: "We don't need to see health bars between fights").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import * as V from '../src/vitals';

type Rect = { color: string; x: number; y: number; w: number; h: number };
const rects: Rect[] = [];
let fill = '';
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === 'fillRect' ? (x: number, y: number, w: number, h: number) => { rects.push({ color: fill, x, y, w, h }); }
    : k === 'fillStyle' ? fill
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub,
  set: (_t, k, v) => { if (k === 'fillStyle') fill = String(v); return true; },
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
const { World } = await import('../src/world');
const { setHeroStates } = await import('../src/party');

/** The old pool bar: a dark track '#3a2030' under the party, 44 (or 30) px wide. */
const POOL_TRACK = '#3a2030';
/** Each hero's own bar: a 12 px track '#4a2430' under its feet (party.ts hpBar). */
const HERO_TRACK = '#4a2430';

function scene() {
  const g = E.newGame(0, 7);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.nextEnemy = 1e9; W.nextChest = 1e9;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  setHeroStates([false, false, false, false], [false, false, false, false], W.jobs.hp);   // one World per test
  return { g, w, W };
}
function frame(w: any) { rects.length = 0; w.update(1 / 30, 0); w.draw(); return rects.slice(); }
const pool = (rs: Rect[]) => rs.filter(r => r.color === POOL_TRACK);
const heroBars = (rs: Rect[]) => rs.filter(r => r.color === HERO_TRACK && r.w === 12);

test('walking hurt: no HP bars at all between fights', () => {
  const { g, w, W } = scene();
  // After a fight: the heroes' own HP as it ended (saved per hero, vitals.ts), handed to the renderer.
  const v = V.vitalsOf(g);
  v.hp.splice(0, 4, 0.5, 0.3, 0.6, 0.4); v.mp.fill(0); V.bagOf(g).potions = 0; V.syncPool(g);
  W.jobs.load(g);
  setHeroStates([false, false, false, false], [false, false, false, false], W.jobs.hp);
  for (let i = 0; i < 3; i++) frame(w);
  const rs = frame(w);
  assert.equal(pool(rs).length, 0, 'no party pool bar');
  assert.equal(heroBars(rs).length, 0, 'no hero bars between fights');
});

test("walking: each hero keeps its own HP, does not recover by walking (2026-12-11 FF rules), full once healed", () => {
  const { g, w, W } = scene();
  const v = V.vitalsOf(g);
  v.hp.splice(0, 4, 0.5, 0.3, 0.6, 0.4); v.mp.fill(0); V.bagOf(g).potions = 0; V.syncPool(g);
  for (let i = 0; i < 30; i++) w.update(1 / 10, 0);
  assert.deepEqual([...W.jobs.hp as number[]].map(h => +h.toFixed(3)), [0.5, 0.3, 0.6, 0.4], 'the heroes\' own HP, unchanged');
  V.restoreParty(g, { revive: true }); w.update(1 / 30, 0);
  assert.ok([...W.jobs.hp as number[]].every(h => h === 1), 'full once healed');
});

test('full HP while walking: no bars at all', () => {
  const { g, w } = scene();
  g.hp = 1;
  const rs = frame(w);
  assert.equal(pool(rs).length, 0);
  assert.equal(heroBars(rs).length, 0);
});

test('in a fight: no combined party bar, the four hero bars stay', () => {
  const { w, W } = scene();
  w.qaSpawn('foe'); W.enemy.tapped = true; W.enemy.pick = { choice: 'fight', why: 'quest' };
  W.startBattle(W.enemy); W.enemy = null;
  assert.ok(W.battle, 'a battle');
  let rs: Rect[] = [];
  for (let i = 0; i < 4; i++) rs = frame(w);
  assert.equal(pool(rs).length, 0, 'no party pool bar');
  assert.equal(heroBars(rs).length, 4, 'four hero bars');
});

test('in a wipe: no combined party bar (the scene dims)', () => {
  const { g, w, W } = scene();
  g.hp = 0; W.defeat = { t: 0.5, respawned: false, name: '' };
  const rs = frame(w);
  assert.equal(pool(rs).length, 0);
});

test('the pool-bar code is gone (no 44 / 30 px track, no heart)', () => {
  const src = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes(POOL_TRACK));
  assert.ok(!/hpBarLayout|HEART\b/.test(src));
});
