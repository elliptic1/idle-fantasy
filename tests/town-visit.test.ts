// Town visits run on their own (no Stay button): they end after a while, and at once when the app is
// backgrounded or closed, so offline progress is never spent standing in town.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

function setup() {
  const g = E.newGame(0, 4242);
  for (const h of g.heroes) h.level = 40;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  const poi = { id: 'town:testford', kind: 'town' as const, name: 'Testford', region: 0, p: w.pos };
  return { g, w, W, poi };
}
const DT = 1 / 20;

test('a town visit ends by itself: the party regroups at the gate and walks out (no Stay)', () => {
  const { w, W, poi } = setup();
  assert.ok(W.enterInterior(poi), 'entered');
  assert.ok(W.inside && !('linger' in W.inside), 'no linger state any more');
  const cap = W.inside.visitMax;
  assert.ok(cap >= 45 && cap <= 1500, `visit cap ${cap}`);
  let t = 0, regrouped = false;
  while (W.inside && t < cap + 60) {
    w.update(DT, 0);
    t += DT;
    if (W.inside?.regroup) regrouped = true;
  }
  assert.equal(W.inside, null, `left after ${t.toFixed(0)} s`);
  assert.ok(regrouped, 'everyone met at the gate first');
});

test('backgrounding the app ends a town visit at once', () => {
  const { g, w, W, poi } = setup();
  W.enterInterior(poi);
  for (let i = 0; i < 100; i++) w.update(DT, 0);
  assert.ok(W.inside);
  w.suspend();
  assert.equal(W.inside, null, 'out of town immediately');
  assert.equal(g.world!.inside, undefined, 'nothing saved as inside');
});

test('a save taken inside a town reloads outside it (offline time is never spent in town)', () => {
  const { g, W, poi } = setup();
  W.enterInterior(poi);
  assert.ok(g.world!.inside, 'the save marks the visit');
  const saved = JSON.parse(JSON.stringify(g));
  const w2 = new World({ getContext: () => fakeCtx } as never, saved, signals);
  assert.equal((w2 as unknown as Record<string, any>).inside, null, 'reloaded outside');
  assert.equal(saved.world.inside, undefined);
});

test('exploring: spots the party walks past are kept per town', () => {
  const { w, W, poi } = setup();
  W.enterInterior(poi);
  for (let i = 0; i < 20 * 40; i++) w.update(DT, 0);
  const prog = W.game.world.interiors[poi.id];
  assert.ok(prog.xn > 0, 'spot count recorded for the journal');
  assert.ok((prog.x ?? 0) > 0, 'some spots found in 40 s');
});
