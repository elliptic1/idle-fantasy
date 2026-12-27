// t396u / t400u: procedural landmarks (deterministic looks that fit biome and name) and the
// first-visit arrival moment (persisted, ARRIVAL_SECS of game time, also in the offline sim).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, BY_FAMILY, FAMILY_BY_PAL, landmarkSpec, nameTags, pickArchetype, regionLandmarks, specOfPoi } from '../src/bigworld/landmarks';
import { Arrival, ARRIVAL_ZOOM, arrivalSeen, markArrival, PLAIN_SECS } from '../src/bigworld/arrival';
import { CHUNK, generateChunk, planet } from '../src/bigworld/gen';
import { tileOf } from '../src/bigworld/sphere';
import { newGame, readSave } from '../src/economy';
import { freshWorld } from '../src/bigworld/migrate';

const NAMES = ['The Weeping Stone', 'The Old Waystone', "The Giant's Chair", 'The Sky Arch', 'The Singing Pillar', 'The Moon Well', 'The Fallen Colossus', 'The Twin Spires', "The Hermit's Bell", 'The Ember Shrine', 'The Glass Tree', "The Wanderer's Cairn"];

test('generation is deterministic: same seed and id, same landmark', () => {
  for (let i = 0; i < 40; i++) {
    const a = landmarkSpec(11, `3:${i}:7:0`, NAMES[i % 12], i % 10);
    const b = JSON.parse(JSON.stringify(landmarkSpec(11, `3:${i}:7:0`, NAMES[i % 12], i % 10)));
    assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
  }
  // A fresh module cache would give the same answer: compare against a re-derived spec with a different cache key path.
  const x = landmarkSpec(5, 'a', 'The Sky Arch', 0), y = landmarkSpec(5, 'a', 'The Sky Arch', 0);
  assert.equal(x.h, y.h); assert.equal(x.archetype, y.archetype); assert.equal(x.lore, y.lore);
});

test('different seeds and ids vary the look (height, parts, wear, palette)', () => {
  const specs = Array.from({ length: 60 }, (_, i) => landmarkSpec(1000 + i, `0:${i}:0:0`, 'The Old Waystone', 0));
  const sig = new Set(specs.map(s => `${s.archetype}|${s.h}|${s.parts}|${s.variant}|${s.stone}|${Math.round(s.wear * 4)}`));
  assert.ok(sig.size > 40, `only ${sig.size} distinct looks`);
  assert.ok(new Set(specs.map(s => s.archetype)).size >= 2, 'plains landmarks use both plains archetypes');
});

test('biomes pick their own archetypes; different biomes give different archetypes', () => {
  const seen = new Map<string, Set<string>>();
  for (let pal = 0; pal < 10; pal++) {
    const fam = FAMILY_BY_PAL[pal];
    for (let i = 0; i < 40; i++) {
      // A name with no shape words: the biome decides.
      const s = landmarkSpec(3, `${pal}:${i}:1:0`, "The Wanderer's Cairn", pal);
      assert.ok(BY_FAMILY[fam].includes(s.archetype), `${fam} got ${s.archetype}`);
      (seen.get(fam) ?? seen.set(fam, new Set()).get(fam)!).add(s.archetype);
    }
  }
  const all = new Set([...seen.values()].flatMap(s => [...s]));
  assert.ok(all.size >= 10, `${all.size} archetypes across biomes`);
  assert.ok(!seen.get('desert')!.has('ice-monolith') && !seen.get('snow')!.has('obelisk'));
  assert.equal(ARCHETYPES.length, 12);
});

test('the look stays true to the name', () => {
  for (let pal = 0; pal < 10; pal++) for (let h = 0; h < 6; h++) {
    const fam = FAMILY_BY_PAL[pal];
    assert.equal(pickArchetype(fam, 'The Sky Arch', h), 'stone-arch');
    assert.equal(pickArchetype(fam, 'The Glass Tree', h), 'ancient-tree');
    assert.equal(pickArchetype(fam, 'The Fallen Colossus', h), 'statue');
    assert.ok(['forest-shrine', 'sunken-shrine', 'smoking-altar'].includes(pickArchetype(fam, 'The Ember Shrine', h)));
    assert.notEqual(pickArchetype(fam, 'Sunken Shrine of the Tide', h), 'lighthouse');
    assert.ok(['ruined-tower', 'lighthouse'].includes(pickArchetype(fam, "The Hermit's Bell", h)));
  }
  assert.ok(nameTags('The Moon Well').includes('well'));
  assert.ok(landmarkSpec(1, 'x', 'The Twin Spires', 0).twin);
});

test('real chunk landmarks get specs; region API lists named landmarks with ids and positions', () => {
  const seed = 7, pl = planet(seed);
  let n = 0;
  const t = tileOf(pl.spawn), c0 = Math.floor(t.i / CHUNK), r0 = Math.floor(t.j / CHUNK);
  for (let k = 0; k < 400 && n < 5; k++) for (const q of generateChunk(seed, t.face, c0 + (k % 20) - 10, r0 + Math.floor(k / 20) - 10).pois) {
    if (q.kind !== 'landmark') continue;
    const s = specOfPoi(seed, q);
    assert.equal(s.palette, pl.regions[q.region].palette);
    assert.ok(s.h > 20 && s.lore.length > 10);
    n++;
  }
  assert.ok(n > 0, 'found chunk landmarks');
  let listed = 0;
  for (let r = 0; r < 60; r++) for (const lm of regionLandmarks(seed, r)) {
    assert.equal(lm.region, r); assert.equal(lm.p.length, 3); assert.ok(lm.id && lm.name && lm.spec.archetype);
    listed++;
  }
  assert.ok(listed > 0);
});

test('the short stop (no camera shot): ~1.3x ease-in, 5 s, tap skips, card readable in between', () => {
  const a = new Arrival('x', landmarkSpec(1, 'x', 'The Sky Arch', 0));
  assert.equal(a.k, 0);
  for (let t = 0; t < 2.5; t += 0.1) a.step(0.1);
  assert.ok(Math.abs(a.zoom - ARRIVAL_ZOOM) < 1e-6 && a.card === 1 && a.scale > 1.25);
  for (let t = 0; t < 3; t += 0.1) a.step(0.1);
  assert.ok(a.done && a.k === 0);
  assert.equal(PLAIN_SECS, 5);
  const b = new Arrival('y', a.spec);
  b.step(1); b.skip();
  assert.ok(b.left <= 0.71 && !b.done);
  b.step(0.8);
  assert.ok(b.done);
});

test('visited flag persists in the save; an old save without it loads', () => {
  const g = newGame(0, 9);
  delete g.modules;
  const old = readSave(JSON.stringify(g), 0);
  assert.equal(arrivalSeen(old, 'lm1'), false);
  markArrival(old, 'lm1'); markArrival(old, 'lm1');
  const back = readSave(JSON.stringify(old), 0);
  assert.equal(arrivalSeen(back, 'lm1'), true);
  assert.deepEqual((back.modules!.landmarks as { seen: string[] }).seen, ['lm1']);
});

test('offline sim: deterministic, each first landmark visit costs ARRIVAL_SECS once', async () => {
  const { offlineWalk } = await import('../src/bigworld/offline');
  const run = () => {
    const g = newGame(0, 21);
    g.world = freshWorld(21);
    g.heroes.forEach(h => { h.level = 30; });
    const r = offlineWalk(g, 6 * 3600, 1e12);
    return { r, g };
  };
  const a = run(), b = run();
  assert.deepEqual(a.r, b.r);
  assert.deepEqual(a.g.modules?.landmarks, b.g.modules?.landmarks);
  const seen = (a.g.modules?.landmarks as { seen: string[] } | undefined)?.seen ?? [];
  assert.equal(a.r.arrivals ?? 0, seen.length);
  assert.ok((a.r.arrivals ?? 0) >= 1, `offline: ${a.r.walked} tiles, ${a.r.found.length} found, no landmark arrivals`);
});
