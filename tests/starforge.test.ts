// The Starforge from outside (Todd 2026-12-28: "It should be bigger than the towns, bigger than any of the castles.
// It should be like a whole area ... a huge, awesome, fiery, evil-looking, bad, dangerous place"): eight huge
// works on burnt ground of its own, round a moat of lava. The rules held here: it dwarfs the grandest castle on
// every world, all of it is really built, the map of tiles agrees with itself, and the party can always walk in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altitudeAt, BLOCKED, CHUNK, forgeFrame, forgeParts, generateChunk, rawTerrain, Tile, tileAt, WATER } from '../src/bigworld/gen';
import { FORGE_OUT, FORGE_R, forgeGround, Ground } from '../src/bigworld/forge-ground';
import { FORGE_WALLS } from '../src/bigworld/starforge3d';
import { STARFORGE_ID } from '../src/bigworld/places';
import { MAX_EXT, STRUCT_R, structureOf } from '../src/bigworld/structures';
import { Ground3D } from '../src/bigworld/ground3d';
import { cross, N, sub, tangent, tileCenter } from '../src/bigworld/sphere';
import { Chart } from '../src/bigworld/stream';
import { CLOSE } from '../src/bigworld/view3d';

const SEEDS = [3, 7, 42, 4242];

for (const seed of SEEDS) test(`seed ${seed}: the Starforge is whole, consistent and open`, () => {
  const f = forgeFrame(seed)!, parts = forgeParts(seed);
  assert.equal(parts.length, 8);
  assert.equal(parts[0].id, STARFORGE_ID);

  // Every work is built, burns, and fits the raster and the renderers' 255 elements.
  for (const q of parts) {
    const s = structureOf(seed, q, rawTerrain(seed));
    assert.ok(s, `${q.id} (${q.tier}) is laid out`);
    assert.ok(s.elems.length >= 20 && s.elems.length < 255, `${q.tier}: ${s.elems.length} elements`);
    assert.ok(s.ext <= MAX_EXT);
    assert.ok(s.top > (q.tier === 'citadel' ? 90 : 35), `${q.tier} is ${s.top} tiles high`);
    if (q.tier !== 'gate' && q.tier !== 'claws') assert.ok(s.vents!.length, `${q.tier} burns`);
  }

  // The tiles round it, from the chunks the game loads.
  const S = 2 * 160 + 1, tiles = new Uint8Array(S * S).fill(255);
  const c0 = Math.floor((f.i - 160) / CHUNK), c1 = Math.floor((f.i + 160) / CHUNK), d0 = Math.floor((f.j - 160) / CHUNK), d1 = Math.floor((f.j + 160) / CHUNK);
  let checked = 0;
  for (let cy = d0; cy <= d1; cy++) for (let cx = c0; cx <= c1; cx++) {
    const c = generateChunk(seed, f.face, cx, cy);
    for (let k = 0; k < CHUNK * CHUNK; k++) {
      const i = cx * CHUNK + k % CHUNK, j = cy * CHUNK + Math.floor(k / CHUNK), u = i - f.i + 160, v = j - f.j + 160;
      if (u >= 0 && v >= 0 && u < S && v < S) tiles[v * S + u] = c.tiles[k];
      if (k % 37) continue;
      checked++;
      assert.equal(tileAt(seed, f.face, i, j), c.tiles[k], `tile ${i},${j}`);
      assert.ok(Math.abs(Math.min(63.75, Math.max(0, altitudeAt(seed, f.face, i, j))) - c.alt[k] / 4) < 0.27, `height at ${i},${j}`);
    }
  }
  assert.ok(checked > 2000);

  // From its own spot the party can walk to every quarter of the plateau and out past the great gate.
  const at = (u: number, v: number) => tiles[(v + 160) * S + u + 160];
  const open = (t: number) => t !== 255 && !BLOCKED[t] && t !== Tile.Sea;
  assert.ok(open(at(0, 0)), 'its own spot is open ground');
  const seen = new Uint8Array(S * S), queue = [160 * S + 160];
  seen[queue[0]] = 1;
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q], x = k % S;
    for (const n of [x ? k - 1 : -1, x < S - 1 ? k + 1 : -1, k - S, k + S]) if (n >= 0 && n < S * S && !seen[n] && open(tiles[n])) { seen[n] = 1; queue.push(n); }
  }
  const reach = (a: number, b: number) => seen[(Math.round(a * f.gy + b * f.gx) + 160) * S + Math.round(a * f.gx - b * f.gy) + 160];
  for (const [a, b] of [[FORGE_R + 6, 0], [0, 55], [0, -55], [-55, 0], [55, 0]]) assert.ok(reach(a, b), `a way in from (${a}, ${b})`);
  // Nothing walkable on the plateau is shut in.
  let shut = 0, land = 0, lava = 0;
  for (let v = -FORGE_R; v <= FORGE_R; v++) for (let u = -FORGE_R; u <= FORGE_R; u++) {
    if (Math.hypot(u, v) > FORGE_R - 2) continue;
    const t = at(u, v);
    if (t === Tile.Lava) lava++;
    assert.ok(!WATER[t], 'no water on the plateau');
    if (open(t)) { land++; if (!seen[(v + 160) * S + u + 160]) shut++; }
  }
  assert.ok(lava > 2500, `${lava} tiles of lava`);
  assert.ok(shut < land * 0.02, `${shut} of ${land} open tiles are shut in`);
});

test('the Starforge dwarfs every town and castle', () => {
  assert.ok(FORGE_WALLS > 2.5 * Math.max(...Object.values(STRUCT_R)));
});

test('the roads cross the moat of lava', () => {
  for (let r = 40; r < FORGE_R; r++) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) assert.equal(forgeGround(a, b).g, Ground.Road);
  assert.equal(forgeGround(FORGE_OUT + 1, 0).g, Ground.Natural);
});

test('walking under the great gate never stalls the renderer', () => {
  // Every overhead sample beside the lens once looked like a cliff: a million samples a frame under the skull.
  const seed = 1, f = forgeFrame(seed)!;
  const g3 = new Ground3D({ data: new Uint8ClampedArray(180 * 320 * 4), width: 180, height: 320 } as never);
  const at = (r: number) => tileCenter(f.face, f.i + f.gx * r, f.j + f.gy * r);
  let most = 0;
  for (const [to, spots] of [[0, [62, 60, 58, 56, 54]], [140, [74, 76, 78, 80, 84]]] as const) for (const r of spots) {
    const p = at(r), fwd = tangent(p, sub(at(to), p)), chart = new Chart(seed);
    chart.rebuild(p);
    const pc = chart.toChart(p)!;
    g3.render({ cam: CLOSE, chart, hf: { budget: 0, sample: () => null } as never, p, fwd, right: cross(fwd, p), h0: g3.altAt(chart, pc.x, pc.y),
      sky: [[120, 160, 220], [150, 190, 230], [190, 210, 235]], haze: [190, 210, 235], fog: 300, clock: 0, step: 1, far: 300, lit: 0 } as never);
    most = Math.max(most, g3.hiSteps);
  }
  assert.ok(most > 1000, 'the gate is drawn');
  assert.ok(most < 60000, `${most} samples in a frame`);
});

test('beside an edge of the cube (seed 15) no work hangs over it', () => {
  const f = forgeFrame(15)!, parts = forgeParts(15);
  assert.equal(parts[0].id, STARFORGE_ID);
  for (const q of parts) {
    const s = structureOf(15, q, rawTerrain(15))!;
    assert.equal(s.face, f.face, q.id);
    assert.ok(s.elems.length >= 20 && s.i >= s.ext && s.j >= s.ext && s.i + s.ext < N && s.j + s.ext < N, q.id);
  }
});
