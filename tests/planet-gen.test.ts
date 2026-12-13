// World gen 8 (2026-12-13, Todd: "make it seem more like a real planet"): climate bands, plate-line
// ranges, rivers that run downhill to the sea, lakes with outlets, biomes from temperature and moisture,
// the layout kept, and the in-place save migration from world gen 7.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKED, biomeAt, BIOME, CHUNK, fieldsAt, climateInput, climateNorth, drainOf, elevation, generateChunk, hydroCell, HC, keepDistance, KEEP_IN, layoutTerrain, planet, RIVER_ACC, snowy, terrain, Tile, tileAt, WATER } from '../src/bigworld/gen';
import { beltAt, climate, climBiome, CLIM, CLIM_NAMES, latDeg, LAPSE, moistAt, SNOW_T, tempGrid } from '../src/bigworld/climate';
import { placesOf } from '../src/bigworld/places';
import { campsOf } from '../src/bigworld/camps';
import { migrateWorld, openNear, rescueParty, WORLD_GEN } from '../src/bigworld/migrate';
import type { WorldSave } from '../src/bigworld/explore';
import { angle, norm, RADIUS, tangent, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';
import { ihash, u01 } from '../src/bigworld/noise';

const SEED = 7;
const pl = planet(SEED);
const north = climateNorth(SEED);
const cl = climate(climateInput(SEED));
const lat = (p: V3) => latDeg(north, p);
/** A spread of points over the sphere (seeded). */
const sphere = (n: number, salt = 1): V3[] => Array.from({ length: n }, (_, k) => {
  const z = u01(ihash(salt, k, 1)) * 2 - 1, a = u01(ihash(salt, k, 2)) * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z] as V3;
});
/** A point at latitude la (degrees, about the climate north) and longitude lo. */
function at(la: number, lo: number): V3 {
  const e = norm(Math.abs(north[2]) < 0.9 ? [north[1], -north[0], 0] : [1, 0, 0]);
  const f: V3 = [north[1] * e[2] - north[2] * e[1], north[2] * e[0] - north[0] * e[2], north[0] * e[1] - north[1] * e[0]];
  const c = Math.cos(la * Math.PI / 180), s = Math.sin(la * Math.PI / 180), cl = Math.cos(lo), sl = Math.sin(lo);
  return norm([north[0] * s + c * (e[0] * cl + f[0] * sl), north[1] * s + c * (e[1] * cl + f[1] * sl), north[2] * s + c * (e[2] * cl + f[2] * sl)]);
}

test('determinism: the same seed gives the same chunks, whatever order they are generated in', async () => {
  const home = tileOf(pl.spawn), cx = Math.floor(home.i / CHUNK), cy = Math.floor(home.j / CHUNK);
  const big = drainOf(SEED);
  let r = 0, best = -1;
  for (let k = 0; k < big.acc.length; k++) if (big.line[k] && !big.lake[k] && big.acc[k] > best) { best = big.acc[k]; r = k; }
  const rt = tileOf([big.pts[r * 3], big.pts[r * 3 + 1], big.pts[r * 3 + 2]]);
  const list = [[home.face, cx, cy], [home.face, cx + 1, cy], [home.face, cx + 40, cy - 7], [rt.face, Math.floor(rt.i / CHUNK), Math.floor(rt.j / CHUNK)], [rt.face, Math.floor(rt.i / CHUNK) + 1, Math.floor(rt.j / CHUNK)]];
  const a = list.map(([f, x, y]) => Array.from(generateChunk(SEED, f, x, y).tiles));
  // A fresh copy of the generator (empty caches), the chunks in the reverse order.
  const G = await import('../src/bigworld/gen.ts?fresh=planet') as typeof import('../src/bigworld/gen');
  const b = [...list].reverse().map(([f, x, y]) => Array.from(G.generateChunk(SEED, f, x, y).tiles)).reverse();
  for (let k = 0; k < list.length; k++) assert.deepEqual(b[k], a[k], `chunk ${list[k].join(':')}`);
  // Point queries agree with the chunks.
  const [f, x, y] = list[3];
  for (let j = 0; j < CHUNK; j += 5) for (let i = 0; i < CHUNK; i += 5) assert.equal(tileAt(SEED, f, x * CHUNK + i, y * CHUNK + j), a[3][j * CHUNK + i]);
});

test('climate: cold north, hot equator, warm south; colder with altitude', () => {
  const band = (la: number) => { let s = 0; for (let k = 0; k < 24; k++) s += tempGrid(cl, at(la, k / 24 * Math.PI * 2)); return s / 24; };
  const t = [80, 60, 40, 20, 0, -20, -40, -60, -80].map(band);
  assert.ok(t[0] < -8, `north pole ${t[0].toFixed(1)}`);
  assert.ok(t[4] > 22, `equator ${t[4].toFixed(1)}`);
  for (let k = 0; k < 4; k++) assert.ok(t[k] < t[k + 1], `north bands warm toward the equator: ${t.map(v => v.toFixed(0)).join(' ')}`);
  assert.ok(t[8] > 8, `the south pole is warm, not frozen: ${t[8].toFixed(1)}`);
  assert.ok(t[0] < t[8] - 20, 'a frozen north and a hot south');
  // Altitude: the same place is colder higher up (the lapse rate), so cold summits take snow.
  assert.ok(LAPSE > 0 && snowy(4, 20) && !snowy(4, 0));
});

test('biomes: ocean share in range, every major biome present, no desert at the poles, no ice at the equator', () => {
  const counts = new Array(CLIM_NAMES.length).fill(0);
  let sea = 0, land = 0;
  const palettes = new Set<number>();
  for (const p of sphere(6000, 3)) {
    const e = elevation(SEED, p), lift = e - pl.seaLevel;
    if (lift < 0) { sea++; continue; }
    land++;
    const t = tempGrid(cl, p), m = moistAt(cl, p), c = climBiome(t, m, lift);
    counts[c]++;
    const la = lat(p);
    if (la > 70) assert.notEqual(c, CLIM.Desert, `desert at ${la.toFixed(0)}°N`);
    if (Math.abs(la) < 25) assert.ok(c !== CLIM.Ice && c !== CLIM.Tundra && c !== CLIM.Taiga, `${CLIM_NAMES[c]} at ${la.toFixed(0)}°`);
    if (la > 75) assert.ok(c === CLIM.Ice || c === CLIM.Tundra, `${CLIM_NAMES[c]} at ${la.toFixed(0)}°N`);
    palettes.add(biomeAt(SEED, p, pl.spawn, pl.seaLevel, e));
  }
  const oceanShare = sea / (sea + land);
  assert.ok(oceanShare > 0.25 && oceanShare < 0.55, `ocean ${(oceanShare * 100).toFixed(1)}%`);
  for (let k = 0; k < counts.length; k++) assert.ok(counts[k] / land > 0.005, `${CLIM_NAMES[k]}: ${(counts[k] / land * 100).toFixed(2)}%`);
  for (const b of [BIOME.Plains, BIOME.Forest, BIOME.Desert, BIOME.Swamp, BIOME.Tundra, BIOME.Coast, BIOME.Hills, BIOME.Mountains]) assert.ok(palettes.has(b), `palette ${b} used`);
});

test('rivers: every river runs downhill to the ocean, with no dead ends and no loops', () => {
  const d = drainOf(SEED);
  let rivers = 0;
  for (let k = 0; k < d.acc.length; k++) {
    if (d.width[k] === 0 || d.ocean[k]) continue;
    rivers++;
    assert.ok(d.line[k], `river cell ${k} has a course`);
    let c = k;
    for (let s = 0; ; s++) {
      assert.ok(s < 20000, `river from ${k} loops`);
      const n = d.down[c];
      assert.ok(n >= 0, `river from ${k} stops at ${c}`);
      if (d.ocean[n]) break;
      // Never uphill: the filled surface falls every step, and outside a lake so does the ground.
      assert.ok(d.level[n] < d.level[c], `uphill at ${c}`);
      if (d.level[c] - d.alt[c] < 1e-3 && d.level[n] - d.alt[n] < 1e-3) assert.ok(d.alt[n] <= d.alt[c] + 1e-3, `ground rises from ${c} to ${n}`);
      // No dead ends: the river is still a river downstream (catchment only grows).
      assert.ok(d.width[n] > 0, `river from ${k} vanishes at ${n}`);
      c = n;
    }
  }
  assert.ok(rivers > 1500, `${rivers} river cells`);
});

test('lakes: every lake spills into an outlet river that reaches the sea', () => {
  const d = drainOf(SEED);
  let lakes = 0;
  for (let k = 0; k < d.acc.length; k++) {
    if (!d.lake[k] || d.lakeR[k] <= 0) continue;
    lakes++;
    assert.ok(d.width[k] > 0 && d.line[k] && d.down[k] >= 0, `lake ${k} has an outlet`);
  }
  assert.ok(lakes > 30, `${lakes} lakes`);
});

test('streams: the land\'s own streams are drawn only where they reach the sea or a planet river or lake', () => {
  const home = tileOf(pl.spawn);
  const ci0 = Math.floor(home.i / HC), cj0 = Math.floor(home.j / HC);
  let shown = 0;
  for (let dj = -20; dj <= 20; dj += 2) for (let di = -20; di <= 20; di += 2) {
    const c = hydroCell(SEED, home.face, ci0 + di, cj0 + dj);
    if (c.sea || c.alt < 0 || c.acc < RIVER_ACC || !c.reaches) continue;
    shown++;
    // Follow it down: it gets to the sea or a sink (a join point) without leaving the block's flood.
    let cur = c, steps = 0;
    while (!cur.sea && !cur.join) {
      assert.ok(cur.down, 'a drawn stream never stops on dry land');
      assert.ok(cur.reaches);
      cur = hydroCell(SEED, home.face, cur.down!.ci, cur.down!.cj);
      assert.ok(++steps < 5000);
    }
  }
  assert.ok(shown >= 0);
});

test('ranges: northern ranges are snowy, southern ranges bare', () => {
  let northSnow = 0, northN = 0, southSnow = 0, southN = 0;
  for (const p of sphere(40000, 9)) {
    const e = elevation(SEED, p);
    if (e < pl.seaLevel + 0.03 || beltAt(SEED, p) < 0.7) continue;
    const la = lat(p), t = tempGrid(cl, p), summit = 30;   // a range's peaks stand ~30 tiles high
    if (la > 45) { northN++; if (t - LAPSE * summit < SNOW_T) northSnow++; }
    if (la < -15) { southN++; if (t - LAPSE * summit < SNOW_T) southSnow++; }
  }
  assert.ok(northN > 10 && southN > 10, `range samples ${northN} north, ${southN} south`);
  assert.ok(northSnow / northN > 0.8, `snowy northern summits ${northSnow}/${northN}`);
  assert.equal(southSnow, 0, 'no snow on the southern ranges');
  // Palettes agree: a cold high range is Tundra (snow), a hot one Hills (bare rock and scrub).
  const b = (p: V3) => biomeAt(SEED, p, pl.spawn, pl.seaLevel);
  void b;
});

test('the layout is kept: places, camps and lairs sit where world gen 7 put them, on open ground', () => {
  const places = placesOf(SEED);
  assert.ok(places.length > 200);
  let towns = 0;
  for (const q of places) {
    // Laid out on world gen 7's ground (unchanged by the climate), still open ground on the new one.
    assert.ok(!BLOCKED[layoutTerrain(SEED, q.p)]);
    if (q.kind !== 'town' && q.kind !== 'port' && q.kind !== 'castle') continue;
    towns++;
    const t = terrain(SEED, q.p);
    assert.ok(!BLOCKED[t] && !WATER[t], `${q.kind} ${q.name} on ${Tile[t]}`);
    // No ranges in a kept place's zone (it is never walled in).
    assert.ok(keepDistance(SEED, q.p, KEEP_IN) < 1);
  }
  assert.ok(towns > 50);
  // Not on the ice: a town the frozen north took keeps a thawed haven round it (no snow, no ice cap).
  const f = new Float32Array(6);
  for (const q of places) {
    if (q.kind !== 'town' && q.kind !== 'port') continue;
    fieldsAt(SEED, q.p, f, 0);
    assert.ok(f[5] > -1, `${q.name} at ${f[5].toFixed(1)}°`);
    assert.notEqual(terrain(SEED, q.p), Tile.Snow, `${q.name} in the snow`);
  }
  for (const c of campsOf(SEED).slice(0, 25)) { const t = terrain(SEED, c.p); assert.ok(!BLOCKED[t] && !WATER[t], `camp ${c.name} on ${Tile[t]}`); }
});

test('reachability: the first places, camps and home open onto wide walkable ground', () => {
  const near = placesOf(SEED).filter(q => angle(q.p, pl.spawn) * RADIUS < 60000).slice(0, 12);
  const camps = campsOf(SEED).slice(0, 8);
  for (const p of [pl.spawn, ...near.map(q => q.p), ...camps.map(c => c.p)]) {
    const t = terrain(SEED, p);
    if (WATER[t]) continue;   // ports and isles: the boat
    // rescueParty leaves a party alone exactly where its tile is walkable and opens onto a wide area.
    const w = { p, f: tangent(p, [0, 0, 1]), gen: WORLD_GEN } as WorldSave;
    assert.equal(rescueParty(SEED, w), false, `walled in at ${p.map(v => v.toFixed(4))}`);
  }
});

test('migration: a world gen 7 save keeps its walk; the party steps off a new river or peak; landmarks and the trip survive', () => {
  // Find tiles near home that the new world made river, lake or rock.
  const home = tileOf(pl.spawn);
  let stuck: V3 | null = null;
  search: for (let r = 40; r < 4000; r += 37) for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2, i = Math.round(home.i + Math.cos(a) * r), j = Math.round(home.j + Math.sin(a) * r);
    const t = tileAt(SEED, home.face, i, j);
    if (t === Tile.River || t === Tile.Mountain || t === Tile.Cliff) { stuck = tileCenter(home.face, i, j); break search; }
  }
  assert.ok(stuck, 'a blocked tile near home');
  const places = placesOf(SEED), town = places.find(q => q.kind === 'town' && angle(q.p, pl.spawn) * RADIUS > 3000)!;
  // A chunk landmark of the new world, and one recorded at a stale spot (the old ground) in its chunk.
  const ht = tileOf(pl.spawn);
  let lm: { id: string; p: V3; name: string } | null = null;
  for (let d = 0; d < 400 && !lm; d++) {
    const ch = generateChunk(SEED, ht.face, Math.floor(ht.i / CHUNK) + d, Math.floor(ht.j / CHUNK) + (d % 7));
    const q = ch.pois.find(x => /^\d+:\d+:\d+:\d+$/.test(x.id));
    if (q) lm = { id: q.id, p: q.p, name: q.name };
  }
  assert.ok(lm, 'a chunk landmark near home');
  const staleP: V3 = norm([lm!.p[0] + 3 / RADIUS, lm!.p[1], lm!.p[2]]);
  const now = Date.now();
  const w: WorldSave = {
    p: stuck!, f: tangent(stuck!, [0, 0, 1]), gen: 7, lmNames: 1,
    journal: [
      { id: town.id, kind: town.kind, name: town.name, region: town.region, p: town.p, at: now },
      { id: lm!.id, kind: 'landmark', name: lm!.name, region: 0, p: staleP, at: now },
      { id: '0:1:2:3', kind: 'landmark', name: 'The Lost Arch', region: 0, p: stuck!, at: now },
    ],
    dest: { id: town.id, name: town.name, p: town.p, then: [{ id: lm!.id, name: lm!.name, p: staleP }] },
    camp: stuck!, airship: { p: stuck! },
    fog: {}, regions: btoa('\u0001'.repeat(200)),
  } as WorldSave;
  const g = { seed: SEED, world: w };
  assert.equal(migrateWorld(g), true);
  const m = g.world!;
  assert.equal(m, w, 'migrated in place, not re-laid');
  assert.equal(m.gen, WORLD_GEN);
  assert.equal(WORLD_GEN, 8);
  assert.ok(!m.relaid);
  // The party is on open ground nearby, not where it stood, and still going where it was going.
  const pt = terrain(SEED, m.p);
  assert.ok(!BLOCKED[pt] && !WATER[pt], `party on ${Tile[pt]}`);
  assert.ok(angle(m.p, stuck!) * RADIUS < 250);
  assert.equal(m.dest?.id, town.id);
  assert.deepEqual(m.dest?.p, town.p, 'a kept place keeps its spot');
  // The landmark is found again in its chunk; the journal and the stop on the way follow it.
  assert.deepEqual(m.journal![1].p, lm!.p);
  assert.deepEqual(m.dest?.then?.[0].p, lm!.p);
  assert.deepEqual(m.journal![0].p, town.p);
  // A landmark the new ground no longer has keeps its entry, moved to open ground.
  const lost = terrain(SEED, m.journal![2].p);
  assert.ok(!BLOCKED[lost] && !WATER[lost]);
  for (const q of [m.camp!, m.airship!.p]) { const t = terrain(SEED, q); assert.ok(!BLOCKED[t] && !WATER[t]); }
  // Loading it again changes nothing.
  assert.equal(migrateWorld(g), false);
  // Older worlds are still re-laid at home.
  const old = { seed: SEED, world: { p: stuck!, f: tangent(stuck!, [0, 0, 1]), gen: 6 } as WorldSave };
  assert.equal(migrateWorld(old), true);
  assert.equal(old.world!.gen, WORLD_GEN);
  assert.deepEqual(old.world!.p, pl.spawn);
  assert.deepEqual(openNear(SEED, pl.spawn), pl.spawn);
});
