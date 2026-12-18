// Mountain crossings (Todd 2026-12-12, near The Needle Rock on the way to Brookmere): the party walked
// up a mountainside, found no way on, walked back down, and up again. The long route (route.ts) is now
// checked tile by tile (the crossing pass) with the walk's own rules, the walk refuses the same steps
// the planners refuse, and chests and foes up on unreachable ledges are let go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, CHUNK, planet, Tile, walkSample, type Chunk } from '../src/bigworld/gen';
import { flood, tooSteep, TILE_COST } from '../src/bigworld/path';
import { LongRoute } from '../src/bigworld/route';
import { angle, fromFace, RADIUS, tangent, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';

const seed = 4242;
planet(seed);
// A range on face 1 near this seed's spawn region with a switchback trail over it (tests/mountains4).
const FACE = 1, CI = 443375, CJ = 242360;
const at = (di: number, dj: number) => tileCenter(FACE, CI + di, CJ + dj);

/** Tile class and altitude (quarter tiles) of the tile under p, as the chunks have them (minus water). */
const sampleAt = (p: V3) => { const t = tileOf(p), o = { tile: 0, alt: 0 }; walkSample(seed, t.face, t.i, t.j, o); return { tile: o.tile, q: Math.round(o.alt * 4) }; };

/** Every step of a route of points ~1 tile apart is walkable: no blocked tile, no step steeper than the planners allow. */
function walkableSteps(path: V3[]) {
  let bad = 0;
  let prev = sampleAt(path[0]), pt = tileOf(path[0]);
  for (let n = 1; n < path.length; n++) {
    const t = tileOf(path[n]), s = sampleAt(path[n]);
    if (t.i === pt.i && t.j === pt.j) continue;
    const diag = t.i !== pt.i && t.j !== pt.j;
    if (BLOCKED[s.tile] || tooSteep([prev.q, s.q], 0, 1, diag)) bad++;
    prev = s; pt = t;
  }
  return bad;
}

test('long route over a real range: checked tile by tile, every step walkable, end to end', () => {
  for (const [a, b, c, d] of [[0, -150, -60, 150], [-120, -40, 120, -40]]) {
    const L = new LongRoute(seed);
    L.request(at(a, b), at(c, d), 0, true);
    let frames = 0;
    while (!L.step(4) && frames < 5000) frames++;
    assert.equal(L.state, 'ready');
    assert.ok(L.fine, 'the crossing was checked on the tiles');
    assert.equal(walkableSteps(L.path), 0, `route ${[a, b, c, d]} has no blocked tile or wall of rock in it`);
    if (L.plan!.kind === 'goal') assert.ok(angle(L.path.at(-1)!, at(c, d)) * RADIUS < 2, 'ends at the goal');
  }
});

test('crossing pass: a trail corridor that dead-ends at a wall is planned round, not up and back', () => {
  // Made-up land: a range across the way (dj 30..40) from far left to di 110. The coarse grid sees a
  // trail corridor through it at di -8..8 (passable, as gen.trailCorridor would say), but on the tiles
  // that trail climbs to a ledge and stops at a sheer wall: no way through there.
  const wall = (di: number, dj: number) => dj >= 30 && dj <= 40 && di >= -400 && di <= 110;
  const rel = (p: V3) => { const t = tileOf(p); return { di: t.i - CI, dj: t.j - CJ }; };
  const L = new LongRoute(seed,
    p => { const r = rel(p); return wall(r.di, r.dj) ? Tile.Mountain : Tile.Ground; },
    p => { const r = rel(p); return wall(r.di, r.dj) && Math.abs(r.di) <= 8; },
    (face, i, j, out) => {
      const di = i - CI, dj = j - CJ;
      out.alt = 0; out.tile = Tile.Ground;
      if (face !== FACE || !wall(di, dj)) return;
      // The dead-end trail: up 0.8 a tile to dj 36, then the wall.
      if (Math.abs(di) <= 8 && dj <= 36) { out.tile = Tile.Road; out.alt = (dj - 29) * 0.8; return; }
      out.tile = Tile.Mountain;
    });
  const from = at(0, 0), to = at(0, 80);
  L.request(from, to, 0, true);
  while (!L.step(50)) { /* build */ }
  assert.equal(L.plan!.kind, 'goal');
  assert.ok(L.fine && L.tries > 1, `planned again after the dead end (${L.tries} tries)`);
  for (const p of L.path) { const r = rel(p); assert.ok(!wall(r.di, r.dj), `never into the range (${r.di}, ${r.dj})`); }
  assert.ok(L.path.some(p => rel(p).di > 110), 'round the end of the range');
});

// ---- the live walk ---------------------------------------------------------------------------
const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

function newWorld() {
  const g = E.newGame(0, seed);
  g.heroes.forEach(h => { h.level = 30; });
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  return { w, toasts };
}

/** Walkable distance (tiles) to `goal` over a tile window round both ends: the ground truth of progress. */
function truth(a: V3, b: V3, margin = 40) {
  const ta = tileOf(a), tb = tileOf(b);
  const i0 = Math.min(ta.i, tb.i) - margin, j0 = Math.min(ta.j, tb.j) - margin;
  const S = Math.max(Math.abs(ta.i - tb.i), Math.abs(ta.j - tb.j)) + 2 * margin + 1;
  const tiles = new Uint8Array(S * S), alt = new Uint8Array(S * S), o = { tile: 0, alt: 0 };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    walkSample(seed, FACE, i0 + x, j0 + y, o);
    tiles[y * S + x] = o.tile; alt[y * S + x] = Math.max(0, Math.min(255, Math.round(o.alt * 4)));
  }
  const fl = flood(tiles, S, { x: tb.i - i0, y: tb.j - j0 }, S * S, alt, TILE_COST);
  return (p: V3) => { const t = tileOf(p), x = t.i - i0, y = t.j - j0; return x < 0 || y < 0 || x >= S || y >= S ? Infinity : fl.dist[y * S + x]; };
}

test('Walk there across a mountain range: steady progress, no climbing up and back down, arrives', () => {
  // Across the range at a slant (it needs the trail or a long way round), and along it.
  for (const [a, b, c, d, limit] of [[0, -150, 0, 120, 360], [-120, -40, 120, -40, 300]]) {
    const from = at(a, b), to = at(c, d), dist = truth(from, to);
    const { w, toasts } = newWorld();
    // Side trips (wander spots, a chat with a ranger) are walks off the way on purpose: off here, so
    // the trace is the crossing alone.
    w.pickWander = () => null; w.npcGoal = () => null;
    w.jump(from, tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]));
    w.setDestination({ id: 'x', name: 'Farside', p: to });
    const trace: { t: number; i: number; j: number; alt: number; d: number }[] = [];
    let nextT = 0, inRock = 0;
    for (let f = 0; f < limit * 30 && w.game.world.dest; f++) {
      w.nextEnemy = 1e12; w.nextChest = 1e12; w.treasure = null;
      w.update(1 / 30, 0);
      if (w.chart.blocked(w.pos)) inRock++;
      if (w.clock >= nextT) {
        nextT = w.clock + 1;
        const t = tileOf(w.pos as V3);
        trace.push({ t: w.clock, i: t.i, j: t.j, alt: sampleAt(w.pos as V3).q / 4, d: dist(w.pos as V3) });
      }
    }
    const name = `${[a, b, c, d]}`;
    assert.equal(inRock, 0, `${name}: never inside rock`);
    assert.ok(!w.game.world.dest && toasts.some(t => t.title === 'Arrived at Farside'), `${name}: arrived (t ${w.clock.toFixed(0)} s)`);
    assert.ok(trace.every(s => s.d < Infinity), `${name}: every second on ground connected to the goal`);
    // Monotonic progress: the walkable distance left never rises more than a little over its best so far.
    let best = Infinity, back = 0;
    for (const s of trace) { best = Math.min(best, s.d); back = Math.max(back, s.d - best); }
    assert.ok(back <= 12, `${name}: walked ${back.toFixed(1)} tiles back from its best`);
    // No climb then back down to where it was (the oscillation): never back within 6 tiles of a spot
    // left 25+ s earlier with a climb of 6+ tiles in between.
    for (let n = 0; n < trace.length; n++) for (let m = 0; m < n - 25; m++) {
      if (Math.hypot(trace[n].i - trace[m].i, trace[n].j - trace[m].j) > 6) continue;
      let top = 0;
      for (let k = m; k <= n; k++) top = Math.max(top, trace[k].alt);
      assert.ok(top - Math.max(trace[n].alt, trace[m].alt) <= 6, `${name}: up ${top.toFixed(0)} and back down to (${trace[n].i - CI}, ${trace[n].j - CJ}) at ${trace[n].t.toFixed(0)} s`);
    }
  }
});

test('a chest up on a ledge the party cannot reach is left, not walked under up and down', () => {
  // Flat land with a plateau 6 tiles up (sheer sides: steps no walk takes) 8 tiles ahead.
  const { w } = newWorld();
  const home = tileOf(w.pos as V3);
  const ledge = (di: number, dj: number) => Math.abs(di) <= 3 && dj >= 6 && dj <= 12;
  const cache = new Map<string, Chunk>();
  w.chart.chunk = (face: number, cx: number, cy: number): Chunk => {
    const key = `${face}:${cx}:${cy}`;
    let c = cache.get(key);
    if (c) return c;
    const n = CHUNK * CHUNK;
    c = { face, cx, cy, tiles: new Uint8Array(n), biome: new Uint8Array(n), palA: new Uint8Array(n), palB: new Uint8Array(n), mix: new Uint8Array(n), alt: new Uint8Array(n), pois: [] };
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) if (face === home.face && ledge(cx * CHUNK + x - home.i, cy * CHUNK + y - home.j)) c.alt[y * CHUNK + x] = 24;
    cache.set(key, c);
    return c;
  };
  const p0: V3 = fromFace(home.face, home.i + 0.5, home.j + 0.5);
  const far = fromFace(home.face, home.i + 0.5, home.j + 40.5);
  w.jump(p0, tangent(p0, [far[0] - p0[0], far[1] - p0[1], far[2] - p0[2]]));
  w.chart.rebuild(w.pos); w.walkChart.rebuild(w.pos);
  const chest = fromFace(home.face, home.i + 0.5, home.j + 9.5);
  assert.equal(w.reachable(chest), false, 'the ledge is out of reach');
  assert.equal(w.reachable(fromFace(home.face, home.i + 6.5, home.j + 9.5)), true, 'the ground beside it is not');
  w.treasure = { p: chest, tier: 1, tapped: true };
  if (process.env.DBG) w.dlog.onAdd = (e: { kind: string; msg: string }) => console.log(`[${w.clock.toFixed(1)}] ${e.kind}: ${e.msg}`);
  let onLedge = 0;
  for (let f = 0; f < 30 * 30 && w.treasure; f++) {
    w.nextEnemy = 1e12;
    w.update(1 / 30, 0);
    const t = tileOf(w.pos as V3);
    if (ledge(t.i - home.i, t.j - home.j)) onLedge++;
  }
  assert.equal(w.treasure, null, 'the chest was let go');
  assert.equal(onLedge, 0, 'and the party never climbed the wall to it');
  assert.ok(w.clock < 20, `within ${w.clock.toFixed(1)} s`);
});

test('a broad ridge with no usable crossing sends the party around its end', () => {
  // The coarse samples miss a sheer step spanning many cells. Every apparent
  // crossing fails, but there is level ground round the east end.
  const L = new LongRoute(seed, () => Tile.Ground, undefined, (face, i, j, out) => {
    out.tile = Tile.Ground;
    out.alt = face === FACE && i <= CI + 55 && j >= CJ + 30 && j <= CJ + 40 ? 8 : 0;
  });
  L.request(at(0, 0), at(0, 100), 0, true);
  while (!L.step(50)) { /* build */ }
  assert.equal(L.plan!.kind, 'goal');
  assert.ok(L.path.some(p => tileOf(p).i > CI + 55));
  for (const p of L.path) {
    const { i, j } = tileOf(p);
    assert.ok(i > CI + 55 || j < CJ + 30 || j > CJ + 40);
  }
});
