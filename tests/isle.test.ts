// t416u: the secret Mistveil Isle: real land out at sea, hidden from the map, hinted at in ports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inIsle, isleDrift, isleOf, ISLE_ID, ISLE_MIST, islePois, ISLE_LAIR_ID } from '../src/monsters/isle';
import { coarseElevation, planet, terrain, BLOCKED, WATER, CHUNK } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, tileOf, walk } from '../src/bigworld/sphere';
import { villagerLine } from '../src/bigworld/town-talk';

test('secret isle: real land out in the open sea, its own places, off the place catalog and the coarse map', () => {
  for (const seed of [4242, 1, 555]) {
    const pl = planet(seed);
    const i = isleOf(seed)!;
    assert.ok(i, `seed ${seed} has an isle`);
    assert.ok(angle(i.p, pl.spawn) * RADIUS > 5000, 'well away from home');
    const t0 = terrain(seed, i.p);
    assert.ok(!WATER[t0] && !BLOCKED[t0], `isle centre is walkable land (${t0})`);
    assert.ok(WATER[terrain(seed, walk(i.p, tangent(i.p, [1, 0, 0]), 70).p)], 'sea round it');
    // The globe's coarse terrain never shows it.
    assert.ok(coarseElevation(seed, i.p) < pl.seaLevel);
    assert.ok(!placesOf(seed).some(q => q.id === ISLE_ID || angle(q.p, i.p) * RADIUS < ISLE_MIST), 'not in the place catalog');
    assert.ok(inIsle(seed, i.p) && !inIsle(seed, pl.spawn));
    const ids: string[] = [];
    for (const p of [i.p, i.lair]) { const t = tileOf(p); ids.push(...islePois(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK), CHUNK).map(q => q.id)); }
    assert.ok(ids.includes(ISLE_ID) && ids.includes(ISLE_LAIR_ID));
    // In its mist the boat drifts toward it, until found.
    const near = walk(i.p, tangent(i.p, [0, 1, 0]), 300).p;
    const d = isleDrift(seed, near, false)!;
    assert.ok(angle(d, i.p) < angle(near, i.p));
    assert.equal(isleDrift(seed, near, true), null);
    assert.equal(isleDrift(seed, pl.spawn, false), null);
  }
});

test('secret isle: port villagers hint at it with a heading', () => {
  const ctx = { region: 'Here', places: [], port: true, isle: { dir: 'south-west', days: 3 } };
  const lines = new Set<string>();
  for (let npc = 0; npc < 200; npc++) lines.add(villagerLine(4242, 1, npc, 20000, ctx));
  assert.ok([...lines].some(l => /south-west/.test(l) && /(isle|island)/i.test(l)));
});
