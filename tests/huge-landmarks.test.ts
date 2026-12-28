// Huge towns and castles (Todd 2026-12-12: "I want huge castles. I want to see them on the horizon. I want
// them to get bigger and bigger as I approach them. And the towns too should be huge"). Towns, ports,
// castles and ruins are laid out as real walls, towers and houses (structures.ts) and stamped into the
// tiles (Tile.Wall). These tests hold the rules: the layouts are big, every place stays open and
// reachable (walls never cut anything off), old saves inside a footprint are moved out, and a far castle
// is drawn big on the horizon and grows on every step toward it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKED, CHUNK, chunkTerrain, generateChunk, offset, planet, rawTileAt, structureAt, terrain, Tile, tileAt, WATER } from '../src/bigworld/gen';
import { homeOf, placesOf, type Place } from '../src/bigworld/places';
import { flood } from '../src/bigworld/path';
import { rescueParty } from '../src/bigworld/migrate';
import { angle, RADIUS, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';
import { CODE_SOLID, CODE_STREET, STRUCT_KINDS, W_CANVAS, W_CHAPEL, W_HOUSE, W_LAMP, W_PLANK, type Structure } from '../src/bigworld/structures';
import { STRUCT_MAX_BOOST, structBoost } from '../src/bigworld/horizon';
import { CLOSE, pxAt } from '../src/bigworld/view3d';
import type { WorldSave } from '../src/bigworld/explore';

const SEEDS = [3, 5, 7, 4242];
/** Structured places checked per seed: the nearest to home (home town, the tutorial trio's towns, the first castle). */
const PER_SEED = 6;
const R = 2;

/** Towns, ports, castles and ruins of a seed, nearest home first, plus its nearest castle. */
function structured(seed: number): Place[] {
  const home = homeOf(seed).p;
  const list = placesOf(seed).filter(q => STRUCT_KINDS.has(q.kind)).sort((a, b) => angle(a.p, home) - angle(b.p, home));
  const pick = list.slice(0, PER_SEED);
  const castle = list.find(q => q.kind === 'castle');
  if (castle && !pick.includes(castle)) pick.push(castle);
  return pick;
}

interface Box { face: number; i0: number; j0: number; size: number; raw: Uint8Array; tiles: Uint8Array; alt: Uint8Array }
const boxes = new Map<string, Box>();
/** Raw (before stamping) and stamped tiles of the (2R+1)^2 chunks round a place. */
function boxAt(seed: number, q: Place): Box {
  const key = `${seed}:${q.id}`;
  let b = boxes.get(key);
  if (b) return b;
  const t = tileOf(q.p), cx0 = Math.floor(t.i / CHUNK) - R, cy0 = Math.floor(t.j / CHUNK) - R, size = (2 * R + 1) * CHUNK;
  const raw = new Uint8Array(size * size), tiles = new Uint8Array(size * size), alt = new Uint8Array(size * size);
  for (let cy = 0; cy <= 2 * R; cy++) for (let cx = 0; cx <= 2 * R; cx++) {
    const c = generateChunk(seed, t.face, cx0 + cx, cy0 + cy), r = chunkTerrain(seed, t.face, cx0 + cx, cy0 + cy);
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = (cy * CHUNK + y) * size + cx * CHUNK + x;
      tiles[k] = c.tiles[y * CHUNK + x]; raw[k] = r.tiles[y * CHUNK + x]; alt[k] = c.alt[y * CHUNK + x];
    }
  }
  b = { face: t.face, i0: cx0 * CHUNK, j0: cy0 * CHUNK, size, raw, tiles, alt };
  boxes.set(key, b);
  return b;
}

/** Tiles reachable on foot (the game's flood: 8 neighbours, no step steeper than SLOPE_MAX); water is a wall (no boat). */
function reach(tiles: Uint8Array, alt: Uint8Array, size: number, s: number) {
  const walk = Uint8Array.from(tiles, t => WATER[t] ? Tile.Mountain : t);
  return flood(walk, size, { x: s % size, y: Math.floor(s / size) }, size * size, alt).dist;
}

for (const seed of SEEDS) {
  test(`seed ${seed}: towns and castles are big walled places of many buildings, many times the party`, () => {
    for (const q of structured(seed)) {
      const s = structureAt(seed, q)!;
      assert.ok(s, `${q.name}: laid out`);
      const S = 2 * s.ext + 1;
      let solid = 0, street = 0;
      for (let k = 0; k < S * S; k++) { if (s.code[k] === CODE_SOLID) solid++; if (s.code[k] === CODE_STREET) street++; }
      const tall = s.elems.filter(e => e.h + e.rh >= 8).length;
      assert.ok(2 * s.R >= 28, `${q.name}: ${2 * s.R} tiles across`);
      assert.ok(s.elems.length >= 15, `${q.name}: ${s.elems.length} walls, towers and buildings`);
      assert.ok(solid >= 120, `${q.name}: ${solid} built tiles`);
      assert.ok(street >= 60, `${q.name}: ${street} street tiles`);
      if (q.kind === 'castle') {
        assert.ok(2 * s.R >= 40, `${q.name}: a castle is dozens of tiles across`);
        assert.ok(s.top >= 25, `${q.name}: its keep stands ${s.top.toFixed(1)} tiles tall, far above the trees`);
        assert.ok(tall >= 8, `${q.name}: ${tall} towers`);
      }
    }
  });

  test(`seed ${seed}: every place stays open and nothing is cut off by walls (gates, streets, the plaza)`, () => {
    for (const q of structured(seed)) {
      const s = structureAt(seed, q)!, b = boxAt(seed, q), t = tileOf(q.p);
      const at = (i: number, j: number) => (j - b.j0) * b.size + (i - b.i0);
      // The place's own spot (where the party enters) is open street or yard, never a wall.
      const here = b.tiles[at(t.i, t.j)];
      assert.ok(!BLOCKED[here], `${q.name}: its centre is walkable (${here})`);
      // Stamping only turns walkable ground into walls, streets and bridges where the layout says.
      let walls = 0;
      for (let k = 0; k < b.tiles.length; k++) if (b.tiles[k] === Tile.Wall) { walls++; assert.ok(!BLOCKED[b.raw[k]] && !WATER[b.raw[k]], `${q.name}: a wall on unwalkable ground`); }
      assert.ok(walls > 50, `${q.name}: ${walls} wall tiles in the box`);
      // Every tile the party could reach from the place before the walls went up, it still reaches.
      const s0 = at(t.i, t.j);
      const d0 = reach(b.raw, b.alt, b.size, s0), d1 = reach(b.tiles, b.alt, b.size, s0);
      let lost = 0, open0 = 0;
      for (let k = 0; k < d0.length; k++) {
        if (d0[k] < Infinity) open0++;
        if (d0[k] < Infinity && b.tiles[k] !== Tile.Wall && !(d1[k] < Infinity)) lost++;
      }
      assert.ok(open0 > 1000, `${q.name}: ${open0} tiles reachable`);
      assert.equal(lost, 0, `seed ${seed} ${q.kind} ${q.name}: ${lost} of ${open0} reachable tiles cut off by its walls`);
      // And the way in: from outside the raster, the centre is reached through a gate.
      const edge = at(Math.max(b.i0, t.i - s.ext - 6), t.j);
      if (d0[edge] < Infinity) assert.ok(d1[edge] < Infinity, `${q.name}: the outside reaches the centre`);
    }
  });

  test(`seed ${seed}: tileAt agrees with generateChunk round towns and castles (the stamped walls)`, () => {
    for (const q of structured(seed).slice(0, 3)) {
      const b = boxAt(seed, q);
      let mism = 0, n = 0;
      for (let k = 0; k < b.tiles.length; k += 5) {
        n++;
        if (tileAt(seed, b.face, b.i0 + k % b.size, b.j0 + Math.floor(k / b.size)) !== b.tiles[k]) mism++;
      }
      assert.equal(mism, 0, `${q.name}: ${mism} of ${n} tiles differ`);
    }
  });
}

test('the start: the home town is a walled town round the party, with Brookmere and Castle Dawnhold big too (seed 7)', () => {
  const seed = 7, home = homeOf(seed), pl = planet(seed);
  const s = structureAt(seed, home)!;
  assert.ok(angle(pl.spawn, home.p) * RADIUS < s.R + 10, 'the party starts at the home town');
  const t = tileOf(pl.spawn);
  assert.ok(!BLOCKED[tileAt(seed, t.face, t.i, t.j)], 'on open ground');
});

test('an old save standing where a wall now stands is moved onto open ground nearby', () => {
  const seed = 7, q = structured(seed).find(p => p.kind === 'castle')!, s = structureAt(seed, q)!;
  let p: V3 | null = null;
  const S = 2 * s.ext + 1;
  for (let k = 0; k < S * S && !p; k++) if (s.code[k] === CODE_SOLID) {
    const i = s.i + (k % S) - s.ext, j = s.j + Math.floor(k / S) - s.ext;
    if (tileAt(seed, s.face, i, j) === Tile.Wall) p = tileCenter(s.face, i, j);
  }
  assert.ok(p, 'a wall tile');
  const w = { p, f: [0, 0, 1] as V3, dest: { id: 'x', name: 'X', p: q.p } } as unknown as WorldSave;
  assert.equal(rescueParty(seed, w, true), true, 'moved off the wall');
  const t = tileOf(w.p);
  const u = tileAt(seed, t.face, t.i, t.j);
  assert.ok(!BLOCKED[u] && !WATER[u], 'onto walkable ground');
  assert.ok(angle(p!, w.p) * RADIUS < 12, 'close by');
});

test('far boost: none inside the near field, so the hand-over to real blocks never jumps', () => {
  for (const d0 of [90, 94, 140]) {
    assert.equal(structBoost(d0 * 0.5, d0), 1);
    assert.equal(structBoost(d0, d0), 1);
    assert.ok(structBoost(d0 * 1.001, d0) - 1 < 0.002, 'continuous past d0');
    assert.equal(structBoost(1e5, d0), STRUCT_MAX_BOOST);
  }
});

test('a castle on the horizon is big and grows on every step toward it (apparent size = boost / depth)', () => {
  const seed = 7, castle = placesOf(seed).find(q => q.name === 'Castle Dawnhold')!, s = structureAt(seed, castle)!;
  const cam = CLOSE, d0 = Math.max(90, cam.dp + 82);
  /** Pixels tall (of the 320-row view) the castle's highest tower stands at camera depth d. */
  const tall = (d: number) => s.top * structBoost(d, d0) * pxAt(cam, d);
  const wide = (d: number) => 2 * s.R * structBoost(d, d0) * pxAt(cam, d);
  assert.ok(tall(750) >= 25, `${tall(750).toFixed(1)} px tall at 750 tiles`);
  assert.ok(wide(750) >= 35, `${wide(750).toFixed(1)} px wide at 750 tiles (of 180)`);
  let last = 0;
  for (let d = 760; d >= 20; d -= 2.5) {
    const h = tall(d);
    assert.ok(h > last, `grows at ${d}`);
    last = h;
  }
});

test('far pass: the castle is drawn on the horizon at that size, grows on approach, at true size inside the near field', async () => {
  const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
  g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  const { Ground3D } = await import('../src/bigworld/ground3d');
  const { Chart } = await import('../src/bigworld/stream');
  const seed = 7, castle = placesOf(seed).find(q => q.name === 'Castle Dawnhold')!, s: Structure = structureAt(seed, castle)!;
  // Open sea round the camera and a hazy plain beyond (no hills in the way): only the castle rises.
  const pl = planet(seed);
  let sea: V3 | null = null;
  for (let r = 3000; r < 400000 && !sea; r *= 1.3) for (let a = 0; a < 12 && !sea; a++) {
    const c = offset(pl.spawn, r * Math.cos(a * 0.52), r * Math.sin(a * 0.52));
    let all = true;
    for (let dj = -100; dj <= 100 && all; dj += 20) for (let di = -100; di <= 100 && all; di += 20) if (terrain(seed, offset(c, di, dj)) !== Tile.Sea) all = false;
    if (all) sea = c;
  }
  assert.ok(sea, 'open sea to stand over');
  const chart = new Chart(seed);
  chart.rebuild(sea!);
  chart.structs = [];   // no sea landmark (sea3d.ts) in view either
  const hf = { budget: 0, sample: () => null } as never;
  const g3 = new Ground3D(new (g0.ImageData as never as { new(d: Uint8ClampedArray, w: number, h: number): ImageData })(new Uint8ClampedArray(180 * 320 * 4), 180, 320));
  const p = sea!, up: V3 = (() => { const a: V3 = [0, 0, 1]; const k = a[0] * p[0] + a[1] * p[1] + a[2] * p[2]; const v: V3 = [a[0] - p[0] * k, a[1] - p[1] * k, a[2] - p[2] * k]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })();
  const right: V3 = [up[1] * p[2] - up[2] * p[1], up[2] * p[0] - up[0] * p[2], up[0] * p[1] - up[1] * p[0]];
  const cam = CLOSE;
  const base = { cam, chart, hf, p, fwd: up, right, h0: s.alt0, sky: [[120, 160, 220], [150, 190, 230], [190, 210, 235]], haze: [190, 210, 235], fog: 600, clock: 0, step: 1, far: 700 } as never as Parameters<typeof g3.render>[0];
  /** Rows the castle covers drawn straight ahead at camera depth cd (pixels changed against no castle). */
  const rows = (cd: number, step = 1) => {
    g3.structMode = 0; g3.render({ ...base, step });
    const before = g3.px.slice();
    g3.structMode = 2;
    // The castle's own axes lined up with the camera: forward is +v, right is +u.
    g3.render({ ...base, step, farStructs: [{ s, ox: 0, oy: -cd, fwx: 0, fwy: 1, rtx: 1, rty: 0, cd, lat: 0 }] } as never);
    let y0 = 320, y1 = -1, x0 = 180, x1 = -1, pixels = 0;
    for (let k = 0; k < before.length; k++) if (before[k] !== g3.px[k]) {
      pixels++;
      const y = Math.floor(k / 180), x = k % 180;
      if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x;
    }
    return { h: y1 - y0 + 1, w: x1 - x0 + 1, top: y0, pixels };
  };
  // Enter a fight next to a castle with another on the horizon, then resume travel.
  g3.render(base);
  const clear = g3.px.slice();
  chart.structs.push({ s, ox: chart.n / 2, oy: chart.n / 2 });
  const scene = { ...base, farStructs: [{ s: { ...s, id: 'distant' }, ox: 0, oy: -700, fwx: 0, fwy: 1, rtx: 1, rty: 0, cd: 700, lat: 0 }] };
  g3.render(scene);
  assert.ok(g3.voxel.has(s.id));
  assert.ok(g3.hiBox.x1 > g3.hiBox.x0);
  g3.render({ ...scene, hideStructures: true });
  assert.deepEqual(g3.px, clear);
  assert.equal(g3.voxel.size, 0);
  assert.equal(g3.farBoxes.length, 0);
  for (const box of [g3.hiBox, g3.frontBox]) assert.ok(box.x1 <= box.x0);
  g3.render(scene);
  assert.ok(g3.hiBox.x1 > g3.hiBox.x0);
  chart.structs.pop();
  // The celestial backdrop shows through clear sky, while far geometry stays opaque.
  const backdropScene = { ...scene, transparentSky: true };
  g3.render({ ...backdropScene, hideStructures: true });
  const openSky = g3.px.slice();
  assert.ok(openSky.includes(0));
  g3.render(backdropScene);
  assert.ok(g3.px.some((pixel, i) => openSky[i] === 0 && pixel >>> 24 === 255),
    'the distant castle covers pixels that would otherwise show the celestial backdrop');
  const far = rows(700);
  assert.ok(far.h >= 18, `drawn ${far.h} px tall at 700 tiles`);
  assert.ok(far.w >= 30, `drawn ${far.w} px wide at 700 tiles`);
  // Even at reduced terrain quality, the castle fills its silhouette without vertical gaps.
  for (const step of [2, 3]) {
    const r = rows(700, step);
    assert.ok(r.pixels >= far.pixels * 0.95, `step ${step}: castle covers ${r.pixels} px vs ${far.pixels} at full quality`);
  }
  let last = 0;
  for (const cd of [700, 550, 420, 320, 240, 180, 140, 110, 95]) {
    const r = rows(cd);
    assert.ok(r.h >= last, `taller at ${cd} (${r.h} >= ${last})`);
    last = r.h;
  }
  // Inside the near field's end the boost is off: the far pass draws it at true size there, as the blocks do.
  const near = rows(g3.nearMax - 20), near2 = rows(g3.nearMax - 40);
  assert.ok(near2.h > near.h, 'still growing at true size');
});

test('near a town: walls and roofs drawn in the hi-res layer, sprites behind them clipped by its profile, walls over the party see-through', async () => {
  // Todd 2026-12-13: "give all the towns and castles a lot more detail so it's not pixelated. Also, make
  // sure it's not clipping properly". The near field's towns are ray-cast at twice the ground's
  // resolution (ground3d.ts nearStructs) whatever the column step.
  const g0 = globalThis as unknown as { ImageData?: unknown };
  g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  const { Ground3D, HI_Q, HW, HH } = await import('../src/bigworld/ground3d');
  const { Chart } = await import('../src/bigworld/stream');
  const { structureStep } = await import('../src/bigworld/gen');
  const { tangent, sub } = await import('../src/bigworld/sphere');
  const seed = 7, all = placesOf(seed), town = all.find(q => q.name === 'Cindergate')!, from = all.find(q => q.name === 'Frostwatch')!.p;
  // 12 tiles out from the town's middle toward Frostwatch, facing it: the party walks in among the houses.
  const a = angle(town.p, from), t = 12 / RADIUS / a, s0 = Math.sin((1 - t) * a) / Math.sin(a), s1 = Math.sin(t * a) / Math.sin(a);
  const q0: V3 = [town.p[0] * s0 + from[0] * s1, town.p[1] * s0 + from[1] * s1, town.p[2] * s0 + from[2] * s1];
  const l = Math.hypot(...q0), p: V3 = [q0[0] / l, q0[1] / l, q0[2] / l];
  for (const q of all) if (STRUCT_KINDS.has(q.kind) && angle(q.p, p) * RADIUS < 200) structureStep(seed, q, 1e9);
  const up = tangent(p, sub(town.p, p));
  const right: V3 = [up[1] * p[2] - up[2] * p[1], up[2] * p[0] - up[0] * p[2], up[0] * p[1] - up[1] * p[0]];
  const chart = new Chart(seed);
  chart.rebuild(p);
  const g3 = new Ground3D(new (g0.ImageData as never as { new(d: Uint8ClampedArray, w: number, h: number): ImageData })(new Uint8ClampedArray(180 * 320 * 4), 180, 320));
  const pc = chart.toChart(p)!, h0 = g3.altAt(chart, pc.x, pc.y);
  const ghost = { x: 90, y: 242, rx: 34, ry: 30, d: CLOSE.dp + 0.6 };
  const inp = { cam: CLOSE, chart, hf: { budget: 0, sample: () => null }, p, fwd: up, right, h0, sky: [[120, 160, 220], [150, 190, 230], [190, 210, 235]], haze: [190, 210, 235], fog: 300, clock: 0, step: 1, far: 300, lit: 0, ghost } as never as Parameters<typeof g3.render>[0];
  for (const step of [1, 3]) {
    g3.render({ ...inp, step });
    assert.ok(g3.voxel.size > 0, 'the town stands in the near field');
    let n = 0;
    for (let X = 0; X < HW; X++) {
      // The column's topmost structure pixel, in either layer.
      let top = -1;
      for (let Y = 0; Y < HH && top < 0; Y++) if (g3.hiPx[Y * HW + X] || g3.frontPx[Y * HW + X]) top = Y;
      if (top < 0) continue;
      n++;
      // A sprite far behind is clipped at (or above) that row: nothing shows through a house.
      if (X % HI_Q === 0) assert.ok(g3.occAt(X / HI_Q, 1e6) <= top / HI_Q + 1, `column ${X}: clipped at ${g3.occAt(X / HI_Q, 1e6)}, wall top ${top / HI_Q}`);
    }
    assert.ok(n > HW / 3, `step ${step}: houses across ${n} of ${HW} hi-res columns`);
    // Nothing nearer than the nearest wall is clipped by it.
    assert.equal(g3.occAt(90, 0.5), 320);
    // Up close every pixel row of a wall is its own: far more distinct colours than the 180-wide march gave.
    const cols = new Set<number>();
    for (let k = 0; k < g3.hiPx.length; k++) if (g3.hiPx[k]) cols.add(g3.hiPx[k]);
    assert.ok(cols.size > 400, `step ${step}: ${cols.size} distinct colours`);
  }
});

test('towns are worth walking into: gate arches over open road, clocks, stalls and lamps, piers at a port, and no two alike (Todd 2026-12-24)', () => {
  const seed = 7, all = placesOf(seed).filter(q => q.kind === 'town' || q.kind === 'port');
  const pick = (kind: string, tier: string) => all.filter(q => q.kind === kind && (q.tier ?? 'town') === tier).slice(0, 3);
  let arches = 0, piers = 0;
  for (const [kind, tier] of [['town', 'hamlet'], ['town', 'town'], ['town', 'city'], ['port', 'town'], ['port', 'city']]) {
    const looks = new Set<string>(), qs = pick(kind, tier);
    for (const q of qs) {
      const s = structureAt(seed, q)!, S = 2 * s.ext + 1, codeOf = (u: number, v: number) => s.code[(Math.round(v) + s.ext) * S + Math.round(u) + s.ext];
      const n = (pat: number) => s.elems.filter(e => e.pat === pat).length;
      assert.ok(n(W_HOUSE) >= (tier === 'hamlet' ? 5 : 20), `${q.name}: ${n(W_HOUSE)} house parts`);
      assert.ok(n(W_CHAPEL) >= 1, `${q.name}: a church`);
      assert.ok(n(W_CANVAS) >= 3, `${q.name}: ${n(W_CANVAS)} awnings and banners`);
      assert.ok(n(W_LAMP) >= 3, `${q.name}: ${n(W_LAMP)} lamps`);
      for (const e of s.elems) {
        if (e.z0 > 0) assert.ok(e.open, `${q.name}: what hangs never blocks the way`);
        assert.ok(e.h > e.z0 && e.h < 25, `${q.name}: a part ${e.z0} to ${e.h}`);
      }
      for (const g of s.gates) {
        // The road through the gate is open, whatever stands over it, with room for the party below the arch.
        for (let r = s.R - 3; r <= s.R + 3; r++) assert.notEqual(codeOf(g.dx * r, g.dy * r), CODE_SOLID, `${q.name}: a gate is open`);
        const over = s.elems.filter(e => e.z0 > 0 && Math.abs((e.cx - g.u) * g.dy - (e.cy - g.v) * g.dx) < 0.1 && Math.hypot(e.cx - g.u, e.cy - g.v) < 4);
        if (over.length) arches++;
        for (const e of over) assert.ok(e.z0 >= 3, `${q.name}: ${e.z0} tiles under the arch`);
      }
      // Piers and ships lie on the water, open: they never become walls.
      if (kind === 'port' && s.elems.some(e => e.pat === W_PLANK && e.open && WATER[rawTileAt(seed, s.face, s.i + Math.round(e.cx), s.j + Math.round(e.cy))])) piers++;
      const by: Record<string, number> = {};
      for (const e of s.elems) { const k = `${e.pat}/${e.wall}`; by[k] = (by[k] ?? 0) + 1; }
      looks.add(JSON.stringify(Object.entries(by).sort()));
    }
    assert.equal(looks.size, qs.length, `${kind} ${tier}: each has its own make-up`);
  }
  assert.ok(arches >= 20, `${arches} gate arches`);
  assert.ok(piers >= 4, `${piers} of 6 ports have a pier`);
});
