import test from 'node:test';
import assert from 'node:assert/strict';
import { ALT_MAX, BIOME, biomeAt, BLOCKED, CHUNK, coarseElevation, generateChunk, HC, hydroCell, LAKE_ACC, planet, RIVER_ACC, snowLine, Tile, tileAt, TILE_KINDS, TILE_SPEED, WATER } from '../src/bigworld/gen';
import { ELDER_CHANCE, ELDER_MIN, ELDERS, MOUNTAIN, pickFauna, WATERSIDE, type FaunaInput } from '../src/bigworld/fauna';
import { lineClear } from '../src/bigworld/path';
import { N, norm, tileOf } from '../src/bigworld/sphere';

const spawnCell = (seed: number) => {
  const t = tileOf(planet(seed).spawn);
  return { face: t.face, ci: Math.floor(t.i / CHUNK), cj: Math.floor(t.j / CHUNK), hi: Math.floor(t.i / HC), hj: Math.floor(t.j / HC) };
};

test('the canyon ramp crosses a slope that used to end at a cliff', () => {
  const { tiles, alt } = generateChunk(7, 5, 21351, 20161);
  const y = 22, left = 6, right = 8;
  assert.ok(alt[y * CHUNK + right] > alt[y * CHUNK + left]);
  assert.ok(lineClear(tiles, CHUNK, left + 0.5, y + 0.5, right + 0.5, y + 0.5, alt));
});

test('rivers flow downhill to the sea; lakes fill depressions and spill onward (design §2.5.2)', () => {
  let rivers = 0, toSea = 0, lakes = 0;
  const cells = N / HC;
  for (const seed of [7, 1337]) {
    const s = spawnCell(seed);
    for (let cj = s.hj - 16; cj <= s.hj + 16; cj++) for (let ci = s.hi - 16; ci <= s.hi + 16; ci++) {
      if (ci < 0 || cj < 0 || ci >= cells || cj >= cells) continue;
      const c = hydroCell(seed, s.face, ci, cj);
      if (c.sea) continue;
      assert.ok(c.level >= c.alt, 'the filled surface is never below the ground');
      if (c.basin) {
        assert.ok(c.level > c.alt, 'a lake is a filled depression');
        if (c.acc >= LAKE_ACC) lakes++;
      }
      if (c.acc < RIVER_ACC) continue;
      rivers++;
      // Follow the drainage: every step is strictly lower on the filled surface, to a neighbouring cell,
      // ending at the sea or the face edge (no loops).
      let at = { ci, cj }, cur = c, steps = 0, sea = false;
      while (cur.down) {
        assert.ok(Math.abs(cur.down.ci - at.ci) <= 1 && Math.abs(cur.down.cj - at.cj) <= 1, 'flows to a neighbouring cell');
        const next = hydroCell(seed, s.face, cur.down.ci, cur.down.cj);
        if (next.sea) { sea = true; break; }
        assert.ok(next.level < cur.level, `downstream ${next.level} must be below ${cur.level}`);
        assert.ok(next.acc > cur.acc, 'catchment grows downstream');
        at = cur.down; cur = next;
        assert.ok(++steps < cells * cells);
      }
      if (sea) toSea++;
      else {
        // Rev 7: drainage is flooded in blocks of 128 cells (8,192 tiles); only a block edge stops a river short of the sea.
        const edge = (c: number) => c % 128 === 0 || c % 128 === 127 || c === cells - 1;
        assert.ok(edge(at.ci) || edge(at.cj), 'only a drainage block edge stops a river short of the sea');
      }
    }
  }
  assert.ok(rivers >= 40, `${rivers} river cells sampled`);
  assert.ok(lakes >= 3, `${lakes} lakes`);
});

test('river, ford and bridge tiles appear in generated chunks and rivers are crossable', () => {
  const count = new Array(TILE_KINDS).fill(0);
  for (const seed of [7, 1337]) for (let s = spawnCell(seed), cy = s.cj - 10; cy <= s.cj + 10; cy++) for (let cx = s.ci - 10; cx <= s.ci + 10; cx++) {
    const c = generateChunk(seed, s.face, cx, cy);
    for (const t of c.tiles) count[t]++;
    // The chunk's tiles match the point generator, and altitude is filled.
    const k = 5 * CHUNK + 7;
    assert.equal(c.tiles[k], tileAt(seed, s.face, cx * CHUNK + 7, cy * CHUNK + 5));
    assert.equal(c.alt.length, CHUNK * CHUNK);
  }
  assert.ok(count[Tile.River] > 0, 'rivers');
  assert.ok(count[Tile.Ford] + count[Tile.Bridge] > 0, 'fords or bridges');
  // Rev 7: marsh lies in the wet lowlands (the Swamp biome), not necessarily near home.
  let marsh = 0, r = 12345;
  const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pl = planet(7);
  for (let k = 0; k < 3000 && !marsh; k++) {
    const p = norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
    if (coarseElevation(7, p) < pl.seaLevel || biomeAt(7, p, pl.spawn, pl.seaLevel) !== BIOME.Swamp) continue;
    const t = tileOf(p);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      for (const x of generateChunk(7, t.face, Math.floor(t.i / CHUNK) + dx, Math.floor(t.j / CHUNK) + dy).tiles) if (x === Tile.Marsh) marsh++;
    }
  }
  assert.ok(marsh > 0, 'marsh in the swamps');
  assert.equal(BLOCKED[Tile.River], 1);
  assert.equal(BLOCKED[Tile.Ford] + BLOCKED[Tile.Bridge], 0);
  assert.equal(WATER[Tile.River], 0, 'rivers are forded or bridged, not sailed');
  assert.ok(TILE_SPEED[Tile.Ford] < 1 && TILE_SPEED[Tile.Snow] < 1 && TILE_SPEED[Tile.Marsh] < 1);
});

test('the snow line falls toward the poles and snow only lies above it', () => {
  assert.ok(snowLine(0, 0.5) > snowLine(0.5, 0.5));
  assert.ok(snowLine(0.5, 0.5) > snowLine(0.95, 0.5));
  assert.ok(snowLine(0.9, 0.5) < ALT_MAX && snowLine(0, 1) <= ALT_MAX);
  const seed = 1337, s = spawnCell(seed);
  let snow = 0;
  for (let cy = s.cj - 12; cy <= s.cj + 12; cy += 3) for (let cx = s.ci - 12; cx <= s.ci + 12; cx += 3) {
    const c = generateChunk(seed, s.face, cx, cy);
    for (let k = 0; k < c.tiles.length; k++) if (c.tiles[k] === Tile.Snow) {
      snow++;
      assert.ok(c.alt[k] / 4 >= 40 - 16 - 3 - 0.5, 'snow sits high up, above the plateaus');
    }
  }
  assert.ok(snowLine(0.75, 0) > 15, 'at temperate latitudes the snow line is above the plateaus');
  // Climates (Todd 2026-12-14: "the Arctic tundra where everything is snow"): at the poles it is on the ground.
  assert.ok(snowLine(1, 1) <= 0 && snowLine(-1, 1) <= 0, 'the polar lands lie under snow');
});

const input = (a: number, o: Partial<FaunaInput> = {}): FaunaInput => ({ a, snow: false, wet: 0, marsh: 0, ...o });

test('mountain enemies only spawn above their altitude band', () => {
  for (let a = 0; a <= 1.0001; a += 0.01) for (const snow of [false, true]) for (const wet of [0, 0.5]) {
    for (let r = 0; r < 40; r++) {
      const pick = pickFauna(input(a, { snow, wet, marsh: wet / 2 }), (r * 0.37) % 1, (r * 0.61) % 1, (r * 0.13) % 1);
      if (pick.kind === 'mountain') {
        assert.ok(a >= pick.species.min, `${pick.species.name} at ${a.toFixed(2)} below ${pick.species.min}`);
        if (pick.species.name === 'Frost Wolf') assert.ok(snow, 'frost wolves need snow');
      }
      if (pick.kind === 'elder') assert.ok(a >= ELDER_MIN, `${pick.species.name} at ${a.toFixed(2)}`);
      if (pick.kind === 'water') assert.ok(wet > 0, 'water species need water nearby');
    }
  }
  // None of the mountain roster appears in the lowlands at all.
  for (let r = 0; r < 1000; r++) assert.equal(pickFauna(input(0.2), r / 1000, (r * 7 % 1000) / 1000, (r * 13 % 1000) / 1000).kind === 'mountain', false);
  assert.ok(MOUNTAIN.every(s => s.min >= 0.3));
});

test('the mix blends gradually: more mountain species higher up, water species by wet ground', () => {
  const share = (i: FaunaInput, kind: string) => {
    let n = 0;
    for (let r = 0; r < 2000; r++) if (pickFauna(i, 0.99, r / 2000, (r * 0.618) % 1).kind === kind) n++;
    return n / 2000;
  };
  const m = [0.3, 0.4, 0.5, 0.6].map(a => share(input(a, { snow: true }), 'mountain'));
  for (let k = 1; k < m.length; k++) assert.ok(m[k] > m[k - 1], `mountain share rises: ${m.map(v => v.toFixed(2))}`);
  assert.ok(m[0] > 0 && m[1] < 1, 'a blend, not a switch');
  const w = [0.2, 0.5, 0.9].map(wet => share(input(0.05, { wet, marsh: wet / 2 }), 'water'));
  for (let k = 1; k < w.length; k++) assert.ok(w[k] > w[k - 1], `water share rises: ${w.map(v => v.toFixed(2))}`);
  assert.equal(share(input(0.05), 'water'), 0);
  // Bog wraiths only where there is marsh.
  for (let r = 0; r < 500; r++) {
    const p = pickFauna(input(0.05, { wet: 0.9, marsh: 0 }), 0.99, 0, r / 500);
    if (p.kind === 'water') assert.notEqual(p.species.name, 'Bog Wraith');
  }
  assert.ok(WATERSIDE.some(s => s.name === 'Bog Wraith'));
});

test('rare elders: only on the high peaks, about 4% there', () => {
  let n = 0;
  for (let r = 0; r < 10000; r++) {
    const p = pickFauna(input(0.85, { snow: true }), r / 10000, 0.5, (r * 0.37) % 1);
    if (p.kind === 'elder') { n++; assert.ok(ELDERS.includes(p.species)); }
  }
  assert.ok(Math.abs(n / 10000 - ELDER_CHANCE) < 0.002);
  for (let r = 0; r < 1000; r++) assert.notEqual(pickFauna(input(ELDER_MIN - 0.01, { snow: true }), r / 1000, 0.5, 0.5).kind, 'elder');
});
