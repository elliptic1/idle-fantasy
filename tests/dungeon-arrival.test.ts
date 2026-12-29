// Dungeon arrival (Todd 2026-12-13, The Whispering Crypt): the party got to the crypt and the banner
// still said "→ The Whispering Crypt · under a minute"; inside, on B3 at the boss, it still said so;
// at "Tap to face <boss>" the party waited for a tap (in the background: forever), then climbed out
// unbeaten and walked into the door on the mountain again and again. Here: arrival when the ground
// stops the party short of the door, the banner cleared on entry, the boss that starts on its own
// after BOSS_AUTO seconds, time away inside a dungeon played on (boss, credit, way out), and a
// party leaving a dungeon by a mountain that trains round about instead of looping at the door.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { offset } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { placesOf, type Place } from '../src/bigworld/places';
import { storyRoute } from '../src/bigworld/story-route';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { Chart } from '../src/bigworld/stream';
import { offlineWalk } from '../src/bigworld/offline';
import { worldAdapter, type WorldLike } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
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
const { World, BOSS_AUTO, NEAR_STALL, REENTER } = await import('../src/world');

const DT = 1 / 20;
type W = Record<string, any>;

/** A strong party at `at` (facing north), quiet roads (no wandering foes or chests), toasts recorded. */
function makeWorld(seed: number, at?: V3) {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  for (const h of g.heroes) h.level = 60;
  if (at) g.world.p = at;
  const toasts: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const world = new World({ getContext: () => fakeCtx } as never, g, sig);
  const w = world as unknown as W;
  if (at) w.jump(at, [0, 0, 1]);
  const quiet = () => { w.nextEnemy = 1e9; w.nextChest = 1e9; if (!w.battle) w.enemy = null; };
  const step = (secs: number, until?: () => boolean) => {
    for (let t = 0; t < secs; t += DT) { quiet(); world.update(DT, 0); if (until?.()) return t; }
    return -1;
  };
  return { g, world, w, toasts, step };
}

/** Open ground about `r` tiles from p. */
function openNear(chart: Chart, p: V3, r: number): V3 {
  for (let a = 0; a < 64; a++) { const q = offset(p, Math.cos(a * 0.7) * r, Math.sin(a * 0.7) * r); if (!chart.blocked(q)) return q; }
  throw new Error('no open ground');
}

/** Dungeons (not on the story road) of a seed, those with the most blocked ground round the door first. */
function dungeonsByRock(seed: number, n: number): { p: Place; rock: number }[] {
  const chart = new Chart(seed);
  return placesOf(seed).filter(q => q.kind === 'dungeon' && !q.story).map(p => {
    let rock = 0;
    for (let a = 0; a < 16; a++) for (const r of [0, 1.5, 3, 5]) if (chart.blocked(offset(p.p, Math.cos(a) * r, Math.sin(a) * r))) rock++;
    return { p, rock };
  }).sort((a, b) => b.rock - a.rock).slice(0, n);
}

const holdTo = (p: Place) => ({ id: p.id, name: p.name, p: p.p, story: true, hold: true });

test('a dungeon walled off by rock: the party arrives as close as it gets and goes in (the walk and its banner end at the door)', () => {
  const seed = 7, [{ p }] = dungeonsByRock(seed, 1);
  const { g, world, w, step } = makeWorld(seed, openNear(new Chart(seed), p.p, 12));
  // Block movement eight tiles from the door while the planner still aims for the entrance.
  const blocked = w.chart.partyBlocked.bind(w.chart);
  w.chart.partyBlocked = (q: V3) => angle(q, p.p) * RADIUS < 8 || blocked(q);
  world.setDestination(holdTo(p));
  // The quest keeps the walk set (steerStory, every tick): a "No way through" clear is undone at once.
  let t = -1;
  for (let s = 0; s < 240 && t < 0; s++) { if (!w.inside && !g.world!.dest) world.setDestination(holdTo(p)); t = step(1, () => !!w.inside); }
  assert.ok(w.inside, `went into ${p.name} (closest ${(angle(world.pos, p.p) * RADIUS).toFixed(1)} tiles)`);
  assert.equal(w.inside.plan.id, p.id);
  assert.equal(g.world!.dest, undefined, 'the walk to it is done');
  assert.equal(world.travelDest, null, 'no "→ ' + p.name + '" banner inside it');
  // The quest steps it again every tick (quests/engine.ts steerStory): ignored while inside it.
  world.setDestination(holdTo(p));
  assert.equal(g.world!.dest, undefined, 'not re-targeted from inside');
});

test('dungeons on or next to blocked terrain: a held walk there always ends inside (seeds 2 and 5, the rockiest doors)', () => {
  for (const seed of [2, 5]) {
    for (const { p, rock } of dungeonsByRock(seed, 3)) {
      const { g, world, w, step } = makeWorld(seed, openNear(new Chart(seed), p.p, 30));
      world.setDestination(holdTo(p));
      // The quest keeps the walk set (a "No way through" clear is undone at once, as steerStory does).
      // A cave or landmark right by the way is gone into first (landmark-interior.ts): out again by itself, and on.
      let t = -1, side = 0;
      for (let s = 0; s < 150 + side && t < 0; s++) {
        if (w.inside?.hall || w.arrival) side++;
        if (!w.inside && !g.world!.dest) world.setDestination(holdTo(p));
        t = step(1, () => w.inside?.plan.id === p.id);
      }
      assert.ok(side < 150, `${side} s in places by the way`);
      if (side) console.log(`seed ${seed} ${p.name}: ${side} s in ${w.explorer.journal.map((j: { name: string }) => j.name)}`);
      assert.ok(w.inside?.plan.id === p.id, `seed ${seed} ${p.name} (${rock} rocky samples): inside (now ${(angle(world.pos, p.p) * RADIUS).toFixed(1)} tiles off)`);
      assert.equal(world.travelDest, null);
    }
  }
});

test('near the goal and no closer for a while: arrived (the watchdog), never a loop', () => {
  const seed = 7, [{ p }] = dungeonsByRock(seed, 1);
  const { world, w } = makeWorld(seed, openNear(new Chart(seed), p.p, 10));
  world.setDestination(holdTo(p));
  const d = (w.game.world.dest);
  w.aimWhy = 'dest';   // walking toward it (a side goal restarts the window)
  // Standing still 10 tiles out: not yet...
  assert.equal(w.nearStalled(d.id, 10), false);
  w.clock += NEAR_STALL - 1;
  assert.equal(w.nearStalled(d.id, 10), false);
  // ...a window later with no tile gained: arrived. A tile closer restarts the window.
  w.clock += 1.5;
  assert.equal(w.nearStalled(d.id, 10), true);
  w.clock += 1;
  assert.equal(w.nearStalled(d.id, 8.5), false);
  assert.equal(w.nearStalled(d.id, 41), false, 'far off: never');
  // Turned aside (a traveller, a chest): that time is not stalling.
  w.nearGoal = null; w.nearStalled(d.id, 10); w.aimWhy = 'goal'; w.clock += NEAR_STALL + 2;
  assert.equal(w.nearStalled(d.id, 10), false, 'turned aside: not arrived');
});

/** The party inside `p`, on its last floor, at the boss door ("Tap to face <boss>"). */
function atBossDoor(seed: number, p: Place) {
  const env = makeWorld(seed, openNear(new Chart(seed), p.p, 3));
  const { w } = env;
  const q = { id: p.id, kind: p.kind, name: p.name, region: p.region, p: p.p };
  assert.ok(w.enterInterior(q), 'went in');
  w.loadFloor(w.inside.plan.floors - 1);
  w.inside.fade = null;
  w.inside.goal = null;
  w.inside.atBoss = true; w.inside.bossWait = 0;
  return env;
}

test(`boss: no tap at "Tap to face <boss>" for ${BOSS_AUTO} s and the fight starts on its own`, () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'dungeon' && !q.story)!;
  const { world, w, step } = atBossDoor(seed, p);
  assert.match(world.status.label, /^Tap to face /, 'the prompt (the HUD pill)');
  step(BOSS_AUTO - 0.5);
  assert.ok(!w.battle, 'waits for a tap first');
  step(1);
  assert.ok(w.battle && w.battle.foe.interior === 'boss', 'then faces the boss itself');
  // A tap still starts it at once.
  const b = atBossDoor(seed, p);
  b.step(0.5);
  b.world.tap(90, 160);
  assert.ok(b.w.battle?.foe.interior === 'boss', 'tap: at once');
});

test('boss: after a lost boss fight there is no auto-start (no loop on a boss too strong): a tap, or out after a while', () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'dungeon' && !q.story)!;
  const { w, step } = atBossDoor(seed, p);
  w.inside.bossLost = true;
  step(BOSS_AUTO * 3);
  assert.ok(!w.battle, 'no fight without a tap');
});

test('boss prompt shown once: the HUD pill only, no full-width band drawn across the view', () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'dungeon' && !q.story)!;
  const { world } = atBossDoor(seed, p);
  // Record what the interior frame draws: no fillText of "Tap to face" on the canvas.
  const drawn: string[] = [];
  const ctx = new Proxy({}, { get: (_t, k) => k === 'fillText' ? (s: string) => drawn.push(s) : k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' ? (a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4), width: a, height: b }) : noop, set: () => true });
  (world as unknown as W).ctx = ctx;
  try { world.draw(); } catch { /* the stand-in canvas lacks some drawing calls; what was drawn so far is enough */ }
  assert.ok(!drawn.some(s => /Tap to face/.test(s)), `canvas drew: ${drawn.filter(s => /Tap/.test(s)).join(', ')}`);
  assert.match(world.status.label, /^Tap to face /, 'the pill (main.ts #encounter) still says it');
});

test('away inside a dungeon at the boss door: the boss is fought, credited, and the party comes back out (catch-up)', () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'dungeon' && !q.story)!;
  const { g, world, w } = atBossDoor(seed, p);
  const cleared: string[] = [];
  w.events.on('dungeon_cleared', (e: { id: string }) => cleared.push(e.id));
  const gold = g.gold;
  const used = world.catchUpInterior(3600);
  assert.ok(used > BOSS_AUTO && used < 900, `played ${used.toFixed(0)} s`);
  assert.deepEqual(cleared, [p.id], 'cleared (the quest hears it)');
  assert.ok(g.world!.interiors?.[p.id]?.b, 'boss beaten (saved)');
  assert.ok(g.gold > gold, 'boss reward paid');
  assert.ok(!w.inside && !g.world!.inside, 'back outside');
  assert.equal(world.catchUpInterior(600), 0, 'outside: nothing to play (the offline walk does the rest)');
});

test('offline progress past a boss: a closed app inside a dungeon plays it on the next start, then walks on', () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'dungeon' && !q.story)!;
  const { g, world } = atBossDoor(seed, p);
  // The app closes there; 2 hours pass. The offline walk never walks from inside: it keeps the time.
  const now = Date.now();
  const r = offlineWalk(g, 7200, now);
  assert.equal(r.walked, 0);
  assert.equal(g.world!.insideAway, 7200);
  // Next start (main.ts catchUpDungeonOnStart): the visit resumes and that time is played.
  const saved = E.readSave(JSON.stringify(g), now);
  const toasts: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const w2 = new World({ getContext: () => fakeCtx } as never, saved, sig);
  assert.ok(w2.inDungeon, 'resumed inside');
  const away = saved.world!.insideAway!;
  delete saved.world!.insideAway;
  const used = w2.catchUpInterior(away);
  assert.ok(saved.world!.interiors?.[p.id]?.b, 'the boss was fought and beaten');
  assert.ok(!w2.inDungeon, 'out of the dungeon');
  const before = saved.world!.p;
  offlineWalk(saved, away - used, now);
  assert.ok(angle(before, saved.world!.p) * RADIUS > 50, 'and the party walked on for the rest of the time');
  void world;
});

test('leaving a dungeon unbeaten by a mountain: no banner, no walking into the door, the party moves on within seconds', () => {
  const seed = 7, [{ p }] = dungeonsByRock(seed, 1);
  const { g, world, w, step } = makeWorld(seed, openNear(new Chart(seed), p.p, 3));
  const q = { id: p.id, kind: p.kind, name: p.name, region: p.region, p: p.p };
  world.setDestination(holdTo(p));
  assert.ok(w.enterInterior(q));
  assert.equal(g.world!.dest, undefined);
  // Out unbeaten (the boss too strong): the quest still points at the crypt (steerStory sets it each tick).
  w.leaveInterior();
  step(3, () => !w.inside);
  assert.ok(!w.inside, 'outside');
  const door = world.pos;
  let lastStretch = 0, far = 0;
  for (let s = 0; s < 30; s++) {
    world.setDestination(holdTo(p));
    step(1);
    assert.equal(world.travelDest, null, `no "→ ${p.name}" banner at ${s} s`);
    if (/last stretch/.test(w.dlog.latest()?.msg ?? '')) lastStretch++;
    far = Math.max(far, angle(door, world.pos) * RADIUS);
  }
  assert.ok(!w.inside, 'not back in at once');
  assert.ok(far > 8, `moved on (${far.toFixed(1)} tiles from the door in 30 s)`);
  assert.equal(lastStretch, 0, 'never steered at the door meanwhile');
  // Past REENTER the party goes back in to try again.
  g.world!.interiors![p.id].b = 0;
  w.explorer.mark(p.id, Date.now() - (REENTER + 5) * 1000);
  let back = -1;
  for (let s = 0; s < 120 && back < 0; s++) { world.setDestination(holdTo(p)); back = step(1, () => !!w.inside); }
  assert.ok(w.inside?.plan.id === p.id, 'back in after the wait');
});

test('existing saves: inside a dungeon with the banner still on it, it clears on the next tick; a cleared story dungeon moves the quest on', () => {
  const seed = 7, p = placesOf(seed).find(q => q.kind === 'dungeon' && !q.story)!;
  const { g, world, w, step } = atBossDoor(seed, p);
  g.world!.dest = holdTo(p);   // an old save: walking to the place it is inside
  step(0.2);
  assert.equal(g.world!.dest, undefined);
  assert.equal(world.travelDest, null);
  // The story's boss step at a dungeon already cleared (beaten live before the step came up): done.
  const g2 = E.newGame(0, seed); g2.world = freshWorld(seed);
  const w2 = new World({ getContext: () => fakeCtx } as never, g2, new Proxy({}, { get: () => noop }) as never);
  const sys = new QuestSystem(g2, worldAdapter(w2 as unknown as WorldLike), { now: () => 1e12, notify: noop });
  installQuestVisits(w2.interiorHooks, sys);
  sys.start();
  const leg = storyRoute(seed).find(l => l.site.kind === 'dungeon') ?? storyRoute(seed)[1];
  const step0 = { kind: 'dungeon' as const, count: 1, targetId: leg.site.id, p: leg.site.p, label: `Clear ${leg.site.name}` };
  sys.st.quests.push({ id: 'b:crypt', source: 'board', type: 'clear', title: 'The crypt', blurb: '', tier: 0, steps: [step0, { kind: 'reach', count: 1, targetId: leg.giver.id, p: leg.giver.p, label: `Back to ${leg.giver.name}` }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 } as never);
  (g2.world!.interiors ??= {})[leg.site.id] = { f: 2, c: [], b: Date.now() } as never;
  sys.tick();
  const qq = sys.byId('b:crypt')!;
  assert.notEqual(current(qq)?.kind, 'dungeon', 'on to the next step');
});

test('Explore This Area, the trip there: arriving (at the spot, or held off by a ledge) starts exploring once; no "Arrived" toast, no stale trip banner', async () => {
  const { EXPLORE_GO } = await import('../src/bigworld/exploremode');
  for (const ledge of [false, true]) {
    const seed = 7, [{ p }] = dungeonsByRock(seed, 1);
    const { g, world, w, toasts, step } = makeWorld(seed, openNear(new Chart(seed), p.p, 3));
    // An area some way off: the first leg is the trip there (EXPLORE_GO).
    const area = openNear(new Chart(seed), p.p, 400);
    world.exploreArea(area);
    const trip = g.world!.dest!;
    assert.equal(trip.id, EXPLORE_GO, 'a trip there first');
    // The party has walked most of the way: 12 tiles short of where the trip ends.
    const near = openNear(new Chart(seed), trip.p, 12);
    g.world!.p = near; w.jump(near, [0, 0, 1]);
    g.world!.dest = trip; g.world!.explore!.done = false;
    if (ledge) {
      const blocked = w.chart.partyBlocked.bind(w.chart);
      w.chart.partyBlocked = (q: V3) => angle(q, trip.p) * RADIUS < 8 || blocked(q);
    }
    const mark = w.dlog.entries().length;   // the decision log is shared: count this run's lines only
    step(120, () => g.world!.dest?.id !== EXPLORE_GO);
    const d = g.world!.dest;
    assert.ok(d && d.id !== EXPLORE_GO && d.id.startsWith('explore'), `${ledge ? 'ledge: ' : ''}exploring now (${d?.id})`);
    const hits = w.dlog.entries().slice(mark).filter((e: { msg: string }) => /: exploring$/.test(e.msg));
    assert.equal(hits.length, 1, 'arrived once');
    assert.ok(!toasts.some(t => /^Arrived at/.test(t)), 'no "Arrived at" toast for a trip that turns into exploring');
    assert.notEqual(world.travelDest?.id, EXPLORE_GO, 'no trip banner left');
  }
});

test('Leave in a dungeon asks for a second tap, is small, and forgets the first tap after a while (Todd 2026-12-28)', () => {
  const seed = 7, [{ p }] = dungeonsByRock(seed, 1);
  const { world, w, step } = makeWorld(seed, openNear(new Chart(seed), p.p, 12));
  assert.ok(w.enterInterior({ id: p.id, kind: p.kind, name: p.name, region: p.region, p: p.p }));
  step(3, () => !w.inside.fade);
  assert.equal(w.inside.plan.kind, 'dungeon');
  const { bar, leave } = world.barRects!;
  assert.ok(leave.w * leave.h < bar.w * bar.h * 0.15, 'a small button');
  const tap = () => { w.battle = null; return world.tap(leave.x + leave.w / 2, leave.y + leave.h / 2); };
  const leaving = () => !w.inside || w.inside.fade?.kind === 'out';
  // Outside the button (where the big one was): nothing is asked.
  world.tap(120, bar.y + 13); world.tap(leave.x + 5, bar.y + bar.h - 1);
  assert.equal(w.leaveAsked, -Infinity);
  assert.ok(tap()); assert.ok(!leaving(), 'one tap stays');
  assert.ok(tap()); assert.ok(!leaving(), 'a jittery double tap stays');
  w.clock += 3.5;
  assert.ok(tap()); assert.ok(!leaving(), 'a late second tap only asks again');
  w.clock += 1;
  assert.ok(tap()); assert.ok(leaving(), 'the confirming tap leaves');
});
