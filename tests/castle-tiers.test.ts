// Castles grow with the journey (IDLE-45): a region's level sets the castle's tier, and a later tier is
// a bigger wall with more rings, more towers and a taller keep; the last ones are black stone with red windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, planet, structureAt } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { C_BANNER, C_GLOW, CASTLE_TIERS, CASTLE_TIER_AT, castleTierOf, CYL, faceRGB, rgbOut, W_GLOW, W_LAMP, W_STONE, type Structure } from '../src/bigworld/structures';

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

test('places are dressed and lit (Todd 2026-12-25): banners on the great towers, a beacon on the keep, lamps on the streets', () => {
  let beacons = 0;
  for (const { q } of castles()) {
    const s = structureAt(SEED, q)!;
    // A banner hangs on some face of a tall round tower, in the castle's own colour.
    const tw = s.elems.filter(e => e.shape === CYL && e.pat === W_STONE && e.r >= 1.5 && e.h >= 9);
    const banner = tw.some(e => {
      for (let fu = -Math.PI * e.r; fu < Math.PI * e.r; fu += 0.1) {
        faceRGB(s, e, 1, 0, fu, Math.PI * e.r, e.h - 2.6, 1, 20);
        if (Math.abs(rgbOut[0] / rgbOut[2] - s.rgb[C_BANNER * 3] / s.rgb[C_BANNER * 3 + 2]) < 1e-6 && rgbOut[0] !== rgbOut[1]) return true;
      }
      return false;
    });
    if (tw.length) assert.ok(banner, `${q.name}: a banner on a tower`);
    if (s.elems.some(e => e.pat === W_GLOW && e.wall === C_GLOW && e.h > CASTLE_TIERS[s.castleTier!].gth)) beacons++;
    assert.ok(s.rgb[C_GLOW * 3] > 100, `${q.name}: its lights have a colour`);
  }
  assert.ok(beacons >= castles().length * 0.7, `${beacons} of ${castles().length} castles carry a light on the great tower`);
  for (const q of placesOf(SEED).filter(q => q.kind === 'town' || q.kind === 'port')) {
    const s = structureAt(SEED, q)!, lamps = s.elems.filter(e => e.pat === W_LAMP);
    assert.ok(lamps.length >= 2, `${q.name}: ${lamps.length} street lamps`);
    assert.ok(lamps.every(e => e.open), `${q.name}: a lamp never blocks the street`);
  }
});
