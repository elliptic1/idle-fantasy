// World rev 7 (design §11): a much bigger seeded world discovered by playing. Seed determinism, the
// distance -> threat curve, rumour reveals, the ETA calculation, save migration and real travel.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BIOME, biomeAt, danger, DANGER_MAX, dangerAt, displayLevel, planet } from '../src/bigworld/gen';
import { placesOf, pickRumour, PLACE_KINDS } from '../src/bigworld/places';
import { daysFor, etaSeconds, formatEta, IDLE_PACE, paceAt, SEA_SPEED } from '../src/bigworld/travel';
import { rumourLine } from '../src/bigworld/town-talk';
import { Explorer } from '../src/bigworld/explore';
import { freshWorld, migrateWorld, WORLD_GEN } from '../src/bigworld/migrate';
import { angle, N, norm, RADIUS, SCALE, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { GlobeTerrain } from '../src/bigworld/globe-terrain';

const anti = (p: V3): V3 => [-p[0], -p[1], -p[2]];

test('the planet is 100x larger: ~1.64M tiles from home to the antipode', () => {
  assert.equal(SCALE, 100);
  assert.equal(N, 8192 * 100);
  const d = Math.PI * RADIUS;
  assert.ok(d > 1.6e6 && d < 1.7e6, `antipode at ${Math.round(d)} tiles`);
});

test('seed determinism: the same seed lays out the same catalog, biomes and globe terrain', async () => {
  const a = placesOf(7);
  // A fresh copy of the places module rebuilds the catalog from scratch.
  const fresh = await import('../src/bigworld/places.ts?fresh=1') as typeof import('../src/bigworld/places');
  const b = fresh.placesOf(7);
  assert.notEqual(a, b, 'really rebuilt');
  assert.deepEqual(b.map(q => [q.id, q.kind, q.tier, q.name, q.region, q.p]), a.map(q => [q.id, q.kind, q.tier, q.name, q.region, q.p]));
  // Another seed is another world.
  const c = placesOf(8);
  assert.notDeepEqual(c.map(q => q.name).slice(0, 20), a.map(q => q.name).slice(0, 20));
  const pl = planet(7);
  for (let k = 0; k < 200; k++) {
    const p = norm([Math.sin(k * 1.7), Math.cos(k * 2.3), Math.sin(k * 0.9 + 1)]);
    assert.equal(biomeAt(7, p, pl.spawn, pl.seaLevel), biomeAt(7, p, pl.spawn, pl.seaLevel));
  }
  const t1 = new GlobeTerrain(7), t2 = new GlobeTerrain(7);
  for (let f = 0; f < 6; f++) for (let i = 0; i < 32; i += 5) for (let j = 0; j < 32; j += 7) {
    const x = (i + 0.5) / 32 * N, y = (j + 0.5) / 32 * N;
    assert.equal(t1.at(f, x, y, 0).v, t2.at(f, x, y, 0).v);
  }
});

test('the catalog: ~240 places of every kind, unique names, home and three starters close by', () => {
  for (const seed of [7, 1337, 2024]) {
    const all = placesOf(seed), pl = planet(seed);
    assert.ok(all.length >= 150 && all.length <= 300, `${all.length} places`);
    assert.equal(new Set(all.map(q => q.name)).size, all.length, 'unique names');
    for (const k of PLACE_KINDS) assert.ok(all.some(q => q.kind === k), `has a ${k}`);
    for (const tier of ['hamlet', 'town', 'city']) assert.ok(all.some(q => q.kind === 'town' && q.tier === tier), `has a ${tier}`);
    const [home, ...rest] = all;
    assert.ok(home.home && home.kind === 'town');
    assert.ok(angle(home.p, pl.spawn) * RADIUS < 40, 'home is beside the start');
    for (const q of rest.slice(0, 3)) {
      const d = angle(q.p, pl.spawn) * RADIUS;
      assert.ok(d > 4000 && d < 20000, `starter ${q.name} at ${Math.round(d)} tiles (a few hours away)`);
    }
    // Spread over the planet, not bunched: some places are more than half way round.
    assert.ok(all.filter(q => angle(q.p, pl.spawn) > Math.PI / 2).length > all.length * 0.25);
  }
});

test('distance -> threat: Lv ~1-6 within a day\'s walk of home, ~60-65 at the antipode, rising steadily', () => {
  assert.equal(dangerAt(0), 0);
  assert.equal(dangerAt(1), DANGER_MAX);
  for (let s = 0; s < 1; s += 0.01) assert.ok(dangerAt(s + 0.01) > dangerAt(s), `dangerAt rises at ${s.toFixed(2)}`);
  assert.ok(displayLevel(dangerAt(0.0005)) <= 3, 'the tutorial lands are Lv 1-3');
  assert.ok(displayLevel(dangerAt(0.005)) <= 6, 'a day out is Lv 6 at most');
  const top = displayLevel(dangerAt(1));
  assert.ok(top >= 60 && top <= 65, `antipode is Lv ${top}`);
  for (let d = 0; d < 12; d += 0.25) assert.ok(displayLevel(d + 0.25) >= displayLevel(d));
  // The real field (with local variation) follows the curve on average.
  const seed = 7, pl = planet(seed);
  const north = tangent(pl.spawn, [0, 0, 1]);
  const avg = (s: number) => {
    let sum = 0;
    for (let k = 0; k < 24; k++) {
      const f = tangent(pl.spawn, walk(pl.spawn, north, 1).p.map((v, i) => v + Math.sin(k * 2.1 + i) * 0.001) as V3);
      sum += danger(seed, walk(pl.spawn, f, s * Math.PI * RADIUS).p, pl.spawn);
    }
    return sum / 24;
  };
  const bands = [0.05, 0.25, 0.5, 0.75, 0.97].map(avg);
  for (let k = 1; k < bands.length; k++) assert.ok(bands[k] > bands[k - 1], `threat rises with distance: ${bands.map(b => b.toFixed(2)).join(' < ')}`);
  assert.ok(danger(seed, pl.spawn, pl.spawn) === 0);
  assert.ok(displayLevel(danger(seed, anti(pl.spawn), pl.spawn)) >= 55, 'the antipode is deadly');
});

test('rumours reveal unknown places a bit beyond what the party knows, pushing outward', () => {
  const seed = 7, all = placesOf(seed), home = all[0].p;
  const w = freshWorld(seed);
  const ex = new Explorer(seed, w);
  assert.ok(ex.known(all[0].id), 'home is visited');
  for (const q of all.slice(1, 4)) assert.ok(ex.rumored(q.id) && ex.knows(q.id), 'starters are rumoured');
  assert.ok(!ex.knows(all[10].id));
  const frontier = () => Math.max(...all.filter(q => ex.knows(q.id)).map(q => angle(home, q.p)));
  const f0 = frontier();
  const seen = new Set<string>();
  for (let k = 0; k < 30; k++) {
    const q = pickRumour(seed, home, id => ex.knows(id), 1000 + k)!;
    assert.ok(q, 'a place to hear of');
    assert.ok(!ex.knows(q.id) && !seen.has(q.id), 'never one already known');
    // Close to the frontier: never far inside it, at most ~0.25 rad (a few days) beyond it (plus a little noise).
    const out = angle(home, q.p) - frontier();
    assert.ok(out > -0.1 && out < 0.35, `rumour ${q.name} at ${out.toFixed(3)} rad from the frontier`);
    seen.add(q.id);
    assert.ok(ex.addRumour(q.id));
    assert.ok(!ex.addRumour(q.id), 'once');
  }
  assert.ok(frontier() > f0 + 0.05, 'discovery pushes outward');
  // The line names the place, the way and roughly how far.
  const q = all[5];
  const line = rumourLine(seed, 3, q, 'north-east', daysFor(angle(home, q.p) * RADIUS), BIOME.Forest);
  assert.ok(line.includes(q.name) && /east/.test(line), line);
  // When everything is known there is nothing left to hear.
  assert.equal(pickRumour(seed, home, () => true, 1), null);
});

test('ETA: real idle travel, ~2.5 weeks straight to the antipode (the story route winds to ~30 days), sea legs faster, readable', () => {
  const seed = 7, pl = planet(seed);
  const days = etaSeconds(seed, pl.spawn, anti(pl.spawn)) / 86400;
  assert.ok(days >= 14 && days <= 22, `home to antipode ~${days.toFixed(1)} days`);
  assert.equal(etaSeconds(seed, pl.spawn, pl.spawn), 0);
  // Splitting a route adds up (within the route-sampling error).
  const a = pl.spawn, b = walk(a, tangent(a, [0, 0, 1]), 200_000).p, m = walk(a, tangent(a, [0, 0, 1]), 100_000).p;
  const whole = etaSeconds(seed, a, b), parts = etaSeconds(seed, a, m) + etaSeconds(seed, m, b);
  assert.ok(Math.abs(whole - parts) / whole < 0.1, `${whole} vs ${parts}`);
  // Never faster than open sea, never slower than the slowest biome.
  const d = angle(a, b) * RADIUS;
  assert.ok(whole >= d / (IDLE_PACE * SEA_SPEED) && whole <= d / (IDLE_PACE * 0.8) + 1);
  // At sea the party sails.
  let sea: V3 | null = null;
  for (let k = 0; k < 400 && !sea; k++) { const p = norm([Math.sin(k), Math.cos(k * 1.3), Math.sin(k * 0.7)]); if (paceAt(seed, p) === SEA_SPEED) sea = p; }
  assert.ok(sea, 'found open sea');
  assert.equal(formatEta(19 * 86400 + 3000), '~19 days');
  assert.equal(formatEta(5 * 3600), '~5 h');
  assert.equal(formatEta(40 * 60), '~40 min');
  assert.equal(formatEta(30), 'under a minute');
});

test('migration: older worlds are re-laid at home on the big planet; heroes, gold and purchases are kept', () => {
  const g = E.newGame(0, 4242);
  g.gold = 9999; g.renown = 4; g.heroes[0].level = 30; g.iap.granted.push('tok');
  const pl = planet(4242);
  g.world = { p: anti(pl.spawn), f: tangent(anti(pl.spawn), [1, 0, 0]), fog: { x: 'AAAA' }, journal: [{ id: 'old', kind: 'town', name: 'Old', region: 1, p: anti(pl.spawn), at: 1 }], shards: 3, interiors: { old: { f: 1, c: [], at: 1 } } };
  const before = JSON.stringify({ gold: g.gold, renown: g.renown, heroes: g.heroes, gear: g.gear, iap: g.iap });
  assert.ok(migrateWorld(g));
  const w = g.world!;
  assert.equal(w.gen, WORLD_GEN);
  assert.ok(angle(w.p, pl.spawn) * RADIUS < 1, 'back at home');
  assert.equal(w.shards, 3, 'Star Shards kept');
  assert.equal(w.fog, undefined); assert.equal(w.interiors, undefined);
  assert.deepEqual(w.journal!.map(j => j.id), ['pl:0']);
  assert.equal(w.rumored!.filter(id => !id.startsWith('camp:')).length, 3);   // (+ the nearest castle camps)
  assert.deepEqual(w.camps, ['camp:0'], 'Hearth Camp is a checkpoint');
  assert.ok(w.relaid);
  assert.equal(JSON.stringify({ gold: g.gold, renown: g.renown, heroes: g.heroes, gear: g.gear, iap: g.iap }), before);
  assert.ok(!migrateWorld(g), 'a rev 7 world is left alone');
  // Through the real loader: a saved old world comes back re-laid, never broken.
  const saved = JSON.stringify({ ...E.newGame(0, 4242), world: { p: anti(pl.spawn), f: tangent(anti(pl.spawn), [1, 0, 0]) } });
  const loaded = E.readSave(saved, 1000);
  assert.equal(loaded.world!.gen, WORLD_GEN);
  assert.equal(loaded.seed, 4242);
});

test('Walk there: offline time walks the real route and arrives; the way past the frontier is refused', async () => {
  const { offlineWalk } = await import('../src/bigworld/offline');
  const seed = 7, all = placesOf(seed), pl = planet(seed);
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 12;
  g.world = freshWorld(seed);
  const target = all[1];
  g.world.dest = { id: target.id, name: target.name, p: target.p };
  const need = etaSeconds(seed, pl.spawn, target.p, 32, 12);   // [level-gap] a Lv 12 party's pace
  const r = offlineWalk(g, need * 1.6 + 1800, 1e12);
  assert.equal(r.arrived, target.name, `arrived (walked ${r.walked}, halted: ${r.halted})`);
  assert.ok(angle(g.world.p, target.p) * RADIUS < 80, 'at the place');
  assert.equal(g.world.dest, undefined, 'the trip is over');
  assert.ok(new Explorer(seed, g.world).known(target.id), 'visited: it can be warped to now');
  // Half the time gets about half way (real travel time, not a jump).
  const h = E.newGame(0, seed);
  for (const x of h.heroes) x.level = 12;
  h.world = freshWorld(seed);
  h.world.dest = { id: target.id, name: target.name, p: target.p };
  const half = offlineWalk(h, need * 0.5, 1e12);
  assert.equal(half.arrived, undefined);
  const left = angle(h.world.p, target.p) * RADIUS, total = angle(pl.spawn, target.p) * RADIUS;
  assert.ok(left > total * 0.2 && left < total * 0.85, `${Math.round(left)} of ${Math.round(total)} tiles left`);
  // A fresh party sent to the antipode stops where the lands get too dangerous.
  const weak = E.newGame(0, seed);
  weak.world = freshWorld(seed);
  weak.world.dest = { id: 'far', name: 'the far side', p: anti(pl.spawn) };
  const w = offlineWalk(weak, 14 * 86400, 1e12);
  assert.ok(w.halted && !w.arrived, 'refused');
  assert.ok(danger(seed, weak.world.p, pl.spawn) < E.partyPower(weak) + 1.5, 'not deep in deadly lands');
  assert.ok(weak.world.dest, 'still wants to go: more power lets it carry on');
});
