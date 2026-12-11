// Todd, 2026-12-10: "What is that big status bar?" under the four heroes in a fight. It was the party
// HP pool, a fifth unlabelled bar beside each hero's own. Now: never drawn in a fight or a wipe;
// while walking hurt, two-thirds the width, centred under the party, with a heart; nothing at full HP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { HEART, HEART_GAP, HEART_W, HP_BAR_W, hpBarLayout, OLD_HP_BAR_W } from '../src/bigworld/hpbar';

test('layout: hidden in battle, in a wipe and at full HP; shown while walking hurt', () => {
  assert.equal(hpBarLayout(0.5, true, false, 90, 256), null, 'battle');
  assert.equal(hpBarLayout(0.5, false, true, 90, 256), null, 'wipe');
  assert.equal(hpBarLayout(0, false, true, 90, 256), null, 'wipe at 0');
  assert.equal(hpBarLayout(1, false, false, 90, 256), null, 'full HP');
  assert.equal(hpBarLayout(0.999, false, false, 90, 256), null, 'full enough');
  const b = hpBarLayout(0.5, false, false, 90, 256);
  assert.ok(b, 'walking hurt');
  assert.equal(b!.w, HP_BAR_W);
  assert.ok(Math.abs(b!.w / OLD_HP_BAR_W - 2 / 3) < 0.05, `about 2/3 of the old ${OLD_HP_BAR_W}`);
  assert.ok(b!.heart.x + HEART_W + HEART_GAP <= b!.x - 1, 'the heart sits just before the bar');
  // Heart plus bar are centred under the party.
  const mid = (b!.heart.x + b!.x + b!.w + 1) / 2;
  assert.ok(Math.abs(mid - 90) <= 1, `centred (${mid})`);
});

test('layout: inside the 180 px view (360-412 dp phones), wherever the party column is', () => {
  for (const cx of [0, 10, 90, 170, 180]) {
    const b = hpBarLayout(0.4, false, false, cx, 256)!;
    assert.ok(b.heart.x >= 0 && b.x + b.w + 1 <= 180, `cx ${cx}`);
  }
  assert.equal(HEART.length, 5);
  assert.ok(HEART.every(r => r.length === HEART_W));
});

// ---- the World draws it (a recording canvas) ----
type Rect = { color: string; x: number; y: number; w: number; h: number };
const rects: Rect[] = [];
let fill = '';
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'fillRect' ? (x: number, y: number, w: number, h: number) => { rects.push({ color: fill, x, y, w, h }); }
    : k === 'fillStyle' ? fill
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub,
  set: (_t, k, v) => { if (k === 'fillStyle') fill = String(v); return true; },
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

function drawn(setup: (W: any, g: any) => void) {
  const g = E.newGame(0, 7);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.ctx = stub;
  setup(W, g);
  rects.length = 0;
  W.drawHp();
  return { heart: rects.filter(r => r.color === '#ff6a7a').length, track: rects.find(r => r.color === '#3a2030') };
}

test('World.drawHp: walking hurt draws a 30 px bar and a heart', () => {
  const r = drawn((_W, g) => { g.hp = 0.5; });
  assert.ok(r.track, 'the bar');
  assert.equal(r.track!.w, HP_BAR_W);
  assert.equal(r.heart, HEART.join('').split('').filter(c => c === '#').length, 'the heart');
});

test('World.drawHp: nothing in a fight, in a wipe, or at full HP', () => {
  assert.equal(drawn((W, g) => { g.hp = 0.5; W.battle = { hp: 1 }; }).track, undefined, 'battle');
  assert.equal(drawn((W, g) => { g.hp = 0; W.defeat = { t: 0.5, respawned: false, name: '' }; }).track, undefined, 'wipe');
  assert.equal(drawn((_W, g) => { g.hp = 1; }).track, undefined, 'full HP');
  assert.equal(drawn((_W, g) => { g.hp = 1; }).heart, 0);
});
