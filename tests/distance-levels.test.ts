// Monster level by distance (Todd, 2026-12-12): level 1 at the starting town to level 60 at the antipode
// in rings of equal width, and the map's threat number is the same number as the monsters' level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { danger, dangerAt, dangerForLevel, displayLevel, levelAt, LEVEL_MAX, planet, ringLevel } from '../src/bigworld/gen';
import { placeThreat } from '../src/bigworld/atlas';
import { angle, norm, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import * as E from '../src/economy';

const SEEDS = [7, 1337];
const anti = (p: V3): V3 => [-p[0], -p[1], -p[2]];

test('ring level: 1 at the start, 60 at the antipode, clamp(1 + round(59 d / pi), 1, 60), monotonic', () => {
  assert.equal(ringLevel(0), 1);
  assert.equal(ringLevel(Math.PI), 60);
  assert.equal(ringLevel(-1), 1);
  assert.equal(ringLevel(4), 60);
  let prev = 0;
  for (let k = 0; k <= 3000; k++) {
    const d = k / 3000 * Math.PI, lv = ringLevel(d);
    assert.equal(lv, Math.max(1, Math.min(60, 1 + Math.round(59 * d / Math.PI))));
    assert.ok(lv >= prev, 'monotonic'); prev = lv;
  }
  assert.equal(LEVEL_MAX, 60);
});

test('the danger field is the ring level and nothing else: no noise, no second formula', () => {
  for (const seed of SEEDS) {
    const pl = planet(seed), f = tangent(pl.spawn, norm([0.3, 0.9, 0.1]));
    assert.equal(danger(seed, pl.spawn, pl.spawn), 0, 'home');
    assert.equal(displayLevel(danger(seed, pl.spawn, pl.spawn)), 1, 'Lv 1 at the start');
    assert.equal(displayLevel(danger(seed, anti(pl.spawn), pl.spawn)), 60, 'Lv 60 at the antipode');
    let prev = 0;
    for (let k = 0; k <= 120; k++) {
      const theta = k / 120 * Math.PI, p = walk(pl.spawn, f, theta * RADIUS).p;
      const d = danger(seed, p, pl.spawn);
      assert.equal(displayLevel(d), ringLevel(angle(p, pl.spawn)), 'level at ' + k + '/120 of the way');
      assert.ok(d >= prev - 1e-9, 'danger never falls moving away from home'); prev = d;
    }
    // Same distance, any bearing: the same level.
    for (const b of [[1, 0, 0], [0, 0, 1], [0.5, -0.5, 0.7]] as V3[]) {
      const g = tangent(pl.spawn, norm(b)), p = walk(pl.spawn, g, 0.4 * Math.PI * RADIUS).p;
      assert.equal(displayLevel(danger(seed, p, pl.spawn)), ringLevel(angle(p, pl.spawn)));
    }
  }
});

test('threat shown on the map is the monster level there', () => {
  for (const seed of SEEDS) {
    const pl = planet(seed), power = E.partyPower(E.newGame(0, seed));
    for (const tiles of [0, 50, 3000, 20000, 100000, 400000, 800000, 1200000, 1600000]) {
      const p = walk(pl.spawn, tangent(pl.spawn, norm([0, 1, 0.2])), tiles).p;
      const d = danger(seed, p, pl.spawn), monsters = displayLevel(d), ring = ringLevel(angle(p, pl.spawn));
      assert.equal(placeThreat(d, power).level, monsters, 'threat === monster level at ' + tiles + ' tiles');
      assert.equal(monsters, ring);
    }
    // A flag very close to the start is a Lv 1-2 threat (Todd saw 15).
    const near = walk(pl.spawn, tangent(pl.spawn, norm([0, 1, 0.2])), 4000).p;
    assert.ok(placeThreat(danger(seed, near, pl.spawn), power).level <= 2);
  }
});

test('danger <-> level conversions round-trip over the whole 1..60 scale', () => {
  for (let lv = 1; lv <= 60; lv++) assert.equal(Math.round(levelAt(dangerForLevel(lv))), lv);
  for (let lv = 1; lv < 60; lv++) assert.ok(dangerAt((lv - 1) / 59) < dangerAt(lv / 59));
  assert.equal(dangerAt(0), 0);
});

test('regions carry the ring level of their centre', () => {
  for (const seed of SEEDS) {
    const pl = planet(seed);
    for (const r of pl.regions.slice(0, 400)) {
      if (r.level === 0) continue;
      assert.equal(displayLevel(r.level), ringLevel(angle(r.p, pl.spawn)));
    }
  }
});

test('the map cards no longer warn that the party "will be beaten back"', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.ok(!/beaten back|dangerWarning|map-warn/.test(main));
  assert.ok(/Threat: /.test(main), 'the threat line stays');
});
