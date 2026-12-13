// Todd 2026-12-11 (dev+3aeeb60, walking up the screen with a KO'd hero on the sled): "part of the
// animation is hidden behind the toolbar at the bottom". The sled (and its riders) stays inside the
// band between the top HUD and the bottom tab bar, for every walking direction and 1-3 riders: on the
// overworld the view lifts up to the bar's height, then the sled slides in toward the haulers and, if
// it must, draws smaller (never below SLED_MIN_SCALE); in towns it is fitted the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as V from '../src/vitals';
import { fitSled, sledBox, sledScreenBox, SLED_MIN_SCALE, type Band } from '../src/sled';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'measureText' ? () => ({ width: 10 }) : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as any).DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const W = 180, H = 320;
/** A phone's chrome in canvas rows: the HUD counters on top, the tab bar (+ steering hint) below. */
const HUD = 34, TABS = 30;
const inside = (b: { x0: number; y0: number; x1: number; y1: number }, band: Band, slop = 0.5) =>
  b.y1 <= band.bottom + slop && b.y0 >= band.top - slop && b.x0 >= band.left - slop && b.x1 <= band.right + slop;
const show = (b: { x0: number; y0: number; x1: number; y1: number }) => `${b.x0.toFixed(1)},${b.y0.toFixed(1)}..${b.x1.toFixed(1)},${b.y1.toFixed(1)}`;

test('fitSled: every direction and 1-3 riders, a hauler right at each edge: the sled stays in the band', () => {
  const band: Band = { top: HUD, bottom: H - TABS, left: 0, right: W };
  const dirs = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
  for (const [name, dir] of Object.entries(dirs)) for (const n of [1, 2, 3]) for (const k of [0.5, 1, 1.5]) {
    // the hauler at the edge the sled trails toward (the worst case), 12 px of rope behind it
    const hx = dir.x > 0 ? W - 4 : dir.x < 0 ? 4 : W / 2, hy = dir.y > 0 ? H - TABS - 4 : dir.y < 0 ? HUD + 30 : 200;
    const x = hx + dir.x * 12 * k, y = hy + dir.y * 12 * k;
    const f = fitSled(x, y, k, n, dir, band, 8 * k);
    const b = sledScreenBox(f.x, f.y, f.k, n, dir);
    assert.ok(inside(b, band), `${name} x${n} at ${k}: ${show(b)} in ${JSON.stringify(band)}`);
    assert.ok(f.k >= k * SLED_MIN_SCALE - 1e-9, `${name} x${n}: not smaller than ${SLED_MIN_SCALE}`);
  }
  // Room to spare: nothing moves.
  const f = fitSled(90, 150, 1, 2, dirs.down, band, 8);
  assert.deepEqual(f, { x: 90, y: 150, k: 1 });
  // A bigger sled for more riders (the box grows with them).
  assert.ok(sledBox(3).y1 > sledBox(1).y1 && sledBox(3, dirs.right).x1 > sledBox(1, dirs.right).x1);
});

function overworld(n: number, zoom: number) {
  const g = E.newGame(0, 7);
  g.introSeen = true;
  const v = V.vitalsOf(g);
  for (let i = 4 - n; i < 4; i++) { v.ko[i] = true; v.hp[i] = 0; }
  v.mp.fill(0); V.bagOf(g).feathers = 0; V.bagOf(g).potions = 0; V.syncPool(g);
  const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never);
  const Wd = w as unknown as Record<string, any>;
  Wd.startBattle = noop; Wd.nextEnemy = 1e9; Wd.checkHealGoal = noop;
  Wd.zoom = Wd.zoomGoal = zoom;
  w.setChrome(HUD, TABS);
  return { g, w, Wd };
}

test('overworld, walking up the screen: the sled and its riders clear the tab bar at every zoom, 1-3 riders', () => {
  for (const zoom of [1, 0, -1]) for (const n of [1, 2, 3]) {
    const { w, Wd } = overworld(n, zoom);
    for (let f = 0; f < 90; f++) { w.update(1 / 30, 0); w.draw(); }   // 3 s: the lift has eased in
    const s = Wd.sledShown;
    assert.ok(s, `zoom ${zoom} x${n}: the sled is drawn`);
    assert.ok(inside(s, { top: HUD, bottom: H - TABS, left: 0, right: W }), `zoom ${zoom} x${n}: ${show(s)} above the tab bar (row ${H - TABS})`);
    assert.ok(w.lift_ <= TABS + 1e-9, `the view lifts at most the bar's height (${w.lift_})`);
    assert.ok(s.k >= (zoom < 0 ? 1.5 : zoom > 0 ? 0.5 : 1) * SLED_MIN_SCALE - 0.05, `zoom ${zoom} x${n}: drawn at ${s.k.toFixed(2)}`);
  }
});

test('overworld: no chrome, no sled: no lift; the lift eases back out once the KO\'d are raised', () => {
  const { g, w, Wd } = overworld(3, 0);
  w.setChrome(0, 0);
  for (let f = 0; f < 60; f++) { w.update(1 / 30, 0); w.draw(); }
  assert.ok(inside(Wd.sledShown, { top: 0, bottom: H, left: 0, right: W }), `inside the canvas: ${show(Wd.sledShown)}`);
  assert.equal(w.lift_, 0, 'nothing to clear');
  w.setChrome(HUD, TABS);
  for (let f = 0; f < 60; f++) { w.update(1 / 30, 0); w.draw(); }
  assert.ok(w.lift_ > 0, 'lifted for the tab bar');
  V.restoreParty(g, { revive: true });
  for (let f = 0; f < 60; f++) { w.update(1 / 30, 0); w.draw(); }
  assert.equal(w.lift_, 0, 'back down once nobody rides the sled');
});

test('a dungeon walk with two KO\'d (towns raise them at the church on the way in): the sled stays inside the room\'s view', () => {
  const { g, w, Wd } = overworld(2, 0);
  for (const h of g.heroes) h.level = 40;
  let seen = 0, k = 0;
  for (; k < 12 && seen < 200; k++) {
    if (!Wd.enterInterior({ id: `2:${k}:${k * 5}:0`, kind: 'dungeon', name: 'X', region: 2, p: w.pos })) continue;
    for (let i = 0; i < 600 && Wd.inside; i++) {
      Wd.sledShown = null;
      w.update(1 / 20, 0); w.draw();
      const s = Wd.sledShown;
      if (!s) continue;
      seen++;
      assert.ok(inside(s, { top: HUD, bottom: H - TABS, left: 0, right: W }), `dungeon ${k} frame ${i}: ${show(s)}`);
    }
    Wd.inside = null;
  }
  assert.ok(seen > 50, `the sled was drawn in dungeons (${seen} frames)`);
});
