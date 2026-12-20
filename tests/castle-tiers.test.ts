// Castles grow with the journey (IDLE-45): a region's level sets the castle's tier, and a later tier is
// a bigger wall with more rings, more towers and a taller keep; the last ones are black stone with red windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, planet, structureAt } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { CASTLE_TIERS, CASTLE_TIER_AT, castleTierOf, CYL, type Structure } from '../src/bigworld/structures';

const SEED = 7;
const castles = () => placesOf(SEED).filter(q => q.kind === 'castle').map(q => ({ q, level: levelOf(planet(SEED).regions[q.region].level) }));

test('tier follows the region level', () => {
  assert.deepEqual([0, 19, 20, 39, 40, 70].map(castleTierOf), [0, 0, 1, 1, 2, 2]);
  assert.equal(CASTLE_TIER_AT.length, CASTLE_TIERS.length - 1);
});

test('later castles are bigger: more rings, more towers, a taller keep', () => {
  const by: Structure[][] = [[], [], []];
  for (const { q, level } of castles()) {
    const s = structureAt(SEED, q)!;
    assert.equal(s.castleTier, castleTierOf(level), q.name);
    by[s.castleTier!].push(s);
  }
  assert.ok(by.every(l => l.length > 0), 'seed 7 has castles of every tier');
  // (median: a castle on a cramped site loses towers whatever its tier)
  const avg = (l: Structure[], f: (s: Structure) => number) => l.map(f).sort((a, b) => a - b)[l.length >> 1];
  const towers = (s: Structure) => s.elems.filter(e => e.shape === CYL).length;
  const height = (s: Structure) => s.top;
  assert.ok(by[0].every(s => s.rings === 1) && by[1].concat(by[2]).every(s => s.rings === 2), 'one ring early, two from the middle on');
  for (const f of [(s: Structure) => s.R, towers, height, (s: Structure) => s.elems.length]) {
    assert.ok(avg(by[0], f) < avg(by[1], f) && avg(by[1], f) < avg(by[2], f), String(f));
  }
});

test('the last castles are dark with lit windows; every castle keeps its gate open', () => {
  for (const { q } of castles()) {
    const s = structureAt(SEED, q)!;
    const stone = s.rgb[0] + s.rgb[1] + s.rgb[2];
    if (s.castleTier === 2) { assert.ok(stone < 200, `black stone: ${q.name}`); assert.ok(s.rgb[15 * 3] > 200, 'windows lit red'); }
    else assert.ok(stone > 200 || s.style === 'dark', `light stone before the last tier: ${q.name}`);
    assert.equal(s.gates.length, 1);
  }
});
