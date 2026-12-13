// t299u: clustered prop placement: groves, outcrops and clearings instead of a uniform sprinkle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowdAt, layoutProps, Prop, zonesAt, type FloraInput } from '../src/bigworld/flora';
import { Tile } from '../src/bigworld/gen';
import { ihash } from '../src/bigworld/noise';

const W = 160, H = 160;
function grid(seed: number, i0: number, j0: number, pal = 0, tileAt: (x: number, y: number) => number = () => Tile.Ground): FloraInput {
  const n = W * H;
  const tiles = new Uint8Array(n), face = new Uint8Array(n).fill(2), I = new Int32Array(n), J = new Int32Array(n), tid = new Uint32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    tiles[k] = tileAt(x, y); I[k] = i0 + x; J[k] = j0 + y; tid[k] = ihash(seed, i0 + x, j0 + y);
  }
  return { seed, w: W, h: H, tiles, face, i: I, j: J, palA: new Uint8Array(n).fill(pal), palB: new Uint8Array(n).fill(pal), mix: new Uint8Array(n), tid };
}

test('flora: deterministic from seed and position (stable for saves, however the chart is cut)', () => {
  const a = layoutProps(grid(7, 1000, 2000)), b = layoutProps(grid(7, 1000, 2000));
  assert.deepEqual(a, b);
  // The same tiles seen from a chart shifted by 40 cells grow the same props (away from the border).
  const c = layoutProps(grid(7, 1040, 2000));
  let same = 0, total = 0;
  for (let y = 5; y < H - 5; y++) for (let x = 45; x < W - 5; x++) { total++; if (a[y * W + x] === c[y * W + x - 40]) same++; }
  assert.equal(same, total);
  assert.notDeepEqual(layoutProps(grid(8, 1000, 2000)), a, 'another seed, another layout');
});

test('flora: clustered, not uniform: crowded groves and empty clearings', () => {
  const out = layoutProps(grid(11, 5000, 5000));
  // Count props in 8x8 blocks: a uniform sprinkle has a small spread; clusters give many empty blocks and some dense ones.
  const counts: number[] = [];
  for (let by = 0; by < H; by += 8) for (let bx = 0; bx < W; bx += 8) {
    let n = 0;
    for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) if (out[y * W + x]) n++;
    counts.push(n);
  }
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  const varc = counts.reduce((a, b) => a + (b - mean) ** 2, 0) / counts.length;
  const empty = counts.filter(n => n === 0).length / counts.length, dense = counts.filter(n => n >= 10).length;
  assert.ok(mean > 0.8, `some props at all (mean ${mean.toFixed(2)})`);
  assert.ok(varc / mean > 3, `clumped: variance/mean ${(varc / mean).toFixed(1)} (1 for a uniform sprinkle)`);
  assert.ok(empty > 0.35, `clearings: ${(empty * 100).toFixed(0)}% of blocks empty`);
  assert.ok(dense > 0, 'at least one dense grove or outcrop');
});

test('flora: groves have trees, outcrops rocks; spacing keeps props from piling up', () => {
  const inp = grid(11, 5000, 5000), out = layoutProps(inp);
  let trees = 0, rocks = 0;
  for (let k = 0; k < W * H; k++) {
    if (out[k] === Prop.Tree) trees++;
    if (out[k] === Prop.Rock) rocks++;
    if (!out[k]) continue;
    const x = k % W, y = (k / W) | 0;
    // Never two props on side-by-side tiles (the 4-neighbour rule holds even in a grove's heart).
    for (const [dx, dy] of [[1, 0], [0, 1]]) if (x + dx < W && y + dy < H) assert.equal(out[(y + dy) * W + x + dx], 0, `crowded at ${x},${y}`);
  }
  assert.ok(trees > 20 && rocks > 5, `trees ${trees}, rocks ${rocks}`);
  // Trees sit where the grove zone is strong.
  let zSum = 0, all = 0;
  for (let k = 0; k < W * H; k++) {
    const g = zonesAt(11, 2, inp.i[k] as number, inp.j[k] as number).grove;
    all += g;
    if (out[k] === Prop.Tree) zSum += g;
  }
  const atTrees = zSum / trees, overall = all / (W * H);
  assert.ok(atTrees > 3 * overall, `trees sit in groves (grove ${atTrees.toFixed(2)} at trees vs ${overall.toFixed(2)} overall)`);
});

test('flora: roads stay clear, with a tile of margin', () => {
  const inp = grid(3, 200, 300, 1, (x) => x === 80 ? Tile.Road : Tile.Forest);
  const out = layoutProps(inp);
  for (let y = 0; y < H; y++) for (const x of [79, 80, 81]) assert.equal(out[y * W + x], 0, `prop at ${x},${y}`);
  let forest = 0;
  for (let k = 0; k < W * H; k++) if (out[k]) forest++;
  assert.ok(forest > W * H * 0.12, 'a forest is still dense');
});

test('flora: biome variants (reeds in marsh, palms on sand, only the odd snow rock on snow); no peak sprites on mountains', () => {
  const kinds = (t: number) => { const s = new Set(layoutProps(grid(5, 900, 900, 0, () => t))); s.delete(0); return s; };
  assert.deepEqual([...kinds(Tile.Marsh)].filter(k => k !== Prop.Rock), [Prop.Reed]);
  assert.ok(kinds(Tile.Sand).has(Prop.Palm));
  for (const k of kinds(Tile.Snow)) assert.equal(k, Prop.SnowRock);
  assert.equal(kinds(Tile.Mountain).size, 0, 'a mountain is one massif, not a carpet of peak sprites');
  assert.equal(kinds(Tile.Sea).size, 0);
});

test('flora: crowdAt tells a clearing from a grove', () => {
  const inp = grid(11, 5000, 5000), out = layoutProps(inp);
  let minC = Infinity, maxC = 0;
  for (let y = 10; y < H - 10; y += 5) for (let x = 10; x < W - 10; x += 5) { const c = crowdAt(out, W, H, x, y, 3); minC = Math.min(minC, c); maxC = Math.max(maxC, c); }
  assert.equal(minC, 0);
  assert.ok(maxC >= 5, `a crowded grove somewhere (${maxC})`);
});

test('flora: lays out a 96x96 chart quickly', () => {
  const inp = grid(9, 7000, 7000);
  // The best of a few runs: the budget is the layout's own cost, not a busy machine's (parallel builds).
  let ms = Infinity;
  for (let r = 0; r < 7; r++) { const t0 = performance.now(); layoutProps(inp); ms = Math.min(ms, performance.now() - t0); }
  assert.ok(ms < 60, `${ms.toFixed(1)} ms for 160x160`);
});
