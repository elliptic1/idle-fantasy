// 2026-12-22 (Todd): zooming out fades into the World Map with everything in the right place, the map
// turned the way the party looks. mapfade.ts lays the map's terrain under the world's own camera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignedView, boxAspect, groundDepth, mapShape, MapSheets, paintSheets, type Sheet } from '../src/bigworld/mapfade';
import { MAP_BACK, MAP_COOLDOWN, MapHandoff } from '../src/bigworld/maphandoff';
import { projectGlobe, renderTerrain, terrainSteps, twistGlobe, unprojectGlobe, viewH, viewK, viewW, ZOOM_MAX, zoomsOnParty, type GlobeScene, type GlobeView } from '../src/bigworld/mapview';
import { Explorer } from '../src/bigworld/explore';
import { planet } from '../src/bigworld/gen';
import { GlobeTerrain } from '../src/bigworld/globe-terrain';
import { northAt } from '../src/bigworld/north';
import { mapEndPx, scoutCamera } from '../src/bigworld/scoutcam';
import { angle, cross, dot, norm, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { CLOSE, colAt, CX, PARTY_Y, rowAt, VH, VW } from '../src/bigworld/view3d';

const P = norm([0.3, -0.5, 0.7]), UP = tangent(P, [0.4, 0.8, 0.1]), RIGHT = norm(cross(UP, P));
const VWPX = 412, VHPX = 915, BOX = { left: 0, top: 0, width: 412, height: 891 };
const shape = mapShape(BOX, VWPX, VHPX, 3), aspect = boxAspect(BOX);
const spot = (lat: number, fwd: number) => {
  const d = Math.hypot(lat, fwd); if (!d) return P;
  return walk(P, norm([0, 1, 2].map(i => RIGHT[i] * lat / d + UP[i] * fwd / d) as V3), d).p;
};
const GRID = [[0, 0], [150, 0], [-200, 300], [120, 900], [-60, -150], [230, 600]];

test('the camera leaves the high view without a step and never jumps on the way over', () => {
  for (const k of ['f', 'h', 'dp', 'hy', 'vz'] as const) {
    const a = scoutCamera(CLOSE, 4, aspect)[k], b = scoutCamera(CLOSE, 4 + 1e-6, aspect)[k];
    assert.ok(Math.abs(a - b) < 1e-3 * Math.max(1, Math.abs(a)), k);
  }
  const at = (l: number, [lat, fwd]: number[]) => { const c = scoutCamera(CLOSE, l, aspect), d = c.dp + fwd; return [colAt(c, d, lat), rowAt(c, d)]; };
  for (const g of GRID) for (let l = 4; l < 4.999; l += 0.01) {
    const a = at(l, g), b = at(l + 0.01, g);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 5, `${g} at level ${l.toFixed(2)}: ${a} -> ${b}`);
  }
  for (let l = 4; l <= 5; l += 0.05) assert.ok(Math.abs(rowAt(scoutCamera(CLOSE, l, aspect), scoutCamera(CLOSE, l, aspect).dp) - PARTY_Y) < 0.01);
});

test('at the handoff every spot is where the Map draws it, to under a map pixel', () => {
  const c = scoutCamera(CLOSE, 5, aspect), v = alignedView(P, UP, shape);
  assert.ok(Math.abs(c.f / c.dp - mapEndPx) < 1e-6);
  for (const [lat, fwd] of GRID) {
    const cssX = BOX.left + colAt(c, c.dp + fwd, lat) * BOX.width / VW, cssY = BOX.top + rowAt(c, c.dp + fwd) * BOX.height / VH;
    const m = projectGlobe(v, spot(lat, fwd))!;
    assert.ok(Math.hypot(m.x * VWPX / shape.w - cssX, m.y * VHPX / shape.h - cssY) < 3, `${lat},${fwd}: world ${cssX},${cssY}`);
  }
  assert.ok(dot(v.u, UP) > 0.9999, 'turned the way the party looks');
});

test('groundDepth undoes the camera, curve and all; above the horizon is sky', () => {
  for (const l of [4, 4.2, 4.5, 4.8, 5]) {
    const c = scoutCamera(CLOSE, l, aspect);
    for (const fwd of [-60, 0, 100, 700]) { const d = groundDepth(c, rowAt(c, c.dp + fwd)); assert.ok(Math.abs(d - c.dp - fwd) < 0.5, `level ${l} fwd ${fwd}: ${d - c.dp}`); }
  }
  assert.ok(Number.isNaN(groundDepth(scoutCamera(CLOSE, 4, aspect), 20)));
  assert.ok(groundDepth(scoutCamera(CLOSE, 5, aspect), 0) > 0, 'no sky left at the map');
});

test('mid-fade the map terrain lies where the world has the same ground', () => {
  // A sheet whose colours say which spot they are: read them back off the painted picture.
  const sheet = (scale: number): Sheet => {
    const view = alignedView(P, UP, shape, undefined, scale), px = new Uint32Array(viewW(view) * viewH(view));
    for (let i = 0; i < px.length; i++) px[i] = 1 + i;
    return { view, tpp: RADIUS / viewK(view), px };
  };
  const sheets = [1, 4, 16].map(sheet), W = 360, H = 640, out = new Uint32Array(W * H);
  const one = (s: Sheet, id: number) => unprojectGlobe(s.view, (id - 1) % viewW(s.view) + 0.5, Math.floor((id - 1) / viewW(s.view)) + 0.5)!;
  for (const l of [4.15, 4.3, 4.6, 5]) {
    const c = scoutCamera(CLOSE, l, aspect);
    let seen = 0;
    for (const [lat, fwd] of GRID) {
      const x = colAt(c, c.dp + fwd, lat), y = rowAt(c, c.dp + fwd);
      if (x < 1 || x > VW - 1 || y < 1 || y > VH - 1) continue;
      seen++;
      const off = sheets.map(s => { paintSheets(out, W, H, c, P, UP, [s]); const id = out[Math.floor(y * 2) * W + Math.floor(x * 2)]; return id ? angle(one(s, id), spot(lat, fwd)) * RADIUS / s.tpp : 0; });
      for (const o of off) assert.ok(o < 2, `level ${l} ${lat},${fwd}: ${off} sheet px off`);
    }
    assert.ok(seen >= 3);
    paintSheets(out, W, H, c, P, UP, sheets);
    if (l === 5) assert.ok(out.every(q => q !== 0), 'the whole screen is covered at the end');
  }
  assert.equal(CX, VW / 2);
});

test('sheets: got ready at the high view one at a time; a fast pull draws what is missing at once', () => {
  let drawn = 0;
  const draw = (v: GlobeView) => { drawn++; return { px: new Uint32Array(viewW(v) * viewH(v)), missing: false }; };
  const src = { render: draw, start: (v: GlobeView) => { let n = 0; return () => ++n < 5 ? null : draw(v); } };
  const slow = new MapSheets(src);
  slow.step(2, P, UP, shape, P, 0); assert.equal(drawn, 0, 'nothing at the low views');
  for (let t = 0; t < 3000; t += 16) { const before = drawn; slow.step(4, P, UP, shape, P, t); assert.ok(drawn - before <= 1); }
  assert.equal(drawn, 3); assert.ok(slow.ready);
  const fast = new MapSheets(src); drawn = 0;
  for (let i = 0; i < 5; i++) fast.step(4.3, P, UP, shape, P, i * 16);
  assert.equal(drawn, 3); assert.ok(fast.ready);
});

test('terrain drawn a little a frame comes out the same as in one go, even when the Map draws in between', () => {
  const seed = 1337, spawn = planet(seed).spawn, terrain = new GlobeTerrain(seed), explorer = new Explorer(seed, { p: spawn, f: [0, 0, 1] } as never);
  terrain.budget = Infinity;
  const small = { w: 60, h: 90, tpp: 28, x: 30, y: 70 }, v = alignedView(spawn, northAt(spawn, spawn), small, spawn), n = 60 * 90 * 4;
  const scene = { explorer, terrain, party: spawn, heading: v.u, pole: v.u, spawn, markers: [], time: 0 } as unknown as GlobeScene;
  let t = 0;
  const whole = { data: new Uint8ClampedArray(n) }, sliced = { data: new Uint8ClampedArray(n) }, other = { data: new Uint8ClampedArray(n) };
  while (renderTerrain(whole, v, { ...scene, time: t }) && t < 40) t += 2;   // rivers come in a block at a time
  const it = terrainSteps(sliced, v, { ...scene, time: t });
  let steps = 0;
  while (!it.next().done) if (++steps === 60) renderTerrain(other, { ...v, zoom: v.zoom * 3 }, { ...scene, time: t });
  assert.ok(steps > 100, `${steps} steps`);
  assert.deepEqual(sliced.data, whole.data);
});

test('two fingers turning clockwise turn the globe clockwise about its centre', () => {
  const v = alignedView(P, UP, { ...shape, x: shape.w / 2, y: shape.h / 2 }), top = unprojectGlobe(v, shape.w / 2, shape.h / 2 - 30)!;
  twistGlobe(v, Math.PI / 2);
  const m = projectGlobe(v, top)!;
  assert.ok(Math.abs(m.x - shape.w / 2 - 30) < 0.01 && Math.abs(m.y - shape.h / 2) < 0.01, 'what was on top is on the right');
  assert.ok(Math.abs(dot(v.u, v.c)) < 1e-12);
});

test('pinching back in from the handed-over zoom leaves sooner than from the closest view', () => {
  const clock = { t: 0 }, h = new MapHandoff(() => clock.t);
  h.opened(); clock.t += MAP_COOLDOWN + 0.1;
  assert.equal(h.mapZoom(1000, 1100, 1000, 1, MAP_BACK).exit, false);
  assert.equal(h.mapZoom(1000, 1150, 1000, 1, MAP_BACK).exit, true);
});

test('IDLE-128: only zooming in on the party turns the map into the game, not on the ship or a place', () => {
  const at = (c: V3): GlobeView => ({ c, u: tangent(c, UP), zoom: ZOOM_MAX, w: shape.w, h: shape.h });
  const reach = shape.w / 4, far = spot(0, 900), near = spot(6, 0);
  assert.equal(zoomsOnParty(at(P), P, reach), true, 'on the party');
  assert.equal(zoomsOnParty(at(far), P, reach, far), false, 'on a ship far away');
  assert.equal(zoomsOnParty(at(far), P, reach), false, 'the same with its card closed');
  assert.equal(zoomsOnParty(at(near), P, 1e3, near), false, 'on a ship close by, the party in view too');
  assert.equal(zoomsOnParty(at(P), P, reach, near), true, 'back on the party with the ship still picked');
  assert.equal(zoomsOnParty(at(spot(1, 0)), P, 1e3, spot(1, 0)), true, 'aboard, or right beside it');
  // The view the world hands over has the party below the middle: that still counts.
  assert.equal(zoomsOnParty(alignedView(P, UP, shape), P, Math.hypot(shape.x - shape.w / 2, shape.y - shape.h / 2) + shape.w / 10), true);
  const clock = { t: 0 }, h = new MapHandoff(() => clock.t);
  h.opened(); clock.t += MAP_COOLDOWN + 0.1;
  for (let i = 0; i < 30; i++) assert.deepEqual(h.mapZoom(1000, 1300, 1000, 1, Infinity), { zoom: 1000, exit: false });
  assert.equal(h.mapZoom(1000, 1300, 1000, 1).exit, false, 'nothing saved up for when the party is back');
});

test('world map lava keeps its color across the full animation cycle', () => {
  const terrain = new GlobeTerrain(1337);
  terrain.at = (_face, _a, _b, level) => ({ v: 5 * 16 + 4, k: level });
  const explorer = new Explorer(1337, { p: P, f: UP } as never);
  const view: GlobeView = { c: P, u: UP, zoom: 24 };
  const scene: GlobeScene = { explorer, terrain, party: P, heading: UP, pole: UP, spawn: P, markers: [], time: 0 };
  const first = { data: new Uint8ClampedArray(viewW(view) * viewH(view) * 4) };
  const frame = { data: new Uint8ClampedArray(first.data.length) };
  renderTerrain(first, view, scene);
  assert.ok(first.data.some((red, i) => i % 4 === 0 && red > 220 && first.data[i + 2] < 50), 'lava is visible');
  for (let i = 1; i <= 13; i++) {
    renderTerrain(frame, view, { ...scene, time: i / 4 });
    assert.deepEqual(frame.data, first.data, `animation frame ${i}`);
  }
});
