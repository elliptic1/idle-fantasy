// Tidied coasts (coast.ts, Todd 2026-12-21: fewer coastlines, like a real planet, some islands): the
// world keeps its places, and a save made on the old coasts is settled on the new ones.
import assert from 'node:assert/strict';
import test from 'node:test';
import { campsOf } from '../src/bigworld/camps';
import { asLayout, elevation, isSeaAt, lairOf, planet, randomUnit, wetAt } from '../src/bigworld/gen';
import { freshWorld, migrateWorld } from '../src/bigworld/migrate';
import { ihash } from '../src/bigworld/noise';
import { placesOf } from '../src/bigworld/places';
import { harbourAt, harbours } from '../src/bigworld/ports';
import { tangent, walk, type V3 } from '../src/bigworld/sphere';

const SEEDS = [7, 77, 4242];
const at = (seed: number, k: number) => randomUnit(ihash(seed, k, 91), ihash(seed, k, 92));

test('far fewer coastlines, about as much sea, and islands left', () => {
  for (const seed of SEEDS) {
    let before = 0, after = 0, sea = 0, isles = 0, n = 0;
    for (let k = 0; k < 40; k++) {
      const p = at(seed, k), f = tangent(p, [0.3, 0.5, 0.8]);
      let a: boolean | null = null, b: boolean | null = null, run = 0;
      for (let d = 0; d < 60_000; d += 60) {
        const q = walk(p, f, d).p, x = asLayout(() => isSeaAt(seed, q)), y = isSeaAt(seed, q);
        if (a !== null && a !== x) before++;
        if (b !== null && b !== y) { after++; if (y && run < 10_000) isles++; run = 0; }
        run += 60; a = x; b = y; n++; if (y) sea++;
      }
    }
    assert.ok(after < before * 0.1, `seed ${seed}: ${before} shores before, ${after} now`);
    assert.ok(sea / n > 0.25 && sea / n < 0.5, `seed ${seed}: ${(sea / n).toFixed(2)} sea`);
    assert.ok(isles > 0, `seed ${seed}: islands`);
  }
});

test('every place, camp and lair stays on its side of the shore, places tile for tile', () => {
  for (const seed of SEEDS) {
    for (const q of placesOf(seed)) for (const d of [0, 60, 120]) {
      const p = walk(q.p, tangent(q.p, [0.2, 0.9, 0.1]), d).p;
      assert.equal(elevation(seed, p), asLayout(() => elevation(seed, p)), `${q.name}: its ground is as it was`);
    }
    for (const c of campsOf(seed)) assert.ok(!wetAt(seed, c.p), `${c.name} is on land`);
    for (const g of planet(seed).regions) if (g.id % 9 === 0) assert.equal(wetAt(seed, lairOf(seed, g.id)), g.sea, `lair of ${g.name}`);
  }
});

test('a save from the old coasts: nobody is left in the sea, and the ship and airship are where they can be used', () => {
  const seed = 7;
  let drowned = 0;
  for (let k = 0; k < 60; k++) {
    const p = at(seed, k), veh = [{ m: 1 as const }, { m: 1 as const, canoe: 1 as const, ship: 1 as const, airship: 1 as const }][k % 2];
    const w = { ...freshWorld(seed), coast: undefined, p, f: tangent(p, [0, 0.4, 1]) as V3, vehicles: veh, airship: k % 2 ? { p } : undefined, ship: k % 2 ? { h: 'dock:1:2', p } : undefined };
    const wet = wetAt(seed, p), g = { seed, world: w };
    migrateWorld(g);
    if (wet) drowned++;
    assert.equal(w.coast, 1);
    assert.ok(!wetAt(seed, w.p) || (w as { voyage?: unknown }).voyage, `party ${k} ashore or under sail`);
    if (!wet) assert.equal(w.p, p, 'a party on land stays put');
    if (k % 2) {
      assert.ok(!wetAt(seed, w.airship!.p), 'airship on land');
      assert.ok((w as { voyage?: unknown }).voyage || harbours(seed).some(h => h.id === w.ship!.h && harbourAt(seed, h).p.join() === w.ship!.p.join()), 'ship at a harbour');
    }
    const q = w.p; migrateWorld(g); assert.equal(w.p, q, 'once');
  }
  assert.ok(drowned > 5);
});
