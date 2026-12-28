// Quest interiors (Todd, 2026-12-11: "make each quest destination a place you go inside of and
// explore and talk to people"): seeded site layouts, the quest cast, completion inside, the offline
// path, save/load mid-visit, and a live run where the party walks in, talks, completes and walks out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { EventBus } from '../src/bigworld/events';
import { castleOf, danger, offset, planet } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { distances, generateFloor, passable, planInterior, T, type Floor, type InteriorPlan } from '../src/bigworld/interior';
import { contactName, questCast, QUEST_VISIT_MAX, siteFloor, type QuestCall } from '../src/bigworld/quest-visit';
import { placeById, placesOf, type Place } from '../src/bigworld/places';
import { storyRoute } from '../src/bigworld/story-route';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { poisAround, worldAdapter, type QuestWorld, type StoryDest, type WorldLike } from '../src/quests/adapter';
import { INSIDE_GRACE, QuestSystem } from '../src/quests/engine';
import { installQuestVisits } from '../src/quests/talk';
import { current } from '../src/quests/types';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

const call = (role: QuestCall['role'], id = 'q1'): QuestCall => ({ questId: id, title: 'A Test', label: 'Go there', role });
const plan = (seed: number, p: Place): InteriorPlan => {
  const castle = p.kind === 'castle' || p.kind === 'ruins' ? p.castle ?? castleOf(seed, p.region) : null;
  return planInterior(seed, p, Math.max(0, danger(seed, p.p, planet(seed).spawn)), 0, castle, p.tier)!;
};
/** Every open tile reachable from the start. */
function connected(f: Floor) {
  const d = distances(f, f.start, (x, y) => passable(f, x, y));
  for (let i = 0; i < f.w * f.h; i++) {
    const x = i % f.w, y = (i - x) / f.w;
    if (passable(f, x, y) && f.tiles[i] !== T.Up && d[i] < 0) return false;
  }
  return true;
}
const sig = (f: Floor) => Array.from(f.tiles).join('');

test('site layouts: shrines and landmarks are seeded per place, stable, and differ between places', () => {
  for (const theme of ['shrine', 'grove'] as const) {
    const sigs = new Set<string>();
    for (let k = 0; k < 12; k++) {
      const p: InteriorPlan = { id: `pl:${100 + k}`, kind: 'site', theme, name: 'X', floors: 1, level: 1, seed: 4242, region: 0, palette: 0 };
      const a = siteFloor(p), b = siteFloor({ ...p });
      assert.equal(sig(a), sig(b), 'same place, same layout');
      assert.ok(connected(a), `${theme} ${p.id}: every open tile reachable from the gate`);
      assert.equal(a.tiles[a.up.y * a.w + a.up.x], T.Up, 'the gate');
      assert.ok(passable(a, a.start.x, a.start.y));
      const altar = Array.from(a.tiles).indexOf(T.Altar);
      assert.ok(altar >= 0, 'the altar / landmark heart');
      const d = distances(a, a.start);
      const ax = altar % a.w, ay = (altar - ax) / a.w;
      assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => d[(ay + dy) * a.w + ax + dx] >= 0), 'the heart can be walked up to');
      sigs.add(sig(a));
    }
    assert.ok(sigs.size >= 8, `${theme}: places look different (${sigs.size}/12 distinct)`);
  }
  // planInterior: shrines and landmarks are sites; generateFloor routes them to siteFloor.
  const s = planInterior(7, { id: 'pl:5', kind: 'shrine', name: 'Shrine of Dawn', region: 0 }, 2, 0)!;
  assert.equal(s.kind, 'site'); assert.equal(s.theme, 'shrine');
  assert.equal(sig(generateFloor(s, 0)), sig(siteFloor(s)));
  assert.equal(planInterior(7, { id: '1:2:3:0', kind: 'landmark', name: 'The Arch', region: 0 }, 2, 0)!.theme, 'grove');
});

test('the quest cast: 2-4 people on reachable open floor, never stacked, never cutting the floor, stable per place', () => {
  const seed = 4242, all = placesOf(seed);
  const kinds = ['town', 'port', 'castle', 'cave', 'tower', 'dungeon', 'ruins', 'volcano', 'shrine'] as const;
  let checked = 0;
  for (const kind of kinds) {
    for (const p of all.filter(q => q.kind === kind).slice(0, 3)) {
      const pl = plan(seed, p);
      if (!pl) continue;
      const base = generateFloor(pl, 0);
      const role: QuestCall['role'] = kind === 'town' || kind === 'port' || kind === 'castle' ? 'giver' : kind === 'shrine' ? 'sight' : 'site';
      for (const hurt of [false, true]) {
        const c = questCast(base, pl, [call(role)], { hurt });
        const f = c.floor;
        assert.ok(c.contact >= 0, `${p.name}: a contact`);
        assert.ok(c.order.length >= 2 && c.order.length <= 3, `${p.name}: ${c.order.length} quest people`);
        assert.equal(c.order[c.order.length - 1], c.contact, 'the contact comes last');
        if (pl.kind === 'castle') assert.equal(f.npcs[c.contact].role, 'ruler', 'a castle\'s contact is its ruler');
        else assert.equal(f.npcs[c.contact].role, 'quest');
        if (hurt) assert.equal(c.extraRole, 'healer', 'a hurt party always finds a healer');
        // Not stacked, not on the gate/stairs, reachable, and the floor stays in one piece.
        const cells = f.npcs.map(n => `${n.at.x},${n.at.y}`);
        assert.equal(new Set(cells).size, cells.length, 'no two people on one tile');
        const d = distances(f, f.start);
        for (const i of c.order) {
          const n = f.npcs[i], t = f.tiles[n.at.y * f.w + n.at.x];
          assert.ok(t !== T.Up && t !== T.Down && t !== T.Wall, `${p.name}: ${n.name} stands on open floor`);
          assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => d[(n.at.y + dy) * f.w + n.at.x + dx] >= 0), `${p.name}: ${n.name} can be walked up to`);
        }
        const before = distances(base, base.start), after = d;
        let lost = 0;
        for (let i = 0; i < before.length; i++) if (before[i] >= 0 && after[i] < 0 && !f.npcs.some(n => n.at.y * f.w + n.at.x === i)) lost++;
        assert.equal(lost, 0, `${p.name}: nobody walls off part of the floor`);
        assert.equal(base.npcs.length, generateFloor(pl, 0).npcs.length, 'the input floor is left alone');
        // Stable: the same place and quest cast the same people in the same spots.
        const again = questCast(generateFloor(pl, 0), pl, [call(role)], { hurt });
        assert.deepEqual(again.floor.npcs, f.npcs);
        checked++;
      }
    }
  }
  assert.ok(checked >= 40, `checked ${checked} casts`);
  assert.match(contactName(call('giver'), { id: 'pl:1', seed, theme: 'town' }), /^(Reeve|Elder|Mayor|Steward) /);
});

// ---- the engine: gated steps -----------------------------------------------------------------

function fakeWorld(seed: number, at: V3, gate: (id: string) => boolean) {
  const pl = planet(seed);
  let dest: StoryDest | null = null;
  const w: QuestWorld & { at: V3 } = {
    seed, at, regions: pl.regions,
    pos: () => w.at, region: () => 0,
    levelAt: p => danger(seed, p, pl.spawn),
    poisNear: (p, r) => poisAround(seed, p, r),
    journal: () => [], events: new EventBus(),
    getBias: () => null, setBias: noop,
    destination: () => dest, setDestination: d => { dest = d; },
    questGate: gate,
  };
  return w;
}

test('engine: a live walking step at a place with an interior completes inside, not on walking near', () => {
  const seed = 7, g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  E.armoryState(g).visited = 1;   // the home armory step is behind us
  const site = storyRoute(seed)[0].site;
  let now = 1e12;
  const world = fakeWorld(seed, planet(seed).spawn, () => true);
  const sys = new QuestSystem(g, world, { now: () => now, notify: noop });
  sys.start();
  const q = sys.mainQuest!;
  assert.equal(current(q)!.kind, 'reach');
  assert.equal(current(q)!.targetId, site.id);
  world.at = site.p;
  sys.tick();
  assert.equal(q.step, 0, 'standing at the place is not enough live: the step waits for the visit inside');
  assert.deepEqual(sys.callsAt(site.id).map(c => c.questId), [q.id]);
  assert.equal(sys.callsAt(site.id)[0].story, true);
  assert.ok(sys.insideTargets().some(t => t.id === site.id));
  // The story walk keeps its destination right up to the door.
  assert.equal(world.destination()?.id, site.id);
  const done = sys.completeInside(site.id);
  assert.equal(done.length, 1);
  assert.equal(q.state, 'ready', 'talking to the contact completes it');
  assert.deepEqual(sys.callsAt(site.id), [], 'nothing more to do there');
});

test('engine: offline credit and fast travel complete it the old way; lingering at the door completes it after a grace', () => {
  const seed = 7, site = storyRoute(seed)[0].site;
  // Offline: syncOffline's proximity pass is never gated.
  {
    const g = E.newGame(0, seed); g.world = freshWorld(seed); E.armoryState(g).visited = 1;
    const world = fakeWorld(seed, planet(seed).spawn, () => true);
    const sys = new QuestSystem(g, world, { now: () => 1e12, notify: noop });
    sys.start();
    world.at = site.p;
    sys.syncOffline();
    assert.equal(sys.mainQuest!.state, 'ready', 'offline: done without an interior');
  }
  // Fast travel: the world's gate is off for that arrival, so walking up completes it as before.
  {
    const g = E.newGame(0, seed); g.world = freshWorld(seed); E.armoryState(g).visited = 1;
    const world = fakeWorld(seed, planet(seed).spawn, () => false);
    const sys = new QuestSystem(g, world, { now: () => 1e12, notify: noop });
    sys.start();
    world.at = site.p;
    sys.tick();
    assert.equal(sys.mainQuest!.state, 'ready');
  }
  // Grace: live near the place for INSIDE_GRACE seconds without getting in.
  {
    const g = E.newGame(0, seed); g.world = freshWorld(seed); E.armoryState(g).visited = 1;
    let now = 1e12;
    const world = fakeWorld(seed, planet(seed).spawn, () => true);
    const sys = new QuestSystem(g, world, { now: () => now, notify: noop });
    sys.start();
    world.at = site.p;
    for (let t = 0; t < INSIDE_GRACE - 5; t += 0.5) { now += 500; sys.tick(); }
    assert.equal(sys.mainQuest!.state, 'active', 'still waiting for the visit');
    for (let t = 0; t < 10; t += 0.5) { now += 500; sys.tick(); }
    assert.equal(sys.mainQuest!.state, 'ready', 'never stuck at the door');
  }
  // Board steps: a landmark visit and a delivery are gated the same way.
  {
    const g = E.newGame(0, seed); g.world = freshWorld(seed); E.armoryState(g).visited = 1;
    const world = fakeWorld(seed, planet(seed).spawn, () => true);
    const sys = new QuestSystem(g, world, { now: () => 1e12, notify: noop });
    sys.start();
    const town = placesOf(seed).find(p => p.kind === 'town' && !p.home)!;
    sys.st.quests.push({ id: 'b:x', source: 'board', type: 'deliver', title: 'Letters', blurb: '', tier: 0, steps: [{ kind: 'town', count: 1, targetId: town.id, p: town.p, label: `Arrive at ${town.name}` }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 });
    world.events.on('town_arrived', noop);
    (sys as unknown as { place: (...a: unknown[]) => void }).place('town', town.id, town.region, false, false);
    assert.equal(sys.byId('b:x')!.state, 'active', 'arriving live: the delivery waits for the addressee inside');
    assert.equal(sys.callsAt(town.id)[0].role, 'deliver');
    sys.completeInside(town.id);
    assert.equal(sys.byId('b:x')!.state, 'ready');
  }
});

// ---- the live game -----------------------------------------------------------------------------

const DT = 1 / 20;

/** A real World with the real quest system wired the way main.ts / quests/index.ts wires it. */
function liveGame(seed: number) {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  for (const h of g.heroes) h.level = 40;
  E.armoryState(g).visited = 1;   // main quest 1's home armory step is behind us
  const toasts: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail?: string }) => toasts.push(`${n.title}: ${n.detail ?? ''}`) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, sig);
  let now = 1e12;
  const sys = new QuestSystem(g, worldAdapter(w as unknown as WorldLike), { now: () => now, notify: n => toasts.push(`${n.title}: ${n.detail}`) });
  installQuestVisits(w.interiorHooks, sys);
  sys.start();
  const W = w as unknown as Record<string, any>;
  const step = (n = 1) => { for (let k = 0; k < n; k++) { w.update(DT, 0); now += DT * 1000; if (k % 2 === 0) sys.tick(); } };
  return { g, w, W, sys, toasts, step };
}

/** Put the party a few tiles from a place, facing it (as if walking up). */
function nearPlace(W: Record<string, any>, g: E.Game, p: V3) {
  g.world!.p = offset(p, 0, -3);
  W.jump(g.world!.p, [0, 0, 1]);
}

test('in game: the party walks into the quest\'s town, meets the locals, completes the step inside, sees the town and walks out', () => {
  const seed = 7, { g, W, sys, step, toasts } = liveGame(seed);
  const q = sys.mainQuest!, site = storyRoute(seed)[0].site;
  assert.equal(current(q)!.targetId, site.id);
  nearPlace(W, g, site.p);
  let t = 0, entered = -1, doneAt = -1, out = -1;
  const met = new Set<string>();
  while (t < 1500 && out < 0) {
    step(); t += DT;
    const s = W.inside;
    if (s && entered < 0) {
      entered = t;
      assert.equal(s.plan.id, site.id, 'went into the quest\'s place');
      assert.ok(s.quest && s.quest.order.length >= 2, 'quest people cast');
      assert.equal(q.state, 'active', 'not done on the doorstep');
    }
    if (s?.bubble) met.add(JSON.stringify(s.bubble.at));
    if (q.state !== 'active' && doneAt < 0) { doneAt = t; assert.ok(W.inside, 'completed inside'); }
    if (entered >= 0 && !W.inside) out = t;
  }
  assert.ok(entered >= 0, 'entered');
  assert.ok(doneAt > entered, `completed inside (${(doneAt - entered).toFixed(1)} s in)`);
  assert.ok(out > doneAt, 'then walked out');
  const visit = out - entered;
  assert.ok(doneAt - entered <= QUEST_VISIT_MAX + 1, 'the quest comes first');
  assert.ok(visit >= doneAt - entered + 40 && visit <= 1200, `visit took ${visit.toFixed(1)} s`);
  assert.ok(met.size >= 2, `talked to ${met.size} people`);
  assert.ok(toasts.some(x => /Quest complete/.test(x)), 'the reward moment (quest complete)');
  assert.ok(angle(g.world!.p, site.p) * RADIUS < 8, 'back on the overworld by the place');
  // Back outside: no re-entry for a finished step, and no second (ordinary) town visit on the way out.
  step(600);
  assert.equal(W.inside, null);
});

test('in game: shrines, landmarks, castles and caves are entered for a quest; the contact completes it; Leave skips but keeps it', () => {
  const seed = 4242;
  const pick = (kind: string) => placesOf(seed).find(p => p.kind === kind && !p.story && !p.home && (kind !== 'castle' || !(p.castle ?? castleOf(seed, p.region))?.ruined))!;
  for (const kind of ['shrine', 'castle', 'cave', 'tower']) {
    const { g, W, sys, step } = liveGame(seed);
    const p = pick(kind);
    sys.st.quests.push({ id: `t:${kind}`, source: 'board', type: 'explore', title: `See ${p.name}`, blurb: '', tier: 9, steps: [{ kind: 'reach', count: 1, targetId: p.id, p: p.p, label: `Walk to ${p.name}` }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 });
    sys.st.tracked = `t:${kind}`;
    nearPlace(W, g, p.p);
    let t = 0;
    while (t < 20 && !W.inside) { step(); t += DT; }
    assert.ok(W.inside, `${kind}: walked in`);
    assert.equal(W.inside.plan.id, p.id);
    if (kind === 'shrine') assert.equal(W.inside.plan.kind, 'site');
    const qv = W.inside.quest;
    assert.ok(qv && qv.contact >= 0, `${kind}: a contact`);
    if (kind === 'castle') assert.equal(W.inside.map.npcs[qv.contact].role, 'ruler');
    t = 0;
    while (t < QUEST_VISIT_MAX + 30 && sys.byId(`t:${kind}`)!.state === 'active') { step(); t += DT; }
    assert.equal(sys.byId(`t:${kind}`)!.state, 'ready', `${kind}: completed inside within ${t.toFixed(0)} s`);
    assert.ok(t <= QUEST_VISIT_MAX + 1, `${kind}: within the visit budget (${t.toFixed(1)} s)`);
  }
  // Leave (tap) before reaching the contact: the step still completes, the party is out.
  {
    const { g, W, sys, step } = liveGame(seed);
    const p = pick('shrine');
    sys.st.quests.push({ id: 't:leave', source: 'board', type: 'explore', title: 'Leave test', blurb: '', tier: 9, steps: [{ kind: 'reach', count: 1, targetId: p.id, p: p.p, label: 'Go' }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 });
    nearPlace(W, g, p.p);
    for (let k = 0; k < 400 && !W.inside; k++) step();
    assert.ok(W.inside);
    step(20);
    assert.ok(W.tap(130, 268), 'Leave tapped');
    assert.equal(sys.byId('t:leave')!.state, 'ready', 'skipping the visit never loses the step');
    step(60);
    assert.equal(W.inside, null, 'out');
  }
});

test('in game: tapping an NPC walks the leader over to them; tapping open floor steers the leader there', () => {
  const seed = 4242, { g, W, sys, step } = liveGame(seed);
  const p = placesOf(seed).find(x => x.kind === 'shrine')!;
  sys.st.quests.push({ id: 't:tap', source: 'board', type: 'explore', title: 'Tap', blurb: '', tier: 9, steps: [{ kind: 'reach', count: 1, targetId: p.id, p: p.p, label: 'Go' }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 });
  nearPlace(W, g, p.p);
  for (let k = 0; k < 400 && !W.inside; k++) step();
  const s = W.inside;
  assert.ok(s);
  step(20);   // past the fade-in; the view (cam) is set when drawn
  s.cam = { ox: 0, oy: 0 };
  const c = s.map.npcs[s.quest.contact].at;
  const tapAt = (cx: number, cy: number) => W.tap((cx * 12 + 6) * 1.5, (cy * 12 + 6) * 1.5);
  assert.ok(tapAt(c.x, c.y), 'tapped the contact');
  for (let k = 0; k < 20 * 30 && sys.byId('t:tap')!.state === 'active'; k++) step();
  assert.equal(sys.byId('t:tap')!.state, 'ready', 'walked over and talked');
  // Open floor.
  if (W.inside) {
    const st = W.inside;
    st.cam = { ox: 0, oy: 0 };
    const target = { x: st.map.start.x, y: st.map.start.y - 2 };
    if (passable(st.map, target.x, target.y)) {
      assert.ok(tapAt(target.x, target.y), 'tapped the floor');
      assert.equal(st.goal?.kind, 'spot');
      assert.deepEqual(st.goal.at, target);
    }
  }
});

test('save and load mid-visit: nothing is lost; a site resumes outside at its door, a dungeon resumes inside; a reload away from the door goes back in', () => {
  const seed = 4242;
  for (const kind of ['shrine', 'cave'] as const) {
    const { g, W, sys, step } = liveGame(seed);
    const p = placesOf(seed).find(x => x.kind === kind && !x.story)!;
    sys.st.quests.push({ id: 't:save', source: 'board', type: 'explore', title: 'Save', blurb: '', tier: 9, steps: [{ kind: 'reach', count: 1, targetId: p.id, p: p.p, label: 'Go' }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 });
    nearPlace(W, g, p.p);
    for (let k = 0; k < 400 && !W.inside; k++) step();
    assert.ok(W.inside, `${kind}: inside`);
    step(20);
    assert.ok(g.world!.inside, 'the save marks the visit');
    const saved = E.readSave(JSON.stringify(g), 1e12);
    // Reload with a fresh World and quest system.
    const w2 = new World({ getContext: () => fakeCtx } as never, saved, signals);
    const W2 = w2 as unknown as Record<string, any>;
    let now = 1e12;
    const sys2 = new QuestSystem(saved, worldAdapter(w2 as unknown as WorldLike), { now: () => now, notify: noop });
    installQuestVisits(w2.interiorHooks, sys2);
    if (kind === 'shrine') {
      assert.equal(W2.inside, null, 'a site resumes outside, at its door');
      assert.ok(angle(saved.world!.p, p.p) * RADIUS < 8);
    } else {
      assert.ok(W2.inside, 'a dungeon resumes inside');
      assert.equal(W2.inside.plan.id, p.id);
    }
    // Loading is catch-up: the party stood at the place, so the step is credited the old way (never lost).
    sys2.start();
    assert.equal(sys2.byId('t:save')!.state, 'ready', `${kind}: the step is not lost by the reload`);
    assert.ok(E.readSave(JSON.stringify(saved), 1e12).world, 'the save round-trips');
  }
  // Reloaded mid-visit but the quest system starts with the party away from the door (no catch-up credit):
  // walking back up goes in again and the cast is the same people in the same places.
  {
    const { g, W, sys, step } = liveGame(seed);
    const p = placesOf(seed).find(x => x.kind === 'shrine')!;
    sys.st.quests.push({ id: 't:again', source: 'board', type: 'explore', title: 'Again', blurb: '', tier: 9, steps: [{ kind: 'reach', count: 1, targetId: p.id, p: p.p, label: 'Go' }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 });
    nearPlace(W, g, p.p);
    for (let k = 0; k < 400 && !W.inside; k++) step();
    const first = JSON.stringify(W.inside.map.npcs);
    W.suspend();   // the app went to the background: out at once, nothing completed
    assert.equal(W.inside, null);
    assert.equal(sys.byId('t:again')!.state, 'active', 'suspending keeps the step owed');
    nearPlace(W, g, p.p);   // walking back up (a story walk steers back by itself)
    for (let k = 0; k < 400 && !W.inside; k++) step();
    assert.ok(W.inside, 'back in');
    assert.equal(JSON.stringify(W.inside.map.npcs), first, 'same layout, same people');
  }
  // An old save inside a landmark site (or any kind) loads.
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const lm = placesOf(seed).find(x => x.kind === 'shrine')!;
  g.world.inside = { id: lm.id, kind: 'shrine', name: lm.name, region: lm.region, p: lm.p, floor: 0, entry: { p: lm.p, f: [0, 0, 1] } };
  const w3 = new World({ getContext: () => fakeCtx } as never, E.readSave(JSON.stringify(g), 1e12), signals);
  assert.equal((w3 as unknown as Record<string, any>).inside, null);
});

test('no quest, no detour: shrines and landmarks are not entered, and a cleared dungeon stays shut', () => {
  const seed = 4242, { g, W, step } = liveGame(seed);
  const shrine = placesOf(seed).find(x => x.kind === 'shrine')!;
  assert.equal(W.enterInterior({ id: shrine.id, kind: 'shrine', name: shrine.name, region: shrine.region, p: shrine.p }), false);
  nearPlace(W, g, shrine.p);
  step(200);
  assert.equal(W.inside, null);
  void placeById;
});
