// The look-around button (Todd 2026-12-26: "It doesn't change their direction, but ... it makes the camera
// spin all around, up and down. I could look up into the night sky ... all around 360 up and down").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BACK, clearance, LookAround, lookCam, lookSky, PITCH_DOWN, PITCH_UP, raised, wrapRad, YAW_PX, ZENITH_Y } from '../src/bigworld/lookaround';
import { Prop } from '../src/bigworld/flora';
import { skyPoint, type SkyView } from '../src/bigworld/celestial';
import { globePoint, globeView } from '../src/bigworld/starglobe';
import { LEVEL, scoutCamera } from '../src/bigworld/scoutcam';
import { freshWorld } from '../src/bigworld/migrate';
import { harbourAt, harbourById, settleShip } from '../src/bigworld/ports';
import { camAt, CLOSE, colAt, CX, PARTY_Y, rowAt, VH, VW, ZOOM_CHASE, type Cam } from '../src/bigworld/view3d';
import { angle, cross, dot, norm, RADIUS, tangent, turn, walk, type V3 } from '../src/bigworld/sphere';

const DEG = Math.PI / 180, DT = 1 / 60;
const run = (l: LookAround, secs: number, ok = true, each?: () => void) => { for (let t = 0; t < secs; t += DT) { l.step(DT, ok); each?.(); } };
/** Every camera the button works from: the low chase view to the wide one, and each scout stop. */
const CAMS: [string, Cam][] = [['chase', camAt(ZOOM_CHASE)], ['close', CLOSE], ['wide', camAt(1)],
  ...(['hill', 'bird', 'sky', 'high'] as const).map((s): [string, Cam] => [s, scoutCamera(CLOSE, LEVEL[s])])];

test('at rest nothing changes: the very same camera, and no tilt for the sky', () => {
  for (const [, c] of CAMS) { assert.equal(lookCam(c, 0), c); assert.equal(raised(c, 1), c); assert.equal(lookSky(c, 0), undefined); }
  const l = new LookAround();
  run(l, 1);
  assert.equal(l.on, false);
  l.press(); run(l, 0.5);
  assert.equal(l.on, false, 'a press alone moves nothing');
});

test('a drag turns the view all the way round and on, and tilts it no further than straight up or steeply down', () => {
  const l = new LookAround();
  l.press();
  for (let i = 0; i < 100; i++) { l.drag(9, 0); l.step(DT, true); }
  run(l, 1);
  assert.ok(Math.abs(l.yaw - 900 * YAW_PX) < 0.01 && l.yaw > 3.99 * Math.PI, `two turns to the right (${l.yaw})`);
  l.drag(0, -1000); run(l, 1);
  assert.ok(Math.abs(l.pitch - PITCH_UP) < 0.001);
  l.drag(0, 40); run(l, 1);
  assert.ok(l.pitch < PITCH_UP - 20 * DEG, 'nothing past the limit is saved up: it comes down at once');
  l.drag(0, 1000); run(l, 1);
  assert.ok(Math.abs(l.pitch - PITCH_DOWN) < 0.001);
  l.release(); l.drag(50, 50);
  run(l, BACK + 0.1);
  assert.equal(l.on, false, 'let go: drags do nothing');
});

test('letting go eases back the short way round, smoothly, and ends exactly at rest', () => {
  for (const turns of [100, 200, 350, 700, -260]) {
    const l = new LookAround();
    l.press(); l.drag(turns * DEG / YAW_PX, -60); run(l, 1);
    const from = l.yaw;
    l.release();
    let prev = l.yaw, worst = 0, sum = 0;
    assert.ok(Math.abs(l.yaw) <= Math.PI + 1e-9 && Math.abs(wrapRad(l.yaw - from)) < 1e-9, 'the same view, the short way from home');
    run(l, BACK + 0.05, true, () => { const d = l.yaw - prev; worst = Math.max(worst, Math.abs(d)); sum += Math.abs(d); prev = l.yaw; });
    assert.ok(sum <= Math.PI + 1e-6);
    assert.ok(worst < 0.17, `no jump (${worst})`);
    assert.equal(l.yaw, 0); assert.equal(l.pitch, 0);
  }
});

test('a fight or a scene takes the view back and drags count from 0 afterwards', () => {
  const l = new LookAround();
  l.press(); l.drag(100, -50); run(l, 1);
  run(l, BACK + 0.05, false, () => l.drag(5, 5));
  assert.equal(l.on, false);
  run(l, 0.1);
  assert.equal(l.on, false, 'nothing kept from the drags meanwhile');
  l.drag(10, 0); run(l, 1);
  assert.ok(Math.abs(l.yaw - 10 * YAW_PX) < 1e-3, 'still held: it goes on');
});

test('the sky and the ground meet at the horizon at every tilt, in row and in scale', () => {
  for (const [name, c] of CAMS) for (const deg of [1, 10, 25, 45, 55]) {   // (past that the horizon is far below the screen)
    const g = lookCam(c, deg * DEG), v: SkyView = { az: 0, f: g.f, hy: g.hy, cx: CX, tilt: lookSky(c, deg * DEG) };
    for (const az of [0, 5, -12]) {
      const s = skyPoint(az, 0, v)!, far = 1e7;
      assert.ok(Math.abs(s.x - colAt(g, far, Math.tan(az * DEG) * far)) < 1e-6, `${name} ${deg}° column`);
      assert.ok(Math.abs(s.y - g.hy) < 1e-6, `${name} ${deg}° row`);
    }
  }
});

test('tilting is continuous and goes one way: the horizon only sinks as the view goes up and rises as it goes down', () => {
  for (const [name, c] of CAMS) {
    let prev = lookCam(c, PITCH_DOWN);
    for (let t = PITCH_DOWN; t <= PITCH_UP; t += 0.25 * DEG) {
      const g = lookCam(c, t);
      assert.ok(Object.values(g).every(Number.isFinite) && g.f > 0 && g.h > 0 && g.dp > 0, `${name} ${t / DEG}`);
      // Past 79° (where the ground stops tipping) the horizon only has to stay below the screen.
      assert.ok(t > 79 * DEG ? g.hy > VH : g.hy >= prev.hy - 1e-6, `${name}: the horizon goes one way at ${(t / DEG).toFixed(1)}°`);
      if (t < 60 * DEG) assert.ok(g.hy - prev.hy < 0.03 * Math.max(100, g.f, Math.abs(g.hy)), `${name}: no jump at ${(t / DEG).toFixed(1)}°`);
      if (t <= 0) assert.ok(Math.abs(rowAt(g, g.dp) - PARTY_Y) < 1e-6, `${name}: looking down, the party stays where it is`);
      prev = g;
    }
    for (const eps of [1e-5, -1e-5]) for (const k of Object.keys(c) as (keyof Cam)[]) assert.ok(Math.abs(lookCam(c, eps)[k] - c[k]) < 0.02 * Math.max(1, Math.abs(c[k])), `${name}: ${k} starts from the chase view`);
  }
});

test('straight up: the zenith stands mid-screen and turning wheels the sky round it', () => {
  const up: V3 = [0, 0, 1], f: V3 = [1, 0, 0], r: V3 = [0, 1, 0];
  for (const [, c] of CAMS) {
    const tilt = lookSky(c, PITCH_UP)!;
    const z = globePoint(up, { f, r, u: up }, c.f, c.hy, CX, tilt)!, s = skyPoint(123, 90, { az: 0, f: c.f, hy: c.hy, cx: CX, tilt })!;
    assert.ok(Math.abs(z.x - CX) < 1e-6 && Math.abs(z.y - ZENITH_Y) < 1e-6);
    assert.ok(Math.abs(s.x - CX) < 1e-6 && Math.abs(s.y - ZENITH_Y) < 1e-6);
  }
  // The rest of the sky stays outside: a star low behind is not drawn.
  assert.equal(globePoint(norm([-1, 0, 0.05]), { f, r, u: up }, 217, 74, CX, lookSky(CLOSE, 30 * DEG)), null);
});

test('without a tilt the sky is placed exactly as before', () => {
  const v: SkyView = { az: 20, f: CLOSE.f, hy: CLOSE.hy, cx: CX }, g = globeView(norm([0.3, 0.5, 0.8]), norm(tangent(norm([0.3, 0.5, 0.8]), [0, 0, 1])), [1, 0, 0], [0, 0, 1], 3);
  for (const [az, el] of [[20, 5], [50, 12], [-30, -3]]) {
    const rel = az - 20, p = skyPoint(az, el, v)!;
    assert.equal(p.x, CX + CLOSE.f * Math.tan(rel * DEG));
    assert.equal(p.y, CLOSE.hy - CLOSE.f * Math.tan(el * DEG) / Math.cos(rel * DEG));
  }
  assert.equal(skyPoint(100, 0, v), null);
  const s = norm([g.f[0] + 0.2 * g.u[0], g.f[1] + 0.2 * g.u[1], g.f[2] + 0.2 * g.u[2]]), q = globePoint(s, g, CLOSE.f, CLOSE.hy, CX)!, d = dot(s, g.f);
  assert.equal(q.x, CX + CLOSE.f * dot(s, g.r) / d);
  assert.equal(q.y, CLOSE.hy - CLOSE.f * dot(s, g.u) / d);
});

test('swung round into a hill, the camera climbs until it sees the party; the party keeps its row', () => {
  const hill = (d: number) => d < 5 ? 40 : 0;
  assert.equal(clearance(CLOSE, 0, hill), 1, 'never at rest');
  assert.equal(clearance(CLOSE, Math.PI, () => 0), 1, 'open ground');
  const k = clearance(CLOSE, Math.PI, hill), c = raised(CLOSE, k);
  assert.ok(k > 1.2 && k <= 2.5);
  for (let d = 0; d < 0.7 * c.dp; d += 0.5) assert.ok(c.h * (1 - d / c.dp) >= Math.min(hill(d) * c.vz, 0) - 1e-9);
  assert.ok(Math.abs(rowAt(c, c.dp) - PARTY_Y) < 1e-6);
  assert.ok(clearance(CLOSE, 10 * DEG, hill) < k && clearance(CLOSE, 10 * DEG, hill) > 1, 'eased in as the view turns');
});

test('walking indoors ends the look at once: nothing is left to swing back after coming out', () => {
  const l = new LookAround();
  l.press(); l.drag(100, -50); run(l, 1); l.raise(2, 1);
  l.drop();
  assert.equal(l.on, false);
  l.drag(50, 50); run(l, 1);
  assert.equal(l.on, false, 'the button must be pressed again');
});

// ---- the renderer and the real overworld ---------------------------------------------------------------
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');
const { Ground3D } = await import('../src/bigworld/ground3d');
const { Chart } = await import('../src/bigworld/stream');
const { planet, nearestLand } = await import('../src/bigworld/gen');

test('the ground renderer copes with every tilt; looking right up there is only sky', () => {
  const seed = 4242, p = nearestLand(seed, planet(seed).spawn, 400), chart = new Chart(seed);
  chart.rebuild(p);
  const g3 = new Ground3D(new (g0.ImageData as never as { new(d: Uint8ClampedArray, w: number, h: number): ImageData })(new Uint8ClampedArray(VW * VH * 4), VW, VH));
  const up = norm(tangent(p, [0, 0, 1])), pc = chart.toChart(p)!, h0 = g3.altAt(chart, pc.x, pc.y);
  for (const [name, c] of CAMS) for (const deg of [-60, -25, 0, 20, 40, 41, 43, 45, 60, 80, 90]) {
    const cam = lookCam(c, deg * DEG);
    g3.render({ cam, chart, hf: { budget: 0, sample: () => null }, p, fwd: up, right: turn(p, up, Math.PI / 2), h0, sky: [[1, 2, 3], [1, 2, 3], [1, 2, 3]], haze: [190, 210, 235], fog: 2600, clock: 0, step: 1, far: 2600 } as never);
    assert.ok(Number.isFinite(g3.marchStart) && g3.marchStart > 0, `${name} ${deg}°`);
    assert.ok(g3.px.every(v => v >>> 24 === 255), `${name} ${deg}°: every pixel drawn`);
    if (deg === 90) assert.ok(g3.px.every(v => v === g3.px[0]), `${name}: only sky overhead`);
    // (from the two highest scout stops, already looking steeply down, a strip of horizon stays behind the HUD)
    if (deg === -60) for (let x = 0; x < VW; x += 10) assert.ok(g3.skyTop(x) <= (name === 'sky' || name === 'high' ? 40 : 0), `${name}: no sky looking down (${g3.skyTop(x)})`);
  }
});

for (const how of ['on foot', 'at sea', 'in the airship'] as const) test(`looking around never turns the party or the camera that follows it: ${how}`, () => {
  const walkOf = (looks: boolean) => {
    fakeMs = 0;
    const g = E.newGame(0, 4242);
    E.armoryState(g).visited = E.MAX_TIER;
    const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
    W.lastTownVisit = 0;
    if (how === 'at sea') {   // on the way between two docks (ships-and-ports.test.ts), out of sight of land
      const seed = 7, a = harbourAt(seed, harbourById(seed, 'dock:100451:100452')!), b = harbourById(seed, 'dock:100453:100452')!, B = harbourAt(seed, b).p;
      const g7 = E.newGame(0, seed);
      E.armoryState(g7).visited = E.MAX_TIER;
      g7.world = freshWorld(seed);
      g7.world.vehicles = { m: 1, canoe: 1, ship: 1 };
      const sea = settleShip(seed, walk(a.p, tangent(a.p, B), angle(a.p, B) * RADIUS / 2).p, true, B);
      assert.ok(sea && 'voyage' in sea, 'at sea');
      g7.world.p = walk(a.p, tangent(a.p, B), angle(a.p, B) * RADIUS / 2).p; g7.world.f = tangent(g7.world.p, B);
      g7.world.voyage = sea.voyage; g7.world.dest = { id: 'test:dest', name: 'the island', p: B };
      return track(new World({ getContext: () => fakeCtx } as never, g7, new Proxy({}, { get: () => noop }) as never), looks);
    }
    if (how === 'in the airship') {
      const to = walk(w.pos, w.heading, 4000).p;
      g.world!.vehicles = { ...g.world!.vehicles, m: 1, airship: 1 };
      g.world!.dest = { id: 'far', name: 'afar', p: to };   // (with nowhere to go it would set down here)
      W.flight = { to, name: 'afar', phase: 1, alt: 1, land: to, route: [to] };
    }
    return track(w, looks);
  };
  const track = (w: InstanceType<typeof World>, looks: boolean) => {
    const W = w as unknown as Record<string, any>, from = w.pos;
    const out: number[] = [];
    let drawn = 0, may = 0;
    for (let i = 0; i < 30 * 40; i++) {
      if (looks && i === 60) w.lookPress();
      if (looks && i > 60) w.lookDrag(7, Math.sin(i / 20) * 6);
      W.enemy = null; W.nextEnemy = 1e12; W.treasure = null; W.nextChest = 1e12;
      w.update(1 / 30, i > 400 && i < 460 ? 1 : 0);
      W.stepLook(1 / 30); W.cameraUp();   // as draw() does every frame (the headless World draws nothing)
      if (i > 61 && W.mayLook) may++;
      if (W.look.yaw) {
        drawn++;
        assert.ok(Math.abs(wrapRad(W.relToView(w.pos, tangent(w.pos, W.camUp)) + W.look.yaw)) < 1e-6, 'the heroes are drawn from the side the view is on');
      }
      out.push(...w.pos, ...w.heading, ...W.camUp, ...W.bodyUp);
    }
    assert.ok(how === 'on foot' || (how === 'at sea' ? w.aboard : W.flight), `still ${how}`);
    assert.ok(angle(from, w.pos) * RADIUS > 5, 'and under way');
    if (looks) assert.ok(may > 600 && drawn >= may - 5, `looked around whenever it may (${drawn} of ${may} frames)`);
    return out;
  };
  walkOf(false);   // warm caches: both walks below find the same ones
  assert.deepEqual(walkOf(true), walkOf(false));
});

test('the real world drops the look on the way into a town', () => {
  const g = E.newGame(0, 4242), w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
  w.lookPress(); w.lookDrag(120, -60);
  for (let i = 0; i < 30; i++) W.stepLook(1 / 30);
  assert.ok(W.look.on);
  assert.ok(W.enterInterior({ id: 'town:testford', kind: 'town', name: 'Testford', region: 0, p: w.pos }), 'entered');
  assert.equal(W.look.on, false);
});

test('a fight in the woods that begins while looking around: its ring of trees stands round the view the fight is seen in', () => {
  const g = E.newGame(0, 4242), w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
  W.cameraUp();
  const pc = W.chart.toChart(w.pos), draw = () => { const u = W.viewUp, r = norm(cross(u, w.pos)), f = W.chart.dir(u), d = W.chart.dir(r); Object.assign(W.g3, { fx: f.x, fy: f.y, rx: d.x, ry: d.y }); };   // the axes the last drawn frame left
  W.chart.props.fill(Prop.Tree);
  W.battle = { foes: [{ side: 0, fwd: 6 }] };
  draw();
  const plain = W.makeRing(pc);
  assert.ok(plain.trees.length > 5, `${plain.trees.length} trees`);
  W.battle = null;
  w.lookPress(); w.lookDrag(220, 0);
  for (let i = 0; i < 30; i++) W.stepLook(1 / 30);
  assert.ok(W.look.yaw > 2);
  draw();
  W.battle = { foes: [{ side: 0, fwd: 6 }] };
  assert.deepEqual(W.makeRing(pc), plain);
});
