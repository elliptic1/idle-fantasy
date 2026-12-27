// t419u: the scout camera. Pinch out (or a two-finger drag up) climbs walking -> hilltop -> bird's-eye
// -> sky -> high -> the map; the map zoomed back in returns to the high view; a fight brings it down, and after it, back up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RESUME_WAIT, layoutLabels, ScoutCam, scoutCamera, scoutReach } from '../src/bigworld/scoutcam';
import { CLOSE, PARTY_Y, rowAt } from '../src/bigworld/view3d';

const run = (s: ScoutCam, secs: number, o: { battle?: boolean } = {}) => { for (let t = 0; t < secs; t += 1 / 30) s.step(1 / 30, o); };

test('camera states: walking <-> hilltop <-> bird\'s-eye <-> map', () => {
  const s = new ScoutCam();
  assert.equal(s.stop, 'walk');
  // Pull out about one stop and let go: hilltop.
  s.pinch(1 / 1.9); s.release(); run(s, 2);
  assert.equal(s.stop, 'hill'); assert.equal(s.level, 1);
  // Again: bird's-eye.
  s.nudge(1.1); s.release(); run(s, 2);
  assert.equal(s.stop, 'bird'); assert.equal(s.level, 2);
  // Higher again: the sky view (Todd 2026-12-22).
  s.nudge(1.1); s.release(); run(s, 2);
  assert.equal(s.stop, 'sky'); assert.equal(s.level, 3);
  s.nudge(1.1); s.release(); run(s, 2);
  assert.equal(s.stop, 'high'); assert.equal(s.level, 4);
  // Past high: the map is asked for once, and the world behind it is back on the walking
  // stop at once (leaving the map by Back or a tab shows the normal view, 2026-12-10 bug fix).
  s.nudge(0.8); s.release();
  let opened = 0;
  for (let t = 0; t < 2; t += 1 / 30) { s.step(1 / 30); if (s.takeMap()) opened++; }
  assert.equal(opened, 1);
  assert.equal(s.stop, 'walk'); assert.equal(s.level, 0); assert.equal(s.up, false); assert.equal(s.overlay, 0); assert.equal(s.fade, 0);
  // Zooming the map back in: the high view.
  s.set('walk', true); s.fromMap();
  assert.equal(s.level, 5, 'from straight above, as the map showed it (2026-12-22)');
  s.nudge(-1); s.release(); run(s, 0.7);      // the rest of the map pinch is ignored
  run(s, 1.5);
  assert.equal(s.stop, 'high');
  // Pinch back in: down a stop at a time.
  s.nudge(-1); s.release(); run(s, 2);
  assert.equal(s.stop, 'sky');
  s.nudge(-1); s.release(); run(s, 2);
  assert.equal(s.stop, 'bird');
  s.nudge(-1); s.release(); run(s, 2);
  assert.equal(s.stop, 'hill');
  s.nudge(-1.2); s.release(); run(s, 2);
  assert.equal(s.stop, 'walk'); assert.equal(s.level, 0);
});

test('a small nudge settles back on the nearest stop; the wheel settles on its own', () => {
  const s = new ScoutCam();
  s.nudge(0.3); s.release(); run(s, 2);
  assert.equal(s.level, 0);
  s.nudge(0.7, false); run(s, 2);    // wheel: no release
  assert.equal(s.level, 1);
});

test('Todd 2026-12-15: up high it stays up; a fight, arrival or chat brings it down, then back to where it was', () => {
  const s = new ScoutCam();
  s.set('bird', true);
  run(s, 60);
  assert.equal(s.stop, 'bird', 'no drifting down on its own');
  run(s, 3, { battle: true });
  assert.equal(s.stop, 'walk');
  run(s, 3);
  assert.equal(s.stop, 'bird', 'back up once it is over');
  // Tapped a foe from up high: down to watch the charge, kept down through the fight, then back up.
  s.dropFor(); run(s, 2);
  assert.equal(s.stop, 'walk');
  run(s, 4, { battle: true }); run(s, 0.5);
  assert.equal(s.goal, 2);
  // A drop for something that never came: back up after RESUME_WAIT.
  const t = new ScoutCam();
  t.set('hill', true); t.dropFor(); run(t, 2);
  assert.equal(t.stop, 'walk');
  run(t, RESUME_WAIT);
  assert.equal(t.goal, 1);
  // The player pinching in meanwhile is their choice: no going back up.
  const u = new ScoutCam();
  u.set('bird', true); run(u, 1, { battle: true }); u.nudge(-0.2); u.release(); run(u, 3);
  assert.equal(u.stop, 'walk');
});

test('the climb: hilltop ~4x higher and looking farther, bird\'s-eye high at ~45°, the party stays at its row', () => {
  const w = CLOSE, hill = scoutCamera(w, 1), bird = scoutCamera(w, 2);
  assert.equal(scoutCamera(w, 0), w);
  assert.ok(hill.h / w.h > 3.5 && hill.h / w.h < 5, `hill ${hill.h / w.h}x`);
  assert.ok(bird.h > hill.h * 2);
  assert.ok(Math.abs(Math.atan2(bird.h, bird.dp) * 180 / Math.PI - 45) < 0.5);
  const sky = scoutCamera(w, 3);
  assert.ok(sky.h > bird.h * 2.2, 'the sky view is well over twice as high again');
  const high = scoutCamera(w, 4);
  assert.ok(high.h > sky.h * 1.8, 'the high view is about twice as high as sky');
  for (const c of [w, hill, bird, sky, high]) assert.ok(Math.abs(rowAt(c, c.dp) - PARTY_Y) < 0.5);
  // Farther ground stays on screen higher up: the row of ground 300 tiles ahead rises.
  const at = (c: typeof w) => rowAt(c, c.dp + 300);
  assert.ok(at(hill) > at(w) - 1);
  // Draw distance and fog extend with height; detail drops with distance.
  const r0 = scoutReach(0, 700, 400), r2 = scoutReach(2, 700, 400);
  assert.ok(r2.far > r0.far * 1.8 && r2.fog > r0.fog * 2 && r2.farStep > r0.farStep);
  // Smooth: every in-between level gives a camera between its neighbours.
  let last = w.h;
  for (let l = 0.1; l <= 4.001; l += 0.1) { const h = scoutCamera(w, l).h; assert.ok(h >= last - 1e-9); last = h; }
});

test('floating labels: the destination first, no overlaps, at most max', () => {
  const cands = Array.from({ length: 20 }, (_, i) => ({ text: `Place ${i}`, x: 90 + (i % 3) * 4, y: 120 + i * 3, d: i, prio: i === 7 ? 3 : 1 }));
  const out = layoutLabels(cands, t => t.length * 4, 6);
  assert.ok(out.length <= 6 && out.length > 1);
  assert.equal(out[0].text, 'Place 7');
  for (const a of out) for (const b of out) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= 10);
});

// 2026-12-10 (Todd's report): back from the World Map by Back / a tab, the world showed a frame of
// the bird's-eye view with the dotted route and labels until the idle timer brought it down.
test('leaving the map any way but the pinch back in: the walking view at once, no intermediate frame', () => {
  for (const from of ['hill', 'bird'] as const) {
    const s = new ScoutCam();
    s.set(from, true);
    s.leaveMap();                           // the map opened over a raised camera (the Map tab)
    assert.equal(s.level, 0); assert.equal(s.up, false); assert.equal(s.overlay, 0);
    s.step(1 / 60);                         // the very next frame after the map closes
    assert.equal(s.level, 0); assert.equal(s.stop, 'walk');
    s.nudge(1); s.release(); s.step(1 / 60);   // the tail of an accidental pinch is ignored
    assert.equal(s.level, 0);
    run(s, 1);
    s.nudge(1); s.release(); run(s, 2);     // later, the camera climbs normally again
    assert.equal(s.stop, 'hill');
  }
  // Mid-climb into the map (the handoff), then closed with Back: still the walking view.
  const s = new ScoutCam();
  s.set('high', true); s.nudge(0.9); s.release();
  for (let t = 0; t < 2 && !s.takeMap(); t += 1 / 60) s.step(1 / 60);
  s.step(1 / 60);
  assert.equal(s.level, 0); assert.equal(s.up, false);
});

test('the airship\'s altitude lifts the view, keeps its distance to the ship, and gives it all back on landing', () => {
  const s = new ScoutCam();
  s.set('hill', true);
  s.raise(1.2);
  assert.ok(Math.abs(s.level - 2.2) < 1e-9 && Math.abs(s.above - 1) < 1e-9);
  run(s, 2);
  assert.ok(Math.abs(s.level - 2.2) < 1e-9, 'an altitude between two stops holds');
  s.nudge(-3); s.release(); run(s, 3);
  assert.equal(s.level, 1.2, 'zooming in stops at the ship\'s own altitude');
  s.nudge(2); s.release(); run(s, 3);
  s.raise(3); run(s, 1);
  assert.equal(s.level, 4, 'never past the high stop');
  assert.equal(s.takeMap(), false, 'and climbing never opens the map');
  s.raise(0); run(s, 3);
  assert.equal(s.level, 2, 'back to the view it had');
});

test('touching down while a pinch asks for the map: the camera still comes all the way down', () => {
  const s = new ScoutCam();
  s.raise(1.2); s.nudge(4); s.release(); run(s, 0.1);
  s.raise(0.3); s.set('walk');   // landed; the last of the altitude eases off after
  s.raise(0.1); s.raise(0); run(s, 3);
  assert.equal(s.goal, 0); assert.equal(s.level, 0);
});
