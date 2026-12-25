// Grander landmarks (Todd 2026-12-24: "make all the landmarks castles towns bigger and better with more
// interesting details"): the lighthouse, the drowned temple, the obelisk, the statue, the ice monolith and the
// smoking altar (landmark-parts-b.ts) stand well over their old size, each a scene of its own whose extras
// differ from one landmark to the next, with the way up to it open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landmarkSpec, type Archetype, type LandmarkSpec } from '../src/bigworld/landmarks';
import { CODE_SOLID, CODE_STREET, LM_EXT, structureOf, clearStructures, type RawTerrain, type Structure } from '../src/bigworld/structures';
import { tileCenter } from '../src/bigworld/sphere';

/** Per archetype: a name that keeps it, its palette, and how tall the forty old ones laid out on
 *  flat ground stood on average (tiles, top of the highest part): the new ones must average well over it. */
const KINDS: [Archetype, string, number, number][] = [
  ['lighthouse', "The Hermit's Bell", 6, 17.7], ['sunken-shrine', 'The Moon Well', 6, 5.0], ['obelisk', 'The Old Waystone', 2, 14.3],
  ['statue', 'The Weeping Stone', 2, 12.5], ['ice-monolith', 'The Old Waystone', 4, 13.6], ['smoking-altar', 'The Ember Shrine', 5, 7.0],
];
const IDS = Array.from({ length: 16 }, (_, i) => `g${i}`);
const P = tileCenter(4, 4000, 4000);
const flat = (walk: (u: number, v: number) => boolean = () => true): RawTerrain => ({
  tile: (_f, i, j) => walk(i - 4000, j - 4000) ? 0 : 3, alt: () => 10, walkable: t => t === 0, keep: () => [], palette: () => 0,
});
let n = 0;
function lay(arch: Archetype, name: string, pal: number, id: string, raw = flat()): { s: Structure; look: LandmarkSpec } {
  const look = { ...landmarkSpec(7, id, name, pal), archetype: arch };
  return { s: structureOf(7, { id: `t${n++}`, n: 5, kind: 'landmark', name, p: P, look }, raw)!, look };
}
const key = (s: Structure) => JSON.stringify(s.elems.map(e => [e.shape, e.cx, e.cy, e.hl, e.h, e.z0, e.base, e.wall, e.pat].map(v => +v.toFixed(3))));

for (const [arch, name, pal, old] of KINDS) {
  test(`${arch}: big, many parts, never the same twice, always the same for one landmark`, () => {
    const seen = new Set<string>(), counts = new Set<number>();
    let sum = 0;
    for (const id of IDS) {
      const { s } = lay(arch, name, pal, id), k = key(s);
      assert.equal(k, key(lay(arch, name, pal, id).s), `${id}: deterministic`);
      sum += s.top;
      assert.ok(s.elems.length >= 25 && s.elems.length <= 190, `${id}: ${s.elems.length} parts`);
      seen.add(k); counts.add(s.elems.length);
      for (const e of s.elems) {
        assert.ok([e.cx, e.cy, e.h, e.rh, e.bound, e.base].every(Number.isFinite) && e.h > 0 && e.hl > 0 && e.hw > 0, `${id}: sound parts`);
        if (e.z0 > 0) assert.ok(e.open && e.z0 < e.h + e.rh, `${id}: a hanging part blocks nothing and has a body`);
        assert.ok(Math.max(Math.abs(e.cx), Math.abs(e.cy)) <= LM_EXT, `${id}: inside its raster`);
      }
    }
    assert.ok(sum / IDS.length >= old * 1.25, `${(sum / IDS.length).toFixed(1)} tiles tall on average, ${old} before`);
    assert.equal(seen.size, IDS.length);
    assert.ok(counts.size >= 8, `${counts.size} different part counts: the extras differ, not only the sizes`);
  });

  test(`${arch}: the way up to it is open, and nothing walkable round it is shut in`, () => {
    for (const id of IDS) {
      const { s } = lay(arch, name, pal, id), S = 2 * s.ext + 1, seen = new Uint8Array(S * S), q = [0];
      seen[0] = 1;
      for (let h = 0; h < q.length; h++) {
        const x = q[h] % S, y = Math.floor(q[h] / S);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = x + dx, b = y + dy, m = b * S + a;
          if (a < 0 || b < 0 || a >= S || b >= S || seen[m] || s.code[m] === CODE_SOLID) continue;
          seen[m] = 1; q.push(m);
        }
      }
      let near = 99, shut = 0, street = 0;
      for (let k = 0; k < S * S; k++) {
        const d = Math.hypot(k % S - s.ext, Math.floor(k / S) - s.ext);
        if (seen[k]) near = Math.min(near, d); else if (s.code[k] !== CODE_SOLID) shut++;
        if (s.code[k] === CODE_STREET) street++;
      }
      assert.ok(near <= s.R + 2, `${id}: walked up to within ${near.toFixed(1)} of the middle (R ${s.R.toFixed(1)})`);
      assert.ok(shut <= 2, `${id}: ${shut} open tiles shut in`);
      assert.ok(s.R <= 10, `${id}: its own mass stays within ${s.R.toFixed(1)} tiles`);
      if (arch !== 'ice-monolith') assert.ok(street >= 5, `${id}: a path leads in`);
    }
  });

  test(`${arch}: on a spit of land the outlying pieces keep to the ground there is`, () => {
    clearStructures();
    const land = (u: number, v: number) => Math.hypot(u, v) < 8.5;
    for (const id of IDS.slice(0, 8)) for (const e of lay(arch, name, pal, id, flat(land)).s.elems)
      if (!e.open && Math.hypot(e.cx, e.cy) > 10) assert.fail(`${id}: a solid part ${Math.hypot(e.cx, e.cy).toFixed(1)} tiles out, over the water`);
  });
}

test('the statue stays true to its name', () => {
  const top = (name: string) => IDS.reduce((t, id) => t + lay('statue', name, 2, id).s.top, 0) / IDS.length;
  const plain = top('The Weeping Stone'), colossus = top('The Colossus'), fallen = top('The Fallen Colossus');
  assert.ok(colossus > plain * 1.1, `a colossus is the greatest of them (${colossus.toFixed(1)} against ${plain.toFixed(1)})`);
  assert.ok(fallen < plain * 0.65, `a fallen one lies in pieces (${fallen.toFixed(1)})`);
});

test('two obelisks stand where the name says twins', () => {
  const look = (name: string) => lay('obelisk', name, 2, 'g1').s.elems.filter(e => e.h + e.rh > 12 && e.roof === 3).length;
  assert.equal(look('The Twin Spires'), 2);
  assert.equal(look('The Old Waystone'), 1);
});
