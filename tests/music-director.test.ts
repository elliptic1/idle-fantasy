import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Director, DEFAULT_CONTEXT, areaTheme, exploreTheme, battleTheme, presenceFor, BATTLE_THEME_AFTER, AREA_SETTLE, type MusicContext } from '../src/music/director.ts';

const ctx = (o: Partial<MusicContext>): MusicContext => ({ ...DEFAULT_CONTEXT, scene: 'world', ...o });

test('area mapping covers the ten biomes and names', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(areaTheme),
    ['meadow', 'forest', 'desert', 'swamp', 'snow', 'volcanic', 'shoals', 'steppe', 'crater', 'veil']);
  assert.equal(areaTheme('Amber Dunes'), 'desert');
  assert.equal(areaTheme('The Hollow Briars'), 'meadow'); // unknown words fall back
  assert.equal(areaTheme('Briarwood'), 'forest');
  assert.equal(areaTheme(14), 'snow'); // wraps
});

test('place and danger precedence', () => {
  assert.equal(exploreTheme(ctx({ area: 2, inTown: true })), 'town');
  assert.equal(exploreTheme(ctx({ area: 2, inTown: true, port: true })), 'port');
  assert.equal(exploreTheme(ctx({ area: 2, inDungeon: true })), 'dungeon');
  assert.equal(exploreTheme(ctx({ area: 2, dread: true })), 'dread');
  assert.equal(exploreTheme(ctx({ atSea: true, dread: true })), 'maelstrom');
  assert.equal(exploreTheme(ctx({ atSea: true })), 'ocean');
  assert.equal(exploreTheme(ctx({ area: 0, biome: 'snow' })), 'snow');
  assert.equal(battleTheme(ctx({ atSea: true })), 'seaBattle');
  assert.equal(battleTheme(ctx({ boss: true })), 'guardian');
  assert.equal(battleTheme(ctx({ atSea: true, battleKind: 'seaGuardian' })), 'seaGuardian');
});

test('short fights keep the area theme with a combat layer; long fights switch with a stinger and resume after', () => {
  const d = new Director();
  let r = d.update(ctx({ area: 1 }), 0);
  assert.equal(r.theme, 'forest');
  r = d.update(ctx({ area: 1, inBattle: true }), 1);
  assert.equal(r.theme, 'forest');
  assert.ok(r.energy >= 0.55);
  r = d.update(ctx({ area: 1, inBattle: true }), 1 + BATTLE_THEME_AFTER + 0.1);
  assert.equal(r.theme, 'battle');
  assert.equal(r.transition, 'stinger');
  r = d.update(ctx({ area: 1 }), 20);
  assert.equal(r.theme, 'forest');
  assert.equal(r.transition, 'resume');
  assert.equal(r.energy, 0);
});

test('guardians switch immediately', () => {
  const d = new Director();
  d.update(ctx({ area: 4 }), 0);
  const r = d.update(ctx({ area: 4, inBattle: true, boss: true }), 0.1);
  assert.equal(r.theme, 'guardian');
  assert.equal(r.transition, 'stinger');
});

test('area changes settle before switching (no flip-flop at borders)', () => {
  const d = new Director();
  d.update(ctx({ area: 0 }), 0);
  assert.equal(d.update(ctx({ area: 1 }), 1).theme, 'meadow');
  assert.equal(d.update(ctx({ area: 0 }), 1.5).theme, 'meadow');
  assert.equal(d.update(ctx({ area: 1 }), 2).theme, 'meadow');
  assert.equal(d.update(ctx({ area: 1 }), 2 + AREA_SETTLE + 0.01).theme, 'forest');
});

test('scenes switch immediately and danger maps to energy', () => {
  const d = new Director();
  assert.equal(d.update({ ...DEFAULT_CONTEXT, scene: 'title' }, 0).theme, 'title');
  assert.equal(d.update({ ...DEFAULT_CONTEXT, scene: 'prologue' }, 0.1).theme, 'prologue');
  assert.equal(d.update(ctx({ area: 5, danger: 0.8 }), 0.2).theme, 'volcanic');
  assert.equal(d.update(ctx({ area: 5, danger: 0.8 }), 0.3).energy, 0.8);
  assert.equal(d.update({ ...DEFAULT_CONTEXT, scene: 'camp' }, 0.4).theme, 'camp');
});

test('border blend: thins toward the handover, switches at 0.6, hands back below 0.4', () => {
  const d = new Director();
  const at = (mix: number, now: number) => d.update(ctx({ area: 0, blend: { to: 'forest', mix } }), now);
  let r = at(0, 0);
  assert.equal(r.theme, 'meadow');
  assert.equal(r.presence, 1);
  r = at(0.3, 1);
  assert.equal(r.theme, 'meadow');
  assert.ok(r.presence < 1 && r.presence > 0.4, `presence ${r.presence}`);
  assert.equal(at(0.5, 1.5).presence, 0.4);
  r = at(0.59, 2);
  assert.equal(r.theme, 'meadow');
  r = at(0.61, 3);
  assert.equal(r.theme, 'forest'); // immediate: the weight carries its own hysteresis
  assert.equal(r.transition, 'bar');
  assert.ok(r.presence < 0.45, 'incoming theme arrives thin');
  assert.equal(at(0.5, 4).theme, 'forest'); // inside the dead band: no flip back
  assert.equal(at(0.41, 5).theme, 'forest');
  assert.equal(at(0.39, 6).theme, 'meadow');
  assert.equal(at(1, 7).theme, 'forest');
  assert.equal(at(1, 8).presence, 1);
  // The world may flip `area` at the border and invert the mix: still forest.
  assert.equal(d.update(ctx({ area: 1, blend: { to: 0, mix: 0.2 } }), 9).theme, 'forest');
  // Same theme on both sides: no thinning.
  assert.equal(d.update(ctx({ area: 1, blend: { to: 'Briarwood', mix: 0.5 } }), 10).presence, 1);
});

test('presence curve is smooth, symmetric and bounded', () => {
  assert.equal(presenceFor(0), 1);
  assert.equal(presenceFor(1), 1);
  assert.equal(presenceFor(0.5), 0.4);
  let prev = presenceFor(0);
  for (let m = 0; m <= 1.0001; m += 0.05) {
    const p = presenceFor(m);
    assert.ok(p >= 0.4 && p <= 1);
    assert.ok(Math.abs(prev - p) <= 0.11, 'no jumps');
    assert.ok(Math.abs(p - presenceFor(1 - m)) < 1e-9, 'symmetric');
    if (m <= 0.5) assert.ok(p <= prev + 1e-9);
    prev = p;
  }
});

test('big-world interior scenes map to places, never silence', () => {
  const d = new Director();
  const base = { ...DEFAULT_CONTEXT, area: 2 };
  assert.equal(d.update({ ...base, scene: 'town', theme: 'town' }, 0).theme, 'town');
  assert.equal(d.update({ ...base, scene: 'town', theme: 'port' }, 1).theme, 'port');
  assert.equal(d.update({ ...base, scene: 'dungeon', theme: 'cave', floor: 0 }, 2).theme, 'dungeon');
  assert.equal(d.update({ ...base, scene: 'castle', theme: 'castle' }, 3).theme, 'dungeon');
  assert.ok(d.update({ ...base, scene: 'dungeon', theme: 'cave', floor: 3 }, 4).energy >= 0.24);
  assert.equal(d.update({ ...base, scene: 'dungeon', inBattle: true, battleKind: 'guardian', boss: true }, 5).theme, 'guardian');
  assert.equal(d.update({ ...base, scene: 'mystery' as never }, 6).theme, 'desert');
  assert.equal(d.update({ ...base, scene: 'world' }, 20).theme, 'desert');
});

test('big-world held-biome stream: world flips area at 0.6 and inverts mix; music follows without flicker', () => {
  const d = new Director();
  const w = (area: number, to: number, mix: number, now: number) =>
    d.update(ctx({ area, biome: area, blend: mix > 0.02 ? { to, mix } : null }), now).theme;
  // Walk from meadow (0) into forest (1) across a wide band.
  let t = 0;
  for (const m of [0, 0.2, 0.4, 0.55, 0.59]) assert.equal(w(0, 1, m, t++), 'meadow');
  // World hands over at 0.6: area becomes forest, mix measured back toward meadow.
  assert.equal(w(1, 0, 0.4, t++), 'forest');
  for (const m of [0.45, 0.55, 0.5, 0.42]) assert.equal(w(1, 0, m, t++), 'forest'); // dithering at the border
  for (const m of [0.3, 0.1, 0]) assert.equal(w(1, 0, m, t++), 'forest');
  // Turn back: rises toward meadow, world flips back at 0.6 -> area meadow, mix 0.4 toward forest.
  for (const m of [0.2, 0.5, 0.59]) assert.equal(w(1, 0, m, t++), 'forest');
  assert.equal(w(0, 1, 0.4, t++), 'meadow');
});
