import test from 'node:test';
import assert from 'node:assert/strict';
import { BIOMES } from '../src/palettes';
import { paletteBlend, planet, structureAt } from '../src/bigworld/gen';
import { generateFloor, planInterior, T } from '../src/bigworld/interior';
import { placesOf } from '../src/bigworld/places';
import { C_BANNER, C_PLASTER, C_ROOF, C_ROOF2, C_ROOF3, C_TOWER_ROOF } from '../src/bigworld/structures';
import { shade, townSkin } from '../src/bigworld/town-skin';
import { roofFront, roofWindows } from '../src/bigworld/town-kinds';

test('a town is painted inside in the colours it has outside', () => {
  const seed = 4242, towns = placesOf(seed).filter(p => p.kind === 'town' || p.kind === 'port').filter((_, i) => i % 12 === 0).slice(0, 8);
  assert.ok(towns.length >= 6);
  for (const p of towns) {
    const skin = townSkin(seed, p, planet(seed).regions[p.region!].palette, paletteBlend(seed, p.p)), s = structureAt(seed, p)!;
    const c = (k: number) => shade(s.rgb.subarray(k * 3, k * 3 + 3));
    assert.deepEqual([skin.plaster[0], ...skin.roofs, skin.tower, skin.banner], [C_PLASTER, C_ROOF, C_ROOF2, C_ROOF3, C_TOWER_ROOF, C_BANNER].map(c), p.name);
  }
});

test('the ground inside is the country\'s own, blended where two meet', () => {
  for (let pal = 0; pal < BIOMES.length; pal++) assert.equal(townSkin(1, { id: 'a' }, pal).turf, shade(BIOMES[pal].turf), BIOMES[pal].name);
  const half = townSkin(1, { id: 'a' }, 0, [{ pal: 0, w: 0.5 }, { pal: 4, w: 0.5 }]);
  assert.equal(half.turf, shade(BIOMES[0].turf.map((v, i) => (v + BIOMES[4].turf[i]) / 2)));
});

test('the town wall is stone, and front windows sit on the front wall', () => {
  for (let k = 0; k < 20; k++) {
    const f = generateFloor(planInterior(900 + k, { id: `town:${k}`, kind: 'town', name: 'T', region: 0 }, 3, 0, null, k % 2 ? 'town' : 'city')!, 0, 7);
    if (f.tier === 'city') assert.ok(f.tiles.subarray((f.h - 10) * f.w, (f.h - 9) * f.w).includes(T.BWall));
    for (const b of f.buildings!) for (const [x, y] of roofWindows(b)) assert.ok(x >= 0 && x + 6 <= b.w * 12 && y > b.h * 12 - roofFront(b) && y + 5 < b.h * 12, `${b.kind} ${b.w}x${b.h}`);
  }
});
