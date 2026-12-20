// Todd 2026-12-20: "These mountains are glitching and the characters are going up and down" (a held heading
// on a snowy flank). Three causes: a held heading walked without the mountain-path rules, up and down the
// same switchback; the drawn ground had height steps wherever terraces met a trail or the slope changed from
// cell to cell; the snow line jumped with every new chart, so whole mountainsides flashed white and grey.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, cross, fromFace, norm, RADIUS, tangent, turn, type V3 } from '../src/bigworld/sphere';
import { newHold } from '../src/bigworld/steerhold';
import { WIN } from '../src/bigworld/stream';

const noop = () => {};
const any: any = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const ctx: any = new Proxy({}, { get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any, set: () => true });
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
g0.ImageData ??= class { constructor(public data: any, public width: number, public height: number) {} };
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);   // budgets as fixed amounts of work (steer-hold.test.ts)
const { World } = await import('../src/world');
const { LongRoute } = await import('../src/bigworld/route');
const step0 = LongRoute.prototype.step;
LongRoute.prototype.step = function (this: any, _ms?: number, cells?: number) { return step0.call(this, 1e9, cells ?? 300); };

/** A party on the switchbacks of a range (the seed 5 crossing of mountain-steady.test.ts), holding a heading (degrees). */
function onRange(deg: number) {
  const g = E.newGame(0, 5);
  g.heroes.forEach(h => { h.level = 30; });
  const w: any = new World({ getContext: () => ctx } as never, g, new Proxy({}, { get: () => noop }) as never);
  const p = fromFace(4, 223469, 591309), f = turn(p, tangent(p, [0, 0, 1]), deg * Math.PI / 180);
  w.jump(p, f); w.pole = norm(cross(p, f)); w.hold = newHold(w.pole);
  return w;
}

test('a held heading on a mountainside gets somewhere, not up and down the same switchback', () => {
  for (const deg of [180, 315]) {
    const w = onRange(deg), from = w.pos as V3;
    let turned = 0, last = w.game.world.f as V3;
    for (let k = 0; k < 40 * 30; k++) {
      w.nextEnemy = 1e12; w.enemy = null; w.nextChest = 1e12; w.treasure = null;
      w.update(1 / 30, 0);
      const f = w.game.world.f as V3;
      turned += Math.acos(Math.min(1, f[0] * last[0] + f[1] * last[1] + f[2] * last[2])); last = f;
    }
    const net = angle(from, w.pos) * RADIUS, revs = turned / 2 / Math.PI;
    // Before: 46 and 44 tiles, 7.5 and 6.6 full turns.
    assert.ok(net > 60, `${deg}: ${net.toFixed(0)} tiles on after 40 s`);
    assert.ok(revs < 5, `${deg}: turned ${revs.toFixed(1)} times round`);
  }
});

test('the ground the party stands on has no height steps on walkable land, trail edges included', () => {
  const w = onRange(0), chart = w.chart, g3 = w.g3;
  const water = (x: number, y: number) => chart.wl[(y | 0) * WIN + (x | 0)] !== 255;
  let worst = 0, at = '';
  for (let y = 20.13; y < WIN - 20; y += 1.37) for (let x = 20; x < WIN - 20; x += 0.02) {
    if (water(x, y) || water(x + 0.02, y)) continue;
    const d = Math.abs(g3.altAt(chart, x + 0.02, y) - g3.altAt(chart, x, y));
    // A cliff may be as steep as its cells are far apart; a step is a jump well beyond that.
    const k = (y | 0) * WIN + (x | 0), a = chart.alt, near = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) near.push(a[k + j * WIN + i] / 4);
    const over = d - 0.1 * (Math.max(...near) - Math.min(...near));
    if (over > worst) { worst = over; at = `${x.toFixed(2)},${y.toFixed(2)}`; }
  }
  assert.ok(worst < 0.05, `height step of ${worst.toFixed(2)} tiles at ${at}`);
});

test('the snow line drifts to a new chart\'s line; only a jump moves it at once', () => {
  const g3 = onRange(0).g3, p = fromFace(4, 223469, 591309), near = fromFace(4, 223485, 591309), away = fromFace(4, 224469, 591309);
  let line = 30;
  g3.snowLine = () => line;
  assert.equal(g3.snowDrawn({ anchor: p }, 100), 30);
  line = 42;
  const a = g3.snowDrawn({ anchor: near }, 100 + 1 / 30);
  assert.ok(a > 30 && a < 30.05, `one frame on: ${a}`);
  for (let k = 2; k < 40 * 30; k++) g3.snowDrawn({ anchor: near }, 100 + k / 30);
  assert.equal(g3.snowDrawn({ anchor: near }, 140), 42, 'it gets there');
  line = 20;
  assert.equal(g3.snowDrawn({ anchor: away }, 140.03), 20, 'after a jump: at once');
});
