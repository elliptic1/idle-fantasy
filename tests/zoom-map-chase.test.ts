// 2026-12-11 (Todd): pinch out far enough and the world turns into the full-screen map; pinch the map
// back in and it turns into the game again. Pinch in past the close view and the camera drops low
// behind the party's backs, all four heroes still in frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAP_COOLDOWN, MAP_ENTER, MAP_EXIT, MapHandoff } from '../src/bigworld/maphandoff';
import { LEVEL, ScoutCam } from '../src/bigworld/scoutcam';
import { CHASE, CLOSE, PARTY_Y, VW, ZOOM_CHASE, camAt, chaseSpec, colAt, depthOfRow, formation, horizonRow, pxAt, rowAt } from '../src/bigworld/view3d';

/** A handoff on a hand-wound clock. */
function rig() {
  const clock = { t: 100 };
  return { h: new MapHandoff(() => clock.t), clock };
}
const MAX = 96, MIN = 1;

// ---- (a) the world <-> full-screen map state machine -----------------------------------------

test('enter: a pull-out settled past MAP_ENTER (beyond the high view) opens the map, short of it does not', () => {
  const { h } = rig();
  assert.ok(MAP_ENTER > LEVEL.high && MAP_ENTER < LEVEL.map, 'the enter threshold lies past the closest scout stop');
  assert.equal(h.wantsMap(LEVEL.high), false);
  assert.equal(h.wantsMap(MAP_ENTER - 0.01), false);
  assert.equal(h.wantsMap(MAP_ENTER + 0.01), true);
  h.opened();
  assert.equal(h.mode, 'map');
  assert.equal(h.wantsMap(LEVEL.map), false, 'already on the map');
});

test('exit: pinching the map in past its closest zoom by MAP_EXIT returns to the world (after the cooldown)', () => {
  const { h, clock } = rig();
  h.opened();
  // Zooming in toward the closest view just zooms.
  let r = h.mapZoom(40, 80, MAX, MIN);
  assert.deepEqual(r, { zoom: 80, exit: false });
  // Inside the cooldown, even a big pinch in only clamps at the closest view.
  r = h.mapZoom(MAX, MAX * 3, MAX, MIN);
  assert.deepEqual(r, { zoom: MAX, exit: false });
  clock.t += MAP_COOLDOWN + 0.01;
  // A steady pinch in from the closest view: frames of x1.1 add up; the exit fires once past MAP_EXIT.
  let frames = 0, exit = false;
  while (!exit && frames < 50) { exit = h.mapZoom(MAX, MAX * 1.1, MAX, MIN).exit; frames++; }
  assert.ok(exit, 'exits');
  assert.equal(frames, Math.floor(Math.log(MAP_EXIT) / Math.log(1.1)) + 1, 'exactly when the product passes MAP_EXIT');
  assert.equal(h.mode, 'world');
  // The tail of that pinch on the closing map cannot fire a second exit.
  assert.equal(h.mapZoom(MAX, MAX * 4, MAX, MIN).exit, false);
});

test('no flicker: fingers wobbling around either threshold never switch back and forth', () => {
  const { h, clock } = rig();
  // On the map, wobbling in and out at the closest view: any step back out starts the count over.
  h.opened(); clock.t += MAP_COOLDOWN + 0.01;
  for (let i = 0; i < 400; i++) {
    const f = i % 2 ? 1.3 : 1 / 1.25;
    assert.equal(h.mapZoom(MAX, MAX * f, MAX, MIN).exit, false, `wobble ${i}`);
  }
  // A real pinch in leaves; the world lands at high view (level 4), well under MAP_ENTER, and a pull
  // wobbling there - even past the threshold - is refused until the cooldown has run out.
  assert.equal(h.mapZoom(MAX, MAX * (MAP_EXIT + 0.1), MAX, MIN).exit, true);
  assert.ok(MAP_ENTER - LEVEL.high >= 0.3, 'the way back lands clearly under the enter threshold');
  for (let k = 0; k < 8; k++) { clock.t += MAP_COOLDOWN / 10; assert.equal(h.wantsMap(MAP_ENTER + (k % 2 ? 0.05 : -0.05)), false, `pull ${k}`); }
  clock.t += MAP_COOLDOWN;
  assert.equal(h.wantsMap(MAP_ENTER - 0.05), false);
  assert.equal(h.wantsMap(MAP_ENTER + 0.05), true, 'a deliberate pull out works again');
});

test('cooldown: each switch refuses the other way for MAP_COOLDOWN; closing the map another way counts too', () => {
  const { h, clock } = rig();
  h.opened();
  clock.t += MAP_COOLDOWN - 0.05;
  assert.ok(h.cooling);
  assert.equal(h.mapZoom(MAX, MAX * 5, MAX, MIN).exit, false);
  clock.t += 0.1;
  assert.equal(h.cooling, false);
  // Back / a tab / the close button: the world shows, and a pull-out right away can't reopen it.
  h.closed();
  assert.equal(h.mode, 'world');
  assert.equal(h.wantsMap(LEVEL.map), false);
  clock.t += MAP_COOLDOWN + 0.01;
  assert.equal(h.wantsMap(LEVEL.map), true);
  // closed() while already in the world (e.g. after the pinch back in) starts no new cooldown.
  h.closed();
  assert.equal(h.cooling, false);
});

test('the scout camera asks for the map only past MAP_ENTER, and not again during the cooldown', () => {
  const run = (s: ScoutCam, secs: number) => { let opened = 0; for (let t = 0; t < secs; t += 1 / 30) { s.step(1 / 30); if (s.takeMap()) opened++; } return opened; };
  const s = new ScoutCam();
  s.set('high', true);
  s.nudge(MAP_ENTER - LEVEL.high - 0.05); s.release();
  assert.equal(run(s, 2), 0, 'just short of the threshold settles back on the high view');
  assert.equal(s.stop, 'high');
  s.nudge(0.6); s.release();
  assert.equal(run(s, 2), 1, 'past it: the map, once');
  assert.equal(s.handoff.mode, 'map');
  // Pinched back in: high view, and an immediate pull out again stays in the world.
  s.handoff.mapZoom(MAX, MAX * 2, MAX, MIN);      // still cooling from the open: no exit
  assert.equal(s.handoff.mode, 'map');
  s.fromMap();
  assert.equal(s.handoff.mode, 'world');
  assert.equal(s.goal, LEVEL.high);
  assert.equal(run(s, 0.7), 0);
  assert.equal(s.stop, 'high');
  s.nudge(1); s.release(); s.step(1 / 30);
  assert.equal(s.takeMap(), false);
});

test('the wheel pulled all the way out opens the map by itself; pinched back after letting go, it waits for the fingers', () => {
  const run = (s: ScoutCam, secs: number) => { let n = 0; for (let t = 0; t < secs; t += 1 / 30) { s.step(1 / 30); if (s.takeMap()) n++; } return n; };
  const wheel = new ScoutCam();
  wheel.set('high', true);
  for (let i = 0; i < 8; i++) { wheel.nudge(0.2, false); wheel.step(1 / 30); }
  assert.equal(wheel.goal, LEVEL.map);
  assert.equal(run(wheel, 3), 1);
  const s = new ScoutCam();
  s.set('high', true); s.nudge(0.6); s.release(); run(s, 0.2);
  s.nudge(-1); run(s, 0.3); s.nudge(1);
  assert.equal(run(s, 3), 0, 'held: no map under the fingers');
  s.release();
  assert.equal(run(s, 3), 1);
});

// ---- (b) the chase camera: pitch / height / distance against zoom ------------------------------

const pitchOf = (c: typeof CLOSE) => Math.atan2(c.h, c.dp) * 180 / Math.PI;

test('the old closest framing is unchanged at zoom 0, and the pull in starts from it continuously', () => {
  assert.equal(camAt(0), CLOSE);
  assert.deepEqual(camAt(0), CLOSE);
  const a = camAt(-1e-6);
  for (const k of ['f', 'h', 'dp', 'hy', 'rv', 'd1', 'vz', 'heroScale'] as const) assert.ok(Math.abs(a[k] - CLOSE[k]) < 1e-6, k);
  // Wide side untouched.
  assert.ok(Math.abs(pxAt(camAt(1), camAt(1).dp) - 9) < 1e-9);
  // Clamped at the far end.
  assert.deepEqual(camAt(-5), camAt(ZOOM_CHASE));
});

test('pitch, eye height, scale: monotonic and continuous from close to the low chase camera', () => {
  let prev = camAt(0);
  const N = 400;
  for (let i = 1; i <= N; i++) {
    const c = camAt(ZOOM_CHASE * i / N);
    assert.ok(Math.abs(rowAt(c, c.dp) - PARTY_Y) < 1e-6, 'the party stays on its row');
    assert.ok(pitchOf(c) <= pitchOf(prev) + 1e-9, 'pitch flattens toward the horizon');
    assert.ok(c.h <= prev.h + 1e-9, 'the eye comes down');
    assert.ok(pxAt(c, c.dp) >= pxAt(prev, prev.dp) - 1e-9, 'closer');
    assert.ok(c.heroScale >= prev.heroScale - 1e-9, 'heroes grow');
    // Continuous: no step between neighbouring samples.
    assert.ok(Math.abs(pitchOf(c) - pitchOf(prev)) < 0.2, `pitch step at ${i}`);
    assert.ok(Math.abs(c.h - prev.h) < 0.05, `height step at ${i}`);
    assert.ok(Math.abs(c.dp - prev.dp) < 0.1, `distance step at ${i}`);
    prev = c;
  }
  const end = camAt(ZOOM_CHASE);
  assert.ok(Math.abs(pitchOf(end) - CHASE.pitch) < 1e-6);
  assert.ok(Math.abs(pxAt(end, end.dp) - CHASE.px) < 1e-6);
  assert.equal(end.heroScale, CHASE.hero);
  // Eased: the curve starts and ends gently.
  assert.ok(chaseSpec(0.02).pitch > PITCHES_NEAR(0.02), 'eased at the start');
});
// A linear pull's pitch at t (the eased curve moves less than this near the ends).
const PITCHES_NEAR = (t: number) => CLOSE_PITCH + (CHASE.pitch - CLOSE_PITCH) * t;
const CLOSE_PITCH = pitchOf(CLOSE);

test('the chase camera: low behind the backs, the horizon well above the heroes\' heads, the ground filled to the bottom', () => {
  const c = camAt(ZOOM_CHASE);
  // Down on their level: much lower and flatter than the close view, but still behind and above.
  assert.ok(c.h < CLOSE.h * 0.55, `eye ${c.h.toFixed(2)} tiles`);
  assert.ok(pitchOf(c) < 25 && pitchOf(c) > 15);
  // Not first person, and nowhere near the near plane (billboards closer than 2 tiles are culled).
  assert.ok(c.dp > 8, `camera ${c.dp.toFixed(1)} tiles behind`);
  // Hero sprites are ~37 px tall at scale 1: the horizon sits above their heads, with sky above it.
  const head = PARTY_Y - 37 * c.heroScale, hz = horizonRow(c);
  assert.ok(hz < head - 20, `horizon ${hz.toFixed(0)} above heads ${head.toFixed(0)}`);
  assert.ok(hz > 120 && hz < 190, `horizon at row ${hz.toFixed(0)}`);
  // The bottom of the screen is ground a few tiles in front of the camera (no gap under the view).
  const near = depthOfRow(c, 320 + 30);
  assert.ok(near > 2 && near < c.dp - 3, `nearest ground ${near.toFixed(1)}`);
  // Ground climbs steadily toward the horizon up to the curve's crest (no fold, no sky hole between
  // ground rows); past the crest it drops behind the horizon as the planet curves away.
  let lastY = Infinity;
  for (let d = near; d < c.dp + (c.d1 - c.dp) * 0.5; d *= 1.05) { const y = rowAt(c, d); assert.ok(y < lastY, `row at ${d.toFixed(1)}`); lastY = y; }
  assert.ok(lastY - hz < 12, 'the crest is close under the horizon');
});

test('all four heroes stay in frame at the chase camera, walking and turning', () => {
  const c = camAt(ZOOM_CHASE);
  const half = 13 * c.heroScale, tall = 40 * c.heroScale;   // sprite half-width (with the weapon) and height
  for (let t = 0; t < 20; t += 0.37) for (const turn of [-0.28, 0, 0.28]) for (const room of [0, 0.5, 1]) {
    const spots = formation(t, room, turn);
    assert.equal(spots.length, 4);
    for (const sp of spots) {
      const d = c.dp + sp.fwd, x = colAt(c, d, sp.lat), y = rowAt(c, d);
      assert.ok(x - half >= 0 && x + half <= VW, `hero at x ${x.toFixed(0)} (t ${t.toFixed(2)}, turn ${turn}, room ${room})`);
      assert.ok(y - tall > 40 && y <= 300, `hero at y ${y.toFixed(0)}`);
    }
  }
});
