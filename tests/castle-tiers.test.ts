// Castles grow with the journey (IDLE-45): a region's level sets the castle's tier, and a later tier is
// a bigger wall with more rings, more towers and a taller keep; the last ones are black stone with red windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, planet, structureAt } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { C_BANNER, C_GLOW, CASTLE_TIERS, CASTLE_TIER_AT, castleTierOf, covers, CYL, faceRGB, rgbOut, RUIN, W_CURTAIN, W_GLOW, W_GLYPH, W_KEEP, W_LAMP, W_LEAF, type Structure } from '../src/bigworld/structures';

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
  let beacons = 0, mages = 0;
  for (const { q } of castles()) {
    const s = structureAt(SEED, q)!;
    // A banner hangs on some wall, tower or keep, in the castle's own colour.
    const banner = s.elems.some(e => {
      if (e.pat !== W_CURTAIN && e.pat !== W_KEEP) return false;
      const fh = e.shape === CYL ? Math.PI * e.r : e.hw;
      for (let fu = -fh; fu < fh; fu += 0.1) {
        faceRGB(s, e, 1, 0, fu, fh, e.h * 0.5, 1, 20);
        if (Math.abs(rgbOut[0] / rgbOut[2] - s.rgb[C_BANNER * 3] / s.rgb[C_BANNER * 3 + 2]) < 1e-6 && rgbOut[0] !== rgbOut[1]) return true;
      }
      return false;
    });
    assert.ok(banner, `${q.name}: a banner`);
    if (s.elems.some(e => e.pat === W_GLOW && e.wall === C_GLOW && e.h > CASTLE_TIERS[s.castleTier!].gth)) beacons++;
    assert.ok(s.rgb[C_GLOW * 3] > 100, `${q.name}: its lights have a colour`);
  }
  assert.ok(beacons >= castles().length * 0.7, `${beacons} of ${castles().length} castles carry a light on the great tower`);
  for (const q of placesOf(SEED).filter(q => q.kind === 'town' || q.kind === 'port')) {
    const s = structureAt(SEED, q)!, lamps = s.elems.filter(e => e.pat === W_LAMP);
    assert.ok(lamps.length >= 2, `${q.name}: ${lamps.length} street lamps`);
    assert.ok(lamps.every(e => e.open), `${q.name}: a lamp never blocks the street`);
    const mage = s.elems.some(e => e.pat === W_GLYPH && e.side === 3);
    if (s.tier !== 'hamlet') assert.ok(mage, `${q.name}: its wizard's tower`); else if (mage) mages++;
  }
  assert.ok(mages >= 4, `${mages} hamlets with a wizard's tower`);
});

// Todd 2026-12-24 ("make all the landmarks castles towns bigger and better with more interesting details").
const every = (seeds: number[], kind: string) => seeds.flatMap(seed => placesOf(seed).filter(q => q.kind === kind).map(q => ({ seed, q, s: structureAt(seed, q)! })));

test('every castle has its keep, however cramped the ground, and it towers over the walls', () => {
  // (Seed 5: Castle Oakhold and Starcrown stand against mountains and had none; seed 3: Castle Stormhelm.)
  for (const { seed, q, s } of every([3, 5, 7], 'castle')) {
    assert.equal(s.elems.filter(e => e.vital).length, 1, `seed ${seed} ${q.name}: a keep`);
    assert.ok(s.top >= [30, 38, 48][s.castleTier!], `seed ${seed} ${q.name} (tier ${s.castleTier}): ${s.top.toFixed(1)} tiles tall`);
  }
});

test('nothing floats: whatever hangs or stands on something else still has it', () => {
  for (const { seed, q, s } of [...every([5, 7], 'castle'), ...every([7], 'ruins')]) {
    const there = new Set(s.elems);
    for (const e of s.elems) {
      assert.ok(e.z0 <= 0 || e.on, `seed ${seed} ${q.name}: a hanging part names what holds it`);
      assert.ok(!e.on || there.has(e.on), `seed ${seed} ${q.name}: its support stands`);
      assert.ok(e.z0 <= 0 || e.open, `seed ${seed} ${q.name}: open ground under it`);
    }
  }
});

test('the gate is an arch over an open road, with headroom under the portcullis', () => {
  let arches = 0;
  for (const { q, s } of every([7], 'castle')) {
    const g = s.gates[0];
    // The road runs clear from the gate to the middle.
    for (let r = 0; r <= s.R + 4; r++) assert.ok(!s.elems.some(e => !e.open && covers(e, g.dx * r, g.dy * r, 0.2)), `${q.name}: something stands on the road at ${r}`);
    const over = s.elems.filter(e => e.z0 > 0 && covers(e, Math.round(g.u * 0.99), Math.round(g.v * 0.99), 0.4));
    for (const e of over) assert.ok(e.z0 >= 3, `${q.name}: headroom ${e.z0}`);
    if (over.length) arches++;
  }
  assert.ok(arches >= 15, `${arches} castles with an arch over the gate`);
});

test('each style builds something of its own, beyond its colours', () => {
  const by = new Map<string, Set<string>>();
  for (const { s } of every([3, 5, 7], 'castle')) {
    const set = by.get(s.style!) ?? by.set(s.style!, new Set()).get(s.style!)!;
    for (const e of s.elems) set.add(`${e.shape}/${e.roof}/${e.pat}/${e.wall}`);
  }
  assert.deepEqual([...by.keys()].sort(), ['dark', 'elven', 'ice', 'sand', 'sea', 'stone']);
  for (const [style, set] of by) {
    const own = [...set].filter(k => [...by].every(([o, t]) => o === style || !t.has(k)));
    assert.ok(own.length > 0, `${style}: a kind of piece no other style has`);
  }
});

test('ruins: a split great tower far above broken walls, and leaves over the stones', () => {
  for (const { q, s } of every([7], 'ruins')) {
    const broken = s.elems.filter(e => e.roof === RUIN).length, leaves = s.elems.filter(e => e.pat === W_LEAF).length;
    assert.ok(s.top >= 20, `${q.name}: ${s.top.toFixed(1)} tall`);
    assert.ok(broken >= 10, `${q.name}: ${broken} broken walls`);
    assert.ok(leaves >= 2, `${q.name}: ${leaves} trees and thickets`);
  }
});
