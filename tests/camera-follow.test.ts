// Interior camera and party spacing (Todd, t278u / t279u): the dungeon camera jittered in doorways
// and halls, and heroes visibly dodged each other while walking. Deterministic checks on the pure
// follow (camfollow.ts) and on real dungeon walks (squad.ts), plus the overworld drift spacing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEAD_ZONE, followAt, followStep } from '../src/bigworld/camfollow';
import { generateFloor, planInterior, type Floor } from '../src/bigworld/interior';
import { Drift, SEP_REST, Squad } from '../src/bigworld/squad';

test('follow: frame-rate independent and never overshoots a step', () => {
  const at = (fps: number) => {
    const f = followAt(0, 0);
    let max = 0;
    for (let k = 0; k < fps; k++) { followStep(f, 4, -2, 1 / fps); max = Math.max(max, f.x); }
    return { f, max };
  };
  const a = at(30), b = at(60), c = at(120);
  assert.ok(Math.abs(a.f.x - c.f.x) < 0.02 && Math.abs(b.f.x - c.f.x) < 0.01, `${a.f.x} ${b.f.x} ${c.f.x}`);
  assert.ok(Math.abs(a.f.y - c.f.y) < 0.02);
  for (const r of [a, b, c]) assert.ok(r.max <= 4 - DEAD_ZONE + 1e-9, 'critically damped: no overshoot past the anchor');
  assert.ok(c.f.x > 4 - DEAD_ZONE - 0.1, 'caught up within a second');
});

test('follow: per-step wobble inside the dead zone never moves the camera', () => {
  const f = followAt(5, 5);
  for (let k = 0; k < 600; k++) followStep(f, 5 + 0.3 * Math.sin(k * 1.7), 5 + 0.3 * Math.cos(k * 2.3), 1 / 60);
  assert.equal(f.x, 5); assert.equal(f.y, 5);
});

const floors: Floor[] = [];
for (let k = 0; k < 12; k++) {
  const plan = planInterior(500 + k, { id: `2:${k}:${k * 5}:0`, kind: 'dungeon', name: 'X', region: 2 }, k % 11, k % 10)!;
  floors.push(generateFloor(plan, 0));
}

/** Count per-axis direction reversals of a path (the visible "jitter"). */
function reversals(path: number[][]) {
  let r = 0;
  for (const ax of [0, 1]) {
    let last = 0;
    for (let i = 1; i < path.length; i++) {
      const v = path[i][ax] - path[i - 1][ax];
      if (Math.abs(v) < 2e-4) continue;
      const s = Math.sign(v);
      if (last && s !== last) r++;
      last = s;
    }
  }
  return r;
}

test('dungeon walks: the camera follows the squad smoothly (few reversals, small acceleration)', () => {
  const DT = 1 / 60;
  let rawRev = 0, camRev = 0, accel = 0;
  for (const [k, f] of floors.entries()) {
    const sq = new Squad(f, f.start, 77 + k);
    sq.setGoal(f, f.down ?? f.boss!, 0);
    const mid = () => [sq.w.reduce((a, h) => a + h.x, 0) / 4, sq.w.reduce((a, h) => a + h.y, 0) / 4];
    const [x0, y0] = mid();
    const cam = followAt(x0, y0);
    const raw: number[][] = [], cs: number[][] = [];
    for (let t = 0; t < 20; t += DT) {
      sq.step(f, DT, 3.2);   // the party moves first, then the camera (same frame, as in world.ts)
      const [x, y] = mid();
      followStep(cam, x, y, DT);
      raw.push([x, y]); cs.push([cam.x, cam.y]);
    }
    rawRev += reversals(raw); camRev += reversals(cs);
    for (let i = 2; i < cs.length; i++) accel = Math.max(accel, Math.hypot(cs[i][0] - 2 * cs[i - 1][0] + cs[i - 2][0], cs[i][1] - 2 * cs[i - 1][1] + cs[i - 2][1]));
  }
  assert.ok(camRev * 8 < rawRev, `camera reversals ${camRev} vs squad centre ${rawRev}`);
  // 12 px tiles at 1.5x zoom: under ~0.1 screen px of velocity change per frame.
  assert.ok(accel < 0.005, `max camera acceleration ${accel} tiles/frame^2`);
});

test('dungeon walks: heroes pass beside each other instead of stopping to give way, and never stack at rest', () => {
  const DT = 1 / 60;
  let walking = 0, stalled = 0, minStill = Infinity;
  for (const [k, f] of floors.entries()) {
    const sq = new Squad(f, f.start, 77 + k);
    sq.setGoal(f, f.down ?? f.boss!, 0);
    const still = [0, 0, 0, 0];
    let done = false;
    for (let t = 0; t < 30; t += DT) {
      if (sq.step(f, DT, 3.2) >= 0) done = true;
      if (!done) { walking += 4; stalled += sq.w.filter(h => !h.moving && h.pause <= 0).length; }
      sq.w.forEach((h, i) => { still[i] = h.moving ? 0 : still[i] + DT; });
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (still[i] > 0.5 && still[j] > 0.5) minStill = Math.min(minStill, Math.hypot(sq.w[i].x - sq.w[j].x, sq.w[i].y - sq.w[j].y));
    }
  }
  assert.ok(stalled / walking < 0.05, `heroes stood waiting ${(100 * stalled / walking).toFixed(1)}% of the walk (was ~37% with hard give-way)`);
  assert.ok(minStill >= 0.35, `two heroes at rest ${minStill.toFixed(2)} tiles apart`);
});

test('overworld drift: loose while walking, full spacing once the party stops (eased, no pop)', () => {
  const d = new Drift(5);
  const slots = () => [-0.75, -0.25, 0.25, 0.75].map(s => ({ lat: s, fwd: 0 }));   // a tight pass, 0.5 apart
  let walkMin = Infinity, maxJump = 0, prev: { lat: number; fwd: number }[] | null = null;
  for (let k = 0; k < 300; k++) {
    const sp = d.apply(slots(), 1 / 60, true, 0);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) walkMin = Math.min(walkMin, Math.hypot(sp[i].lat - sp[j].lat, sp[i].fwd - sp[j].fwd));
  }
  assert.ok(walkMin < 0.6, `walking heroes may pass close (${walkMin.toFixed(2)})`);
  let restMin = Infinity;
  for (let k = 0; k < 400; k++) {
    const sp = d.apply(slots(), 1 / 60, false, 0);
    if (prev) sp.forEach((s, i) => { maxJump = Math.max(maxJump, Math.hypot(s.lat - prev![i].lat, s.fwd - prev![i].fwd)); });
    prev = sp.map(s => ({ ...s }));
    if (k > 300) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) restMin = Math.min(restMin, Math.hypot(sp[i].lat - sp[j].lat, sp[i].fwd - sp[j].fwd));
  }
  assert.ok(restMin >= SEP_REST * 0.9, `at rest ${restMin.toFixed(2)} apart (a squeezed pass relaxes to ~0.9 tiles)`);
  assert.ok(maxJump < 0.05, `stopping eases the spacing in (max ${maxJump.toFixed(3)} tiles per frame)`);
});
