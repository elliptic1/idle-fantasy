// Mountains pass 3: walkable slopes are capped (steeper ground is cliff), the party climbs in a tight
// single file, and a save from before the cap never leaves the party trapped on new cliff.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, generateChunk, planet, SAFE_RADIUS, SLOPE_MAX, Tile, tileAt, WATER } from '../src/bigworld/gen';
import { rescueParty, WORLD_GEN } from '../src/bigworld/migrate';

import { angle, RADIUS, tangent, tileCenter, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { climbFile, formation } from '../src/bigworld/view3d';

const seed = 4242, pl = planet(seed);
/** Chunks in rings around the spawn. */
function chunksAround(n: number) {
  const out: ReturnType<typeof generateChunk>[] = [];
  for (let a = 0; a < n; a++) for (const d of [300, 900, 1600]) {
    const p = walk(pl.spawn, turn(pl.spawn, tangent(pl.spawn, [0, 0, 1]), a / n * 2 * Math.PI), d).p;
    const t = tileOf(p);
    out.push(generateChunk(seed, t.face, Math.floor(t.i / 32), Math.floor(t.j / 32)));
  }
  return out;
}

test('walkable ground is never steeper than about SLOPE_MAX (the rest is cliff)', () => {
  let walkable = 0, steep = 0, cliffs = 0;
  for (const c of chunksAround(10)) for (let j = 1; j < 31; j++) for (let i = 1; i < 31; i++) {
    const k = j * 32 + i, t = c.tiles[k];
    if (BLOCKED[t]) { cliffs++; continue; }
    if (WATER[t]) continue;
    walkable++;
    // The ground's own slope from the stored altitude (quarter tiles, rounded): allow for the rounding.
    // Each axis takes the gentler side of the tile: a trail tile at the edge of its terrace (the wall
    // down to the next tier, or the cut into the hillside) is flat on its own side (mountains-wide:
    // wider switchbacks have more such edges; a central difference read the wall as the tile's slope).
    const edge = [k, k + 1, k - 1, k + 32, k - 32].some(q => c.tiles[q] === Tile.Road);
    const side = (a: number, b: number, c0: number) => edge ? Math.min(Math.abs(a - c0), Math.abs(c0 - b)) * 2 : Math.abs(a - b);
    const g = Math.hypot(side(c.alt[k + 1], c.alt[k - 1], c.alt[k]), side(c.alt[k + 32], c.alt[k - 32], c.alt[k])) / 8;
    if (g > SLOPE_MAX + 0.5) steep++;
  }
  assert.ok(walkable > 5000 && cliffs > 0);
  assert.ok(steep / walkable < 0.004, `${steep} of ${walkable} walkable tiles too steep`);
});

test('climbing: a tight single file with small gaps; flat ground keeps the loose group', () => {
  const flat = formation(3, 1, 0).map(s => ({ ...s }));
  const same = climbFile(flat.map(s => ({ ...s })), 0);
  assert.deepEqual(same, flat, 'no climb: untouched');
  assert.ok(Math.max(...flat.map(s => Math.abs(s.lat))) > 1, 'the loose group is spread side by side');
  const file = climbFile(formation(3, 1, 0), 1);
  for (const s of file) assert.ok(Math.abs(s.lat) <= 0.3, 'all in one line (a slight zigzag, under a third of a tile)');
  const fwd = file.map(s => s.fwd).sort((a, b) => b - a);
  for (let i = 1; i < fwd.length; i++) assert.ok(fwd[i - 1] - fwd[i] > 0.2 && fwd[i - 1] - fwd[i] <= 0.45, `gap ${fwd[i - 1] - fwd[i]}`);
  assert.ok(fwd[0] - fwd[3] <= 1.3, 'no straggler');
});

/** A blocked tile some way from home whose surroundings open up within a few tiles. */
function cliffSpot(): V3 {
  for (let a = 0; a < 64; a++) for (let d = 200; d < 2400; d += 37) {
    const p = walk(pl.spawn, turn(pl.spawn, tangent(pl.spawn, [0, 0, 1]), a * 0.7), d).p, t = tileOf(p);
    if (!BLOCKED[tileAt(seed, t.face, t.i, t.j)]) continue;
    let open = 0;
    for (let di = -6; di <= 6; di++) for (let dj = -6; dj <= 6; dj++) open += BLOCKED[tileAt(seed, t.face, t.i + di, t.j + dj)] ? 0 : 1;
    if (open > 60) return tileCenter(t.face, t.i, t.j);
  }
  throw new Error('no cliff found');
}

test('an older save standing on what is now cliff loads onto open walkable ground nearby', () => {
  const g = E.newGame(Date.now(), seed);
  const p = cliffSpot();
  g.world = { p, f: tangent(p, [0, 0, 1]), gen: WORLD_GEN };
  const back = E.readSave(JSON.stringify(g), g.stamp);
  const q = back.world!.p as V3, t = tileOf(q), u = tileAt(seed, t.face, t.i, t.j);
  assert.ok(!BLOCKED[u] && !WATER[u], 'on walkable land');
  assert.ok(angle(p, q) * RADIUS < 40, `moved only a little (${(angle(p, q) * RADIUS).toFixed(1)} tiles)`);
  assert.equal(rescueParty(seed, back.world), false, 'and it stays put on the next load');
});

test('a save on good ground is left exactly where it was', () => {
  const g = E.newGame(Date.now(), seed);
  g.world = { p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]), gen: WORLD_GEN };
  const before = [...g.world.p];
  const back = E.readSave(JSON.stringify(g), g.stamp);
  assert.deepEqual([...back.world!.p], before);
  assert.ok(angle(pl.spawn, back.world!.p as V3) * RADIUS < SAFE_RADIUS + 1);
});
