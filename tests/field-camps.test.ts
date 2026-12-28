// Field camps (Todd 2026-12-22: "sent back 9 days to a level 1 camp. There should be camps spread out
// everywhere"): a party that has reached no camp but Hearth Camp still wakes close to where it fell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campById, HEARTH_ID, unlockCamp } from '../src/bigworld/camps';
import { fieldCampsNear } from '../src/bigworld/field-camps';
import { BLOCKED, CHUNK, danger, generateChunk, planet, terrain, WATER } from '../src/bigworld/gen';
import { dangerLimit, FARM_WINDOW, offlineWalk, respawnPoint } from '../src/bigworld/offline';
import { freshWorld } from '../src/bigworld/migrate';
import * as E from '../src/economy';
import { landOf } from '../src/bigworld/ports';
import { placesOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';
import type { WorldSave } from '../src/bigworld/explore';

const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
const save = (p: V3): WorldSave => ({ p, f: tangent(p, [0, 0, 1]), camps: [HEARTH_ID] });

test('a wipe at the Ruins of Gullspire, and all over the world, wakes the party close by on the same landmass', () => {
  const seed = 1337, home = planet(seed).spawn;
  const all = placesOf(seed).filter(q => ['ruins', 'cave', 'tower', 'town'].includes(q.kind));
  const spots = [all.find(q => q.name === 'Ruins of Gullspire')!, ...all.filter((_, i) => i % 14 === 3)];
  assert.ok(spots[0] && spots.length > 5);
  for (const q of spots) {
    const c = respawnPoint(seed, save(q.p), danger(seed, q.p, home), q.p);
    assert.ok(tiles(c.p, q.p) < 4000, `${q.name}: ${c.name} is ${Math.round(tiles(c.p, q.p))} tiles away`);
    assert.equal(landOf(seed, c.p), landOf(seed, q.p), `${q.name}: same landmass`);
    const t = terrain(seed, c.p);
    assert.ok(!BLOCKED[t] && !WATER[t], 'on walkable land');
  }
});

test('beaten again and again: back to lands it can farm, still far short of home', () => {
  const seed = 1337, home = planet(seed).spawn, q = placesOf(seed).find(x => x.name === 'Ruins of Gullspire')!;
  const power = danger(seed, q.p, home), now = 1e12, w = save(q.p);
  w.wipes = [now - 60_000];
  assert.ok(tiles(respawnPoint(seed, w, power, q.p, power, now).p, q.p) < 4000, 'the second wipe still wakes close by');
  w.wipes = [now - 120_000, now - 60_000];
  const c = respawnPoint(seed, w, power, q.p, power, now);
  assert.ok(danger(seed, c.p, home) <= dangerLimit(power, true) + 1e-9);
  assert.ok(tiles(c.p, q.p) < 60_000, `${Math.round(tiles(c.p, q.p))} tiles back`);
  w.wipes = [now - FARM_WINDOW - 2, now - FARM_WINDOW - 1];
  assert.ok(tiles(respawnPoint(seed, w, power, q.p, power, now).p, q.p) < 4000, 'old wipes do not count');
});

test('field camps: found by id, drawn in their chunk, unlocked like any camp', () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'town' && fieldCampsNear(seed, q.p, 3000).length > 2)!.p;
  const c = fieldCampsNear(seed, p, 3000)[0], t = tileOf(c.p);
  assert.deepEqual(campById(seed, c.id), c);
  assert.ok(generateChunk(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK)).pois.some(q => q.id === c.id && q.kind === 'camp'));
  const w = save(p);
  assert.ok(unlockCamp(seed, w, c.id).fresh && w.camps!.includes(c.id));
  assert.equal(campById(seed, 'camp:f:9:1:1'), undefined);
  assert.equal(campById(seed, 'camp:f:0:9999:1'), undefined);
});

test('away at the edge of its strength: a run of defeats costs a tenth of the gold once, not every time', () => {
  const seed = 1337, home = planet(seed).spawn, g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  // (Lv 22: with the 2026-12-27 gear curve a Lv 24 party is beaten only once on this road.)
  g.heroes.forEach(h => { h.level = 22; }); g.gear.forEach(r => { r.tier = 3; });
  g.gold = 100_000;
  let p = home, f = tangent(home, [0.3, 1, 0.2]);
  while (danger(seed, p, home) < E.partyPower(g) + 0.5) { const n = walk(p, f, 5000); p = n.p; f = n.f; }
  g.world.p = p; g.world.f = f; g.world.dest = { id: 'x', name: 'x', p: walk(p, f, 300_000).p };
  const r = offlineWalk(g, 8 * 3600, 1e12);
  assert.ok(r.wipes >= 2, `${r.wipes} wipes`);
  assert.ok(g.gold >= 89_000, `${Math.round(g.gold)} gold left`);
});
