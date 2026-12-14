// Loose chase camera (loosecam.ts, Todd 2026-12-12): glances barely move the camera; a heading kept for
// a second or so and it sweeps round behind the party, capped in speed and acceleration, never a whip,
// never the long way round, the same at any frame rate. And the heroes show their back, side or front by
// how the party's body sits from the camera (facing.ts spriteFacing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCEL, CONF, DEAD, MAX_RATE, looseCam, looseReset, looseStep, looseWatch, TAU } from '../src/bigworld/loosecam';
import { FACE_HYST, spriteFacing, wrap } from '../src/bigworld/facing';

const DEG = Math.PI / 180;

/**
 * Drive the camera against a party heading given in WORLD terms (rad, from the camera's start) for
 * `secs` at `fps`: the controller sees it relative to where the camera points now. Returns samples.
 */
function drive(heading: (t: number) => number, secs: number, fps = 60, steer = false) {
  const c = looseCam(), dt = 1 / fps;
  let cam = 0, v = 0;
  const out: { t: number; cam: number; v: number; acc: number; head: number }[] = [];
  for (let f = 1; f <= secs * fps; f++) {
    const t = f * dt, h = heading(t);
    const step = looseStep(c, wrap(h - cam), dt, steer);
    cam += step;
    const nv = step / dt;
    out.push({ t, cam, v: nv, acc: (nv - v) / dt, head: h });
    v = nv;
  }
  return out;
}
const hold = (list: [number, number][]) => (t: number) => { let at = 0; for (const [d, a] of list) { at += d; if (t < at) return a * DEG; } return list[list.length - 1][1] * DEG; };

test('loose camera: tuning stays in the comfortable band', () => {
  assert.ok(TAU >= 0.8 && TAU <= 1.6, 'a new heading must persist about a second before the sweep');
  assert.ok(DEAD >= 45 * DEG && DEAD <= 60 * DEG, 'dead zone about ±45-60°');
  assert.ok(MAX_RATE <= 90 * DEG, 'sweeps at most 90°/s');
  assert.ok(CONF > 0 && CONF < 1);
});

test('loose camera: glancing back and forth barely moves it', () => {
  // ±90°, 150°, -120° ... each held ~0.5 s, then straight on again.
  const r = drive(hold([[0.5, 90], [0.5, -80], [0.4, 150], [0.5, -45], [0.5, 70], [0.4, -120], [0.5, 40], [0.5, -90], [4, 0]]), 8);
  const span = Math.max(...r.map(x => x.cam)) - Math.min(...r.map(x => x.cam));
  assert.ok(span < 15 * DEG, `camera moved ${(span / DEG).toFixed(1)}° during the glances`);
  assert.ok(Math.abs(r[r.length - 1].cam) < 3 * DEG, 'and settles back behind the party');
});

test('loose camera: a single short glance (0.6 s, 90°) does not start a sweep', () => {
  const r = drive(hold([[0.6, 90], [3, 0]]), 3.6);
  assert.ok(Math.max(...r.map(x => Math.abs(x.cam))) < 8 * DEG);
});

test('loose camera: a 90° turn held sweeps round after about a second, smoothly, at a capped speed', () => {
  const r = drive(hold([[6, 90]]), 6);
  const start = r.find(x => Math.abs(x.cam) > 10 * DEG)!;
  assert.ok(start.t > 0.8 && start.t < 1.8, `sweep under way at ${start.t.toFixed(2)} s`);
  assert.ok(Math.abs(r[r.length - 1].cam - 90 * DEG) < 2 * DEG, `ends behind the party (${(r[r.length - 1].cam / DEG).toFixed(1)}°)`);
  for (const x of r) {
    assert.ok(Math.abs(x.v) <= MAX_RATE + 1e-6, `speed ${(x.v / DEG).toFixed(1)}°/s`);
    assert.ok(Math.abs(x.acc) <= ACCEL * 1.001 + 1e-6, `acceleration ${(x.acc / DEG).toFixed(0)}°/s² at ${x.t.toFixed(2)} s`);
    assert.ok(x.cam <= 90 * DEG + 1e-6, 'never overshoots');
  }
});

test('loose camera: an about-face (180°) is a sweep of a couple of seconds, never a whip', () => {
  for (const sign of [1, -1]) {
    const r = drive(hold([[9, 180 * sign - sign * 1e-3]]), 9);
    const end = r[r.length - 1].cam;
    assert.ok(Math.abs(Math.abs(end) - Math.PI) < 3 * DEG, `ends behind (${(end / DEG).toFixed(1)}°)`);
    const t0 = r.find(x => Math.abs(x.cam) > 5 * DEG)!.t, t1 = r.find(x => Math.abs(x.cam) > 175 * DEG)!.t;
    assert.ok(t1 - t0 >= 2, `180° took ${(t1 - t0).toFixed(2)} s`);
    assert.ok(Math.max(...r.map(x => Math.abs(x.v))) <= MAX_RATE + 1e-6);
    // One direction only: no reversal mid-sweep.
    assert.ok(r.every(x => x.v * sign >= -1e-9), 'turns one way only');
  }
});

test('loose camera: wrap-around: a target hovering at ±180° never makes the sweep reverse', () => {
  // The heading jitters across the back (+179° / -179°) every few frames during the sweep.
  const r = drive(t => (t < 0.2 ? 0 : Math.floor(t * 20) % 2 ? 179 * DEG : -179 * DEG), 8);
  const moving = r.filter(x => Math.abs(x.v) > 1 * DEG);
  assert.ok(moving.length > 30, 'it sweeps');
  const dir = Math.sign(moving[0].v);
  assert.ok(moving.every(x => Math.sign(x.v) === dir), 'one way round');
  assert.ok(Math.abs(Math.abs(wrap(r[r.length - 1].cam)) - 179 * DEG) < 4 * DEG, 'ends behind the party');
});

test('loose camera: wrap-around: small turns across ±180° bearings go the short way', () => {
  // Start facing 170°: the camera sweeps there; then the party turns to -170° (20° further, across the wrap).
  const r = drive(hold([[6, 170], [6, -170]]), 12);
  const end = r[r.length - 1].cam;
  assert.ok(Math.abs(wrap(end - (-170 * DEG))) < 3 * DEG, `ends at ${(wrap(end) / DEG).toFixed(1)}°`);
  // It went 20° on (to 190°), not 340° back.
  assert.ok(end > 150 * DEG && end < 200 * DEG, `unwrapped ${(end / DEG).toFixed(1)}°`);
});

test('loose camera: the same curve at 30, 60 and 120 fps', () => {
  const run = (fps: number) => drive(hold([[1, 0], [5, 120]]), 6, fps);
  const at = (r: ReturnType<typeof run>, t: number) => r.reduce((a, x) => Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a).cam;
  const a = run(30), b = run(60), c = run(120);
  for (const t of [1.5, 2.5, 3.5, 5]) {
    assert.ok(Math.abs(at(a, t) - at(c, t)) < 4 * DEG, `30 vs 120 fps at ${t} s: ${(at(a, t) / DEG).toFixed(1)} vs ${(at(c, t) / DEG).toFixed(1)}`);
    assert.ok(Math.abs(at(b, t) - at(c, t)) < 2 * DEG);
  }
});

test('loose camera: a steady walk keeps it straight behind; a steer is followed sooner', () => {
  const r = drive(hold([[6, 20]]), 6);
  assert.ok(Math.abs(r[r.length - 1].cam - 20 * DEG) < 2 * DEG, 'a small steady offset is drifted out');
  assert.ok(Math.max(...r.map(x => Math.abs(x.v))) <= 13 * DEG, 'slowly (inside the dead zone)');
  const s = drive(hold([[4, 60]]), 4, 60, true), n = drive(hold([[4, 60]]), 4);
  const when = (q: typeof s) => q.find(x => Math.abs(x.cam) > 30 * DEG)!.t;
  assert.ok(when(s) < when(n) - 0.3, `a steer is followed sooner (${when(s).toFixed(2)} vs ${when(n).toFixed(2)} s)`);
});

test('loose camera: reset snaps behind the party; dt 0 changes nothing', () => {
  const c = looseCam();
  for (let i = 0; i < 100; i++) looseStep(c, 2, 1 / 30);
  assert.ok(c.v !== 0 || c.sweep);
  looseReset(c);
  assert.deepEqual({ ...c }, { sx: 0, sy: 1, v: 0, sweep: false });
  assert.equal(looseStep(c, 1, 0), 0);
  assert.equal(looseStep(c, NaN, 1 / 30), 0);
  assert.ok(Math.abs(looseWatch(c).a) < 1e-12);
});

test('sprite facing: back within 22.5°, 3/4 back to 67.5°, side to 112.5°, 3/4 front to 157.5°, front past it', () => {
  assert.equal(spriteFacing(0), 'up');
  assert.equal(spriteFacing(15 * DEG), 'up');
  assert.equal(spriteFacing(45 * DEG), 'up-right');
  assert.equal(spriteFacing(-45 * DEG), 'up-left');
  assert.equal(spriteFacing(90 * DEG), 'right');
  assert.equal(spriteFacing(-90 * DEG), 'left');
  assert.equal(spriteFacing(135 * DEG), 'down-right');
  assert.equal(spriteFacing(-135 * DEG), 'down-left');
  assert.equal(spriteFacing(170 * DEG), 'down');
  assert.equal(spriteFacing(-170 * DEG), 'down');
  assert.equal(spriteFacing(Math.PI), 'down');
  assert.equal(spriteFacing(2 * Math.PI + 90 * DEG), 'right', 'wraps');
});

test('sprite facing: hysteresis at the sector edges, never across left/right', () => {
  assert.equal(spriteFacing(30 * DEG, 'up'), 'up', 'held a little past 22.5°');
  assert.equal(spriteFacing(22.5 * DEG + FACE_HYST + 1 * DEG, 'up'), 'up-right');
  assert.equal(spriteFacing(15 * DEG, 'up-right'), 'up-right', 'held a little inside 22.5°');
  assert.equal(spriteFacing(10 * DEG, 'up-right'), 'up');
  assert.equal(spriteFacing(75 * DEG, 'up-right'), 'up-right');
  assert.equal(spriteFacing(60 * DEG, 'right'), 'right');
  assert.equal(spriteFacing(150 * DEG, 'down'), 'down');
  assert.equal(spriteFacing(165 * DEG, 'down-right'), 'down-right');
  assert.equal(spriteFacing(-60 * DEG, 'right'), 'up-left', 'never holds the wrong side');
  assert.equal(spriteFacing(-100 * DEG, 'right'), 'left');
  // A heading sweeping round from behind to the front passes through every view on that side.
  let f: ReturnType<typeof spriteFacing> = 'up';
  const seen: string[] = [];
  for (let a = 0; a <= 180; a += 2) { f = spriteFacing(a * DEG, f); if (seen[seen.length - 1] !== f) seen.push(f); }
  assert.deepEqual(seen, ['up', 'up-right', 'right', 'down-right', 'down']);
  // A heading wobbling ±6° round a sector edge (45° ± 22.5°) does not flicker.
  for (const edge of [22.5, 67.5, 112.5, 157.5]) {
    let g: ReturnType<typeof spriteFacing> = spriteFacing(edge * DEG);
    const s = new Set([g]);
    for (let k = 0; k < 120; k++) { g = spriteFacing((edge + 6 * Math.sin(k * 0.9)) * DEG, g); s.add(g); }
    assert.equal(s.size, 1, `at ${edge}°: ${[...s]}`);
  }
});

test('sprite facing + loose camera: a party that turns round is seen face on, then 3/4, side-on, 3/4 and from behind again', () => {
  const c = looseCam(), dt = 1 / 30;
  let cam = 0, f: ReturnType<typeof spriteFacing> = 'up';
  const seen: string[] = [];
  for (let i = 0; i < 30 * 10; i++) {
    const body = i < 15 ? 0 : 180 * DEG - 1e-3;   // the body has turned round
    cam += looseStep(c, wrap(body - cam), dt);
    f = spriteFacing(wrap(body - cam), f);
    if (seen[seen.length - 1] !== f) seen.push(f);
  }
  assert.deepEqual(seen, ['up', 'down', 'down-right', 'right', 'up-right', 'up']);
});
