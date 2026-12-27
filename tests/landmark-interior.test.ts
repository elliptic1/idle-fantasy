// Landmarks with an inside (Todd 2026-12-27: "When a landmark is a building, a cave, or something that looks like
// something I could go inside of, I do want the party to go inside of it"): which ones, what claims them, and
// their rooms. The visits themselves are played in landmark-interior-live.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distances, generateFloor, passable, pathTo, planInterior, T, type InteriorPlan } from '../src/bigworld/interior';
import { aimOf, aimText, doneText, HALL_MAX, HALL_SECS, HALL_THEME, hallFloor, hallFor, hallOf, isCaveId, type Aim, type HallKind } from '../src/bigworld/landmark-interior';
import { ARCHETYPES, specOfPoi, type Archetype } from '../src/bigworld/landmarks';

const KINDS = Object.keys(HALL_THEME) as HallKind[], AIMS: Aim[] = ['rooms', 'chest', 'map', 'talk'];
const plan = (kind: HallKind, aim: Aim, n: number): InteriorPlan => ({ id: `1:2:${n}:0`, kind: 'site', theme: HALL_THEME[kind], name: 'X', floors: 1, level: 1, seed: 4242, region: 0, palette: 0, hall: { kind, aim } });
const look = (archetype: Archetype, o: { variant?: number; wear?: number; name?: string } = {}) => hallOf({ archetype, variant: 0, wear: 0.3, name: 'The Place', ...o });

test('what looks like a way in is one: towers, trees with doors, gates, lighthouses, roofed shrines; the rest stands in the open', () => {
  const inside: Partial<Record<Archetype, HallKind>> = { 'ruined-tower': 'tower', 'ancient-tree': 'tree', 'dwarven-gate': 'gate', 'lighthouse': 'light', 'forest-shrine': 'shrine', 'sunken-shrine': 'temple' };
  for (const a of ARCHETYPES) assert.equal(look(a), inside[a] ?? null, a);
  assert.equal(look('forest-shrine', { variant: 3 }), null, 'an open well');
  assert.equal(look('forest-shrine', { name: 'Moon Well' }), null, 'an open well by name');
  assert.equal(look('sunken-shrine', { variant: 2 }), null, 'bare columns');
  assert.equal(look('sunken-shrine', { wear: 0.7 }), null, 'fallen in');
});

test('landmarks get their inside from their look; other places keep theirs', () => {
  let halls = 0, open = 0;
  const aims = new Set<string>();
  for (let n = 0; n < 200; n++) for (const region of [0, 3, 7]) {
    const q = { id: `0:${n}:9:0`, kind: 'landmark' as const, name: 'The Landmark', region };
    const h = hallFor(7, q), p = planInterior(7, q, 2, 0)!;
    assert.equal(h?.kind ?? null, hallOf(specOfPoi(7, q)));
    assert.deepEqual(h, hallFor(7, q), 'the same every time');
    if (h) { halls++; aims.add(h.aim); assert.equal(p.theme, HALL_THEME[h.kind]); assert.deepEqual(p.hall, h); } else { open++; assert.equal(p.theme, 'grove'); assert.equal(p.hall, undefined); }
  }
  assert.ok(halls > 60 && open > 60, `${halls} with an inside, ${open} in the open`);
  assert.equal(aims.size, 4, 'all four ways to claim one turn up');
  for (const kind of ['shrine', 'cave', 'dungeon', 'town', 'island'] as const) assert.equal(hallFor(7, { id: 'pl:5', kind, name: 'X', region: 0 }), null, kind);
  assert.ok(isCaveId('form:1:20:30') && !isCaveId('1:20:30:0') && !isCaveId('pl:3'));
});

test('buildings and castles are gone into too: castles whole and ruined, towns, ports, towers, ruins, caves, dungeons', () => {
  const poi = (kind: string) => ({ id: `pl:9:${kind}`, kind: kind as never, name: 'X', region: 0 });
  const castle = (ruined: boolean) => ({ ruined, haunted: false }) as never;
  assert.equal(planInterior(7, poi('castle'), 2, 0, castle(false))?.kind, 'castle');
  assert.equal(planInterior(7, poi('castle'), 2, 0, castle(true))?.kind, 'dungeon');
  for (const k of ['town', 'port']) assert.equal(planInterior(7, poi(k), 2, 0)?.kind, 'town', k);
  for (const k of ['tower', 'ruins', 'cave', 'dungeon', 'volcano', 'wreck']) assert.equal(planInterior(7, poi(k), 2, 0)?.kind, 'dungeon', k);
});

test('every kind of inside has more than one way to be claimed', () => {
  for (const k of KINDS) {
    const seen = new Set(Array.from({ length: 60 }, (_, n) => aimOf(7, `form:0:${n}:1`, k)));
    assert.ok(seen.size >= 3, `${k}: ${[...seen]}`);
  }
});

test('rooms: any seed, any aim: everything can be walked to, the aim is reached in time, and there is a way back out', () => {
  for (const kind of KINDS) for (const aim of AIMS) {
    const looks = new Set<string>();
    for (let n = 0; n < 25; n++) {
      const what = `${kind}/${aim}/${n}`, p = plan(kind, aim, n), f = hallFloor(p), hall = f.hall!;
      assert.deepEqual(hallFloor({ ...p }), f, `${what}: the same after a reload`);
      looks.add(Array.from(f.tiles).join());
      assert.equal(f.tiles[f.up.y * f.w + f.up.x], T.Up);
      const d = distances(f, f.start), reach = (c: { x: number; y: number }) => d[c.y * f.w + c.x] >= 0;
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
        if (passable(f, x, y)) { assert.ok(reach({ x, y }), `${what}: ${x},${y} is cut off`); assert.ok(f.tiles[y * f.w + x] === T.Up || x > 0 && y > 0 && x < f.w - 1 && y < f.h - 1, `${what}: open at the edge`); }
      }
      assert.ok(hall.rooms.length >= 3 && hall.rooms.length <= 4, `${what}: ${hall.rooms.length} rooms`);
      for (const o of hall.rooms) assert.ok(passable(f, o.at.x, o.at.y) && reach(o.at), `${what}: ${o.name}`);
      // The aim: a chest, a map table or a person at the far end, one step from where the party stands.
      assert.equal(!!hall.aim, aim !== 'rooms');
      if (hall.aim) assert.ok(!passable(f, hall.aim.x, hall.aim.y) && Math.abs(hall.aim.x - hall.stand.x) + Math.abs(hall.aim.y - hall.stand.y) === 1 && reach(hall.stand), `${what}: the aim`);
      assert.equal(f.chests.length, aim === 'chest' ? 1 : 0);
      assert.equal(f.npcs.length, aim === 'talk' ? 1 : 0);
      if (aim === 'rooms') assert.ok(hall.rooms.filter(o => o.lamp).length >= 3, `${what}: lamps`);
      // The round: every stop reachable from the one before, the way out last, and all of it well inside the visit's time.
      assert.equal(f.stops.at(-1)!.kind, 'exit');
      assert.equal(f.stops.filter(s => s.kind === 'look').length, aim === 'rooms' ? hall.rooms.length : 1);
      let at = f.start, steps = 0;
      for (const s of f.stops) { const w = pathTo(f, at, s.at); assert.ok(w.length || at.x === s.at.x && at.y === s.at.y, `${what}: no way to ${s.kind}`); steps += w.length; at = s.at; }
      assert.ok(steps / 4 + 8 < HALL_MAX * 0.6, `${what}: ${steps} steps`);
    }
    assert.ok(looks.size >= 20, `${kind}/${aim}: places look different (${looks.size}/25)`);
  }
  assert.ok(HALL_SECS > 15 && HALL_SECS < HALL_MAX);
  const p = plan('tower', 'map', 3);
  assert.deepEqual(generateFloor(p, 0), hallFloor(p));
});

test('the bar and the journal have words for each aim', () => {
  const say = new Set(AIMS.flatMap(aim => [aimText({ kind: 'cave', aim }, 1, 4), doneText(aim)]));
  assert.equal(say.size, 8);
  assert.match(aimText({ kind: 'cave', aim: 'rooms' }, 1, 4), /1\/4/);
});
