// Todd (2026-12-27): "I'm at the bottom of the world in the lava fields ... My party is walking right on
// top of the lava, and I think that they should definitely have to walk around the lava." The walk's line
// went round lava already, but the four heroes, up to two tiles either side of it, trod on the banks and in.
// Each hero now keeps to the party's side of the bank (lava-bank.ts), without jumps, and a lava ford is dry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BIOME, nearestLand, offset, planet, Tile } from '../src/bigworld/gen';
import { LavaBank } from '../src/bigworld/lava-bank';
import { freshWorld } from '../src/bigworld/migrate';
import { placesOf } from '../src/bigworld/places';
import { tangent, turn, type V3 } from '../src/bigworld/sphere';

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
// A fixed clock step per read: the chart-build budgets are the same amount of work on any machine.
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');

/** A party on open ground near the nth place in a lava region. */
function inLavaFields(seed: number, nth: number) {
  const q = placesOf(seed).filter(x => planet(seed).regions[x.region]?.palette === BIOME.Lava)[nth];
  const g = E.newGame(0, seed), p = nearestLand(seed, offset(q.p, 45, 30), 60), to = offset(p, 1, 0);
  g.heroes.forEach(h => { h.level = 60; });
  g.world = freshWorld(seed); g.world.p = p; g.world.f = tangent(p, [to[0] - p[0], to[1] - p[1], to[2] - p[2]]);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  W.startArrival = noop;
  // The heroes' footing is under test, not the picture: draw the ground coarsely.
  const render = W.g3.render.bind(W.g3);
  W.g3.render = (inp: object) => render({ ...inp, step: 8, far: 40, farStep: 8 });
  return { g, w, W };
}

for (const [seed, nth] of [[7, 2], [4242, 0]]) test(`seed ${seed}: steered at lava again and again, no hero ever stands on it`, () => {
  const { g, w, W } = inLavaFields(seed, nth), n = Math.round(Math.sqrt(W.chart.tiles.length));
  let on = 0, close = 0, jump = 0, drawn = 0, was: { x: number; y: number }[] = [];
  for (let f = 0; f < 30 * 20; f++) {
    if (f % 300 === 0) {   // aim at the nearest lava, and let the player's drag hold that way
      const pc = W.chart.toChart(W.pos);
      let bd = Infinity, bx = 0, by = 0;
      for (let k = 0; k < n * n; k++) if (W.chart.tiles[k] === Tile.Lava) {
        const x = k % n + 0.5 - pc.x, y = Math.floor(k / n) + 0.5 - pc.y, d = Math.hypot(x, y);
        if (d < bd) { bd = d; bx = x; by = y; }
      }
      assert.ok(bd < Infinity, 'lava on the chart');
      let best = -Infinity, way: V3 = W.heading;
      for (let a = 0; a < 6.28; a += 0.1) {
        const h = turn(W.pos, W.heading, a), d = W.chart.dir(h), k = (d.x * bx + d.y * by) / Math.hypot(d.x, d.y);
        if (k > best) { best = k; way = h; }
      }
      g.world!.f = way;
    }
    w.update(1 / 30, f % 300 < 18 ? 0.35 : 0);
    W.battle = null; W.enemy = null; W.nextEnemy = 1e9; W.treasure = null; W.nextChest = 1e9;
    w.draw();
    const pull = (W.lavaBank.pull as { x: number; y: number }[]).slice(0, 4).map(c => ({ ...c }));
    pull.forEach((c, i) => {
      drawn = Math.max(drawn, Math.hypot(c.x, c.y));
      if (was.length && f % 300 > 30) jump = Math.max(jump, Math.hypot(c.x - was[i].x, c.y - was[i].y));   // (not while the test spins the party round)
    });
    was = pull;
    for (const q of W.stepAt as { x: number; y: number }[]) {
      const x = Math.floor(q.x), y = Math.floor(q.y);
      if (W.chart.tiles[y * n + x] === Tile.Lava) on++;
      if ([1, -1].some(d => W.chart.tiles[y * n + x + d] === Tile.Lava || W.chart.tiles[(y + d) * n + x] === Tile.Lava)) close++;
    }
  }
  assert.ok(close > 20, `the heroes did pass right by lava (${close} samples)`);
  assert.equal(on, 0, `${on} hero samples stood on lava`);
  assert.ok(drawn > 0.3, 'the bank drew heroes in');
  assert.ok(jump < 0.2, `the bank moved a hero ${jump.toFixed(2)} tiles in one frame`);
});

test('a ford through a lava river is dry basalt: nobody wades in it', () => {
  const { W } = inLavaFields(7, 2), i = W.cellOf(W.pos), wc = W.walkChart;
  wc.tiles[i] = Tile.Ford; W.waterKey = '';
  wc.palA[i] = BIOME.Lava;
  assert.equal(W.depthAt(W.pos), 0);
  wc.palA[i] = BIOME.Plains;
  assert.ok(W.depthAt(W.pos) > 0, 'an ordinary ford is still waded');
});

test('the bank: a hero whose spot lies on or past lava stays on the party side; no lava, no change', () => {
  const lava = (x: number, y: number) => x >= 1 && x < 2, b = new LavaBank();   // a river one tile wide, on the right
  const at = () => [{ x: 1.5, y: 0.4 }, { x: 2.6, y: 0 }, { x: -1, y: -0.5 }];
  let feet = at();
  for (let f = 0; f < 60; f++) { feet = at(); b.hold(feet, 0, 0, 0, 1, 1 / 30, true, lava); assert.ok(feet[0].x < 1 && feet[1].x < 1, 'never on it nor across'); }
  assert.ok(feet[0].x > 0.5 && Math.abs(feet[0].y - 0.4) < 0.01, 'drawn in sideways, keeping its place along the walk');
  assert.deepEqual(feet[2], { x: -1, y: -0.5 });
  for (let f = 0; f < 60; f++) { feet = at(); b.hold(feet, 0, 0, 0, 1, 1 / 30, false, lava); }
  feet.forEach((q, i) => assert.ok(Math.hypot(q.x - at()[i].x, q.y - at()[i].y) < 1e-9, 'back in formation'));
});
