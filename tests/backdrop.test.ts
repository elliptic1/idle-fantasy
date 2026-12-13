// t415u: a fight at a forest's edge faced open grass; the next one, a clearing ringed by trees. In
// or beside a forest every fight now gets a seeded ring of trees behind and beside the arena.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backdropRing, BACK_ROWS, FOREST_MIN, isWooded, SIDE_X, woodsAt } from '../src/bigworld/backdrop';
import { layoutProps, Prop, type FloraInput } from '../src/bigworld/flora';
import { Tile } from '../src/bigworld/gen';
import { ihash } from '../src/bigworld/noise';
import { stageFeet } from '../src/projection';

const W = 120, H = 120;
function grid(seed: number, i0: number, j0: number, pal = 0): FloraInput {
  const n = W * H;
  const tiles = new Uint8Array(n).fill(Tile.Ground), face = new Uint8Array(n).fill(2), I = new Int32Array(n), J = new Int32Array(n), tid = new Uint32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; I[k] = i0 + x; J[k] = j0 + y; tid[k] = ihash(seed, i0 + x, j0 + y); }
  return { seed, w: W, h: H, tiles, face, i: I, j: J, palA: new Uint8Array(n).fill(pal), palB: new Uint8Array(n).fill(pal), mix: new Uint8Array(n), tid };
}

// The stage rows the world passes in: a lone foe at fwd 1.95, the heroes' arc below.
const FOE_Y = stageFeet(0, 1.95).y, HERO_Y = 241;

/** The ring covers the back across the whole width and both sides from the heroes to the back rows. */
function assertCovers(seed: number) {
  const ring = backdropRing(seed, FOE_Y, HERO_Y);
  const back = ring.filter(t => !t.side), side = ring.filter(t => t.side);
  for (const up of BACK_ROWS) {
    const row = back.filter(t => Math.abs(t.y - (FOE_Y - up)) <= 3).map(t => t.x).sort((a, b) => a - b);
    assert.ok(row[0] <= 0 && row[row.length - 1] >= 180, `seed ${seed}: row ${up} spans the screen (${row[0]}..${row[row.length - 1]})`);
    for (let i = 1; i < row.length; i++) assert.ok(row[i] - row[i - 1] <= 34, `seed ${seed}: row ${up} has no gap (${row[i - 1]} -> ${row[i]})`);
    for (const t of back) assert.ok(t.y < FOE_Y - 8, 'back rows stand behind the foes');
  }
  for (const [xa, xb] of SIDE_X) {
    const col = side.filter(t => t.x >= xa && t.x <= xb).map(t => t.y).sort((a, b) => b - a);
    assert.ok(col.length >= 4 && col[0] >= HERO_Y - 1 && col[col.length - 1] - (FOE_Y - BACK_ROWS[0]) <= 18, `seed ${seed}: side ${xa} runs from the heroes to the back rows (${col})`);
    for (let i = 1; i < col.length; i++) assert.ok(col[i - 1] - col[i] <= 18, `seed ${seed}: side ${xa} has no gap`);
  }
  // Side trees stay off the fighters: their trunks stand at the screen edges.
  for (const t of side) assert.ok(t.x < 10 || t.x > 170);
  return ring;
}

test('backdrop: deterministic per seed', () => {
  assert.deepEqual(backdropRing(42, FOE_Y, HERO_Y), backdropRing(42, FOE_Y, HERO_Y));
  assert.notDeepEqual(backdropRing(42, FOE_Y, HERO_Y), backdropRing(43, FOE_Y, HERO_Y));
});

test('backdrop: 10 seeded forest fights, inside and at the edges, all get trees across the back and both sides', () => {
  // Find fight spots in a seeded flora layout: five at grove edges (few trees around), five inside.
  const inp = grid(11, 5000, 5000), props = layoutProps(inp);
  const edges: number[][] = [], inside: number[][] = [];
  for (let y = 10; y < H - 10; y += 2) for (let x = 10; x < W - 10; x += 2) {
    if (props[y * W + x]) continue;
    const n = woodsAt(props, W, H, x, y);
    if (n >= FOREST_MIN && n <= 14 && edges.length < 5) edges.push([x, y, n]);
    if (n >= 20 && inside.length < 5) inside.push([x, y, n]);
  }
  assert.equal(edges.length, 5, 'found forest-edge spots');
  assert.equal(inside.length, 5, 'found spots inside a forest');
  for (const [x, y, n] of [...edges, ...inside]) {
    assert.ok(isWooded(n, false), `spot ${x},${y} (${n} trees around) counts as wooded`);
    assertCovers(inp.tid[y * W + x] as number);
  }
});

test('backdrop: open country gets no ring; the forest biome always does', () => {
  const inp = grid(11, 5000, 5000), props = layoutProps(inp);
  let open = 0;
  for (let y = 10; y < H - 10; y += 3) for (let x = 10; x < W - 10; x += 3) {
    const n = woodsAt(props, W, H, x, y);
    if (n === 0) { open++; assert.equal(isWooded(n, false), false); }
  }
  assert.ok(open > 5, 'some open meadow in the layout');
  assert.equal(isWooded(0, true), true, 'a fight in the forest biome always gets the ring');
  // Only trees and palms count, not rocks or reeds.
  const p = new Uint8Array(W * H).fill(Prop.Rock);
  assert.equal(woodsAt(p, W, H, 50, 50), 0);
});
