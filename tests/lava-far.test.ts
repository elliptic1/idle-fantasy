// Todd 2026-12-27, a screenshot over the lava fields from the airship: "the lava is not being drawn far enough
// away" and "it looks like it's in a rectangular pattern, like a lattice". The pools stood one per 26-tile cell,
// all alike, in the middle of their cells; and nothing past the tile chart (80 tiles) had lava at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIOME, CHUNK, generateChunk, HC, hydroReady, LAVA_BLOCK, lavaBlock, lavaBlockSteps, lavaPoolAt, nearestLand, planet, POOL_CELL, Tile } from '../src/bigworld/gen';
import { LavaFar } from '../src/bigworld/lava-far';
import { cross, norm, tangent, tileOf } from '../src/bigworld/sphere';
import { Chart } from '../src/bigworld/stream';
import { Heightfield } from '../src/bigworld/skyline';
import { scoutCamera, scoutReach } from '../src/bigworld/scoutcam';
import { camAt, rowAt, VH, VW } from '../src/bigworld/view3d';

const SEED = 7, REGION = 787, C = 10, W = C * CHUNK;
const at = tileOf(planet(SEED).regions[REGION].p), cx0 = Math.floor(at.i / CHUNK / 2) * 2 - C / 2 - 1, cy0 = Math.floor(at.j / CHUNK / 2) * 2 - C / 2 - 1;
// The very first look from afar: slices, none of which makes a whole block of hydrology (a third of a second) at once.
let slices = 0, sliceAtHydro = 0;
for (const st = lavaBlockSteps(SEED, at.face, cx0 / 2, cy0 / 2); !st.next().done;) { slices++; if (!sliceAtHydro && hydroReady(SEED, at.face, cx0 / 2, cy0 / 2)) sliceAtHydro = slices; }
// Blocks of 64 as seen from afar, before any chunk there is made; then the chunks.
const far: Uint8Array[] = [];
for (let y = 0; y < C / 2; y++) for (let x = 0; x < C / 2; x++) far.push(lavaBlock(SEED, at.face, cx0 / 2 + x, cy0 / 2 + y).mask);
const tiles = new Uint8Array(W * W), pool = new Uint8Array(W * W);
for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
  const c = generateChunk(SEED, at.face, cx0 + x, cy0 + y);
  for (let k = 0; k < c.tiles.length; k++) {
    const i = x * CHUNK + k % CHUNK, j = y * CHUNK + Math.floor(k / CHUNK);
    tiles[j * W + i] = c.tiles[k];
    if (c.tiles[k] === Tile.Lava && lavaPoolAt(SEED, at.face, cx0 * CHUNK + i, cy0 * CHUNK + j)) pool[j * W + i] = 1;
  }
}
/** The pools: size and middle of each patch of pool lava. */
const pools: { n: number; x: number; y: number }[] = [];
{
  const seen = new Uint8Array(W * W);
  for (let s = 0; s < W * W; s++) if (pool[s] && !seen[s]) {
    const q = [s]; let n = 0, x = 0, y = 0; seen[s] = 1;
    while (q.length) {
      const k = q.pop()!, i = k % W, j = (k - i) / W; n++; x += i; y += j;
      for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && b >= 0 && a < W && b < W && pool[b * W + a] && !seen[b * W + a]) { seen[b * W + a] = 1; q.push(b * W + a); }
    }
    if (n > 3) pools.push({ n, x: x / n + cx0 * CHUNK, y: y / n + cy0 * CHUNK });
  }
}

test('the test ground is a lava field', () => { assert.equal(planet(SEED).regions[REGION].palette, BIOME.Lava); assert.ok(pools.length > 30, `${pools.length} pools`); });

test('the far look makes its hydrology a little at a time', () => {
  assert.equal(LAVA_BLOCK, HC);
  assert.ok(sliceAtHydro > 300, `ready after ${sliceAtHydro} slices of ${slices}`);
});

test('the pools are not laid out in rows and columns', () => {
  // How much the pools agree on where in their cell they stand (1: all at the same spot; before the fix 0.95).
  for (const axis of ['x', 'y'] as const) {
    let c = 0, s = 0;
    for (const p of pools) { const a = p[axis] / POOL_CELL * Math.PI * 2; c += Math.cos(a); s += Math.sin(a); }
    const r = Math.hypot(c, s) / pools.length;
    assert.ok(r < 0.35, `${axis}: ${r.toFixed(2)}`);
  }
});

test('the pools vary in size: lakes, flows and small vents', () => {
  const n = pools.map(p => p.n).sort((a, b) => a - b), q = (f: number) => n[Math.floor(f * (n.length - 1))];
  assert.ok(q(0.95) > q(0.2) * 6, `from ${q(0.2)} to ${q(0.95)} tiles`);
});

test('the lava seen from afar is the lava of the tiles', () => {
  const B = LAVA_BLOCK;
  const agree = (mask: (bx: number, by: number) => Uint8Array) => {
    let both = 0, either = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const a = tiles[j * W + i] === Tile.Lava, b = mask(Math.floor(i / B), Math.floor(j / B))[(j % B) * B + i % B] === 1;
      if (a || b) either++;
      if (a && b) both++;
    }
    return both / either;
  };
  assert.ok(agree((x, y) => far[y * C / 2 + x]) > 0.75, `at a glance: ${agree((x, y) => far[y * C / 2 + x]).toFixed(2)}`);
  const now = Array.from({ length: C * C / 4 }, (_, k) => lavaBlock(SEED, at.face, cx0 / 2 + k % (C / 2), cy0 / 2 + Math.floor(k / (C / 2))).mask);
  assert.ok(agree((x, y) => now[y * C / 2 + x]) > 0.97, `once the chunks are made: ${agree((x, y) => now[y * C / 2 + x]).toFixed(3)}`);
});

test('a wide pixel shows the share of lava under it', () => {
  const lf = new LavaFar(SEED), x = (cx0 + C / 2) * CHUNK, y = (cy0 + C / 2) * CHUNK;
  for (let k = 0; k < 40; k++) { lf.begin(); lf.share(at.face, x, y, 60, 60, 1, 0, 1); lf.build(1000, true); }
  let n = 0;
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) if (tiles[(W / 2 - 32 + j) * W + W / 2 - 32 + i] === Tile.Lava) n++;
  lf.begin();
  assert.ok(Math.abs(lf.share(at.face, x, y, 64, 64, 1, 0, 1) - n / 4096) < 0.01);
  assert.ok(n > 0);
});

test('from the airship the lava goes on past the tile chart', () => {
  const g = globalThis as Record<string, any>;
  g.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  return import('../src/bigworld/ground3d').then(({ Ground3D }) => {
    const p = nearestLand(SEED, planet(SEED).regions[REGION].p, 400), chart = new Chart(SEED);
    chart.rebuild(p);
    const g3 = new Ground3D(new ImageData(new Uint8ClampedArray(VW * VH * 4), VW, VH)), hf = new Heightfield(SEED), pc = chart.toChart(p)!, h0 = g3.altAt(chart, pc.x, pc.y);
    const cam = scoutCamera(camAt(0), 3), reach = scoutReach(3, 2000, 260), fwd = norm(tangent(p, [0, 0, 1])), right = norm(cross(fwd, p));
    for (let k = 0; k < 60; k++) {
      g3.render({ cam, chart, hf, p, fwd, right, h0, sky: [[1, 2, 3], [1, 2, 3], [1, 2, 3]], haze: [70, 66, 92], fog: reach.fog, clock: 0, step: 1, far: 2000, farStep: reach.farStep });
      g3.lavaFar!.build(1000, true);
    }
    // Glowing pixels between two depths, both beyond the chart (it ends 80 tiles past the party).
    const glow = (d0: number, d1: number) => { let n = 0; for (let y = Math.round(rowAt(cam, cam.dp + d1)); y < rowAt(cam, cam.dp + d0); y++) for (let x = 0; x < VW; x++) if (g3.emit[y * VW + x] > 90) n++; return n; };
    assert.ok(glow(120, 300) > 100, `120 to 300 tiles off: ${glow(120, 300)} glowing pixels`);
    assert.ok(glow(300, 700) > 60, `300 to 700 tiles off: ${glow(300, 700)}`);
  });
});
