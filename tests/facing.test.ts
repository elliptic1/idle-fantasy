// The party always turns to face where it walks (Todd: "sometimes the whole party walks sideways and
// backwards to get somewhere instead of turning ... when something is really close to them").
// The overworld heroes are drawn from behind, so their facing is the chase camera's screen-up: the
// party must never step (walk cycle playing) in a direction far off screen-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { camAim, camRate, camStep, FACE_LEAD, walkGate, WALK_FULL, WALK_STOP, wrap } from '../src/bigworld/facing';
import { angle, cross, dot, norm, RADIUS, tangent, turn, walk, type V3 } from '../src/bigworld/sphere';

const DEG = Math.PI / 180;

test('facing: the camera aims at the intended heading only within FACE_LEAD of the walking direction', () => {
  assert.ok(Math.abs(camAim(0.1, 0.05) - 0.05) < 1e-9);                                  // a gentle curve: keep the intended heading
  assert.ok(Math.abs(camAim(Math.PI, 0) - (Math.PI - FACE_LEAD)) < 1e-9);   // a chest behind: swing round to it
  assert.ok(Math.abs(camAim(-100 * DEG, 0) - (-100 * DEG + FACE_LEAD)) < 1e-9);
  assert.ok(Math.abs(Math.abs(wrap(3 * Math.PI)) - Math.PI) < 1e-9 && Math.abs(wrap(-3 * Math.PI / 2) - Math.PI / 2) < 1e-9);
});

test('facing: small drifts ease as before (≤ 50°/s); a real turn is quick and never overshoots', () => {
  assert.ok(camRate(10 * DEG) <= 50 * DEG + 1e-9 && camRate(10 * DEG) > 0);
  assert.ok(camRate(180 * DEG) >= 250 * DEG, 'an about-face swings fast');
  for (const fps of [30, 60, 120]) {
    let err = Math.PI, t = 0;
    while (Math.abs(err) > WALK_STOP) { const s = camStep(err, 1 / fps); assert.ok(Math.abs(s) <= Math.abs(err)); err -= s; t += 1 / fps; }
    assert.ok(t < 0.8, `about-face to walking range in ${t.toFixed(2)} s at ${fps} fps`);
  }
  assert.equal(camStep(0.01, 1), 0.01, 'never past the target');
});

test('facing: full pace when facing the way, none when far off it (turn in place first)', () => {
  assert.equal(walkGate(0), 1);
  assert.equal(walkGate(WALK_FULL - 0.01), 1);
  assert.equal(walkGate(-WALK_STOP), 0);
  assert.equal(walkGate(Math.PI), 0, 'never walks backwards');
  assert.equal(walkGate(90 * DEG), 0, 'never walks sideways');
  const mid = walkGate((WALK_FULL + WALK_STOP) / 2);
  assert.ok(mid > 0.4 && mid < 0.6);
});

// ---- the real overworld ------------------------------------------------------------------------
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;
function makeWorld(seed = 4242) {
  const g = E.newGame(0, seed);
  g.level = 3;
  for (const h of g.heroes) h.level = 80;
  g.gear.forEach(r => { r.level = 160; r.tier = 6; });
  // The walk stays outdoors (what this test watches): every armory already visited and a town visit
  // just made, so no town calls the party in during the run. (Job milestones, 2026-12-10: Lv 80 heroes
  // now fight with every job ability and its attack bonus; on seed 4242 that changed the fights and the
  // party happened to drop into Windford for most of the run.)
  E.armoryState(g).visited = E.MAX_TIER;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  (w as unknown as { lastTownVisit: number }).lastTownVisit = 0;
  return { w, g, W: w as unknown as Record<string, any> };
}
const DT = 1 / 30;

/** Signed angle of the step p0 -> p1 from screen-up u at p0. */
function stepAngle(p0: V3, p1: V3, u: V3) {
  const d = tangent(p0, [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]), up = tangent(p0, u), r = norm(cross(up, p0));
  return Math.atan2(dot(d, r), dot(d, up));
}

/** Run frames; returns the worst angle of any step the party took off its screen-up, and steps taken. */
function watch(W: Record<string, any>, w: InstanceType<typeof World>, frames: number, steer = (_f: number) => 0, each?: (f: number) => void) {
  let worst = 0, steps = 0, walkedOff = 0;
  for (let f = 0; f < frames; f++) {
    each?.(f);
    const p0 = W.game.world.p as V3;
    w.update(DT, steer(f));
    const p1 = W.game.world.p as V3, u = W.camUp as V3 | null;
    if (W.battle) { W.battle.hp = Math.min(W.battle.hp, 1); continue; }
    if (W.revealing) w.skipReveal();
    if (!u || W.travel || W.inside || p0 === p1 || angle(p0, p1) * RADIUS < 1e-6) continue;
    if (angle(p0, p1) * RADIUS > 1) continue;   // a jump (warp, doorway, respawn), not a step
    steps++;
    const a = Math.abs(stepAngle(p0, p1, u));
    worst = Math.max(worst, a);
    if (a > WALK_FULL + 5 * DEG) walkedOff++;
    // The walk cycle plays exactly when the party steps (world.ts draw: still = !moving).
    assert.ok(W.moving, 'a step always plays the walk cycle, and only a step');
  }
  return { worst, steps, walkedOff };
}

test('overworld: the party never steps sideways or backwards across the screen (autopilot, chests, foes, steering)', () => {
  for (const seed of [4242, 77, 9001]) {
    const { w, W } = makeWorld(seed);
    const r = watch(W, w, 30 * 120, f => (f > 30 * 40 && f < 30 * 46 ? 1 : f > 30 * 70 && f < 30 * 73 ? -1 : 0));
    assert.ok(r.steps > 30 * 60, `the party walked (${r.steps} steps, seed ${seed})`);
    assert.ok(r.worst <= WALK_STOP + 1 * DEG, `worst step ${(r.worst / DEG).toFixed(1)}° off screen-up (seed ${seed})`);
    assert.ok(r.walkedOff / r.steps < 0.08, `mostly straight up the screen: ${r.walkedOff}/${r.steps} steps past ${WALK_FULL / DEG}° (seed ${seed})`);
  }
});

test('overworld: a chest right behind the party: it turns round first, then walks to it facing it', () => {
  const { w, W, g } = makeWorld();
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  for (let f = 0; f < 60; f++) w.update(DT, 0);   // settle: camera behind the party, walking
  const wd = g.world!;
  // Past seek.ts ARRIVE (3.5 tiles): nearer, the chest opens where it lies after STUCK seconds, no turn needed.
  // (Until 2026-12-11 the home guardian's lair sat on the world start, and its boss fight, which stops
  // the party, is what this test counted as "stopped to turn". The party turns in a tight arc instead:
  // never stepping more than WALK_STOP off screen-up, checked below.)
  const behind = walk(wd.p, turn(wd.p, wd.f, Math.PI), 6).p;
  W.treasure = { p: behind, tier: 1 };
  let opened = false, faced = false, walked = 0, prev = wd.p;
  const r = watch(W, w, 30 * 12, () => 0, () => {
    if (!W.treasure && !opened) opened = true;
    if (opened || faced) return;
    const l = W.local(W.treasure.p);
    if (l.fwd > 0 && Math.abs(l.side) < l.fwd * 0.5) faced = true;
    walked += angle(prev, W.game.world.p) * RADIUS; prev = W.game.world.p;
  });
  assert.ok(opened || !W.treasure, 'reached the chest');
  assert.ok(faced, 'turned to face the chest before reaching it');
  assert.ok(walked < 3.5, `turned round in a tight arc (${walked.toFixed(2)} tiles walked before facing it)`);
  assert.ok(r.worst <= WALK_STOP + 1 * DEG, `worst step ${(r.worst / DEG).toFixed(1)}° off screen-up`);
});

test('overworld: a warp lands facing the way on (no turn in place)', () => {
  const { w, W, g } = makeWorld();
  const wd = g.world!;
  const p = walk(wd.p, turn(wd.p, wd.f, 2), 30).p, f = turn(p, tangent(p, [0, 0, 1]), 1);
  w.jump(p, f);
  const u = W.camUp as V3;
  assert.ok(Math.abs(stepAngle(p, walk(p, wd.f, 0.1).p, u)) < 1e-6);
});
