import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateFloor, planInterior, T } from '../src/bigworld/interior';
import { dayLight } from '../src/bigworld/sky';
import { boardLights, houseLights, streetlamps, townLightLevel, townLights } from '../src/bigworld/town-night';

const plan = (k: number, port = false) => planInterior(900 + k, { id: 'town:' + k, kind: port ? 'port' : 'town', name: 'T', region: k % 7 }, 3, k % 10)!;

test('town lights: streetlamps along the streets, spaced out, on open ground; windows and door lamps on every building', () => {
  for (let k = 0; k < 30; k++) {
    const f = generateFloor(plan(k, k % 4 === 0), 0, 7);
    const lamps = streetlamps(f);
    assert.ok(lamps.length >= 3, 'town ' + k + ' has streetlamps (' + lamps.length + ')');
    for (let i = 0; i < lamps.length; i++) for (let j = i + 1; j < lamps.length; j++) {
      assert.ok(Math.hypot(lamps[i].x - lamps[j].x, lamps[i].y - lamps[j].y) >= 6 * 12 - 1e-6, 'lamps spaced');
    }
    for (const l of lamps) {
      const tx = Math.floor(l.x / 12), ty = Math.round((l.y + 1) / 12) - 1;
      const t = f.tiles[ty * f.w + tx];
      assert.ok(([T.Floor, T.Flower, T.Road, T.Stairs] as number[]).includes(t), 'lamp on open ground, got ' + t);
    }
    const houses = houseLights(f);
    const n = f.buildings?.length ?? 0;
    assert.ok(n > 0);
    assert.equal(houses.filter(l => l.kind === 'door').length, n, 'a door lamp per building');
    assert.ok(houses.filter(l => l.kind === 'window').length >= n, 'windows on the buildings');
    assert.equal(boardLights(f).length, 1, 'the notice board lantern');
    assert.deepEqual(townLights(f), townLights(f));
  }
});

test('town lights follow the clock: off at noon, on at dusk and full at midnight', () => {
  const doy = 346;
  assert.equal(townLightLevel(dayLight(12, doy)), 0);
  assert.ok(townLightLevel(dayLight(17.3, doy)) > 0.3, 'dusk');
  assert.equal(townLightLevel(dayLight(0, doy)), 1);
});

test('the town view draws the lamp posts and the night lights over the tint', () => {
  const src = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  assert.match(src, /drawTownLampPosts\(ctx, this\.townLightsFor\(s\.map\)/);
  assert.match(src, /drawTownNight\(ctx, W, H, lights, this\.light/);
});
