import test from 'node:test';
import assert from 'node:assert/strict';
import { distances, generateFloor, passable, planInterior, T, type Floor } from '../src/bigworld/interior';
import { TOWN_SIZE, townTier } from '../src/bigworld/town-gen';

const plan = (k: number, port = false) => planInterior(900 + k, { id: `town:${k}`, kind: port ? 'port' : 'town', name: 'T', region: k % 7 }, 3, k % 10)!;
const reach = (f: Floor) => { const d = distances(f, f.start); return (x: number, y: number) => d[y * f.w + x] >= 0; };
/** A screen at the close town camera shows about 10 x 12 tiles. */
const SCREEN = 10 * 12;

test('three seeded sizes: hamlet about a screen or two, town 3-5, city 8-10', () => {
  const seen = new Set<string>();
  for (let k = 0; k < 80; k++) seen.add(townTier(plan(k)));
  assert.deepEqual([...seen].sort(), ['city', 'hamlet', 'town']);
  const screens = (t: keyof typeof TOWN_SIZE) => TOWN_SIZE[t][0] * TOWN_SIZE[t][1] / SCREEN;
  assert.ok(screens('hamlet') <= 2, `hamlet ${screens('hamlet').toFixed(1)}`);
  assert.ok(screens('town') >= 3 && screens('town') <= 5, `town ${screens('town').toFixed(1)}`);
  assert.ok(screens('city') >= 8 && screens('city') <= 10.5, `city ${screens('city').toFixed(1)}`);
  for (let k = 0; k < 6; k++) assert.notEqual(townTier(plan(k, true)), 'hamlet', 'ports are never hamlets');
});

test('every town is walkable: all spots, stops and doors reachable from the gate; deterministic per day', () => {
  for (let k = 0; k < 60; k++) {
    const p = plan(k, k % 4 === 0), f = generateFloor(p, 0, 7);
    assert.deepEqual(f.tiles, generateFloor(p, 0, 7).tiles);
    const ok = reach(f);
    for (const s of f.spots!) assert.ok(ok(s.at.x, s.at.y), `town ${k} spot ${s.kind}`);
    for (const st of f.stops) {
      const here = st.at.x === f.start.x && st.at.y === f.start.y;
      assert.ok(here || ok(st.at.x, st.at.y) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => ok(st.at.x + dx, st.at.y + dy)), `town ${k} stop ${st.kind}`);
    }
    for (const b of f.buildings!) if (b.enter && !b.locked) assert.ok(ok(b.door.x, b.door.y), `town ${k} ${b.kind} door`);
    assert.ok(f.spots!.length <= 30, 'fits the progress bitmask');
  }
});

test('enterable buildings: keepers inside behind their counters; houses have cellars and attics with chests', () => {
  let ladders = 0, keepers = 0;
  for (let k = 0; k < 40; k++) {
    const f = generateFloor(plan(k), 0, 1);
    for (const b of f.buildings!) {
      if (!b.enter) continue;
      for (let y = b.y + 1; y < b.y + b.h - 1; y++) for (let x = b.x + 1; x < b.x + b.w - 1; x++) {
        const t = f.tiles[y * f.w + x];
        assert.ok([T.Plank, T.Counter, T.Altar, T.Down, T.Stairs].includes(t as never), `inside ${b.kind}: tile ${t}`);
      }
      const inside = (c: { x: number; y: number }) => c.x > b.x && c.x < b.x + b.w - 1 && c.y > b.y && c.y < b.y + b.h - 1;
      if (b.kind !== 'house') { assert.ok(f.npcs.some(n => n.role !== 'villager' && inside(n.at)), `${b.kind} has its keeper`); keepers++; }
    }
    for (const s of f.spots!) if (s.kind === 'cellar' || s.kind === 'attic') { ladders++; assert.ok(s.chest !== undefined && f.chests[s.chest], 'a chest by the ladder'); }
  }
  assert.ok(keepers > 80 && ladders > 5, `${keepers} keepers, ${ladders} ladders`);
});

test('districts and hidden corners: cities get a river with bridges, great stairs and the castle approach; ports get docks', () => {
  let city = 0, port = 0, gardens = 0;
  for (let k = 0; k < 120 && (city < 5 || port < 5); k++) {
    const isPort = k % 3 === 0, p = plan(k, isPort), f = generateFloor(p, 0, 3);
    const kinds = new Set(f.districts!.map(d => d.kind)), spots = new Set(f.spots!.map(s => s.kind));
    assert.ok(kinds.has('market') && kinds.has('inn') && kinds.has('temple') && kinds.has('outskirts'));
    if (spots.has('garden')) gardens++;
    if (f.tier === 'city') {
      city++;
      assert.ok(kinds.has('castle') && spots.has('castle') && spots.has('stairs'), 'castle approach up the great stairs');
      assert.ok(f.tiles.includes(T.Bridge) && f.tiles.includes(T.Hazard), 'a river crossed by bridges');
      assert.ok(f.spots!.length >= 10, `city spots ${f.spots!.length}`);
    }
    if (isPort) { port++; assert.ok(kinds.has('docks') && f.tiles.includes(T.Bridge), 'docks with piers'); }
  }
  assert.ok(city >= 5 && port >= 5);
  assert.ok(gardens >= 1, 'secret gardens turn up');
});

test('the locked house opens after a quest: its secret spot only counts once unlocked', () => {
  let tried = 0;
  for (let k = 0; k < 60; k++) {
    const p = plan(k);
    const shut = generateFloor(p, 0, 1, { unlocked: false }), open = generateFloor(p, 0, 1, { unlocked: true });
    const b = shut.buildings!.find(x => x.locked);
    if (!b) continue;
    tried++;
    assert.equal(shut.tiles[b.door.y * shut.w + b.door.x], T.Locked);
    assert.ok(!passable(shut, b.door.x, b.door.y), 'locked shut');
    assert.ok(!shut.spots!.some(s => s.kind === 'secret'));
    assert.equal(open.tiles[b.door.y * open.w + b.door.x], T.Door);
    const sec = open.spots!.find(s => s.kind === 'secret');
    assert.ok(sec && reach(open)(sec.at.x, sec.at.y), 'the secret room is reachable once open');
  }
  assert.ok(tried >= 10, `locked houses ${tried}`);
});
