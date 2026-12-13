// t383u: trees towered no higher than the heroes. Trees now come in sizes laid out with the props:
// shrubs, young trees, mature trees three to four heroes tall and old giants five to six, the big
// ones in a grove's heart and spaced apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutProps, Prop, zonesAt, type FloraInput } from '../src/bigworld/flora';
import { Tile } from '../src/bigworld/gen';
import { ihash } from '../src/bigworld/noise';
import { SPECIES, speciesFor, TREE_H } from '../src/bigworld/trees';
import { BIOMES } from '../src/palettes';

const W = 160, H = 160;
function grid(seed: number, i0: number, j0: number, pal = 0): FloraInput {
  const n = W * H;
  const tiles = new Uint8Array(n).fill(Tile.Ground), face = new Uint8Array(n).fill(2), I = new Int32Array(n), J = new Int32Array(n), tid = new Uint32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; I[k] = i0 + x; J[k] = j0 + y; tid[k] = ihash(seed, i0 + x, j0 + y); }
  return { seed, w: W, h: H, tiles, face, i: I, j: J, palA: new Uint8Array(n).fill(pal), palB: new Uint8Array(n).fill(pal), mix: new Uint8Array(n), tid };
}
/** A hero stands about 19 prop pixels tall at the party (32 screen pixels at the prop scale 1.69). */
const HERO = 19;

test('trees: mature trees are 3-4 heroes tall, old growth 5-6, young about 2', () => {
  assert.ok(TREE_H[1] / HERO > 1.6 && TREE_H[1] / HERO < 2.4, `young ${TREE_H[1] / HERO}`);
  assert.ok(TREE_H[2] / HERO >= 3 && TREE_H[2] / HERO <= 4, `mature ${TREE_H[2] / HERO}`);
  assert.ok(TREE_H[3] / HERO >= 5 && TREE_H[3] / HERO <= 6, `old ${TREE_H[3] / HERO}`);
});

test('trees: a mix of sizes, giants in the grove hearts, deterministic', () => {
  const inp = grid(11, 5000, 5000), sizes = new Uint8Array(W * H), out = layoutProps(inp, undefined, sizes);
  const again = new Uint8Array(W * H); layoutProps(inp, undefined, again);
  assert.deepEqual(sizes, again);
  const count = [0, 0, 0, 0], grove = [0, 0, 0, 0];
  for (let k = 0; k < W * H; k++) {
    if (out[k] !== Prop.Tree) { assert.equal(sizes[k], 0, 'only trees have sizes'); continue; }
    count[sizes[k]]++;
    grove[sizes[k]] += zonesAt(11, 2, inp.i[k] as number, inp.j[k] as number).grove;
  }
  for (let c = 0; c < 4; c++) assert.ok(count[c] > 3, `every size class appears (${count})`);
  const g = grove.map((v, c) => v / count[c]);
  assert.ok(g[3] > g[1] && g[3] > g[0], `old growth stands deeper in groves (${g.map(v => v.toFixed(2))})`);
});

test('trees: big crowns keep their distance', () => {
  const inp = grid(23, 9000, 1000), sizes = new Uint8Array(W * H);
  layoutProps(inp, undefined, sizes);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = sizes[y * W + x];
    if (c < 2) continue;
    const R = c === 3 ? 2 : 1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if ((!dx && !dy) || dx * dx + dy * dy > R * R + 1) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const o = sizes[yy * W + xx];
      if (c === 3) assert.ok(o < 3, `two giants at ${x},${y} and ${xx},${yy}`);
      if (R === 1 || dx * dx + dy * dy <= 2) assert.ok(o < 2, `two big crowns touching at ${x},${y}`);
    }
  }
});

test('trees: every biome has a species mix', () => {
  for (const b of BIOMES) {
    assert.ok(SPECIES[b.flora]?.length, `${b.name} (${b.flora})`);
    for (let look = 0; look < 6; look++) assert.ok(speciesFor(b.flora, look));
  }
  assert.ok(new Set([0, 1, 2, 3, 4, 5].map(l => speciesFor('round', l))).size >= 4, 'plains mix oaks, maples, birches and blossoms');
});
