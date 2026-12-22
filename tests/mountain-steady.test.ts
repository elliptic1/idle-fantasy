// Smooth mountain crossings (Todd 2026-12-13, t685u): "They go up the zigzag path on one side and then
// start spinning around and going back and forth on the other side, and sometimes get to the top and
// turn around and go back where they came from." End to end, both ways over a range on four seeds, the
// walk makes steady progress: never more than a few tiles back from its best (walkable distance to the
// goal), no circling round one spot, no spinning on the spot, and it arrives.
// The causes this guards: the turning arc at a hairpin carried the party up the other leg (world.ts
// HAIRPIN_A); it aimed at nodes behind it or the node it stood on (nearestNode, AIM_MIN); a diagonal
// step past a terrace corner the walk could not take (path.ts cornerOk, in the planners and lineClear).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { CHUNK, generateChunk, partyTile, Tile, walkSample } from '../src/bigworld/gen';
import { flood } from '../src/bigworld/path';
import { angle, fromFace, RADIUS, tangent, tileOf, type V3 } from '../src/bigworld/sphere';

/** The crossings of tests/mountain-wide.test.ts: low ground to low ground over a range. */
const CROSSINGS: { seed: number; face: number; from: [number, number]; to: [number, number] }[] = [
  { seed: 3, face: 2, from: [799778, 758236], to: [799895, 758238] },
  { seed: 5, face: 4, from: [223488, 591250], to: [223449, 591367] },
  { seed: 7, face: 1, from: [137050, 445788], to: [136931, 445903] },
  { seed: 4242, face: 1, from: [443786, 241987], to: [443904, 242050] },
];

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
// The long route samples 300 cells a tick instead of 2 ms of wall clock: the same plan on a loaded machine.
const { LongRoute } = await import('../src/bigworld/route');
const step0 = LongRoute.prototype.step;
LongRoute.prototype.step = function (this: InstanceType<typeof LongRoute>, _ms?: number, cells?: number) { return step0.call(this, 1e9, cells ?? 300); };

function newWorld(seed: number) {
  const g = E.newGame(0, seed);
  g.heroes.forEach(h => { h.level = 30; });
  const toasts: { title: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n) : noop }) as never;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  return { w, toasts };
}

/** Walkable distance (tiles) to the goal over a window round both ends, from the world's own chunks. */
function truth(seed: number, face: number, a: [number, number], b: [number, number], margin = 40) {
  const i0 = Math.min(a[0], b[0]) - margin, j0 = Math.min(a[1], b[1]) - margin;
  const S = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) + 2 * margin + 1;
  const tiles = new Uint8Array(S * S), chunks = new Map<string, ReturnType<typeof generateChunk>>();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = i0 + x, j = j0 + y, cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), k = `${cx},${cy}`;
    let ch = chunks.get(k);
    if (!ch) { ch = generateChunk(seed, face, cx, cy); chunks.set(k, ch); }
    const o = (j - cy * CHUNK) * CHUNK + (i - cx * CHUNK);
    const t = ch.tiles[o];
    tiles[y * S + x] = t === Tile.Sea ? Tile.Cliff : partyTile(t, ch.alt[o] / 4);
  }
  const fl = flood(tiles, S, { x: b[0] - i0, y: b[1] - j0 });
  return (p: V3) => { const t = tileOf(p), x = t.i - i0, y = t.j - j0; return x < 0 || y < 0 || x >= S || y >= S ? Infinity : fl.dist[y * S + x]; };
}

/**
 * Limits: tiles walked back from its best up on the range (the summit turn-round was 17, the hairpin
 * slide up the wrong leg 9); full turns within 4 s (a hairpin is half of one; the spinning was 13-17 a
 * crossing); facing flipped more than 120 degrees within a second (one or two at each hairpin).
 */
const BACK_MAX = 5, SPINS_MAX = 3, FLIPS_MAX = 12;
/** Height (tiles) above which the walk is on the range itself (the foothill benches stand at about 7). */
const HIGH = 12;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function cross(c: (typeof CROSSINGS)[number], dir: 'there' | 'back') {
  const a = dir === 'there' ? c.from : c.to, b = dir === 'there' ? c.to : c.from;
  const from = fromFace(c.face, a[0] + 0.5, a[1] + 0.5), to = fromFace(c.face, b[0] + 0.5, b[1] + 0.5);
  const dist = truth(c.seed, c.face, a, b);
  const forward = tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
  const { w, toasts } = newWorld(c.seed);
  w.jump(from, tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]));
  w.setDestination({ id: 'x', name: 'Farside', p: to });
  let best = -Infinity, back = 0, top = 0, orbits = 0, spins = 0, flips = 0, f = 0;
  const near: { t: number; p: V3; d: number }[] = [], turns: { t: number; a: number }[] = [], heads: { t: number; f: V3 }[] = [];
  let lastF = w.game.world.f as V3;
  const o = { tile: 0, alt: 0 };
  for (; f < 300 * 30 && w.game.world.dest; f++) {
    w.nextEnemy = 1e12; w.enemy = null;   // no fights: they stop the walk and are covered elsewhere
    w.update(1 / 30, 0);
    const p = w.pos as V3, d = dist(p), t = tileOf(p);
    walkSample(c.seed, t.face, t.i, t.j, o);
    top = Math.max(top, o.alt);
    // Measure actual reversal along the crossing. A sideways detour can add route distance while
    // the party keeps moving toward the far side.
    const high = o.alt > HIGH;
    if (high) {
      const progress = dot(p, forward) * RADIUS;
      best = Math.max(best, progress);
      back = Math.max(back, best - progress);
    }
    // Spinning: more than a full turn of facing within 4 s.
    const nf = w.game.world.f as V3;
    turns.push({ t: w.clock, a: Math.acos(Math.max(-1, Math.min(1, dot(nf, lastF)))) }); lastF = nf;
    while (turns.length && turns[0].t < w.clock - 4) turns.shift();
    if (turns.reduce((s, x) => s + x.a, 0) > 2 * Math.PI) { spins++; turns.length = 0; }
    // Heading flips: facing turned more than 120° within a second while walking up on the range.
    heads.push({ t: w.clock, f: nf });
    while (heads.length && heads[0].t < w.clock - 1) heads.shift();
    if (w.moving && high && dot(nf, heads[0].f) < -0.5) { flips++; heads.length = 0; }
    // Orbiting up on the range: back within 1.5 tiles of where it stood 8-40 s ago, no nearer the goal.
    if (f % 15 === 0 && high) {
      for (const h of near) if (w.clock - h.t > 8 && w.clock - h.t < 40 && angle(h.p, p) * RADIUS < 1.5 && h.d - d < 3) { orbits++; near.length = 0; break; }
      near.push({ t: w.clock, p, d });
      while (near.length && near[0].t < w.clock - 40) near.shift();
    }
  }
  return { arrived: !w.game.world.dest && toasts.some(x => x.title === 'Arrived at Farside'), secs: f / 30, top, back, orbits, spins, flips };
}

for (const c of CROSSINGS) {
  test(`seed ${c.seed}: over the range and back, steady progress with no turning back, circling or spinning`, () => {
    for (const dir of ['there', 'back'] as const) {
      const r = cross(c, dir), name = `seed ${c.seed} ${dir}`;
      assert.ok(r.arrived, `${name}: arrived (${r.secs.toFixed(0)} s)`);
      assert.ok(r.top > 25, `${name}: over the range (up to ${r.top.toFixed(0)})`);
      assert.ok(r.back <= BACK_MAX, `${name}: never turned back on the range (${r.back.toFixed(1)} tiles back from its best)`);
      assert.equal(r.orbits, 0, `${name}: never circled round one spot`);
      assert.ok(r.spins <= SPINS_MAX, `${name}: no spinning (${r.spins} full turns within 4 s)`);
      assert.ok(r.flips <= FLIPS_MAX, `${name}: heading flips only at the hairpins (${r.flips})`);
    }
  });
}
