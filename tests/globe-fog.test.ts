// World Map fog of war (2026-12-10): clouds over every region the party has not been to, kept in the
// save; older saves start with the regions they had already walked; open sea is only partly cloudy;
// peaks rise through the cloud deck; a red glow beats at the far side of the world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Explorer, type WorldSave } from '../src/bigworld/explore.ts';
import { freshWorld } from '../src/bigworld/migrate.ts';
import { planet, regionAt } from '../src/bigworld/gen.ts';
import { cloudAlpha, cloudFog, cloudNoise, glowAt, glowPulse } from '../src/bigworld/cloudfog.ts';
import { placeById, STARFORGE_ID } from '../src/bigworld/places.ts';
import { tangent, walk, type V3 } from '../src/bigworld/sphere.ts';

const SEED = 12345;
const src = { tileAt: () => 0, paletteAt: () => 0 };

test('a new world knows only its home region; walking into a new region reveals it and it is saved', () => {
  const pl = planet(SEED), w = freshWorld(SEED);
  const ex = new Explorer(SEED, w);
  const home = regionAt(SEED, pl.spawn);
  assert.ok(ex.regionSeen(home));
  assert.equal(ex.regionCount, 1);
  // Walk ~100,000 tiles: well past the home region.
  let p: V3 = pl.spawn, f = tangent(p, [0, 0, 1]);
  for (let k = 0; k < 50; k++) { ({ p, f } = walk(p, f, 2000)); ex.reveal(p, src); }
  const far = regionAt(SEED, p);
  assert.notEqual(far, home);
  assert.ok(ex.regionSeen(far), 'the region underfoot is revealed');
  assert.ok(ex.regionCount >= 3);
  // Persisted: a fresh Explorer over the same save sees the same regions.
  const again = new Explorer(SEED, JSON.parse(JSON.stringify(w)) as WorldSave);
  assert.equal(again.regionCount, ex.regionCount);
  assert.ok(again.regionSeen(far));
});

test('an old save (before the globe fog) starts with the regions it had already been to', () => {
  const pl = planet(SEED), w = freshWorld(SEED);
  let p: V3 = pl.spawn, f = tangent(p, [1, 0, 0]);
  const trail: V3[] = [];
  for (let k = 0; k < 40; k++) { ({ p, f } = walk(p, f, 2000)); trail.push(p); }
  const old: WorldSave = { ...w, p, trail };
  delete old.regions;
  const ex = new Explorer(SEED, old);
  assert.ok(ex.regionSeen(regionAt(SEED, pl.spawn)), 'home');
  assert.ok(ex.regionSeen(regionAt(SEED, trail[15])), 'along the trail');
  assert.ok(ex.regionSeen(regionAt(SEED, p)), 'where the party stands');
  assert.equal(typeof old.regions, 'string', 'written to the save');
});

test('the cloud mask is clear over visited regions and cloudy elsewhere', () => {
  const pl = planet(SEED), w = freshWorld(SEED), ex = new Explorer(SEED, w);
  const fog = cloudFog(SEED);
  fog.update(id => ex.regionSeen(id), 'test-1', [pl.spawn]);
  assert.ok(fog.coverAt(pl.spawn) < 0.1, `home is clear (${fog.coverAt(pl.spawn)})`);
  const anti: V3 = [-pl.spawn[0], -pl.spawn[1], -pl.spawn[2]];
  assert.ok(fog.coverAt(anti) > 0.95, 'the far side is under cloud');
  assert.equal(fog.update(id => ex.regionSeen(id), 'test-1', [pl.spawn]), false, 'unchanged: no rebuild');
});

test('open sea is only partly cloudy, land nearly hidden, peaks poke through', () => {
  let land = 0, sea = 0, clear = 0;
  for (let k = 0; k < 2000; k++) {
    const n = cloudNoise([Math.cos(k), Math.sin(k * 1.3), Math.cos(k * 0.7)].map(v => v) as V3, 5);
    land += cloudAlpha(1, 0, n, 4); const s = cloudAlpha(1, 1, n, 1); sea += s; if (s < 0.1) clear++;
  }
  assert.ok(land / 2000 > 0.8, `land ${land / 2000}`);
  assert.ok(sea / 2000 < 0.65 && clear > 300, `sea ${sea / 2000}, clear gaps ${clear}`);
  assert.ok(cloudAlpha(1, 0, 0.6, 12) < 0.05, 'a high peak stands above the clouds');
  assert.equal(cloudAlpha(0, 0, 0.6, 4), 0, 'visited: no cloud');
});

test('the red glow sits on the Starforge at the far side and beats', () => {
  const pl = planet(SEED), site = placeById(SEED, STARFORGE_ID)!.p;
  const d = site[0] * pl.spawn[0] + site[1] * pl.spawn[1] + site[2] * pl.spawn[2];
  assert.ok(d < -0.9, 'opposite home');
  assert.ok(glowAt(1) > 0.99 && glowAt(0.5) === 0);
  const beats = Array.from({ length: 160 }, (_, i) => glowPulse(i / 100));
  assert.ok(Math.max(...beats) > 0.9 && Math.min(...beats) < 0.3);
});
