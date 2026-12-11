// t388u: walks route round impassable terrain (mountains, cliffs, rivers) instead of pressing
// against it; with no way through, the party goes as close as it can and says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { planRoute, type Cell } from '../src/bigworld/path';
import { LongRoute } from '../src/bigworld/route';
import { BLOCKED, CHUNK, Tile, type Chunk } from '../src/bigworld/gen';
import { fromFace, RADIUS, tileOf, type V3 } from '../src/bigworld/sphere';

const M = Tile.Mountain;
const grid = (size: number, wall: (x: number, y: number) => boolean) => {
  const t = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (wall(x, y)) t[y * size + x] = M;
  return t;
};
const walkable = (t: Uint8Array, size: number, cells: Cell[]) => cells.every(c => !BLOCKED[t[c.y * size + c.x]]);
const stepsOk = (cells: Cell[]) => cells.every((c, i) => !i || Math.max(Math.abs(c.x - cells[i - 1].x), Math.abs(c.y - cells[i - 1].y)) === 1);

test('planRoute: a goal behind a mountain range is reached round its end', () => {
  // A range across x = 20..22 from the top down to y = 33; the way round is below it.
  const S = 40, t = grid(S, (x, y) => x >= 20 && x <= 22 && y <= 33);
  const r = planRoute(t, S, { x: 5, y: 10 }, { x: 35, y: 10 });
  assert.equal(r.kind, 'goal');
  assert.deepEqual(r.cells[0], { x: 5, y: 10 });
  assert.deepEqual(r.cells.at(-1), { x: 35, y: 10 });
  assert.ok(walkable(t, S, r.cells), 'never through the mountain');
  assert.ok(stepsOk(r.cells), 'one step at a time');
  assert.ok(r.cells.some(c => c.x === 21 && c.y >= 34), 'goes round the end of the range');
});

test('planRoute: a range wider than the chart is walked round one way, and keeps to that side', () => {
  // A range across the whole chart; the goal lies beyond the chart's edge.
  const S = 48, t = grid(S, (x, y) => y >= 20 && y <= 23 && x >= 0);
  const goal = { x: 24, y: 120 };
  const a = planRoute(t, S, { x: 24, y: 10 }, goal);
  assert.equal(a.kind, 'exit');
  assert.ok(Math.abs(a.turn) > 0.3, 'a real detour');
  assert.ok(walkable(t, S, a.cells));
  for (const side of [1, -1]) {
    const r = planRoute(t, S, { x: 24, y: 10 }, goal, side);
    assert.equal(r.kind, 'exit');
    assert.equal(Math.sign(r.turn), side, `keeps to side ${side}`);
  }
  // Once the way on is open, the route goes straight for it again.
  const open = grid(S, (x, y) => y >= 20 && y <= 23 && x < 30);
  const b = planRoute(open, S, { x: 24, y: 10 }, goal, -1);
  assert.equal(b.kind, 'exit');
  assert.ok(Math.abs(b.turn) < 0.3, 'straight on through the gap');
});

test('planRoute: an unreachable destination ends at the nearest reachable point', () => {
  // The goal sits in a valley ringed by mountains.
  const S = 48, ring = (x: number, y: number) => { const d = Math.max(Math.abs(x - 30), Math.abs(y - 30)); return d >= 4 && d <= 5; };
  const t = grid(S, ring);
  const r = planRoute(t, S, { x: 6, y: 6 }, { x: 30, y: 30 }, 0, true);
  assert.equal(r.kind, 'nearest');
  const end = r.cells.at(-1)!;
  assert.ok(walkable(t, S, r.cells));
  assert.ok(Math.max(Math.abs(end.x - 30), Math.abs(end.y - 30)) === 6, `just outside the ring, got ${end.x},${end.y}`);
  // A goal on a peak: the foot of it.
  const peak = grid(S, (x, y) => Math.hypot(x - 30, y - 30) < 3);
  const p = planRoute(peak, S, { x: 6, y: 6 }, { x: 30, y: 30 }, 0, true);
  assert.equal(p.kind, 'nearest');
  assert.ok(Math.hypot(p.cells.at(-1)!.x - 30, p.cells.at(-1)!.y - 30) < 4.5);
  // A mere point on the way (free walking's course) in rock is walked round, not stopped at.
  assert.equal(planRoute(peak, S, { x: 6, y: 6 }, { x: 30, y: 30 }).kind, 'exit');
});

test('planRoute: the start cell itself may be blocked (a party standing on a cliff edge walks off)', () => {
  const S = 20, t = grid(S, (x, y) => x === 5 && y === 5);
  const r = planRoute(t, S, { x: 5, y: 5 }, { x: 15, y: 5 });
  assert.equal(r.kind, 'goal');
  assert.ok(walkable(t, S, r.cells.slice(1)));
});

// ---- the live walk -------------------------------------------------------------------------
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

/** A World on open ground whose terrain is `wall(di, dj)` (tile offsets from home on its face). */
function flatWorld(wall: (di: number, dj: number) => boolean) {
  const g = E.newGame(0, 4242);
  g.heroes.forEach(h => { h.level = 30; });
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  const home = tileOf(w.pos as V3);
  const cache = new Map<string, Chunk>();
  w.chart.chunk = (face: number, cx: number, cy: number): Chunk => {
    const key = `${face}:${cx}:${cy}`;
    let c = cache.get(key);
    if (c) return c;
    const n = CHUNK * CHUNK;
    c = { face, cx, cy, tiles: new Uint8Array(n), biome: new Uint8Array(n), palA: new Uint8Array(n), palB: new Uint8Array(n), mix: new Uint8Array(n), alt: new Uint8Array(n), pois: [] };
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      if (face === home.face && wall(cx * CHUNK + x - home.i, cy * CHUNK + y - home.j)) c.tiles[y * CHUNK + x] = M;
    }
    cache.set(key, c);
    return c;
  };
  w.chart.rebuild(w.pos);
  w.walkChart.rebuild(w.pos);   // the party's walking chart (stream.ts PLAN_WIN) reads the same chunks
  // The long-range planner samples the same made-up land.
  w.longRoute = new LongRoute(g.seed, (p: V3) => { const t = tileOf(p); return t.face === home.face && wall(t.i - home.i, t.j - home.j) ? M : Tile.Ground; });
  w.nextEnemy = 1e12; w.nextChest = 1e12;
  const at = (di: number, dj: number): V3 => fromFace(home.face, home.i + di + 0.5, home.j + dj + 0.5);
  /** Run up to `sec` seconds of play (or until done()), checking the party never stands in rock. */
  const run = (sec: number, done: () => boolean) => {
    let inRock = 0;
    for (let f = 0; f < sec * 30 && !done(); f++) {
      w.nextEnemy = 1e12; w.nextChest = 1e12; w.treasure = null;
      w.update(1 / 30, 0);
      if (w.chart.blocked(w.pos)) inRock++;
    }
    return inRock;
  };
  return { w, g, toasts, at, run };
}

test('Walk there: a destination behind a range far wider than the chart is reached round its end', () => {
  // A range 4 tiles deep, 30 tiles ahead, from 400 tiles to one side to 110 to the other: it fills
  // the whole 96-tile chart, so the old planner pressed the party against it for good.
  const { w, toasts, at, run } = flatWorld((di, dj) => dj >= 30 && dj <= 33 && di >= -400 && di <= 110);
  const dest = at(0, 60);
  w.setDestination({ id: 'far', name: 'Farside', p: dest });
  const left = () => Math.acos(Math.min(1, w.pos[0] * dest[0] + w.pos[1] * dest[1] + w.pos[2] * dest[2])) * RADIUS;
  const inRock = run(600, () => !w.game.world.dest);
  assert.equal(inRock, 0, 'never inside the mountain');
  assert.ok(!w.game.world.dest, `arrived (still ${left().toFixed(1)} tiles away)`);
  // Round the near end (~110 tiles over, ~300 tiles of walking): not along the wall the long way
  // or back and forth (the old planner took over 500 s here).
  assert.ok(w.clock < 220, `took ${w.clock.toFixed(0)} s`);
  assert.ok(left() < 6);
  assert.ok(toasts.some(t => t.title === 'Arrived at Farside'));
  assert.ok(!toasts.some(t => t.title === 'No way through'));
});

test('Walk there: a destination walled in by mountains -> as close as possible, then a short message', () => {
  // The destination is in a valley ringed by mountains 25 tiles ahead.
  const { w, toasts, at, run } = flatWorld((di, dj) => { const d = Math.max(Math.abs(di), Math.abs(dj - 25)); return d >= 4 && d <= 6; });
  const dest = at(0, 25);
  w.setDestination({ id: 'walled', name: 'Hidden Vale', p: dest });
  const inRock = run(120, () => !w.game.world.dest);
  assert.equal(inRock, 0);
  assert.ok(!w.game.world.dest, 'the walk is let go');
  const msg = toasts.filter(t => t.title === 'No way through');
  assert.equal(msg.length, 1, 'said once');
  assert.match(msg[0].detail, /Hidden Vale/);
  const left = Math.acos(Math.min(1, w.pos[0] * dest[0] + w.pos[1] * dest[1] + w.pos[2] * dest[2])) * RADIUS;
  assert.ok(left < 10, `waits by the ring (${left.toFixed(1)} tiles from the goal)`);
});

test('Free walking into a long range: the party walks along and round it, never pressed against it', () => {
  // The same wide range across the intended heading; no destination.
  const { w, at, run } = flatWorld((di, dj) => dj >= 30 && dj <= 33 && di >= -400 && di <= 110);
  const ahead = at(0, 200), p0 = w.pos as V3;
  // Face the range: the intended great circle runs straight through it.
  const f: V3 = [ahead[0] - p0[0], ahead[1] - p0[1], ahead[2] - p0[2]];
  const d = f[0] * p0[0] + f[1] * p0[1] + f[2] * p0[2];
  const t: V3 = [f[0] - d * p0[0], f[1] - d * p0[1], f[2] - d * p0[2]];
  const n = Math.hypot(...t);
  w.jump(p0, [t[0] / n, t[1] / n, t[2] / n]);
  w.nextEnemy = 1e12;
  const marks: V3[] = [];
  let k = 0;
  const inRock = run(240, () => { if (k++ % 600 === 0) marks.push([...w.pos] as V3); return false; });
  assert.equal(inRock, 0);
  const tiles = (a: V3, b: V3) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * RADIUS;
  // Every 20 s the party is somewhere new (pressed against rock it would stay put; a stop at a
  // scenic spot on the way is a few seconds).
  for (let i = 1; i < marks.length; i++) assert.ok(tiles(marks[i - 1], marks[i]) > 10, `20 s window ${i}: moved only ${tiles(marks[i - 1], marks[i]).toFixed(1)} tiles`);
  // And it got past the range in the end.
  const h = tileOf(w.pos as V3), home = tileOf(p0);
  assert.ok(h.j - home.j > 33, `beyond the range (dj ${h.j - home.j}, di ${h.i - home.i})`);
});
