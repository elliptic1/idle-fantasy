// GB-137: resting at a campfire zooms in on a little camp: the heroes walk to a ring round the fire
// and sit (side-on and face-on, never all backs), one toasts a marshmallow, tents stand behind.
// Presentation only: the rest itself (when it starts, how fast it heals) is untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

const noop = () => {};
const drawn = new Set<unknown>();
let m = [1, 0, 0, 1, 0, 0];
const stack: number[][] = [];
const mul = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const api: Record<string, unknown> = {
  canvas: { width: 360, height: 640 }, __base: 1,
  save: () => stack.push(m.slice()), restore: () => { m = stack.pop() ?? m; },
  translate: (x: number, y: number) => { m = mul(m, [1, 0, 0, 1, x, y]); },
  scale: (x: number, y: number) => { m = mul(m, [x, 0, 0, y, 0, 0]); },
  setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => { m = typeof a === 'number' ? [a, b, c, d, e, f] : [1, 0, 0, 1, 0, 0]; },
  resetTransform: () => { m = [1, 0, 0, 1, 0, 0]; },
  getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
  drawImage: (img: unknown) => { drawn.add(img); },
  createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }),
  measureText: () => ({ width: 10 }),
};
const fakeCtx: unknown = new Proxy(api, { get: (t, k: string) => k in t ? t[k] : noop, set: () => true });
const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
g0.document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => new Proxy({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: unknown) => { c.img = img; } }, { get: (t: any, k: string) => k in t ? t[k] : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1 }) : k === 'measureText' ? () => ({ width: 10 }) : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop }) }; return c; } };
(g0 as any).DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const { walkerSprites, heroDress } = await import('../src/art');
const { FACINGS } = await import('../src/walk-facing');
const { CampScene, SEATS, motionAt, toastColor, TOAST_TIME, tentCount } = await import('../src/camp-scene');
const { isPromoted } = await import('../src/jobs/state');
const signals = new Proxy({}, { get: () => noop }) as never;
const DT = 1 / 20;

function world(seed = 4242) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 30;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  // a quiet spot on the road: the new game's opening fight won, no more foes coming
  for (let k = 0; k < 4000 && (W.battle || k < 20); k++) { W.nextEnemy = 1e9; w.update(DT, 0); }
  W.enemy = null; W.nextEnemy = 1e9;
  return { g, w, W };
}
/** Run until the party rests (HP put low), returning frames taken. */
function startRest(g: E.Game, w: any) {
  w.enemy = null; w.nextEnemy = 1e9;
  w.opening = null; w.revealQueue = []; w.treasure = null;   // no chest reveal holding the party (no UI here)
  g.hp = 0.2;
  let n = 0;
  while (!w.resting_ && n < 40) { w.update(DT, 0); n++; }
  return n;
}
function finishRest(w: any) {
  let n = 0;
  while (w.resting_ && n < 2000) { w.update(DT, 0); n++; }
  return n;
}

test('resting at a camp starts the scene; it zooms in, then back out when the rest ends', () => {
  const { g, w } = world();
  for (let k = 0; k < 10; k++) w.update(DT, 0);
  assert.equal(w.camp_.shown, false, 'no scene before a rest');
  startRest(g, w);
  w.update(DT, 0);
  assert.equal(w.camp_.on, true, 'the rest starts the scene');
  for (let k = 0; k < 30; k++) w.update(DT, 0);
  assert.equal(w.camp_.k, 1, 'zoomed in');
  finishRest(w);
  w.update(DT, 0);
  assert.equal(w.camp_.on, false, 'the rest is over: getting up');
  for (let k = 0; k < 30; k++) w.update(DT, 0);
  assert.equal(w.camp_.shown, false, 'zoomed back out');
});

test('the rest heals exactly as before (presentation only)', () => {
  const a = world(), b = world();
  startRest(a.g, a.w);
  const withScene = finishRest(a.w);
  startRest(b.g, b.w);
  b.w.camp_.abort();   // the same rest with the scene switched off
  const without = finishRest(b.w);
  assert.equal(b.w.camp_.shown, false);
  assert.equal(withScene, without, `the rest takes ${withScene} frames either way`);
  assert.ok(Math.abs(a.g.hp! - b.g.hp!) < 1e-9);
});

test('seated round the fire: side-on and face-on sprites from the real draw, never only backs', () => {
  const { g, w } = world();
  startRest(g, w);
  // sprite sets looked up after each draw (the sprite cache is capped, so canvases can be rebuilt)
  const setsNow = () => g.heroes.map((h, i) => {
    const dress = heroDress(g, i), adult = isPromoted(g, i);
    // only the views that matter (the cache is capped): the seat's facing and the back view, at the stage raster (hero scale 1.5 on the 2x canvas)
    return Object.fromEntries(FACINGS.filter(f => f === SEATS[i].face || f === 'up').map(f => [f, new Set(walkerSprites(h.job, f, 3, dress, adult).camp.map(s => s.c))]));
  });
  const seen = g.heroes.map(() => new Set<string>());
  for (let k = 0; k < 120; k++) {
    w.update(DT, 0);
    if (k < 40) continue;   // walked in and sat down
    drawn.clear();
    w.draw();
    const sets = setsNow();
    for (let i = 0; i < 4; i++) for (const f of Object.keys(sets[i])) if ([...sets[i][f]].some(c => drawn.has(c))) seen[i].add(f);
  }
  for (let i = 0; i < 4; i++) {
    assert.ok(seen[i].has(SEATS[i].face), `hero ${i} sits facing ${SEATS[i].face} (${[...seen[i]]})`);
    assert.ok(!seen[i].has('up'), `hero ${i} never sits with its back to us`);
  }
  const faces = new Set(seen.flatMap(s => [...s]));
  assert.ok(faces.has('down') && (faces.has('left') || faces.has('right')), 'front and side facings in the ring');
  // every seat faces inward, toward the fire
  for (const s of SEATS) {
    if (s.face === 'right') assert.ok(s.x < 0); else if (s.face === 'left') assert.ok(s.x > 0); else assert.ok(s.face === 'down' && s.y < 0);
  }
});

test('the marshmallow holder is picked each rest and varies; it toasts white to brown', () => {
  const { g, w } = world();
  const holders = new Set<number>();
  for (let r = 0; r < 8; r++) {
    startRest(g, w);
    w.update(DT, 0);
    holders.add(w.camp_.holder);
    finishRest(w);
    for (let k = 0; k < 30; k++) w.update(DT, 0);
  }
  assert.ok(holders.size >= 2, `holders over 8 rests: ${[...holders]}`);
  // a fresh scene object: many rests cover all four heroes
  const sc = new CampScene(), all = new Set<number>();
  for (let r = 0; r < 40; r++) { sc.update(DT, true, true, 99); all.add(sc.holder); sc.update(DT, false, true, 99); for (let k = 0; k < 30; k++) sc.update(DT, false, true, 99); }
  assert.equal(all.size, 4);
  assert.equal(toastColor(0), 'rgb(255,250,240)');
  assert.notEqual(toastColor(TOAST_TIME / 2), toastColor(0));
  assert.equal(toastColor(TOAST_TIME), 'rgb(150,88,40)');
  // idle motions: warming, nods and yawns all turn up, differently per hero
  const ms = new Set<string>(), per = new Set<string>();
  for (let i = 0; i < 4; i++) { let seq = ''; for (let t = 0; t < 20; t += 0.2) { const m = motionAt(1234, i, t); ms.add(m); seq += m[0]; } per.add(seq); }
  assert.deepEqual([...ms].sort(), ['nod', 'sit', 'warm', 'yawn']);
  assert.equal(per.size, 4);
  assert.equal(tentCount(4), 4); assert.equal(tentCount(2), 2); assert.equal(tentCount(9), 4);
});

test('a tap skips the scene (the rest goes on); an offline / skipped rest never shows it', () => {
  const { g, w, W } = world();
  startRest(g, w);
  for (let k = 0; k < 20; k++) w.update(DT, 0);
  assert.ok(w.camp_.on);
  assert.equal(w.tap(90, 160), true, 'the tap is taken by the scene');
  for (let k = 0; k < 30; k++) w.update(DT, 0);
  assert.equal(w.resting_, true, 'still resting');
  assert.equal(w.camp_.shown, false, 'zoomed out and stays out');
  finishRest(w);
  // offline catch-up / time skip: main.ts calls resync() after the save moved on
  startRest(g, w);
  w.update(DT, 0);
  W.resync();
  assert.equal(w.camp_.shown, false, 'no cutscene after a catch-up');
  for (let k = 0; k < 40; k++) w.update(DT, 0);
  assert.equal(w.camp_.shown, false, 'and it does not come back for that rest');
  finishRest(w);
  // a rest that is over before a frame shows anything never starts one
  const sc = new CampScene();
  sc.update(5, false, true, 1);
  assert.equal(sc.shown, false);
});

// Todd 2026-12-11: no campfire aloft (the airship) or afloat (the canoe, the ship). A rest that falls due
// there waits for land; one under way when the party boards stops, and the party rests ashore if still worn.
test('no campfire in the airship: the rest waits for the landing', async () => {
  const { tangent, walk } = await import('../src/bigworld/sphere');
  const { g, w } = world();
  const W = w as unknown as Record<string, any>;
  const far = walk(g.world!.p, g.world!.f, 5000).p;
  g.world!.vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
  W.flight = { to: far, name: 'Far', phase: 1, alt: 1, land: far, route: [far], checked: true };
  W.enemy = null; W.nextEnemy = 1e9; W.opening = null; W.revealQueue = []; W.treasure = null;
  g.hp = 0.2;
  for (let k = 0; k < 200; k++) {
    w.update(DT, 0);
    assert.equal(w.resting_, false, 'never resting while airborne');
    assert.equal(w.camp_.shown, false, 'no campfire scene while airborne');
  }
  // Set down: the rest it was owed starts on the ground (and the scene with it).
  W.flight = null; g.world!.flight = undefined; g.world!.airship = { p: g.world!.p };
  g.hp = 0.2;
  let n = 0;
  while (!w.resting_ && n < 40) { w.update(DT, 0); n++; }
  assert.equal(w.resting_, true, 'rests once landed');
  w.update(DT, 0);
  assert.equal(w.camp_.on, true);
  void tangent;
});

test('no campfire aboard the canoe or ship: a rest under way stops, and is made ashore', async () => {
  const { WaterKind } = await import('../src/bigworld/water');
  const { walk } = await import('../src/bigworld/sphere');
  const { g, w } = world();
  const W = w as unknown as Record<string, any>;
  startRest(g, w);
  assert.equal(w.resting_, true, 'resting on land');
  g.world!.vehicles = { m: 1, canoe: 1, ship: 1 };
  W.kindAt = () => WaterKind.Ocean;   // out on the open sea
  // [ports] Aboard the ship means a voyage under way (it is boarded only where it is docked).
  const far = walk(g.world!.p, g.world!.f, 5000).p;
  g.world!.voyage = { from: { h: 'test', p: g.world!.p }, to: { h: 'test2', p: far }, name: 'Testport', route: [far] };
  g.hp = 0.2;
  for (let k = 0; k < 200; k++) {
    w.update(DT, 0);
    assert.equal(W.boat, true, 'aboard the ship');
    assert.equal(w.resting_, false, 'never resting aboard');
  }
  for (let k = 0; k < 40; k++) w.update(DT, 0);
  assert.equal(w.camp_.shown, false, 'the campfire scene is gone at sea');
  // Ashore again, still worn: the rest is made on land.
  delete W.kindAt;
  g.world!.voyage = undefined;
  g.hp = 0.2;
  let n = 0;
  while (!w.resting_ && n < 60) { w.update(DT, 0); n++; }
  assert.equal(W.boat, false, 'ashore');
  assert.equal(w.resting_, true, 'rests once ashore');
});

// Todd 2026-12-12: during a campfire rest the background sometimes spun while the camp stayed fixed on
// screen. The party kept being steered at a standstill (autopilot toward its intended circle, a drag),
// and the chase camera followed; the camp is drawn in screen space. Now both hold for the whole scene.
test("the camera and heading hold still for the whole campfire scene, even when steered", async () => {
  const { turn, cross, norm } = await import("../src/bigworld/sphere");
  const ang = (a: readonly number[], b: readonly number[]) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;
  for (const seed of [4242, 99]) {
    const { g, w, W } = world(seed);
    for (let k = 0; k < 200; k++) w.update(DT, 0);
    startRest(g, w);
    // No chest to walk to after the rest (a chest at a place straight ahead holds the heading: chestSites.ts).
    W.treasure = null; W.nextChest = 1e9;
    // the intended circle well off the heading, as after a detour or avoiding danger
    const nf = turn(g.world!.p, g.world!.f, 1.2);
    W.pole = norm(cross(g.world!.p, nf)); g.world!.pole = W.pole;
    w.update(DT, 0); w.draw();
    assert.ok(w.camp_.shown, "the scene is showing");
    const u0 = [...w.viewUp], f0 = [...g.world!.f];
    let maxCam = 0, maxHead = 0, frames = 0;
    for (let k = 0; k < 600; k++) {
      w.update(DT, k > 40 && k < 80 ? 1 : 0); w.draw();   // a drag partway through the rest
      if (!w.camp_.shown) break;
      frames++;
      maxCam = Math.max(maxCam, ang(u0, w.viewUp));
      maxHead = Math.max(maxHead, ang(f0, g.world!.f));
    }
    assert.ok(frames > 60, `the scene lasted ${frames} frames`);
    assert.ok(maxCam < 0.01, `seed ${seed}: the camera turned ${maxCam.toFixed(2)} deg during the camp scene`);
    assert.ok(maxHead < 0.01, `seed ${seed}: the heading turned ${maxHead.toFixed(2)} deg during the camp scene`);
    // once the scene is gone the camera follows the party again
    for (let k = 0; k < 100; k++) { w.update(DT, 0); w.draw(); }
    assert.ok(ang(u0, w.viewUp) > 1, `seed ${seed}: the camera picks the party up again after the scene`);
  }
});
