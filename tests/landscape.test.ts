// Natural formations, rolling ground and quicksand (Todd 2026-12-24): nothing they add may trap or block a walk, or move a place.
import assert from 'node:assert/strict';
import { altitudeAt, BLOCKED, CHUNK, chunkTerrain, formationOfChunk, generateChunk, naturalAt, rollAt, SLOPE_MAX, Tile, tileAt, TILE_KINDS, TILE_SPEED, WATER } from '../src/bigworld/gen';
import { formationLook, FORM_R, FORMATIONS } from '../src/bigworld/formations';
import { landmarkSpec } from '../src/bigworld/landmarks';
import { placesInChunk } from '../src/bigworld/places';
import { tileOf, type V3 } from '../src/bigworld/sphere';
import { CODE_SOLID, structureOf, type RawTerrain } from '../src/bigworld/structures';
import { classifyWater, walkTiles, WaterKind } from '../src/bigworld/water';

for (const t of [BLOCKED, WATER, TILE_SPEED]) assert.equal(t.length, TILE_KINDS);

const SEED = 7, G = Math.PI * (3 - Math.sqrt(5)), M = 420;
let forms = 0, bergs = 0, sand = 0, hills = 0, steepest = 0;
for (let m = 0; m < M; m++) {
  const z = 1 - 2 * (m + 0.5) / M, r = Math.sqrt(1 - z * z), t = tileOf([r * Math.cos(G * m), r * Math.sin(G * m), z] as V3);
  const bx = Math.floor(t.i / CHUNK / 3) * 3, by = Math.floor(t.j / CHUNK / 3) * 3;
  for (let q = 0; q < 9; q++) {
    const cx = bx + q % 3, cy = by + Math.floor(q / 3), f = formationOfChunk(SEED, t.face, cx, cy);
    if (!f) continue;
    const c = chunkTerrain(SEED, t.face, cx, cy), S = 2 * f.ext + 1, i0 = cx * CHUNK, j0 = cy * CHUNK;
    if (WATER[c.tiles[(f.j - j0) * CHUNK + f.i - i0]]) { bergs++; assert.equal(f.name, 'iceberg'); assert.ok(!generateChunk(SEED, t.face, cx, cy).tiles.includes(Tile.Wall), 'an iceberg is only drawn'); continue; }
    forms++;
    assert.equal(placesInChunk(SEED, t.face, cx, cy).length, 0, `${f.id}: on a place's chunk`);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (f.code[y * S + x] === CODE_SOLID) assert.ok(Math.hypot(x - f.ext, y - f.ext) <= FORM_R - 1.2, `${f.id} ${f.name}: solid at its rim`);
    for (let a = 0; a < 72; a++) {
      const i = Math.floor(f.i + 0.5 + Math.cos(a * Math.PI / 36) * (FORM_R - 0.8)), j = Math.floor(f.j + 0.5 + Math.sin(a * Math.PI / 36) * (FORM_R - 0.8));
      assert.ok(!BLOCKED[tileAt(SEED, t.face, i, j)], `${f.id} ${f.name}: its rim is walkable`);
    }
  }
  const cx = bx + m % 3, cy = by + 1, raw = chunkTerrain(SEED, t.face, cx, cy), i0 = cx * CHUNK, j0 = cy * CHUNK;
  if (raw.tiles.includes(Tile.Quicksand)) sand++;
  if (raw.water > 200) continue;
  for (let j = 1; j < CHUNK - 1; j += 3) for (let i = 1; i < CHUNK - 1; i += 3) {
    const k = j * CHUNK + i, up = rollAt(SEED, t.face, i0 + i, j0 + j);
    assert.ok(up >= 0);
    if (up < 0.5) continue;
    hills++;
    const water = raw.tiles[k] === Tile.River || raw.tiles[k] === Tile.Shallows;
    assert.ok(!water || up < 3, 'rivers and lakes lie in the valleys');
    if (BLOCKED[raw.tiles[k]] || naturalAt(SEED, t.face, i0 + i, j0 + j).range) continue;
    for (const o of [1, CHUNK]) if (!BLOCKED[raw.tiles[k + o]]) steepest = Math.max(steepest, Math.abs(raw.alt[k] - raw.alt[k + o]) / 4);
    if (i % 9 === 1 && j % 9 === 1) assert.ok(Math.abs(altitudeAt(SEED, t.face, i0 + i, j0 + j) - raw.alt[k] / 4) < 0.2, 'altitudeAt agrees with the chunk');
  }
}
assert.ok(forms > 60 && bergs > 5 && sand > 0 && hills > 2000, JSON.stringify({ forms, bergs, sand, hills }));
assert.ok(steepest <= SLOPE_MAX + 0.25, `hills are walkable: steepest step ${steepest}`);

// Every kind builds, on level ground, with a way round it, whatever its hash; the caves and arches are open right through.
const flat = (sea: boolean): RawTerrain => ({ tile: () => sea ? Tile.Sea : Tile.Ground, alt: () => 4, walkable: x => !BLOCKED[x] && !WATER[x], keep: () => [], palette: () => 0 });
for (const kind of FORMATIONS) for (let n = 0; n < 12; n++) {
  const id = `t:${kind}:${n}`, s = structureOf(SEED, { id, kind: 'landmark', name: kind, p: [0.6, 0, 0.8], look: formationLook(landmarkSpec(SEED, id, '', n % 15), kind, n % 2 > 0) }, flat(kind === 'iceberg'))!;
  assert.ok(s.elems.length >= 8 && s.top > 2.5 && s.top < 22, `${id}: ${s.elems.length} pieces, ${s.top} tall`);
  for (const e of s.elems) assert.ok([e.cx, e.cy, e.h, e.rh, e.bound, e.base].every(Number.isFinite), id);
  if (kind === 'cave' || kind === 'icecave' || kind === 'arch') assert.ok(s.lifted && s.code[s.ext * (2 * s.ext + 1) + s.ext] !== CODE_SOLID, `${id}: open in the middle`);
}

// Quicksand: walked into, sunk to the waist, slow; never a boat's water.
const sq = new Uint8Array(81).fill(Tile.Sand); sq[40] = Tile.Quicksand;
const w = classifyWater(sq, 9, () => false);
assert.equal(w.kind[40], WaterKind.Shallow); assert.ok(w.depth[40] > 0.8 && w.depth[39] === 0);
assert.equal(walkTiles(sq, w, undefined)[40], Tile.Quicksand);
assert.ok(TILE_SPEED[Tile.Quicksand] < 0.5);
console.log(`landscape: ok (${forms} formations, ${bergs} icebergs, ${sand} quicksand chunks, steepest rolling step ${steepest})`);
