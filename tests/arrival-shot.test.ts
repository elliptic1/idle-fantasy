// Todd 2026-12-26: "a little more ceremony when they visit a landmark. So they spend a little more time there
// and the camera can have a look at it." The arrival's camera shot (bigworld/arrival.ts) in the real World: the
// whole landmark in view under the card, no jumps (tapped away or not), and the party itself never moved by it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openAir as open, SEED, tiles } from './air-landmark-scene';
import * as E from '../src/economy';
import { Arrival, ARRIVAL_SECS, BACK_SECS, clearSweep, FIGHT_SECS, FRAME_TOP, framed, ORBIT, partyInView, PITCHES, shotCam, sizeOf, SKIP_SECS, spriteSize, TURN_SECS, type Shot } from '../src/bigworld/arrival';
import { CHUNK, landmarkOfChunk, landmarkStructsOfChunk, type Poi } from '../src/bigworld/gen';
import { landmarkSpec } from '../src/bigworld/landmarks';
import { homeOf } from '../src/bigworld/places';
import { angle, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { peekStructure } from '../src/bigworld/structures';
import { VW } from '../src/bigworld/view3d';
const { World } = await import('../src/world');

const DT = 1 / 30, spec = landmarkSpec(1, 'x', 'The Sky Arch', 0);
const home = tileOf(homeOf(SEED).p);
const structs = (() => {
  const out: NonNullable<ReturnType<typeof peekStructure>>[] = [];
  for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
    const cx = Math.floor(home.i / CHUNK) + dx, cy = Math.floor(home.j / CHUNK) + dy, q = landmarkOfChunk(SEED, home.face, cx, cy);
    if (!q) continue;
    landmarkStructsOfChunk(SEED, home.face, cx, cy);
    const s = peekStructure(SEED, q.id);
    if (s) out.push(s);
  }
  return out;
})();

test('the whole of every landmark is in view: its top under the title card, its width on screen', () => {
  assert.ok(structs.length >= 15, `${structs.length} landmarks`);
  const tops = structs.map(s => s.top);
  assert.ok(Math.max(...tops) > 2 * Math.min(...tops), 'of varied size');
  for (const s of structs) for (const pitch of PITCHES) {
    const z = sizeOf(s), cam = shotCam(z, pitch), f = framed(cam, z);
    assert.ok(f.top >= FRAME_TOP - 0.5, `${s.name} at ${pitch}: top at row ${f.top.toFixed(0)}`);
    assert.ok(f.half <= VW / 2, `${s.name} at ${pitch}: ${f.half.toFixed(0)} px to a side`);
    // And not lost in the middle of an empty view: one of the two limits is (nearly) reached.
    assert.ok(f.top < FRAME_TOP + 12 || f.half > VW / 2 - 14 || cam.f / cam.dp > 13.9, `${s.name} at ${pitch}: too small in view`);
  }
  // A small one is looked at from closer by than a tall one.
  const px = (top: number) => { const c = shotCam(spriteSize(top)); return c.f / c.dp; };
  assert.ok(px(4) > px(12) && px(12) > px(30));
});

test('hills in the way: it looks only from where the landmark shows', () => {
  assert.deepEqual(clearSweep(() => true), [-ORBIT, ORBIT]);
  const [lo, hi] = clearSweep(a => a > 0.1);
  assert.ok(lo > 0.1 && hi === ORBIT);
  assert.deepEqual(clearSweep(() => false), [0, 0]);
});

const shot = (turnBy: number): Shot => { const size = sizeOf(structs[0]); return { size, cam: shotCam(size), turn: turnBy, first: 0.6, second: -0.6, from: size.R + 1.5 }; };
/** Run a moment (tapped at `tap`), checking each frame against the last. */
function smoothRun(turnBy: number, tap = Infinity) {
  const a = new Arrival('x', spec, '', shot(turnBy)), dt = 1 / 60;
  let last = a.pose, n = 0;
  assert.deepEqual([last.w, last.round, last.yaw], [0, 0, 0], 'starts at the chase view');
  while (!a.done) {
    if (a.t >= tap) a.skip();
    a.step(dt);
    const p = a.pose;
    assert.ok(Math.abs(p.w - last.w) < 0.05, `w ${last.w} -> ${p.w} at ${a.t}`);
    assert.ok(Math.abs(p.round - last.round) < 0.05, `round ${last.round} -> ${p.round} at ${a.t}`);
    assert.ok(Math.abs(p.yaw - last.yaw) < 0.13, `yaw ${last.yaw} -> ${p.yaw} at ${a.t}`);
    assert.ok(Math.abs(p.dist - last.dist) < 0.2, `dist ${last.dist} -> ${p.dist} at ${a.t}`);
    last = p; n++;
  }
  assert.ok(Math.abs(last.w) + Math.abs(last.round) + Math.abs(last.yaw) < 1e-6, 'ends at the chase view');
  return n * dt;
}

test('the camera never jumps: the whole look round it, and a tap at any time', () => {
  for (const by of [0, 1.2, -3.1]) {
    assert.ok(Math.abs(smoothRun(by) - ARRIVAL_SECS) < 0.05);
    for (const tap of [0.05, 0.6, 1.4, 3, 4.5, 7.2, 10, 10.5, 11.5]) {
      const secs = smoothRun(by, tap);
      assert.ok(secs <= Math.min(ARRIVAL_SECS, tap + SKIP_SECS) + 0.06 || tap > ARRIVAL_SECS - BACK_SECS, `tapped at ${tap}: ${secs}`);
    }
  }
  const f = new Arrival('x', spec, '', shot(1));
  f.step(5); f.skip(FIGHT_SECS);
  assert.ok(f.left <= FIGHT_SECS + 1e-9 && f.leaving, 'a fight has the camera back in no time');
  // It sees both sides, and the card waits for the camera to have turned.
  const a = new Arrival('x', spec, '', shot(1));
  let lo = 0, hi = 0, first = 0;
  while (!a.done) { a.step(DT); lo = Math.min(lo, a.pose.round); hi = Math.max(hi, a.pose.round); if (!first && a.card > 0.05) first = a.t; }
  assert.ok(hi > 0.59 && lo < -0.59, `${lo}..${hi}`);
  assert.ok(first > TURN_SECS, `card at ${first}`);
});

/** A party walked up to q from bearing `a`, the camera turned `view` off it, just as the moment begins. */
function arriveAt(q: Poi, a: number, view: number, peaceful = false, steer = 0, look = 0) {
  const g = E.newGame(0, SEED), toasts: string[] = [];
  if (peaceful) (g as { peacefulView?: boolean }).peacefulView = true;
  const stub = (document.createElement('canvas') as HTMLCanvasElement).getContext('2d');
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : () => {} }) as never);
  const W = w as unknown as Record<string, any>, R = peekStructure(SEED, q.id)!.R;
  const p = walk(q.p, turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), a), R + 1.3).p, to: V3 = [q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]];
  w.jump(p, turn(p, tangent(p, to), view));
  W.battle = null; W.enemy = null; W.treasure = null; W.nextEnemy = W.nextChest = 1e9;
  if (look) { w.lookPress(); w.lookDrag(look, 0); for (let i = 0; i < 20; i++) W.stepLook(DT); assert.ok(Math.abs(W.look.yaw) > 1, 'looking around'); }
  for (let i = 0; i < 60 && !W.arrival; i++) { W.pauseUntil = W.clock + 0.2; w.update(DT, steer); }
  assert.ok(W.arrival, `the moment starts at ${q.name}`);
  return { w, W, g, p };
}

test('in the World: the party stays where it is, the heroes stand clear of the landmark, nothing starts a fight', () => {
  for (const [k, q] of (open as unknown as Poi[]).slice(0, 3).entries()) {
    const { w, W, g } = arriveAt(q, k * 2, [0, 1.5, 3][k]), R = peekStructure(SEED, q.id)!.R;
    const p0 = g.world!.p, f0 = g.world!.f, spots = W.arrivalSite.spots as (V3 | null)[];
    assert.ok(W.arrival.shot, 'with a camera shot');
    assert.ok(spots.filter(Boolean).length >= 3, `${q.name}: spots for the party`);
    for (const s of spots) if (s) { assert.ok(tiles(s, q.p) > R + 1, `${q.name}: outside its solid foot`); assert.ok(!W.chart.blocked(s)); }
    W.nextEnemy = 0;   // due now: it waits
    const s = W.arrival.shot, ring = peekStructure(SEED, q.id)!.R + 2.4;
    assert.ok(s.first !== s.second && [s.first, s.second].every((a: number) => partyInView(s.cam, ring, a)), 'the heroes stay in view at both ends');
    let n = 0, cam = W.camera, seen = W.viewP as V3 | null;
    while (W.arrival && n++ < 600) {
      w.update(DT, 0);
      if (!W.arrival) break;   // over: it walks on in the same step
      w.draw();
      assert.deepEqual(g.world!.p, p0, 'the party has not moved');
      assert.ok(angle(g.world!.f, f0) < 1e-6, 'nor turned');
      assert.ok(!W.enemy && !W.battle, 'and nothing has come up');
      const c = W.camera;
      assert.ok(Math.abs(c.f / c.dp / (cam.f / cam.dp) - 1) < 0.12, 'the zoom is even');
      if (seen) assert.ok(tiles(seen, W.viewP) < 1.5, `the view glides (${tiles(seen, W.viewP).toFixed(2)} tiles)`);
      cam = c; seen = W.viewP;
    }
    assert.ok(Math.abs(n * DT - ARRIVAL_SECS) < 0.2, `${n * DT} s`);
    assert.ok(tiles(W.viewP, p0) < 0.05, 'the view is back on the party');
  }
});

test('a tap sends the camera back early; Peaceful View keeps its own camera and the short stop', () => {
  const q = open[0] as unknown as Poi, a = arriveAt(q, 0, 1);
  for (let i = 0; i < 120; i++) { a.w.update(DT, 0); a.w.draw(); }
  assert.ok(a.w.tap(90, 200) && a.W.arrival.leaving);
  let n = 0;
  while (a.W.arrival && n++ < 600) a.w.update(DT, 0);
  assert.ok(n * DT < SKIP_SECS + 0.1, `${n * DT} s`);
  const b = arriveAt(q, 0, 1, true), before = b.W.camera;
  assert.equal(b.W.arrival.shot, null);
  for (let i = 0; i < 60; i++) { b.w.update(DT, 0); b.w.draw(); }
  assert.deepEqual(b.W.camera, before);
  assert.ok(tiles(b.W.viewP, b.g.world!.p) < 1e-6);
});

test('steering up to a landmark with the finger still down: it plays; only a new drag sends the camera back', () => {
  const q = open[0] as unknown as Poi, a = arriveAt(q, 0, 1, false, 0.5);
  const p0 = a.g.world!.p;
  let card = 0;
  for (let i = 0; i < 120; i++) { a.w.update(DT, 0.5); card = Math.max(card, a.W.arrival?.card ?? 0); }
  assert.ok(card > 0.9 && !a.W.arrival.leaving, 'the card shows, the look goes on');
  assert.deepEqual(a.g.world!.p, p0, 'the party stands');
  a.w.update(DT, 0);
  a.w.update(DT, 0.5);
  assert.ok(a.W.arrival.leaving, 'a new drag: away');
});

test('cut short by a fight or a trip, the stop ends with it', () => {
  const q = open[0] as unknown as Poi, a = arriveAt(q, 0, 1);
  for (let i = 0; i < 60; i++) a.w.update(DT, 0);
  a.W.arrival.skip(FIGHT_SECS);
  for (let i = 0; i < 30; i++) a.w.update(DT, 0);
  assert.ok(!a.W.arrival && a.W.pauseUntil <= a.W.clock, 'after a quick way back');
  const b = arriveAt(q, 0, 1), far = walk(q.p, tangent(q.p, [0.3, 0.2, 0.9]), 60).p;
  b.w.update(DT, 0);
  b.w.jump(far, tangent(far, [0.3, 0.2, 0.9]));
  b.w.update(DT, 0);
  assert.ok(!b.W.arrival && b.W.pauseUntil <= b.W.clock, 'carried off');
});

test('found while looking around (lookaround.ts): the camera and the heroes\' spots are planned from the chase view it swings back to', () => {
  const q = open[0] as unknown as Poi, plain = arriveAt(q, 0, 0.4).W, looked = arriveAt(q, 0, 0.4, false, 0, 200).W;
  for (const k of ['turn', 'first', 'second'] as const) assert.ok(Math.abs(looked.arrival.shot[k] - plain.arrival.shot[k]) < 1e-6, `${k}: ${looked.arrival.shot[k]}, not ${plain.arrival.shot[k]}`);
  assert.deepEqual(looked.arrivalSite.spots, plain.arrivalSite.spots);
});
