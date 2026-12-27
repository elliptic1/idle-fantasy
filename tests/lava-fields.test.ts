// Lava fields (Todd 2026-12-12, Play 0.0.17: "I'm in the lava fields but there's no lava"). The lava
// biome was a name and a palette only; gen.ts now lays lava rivers, pools and flows in the core of a
// lava region (Tile.Lava, impassable). These tests hold the safety rules: lava appears, nothing walks
// through it, it keeps off roads, water, cliffs and places, and it never cuts any place in a lava
// region off from ground the party could reach without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BIOME, BLOCKED, CHUNK, generateChunk, lavaCore, lavaPoolAt, planet, POOL_MARGIN, POOL_PLACE_CLEAR, Tile, tileAt, TILE_SPEED, WATER,
} from '../src/bigworld/gen';
import { placesOf, type Place } from '../src/bigworld/places';
import { campsOf } from '../src/bigworld/camps';
import { astar, flood } from '../src/bigworld/path';
import { rescueParty } from '../src/bigworld/migrate';
import { angle, RADIUS, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';
import type { WorldSave } from '../src/bigworld/explore';

const SEEDS = [4242, 7, 11];
/** Chunks either side of a place's chunk in its reachability box (5 x 5 chunks, 160 tiles across). */
const R = 2;

interface Box { seed: number; face: number; i0: number; j0: number; size: number; tiles: Uint8Array; alt: Uint8Array }
/** Tiles and altitudes of the (2R+1)^2 chunks round tile (face, i, j). */
function box(seed: number, face: number, i: number, j: number): Box {
  const cx0 = Math.floor(i / CHUNK) - R, cy0 = Math.floor(j / CHUNK) - R, size = (2 * R + 1) * CHUNK;
  const tiles = new Uint8Array(size * size), alt = new Uint8Array(size * size);
  for (let cy = 0; cy <= 2 * R; cy++) for (let cx = 0; cx <= 2 * R; cx++) {
    const c = generateChunk(seed, face, cx0 + cx, cy0 + cy);
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = (cy * CHUNK + y) * size + cx * CHUNK + x;
      tiles[k] = c.tiles[y * CHUNK + x]; alt[k] = c.alt[y * CHUNK + x];
    }
  }
  return { seed, face, i0: cx0 * CHUNK, j0: cy0 * CHUNK, size, tiles, alt };
}

/** Places of a seed whose region is a lava region. */
function lavaPlaces(seed: number): Place[] {
  const pl = planet(seed);
  return placesOf(seed).filter(q => pl.regions[q.region]?.palette === BIOME.Lava);
}

const boxes = new Map<string, Box>();
function boxAt(seed: number, q: Place) {
  const key = `${seed}:${q.id}`;
  let b = boxes.get(key);
  if (!b) { const t = tileOf(q.p); b = box(seed, t.face, t.i, t.j); boxes.set(key, b); }
  return b;
}

test('the lava regions of several seeds have lava: pools and flows on the open ground', () => {
  for (const seed of SEEDS) {
    let lava = 0, pool = 0, n = 0;
    for (const q of lavaPlaces(seed).slice(0, 4)) {
      const b = boxAt(seed, q);
      for (let k = 0; k < b.tiles.length; k++) {
        n++;
        if (b.tiles[k] !== Tile.Lava) continue;
        lava++;
        if (lavaPoolAt(seed, b.face, b.i0 + k % b.size, b.j0 + Math.floor(k / b.size))) pool++;
      }
    }
    assert.ok(pool > 300, `seed ${seed}: ${pool} pool tiles`);
    assert.ok(lava / n > 0.004, `seed ${seed}: lava share ${(lava / n * 100).toFixed(2)}%`);
  }
});

test('lava is impassable: blocked, not water, and A* walks round a lava wall', () => {
  assert.equal(BLOCKED[Tile.Lava], 1);
  assert.equal(WATER[Tile.Lava], 0);
  assert.equal(TILE_SPEED[Tile.Lava], 1);
  const size = 20, tiles = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) tiles[y * size + 10] = Tile.Lava;
  assert.equal(astar(tiles, size, { x: 2, y: 10 }, { x: 17, y: 10 }).some(c => c.x === 17 && c.y === 10), false, 'no way through a wall of lava');
  tiles[5 * size + 10] = Tile.Ground;
  const path = astar(tiles, size, { x: 2, y: 10 }, { x: 17, y: 10 });
  assert.ok(path.some(c => c.x === 17 && c.y === 10), 'a gap lets the walk through');
  for (const c of path) assert.notEqual(tiles[c.y * size + c.x], Tile.Lava, 'the path never steps on lava');
});

test('pools keep clear of roads, water, rivers, cliffs and every place, camp and spring', () => {
  for (const seed of SEEDS) {
    const near = (p: V3) => [...placesOf(seed).map(q => q.p), ...campsOf(seed).map(c => c.p)].filter(q => angle(q, p) * RADIUS < POOL_PLACE_CLEAR);
    let pools = 0;
    for (const q of lavaPlaces(seed).slice(0, 4)) {
      const b = boxAt(seed, q);
      for (let y = 4; y < b.size - 4; y++) for (let x = 4; x < b.size - 4; x++) {
        const k = y * b.size + x;
        if (b.tiles[k] !== Tile.Lava || !lavaPoolAt(seed, b.face, b.i0 + x, b.j0 + y)) continue;
        pools++;
        // Every tile within POOL_MARGIN - 0.5 of pool lava is lava or open, walkable ground.
        const m = POOL_MARGIN - 0.5;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
          if (dx * dx + dy * dy > m * m) continue;
          const t = b.tiles[k + dy * b.size + dx];
          assert.ok(t === Tile.Lava || t === Tile.Ground || t === Tile.Forest || t === Tile.Marsh || t === Tile.Snow,
            `seed ${seed}: pool lava at (${b.i0 + x}, ${b.j0 + y}) has tile ${t} at (${dx}, ${dy})`);
        }
        if (pools % 7 === 0) {
          const p = tileCenter(b.face, b.i0 + x, b.j0 + y);
          assert.deepEqual(near(p), [], `seed ${seed}: pool lava within ${POOL_PLACE_CLEAR} tiles of a place`);
        }
      }
    }
    assert.ok(pools > 0, `seed ${seed}: pools checked`);
  }
});

/**
 * Tiles reachable on foot from (sx, sy) in a box, by the game's own flood (8 neighbours, no step
 * steeper than SLOPE_MAX). Water counts as a wall (the strict case: no wading, no boat).
 */
function reach(tiles: Uint8Array, alt: Uint8Array, size: number, sx: number, sy: number) {
  const walk = Uint8Array.from(tiles, t => WATER[t] ? Tile.Mountain : t);
  const fl = flood(walk, size, { x: sx, y: sy }, size * size, alt);
  return fl.dist;
}

test('every place in a lava region reaches all the ground it reached without the lava', () => {
  let checked = 0, withLava = 0;
  for (const seed of SEEDS) {
    for (const q of lavaPlaces(seed)) {
      const b = boxAt(seed, q), t = tileOf(q.p);
      const sx = t.i - b.i0, sy = t.j - b.j0;
      // The world without lava: pools were open ground, lava rivers were rivers.
      const before = Uint8Array.from(b.tiles, (v, k) => v !== Tile.Lava ? v
        : lavaPoolAt(seed, b.face, b.i0 + k % b.size, b.j0 + Math.floor(k / b.size)) ? Tile.Ground : Tile.River);
      let lava = 0;
      for (const v of b.tiles) if (v === Tile.Lava) lava++;
      // Start on the place's own tile, or the nearest walkable one (a place on a cliff edge).
      let s = -1;
      for (let r = 0; r < 6 && s < 0; r++) for (let dy = -r; dy <= r && s < 0; dy++) for (let dx = -r; dx <= r; dx++) {
        const k = (sy + dy) * b.size + sx + dx;
        if (!BLOCKED[b.tiles[k]] && !WATER[b.tiles[k]]) { s = k; break; }
      }
      assert.ok(s >= 0, `${q.name}: no walkable ground at the place`);
      assert.equal(lavaPoolAt(seed, b.face, t.i, t.j), false, `${q.name} stands on lava`);
      const d0 = reach(before, b.alt, b.size, s % b.size, Math.floor(s / b.size));
      const d1 = reach(b.tiles, b.alt, b.size, s % b.size, Math.floor(s / b.size));
      let lost = 0, open0 = 0;
      const cut: number[] = [];
      for (let k = 0; k < d0.length; k++) {
        if (d0[k] < Infinity) open0++;
        if (d0[k] < Infinity && b.tiles[k] !== Tile.Lava && !(d1[k] < Infinity)) cut.push(k);
      }
      // A pool lying across the box's edge parts a corner there from the rest of the box: its way round is just
      // outside. Only ground that cannot reach the edge either is walled in.
      const edge = cut.length ? cut.filter(k => { const x = k % b.size, y = Math.floor(k / b.size); return x === 0 || y === 0 || x === b.size - 1 || y === b.size - 1; }) : [];
      const out = edge.map(k => reach(b.tiles, b.alt, b.size, k % b.size, Math.floor(k / b.size)));
      lost = cut.filter(k => !out.some(d => d[k] < Infinity)).length;
      assert.ok(cut.length < 400, `seed ${seed} ${q.name}: only slivers at the edge are parted (${cut.length})`);
      assert.equal(lost, 0, `seed ${seed} ${q.kind} ${q.name}: ${lost} of ${open0} reachable tiles cut off by lava`);
      checked++;
      if (lava > 0) withLava++;
    }
  }
  assert.ok(checked >= 25, `checked ${checked} places`);
  assert.ok(withLava >= 10, `${withLava} of the boxes had lava in them`);
});

test('a party standing on lava (an old save, a coarse offline stride) is moved to open ground', () => {
  const seed = 7, q = lavaPlaces(seed)[0], b = boxAt(seed, q);
  let k = -1;
  for (let i = 0; i < b.tiles.length; i++) if (b.tiles[i] === Tile.Lava && lavaPoolAt(seed, b.face, b.i0 + i % b.size, b.j0 + Math.floor(i / b.size))) { k = i; break; }
  assert.ok(k >= 0, 'a pool to stand in');
  const p = tileCenter(b.face, b.i0 + k % b.size, b.j0 + Math.floor(k / b.size));
  const w = { p, f: [0, 0, 1] as V3, dest: { id: 'x', name: 'X', p: q.p } } as unknown as WorldSave;
  assert.equal(rescueParty(seed, w, true), true, 'moved off the lava');
  const t = tileOf(w.p);
  assert.equal(BLOCKED[tileAt(seed, t.face, t.i, t.j)], 0, 'onto walkable ground');
  assert.ok(angle(p, w.p) * RADIUS < 20, 'close by');
  assert.ok(w.dest, 'the walk there is kept');
});

test('tileAt agrees with generateChunk across lava regions (pools, rivers, thinned woods)', () => {
  for (const seed of SEEDS) {
    const q = lavaPlaces(seed)[1], b = boxAt(seed, q);
    let mism = 0, n = 0, core = 0;
    for (let k = 0; k < b.tiles.length; k += 7) {
      const i = b.i0 + k % b.size, j = b.j0 + Math.floor(k / b.size);
      n++;
      if (tileAt(seed, b.face, i, j) !== b.tiles[k]) mism++;
      if (lavaCore(seed, b.face, i, j)) core++;
    }
    assert.equal(mism, 0, `seed ${seed}: ${mism} of ${n} tiles differ`);
    assert.ok(core > n / 2, `seed ${seed}: the box lies in a lava region's core`);
  }
});
