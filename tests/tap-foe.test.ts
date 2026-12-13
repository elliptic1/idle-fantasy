// Todd, 2026-12-10 9:27 PM: "I can't tap on monsters to fight them." A monster's tap box was its
// sprite plus a 48 CSS px minimum, so a tap on its name tag (often all that shows over the trees),
// beside a small or walking sprite, or after the party had walked past it, missed; up high (hilltop,
// bird's-eye) monsters had no tap box at all. These tests draw real frames, read the monster's
// projected screen box (the projection the renderer uses) and tap there through World.tap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { FOE_MIN_CSS, FOE_PAD_CSS, hitRect } from '../src/bigworld/fieldtap';
// A canvas stand-in deep enough for World.draw(): every call returns a chainable stub.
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
g0.DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

type Box = { kind: string; id: string; x: number; y: number; w: number; h: number; d: number };
function scene(zoom: number, stop: 'walk' | 'hill' | 'bird') {
  const g = E.newGame(0, 7);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.nextEnemy = 1e9; W.nextChest = 1e9;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  W.zoom = W.zoomGoal = zoom;
  W.scout.set(stop, true);
  w.qaSpawn('foe');
  const frame = () => { w.draw(); return (w.tapTargets as Box[]).find(b => b.kind === 'foe'); };
  for (let i = 0; i < 3; i++) { w.update(1 / 30, 0); w.draw(); }
  const reset = () => { W.enemy.tapped = false; W.enemy.pick = { choice: 'ignore', why: 'trivial' }; W.scout.set(stop, true); };
  return { w, W, frame, reset };
}

for (const zoom of [0, 0.5, 1]) for (const stop of ['walk', 'hill', 'bird'] as const) for (const css of [2.0, 412 / 180]) {
  test(`tap a monster at zoom ${zoom}, ${stop} camera, ${css.toFixed(2)} CSS px per unit: on it, on its tag, 20 CSS px beside it`, () => {
    const { W, w, frame, reset } = scene(zoom, stop);
    const b = frame();
    assert.ok(b, 'the monster on screen has a tap box');
    const spriteH = b!.h - 10, mid = b!.y - spriteH / 2;
    const taps: [string, number, number][] = [
      ['sprite middle', b!.x, mid],
      ['name tag', b!.x, b!.y - b!.h + 3],
      ['20 CSS px right of the sprite', b!.x + b!.w / 2 + 20 / css, mid],
      ['20 CSS px left of the sprite', b!.x - b!.w / 2 - 20 / css, mid],
      ['20 CSS px below its feet', b!.x, b!.y + 20 / css],
    ];
    for (const [what, x, y] of taps) {
      reset(); frame();
      assert.equal(w.tap(x, y, css), true, `${what}: the tap is used`);
      assert.equal(W.enemy?.tapped, true, `${what}: the party charges`);
      assert.equal(W.enemy?.pick?.choice, 'fight');
    }
    // Far from it (open ground) is not a monster tap: it steers / walks as before.
    reset(); frame();
    const r = hitRect(b as never, css);
    const farX = b!.x < 90 ? r.x + r.w + 30 / css : r.x - 30 / css;
    w.tap(farX, mid, css);
    assert.notEqual(W.enemy?.tapped, true, 'a tap well clear of it does not charge');
  });
}

test('a monster the party walked past stays tappable while in view', () => {
  const { W, w, frame } = scene(0, 'walk');
  W.enemy.pick = { choice: 'ignore', why: 'trivial' }; W.enemy.passed = true; W.enemy.left = true;
  const b = frame();
  assert.ok(b, 'still a tap box');
  assert.equal(w.tap(b!.x, b!.y - (b!.h - 10) / 2, 2.2), true);
  assert.equal(W.enemy.tapped, true);
  assert.equal(W.enemy.left, false, 'it is back on: the party turns to fight');
});

test('monster hit area: 48 CSS px every way from it, padded past the sprite, at any canvas scale', () => {
  for (const css of [1.5, 2, 2.29, 3]) for (const [w, h] of [[2, 4], [8, 9], [14, 25], [40, 50]]) {
    const r = hitRect({ kind: 'foe', id: 'foe', x: 90, y: 200, w, h, d: 10 }, css);
    assert.ok(r.w * css >= FOE_MIN_CSS - 1e-6 && r.h * css >= FOE_MIN_CSS - 1e-6, `min at ${css} for ${w}x${h}`);
    assert.ok((r.w - w) / 2 * css >= FOE_PAD_CSS - 1e-6, 'padded sideways');
    assert.ok(Math.abs(r.x + r.w / 2 - 90) < 1e-9, 'centred');
  }
  // Travellers and chests keep the plain 48 px area (a monster nearby does not swallow them).
  const npc = hitRect({ kind: 'npc', id: 'n', x: 40, y: 170, w: 10, h: 18, d: 8 }, 2);
  assert.ok(npc.w * 2 < 49);
});

test('a traveller next to a monster still talks when tapped on', () => {
  const { W, w, frame } = scene(0, 'walk');
  frame();
  const n = (w.tapTargets as Box[]).find(b => b.kind === 'npc');
  if (!n) return;   // none in view on this seed: covered by fieldtap.test.ts
  w.tap(n.x, n.y - n.h / 2, 2.2);
  assert.ok(W.talk, 'the traveller talks: the closest thing to the finger wins');
  assert.notEqual(W.enemy?.tapped, true, 'the monster was not charged');
});
