// The bigger towns (Todd 2026-12-25, town-gen.ts): many kinds of buildings with their own rooms, things to find
// (Floor.features), a stop for every venue, feature and person worth a word, and all of it within reach of the gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { distances, generateFloor, planInterior, SOLID, T, type Floor, type TownTier } from '../src/bigworld/interior';
import { TOWN_CHESTS } from '../src/bigworld/town-gen';
import { KINDS } from '../src/bigworld/town-kinds';
import { NPC_LOOK } from '../src/townsfolk';

const town = (k: number, tier: TownTier, port = false, day = 3) => {
  const p = planInterior(700 + k, { id: `town:p${k}`, kind: port ? 'port' : 'town', name: 'T', region: k % 7 }, 3, k % 10, null, tier)!;
  return generateFloor(p, 0, day);
};
const TIERS: TownTier[] = ['hamlet', 'town', 'city'];
const reach = (f: Floor) => { const d = distances(f, f.start); return (c: { x: number; y: number }) => d[c.y * f.w + c.x] >= 0; };
const inside = (f: Floor, bi: number, c: { x: number; y: number }) => { const b = f.buildings![bi]; return c.x >= b.x && c.x < b.x + b.w && c.y >= b.y && c.y < b.y + b.h; };
const BIG_THINGS = new Set(['statue', 'ruin', 'pond', 'bandstand']);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

test('a town of each size is full of places: buildings, kinds, people, things and stops', () => {
  const want = { hamlet: { b: 5, kinds: 4, people: 9, stops: 10, features: 2 }, town: { b: 14, kinds: 9, people: 26, stops: 26, features: 10 }, city: { b: 28, kinds: 16, people: 55, stops: 48, features: 22 } };
  for (const tier of TIERS) {
    const fs = Array.from({ length: 16 }, (_, k) => town(k, tier)), w = want[tier];
    for (const f of fs) {
      assert.ok(f.buildings!.length >= w.b, `${tier}: ${f.buildings!.length} buildings`);
      assert.ok(new Set(f.buildings!.map(b => b.kind)).size >= w.kinds, `${tier}: ${new Set(f.buildings!.map(b => b.kind)).size} kinds of building`);
      assert.ok(f.npcs.length >= w.people, `${tier}: ${f.npcs.length} people`);
      assert.ok(f.stops.length >= w.stops, `${tier}: ${f.stops.length} stops`);
      assert.ok(f.features!.length >= w.features, `${tier}: ${f.features!.length} features`);
    }
    // Several times what the old towns held (a city had about 11 buildings, 17 people and 12 stops).
    if (tier === 'city') assert.ok(mean(fs.map(f => f.buildings!.length)) >= 34 && mean(fs.map(f => f.npcs.length)) >= 70 && mean(fs.map(f => f.stops.length)) >= 60);
  }
});

test('every town has its inn, shop and church; towns add an armory, a library and a tavern; cities a guild', () => {
  for (const tier of TIERS) for (let k = 0; k < 30; k++) {
    const kinds = new Set(town(k, tier, tier !== 'hamlet' && k % 3 === 0).buildings!.map(b => b.kind));
    for (const need of tier === 'hamlet' ? ['inn', 'shop', 'church'] : tier === 'town' ? ['inn', 'shop', 'church', 'armory', 'library', 'tavern'] : ['inn', 'shop', 'church', 'armory', 'library', 'tavern', 'guild'])
      assert.ok(kinds.has(need as never), `${tier} ${k} has no ${need}`);
  }
});

test('each town draws its own buildings by seed, and every kind turns up somewhere', () => {
  const seen = new Set<string>(), draws = new Set<string>();
  for (let k = 0; k < 40; k++) {
    for (const f of [town(k, 'city', k % 2 === 0), town(k, 'town', k % 2 === 1), town(k, 'hamlet')]) {
      for (const b of f.buildings!) seen.add(b.kind);
      if (f.tier === 'town') draws.add([...new Set(f.buildings!.map(b => b.kind))].sort().join());
    }
  }
  for (const kind of Object.keys(KINDS)) assert.ok(seen.has(kind), `no town has a ${kind}`);
  assert.ok(draws.size >= 30, `40 towns, ${draws.size} different selections`);
});

test('ports have a quay with piers and boats, and the trades of the sea', () => {
  let trades = 0, lights = 0;
  for (let k = 0; k < 20; k++) {
    const f = town(k, k % 2 ? 'city' : 'town', true), kinds = new Set(f.buildings!.map(b => b.kind));
    assert.ok(f.districts!.some(d => d.kind === 'docks') && f.spots!.some(s => s.kind === 'docks'), 'docks');
    assert.ok(f.features!.some(x => x.kind === 'boat') && f.features!.some(x => x.kind === 'dock-crane'), 'boats and a crane');
    if (kinds.has('fishmonger') || kinds.has('shipwright') || kinds.has('warehouse')) trades++;
    if (kinds.has('lighthouse')) lights++;
  }
  assert.ok(trades >= 18, `${trades} of 20 ports have a sea trade`);
  assert.ok(lights >= 10, `${lights} of 20 ports have a lighthouse`);
});

test('the stop list: one stop per venue with its keeper, one per feature, people worth a word, the board, exit last', () => {
  for (const tier of TIERS) for (let k = 0; k < 20; k++) {
    const f = town(k, tier, tier !== 'hamlet' && k % 4 === 0), ok = reach(f);
    assert.equal(f.stops[f.stops.length - 1].kind, 'exit');
    assert.equal(f.stops.filter(s => s.kind === 'exit').length, 1);
    assert.equal(f.stops.filter(s => s.kind === 'board').length, 1, 'one notice board');
    // venues: every building with a counter has exactly one stop, standing inside it, and its keeper is in the house
    f.buildings!.forEach((b, bi) => {
      const def = KINDS[b.kind];
      const mine = f.stops.filter(s => s.building === bi && s.kind === def.stop);
      if (!b.enter || !def.stop) { assert.equal(mine.length, 0, `${b.kind} is no venue`); return; }
      assert.equal(mine.length, 1, `${tier} ${k}: ${b.kind} has ${mine.length} stops`);
      const st = mine[0];
      assert.ok(inside(f, bi, st.at) && ok(st.at), `${b.kind}: the stop is inside and in reach`);
      if (def.keeper) {
        assert.ok(st.npc !== undefined && f.npcs[st.npc], `${b.kind}: the stop names its keeper`);
        assert.ok(inside(f, bi, f.npcs[st.npc!].at), `${b.kind}: the keeper is indoors`);
        assert.equal(b.keeper, st.npc);
      }
    });
    // features: each has its own stop at the place to stand
    f.features!.forEach((ft, fi) => {
      const mine = f.stops.filter(s => s.kind === 'feature' && s.feature === fi);
      assert.equal(mine.length, 1, `${tier} ${k}: feature ${ft.kind} has ${mine.length} stops`);
      assert.ok(ft.stand, 'a place to stand');
      assert.deepEqual(mine[0].at, ft.stand);
      assert.ok(ok(ft.stand!), `${tier} ${k}: nobody can get to the ${ft.kind}`);
      // beside it, or looking at it over a shop's counter (the bank's vault, the alchemist's cauldron)
      const dx = Math.abs(ft.stand!.x - ft.at.x), dy = Math.abs(ft.stand!.y - ft.at.y);
      // (and things bigger than a tile: the statue in the fountain is seen across the water, a ruin from its gap)
      assert.ok(dx + dy <= 1 || (ft.building !== undefined && dx <= 1 && dy <= 3) || (BIG_THINGS.has(ft.kind) && dx <= 2 && dy <= 2), `${ft.kind}: stood by it (${dx}, ${dy})`);
      if (ft.building !== undefined) assert.ok(f.buildings![ft.building], 'its building exists');
      if (ft.npc !== undefined) assert.ok(f.npcs[ft.npc], 'its keeper exists');
    });
    for (const s of f.stops) if (s.kind === 'talk') assert.ok(s.npc !== undefined && f.npcs[s.npc] && s.at.x === f.npcs[s.npc].at.x && s.at.y === f.npcs[s.npc].at.y, 'a talk stop is its person');
    const talkers = f.stops.filter(s => s.kind === 'talk').map(s => s.npc);
    assert.equal(new Set(talkers).size, talkers.length, 'nobody is listed twice');
  }
});

test('people: everyone has a look, stands on open ground, and nobody shares a cell or blocks a door', () => {
  const roles = new Set<string>();
  for (const tier of TIERS) for (let k = 0; k < 20; k++) {
    const f = town(k, tier, tier !== 'hamlet' && k % 4 === 0), at = new Set<number>();
    for (const n of f.npcs) {
      roles.add(n.role);
      assert.ok(NPC_LOOK[n.role], `no look for ${n.role}`);
      const i = n.at.y * f.w + n.at.x, t = f.tiles[i];
      assert.ok(!SOLID[t] && t !== T.Door && t !== T.Locked && t !== T.Secret, `${n.role} stands on tile ${t}`);
      assert.ok(!at.has(i), 'two people on one cell');
      at.add(i);
    }
  }
  assert.ok(roles.size >= 35, `${roles.size} kinds of people`);
});

test('chests are few, each is within reach and has the spot that finds it (the locked house keeps its own until it opens)', () => {
  let total = 0, kept = 0;
  for (const tier of TIERS) for (let k = 0; k < 20; k++) {
    const f = town(k, tier), ok = reach(f);
    assert.ok(f.chests.length <= TOWN_CHESTS[tier]);
    f.chests.forEach((c, ci) => {
      total++;
      const spots = f.spots!.filter(s => s.chest === ci).length;
      if (f.buildings!.some((b, bi) => b.locked && inside(f, bi, c))) { kept++; assert.ok(!ok(c) && spots === 0, 'behind the locked door, and no spot yet'); return; }
      assert.ok(ok(c), `${tier} ${k}: chest ${ci} out of reach`);
      assert.equal(spots, 1, `${tier} ${k}: chest ${ci} has one spot`);
    });
  }
  assert.ok(total > 60 && kept >= 10, `${total} chests in 60 towns, ${kept} in locked houses`);
});

test('indoors, every open cell can be walked to from the door (nothing and nobody shuts a corner off)', () => {
  for (const tier of TIERS) for (let k = 0; k < 20; k++) {
    const f = town(k, tier, tier !== 'hamlet' && k % 4 === 0), ok = reach(f);
    f.buildings!.forEach((b, bi) => {
      if (!b.enter || b.locked) return;
      // rooms behind a locked inner door (the lockup, the strongroom) are meant to stay shut
      const shut = new Set<number>();
      for (let y = b.y + 1; y < b.y + b.h - 1; y++) for (let x = b.x + 1; x < b.x + b.w - 1; x++) if (f.tiles[y * f.w + x] === T.Locked) {
        const q = [[x, y]];
        for (let i = 0; i < q.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = q[i][0] + dx, c = q[i][1] + dy, j = c * f.w + a;
          if (shut.has(j) || SOLID[f.tiles[j]] || !inside(f, bi, { x: a, y: c }) || ok({ x: a, y: c }) || f.tiles[j] === T.Door) continue;
          shut.add(j); q.push([a, c]);
        }
      }
      for (let y = b.y + 1; y < b.y + b.h - 1; y++) for (let x = b.x + 1; x < b.x + b.w - 1; x++) {
        const i = y * f.w + x;
        // (the keeper's own side of a counter is theirs)
        if (SOLID[f.tiles[i]] || f.tiles[i] === T.Locked || shut.has(i) || f.tiles[i + f.w] === T.Counter || f.npcs.some(n => n.at.x === x && n.at.y === y)) continue;
        assert.ok(ok({ x, y }), `${tier} ${k}: a corner of the ${b.kind} at ${x},${y} is shut off`);
      }
    });
  }
});

test('things to find: graveyards with a locked vault, parks, hidden rooms behind a secret door, a lockup, the sewer', () => {
  const count = (tier: TownTier, n: number, has: (f: Floor) => boolean) => { let c = 0; for (let k = 0; k < n; k++) if (has(town(k, tier))) c++; return c; };
  const spot = (kind: string) => (f: Floor) => f.spots!.some(s => s.kind === kind), feat = (kind: string) => (f: Floor) => f.features!.some(x => x.kind === kind);
  assert.equal(count('city', 20, spot('park')), 20, 'every city has its park');
  assert.ok(count('city', 20, spot('graveyard')) >= 12 && count('town', 20, spot('graveyard')) >= 12, 'most towns have a graveyard');
  assert.ok(count('city', 20, feat('crypt-door')) >= 10, 'a vault nobody has the key to');
  assert.ok(count('city', 20, spot('hideout')) >= 6 && count('town', 20, spot('hideout')) >= 2, 'hidden rooms');
  assert.ok(count('city', 20, feat('cell')) >= 8, 'a lockup in the watch house');
  assert.equal(count('city', 20, feat('sewer')), 20);
  assert.equal(count('town', 20, feat('stall')), 20, 'market stalls');
  assert.ok(count('city', 20, feat('statue')) >= 16 && count('hamlet', 20, feat('signpost')) >= 14);
  // a hidden room is really hidden: its door is a secret one, and its chest waits inside
  for (let k = 0; k < 20; k++) {
    const f = town(k, 'city');
    for (const s of f.spots!) if (s.kind === 'hideout') {
      assert.ok(f.tiles.includes(T.Secret));
      assert.ok(s.chest !== undefined && f.chests[s.chest], 'a hidden room holds a chest');
    }
    // a locked door never has to be passed: the vault, the lockup, the bank's strongroom
    assert.ok(f.tiles.includes(T.Locked));
  }
});

test('a library has shelves to walk along (books.ts reads at a shelf from the cell below)', () => {
  let libs = 0;
  for (let k = 0; k < 20; k++) for (const tier of ['town', 'city'] as const) {
    const f = town(k, tier), ok = reach(f);
    f.buildings!.forEach((b, bi) => {
      if (b.kind !== 'library') return;
      libs++;
      let shelves = 0;
      for (let y = b.y + 1; y < b.y + b.h - 1; y++) for (let x = b.x + 1; x < b.x + b.w - 1; x++)
        if (!SOLID[f.tiles[y * f.w + x]] && f.tiles[(y - 1) * f.w + x] === T.Counter && inside(f, bi, { x, y: y - 1 }) && ok({ x, y })) shelves++;
      assert.ok(shelves >= 2, `${tier} ${k}: a library with ${shelves} shelves in reach`);
    });
  }
  assert.ok(libs >= 40);
});

test('the map does not change with the day: only the small hidden find moves', () => {
  for (const tier of TIERS) for (let k = 0; k < 6; k++) {
    const a = town(k, tier, false, 3), b = town(k, tier, false, 4);
    assert.deepEqual(a.tiles, b.tiles);
    assert.deepEqual(a.buildings, b.buildings);
    assert.deepEqual(a.npcs, b.npcs);
    assert.deepEqual(a.features, b.features);
    assert.deepEqual(a.spots, b.spots);
    assert.deepEqual(a.stops.filter(s => s.kind !== 'hidden'), b.stops.filter(s => s.kind !== 'hidden'));
  }
});
