import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKED, CHUNK, generateChunk, offset, planet, regionAt, terrain, tileAt, WATER } from '../src/bigworld/gen';
import { ihash, u01 } from '../src/bigworld/noise';
import { angle, FACES, fromFace, N, norm, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';

const unit = (seed: number, k: number): V3 => {
  const z = u01(ihash(seed, k, 1)) * 2 - 1, phi = u01(ihash(seed, k, 2)) * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
};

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
    for (let k = 0; k < S; k++) water += WATER[terrain(seed, unit(seed + 1, k))];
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
