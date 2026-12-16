import test from 'node:test';
import assert from 'node:assert/strict';
import { baseTerrain, BLEND_BAND, BLOCKED, CHUNK, generateChunk, offset, paletteBlend, planet, regionAt, regionBlend, terrain, tileAt, WATER } from '../src/bigworld/gen';
import { ihash, u01 } from '../src/bigworld/noise';
import { angle, FACES, fromFace, N, norm, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';

const unit = (seed: number, k: number): V3 => {
  const z = u01(ihash(seed, k, 1)) * 2 - 1, phi = u01(ihash(seed, k, 2)) * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
};

/**
 * A palette border crossing (rev 7: regions are ~40,000 tiles across, so random walks rarely meet one):
 * from region k's seed toward the nearest region of another palette, bisected to where the dominant
 * palette changes. Returns the point and the heading across the border.
 */
function crossing(seed: number, k: number): { p: V3; f: V3 } {
  const pl = planet(seed);
  const dom = (p: V3) => paletteBlend(seed, p).reduce((m, o) => o.w > m.w ? o : m).pal;
  const a = pl.regions[(k * 131 + 17) % pl.regions.length];
  let b = a, bd = Infinity;
  for (const r of pl.regions) { const d = angle(a.p, r.p); if (r.palette !== a.palette && d < bd) { bd = d; b = r; } }
  let lo = a.p, hi = b.p;
  const pa = dom(lo);
  if (dom(hi) === pa) hi = [-lo[0], -lo[1], -lo[2]];
  for (let i = 0; i < 40 && angle(lo, hi) * RADIUS > 1; i++) {
    const mid = norm([lo[0] + hi[0], lo[1] + hi[1], lo[2] + hi[2]]);
    if (dom(mid) === pa) lo = mid; else hi = mid;
  }
  return { p: lo, f: tangent(lo, [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]) };
}

test('generator is deterministic and chunks match the point query', () => {
  const a = generateChunk(4242, 2, 100, 37), b = generateChunk(4242, 2, 100, 37);
  assert.deepEqual(a.tiles, b.tiles);
  assert.deepEqual(a.biome, b.biome);
  assert.deepEqual(a.pois.map(p => p.id + p.name), b.pois.map(p => p.id + p.name));
  for (let k = 0; k < 64; k++) {
    const i = ihash(1, k, 0) % CHUNK, j = ihash(2, k, 0) % CHUNK;
    assert.equal(a.tiles[j * CHUNK + i], tileAt(4242, 2, 100 * CHUNK + i, 37 * CHUNK + j));
  }
  assert.notDeepEqual(generateChunk(4243, 2, 100, 37).tiles, a.tiles);
});

test('cube-sphere mapping round-trips and wraps seamlessly', () => {
  for (let k = 0; k < 500; k++) {
    const p = unit(9, k);
    const t = tileOf(p);
    const q = fromFace(t.face, t.i + 0.5, t.j + 0.5);
    assert.ok(angle(p, q) * RADIUS < 1.0, 'tile centre within a tile of the point');
  }
  // Walking a full circumference returns to the start.
  let p: V3 = norm([0.3, 0.8, 0.52]), f: V3 = tangent(p, [1, 0, 0]);
  const start = p;
  for (let s = 0; s < 4 * N; s += 64) ({ p, f } = walk(p, f, 64));
  const err = angle(p, start) * RADIUS;
  assert.ok(err < 0.5, `circumnavigation error ${err} tiles`);
  // Terrain classes agree across face edges (no seams).
  let same = 0, total = 0;
  for (let k = 0; k < 300; k++) {
    const face = k % 6, b = ihash(3, k, 0) % N;
    const other = tileOf(fromFace(face, N + 0.5, b + 0.5));
    if (other.face === face) continue;
    const ta = tileAt(77, face, N - 1, b), tb = tileAt(77, other.face, other.i, other.j);
    total++;
    if (WATER[ta] === WATER[tb]) same++;
  }
  assert.ok(total > 50 && same / total > 0.93, `edge agreement ${same}/${total}`);
  assert.equal(FACES.length, 6);
});

test('about 40% of the planet is ocean; spawn is open land', () => {
  for (const seed of [12345, 777]) {
    let water = 0;
    const S = 3000;
    // Rev 7: rivers are generated in 8,192-tile drainage blocks, so sample the land/sea classification without them.
    for (let k = 0; k < S; k++) water += WATER[baseTerrain(seed, unit(seed + 1, k))];
    assert.ok(water / S > 0.33 && water / S < 0.47, `ocean ${water / S}`);
    const pl = planet(seed);
    for (let a = 0; a < 16; a++) for (const r of [0, 2, 4, 5.5]) {
      const t = terrain(seed, offset(pl.spawn, Math.cos(a) * r, Math.sin(a) * r));
      assert.ok(!BLOCKED[t] && !WATER[t], 'spawn neighbourhood is walkable land');
    }
    assert.equal(pl.regions[regionAt(seed, pl.spawn)].level, 0);
  }
});

test('A* walks around a wall and falls back to the best partial path', async () => {
  const { astar, lineClear } = await import('../src/bigworld/path');
  const S = 32;
  const tiles = new Uint8Array(S * S);
  for (let y = 0; y < 28; y++) tiles[y * S + 16] = 4; // mountain wall with a gap at the bottom
  const path = astar(tiles, S, { x: 4, y: 4 }, { x: 28, y: 4 });
  assert.deepEqual(path.at(-1), { x: 28, y: 4 });
  assert.ok(path.every(c => tiles[c.y * S + c.x] !== 4));
  assert.ok(path.some(c => c.y >= 28), 'goes through the gap');
  assert.equal(lineClear(tiles, S, 4.5, 4.5, 28.5, 4.5), false);
  for (let y = 28; y < S; y++) tiles[y * S + 16] = 8; // close the gap with cliffs
  const partial = astar(tiles, S, { x: 4, y: 4 }, { x: 28, y: 4 });
  assert.ok(partial.at(-1)!.x === 15, 'best partial node is next to the wall');
});

test('a sight line from dry ground to dry ground never cuts across water; into or out of it, it may', async () => {
  const { lineClear } = await import('../src/bigworld/path');
  const { Tile } = await import('../src/bigworld/gen');
  const S = 16;
  for (const water of [Tile.Shallows, Tile.Sea]) {
    const tiles = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (x > 4 && x < 10 && y > 4 && y < 10) tiles[y * S + x] = water; // a bay
    assert.equal(lineClear(tiles, S, 2.5, 7.5, 12.5, 7.5), false, 'across the bay');
    assert.equal(lineClear(tiles, S, 2.5, 2.5, 12.5, 2.5), true, 'along the beach');
    assert.equal(lineClear(tiles, S, 2.5, 7.5, 7.5, 7.5), true, 'into the water');
    assert.equal(lineClear(tiles, S, 7.5, 7.5, 12.5, 7.5), true, 'out of the water');
  }
});

test('fog of war reveals, round-trips through the save and respects caps', async () => {
  const { Explorer, FOG_CAP, JOURNAL_CAP, SHARD_CAP } = await import('../src/bigworld/explore');
  const seed = 31337;
  const pl = planet(seed);
  const save = { p: pl.spawn, f: [1, 0, 0] as V3 };
  const ex = new Explorer(seed, save);
  const src = { tileAt: (q: V3) => terrain(seed, q), paletteAt: () => 0 };
  const fresh = ex.reveal(pl.spawn, src);
  assert.ok(fresh > 10);
  assert.equal(ex.reveal(pl.spawn, src), 0, 'revealing the same spot again finds nothing new');
  const t = tileOf(pl.spawn);
  assert.ok(ex.cell(t.face, t.i, t.j)?.seen);
  const copy = JSON.parse(JSON.stringify(save));
  const ex2 = new Explorer(seed, copy);
  assert.equal(ex2.cellsSeen, ex.cellsSeen);
  assert.deepEqual(ex2.cell(t.face, t.i, t.j), ex.cell(t.face, t.i, t.j));
  for (let k = 0; k < JOURNAL_CAP + 20; k++) ex.record({ id: `x${k}`, kind: 'landmark', name: 'L', region: 0, p: pl.spawn, at: k });
  assert.equal(ex.journal.length, JOURNAL_CAP);
  assert.equal(ex.record({ id: `x${JOURNAL_CAP + 19}`, kind: 'landmark', name: 'L', region: 0, p: pl.spawn, at: 0 }), false, 'no duplicates');
  for (let k = 0; k < 30; k++) ex.addShard();
  assert.equal(ex.shards, SHARD_CAP);
  assert.ok(FOG_CAP >= 8000);
});

test('region borders blend over a wide band with no seams (design §2.8)', () => {
  const seed = 4242, pl = planet(seed);
  let crossings = 0;
  for (let k = 0; k < 8 && crossings < 6; k++) {
    // Start 1,500 tiles before a palette border (the world is big: random walks rarely meet one).
    const c = crossing(seed, k);
    const back = walk(c.p, [-c.f[0], -c.f[1], -c.f[2]], 1500);
    // Walk 3000 tiles: the mix never jumps, and palette changes happen only where both sides are near 0.5.
    let pos = back.p, f: V3 = [-back.f[0], -back.f[1], -back.f[2]], prev = regionBlend(seed, pos);
    for (let s = 0; s < 3000; s++) {
      const n = walk(pos, f, 1); pos = n.p; f = n.f;
      const bl = regionBlend(seed, pos);
      assert.ok(bl.t >= 0 && bl.t <= 0.5 + 1e-9);
      // Mix moves at most a few percent per tile: no hard jumps.
      if (bl.a === prev.a && bl.b === prev.b) assert.ok(Math.abs(bl.t - prev.t) < 0.12, `jump ${prev.t} -> ${bl.t}`);
      if (bl.a !== prev.a && pl.regions[bl.a].palette !== pl.regions[prev.a].palette) {
        crossings++;
        // On a palette change both sides are near the border, so both mixes are near 0.5.
        assert.ok(bl.t > 0.3 && prev.t > 0.3, `seam at crossing: ${prev.t} / ${bl.t}`);
      }
      prev = bl;
    }
  }
  assert.ok(crossings >= 2, `found ${crossings} palette crossings`);
  assert.equal(BLEND_BAND, 360);
});

test('biome gradients are wide and continuous, also at three-region corners (design §2.8 rev 4)', () => {
  const seed = 4242;
  const vec = (p: ReturnType<typeof unit>) => { const v = new Float64Array(10); for (const { pal, w } of paletteBlend(seed, p)) v[pal] = w; return v; };
  let bands = 0, longest = 0;
  for (let k = 0; k < 12; k++) {
    // Start 2,000 tiles before a border and walk across it.
    const c = crossing(seed, k);
    const back = walk(c.p, [-c.f[0], -c.f[1], -c.f[2]], 2000);
    let pos = back.p, f: V3 = [-back.f[0], -back.f[1], -back.f[2]];
    let prev = vec(pos), run = 0;
    for (let s = 0; s < 4000; s++) {
      const n = walk(pos, f, 1); pos = n.p; f = n.f;
      const v = vec(pos);
      let l1 = 0, top = 0;
      for (let i = 0; i < 10; i++) { l1 += Math.abs(v[i] - prev[i]); top = Math.max(top, v[i]); }
      // Never more than a small step per tile: no seams anywhere, corners included.
      assert.ok(l1 < 0.05, `palette weights jump ${l1.toFixed(3)} at step ${s}`);
      // Length of each stretch where more than one biome shows.
      if (top < 0.98) run++; else { if (run > 0) { bands++; longest = Math.max(longest, run); } run = 0; }
      prev = v;
    }
  }
  assert.ok(bands >= 3, `crossed ${bands} bands`);
  // A straight crossing spends well over 100 tiles (several screens) mixing biomes.
  assert.ok(longest >= 200, `longest band ${longest} tiles`);
});

test('per-tile colour weights have no seam inside chunks (50% lines and three-way corners)', () => {
  const seed = 4242;
  const w = (c: ReturnType<typeof generateChunk>, k: number, pal: number) => (c.palA[k] === pal ? 1 - c.mix[k] / 255 : 0) + (c.palB[k] === pal ? c.mix[k] / 255 : 0);
  let worst = 0;
  for (let cy = 40; cy < 60; cy += 2) for (let cx = 40; cx < 120; cx += 2) {
    const c = generateChunk(seed, 1, cx, cy);
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK - 1; i++) {
      const k = j * CHUNK + i;
      for (const pal of new Set([c.palA[k], c.palB[k], c.palA[k + 1], c.palB[k + 1]])) worst = Math.max(worst, Math.abs(w(c, k, pal) - w(c, k + 1, pal)));
    }
  }
  assert.ok(worst < 0.25, `colour weight jumps by ${worst.toFixed(2)} between neighbouring tiles`);
});

test('the neighbouring biome arrives in noisy patches, not a straight line', () => {
  const seed = 4242;
  let mixed = 0;
  // Chunks on border crossings (rev 7), a few around each.
  const spots: V3[] = [];
  for (let k = 0; k < 16; k++) { const cr = crossing(seed, k); for (let st = -2; st <= 2; st++) spots.push(walk(cr.p, cr.f, st * 24).p); }
  for (const at of spots) {
    if (mixed >= 3) break;
    const t = tileOf(at);
    const c = generateChunk(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
    const share = c.biome.reduce((n, b, k) => n + (b !== c.palA[k] ? 1 : 0), 0) / c.biome.length;
    if (share > 0.08 && share < 0.92) {
      mixed++;
      // Each row holds both biomes in varied proportion (noise), not a clean split.
      let rowsWithBoth = 0;
      for (let j = 0; j < CHUNK; j++) {
        let a = 0;
        for (let i = 0; i < CHUNK; i++) if (c.biome[j * CHUNK + i] !== c.palA[j * CHUNK + i]) a++;
        if (a > 0 && a < CHUNK) rowsWithBoth++;
      }
      assert.ok(rowsWithBoth > CHUNK / 2, `rows with both biomes: ${rowsWithBoth}`);
    }
  }
  assert.ok(mixed >= 1, 'found a mixed chunk');
});

test('chunk blend data is continuous across chunk edges and matches regionAt', () => {
  const seed = 4242;
  for (let cx = 60; cx < 76; cx++) {
    const a = generateChunk(seed, 1, cx, 50), b = generateChunk(seed, 1, cx + 1, 50);
    for (let j = 0; j < CHUNK; j++) {
      const ka = j * CHUNK + CHUNK - 1, kb = j * CHUNK;
      // Effective weight of b's dominant palette on both sides of the edge.
      const w = (c: typeof a, k: number, pal: number) => (c.palA[k] === pal ? 1 - c.mix[k] / 255 : 0) + (c.palB[k] === pal ? c.mix[k] / 255 : 0);
      const pal = b.palA[kb];
      assert.ok(Math.abs(w(a, ka, pal) - w(b, kb, pal)) < 0.2, `edge weight jump at chunk ${cx} row ${j}`);
    }
    for (let k = 0; k < 8; k++) {
      const i = ihash(3, k, cx) % CHUNK, j = ihash(4, k, cx) % CHUNK;
      const p = fromFace(1, cx * CHUNK + i + 0.5, 50 * CHUNK + j + 0.5);
      assert.equal(regionAt(seed, p), regionBlend(seed, p).a);
    }
  }
});

test('the start is never a clearing walled in by mountains', () => {
  for (const seed of [7, 11, 99, 1337, 2024, 4242]) {
    const pl = planet(seed);
    const t = tileOf(pl.spawn);
    const seen = new Set([`${t.i},${t.j}`]);
    const queue: [number, number][] = [[t.i, t.j]];
    let far = 0;
    while (queue.length && far < 120) {
      const [i, j] = queue.shift()!;
      far = Math.max(far, Math.hypot(i - t.i, j - t.j));
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj, k = `${a},${b}`;
        if (seen.has(k) || a < 0 || b < 0 || a >= N || b >= N) continue;
        seen.add(k);
        if (!BLOCKED[tileAt(seed, t.face, a, b)]) queue.push([a, b]);
      }
    }
    assert.ok(far >= 120, `seed ${seed}: party can only get ${far.toFixed(0)} tiles from the start`);
  }
});
