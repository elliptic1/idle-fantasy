// Wayside folk persist (Todd, 2026-12-10: "the party turned around quickly, and when I swiped to
// turn back the NPC was gone"): each lives at a fixed home by a place, potters about there, stays
// loaded while the party is near (on screen or not), and comes back at the same home after a trip away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLK_AT, homesOf, LOAD, pot, RoadFolk, UNLOAD, WANDER, type Place } from '../src/bigworld/roadfolk';
import { angle, norm, RADIUS, walk, type V3 } from '../src/bigworld/sphere';

const SEED = 31;
const base = norm([0.3, 0.5, 0.8]);
const east = norm([0.8, -0.48, 0]) as V3;   // roughly tangent at base; walk() keeps it on the sphere
const at = (tiles: number): V3 => walk(base, east, tiles).p;
const town: Place = { id: 'town-brookmere', kind: 'town', p: at(0) };
const shrine: Place = { id: 'shrine-1', kind: 'shrine', p: at(200) };
const places = [town, shrine];
const open = () => false;
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

/** Run the folk for `secs` seconds with the party standing at `p`. */
function run(f: RoadFolk, p: V3, secs: number, blocked = open) {
  for (let t = 0; t < secs; t += 0.1) f.update(p, places, 0.1, blocked);
}

test('homes are fixed: same seed and place give the same people at the same spots', () => {
  const a = homesOf(SEED, town, open), b = homesOf(SEED, town, open);
  assert.equal(a.length, FOLK_AT.town);
  assert.deepEqual(a, b);
  for (const h of a) { const d = tiles(h.home, town.p); assert.ok(d >= 5.9 && d <= 11.1, `home ${d} tiles out`); }
  assert.notDeepEqual(homesOf(SEED + 1, town, open).map(h => h.home), a.map(h => h.home));
  // A blocked spot is skipped for the next seeded one (still deterministic).
  const first = a[0].home;
  const notThere = (p: V3) => tiles(p, first) < 0.01;
  assert.deepEqual(homesOf(SEED, town, notThere), homesOf(SEED, town, notThere));
  assert.ok(homesOf(SEED, town, notThere).every(h => tiles(h.home, first) > 0.01));
  assert.equal(homesOf(SEED, { id: 'x', kind: 'lair', p: base }, open).length, 0, 'nobody lives by a lair');
});

test('an NPC persists across leaving and returning to the area', () => {
  const folk = new RoadFolk(SEED);
  run(folk, at(3), 2);
  const ids = [...folk.folk.keys()].sort();
  assert.deepEqual(ids, ['town-brookmere#0', 'town-brookmere#1']);
  const homes = new Map([...folk.folk.values()].map(f => [f.id, f.home]));
  const names = new Map([...folk.folk.values()].map(f => [f.id, f.name]));
  folk.get(ids[0])!.talked = 1;

  // Turning round / walking a little way off (off screen, but near): nobody leaves.
  run(folk, at(-25), 10);
  assert.deepEqual([...folk.folk.keys()].sort(), ids, 'still there 25 tiles away');

  // Far away: unloaded (and the shrine's pilgrim is loaded instead).
  run(folk, at(200), 2);
  assert.ok(!ids.some(id => folk.folk.has(id)), 'unloaded far away');
  assert.ok(tiles(at(200), town.p) > UNLOAD);
  assert.ok([...folk.folk.keys()].includes('shrine-1#0'));

  // Back again: the same people, at the same homes, remembering the chat.
  run(folk, at(2), 2);
  assert.deepEqual([...folk.folk.keys()].filter(k => k.startsWith('town')).sort(), ids);
  for (const id of ids) {
    const f = folk.get(id)!;
    assert.ok(tiles(f.home, homes.get(id)!) < 1e-6, 'same home');
    assert.equal(f.name, names.get(id));
    assert.ok(tiles(f.p, f.home) <= WANDER + 0.6, 'near home');
  }
  assert.equal(folk.get(ids[0])!.talked, 1);
});

test('only places within LOAD tiles bring their folk; the edge does not flicker', () => {
  const folk = new RoadFolk(SEED);
  run(folk, at(LOAD + 40), 1);
  assert.equal([...folk.folk.keys()].filter(k => k.startsWith('town')).length, 0);
  run(folk, at(0), 1);
  const n = folk.folk.size;
  assert.equal(n, 2);
  // Between LOAD and UNLOAD they stay put.
  // Party 47 tiles from town: every home (6-11 tiles out) is between LOAD (34) and UNLOAD (60).
  run(folk, at(47), 3);
  assert.equal([...folk.folk.keys()].filter(k => k.startsWith('town')).length, n);
});

test('idle life: they walk, pause, turn and emote, never straying far from home', () => {
  const folk = new RoadFolk(SEED);
  run(folk, at(0), 1);
  const f = folk.get('town-brookmere#0')!;
  let walked = 0, turns = 0, emotes = 0, last = f.face, prev = f.p, far = 0;
  for (let t = 0; t < 300; t += 0.1) {
    pot(SEED, f, 0.1, open);
    walked += tiles(prev, f.p); prev = f.p;
    if (f.face !== last) { turns++; last = f.face; }
    if (f.emote && f.emote.t > 1.55) emotes++;
    far = Math.max(far, tiles(f.p, f.home));
  }
  assert.ok(walked > 5, `walks about (${walked.toFixed(1)} tiles)`);
  assert.ok(turns > 3, `turns round (${turns})`);
  assert.ok(emotes > 0, 'emotes now and then');
  assert.ok(far <= WANDER + 0.5, `stays near home (${far.toFixed(2)})`);
});

test('a walk that would step onto blocked ground stops instead', () => {
  const folk = new RoadFolk(SEED);
  run(folk, at(0), 1);
  const f = folk.get('town-brookmere#1')!;
  const home = f.home;
  // Everything but the home spot itself is blocked: they stay where they are.
  const walls = (p: V3) => tiles(p, home) > 0.05;
  for (let t = 0; t < 60; t += 0.1) pot(SEED, f, 0.1, walls);
  assert.ok(tiles(f.p, home) <= 0.05 + 0.06);
});
