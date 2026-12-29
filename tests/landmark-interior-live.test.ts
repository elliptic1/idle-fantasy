// Landmarks with an inside, played (Todd 2026-12-27: "I really want them to go inside of it. The way that they
// claim it would be to do whatever has to be done inside of it"): in, the aim, claimed, out, all on their own;
// away and across a reload; never stuck; open-air landmarks and old saves as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, CHUNK, landmarkOfChunk, structureStep, terrain, WATER, type Poi } from '../src/bigworld/gen';
import { ARRIVAL_SECS, arrivalSeen } from '../src/bigworld/arrival';
import { addMapped, AREA_TILES, farPlaces, MAPPED_CAP, nameList } from '../src/bigworld/area-map';
import { nameKnown, shownName } from '../src/bigworld/known-names';
import { caveOfChunk, HALL_AGAIN, HALL_MAX, HALL_SECS, hallFor, type Aim } from '../src/bigworld/landmark-interior';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { homeOf } from '../src/bigworld/places';
import { newHold } from '../src/bigworld/steerhold';
import { angle, bearingTo, cross, norm, RADIUS, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';


const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');

const SEED = 7, DT = 1 / 20, home = homeOf(SEED).p, at0 = tileOf(home);
/** A new game in the world as it is laid now (without one a reload lays it anew). */
const fresh = () => { const g = E.newGame(0, SEED); g.world = freshWorld(SEED); return g; };
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
/** A dry spot at q's foot (just inside its reach), facing it, or null. */
function door(q: { p: V3 }, d: number): V3 | null {
  for (let a = 0; a < 12; a++) {
    const p = walk(q.p, turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), a * Math.PI / 6), d).p, t = terrain(SEED, p);
    if (!BLOCKED[t] && !WATER[t]) return p;
  }
  return null;
}
// One landmark per aim, one in the open, and a natural cave, the nearest to home of each.
type Site = Poi & { door: V3 };
const byAim = new Map<Aim, Site>();
let open: Site | null = null, cave: Site | null = null;
search: for (let r = 2; r < 40; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
  if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue;
  const cx = Math.floor(at0.i / CHUNK) + x, cy = Math.floor(at0.j / CHUNK) + y;
  if (!cave) { const c = caveOfChunk(SEED, at0.face, cx, cy), p = c && door(c, c.R + 1); if (c && p) cave = { ...c, door: p }; }
  if (byAim.size < 4 || !open) {
    const q = landmarkOfChunk(SEED, at0.face, cx, cy), h = q && hallFor(SEED, q);
    if (q && (h ? !byAim.has(h.aim) : !open)) {
      const s = structureStep(SEED, q, 1e9), p = door(q, ((s as { R?: number } | null)?.R ?? 5) + 1);
      if (p) { if (h) byAim.set(h.aim, { ...q, door: p }); else open = { ...q, door: p }; }
    }
  }
  if (cave && open && byAim.size === 4) break search;
}

function play(q: Site, g = fresh()) {
  const toasts: string[] = [], reached: string[] = [], details: string[] = [], sounds: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail?: string }) => { toasts.push(n.title); details.push(`${n.title}: ${n.detail}`); } : k === 'sound' ? (x: string) => sounds.push(x) : () => {} }) as never;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, sig), W = w as unknown as Record<string, any>;
  w.events.on('landmark_reached', e => reached.push(e.id));
  const quiet = () => { W.battle = null; W.enemy = null; W.treasure = null; W.nextEnemy = W.nextChest = 1e9; };
  const step = (secs: number, until: () => boolean = () => false) => { let t = 0; while (t < secs && !until()) { quiet(); w.update(DT, 0); t += DT; } return t; };
  const go = (p: V3) => { g.world!.vehicles = { m: 1 }; w.jump(p, tangent(p, bearingTo(p, q.p))); quiet(); W.pauseUntil = 0; };
  return { g, w, W, step, go, quiet, toasts, reached, details, sounds };
}
const xp = (g: E.Game) => E.partyLevel(g) * 1e9 + g.heroes.reduce((a, h) => a + (h.xp ?? 0), 0);

for (const aim of ['rooms', 'chest', 'map', 'talk'] as Aim[]) test(`aim ${aim}: the party walks in, does it, claims the landmark and comes out by itself`, t => {
  const q = byAim.get(aim)!;
  assert.ok(q, 'found one near home');
  const s = play(q), { W, g } = s;
  s.go(q.door);
  // First its arrival moment, seen from outside; then in.
  s.step(3, () => !!W.arrival);
  assert.equal(W.arrival?.id, q.id, 'the arrival scene plays on arriving'); assert.ok(W.arrival.shot); assert.equal(W.inside, null);
  const p0 = g.world!.p, look = s.step(20, () => { if (W.arrival) assert.equal(W.inside, null, 'not in before it is over'); return !W.arrival; });
  assert.ok(look > ARRIVAL_SECS - 1, `all of it: ${look.toFixed(1)} s`); assert.ok(tiles(W.pos, p0) < 0.5);
  assert.equal(arrivalSeen(g, q.id), false, 'not claimed by looking');
  s.step(2, () => !!W.inside);
  assert.ok(W.inside, 'walked in');
  assert.equal(W.inside.plan.hall.aim, aim);
  assert.equal(W.explorer.known(q.id), false, 'not claimed at the door');
  assert.deepEqual(s.reached, []);
  const inside = W.inside, before = xp(g), gold = g.gold, heard = g.world!.rumored?.length ?? 0;
  s.sounds.length = 0;
  const claimed = s.step(HALL_MAX, () => W.explorer.known(q.id));
  const paid = g.gold;
  let found = '';
  if (aim === 'chest') {
    // Todd 2026-12-28: the chest has to show what came out of it.
    found = `+${E.format(g.gold - gold)} gold`;
    assert.ok(W.opening, 'the chest opens on screen');
    assert.deepEqual(W.treasureReveal.opts?.reward, { kind: 'gold', text: found });
    for (let i = 0; i < 40; i++) { s.quiet(); s.w.update(DT, 0); s.w.draw(); }   // drawn at the map's own chest
    s.step(10, () => !W.revealing);
    assert.equal(W.revealing, false, 'the reveal finishes');
    assert.equal(s.sounds.filter(x => x === 'chest').length, 1, 'one lid sound');
  }
  assert.equal(W.inside, inside, 'claimed inside, not on the way in or out');
  assert.ok(inside.time < HALL_MAX * 0.7, `by its aim, not the time limit (${inside.time.toFixed(0)} s)`);
  if (aim === 'rooms') assert.equal(g.world!.interiors![q.id].hr, (1 << inside.map.hall.rooms.length) - 1, 'every room looked into');
  else assert.ok(Math.abs(inside.x - inside.map.hall.stand.x) + Math.abs(inside.y - inside.map.hall.stand.y) < 0.1, 'standing at it');
  if (aim === 'chest') assert.ok(g.gold > gold, 'gold from the chest');
  if (aim === 'map' || aim === 'talk') assert.ok(inside.bubble && (g.world!.rumored?.length ?? 0) > heard, 'word of a place further out');
  assert.deepEqual(s.reached, [q.id], 'the quests hear of it once');
  assert.ok(xp(g) > before, 'discovery XP');
  const out = s.step(40, () => !W.inside);
  t.diagnostic(`${q.name}: claimed after ${claimed.toFixed(0)} s, out ${out.toFixed(0)} s later`);
  assert.equal(W.inside, null, 'back outside');
  assert.ok(tiles(W.pos, q.door) < 6 && !W.chart.blocked(W.pos), 'at its door');
  assert.equal(W.arrival, null, 'the scene is not played again on the way out');
  assert.ok(arrivalSeen(g, q.id)); assert.equal(s.toasts.filter(x => x === `Discovered ${q.name}`).length, 1);
  if (aim === 'chest') assert.equal(g.gold, paid, 'paid once, at the claim');
  if (aim === 'chest') assert.ok(s.details.some(x => x.startsWith(`Discovered ${q.name}:`) && x.includes(found)), s.details.join(' | '));
  assert.equal(g.world!.interiors?.[q.id], undefined, 'no record left over');
  assert.equal(g.world!.inside, undefined);
  // Claimed once: not gone into again, and the party walks on.
  s.step(40);
  assert.equal(W.inside, null); assert.deepEqual(s.reached, [q.id]);
  assert.ok(tiles(W.pos, q.door) > 5, 'walks on');
});

for (const aim of ['rooms', 'chest', 'map', 'talk'] as Aim[]) test(`aim ${aim} in an outgrown land: no XP, so the claim pays gold and says so`, () => {
  const q = byAim.get(aim)!, s = play(q), { W, g } = s;
  for (const h of g.heroes) h.level = 90;
  s.go(q.door); s.step(20, () => !!W.inside);
  assert.ok(W.inside);
  const gold = g.gold;
  s.step(HALL_MAX, () => W.explorer.known(q.id));
  assert.equal(E.xpMinutesHere(g, 60), 0, 'really outgrown');
  assert.ok(g.gold > gold, 'never an empty claim');
  const found = `+${E.format(g.gold - gold)} gold`;
  s.step(60, () => !W.inside);
  const said = s.details.find(x => x.startsWith(`Discovered ${q.name}:`))!;
  assert.ok(said?.includes(found), said);
  assert.doesNotMatch(said, /too easy|No XP/);
});

test('a chest visit finished while the app was away pays its gold and says so', () => {
  const q = byAim.get('chest')!, g = fresh();
  g.world!.hall = { id: q.id, kind: 'landmark', name: q.name, region: q.region, p: q.p, due: 1 }; g.world!.p = q.door;
  const gold = g.gold, s = play(q, g);
  s.step(1);
  assert.ok(g.gold > gold);
  const said = s.details.find(x => x.startsWith(`Discovered ${q.name}:`))!;
  assert.ok(said?.includes(`+${E.format(g.gold - gold)} gold`), said);
  assert.equal(s.W.opening, null, 'no reveal for what happened off screen');
});

// The claim pays inside; its toast is for the way out. The app gone in between: told on return, not paid again.
for (const how of ['suspended', 'reloaded'] as const) test(`a chest claimed, then the app ${how} before the party is out: told once, paid once`, () => {
  const q = byAim.get('chest')!, a = play(q);
  a.go(q.door); a.step(20, () => !!a.W.inside);
  const before = a.g.gold;
  a.step(HALL_MAX, () => a.W.explorer.known(q.id));
  assert.ok(a.W.inside, 'still in there');
  const gold = a.g.gold, found = `+${E.format(gold - before)} gold`;
  assert.ok(gold > before);
  let s = a;
  if (how === 'suspended') { a.w.suspend(); assert.equal(a.W.inside, null); offlineWalk(a.g, 5, 1e12); a.w.resync(); }
  else s = play(q, E.readSave(JSON.stringify(a.g), a.g.stamp));
  const told = () => s.details.filter(x => x.startsWith(`Discovered ${q.name}:`));
  s.step(20, () => told().length > 0);
  assert.equal(told().length, 1, s.details.join(' | '));
  assert.ok(told()[0].includes(found), told()[0]);
  s.step(10);
  assert.equal(told().length, 1, 'once');
  assert.equal(s.g.gold, gold, 'paid exactly once');
  assert.equal(s.g.world!.hallTold, undefined);
});

test('a damaged owed toast is dropped, not shown', () => {
  for (const bad of [null, 7, 'x', {}, { title: 1, detail: 'a' }]) {
    const g = fresh(); (g.world as any).hallTold = bad;
    const s = play(open!, E.readSave(JSON.stringify(g), g.stamp));
    s.step(1);
    assert.equal(s.g.world!.hallTold, undefined);
    assert.ok(s.details.every(x => !x.includes('undefined')), s.details.join(' | '));
  }
});

test('a natural cave: the party goes in, claims it as a place of its own, and it is on the Map', () => {
  const q = cave!; assert.ok(q);
  const s = play(q), { W, g } = s;
  s.go(q.door); s.step(20, () => !!W.inside);
  assert.equal(W.inside?.plan.id, q.id);
  s.step(HALL_MAX, () => !W.inside);
  assert.equal(W.inside, null);
  const j = g.world!.journal!.find(x => x.id === q.id)!;
  assert.equal(j.kind, 'cave'); assert.equal(j.name, q.name);
  assert.equal(W.poiById(q.id).name, q.name, 'a Walk there finds it again');
});

test('an open-air landmark is claimed at its foot, as before', () => {
  const s = play(open!), { W } = s;
  s.go(open!.door); s.step(6, () => W.explorer.known(open!.id));
  assert.ok(W.explorer.known(open!.id)); assert.equal(W.inside, null);
  assert.equal(W.arrival?.id, open!.id); assert.deepEqual(s.reached, [open!.id]);
});

// Todd 2026-12-29: "the map could give them all the locations in a certain area of the globe so that they know the
// names of all the landmarks in that little area, just like a normal map would".
test('a map read inside names every landmark around and the places of the globe near it, and says so', () => {
  const q = byAim.get('map')!, s = play(q), { W, g } = s;
  const at = tileOf(q.p), cx = Math.floor(at.i / CHUNK), cy = Math.floor(at.j / CHUNK), around: Poi[] = [];
  for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) {
    const l = landmarkOfChunk(SEED, at.face, cx + x, cy + y);
    if (l && l.id !== q.id && tiles(l.p, q.p) < AREA_TILES - 1) around.push(l);
  }
  assert.ok(around.length > 12, `${around.length} landmarks around`);
  const known = around.filter(l => nameKnown(g, l.id)).length;
  assert.equal(known, 0, 'none known before');
  s.go(q.door); s.step(20, () => !!W.inside);
  s.step(3);
  assert.equal(around.filter(l => nameKnown(g, l.id)).length, 0, 'nor before the map is reached');
  s.step(HALL_MAX, () => W.explorer.known(q.id));
  for (const l of around) { assert.ok(nameKnown(g, l.id), l.name); assert.equal(shownName(g, l), l.name); }
  const far = farPlaces(SEED, q.p);
  assert.ok(far.length); assert.ok(far.every(x => nameKnown(g, x.id)));
  assert.equal(s.toasts.filter(x => x.startsWith('A map of ')).length, 1, s.toasts.join(' | '));
  assert.match(W.inside.bubble.lines.join(' '), /It names \d+ places close by/);
  // Kept in the save.
  const saved = E.readSave(JSON.stringify(g), g.stamp);
  assert.ok(around.every(l => nameKnown(saved, l.id)));
});

test('a map read while the app was away names its places on return, once, even if the app is closed again before that', () => {
  // The landmarks around home with a map in them (some are too wide at the foot for the away walk to come near).
  const maps: Site[] = [byAim.get('map')!];
  for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) {
    const l = landmarkOfChunk(SEED, at0.face, Math.floor(at0.i / CHUNK) + x, Math.floor(at0.j / CHUNK) + y);
    if (l && l.id !== maps[0].id && hallFor(SEED, l)?.aim === 'map') maps.push({ ...l, door: door(l, 6) ?? l.p });
  }
  for (const how of ['inside', 'walking past']) {
    let q = maps[0];
    const told = (s: ReturnType<typeof play>) => s.toasts.filter(x => x.includes('a map of ')).length;
    let g = fresh(), r: ReturnType<typeof offlineWalk> | null = null;
    if (how === 'inside') {
      g.world!.hall = { id: q.id, kind: 'landmark', name: q.name, region: q.region, p: q.p }; g.world!.p = q.door;
      r = offlineWalk(g, HALL_SECS + 5, 1e12);
    } else for (let k = 0; k < maps.length * 20 && !r?.found.includes(q.name); k++) {   // (it looks around every 6 tiles only: from one of these it comes close)
      q = maps[Math.floor(k / 20)]; g = fresh();
      const w = g.world!, back = turn(q.p, bearingTo(q.p, q.door), k * Math.PI / 10);
      for (const h of g.heroes) h.level = 60;
      w.p = walk(q.p, back, 21 + k % 6).p; w.f = tangent(w.p, bearingTo(w.p, q.p)); w.vehicles = { m: 1 };
      if (BLOCKED[terrain(SEED, w.p)] || WATER[terrain(SEED, w.p)]) continue;
      w.dest = { id: 'spot', name: 'beyond', p: walk(q.p, turn(q.p, back, Math.PI), 40).p };
      r = offlineWalk(g, 300, 1e12);
    }
    const w = g.world!;
    assert.ok(r);
    assert.ok(r.found.includes(q.name), `${how}: ${r.found}`);
    assert.ok(w.mapsDue?.some(x => x.id === q.id), how);
    const a = play(q, g);
    a.step(0.5);
    assert.equal(told(a), 0, 'not all in one frame');
    const n = w.mapsDue!.length, s = play(q, E.readSave(JSON.stringify(g), g.stamp));   // closed again meanwhile
    s.step(60, () => !s.g.world!.mapsDue); s.step(2);
    assert.ok(told(s) >= 1 && told(s) <= n, `${how}: told ${told(s)} of ${n}`);
    assert.ok(s.g.world!.mapped!.length > 12); assert.equal(s.g.world!.mapsDue, undefined);
  }
});

test('a second map adds only what is new, and the oldest go once a save holds enough', () => {
  const at = (k: number) => ({ id: `0:${k}:0:0`, kind: 'landmark' as const, name: `L${k}`, region: 0, p: home });
  const w: { mapped?: ReturnType<typeof at>[] } = {};
  assert.equal(addMapped(w, [at(1), at(2)]).length, 2);
  assert.deepEqual(addMapped(w, [at(2), at(3)]).map(x => x.name), ['L3']);
  addMapped(w, Array.from({ length: MAPPED_CAP }, (_, k) => at(k + 10)));
  assert.equal(w.mapped!.length, MAPPED_CAP); assert.equal(w.mapped![0].id, '0:10:0:0');
  assert.equal(nameList(['A', 'B', 'C'], 2), 'A, B and 1 more'); assert.equal(nameList(['A', 'B'], 2), 'A and B');
});

test('an old save: a landmark claimed before it had an inside stays claimed and is not gone into', () => {
  const q = byAim.get('chest')!, g = fresh();
  g.world!.journal!.push({ id: q.id, kind: 'landmark', name: q.name, region: q.region, p: q.p, at: 5 });
  const s = play(q, E.readSave(JSON.stringify(g), 1e12));
  s.go(q.door); s.step(20);
  assert.equal(s.W.inside, null); assert.ok(s.W.explorer.known(q.id)); assert.deepEqual(s.reached, []);
});

test('left before the aim: not claimed, no loop at the door, and the party goes on; sent back, it goes in again', () => {
  const q = byAim.get('rooms')!, s = play(q), { W, g } = s;
  s.go(q.door); s.step(20, () => !!W.inside);
  s.step(3); W.leaveInterior(); s.step(3, () => !W.inside);
  assert.equal(W.inside, null); assert.equal(W.explorer.known(q.id), false);
  s.step(40, () => !!W.inside);
  assert.equal(W.inside, null, 'not straight back in');
  assert.ok(tiles(W.pos, q.door) > 5, `walked on (${tiles(W.pos, q.door).toFixed(1)} tiles)`);
  s.go(q.door); g.world!.dest = { id: q.id, name: q.name, p: q.p };
  s.step(10, () => !!W.inside);
  assert.ok(W.inside, 'tapped on the Map: back in');
  W.leaveInterior(); s.step(3, () => !W.inside);
  g.world!.found![q.id] -= HALL_AGAIN; s.go(q.door); s.step(20, () => !!W.inside);
  assert.ok(W.inside, 'and by itself after a while');
});

test('a foe at the door is fought first; the party then goes in', () => {
  const q = byAim.get('talk')!, s = play(q), { W, w, g } = s;
  for (const h of g.heroes) h.level = 40;   // (beaten, it would be carried off to camp)
  s.go(q.door);
  // A real monster a few steps off on open ground (one placed in the tower's own foot is out of reach, and passed up).
  const spot = [2, 3, 1.5, 4, 1].flatMap(a => [a, -a]).map(a => walk(q.door, turn(q.door, W.heading, a), 4).p)
    .find(p => !W.chart.blocked(p) && !W.chart.partyBlocked(p) && !WATER[terrain(SEED, p)] && W.reachable(p));
  assert.ok(spot, 'open ground by the door');
  assert.ok(w.qaSpawn('foe'));
  Object.assign(W.enemy, { p: spot, pick: { choice: 'fight', why: 'needed' }, level: 0.5 });
  let fought = false, t = 0;
  while (t < 180 && !W.inside) {
    W.nextEnemy = W.nextChest = 1e9; W.treasure = null;
    w.update(DT, 0); t += DT;
    if (W.battle) fought = true;
    if (W.enemy || W.battle) { assert.equal(W.inside, null, 'not with a monster at the door'); assert.equal(W.arrival, null, 'nor time to look around'); }
  }
  assert.ok(fought, 'fought'); assert.ok(W.inside, `in after ${t.toFixed(0)} s`);
  assert.equal(W.inside.plan.id, q.id);
});

test('on a steered course: a landmark by the way is gone into, and the course taken up again', () => {
  const q = byAim.get('rooms')!, s = play(q), { W } = s;
  s.go(q.door);
  // Steered on past it, not at it.
  W.pole = norm(cross(W.pos, turn(W.pos, W.heading, Math.PI / 2))); W.game.world.pole = W.pole;
  W.hold = newHold(W.pole);
  s.step(20, () => !!W.inside);
  assert.ok(W.inside); assert.ok(W.hold, 'still the course');
  const left = W.hold.left;
  s.step(HALL_MAX, () => !W.inside);
  assert.equal(W.inside, null); assert.equal(W.hold.left, left, 'no time of it spent in there');
  assert.deepEqual(W.pole, W.hold.pole);
  s.step(20); assert.ok(W.hold && tiles(W.pos, q.door) > 5, 'walks on along it');
});

test('nothing inside can keep the party: past its time the landmark is claimed and it comes out', () => {
  const q = byAim.get('map')!, s = play(q), { W } = s;
  s.go(q.door); s.step(20, () => !!W.inside);
  W.arrive = () => {};   // never gets to do anything
  s.step(HALL_MAX + 10, () => !W.inside);
  assert.equal(W.inside, null); assert.ok(W.explorer.known(q.id));
});

test('a quest here is done inside too, and the landmark claimed on the same visit', () => {
  const q = byAim.get('chest')!, s = play(q), { W } = s;
  let done = 0;
  const calls = [{ questId: 't', title: 'A Test', label: 'Go there', role: 'sight' as const }];
  W.interiorHooks.questCalls = (id: string) => id === q.id && !done ? calls : [];
  W.interiorHooks.questArrive = () => { done++; return calls; };
  s.go(q.door); s.step(20, () => !!W.inside);
  s.step(HALL_MAX * 2, () => !W.inside);
  assert.equal(done, 1); assert.ok(W.explorer.known(q.id)); assert.equal(W.inside, null);
});

test('the app goes away for a moment: back at the door, in again, with the rooms seen kept', () => {
  const q = byAim.get('rooms')!, s = play(q), { W, w, g } = s;
  s.go(q.door); s.step(20, () => !!W.inside);
  s.step(20, () => ((g.world!.interiors?.[q.id]?.hr ?? 0) & 1) === 1);
  w.suspend();
  assert.equal(W.inside, null); assert.equal(g.world!.hall?.id, q.id); assert.equal(W.explorer.known(q.id), false);
  offlineWalk(g, 5, 1e12); w.resync();
  s.step(20, () => !!W.inside);
  assert.ok(W.inside, 'straight back in');
  assert.ok((g.world!.interiors![q.id].hr ?? 0) & 1);
  s.step(HALL_MAX, () => !W.inside);
  assert.ok(W.explorer.known(q.id)); assert.equal(g.world!.hall, undefined);
});

test('time away inside finishes the visit and walks on; it does not camp in there', () => {
  const q = byAim.get('map')!;
  for (const closed of [false, true]) {
    const s = play(q), { W, w, g } = s;
    s.go(q.door); s.step(20, () => !!W.inside); s.step(2);
    // Put away as main.ts does, or killed with the visit still in the save.
    if (!closed) w.suspend(); else assert.ok(g.world!.inside);
    const saved = E.readSave(JSON.stringify(g), g.stamp), r = offlineWalk(saved, 1800, 1e12);
    assert.ok(r.found.includes(q.name), 'found while away');
    assert.ok(r.journal?.some(n => n.text.includes(`inside ${q.name}: read a map of the land`)), 'and the journal says what they did');
    assert.ok(arrivalSeen(saved, q.id));
    assert.equal(saved.world!.inside, undefined);
    assert.ok(r.walked > 0, 'walked on after');
    assert.equal(saved.world!.hall?.due, 1, 'its reward is owed');
    offlineWalk(saved, 60, 1e12);
    const s2 = play(q, saved), was = xp(saved);
    s2.step(3);
    assert.ok(xp(saved) > was, 'and paid on return'); assert.equal(saved.world!.hall, undefined);
    assert.equal(s2.toasts.filter(x => x === `Discovered ${q.name}`).length, 1);
    s2.step(10); assert.equal(s2.toasts.filter(x => x === `Discovered ${q.name}`).length, 1, 'once');
    assert.ok(s2.W.explorer.known(q.id)); assert.equal(s2.W.inside, null);
  }
});

test('closed inside and opened again at once: outside at the door, then in again; the save round-trips', () => {
  const q = byAim.get('talk')!, s = play(q), { W, g } = s;
  s.go(q.door); s.step(20, () => !!W.inside); s.step(1);
  const saved = E.readSave(JSON.stringify(g), g.stamp);
  assert.ok(saved.world!.inside);
  const s2 = play(q, saved);
  assert.equal(s2.W.inside, null); assert.ok(tiles(s2.W.pos, q.door) < 6);
  s2.step(20, () => !!s2.W.inside);
  assert.equal(s2.W.inside?.plan.id, q.id);
  s2.step(HALL_MAX, () => !s2.W.inside);
  assert.ok(s2.W.explorer.known(q.id));
});

test('walking past while away: the visit takes its time, and counts once', () => {
  const q = byAim.get('chest')!, g = fresh();
  g.world!.hall = { id: q.id, kind: 'landmark', name: q.name, region: q.region, p: q.p }; g.world!.p = q.door;
  const a = offlineWalk(g, HALL_SECS - 1, 1e12);
  assert.equal(a.walked, 0, 'not long enough: still in there'); assert.ok(g.world!.hall);
  offlineWalk(g, 600, 1e12);
  assert.equal(g.world!.journal!.filter(j => j.id === q.id).length, 1);
  g.world!.journal = [];   // the oldest lines drop out of a full journal: claimed all the same
  g.world!.hall = { id: q.id, kind: 'landmark', name: q.name, region: q.region, p: q.p };
  offlineWalk(g, 600, 1e12);
  assert.equal(g.world!.journal!.filter(j => j.id === q.id).length, 0);
  assert.equal(g.world!.hall, undefined);
  const s = play(q, g);
  s.go(q.door); s.step(10);
  assert.equal(s.W.inside, null, 'nor gone into again');
});

test('walking past a natural cave while away: explored on the way', () => {
  const q = cave!, g = fresh(), w = g.world!;
  for (const h of g.heroes) h.level = 60;
  const back = turn(q.p, bearingTo(q.p, q.door), 0);
  w.p = walk(q.p, back, 26).p; w.f = tangent(w.p, bearingTo(w.p, q.p)); w.vehicles = { m: 1 };
  w.dest = { id: 'spot', name: 'beyond', p: walk(q.p, turn(q.p, back, Math.PI), 40).p };
  const r = offlineWalk(g, 900, 1e12);
  assert.ok(r.found.includes(q.name), JSON.stringify(r.found));
});

test('Leave, then the app goes away: the place left stays left', () => {
  const q = byAim.get('rooms')!, s = play(q), { W, w, g } = s;
  s.go(q.door); s.step(20, () => !!W.inside); s.step(1);
  w.suspend(); s.step(20, () => !!W.inside);
  assert.ok(W.inside); assert.equal(g.world!.hall, undefined, 'taken up again');
  s.step(1); W.leaveInterior(); w.suspend();   // put away on the way out
  assert.equal(g.world!.hall, undefined); assert.equal(W.explorer.known(q.id), false);
});
