// Player report, 2026-12-24: "I need to be able to tap on landmarks and have the party walk to it. My taps
// are going directly through them." Near landmarks had no tap box on foot, 3D chunk landmarks (landmark3d.ts)
// had none from afar either, and a hit only held the heading for a while. These tests draw real frames, work
// out where the landmark stands on screen from the camera, and tap there through World.tap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, CHUNK, landmarkOfChunk, structsOfChunk, structureStep, terrain, WATER, type Poi } from '../src/bigworld/gen';
import { errandId, errandTown } from '../src/bigworld/vehicle-quests';
import { worldAdapter } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
import { unknownName } from '../src/bigworld/known-names';
import { homeOf, placesOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { peekStructure } from '../src/bigworld/structures';
import { colAt, pxAt, rowAt } from '../src/bigworld/view3d';
import { YAW_PX } from '../src/bigworld/lookaround';
import { vitalsOf } from '../src/vitals';

const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
// Chart and layout budgets run by performance.now(): a slow fake clock makes them fixed work (steer-hold.test.ts).
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');

const SEED = 7, DT = 1 / 30, CSS = 2;
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
type Place = Pick<Poi, 'id' | 'name' | 'p'> & { kind: string; tier?: string; n?: number };
type Mark = { lm: { id?: string; name: string }; d: number; box: { x: number; y: number; w: number; h: number } };

const home = homeOf(SEED).p, at = tileOf(home);
const landmarks: Place[] = [];
for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
  const q = landmarkOfChunk(SEED, at.face, Math.floor(at.i / CHUNK) + dx, Math.floor(at.j / CHUNK) + dy);
  if (q) landmarks.push(q);
}
const landmark = (name: string) => { const q = landmarks.find(x => x.name === name); assert.ok(q, `${name} is near home`); return q!; };

/** A spot `d` tiles off q with clear ground all the way to its foot (`clear` tiles off its middle). */
function spotOff(q: Place, d: number, clear: number): V3 {
  for (let a = 0; a < 16; a++) {
    const f = turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), a * Math.PI / 8);
    // Nor a waterfall or cave rising between the camera (behind the party) and the landmark.
    const back = walk(q.p, f, d + 16).p, bt = tileOf(back);
    let ok = !structsOfChunk(SEED, bt.face, Math.floor(bt.i / CHUNK), Math.floor(bt.j / CHUNK)).some(x => x.id.startsWith('form:') && tiles(x.p, back) < 16);
    for (let e = clear; e <= d + 4 && ok; e++) { const t = terrain(SEED, walk(q.p, f, e).p); ok = !BLOCKED[t] && !WATER[t]; }
    if (ok) return walk(q.p, f, d).p;
  }
  throw new Error(`no open way to ${q.name}`);
}

/** The party `d` tiles off q on open ground, facing it, a few frames drawn. */
function scene(q: Place, d: number, clear = 9, zoom = 0, walkSet = () => {}) {
  structureStep(SEED, q, 1e9);
  const g = E.newGame(0, SEED);
  let walks = 0;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: (_t, k) => k === 'walkSet' ? () => { walks++; walkSet(); } : () => {} }) as never);
  const W = w as unknown as Record<string, any>;
  const quiet = () => { W.battle = null; W.enemy = null; W.treasure = null; W.nextEnemy = W.nextChest = 1e9; };
  const p = spotOff(q, d, clear);
  w.jump(p, tangent(p, [q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]]));
  W.zoom = W.zoomGoal = zoom;
  quiet();
  for (let i = 0; i < 3; i++) w.draw();
  assert.equal(w.destination, null);
  /** A tap at a frame spot (the frame is drawn lifted). */
  const tap = (x: number, y: number) => w.tap(x, y - Math.round(W.lift), CSS);
  /** Where q stands on screen by the camera alone: its foot, and its middle half way up. */
  const seen = () => {
    const c = W.chart.toChart(q.p), cam = W.camera, k = W.g3.toCam(c.x, c.y), rel = W.g3.altAt(W.chart, c.x, c.y) - W.h0;
    const top = peekStructure(SEED, q.id)!.top;
    return { x: colAt(cam, k.d, k.lat) as number, foot: rowAt(cam, k.d, rel) as number, mid: rowAt(cam, k.d, rel + top / 2) as number, px: pxAt(cam, k.d) as number };
  };
  const mark = () => (W.marks as Mark[]).find(m => m.lm.id === q.id);
  return { g, w, W, tap, seen, mark, quiet, walks: () => walks };
}
type Scene = ReturnType<typeof scene>;

function walksTo(s: Scene, q: Place, x: number, y: number, what: string, told = 1) {
  const n = s.walks();
  assert.equal(s.tap(x, y), true, `${what}: the tap is used`);
  assert.equal(s.w.destination?.id, q.id, `${what}: the party walks to ${q.name}`);
  assert.equal(s.w.steerHold, null, `${what}: a destination, not a held heading`);
  assert.equal(s.walks(), n + told, `${what}: head to quest is ${told ? 'told' : 'left alone'}`);
}

for (const [name, d] of [["The Giant's Chair", 22], ['The Lone Willow', 25], ['The Beacon Hill', 25], ["The Hermit's Bell", 20]] as const) {
  test(`a near 3D landmark: ${name}, ${d} tiles off, tapped on its middle`, () => {
    const q = landmark(name), s = scene(q, d), at = s.seen();
    walksTo(s, q, at.x, at.mid, 'its middle');
  });
}

test('a finger\'s width off a small landmark still counts (near in the wide view, and far off)', () => {
  for (const [name, d, zoom] of [["The Queen's Throne", 42, 1], ["The Queen's Throne", 84, 0]] as const) {
    const q = landmark(name), s = scene(q, d, 9, zoom), at = s.seen(), b = s.mark()?.box;
    assert.ok(b, `${d} tiles off: it has a tap box`);
    assert.ok(Math.abs(b.x + b.w / 2 - at.x) < b.w / 3 && b.y < at.mid && b.y + b.h > at.mid, 'the box is where it stands');
    assert.ok(b.w * CSS < 48, `it is small: ${(b.w * CSS).toFixed(0)} CSS px`);
    const x = b.x + b.w / 2 + 24 / CSS - 1;
    walksTo(s, q, x, b.y + b.h / 2, `${((x - b.x - b.w) * CSS).toFixed(0)} CSS px beside it, ${d} tiles off`);
  }
});

test('a 3D landmark toward the end of the near ground, and past it (the far pass)', () => {
  const kinds = new Set<string>();
  for (const name of ['The Lone Willow', "The Giant's Chair", 'The Beacon Hill']) for (const d of [48, 66, 75]) {
    const q = landmark(name), s = scene(q, d), at = s.seen();
    assert.ok(s.W.chart.pois.some((x: Poi) => x.id === q.id), 'on the chart');
    kinds.add(s.W.g3.voxel.has(q.id) ? 'blocks' : 'far pass');
    walksTo(s, q, at.x, at.mid, `${name}, ${d} tiles off`);
  }
  assert.deepEqual([...kinds].sort(), ['blocks', 'far pass'], 'both ways of drawing it were tried');
});

test('a near town and a near castle, from outside the walls', () => {
  for (const kind of ['town', 'castle']) {
    const q = placesOf(SEED).filter(x => x.kind === kind).sort((a, b) => tiles(a.p, home) - tiles(b.p, home))[0] as Place;
    structureStep(SEED, q, 1e9);
    const R = peekStructure(SEED, q.id)!.R, s = scene(q, R + 14, R + 4), at = s.seen();
    walksTo(s, q, at.x, at.mid, `the ${kind}`);
  }
});

for (const name of ['Castle Dawnhold', 'Amberhollow', 'Frostwatch']) for (const d of [40, 60]) {
  test(`${name}, ${d} tiles off: the foot of its front wall is tapped too, the ground before it steers`, () => {
    const q = placesOf(SEED).find(x => x.name === name) as Place;
    structureStep(SEED, q, 1e9);
    const st = peekStructure(SEED, q.id)!, s = scene(q, d, st.R + 6), { W } = s, cam = W.camera;
    const o = W.chart.structs.find((x: any) => x.s.id === q.id);
    /** Screen spot of a chart point on the ground, and its depth. */
    const ground = (x: number, y: number) => { const c = W.g3.toCam(x, y); return { d: c.d as number, x: colAt(cam, c.d, c.lat) as number, y: rowAt(cam, c.d, W.g3.altAt(W.chart, x, y) - W.h0) as number }; };
    // The nearest walls and towers in the middle of the view, at the row their own middle stands on: low on their face.
    const front = st.elems.filter(e => !e.open && e.z0 <= 0).map(e => ({ ...ground(o.ox + e.cx, o.oy + e.cy), bound: e.bound }))
      .filter(e => e.x > 50 && e.x < 130).sort((a, b) => a.d - b.d).slice(0, 3);
    const near = W.g3.toChart(front[0].d - front[0].bound - d / 8, 0), g = ground(near.x, near.y);
    const b = s.mark()!.box, low = b.y + b.h;
    assert.ok(front.every(e => low >= e.y), `the box reaches down to the wall's foot: ${low.toFixed(0)}`);
    assert.ok(low < g.y, `and not onto the ground before it: ${low.toFixed(0)}, ${g.y.toFixed(0)}`);
    if (name === 'Frostwatch') return;   // from here a nearer landmark stands before it and takes the taps
    for (const e of front) { s.w.clearDestination(); walksTo(s, q, e.x, e.y, `low on the wall at ${e.x.toFixed(0)}, ${e.y.toFixed(0)}`); }
    // Open ground a few tiles before the nearest of them (more far off, where a tile is a pixel high).
    s.w.clearDestination();
    assert.equal(s.tap(g.x, g.y), true);
    assert.equal(s.w.destination, null, 'the ground in front is not the place');
    assert.ok(s.w.steerHold, 'it steers');
  });
}

test('the party gets there: found, and the destination is done', t => {
  for (const name of ["The Giant's Chair", 'The Beacon Hill', "The Hermit's Bell", 'The Standing Stones']) {
    const q = landmark(name), s = scene(q, 25, 14), at = s.seen();
    walksTo(s, q, at.x, at.mid, name);
    let found = -1, done = -1, looking = 0, f = 0;
    for (; f < 30 * 120 && (found < 0 || done < 0); f++) {
      s.w.update(DT, 0); s.quiet();
      if (s.W.arrival || s.W.inside) looking += DT;   // stood admiring it (arrival.ts), or in there finding what claims it (landmark-interior.ts)
      if (found < 0 && s.W.explorer.known(q.id)) found = f * DT;
      if (done < 0 && !s.w.destination) done = f * DT;
    }
    const off = tiles(s.W.pos, q.p), R = peekStructure(SEED, q.id)!.R;
    t.diagnostic(`${name} (R ${R.toFixed(1)}): found after ${found.toFixed(1)} s, arrived after ${done.toFixed(1)} s, ${off.toFixed(1)} tiles off its middle`);
    assert.ok(found >= 0, `${name} found`);
    assert.ok(done >= 0, `${name}: arrived`);
    // At its foot, not after pacing round it for a way to its middle.
    assert.ok(Math.abs(done - found) - looking < 3, `${name}: found at ${found.toFixed(1)} s but arrived at ${done.toFixed(1)} s`);
    assert.ok(off < R + 8, `${name}: ${off.toFixed(1)} tiles off`);
  }
});

test('with heroes on the sled and a healer far off, the party still arrives and does not walk round it for good (Todd 2026-12-27)', () => {
  const q = landmark('The Beacon Hill'), s = scene(q, 25, 14), v = vitalsOf(s.g);
  const down = () => { for (const i of [2, 3]) { v.ko[i] = true; v.hp[i] = 0; } };
  down();
  s.w.setDestination({ id: q.id, name: q.name, p: q.p });
  let healing = false, done = -1;
  for (let f = 0; f < 30 * 60 && done < 0; f++) {
    s.w.update(DT, 0); s.quiet(); down();
    healing ||= !!s.W.healGoal;
    if (!s.w.destination) done = f * DT;
  }
  assert.ok(healing, 'a healer is on its mind');
  assert.ok(done >= 0, 'arrived');
});

test('open ground well away from any landmark is still a steer', () => {
  const s = scene(landmark("The Giant's Chair"), 25);
  // Low in the view, to the side: ground a few tiles ahead of the party.
  let spot: [number, number] | null = null;
  for (let y = 215; y > 150 && !spot; y -= 5) for (const x of [20, 160, 40, 140]) {
    if ((s.W.marks as Mark[]).every(({ box: b }) => x < b.x - 20 || x > b.x + b.w + 20 || y < b.y - 20 || y > b.y + b.h + 20)) { spot = [x, y]; break; }
  }
  assert.ok(spot, 'there is open ground on screen');
  assert.equal(s.tap(...spot), true);
  assert.equal(s.w.destination, null);
  assert.ok(s.w.steerHold, 'the heading is held');
  assert.equal(s.walks(), 0);
});

test('a monster in front of the landmark is charged, not walked past', () => {
  const q = landmark('The Beacon Hill'), s = scene(q, 25);
  s.w.qaSpawn('foe');
  s.W.enemy.p = s.W.ahead(12, 0);
  s.w.draw();
  const b = s.w.tapTargets.find(x => x.kind === 'foe')!, m = s.mark()!.box, y = b.y - b.h + 2;
  assert.ok(b.x > m.x && b.x < m.x + m.w && y > m.y && y < m.y + m.h, 'the tap is on both');
  assert.equal(s.tap(b.x, y), true);
  assert.equal(s.W.enemy.tapped, true);
  assert.equal(s.w.destination, null);
});

test('a tap on the party while it holds a heading lets go, whatever stands behind it', () => {
  const s = scene(landmark('The Beacon Hill'), 25);
  s.w.headToward(s.W.ahead(30, 10), 'the far lands', false, {});
  assert.ok(s.w.steerHold);
  // The landmark's own box reaches down behind the party here.
  const m = s.mark()!;
  m.box = { x: 40, y: 60, w: 100, h: 200 };
  assert.equal(s.tap(90, 240), true);
  assert.equal(s.w.steerHold, null);
  assert.equal(s.w.destination, null);
});

test('the story\'s own destination tapped: its walk is kept as it was', () => {
  const q = landmark("The Giant's Chair"), s = scene(q, 22), at = s.seen();
  const next = { id: 'pl:1', name: 'Next', p: home, hold: true };
  s.w.setDestination({ id: q.id, name: 'The meeting place', p: q.p, story: true, hold: true, then: [next] });
  const was = structuredClone(s.w.destination);
  s.w.headToward(s.W.ahead(30, 10), 'the far lands', true, {});
  assert.ok(s.w.steerHold);
  walksTo(s, q, at.x, at.mid, 'the story\'s place', 0);
  assert.deepEqual(s.w.destination, was);
});

test('a vehicle errand\'s town tapped on the way: the errand goes on, the main quest does not take over', () => {
  const q = placesOf(SEED).find(x => x.id === errandTown(SEED, 'ship', home).id) as Place;
  structureStep(SEED, q, 1e9);
  const R = peekStructure(SEED, q.id)!.R;
  let sys: QuestSystem | null = null;
  const s = scene(q, R + 14, R + 4, 0, () => sys?.setAutopilot(false));   // as main.ts wires it
  s.g.world!.vehicles = { m: 1, canoe: 1 };
  sys = new QuestSystem(s.g, worldAdapter(s.w as never), { now: () => 1e12 });
  sys.start();
  sys.vehicleBlocked('ship');
  assert.equal(sys.tracked?.id, errandId('ship'));
  const was = structuredClone(s.w.destination);
  assert.ok(was?.id === q.id && was.vehicle === 'ship', 'on the way to the shipwright');
  const at = s.seen();
  assert.equal(s.tap(at.x, at.mid), true);
  assert.equal(s.w.destination?.id, q.id);
  sys.tick();
  assert.deepEqual(s.w.destination, was);
  assert.equal(s.walks(), 0);
  assert.equal(sys.st.autopilot, true);
});

test('the party itself tapped, no heading held: not a landmark behind it, and the tap is left for the double-tap zoom', () => {
  const s = scene(landmark('The Beacon Hill'), 25);
  s.mark()!.box = { x: 40, y: 60, w: 100, h: 200 };
  assert.equal(s.w.steerHold, null);
  for (const [x, y] of [[90, 240], [70, 225], [110, 268]]) assert.equal(s.tap(x, y), false, `${x}, ${y}`);
  assert.equal(s.w.destination, null);
  assert.equal(s.walks(), 0);
});

test('up high at sea, a tapped mark is a plain Walk there, as before (in the air: air-landmark.test.ts)', () => {
  for (const by of ['voyage']) {
    const q = landmark("The Giant's Chair"), s = scene(q, 40), b = s.mark()!.box;
    s.w.setDestination({ id: q.id, name: q.name, p: q.p, story: true });
    (s.g.world as any)[by] = {};
    assert.equal(s.W.onFoot, false);
    assert.equal(s.W.scoutTap(b.x + b.w / 2, b.y + b.h / 2), true);
    // Not found yet, so not named yet (known-names.ts).
    assert.deepEqual(s.w.destination, { id: q.id, name: unknownName(q.kind), p: q.p }, by);
    assert.equal(s.walks(), 0, by);
  }
});

test('up high a landmark is walked to as well', () => {
  const q = landmark("The Giant's Chair"), s = scene(q, 40);
  s.W.scout.set('hill', true);
  for (let i = 0; i < 3; i++) s.w.draw();
  const at = s.seen();
  walksTo(s, q, at.x, at.mid, 'from the hilltop');
});

// Todd 2026-12-29: "when I'm looking around ... if I see a landmark or something, I think I should be able to tap on
// it and send my party there."
for (const [what, yawPx, pitchPx] of [['to the side', 110, 0], ['behind', 225, 0], ['to the left, tilted down a little', -140, 12]] as const) {
  test(`looking around: a landmark ${what} is tapped, and the camera follows from the way the view faced`, () => {
    const q = landmark("The Giant's Chair"), s = scene(q, 25), { w, W } = s;
    const draw = (n: number) => { for (let i = 0; i < n; i++) { W.clock += DT; w.draw(); s.quiet(); } };
    // The party faces so that the look's turn brings the landmark into view.
    const p = w.pos, to = tangent(p, [q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]]);
    w.jump(p, turn(p, to, -yawPx * YAW_PX)); s.quiet(); draw(3);
    w.lookPress(); w.lookDrag(yawPx, pitchPx); draw(40);
    const at = s.seen(), before = w.viewUp;
    assert.ok(Math.abs(at.x - 90) < 20, `it is in view: ${at.x.toFixed(0)}`);
    assert.equal(w.lookTap(at.x, at.mid - Math.round(W.lift), CSS), 'go');
    assert.equal(w.destination?.id, q.id);
    assert.equal(w.steerHold, null);
    assert.equal(s.walks(), 1);
    w.lookRelease();
    // No swing back to the old heading: the landmark stays in view from the first frame on.
    assert.ok(angle(before, w.viewUp) < 0.02, 'the view does not jump');
    for (let i = 0; i < 90; i++) {
      w.update(DT, 0); s.quiet(); w.draw();
      assert.ok(Math.abs(s.seen().x - 90) < 45, `frame ${i}: still in view at ${s.seen().x.toFixed(0)}`);
    }
    assert.equal(W.look.on, false);
  });
}

test('looking around: a tap on open ground, the sky or the party sends nobody anywhere', () => {
  const s = scene(landmark("The Giant's Chair"), 25), { w, W } = s;
  w.lookPress();
  W.marks = []; W.labelMarks = []; W.tapBoxes = [];
  for (const [x, y] of [[90, 170], [40, 200], [90, 20], [90, 240]]) assert.equal(w.lookTap(x, y, CSS), null, `${x}, ${y}`);
  assert.equal(w.destination, null);
  assert.equal(w.steerHold, null);
});

test('looking around: a monster tapped is charged, and a chat keeps the look on', () => {
  const s = scene(landmark("The Giant's Chair"), 25), { w, W } = s;
  w.lookPress();
  w.qaSpawn('npc'); W.marks = [];
  W.tapBoxes = [{ kind: 'npc', id: 'qa#0', x: 90, y: 200, w: 16, h: 28, d: 10 }];
  const y = 190 - Math.round(W.lift);
  assert.equal(w.lookTap(90, y, CSS), 'chat');
  assert.ok(W.talk);
  assert.equal(w.lookTap(20, y - 60, CSS), null, 'a tap beside the bubble does not end the look');
  w.qaSpawn('foe');
  W.tapBoxes = [{ kind: 'foe', id: 'foe', x: 90, y: 200, w: 20, h: 20, d: 10 }];
  assert.equal(w.lookTap(90, y, CSS), 'go');
  assert.equal(W.enemy.tapped, true);
});
