// t395u: the party marker on the World Map follows the live party as it walks (gliding, not
// jumping) and holds still while the party fights; follow keeps it centred.
import { openGround } from './open-ground';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { centreGlobe, followGlobe, PartyMarker, projectGlobe, ZOOM_MAX, type GlobeView } from '../src/bigworld/mapview';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
// The sim plans long walks and builds charts for a few milliseconds of performance.now() a frame, so on a loaded
// machine the plan came later, the party walked elsewhere (into a town, where nothing attacks) and no fight
// started. A fake clock that ticks 0.02 ms per read makes those budgets fixed work (as steer-hold.test.ts).
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

test('Map marker: glides after the walking party, holds still in a fight', () => {
  const g = E.newGame(0, 4242);
  g.heroes.forEach(h => { h.level = 30; });
  openGround(g);   // away from the home town, whose walls no monster comes inside
  // Stay outdoors: no armory step calls the party into a town mid-test. (Until 2026-12-11 the
  // start-area guardian's boss fight held it at the start; that lair is now far from the start.)
  E.armoryState(g).visited = E.MAX_TIER;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e12; w.nextChest = 1e12; w.enemy = null; w.battle = null;
  w.lastTownVisit = 1e12;   // and no town visit on the way (as in facing.test.ts)
  w.update(1 / 30, 0);
  // Zoomed right in on the party, the way Todd looked.
  const view: GlobeView = { c: w.pos, u: [0, 0, 1], zoom: ZOOM_MAX };
  centreGlobe(view, w.pos);
  const marker = new PartyMarker();
  const tick = () => { w.update(1 / 30, 0); return projectGlobe(view, marker.step(w.pos as V3, 1 / 30))!; };
  const walk: { x: number; y: number }[] = [];
  for (let f = 0; f < 300; f++) { w.nextEnemy = 1e12; w.enemy = null; w.battle = null; w.treasure = null; w.folk.folk.clear(); walk.push(tick()); }   // plain walking: no chest or chat stops
  // Ten seconds of walking moves the marker many map pixels, a little every frame (no jumps).
  const moved = Math.hypot(walk[299].x - walk[0].x, walk[299].y - walk[0].y);
  assert.ok(moved > 10, `marker moved ${moved.toFixed(1)} px in 10 s`);
  let steps = 0, biggest = 0;
  for (let f = 1; f < walk.length; f++) {
    const d = Math.hypot(walk[f].x - walk[f - 1].x, walk[f].y - walk[f - 1].y);
    if (d > 1e-4) steps++;
    biggest = Math.max(biggest, d);
  }
  assert.ok(steps > 250, `moved on ${steps} of 299 frames`);
  assert.ok(biggest < 1, `largest step ${biggest.toFixed(2)} px`);
  // And it is where the party is (within the ease's lag).
  assert.ok(angle(marker.p!, w.pos) * RADIUS < 1, 'tracks the party');

  // A fight: let an enemy come, then the marker holds still while the battle lasts.
  w.nextEnemy = w.clock;
  // [level-gap] This Lv 30 party would swat the home lands' monsters in passing: make them stand and fight.
  // (Two minutes: on the way the party goes inside the Lone Willow, where nothing attacks, 2026-12-27.)
  for (let f = 0; f < 30 * 120 && !w.battle; f++) { if (w.enemy) w.enemy.swat = false; tick(); }
  assert.ok(w.battle, 'a fight started');
  for (let f = 0; f < 15; f++) tick();   // the ease settles (half a second)
  const at = tick();
  let drift = 0;
  for (let f = 0; f < 60 && w.battle; f++) { const p = tick(); drift = Math.max(drift, Math.hypot(p.x - at.x, p.y - at.y)); }
  assert.ok(drift < 0.05, `marker drifted ${drift.toFixed(3)} px during the fight`);
});

test('Map marker: a warp or respawn snaps instead of sliding across the globe', () => {
  const m = new PartyMarker();
  m.step([1, 0, 0], 1 / 60);
  const far: V3 = [0, 1, 0];
  assert.deepEqual(m.step(far, 1 / 60), far);
});

test('Map follow: the party stays at the centre as it walks, north kept as near up as it was', () => {
  const view: GlobeView = { c: [1, 0, 0], u: [0, 0, 1], zoom: 512 };
  for (let k = 1; k <= 50; k++) {
    const t = k * 1e-5;
    const p: V3 = [Math.cos(t), Math.sin(t), 0];
    followGlobe(view, p);
    const sp = projectGlobe(view, p)!;
    assert.ok(Math.abs(sp.x - 90) < 1e-6 && Math.abs(sp.y - 90) < 1e-6);
  }
  assert.ok(view.u[2] > 0.999, 'up still points north');
});
