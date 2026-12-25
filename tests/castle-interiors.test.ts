// Big castles (Todd 2026-12-12: "I want the castle to be big, really big... then they should go into it
// to finish the quest. Do the same for all castles... spend some time making each castle big inside and
// fun"). castle-gen.ts builds a seeded keep per castle; world.ts tours it a few rooms per visit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { castleOf, REGION_COUNT } from '../src/bigworld/gen';
import { distances, generateFloor, passable, planInterior, T, type Floor, type InteriorPlan } from '../src/bigworld/interior';
import { castleTour, castleVisitMax, cryptFight, MAX_CHESTS, openSecret } from '../src/bigworld/castle-gen';
import { castleDecor, cleanRec, type TownRec } from '../src/bigworld/town-life';
import { castleMysteries, keepCtx, solvedCount } from '../src/bigworld/castle-life';
import { spotFound } from '../src/bigworld/explore';
import { shelvesBy } from '../src/bigworld/books';
import type { QuestCall } from '../src/bigworld/quest-visit';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const toasts: { title: string; detail?: string }[] = [];
const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail?: string }) => toasts.push(n) : noop }) as never;

/** Intact castles of a world seed, with their plans. */
function castles(seed: number, n = 99): { plan: InteriorPlan; id: string; name: string; region: number }[] {
  const out: { plan: InteriorPlan; id: string; name: string; region: number }[] = [];
  for (let id = 0; id < REGION_COUNT && out.length < n; id++) {
    const c = castleOf(seed, id);
    if (!c || c.ruined) continue;
    out.push({ plan: planInterior(seed, { id: `c:${id}`, kind: 'castle', name: c.name, region: id }, 3, id % 10, c)!, id: `c:${id}`, name: c.name, region: id });
  }
  return out;
}
const near = (f: Floor, d: Int16Array, c: { x: number; y: number }) => d[c.y * f.w + c.x] >= 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
  const x = c.x + dx, y = c.y + dy;
  return x >= 0 && y >= 0 && x < f.w && y < f.h && d[y * f.w + x] >= 0;
});

test('seeded keeps: the same castle builds the same keep; different castles differ (size, wings, style)', () => {
  const list = castles(4242).concat(castles(7));
  assert.ok(list.length >= 10, `castles to test (${list.length})`);
  const shapes = new Set<string>(), styles = new Set<string>(), layouts = new Set<string>();
  for (const { plan } of list) {
    const a = generateFloor(plan, 0), b = generateFloor({ ...plan }, 0);
    assert.deepEqual(Array.from(a.tiles), Array.from(b.tiles), 'same tiles');
    assert.deepEqual(a.npcs, b.npcs, 'same people');
    assert.deepEqual(a.stops, b.stops, 'same stops');
    assert.deepEqual(a.keep, b.keep, 'same secrets, towers, ruler');
    shapes.add(`${a.w}x${a.h}`);
    styles.add(plan.theme);
    layouts.add(a.rooms!.map(r => `${r.kind}@${r.x},${r.y}`).join('|'));
  }
  assert.ok(shapes.size >= 6, `keeps come in many sizes (${shapes.size})`);
  assert.ok(styles.size >= 3, `several styles (${[...styles]})`);
  assert.equal(layouts.size, list.length, 'every castle has its own layout');
});

test('big and full: every keep is huge, has its wards, wings, cellar and wall-walks, people, chests, towers, a crypt, hidden and locked rooms', () => {
  for (const { plan } of castles(4242)) {
    const f = generateFloor(plan, 0);
    assert.ok(f.w >= 70 && f.h >= 70 && f.w * f.h >= 5 * 31 * 37, `huge (${f.w}x${f.h})`);
    assert.ok(f.rooms!.filter(r => !r.hidden).length >= 28, `many rooms (${f.rooms!.length})`);
    for (const k of ['throne', 'hall', 'treasury', 'kitchen', 'library', 'chapel', 'crypt', 'courtyard', 'gatehouse', 'armory', 'tower', 'guard-room', 'undercroft', 'rampart'] as const) assert.ok(f.rooms!.some(r => r.kind === k), `room ${k}`);
    for (const a of ['keep', 'inner', 'outer', 'gate', 'tower', 'cellar', 'rampart'] as const) assert.ok(f.rooms!.some(r => r.area === a), `a part of the castle: ${a}`);
    const keep = f.keep!;
    // Hidden rooms: sealed vaults, closets behind a wall, a passage with a door at each end, a locked door or two (was 1-3).
    assert.ok(keep.secrets.length >= 2 && keep.secrets.length <= 9, `secret rooms (${keep.secrets.length})`);
    assert.ok(keep.secrets.some(sc => !sc.lock), 'a door to find by searching');
    for (const sc of keep.secrets) {
      assert.ok(f.rooms![sc.room].hidden, 'a secret door leads to a hidden room');
      assert.equal(!!f.rooms![sc.room].locked, !!sc.lock && f.rooms![sc.room].kind !== 'secret' || !!f.rooms![sc.room].locked, 'locked rooms say so');
      if (sc.pass !== undefined) assert.ok(keep.secrets[sc.pass].pass === keep.secrets.indexOf(sc) && keep.secrets[sc.pass].room === sc.room, 'a passage has a door at each end');
    }
    assert.ok(keep.towers.length >= 2, 'towers to climb');
    assert.ok(keep.crypt && keep.crypt.coffins.length >= 1, 'a crypt with coffins');
    assert.ok(f.npcs.length >= 40, `people (${f.npcs.length})`);
    assert.ok(f.npcs.every(n => typeof n.who === 'string'), 'everyone has a place in the household');
    assert.ok(f.npcs.filter(n => n.role === 'ruler').length === 1 && f.npcs.filter(n => n.act === 'spar').length === 2);
    assert.ok(f.chests.length >= 2 && f.chests.length <= MAX_CHESTS, `chests ${f.chests.length}`);
    assert.ok(f.chests.length <= 8, 'a bigger keep holds no more chests than the old one did (3-8)');
    // One spot per room to explore (any number: explore.ts keeps them in words of 30 bits; it was "at most 30").
    assert.equal((f.spots ?? []).length, f.rooms!.filter(r => !r.hidden).length, 'a spot per room');
    assert.equal(new Set(f.spots!.map(sp => sp.room)).size, f.spots!.length);
    assert.ok(keep.relic.length > 8);
    const decor = new Set(castleDecor(f).map(d => d.kind));
    for (const k of ['banner', 'torch', 'food', 'gold', 'rack', 'shelf', 'ring', 'dummy', 'chest', 'coffin', 'stair', 'crack', 'table', 'barrel', 'fireplace', 'merlon', 'fountain']) assert.ok(decor.has(k as never), `decor ${k}`);
    // Things to do, each with one stop beside it, and the places of 2-4 mysteries.
    const feats = f.features ?? [];
    assert.ok(feats.length >= 25, `things to do (${feats.length})`);
    feats.forEach((x, i) => {
      assert.equal(f.stops.filter(st => st.kind === 'feature' && st.feature === i).length, 1, `one stop for ${x.kind}`);
      assert.ok(x.room !== undefined && f.rooms![x.room], `${x.kind} is in a room`);
    });
    assert.ok(new Set(feats.map(x => x.kind)).size >= 12, 'many kinds of thing');
    const links = keep.links ?? [];
    assert.ok(links.length >= 2 && links.length <= 4, `mysteries (${links.length})`);
    for (const l of links) for (const e of [l.from, l.to]) {
      if (e.feature !== undefined) assert.ok(feats[e.feature]);
      if (e.npc !== undefined) assert.ok(f.npcs[e.npc]);
      if (e.secret !== undefined) assert.ok(keep.secrets[e.secret]);
      if (e.room !== undefined) assert.ok(f.rooms![e.room]);
    }
    for (const st of f.stops) assert.ok(st.room !== undefined && f.rooms![st.room], `stop ${st.kind} names its room`);
    for (const st of f.stops) if (st.kind === 'talk') assert.ok(f.npcs[st.npc!], 'a talk stop names its person');
  }
});

test('no two alike: each castle draws its own rooms from the pool, and every style has rooms only it has', () => {
  const OWN: Record<string, string[]> = {
    stone: ['round-table', 'tiltyard'], sand: ['sun-court', 'spice-store'], ice: ['ice-garden', 'hot-spring'],
    elven: ['moon-pool', 'heart-tree'], dark: ['summoning-circle', 'ossuary'], sea: ['smugglers-dock', 'lighthouse'],
  };
  const seen: Record<string, Set<string>> = {}, sets = new Set<string>(), all = new Set<string>();
  let n = 0;
  for (const seed of [4242, 7]) for (const { plan } of castles(seed)) {
    const f = generateFloor(plan, 0), style = f.keep!.style;
    const kinds = new Set(f.rooms!.map(r => r.kind as string));
    n++;
    sets.add([...kinds].sort().join(','));
    for (const k of kinds) all.add(k);
    (seen[style] ??= new Set());
    for (const [st, own] of Object.entries(OWN)) for (const k of own) {
      if (st !== style) assert.ok(!kinds.has(k), `${k} belongs to ${st} castles, not ${style} (${plan.name})`);
      else if (kinds.has(k)) seen[style].add(k);
    }
    assert.ok(OWN[style].some(k => kinds.has(k)), `${plan.name} (${style}) has a room of its own style`);
  }
  for (const st of Object.keys(seen)) assert.equal(seen[st].size, OWN[st].length, `${st}: all its own rooms turn up (${[...seen[st]]})`);
  assert.ok(Object.keys(seen).length >= 5, `styles (${Object.keys(seen)})`);
  assert.ok(sets.size >= n - 1, `nearly every castle has its own selection of rooms (${sets.size} of ${n})`);
  assert.ok(all.size >= 55, `the pool is deep (${all.size} kinds of room)`);
});

test('no soft-locks in the layout: every room, stop, chest, person and thing reachable (hidden rooms once found)', () => {
  for (const { plan } of castles(4242).concat(castles(99))) {
    const open = generateFloor(plan, 0, 0, { secrets: 0xffff });
    const d = distances(open, open.start);
    for (let i = 0; i < open.w * open.h; i++) {
      const x = i % open.w, y = (i - x) / open.w;
      if (passable(open, x, y) && open.tiles[i] !== T.Up) assert.ok(d[i] >= 0, `no walled-off pocket at ${x},${y} in ${plan.name}`);
    }
    for (const s of open.stops) assert.ok(near(open, d, s.at), `stop ${s.kind} reachable in ${plan.name}`);
    for (const c of open.chests) assert.ok(near(open, d, c), 'chest reachable');
    for (const n of open.npcs) assert.ok(near(open, d, n.at), `${n.name} reachable`);
    for (const x of open.features ?? []) assert.ok(x.stand && d[x.stand.y * open.w + x.stand.x] >= 0, `${x.kind}: a place to stand at it`);
    for (const sp of open.spots ?? []) assert.ok(d[sp.at.y * open.w + sp.at.x] >= 0, `${sp.name}: its spot can be stood on`);
    for (const r of open.rooms!) {
      let n = 0;
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (d[y * open.w + x] >= 0) n++;
      assert.ok(n >= (r.hidden ? 2 : 4), `${r.name} can be walked into`);
    }
    // Shut: the hidden rooms are closed off, everything else still reachable.
    const shut = generateFloor(plan, 0);
    const ds = distances(shut, shut.start);
    const inHidden = (c: { x: number; y: number }) => shut.rooms!.some(r => r.hidden && c.x >= r.x && c.x < r.x + r.w && c.y >= r.y && c.y < r.y + r.h);
    for (const s of shut.stops) if (!inHidden(s.at)) assert.ok(near(shut, ds, s.at), `stop ${s.kind} reachable with the secrets shut`);
    for (const n of shut.npcs) assert.ok(!inHidden(n.at) && near(shut, ds, n.at), `${n.name} is not shut in`);
    for (let i = 0; i < shut.w * shut.h; i++) {
      const x = i % shut.w, y = (i - x) / shut.w;
      if (passable(shut, x, y) && shut.tiles[i] !== T.Up && !inHidden({ x, y })) assert.ok(ds[i] >= 0, `nothing but the hidden rooms is cut off at ${x},${y} in ${plan.name}`);
      if (inHidden({ x, y }) && passable(shut, x, y)) assert.ok(ds[i] < 0, `a hidden room is shut until found (${x},${y} in ${plan.name})`);
    }
    for (const sec of shut.keep!.secrets) {
      // A hidden door is plain wall until found; a locked one is a locked door (new: castles had no locked doors).
      assert.equal(shut.tiles[sec.door.y * shut.w + sec.door.x], sec.lock ? T.Locked : T.Wall, 'secret door shut');
      assert.ok(!passable(shut, sec.door.x, sec.door.y));
      assert.ok(ds[sec.front.y * shut.w + sec.front.x] >= 0, 'the spot to search from is reachable');
    }
    openSecret(shut, 0);
    assert.ok(passable(shut, shut.keep!.secrets[0].door.x, shut.keep!.secrets[0].door.y), 'found: the door opens');
  }
});

test('the tour: ruler and treasury first, then unexplored rooms; a finished keep gets a short stroll', () => {
  const { plan } = castles(4242)[0];
  const f = generateFloor(plan, 0);
  const t0 = castleTour(f, {}, 1);
  assert.equal(t0.stops[0].kind, 'ruler');
  assert.equal(t0.stops[1].kind, 'treasury');
  assert.equal(t0.stops[t0.stops.length - 1].kind, 'exit');
  const rooms = new Set(t0.stops.map(s => s.room).filter(r => r !== undefined));
  for (let k = 0; k < f.rooms!.length; k++) if (!f.rooms![k].hidden) assert.ok(rooms.has(k), `room ${f.rooms![k].name} on the first tour`);
  assert.ok(t0.stops.some(s => s.kind === 'secret') && t0.stops.some(s => s.kind === 'tower') && t0.stops.some(s => s.kind === 'crypt'));
  // Each secret is followed by its hidden chest.
  t0.stops.forEach((s, i) => { if (s.kind === 'secret' && f.keep!.secrets[s.secret!].chest >= 0) assert.equal(t0.stops[i + 1].kind, 'crate'); });
  assert.equal(t0.todo, (f.spots ?? []).length, 'every room to do');
  // Half the rooms explored: those drop out (the court stays).
  // (Lookups, not 30-bit masks: a keep has more rooms than one mask word holds.)
  const t1 = castleTour(f, { explored: i => i % 2 === 1 }, 1);
  assert.ok(t1.todo < t0.todo && t1.stops.length < t0.stops.length, 'explored rooms are skipped');
  // Everything done: the court and a stroll through three rooms, no chests or secrets.
  const t2 = castleTour(f, { explored: () => true, opened: () => true, cx: 0xffff, cv: 0xffff, crypt: true }, 3);
  assert.equal(t2.todo, 0);
  assert.ok(!t2.stops.some(s => s.kind === 'crate' || s.kind === 'secret'));
  assert.ok(new Set(t2.stops.map(s => s.room)).size <= 2 + 3 + 1);
  assert.ok(castleVisitMax(0) >= 90 && castleVisitMax(99) <= 200);
  const cf = cryptFight(1, 'c:1', 5, 30);
  assert.ok(cf.foes >= 2 && cf.foes <= 3 && cf.falls.every((t, i) => t < cf.dur && (i === 0 || t > cf.falls[i - 1])));
});

// ---- in game -----------------------------------------------------------------------------------

function setup(level = 30) {
  const g = E.newGame(0, 4242);
  for (const h of g.heroes) h.level = level;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { g, w, W: w as unknown as Record<string, any> };
}
const DT = 1 / 20;
function visit(w: InstanceType<typeof World>, W: Record<string, any>, poi: { id: string; kind: string; name: string; region: number; p: unknown }, tapEvery = 0) {
  assert.ok(W.enterInterior(poi), `entered ${poi.name}`);
  const cap = W.inside.visitMax;
  let t = 0, contactAt = -1;
  const kinds = new Set<string>();
  while (W.inside && t < 400) {
    w.update(DT, 0);
    t += DT;
    if (W.battle) W.battle = null;
    const st = W.inside?.map.stops[W.inside.stop];
    if (st && W.inside.wait > 0) kinds.add(st.kind);
    if (W.inside?.life?.crypt) kinds.add('crypt-fight');
    if (W.inside?.life?.view) kinds.add('view');
    if (contactAt < 0 && W.inside?.quest?.done) contactAt = t;
    if (tapEvery && Math.round(t / DT) % tapEvery === 0 && W.inside) w.tap(20 + (t * 37) % 140, 60 + (t * 53) % 180);
  }
  return { t, cap, kinds, contactAt };
}
const poiOf = (c: { id: string; name: string; region: number }, w: InstanceType<typeof World>) => ({ id: c.id, kind: 'castle', name: c.name, region: c.region, p: w.pos });

test('in game: visits always end (idle or tapping), explore a few rooms each, and pick up where they left off', () => {
  const { g, w, W } = setup();
  const [c] = castles(4242);
  for (const tap of [7, 0]) {
    const r = visit(w, W, poiOf(castles(4242)[1], w), tap);
    assert.equal(W.inside, null, `left (taps ${tap}) after ${r.t.toFixed(0)} s`);
    assert.ok(r.t <= r.cap + 50, `within the failsafe (${r.t.toFixed(0)} s, cap ${r.cap})`);
  }
  const rec = () => g.world!.interiors![c.id] as TownRec & { x?: number; xr?: 1; c: number[] };
  const f = generateFloor(c.plan, 0);
  const r1 = visit(w, W, poiOf(c, w));
  assert.equal(W.inside, null);
  const found = () => f.spots!.filter((_, i) => spotFound(rec(), i)).length;   // (any number of rooms: explore.ts keeps them in 30-bit words)
  const n1 = found();
  assert.ok(n1 >= 4, `the first visit explored several rooms (${n1})`);
  assert.ok(r1.kinds.has('ruler') && r1.kinds.has('treasury'), `audience and treasury (${[...r1.kinds]})`);
  const total = f.spots!.length;
  let visits = 1, kinds = new Set(r1.kinds);
  while (!rec().xr && visits < 16) { const r = visit(w, W, poiOf(c, w)); for (const k of r.kinds) kinds.add(k); visits++; assert.equal(W.inside, null); }
  assert.equal(found(), total, `every room explored after ${visits} visits`);
  assert.ok(visits >= 2, 'too big for one visit');
  for (const k of ['crate', 'secret', 'tower', 'view', 'crypt-fight', 'spar', 'banquet', 'talk']) assert.ok(kinds.has(k), `did: ${k} (${[...kinds]})`);
  assert.ok((rec().cx ?? 0) > 0, 'a secret door was found');
  assert.ok(toasts.some(t => /fully explored/.test(t.title) && /blessing/.test(t.detail ?? '')), 'the keepsake and the blessing');
  assert.ok((g.world!.rested ?? 0) > Date.now(), 'the crown’s blessing is on');
});

test('reward caps: chests and secrets pay once ever, the crypt once a day; a finished keep pays nothing more today', () => {
  const { g, w, W } = setup();
  const [c] = castles(4242).slice(2);
  // Finished: every room explored and every mystery solved (castle-life.ts: each pays once, ever).
  const f = generateFloor(c.plan, 0), ms = castleMysteries(f, keepCtx(c.plan, f.keep!));
  const finished = () => { const r = g.world!.interiors?.[c.id] as (TownRec & { xr?: 1 }) | undefined; return !!r?.xr && solvedCount(ms, r.my) === ms.length; };
  for (let v = 0; v < 16 && !finished(); v++) visit(w, W, poiOf(c, w));
  const rec = g.world!.interiors![c.id] as TownRec & { c: number[]; xr?: 1 };
  assert.ok(rec.xr, 'explored');
  assert.equal(solvedCount(ms, rec.my), ms.length, 'every mystery solved');
  assert.equal(rec.c[0], (1 << f.chests.length) - 1, 'every chest opened, once');
  assert.equal(rec.cf, Math.floor(Date.now() / 86_400_000), 'the crypt paid today');
  rec.rep = 0;   // a stranger: the royal chest stays shut
  const gold = g.gold, xp = g.xpTotal, chests = g.chests;
  for (let v = 0; v < 4; v++) visit(w, W, poiOf(c, w));
  assert.equal(g.chests, chests, 'no chest opens twice');
  assert.equal(g.gold, gold, 'no more castle gold today');
  assert.ok(g.xpTotal - xp <= E.xpMinutes(g, 1) + 5, 'no more castle XP today');
  assert.ok(g.world!.townDay!.n <= 18, 'within the daily town budget');
});

test('a secret door is found once, ever: it stays open after a reload and never pays again', () => {
  const { g, w, W } = setup();
  const c = castles(4242)[3];
  for (let v = 0; v < 8 && !((g.world!.interiors?.[c.id] as TownRec | undefined)?.cx); v++) visit(w, W, poiOf(c, w));
  const cx = (g.world!.interiors![c.id] as TownRec).cx!;
  assert.ok(cx > 0, 'found one');
  // Reload from the save.
  const save = JSON.parse(JSON.stringify(g));
  const w2 = new World({ getContext: () => fakeCtx } as never, save, signals), W2 = w2 as unknown as Record<string, any>;
  assert.ok(W2.enterInterior(poiOf(c, w2)));
  const m: Floor = W2.inside.map;
  m.keep!.secrets.forEach((s, k) => { if (cx & (1 << k)) assert.ok(passable(m, s.door.x, s.door.y), 'the found door is open'); });
  assert.ok(!m.stops.some(s => s.kind === 'secret' && cx & (1 << s.secret!)), 'no search for a door already found');
  assert.equal((save.world.interiors[c.id] as TownRec).cx, cx);
});

test('quests in a castle: the party walks in, reports to the ruler (the step completes), then explores the keep', () => {
  const { w, W } = setup();
  const c = castles(4242)[4];
  let done = false;
  const call: QuestCall = { questId: 'q:test', title: 'Word for the Crown', label: `Report to ${c.name}`, role: 'giver' };
  W.interiorHooks.questCalls = (id: string) => id === c.id && !done ? [call] : [];
  W.interiorHooks.questArrive = (id: string) => { if (id === c.id) done = true; return [call]; };
  const r = visit(w, W, poiOf(c, w));
  assert.ok(done, 'the quest step completed inside');
  assert.ok(r.contactAt > 0 && r.contactAt < 75, `reported to the ruler early (${r.contactAt.toFixed(0)} s)`);
  assert.ok(r.t > r.contactAt + 20, `then explored the castle (${r.t.toFixed(0)} s in all)`);
  assert.ok(r.kinds.has('area'), 'room by room');
  assert.equal(W.inside, null, 'and left');
});

test('old saves: castle records without the new fields load, damaged ones are cleaned, a visit runs', () => {
  const r = cleanRec({ rep: 3, cx: 'x', cv: NaN, cf: 5 } as unknown as TownRec);
  assert.equal(r.cx, undefined); assert.equal(r.cv, undefined); assert.equal(r.cf, 5);
  const g = E.newGame(0, 4242);
  const c = castles(4242)[0];
  new World({ getContext: () => fakeCtx } as never, g, signals);
  const old = JSON.parse(JSON.stringify(g));
  // A record from the old 31x37 castle: chest and spot bits from another layout, and a stale "inside".
  old.world.interiors = { [c.id]: { f: 0, c: [], at: 1, rep: 2, rc: 1 } };
  old.world.inside = { id: c.id, kind: 'castle', name: c.name, region: c.region, p: old.world.p, floor: 0, entry: { p: old.world.p, f: old.world.f } };
  const w = new World({ getContext: () => fakeCtx } as never, old, signals), W = w as unknown as Record<string, any>;
  for (let i = 0; i < 20 * 400 && (W.inside || i < 2); i++) { w.update(DT, 0); if (W.battle) W.battle = null; }
  assert.equal(W.inside, null, 'the resumed visit ended');
  const r2 = visit(w, W, poiOf(c, w));
  assert.equal(W.inside, null, `a fresh visit ended (${r2.t.toFixed(0)} s)`);
});

test('a castle library has shelves to read at, each one in reach', () => {
  let seen = 0;
  for (const { plan } of castles(7)) {
    const f = generateFloor(plan, 0), stop = f.stops.find(x => x.kind === 'sage');
    if (!stop || !f.rooms?.some(r => r.kind === 'library' && stop.at.x >= r.x && stop.at.x < r.x + r.w && stop.at.y >= r.y && stop.at.y < r.y + r.h)) continue;
    seen++;
    const d = distances(f, f.start), shelves = shelvesBy(f, stop.at, 3);
    assert.equal(shelves.length, 3, plan.name);
    for (const c of shelves) { assert.ok(passable(f, c.x, c.y) && d[c.y * f.w + c.x] >= 0); assert.equal(f.tiles[(c.y - 1) * f.w + c.x], T.Counter); }
  }
  assert.ok(seen > 0);
});
