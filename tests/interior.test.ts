import test from 'node:test';
import assert from 'node:assert/strict';
import { castleOf, planet, REGION_COUNT, regionAt } from '../src/bigworld/gen';
import { distances, generateFloor, pathTo, planInterior, reachable, T, type Floor } from '../src/bigworld/interior';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { placesOf } from '../src/bigworld/places';

const near = (f: Floor, c: { x: number; y: number }) => {
  const d = distances(f, f.start);
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => d[(c.y + dy) * f.w + c.x + dx] >= 0);
};

test('dungeon floors are deterministic, connected, with stairs, chests and a boss at the bottom (design §2.10)', () => {
  let floors = 0, chests = 0, minis = 0;
  for (let k = 0; k < 60; k++) {
    for (const kind of ['dungeon', 'wreck'] as const) {
      const plan = planInterior(1000 + k, { id: `1:${k}:${k * 3}:0`, kind, name: 'X', region: 3 }, k % 11, k % 10)!;
      assert.ok(plan.floors >= 2 && plan.floors <= 5);
      for (let fl = 0; fl < plan.floors; fl++) {
        const f = generateFloor(plan, fl);
        assert.deepEqual(f.tiles, generateFloor(plan, fl).tiles, 'deterministic');
        assert.ok(reachable(f), `floor ${fl} of ${plan.id} connected`);
        assert.equal(f.tiles[f.up.y * f.w + f.up.x], T.Up);
        const last = fl === plan.floors - 1;
        assert.equal(!!f.boss, last);
        assert.equal(!!f.down, !last);
        if (f.down) assert.ok(pathTo(f, f.start, f.down).length > 3, 'stairs down are a walk away');
        if (f.boss) assert.ok(near(f, f.boss) && f.portal);
        for (const c of f.chests) assert.ok(near(f, c));
        if (f.miniBoss) { minis++; assert.ok(near(f, f.miniBoss)); }
        floors++; chests += f.chests.length;
      }
    }
  }
  assert.ok(chests / floors >= 1 && chests / floors <= 3, `chests per floor ${chests / floors}`);
  assert.ok(minis > 10);
});

test('castles: about a tenth of the place catalog, some ruined, one per region at most; castle visit stops reachable', () => {
  for (const seed of [7, 11, 2024]) {
    // Rev 7 (design §11.3): castles and ruins are catalog places, not one per region.
    const all = placesOf(seed);
    const castles = all.filter(q => q.castle);
    const ruined = castles.filter(q => q.castle!.ruined).length;
    assert.ok(castles.length >= 0.06 * all.length && castles.length <= 0.3 * all.length, `castles ${castles.length}/${all.length}`);
    assert.ok(ruined > 0 && ruined < castles.length, `ruined ${ruined}/${castles.length}`);
    const regions = new Set<number>();
    for (const q of castles) {
      const c = q.castle!;
      assert.ok(!regions.has(q.region), 'at most one castle per region');
      regions.add(q.region);
      assert.equal(regionAt(seed, c.p), q.region);
      assert.equal(castleOf(seed, q.region), c, 'cached and stable');
      assert.ok(angle(c.p, q.p) * RADIUS < 1, 'the castle stands at its place');
    }
    const intact = castles.find(q => !q.castle!.ruined)!.castle!;
    const plan = planInterior(seed, { id: `pl:${intact.region}`, kind: 'castle', name: intact.name, region: intact.region }, 0, 0, intact)!;
    assert.equal(plan.kind, 'castle');
    // Big castles (castle-gen.ts): hidden rooms are reachable once their secret doors are found.
    const f = generateFloor(plan, 0, 0, { secrets: 0xffff });
    for (const s of f.stops) assert.ok(pathTo(f, f.start, s.at).length > 0 || (s.at.x === f.start.x && s.at.y === f.start.y), `stop ${s.kind}`);
    assert.ok(f.npcs.some(n => n.role === 'ruler' && n.name.includes(intact.ruler)));
    assert.ok(planet(seed).regions.length === REGION_COUNT);
  }
});

test('interior saves: progress capped, offline time never walks out of an interior, music scene', async () => {
  const { interiorProgress, INTERIOR_CAP } = await import('../src/bigworld/explore');
  const { offlineWalk } = await import('../src/bigworld/offline');
  const { musicContextOf } = await import('../src/bigworld/music-context');
  const E = await import('../src/economy');
  const w = { p: [1, 0, 0] as [number, number, number], f: [0, 1, 0] as [number, number, number] };
  for (let k = 0; k < INTERIOR_CAP + 40; k++) interiorProgress(w, `d${k}`, k);
  assert.equal(Object.keys(w.interiors!).length, INTERIOR_CAP);
  assert.ok(!w.interiors!.d0 && w.interiors![`d${INTERIOR_CAP + 39}`]);
  const pl = planet(7);
  const g = E.newGame(0, 7);
  g.world = { p: pl.spawn, f: [0, 0, 1], inside: { id: 'x', kind: 'dungeon', name: 'X', region: 0, p: pl.spawn, floor: 1, entry: { p: pl.spawn, f: [0, 0, 1] } } };
  g.hp = 0.4;
  const r = offlineWalk(g, 8 * 3600, 1e12);
  assert.equal(r.walked, 0);
  assert.deepEqual(g.world.p, pl.spawn);
  assert.equal(g.hp, 0.4, '2026-12-11 (FF rules): waiting inside heals nothing');
  const base = { region: 1, neighbor: 1, biome: 2, neighborBiome: 2, mix: 0, danger: 1, power: 1, atSea: false, inTown: false, port: false, inDungeon: true, dread: false, inBattle: true, battleKind: 'dungeon' as const, boss: true, foeSize: 3, inCastle: false, interior: { theme: 'volcano', floor: 2, depth: 3, boss: true } };
  const m = musicContextOf(base);
  assert.equal(m.scene, 'dungeon'); assert.equal(m.theme, 'volcano'); assert.equal(m.battleKind, 'guardian');
  assert.equal(musicContextOf({ ...base, inDungeon: false, inBattle: false, battleKind: 'none', boss: false, inCastle: true, interior: { theme: 'castle', floor: 0, depth: 1, boss: false } }).scene, 'castle');
});

test('town visits: seeded town screens are walkable, every stop reachable, villagers talk (design §2.11)', async () => {
  const { villagerLine, wrap, compass } = await import('../src/bigworld/town-talk');
  for (let k = 0; k < 40; k++) {
    const kind = k % 3 ? 'town' : 'port';
    const plan = planInterior(500 + k, { id: `2:${k}:${k}:0`, kind, name: 'Mossford', region: 4 }, 1, k % 10)!;
    assert.equal(plan.kind, 'town');
    const f = generateFloor(plan, 0, 20000 + k);
    assert.deepEqual(f.tiles, generateFloor(plan, 0, 20000 + k).tiles, 'deterministic');
    // Procedural towns (town-gen.ts): at least an inn and a shop with keepers, and townsfolk about.
    assert.ok(f.buildings!.length >= 2 && f.npcs.filter(n => n.role === 'villager').length >= 2, `town ${k}: ${f.buildings!.length} buildings`);
    for (const st of f.stops) {
      const here = st.at.x === f.start.x && st.at.y === f.start.y;
      assert.ok(here || pathTo(f, f.start, st.at).length > 0, `town ${k} stop ${st.kind} reachable`);
    }
    assert.equal(f.stops.at(-1)!.kind, 'exit');
    assert.ok(['inn', 'shop', 'board'].every(kd => f.stops.some(s => s.kind === kd)), `town ${k} (${f.tier}) has the inn, shop and board`);
    if (f.tier !== 'hamlet') assert.ok(f.stops.some(s => s.kind === 'church'), `town ${k} has a church`);
  }
  const ctx = { region: 'Moonfen', places: [{ name: 'The Ember Vault', kind: 'dungeon' as const, dir: 'north-east' }], shard: 'south', port: false };
  const lines = new Set<string>();
  for (let n = 0; n < 60; n++) lines.add(villagerLine(1, 2, n, 3, ctx));
  assert.ok(lines.size > 15, 'varied chatter');
  assert.ok([...lines].some(l => l.includes('The Ember Vault') && l.includes('north-east')), 'rumours name nearby places');
  assert.ok(wrap('a b c d e f g h i j k l m n o p q r s t u v w x y z aa bb cc dd ee ff gg hh ii jj kk ll mm nn', 12, 3).length <= 3);
  assert.equal(compass(0), 'north'); assert.equal(compass(Math.PI / 2), 'east'); assert.equal(compass(-Math.PI / 4), 'north-west');
});

test('finds in a big town or castle: any number of spots and chests, forgotten when the layout changes', async () => {
  const { chestTaken, markSpot, resetLayout, spotFound, spotsFound, takeChest } = await import('../src/bigworld/explore');
  const r = { f: 0, c: [5], at: 0, x: 3, rep: 12, cx: 1 } as import('../src/bigworld/explore').InteriorProgress;
  assert.ok(spotFound(r, 0) && spotFound(r, 1) && !spotFound(r, 2), 'an old save reads as before');
  assert.ok(chestTaken(r, 0) && !chestTaken(r, 1) && chestTaken(r, 2));
  for (const i of [29, 30, 31, 64, 95]) { assert.ok(!spotFound(r, i)); markSpot(r, i); assert.ok(spotFound(r, i), `spot ${i}`); takeChest(r, i); assert.ok(chestTaken(r, i), `chest ${i}`); }
  assert.equal(spotsFound(r), 7);
  assert.ok(!spotFound(r, 63) && !chestTaken(r, 33));
  assert.ok(r.x! > 0 && r.xw!.every(v => v >= 0 && v < 2 ** 30), 'every word stays a small positive number');
  assert.equal(resetLayout(r, 1), false, 'the same layout: nothing forgotten');
  assert.equal(resetLayout(r, 2), true);
  assert.equal(spotsFound(r), 0); assert.ok(!chestTaken(r, 0) && r.cx === undefined);
  assert.equal(r.rep, 12, 'reputation stays');
  assert.equal(resetLayout(r, 2), false);
});
