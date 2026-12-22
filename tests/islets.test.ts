// Small named isles at sea (islets.ts, Todd 2026-12-22: "bring back the small isles").
import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCKED, CHUNK, generateChunk, tileAt, WATER } from '../src/bigworld/gen';
import { isletAt } from '../src/bigworld/islets';
import { N, tileOf } from '../src/bigworld/sphere';

test('small isles stand in the open sea: named, on walkable land, with water all round, and not too many', () => {
  for (const seed of [7, 77, 4242]) {
    const all: [number, number, number][] = [], names = new Set<string>(), M = N / CHUNK;
    let n = 0;
    for (let face = 0; face < 6; face++) for (let cy = 1; cy < M; cy += Math.max(1, M >> 6)) for (let cx = 1; cx < M; cx += Math.max(1, M >> 6)) { n++; if (isletAt(seed, face, cx, cy)) all.push([face, cx, cy]); }
    assert.ok(all.length > n * 0.001 && all.length < n * 0.008, `seed ${seed}: ${all.length} isles in ${n} chunks`);
    for (const [face, cx, cy] of all.slice(0, 25)) {
      const c = generateChunk(seed, face, cx, cy), q = c.pois.find(x => x.kind === 'island');
      assert.ok(q, `seed ${seed} ${face}:${cx}:${cy} has its isle`);
      names.add(q.name);
      const t = tileOf(q.p), at = tileAt(seed, t.face, t.i, t.j);
      assert.ok(!WATER[at] && !BLOCKED[at], `${q.name} is on walkable land`);
      for (let k = 0; k < CHUNK; k++) for (const [i, j] of [[k, 0], [k, CHUNK - 1], [0, k], [CHUNK - 1, k]]) assert.ok(WATER[c.tiles[j * CHUNK + i]], `${q.name}: water all round`);
    }
    assert.ok(names.size >= 5, `seed ${seed}: ${[...names]}`);
  }
});
