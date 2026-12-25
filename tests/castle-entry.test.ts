// Castle entry and castle size (Todd, 2026-12-12: "It doesn't seem like they can get into the castle",
// "The castle far away is bigger than the castle up close", "I want the castle to be big, really big").
// A group the party passes up (too weak / ignored, left behind) kept foeNear set, which held the party
// out of castles, towns, ports and dungeons; and a "Walk there" counted as arrived under 5 tiles, after
// which momentum could carry the party off again ~2 tiles short of the 1.6-tile reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, WATER, offset, terrain } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { placesOf, type Place } from '../src/bigworld/places';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { CASTLE_TIERS } from '../src/bigworld/structures';
import { vitalsOf } from '../src/vitals';
import { CASTLE_ART_H, CASTLE_NEAR_K, CASTLE_TILES, landmarkBoost } from '../src/bigworld/horizon';
import { castleWalls, CASTLE_GATE_HALF } from '../src/bigworld/landmarks';
import { CLOSE, pxAt } from '../src/bigworld/view3d';
import { poisAround, worldAdapter, type WorldLike } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
import { installQuestVisits } from '../src/quests/talk';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const DT = 1 / 20;
function live(seed: number, sled = false) {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  for (const h of g.heroes) h.level = 20;
  if (sled) { const v = vitalsOf(g); v.ko[2] = true; v.ko[3] = true; v.hp[2] = 0; v.hp[3] = 0; }
  const sig = new Proxy({}, { get: () => noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, sig);
  const W = w as unknown as Record<string, any>;
  let now = 1e12;
  const sys = new QuestSystem(g, worldAdapter(w as unknown as WorldLike), { now: () => now, notify: noop });
  installQuestVisits(W.interiorHooks, sys);
  sys.start();
  const step = (n = 1) => { for (let k = 0; k < n; k++) { w.update(DT, 0); now += DT * 1000; if (k % 2 === 0) sys.tick(); } };
  return { g, w, W, sys, step };
}

/** A walkable start `dist` tiles from p (tries directions), or null. */
function onLand(seed: number, p: V3) {
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const t = terrain(seed, offset(p, dx, dy)); if (WATER[t]) return false; }
  return !BLOCKED[terrain(seed, p)];
}

function startNear(seed: number, p: V3, dist: number): V3 | null {
  for (const a of [0, 45, 315, 90, 270, 135, 225, 180]) {
    const r = a * Math.PI / 180, s = offset(p, Math.sin(r) * dist, -Math.cos(r) * dist);
    const t = terrain(seed, s);
    let dry = true;
    for (let k = 0; k <= 1.001; k += 0.1) { const u = terrain(seed, offset(p, Math.sin(r) * dist * k, -Math.cos(r) * dist * k)); if (WATER[u] || BLOCKED[u]) dry = false; }
    if (!BLOCKED[t] && !WATER[t] && dry) return s;
  }
  return null;
}

function walkIn(seed: number, pick: (ps: Place[]) => Place | undefined, sled = false) {
  const L = live(seed, sled);
  const q = pick(placesOf(seed))!;
  const s = startNear(seed, q.p, 22)!;
  L.g.world!.p = s; L.W.jump(s, [0, 0, 1]);
  L.W.setDestination({ id: q.id, name: q.name, p: q.p });
  let entered = -1, ignoredSeen = false;
  for (let k = 0; k < 20 * 150 && entered < 0; k++) {
    L.step();
    const e = L.W.enemy;
    if (e && (e.left || (e.pick && e.pick.choice !== 'fight'))) ignoredSeen = true;
    if (L.W.inside) entered = k * DT;
  }
  return { ...L, q, entered, inside: L.W.inside, ignoredSeen };
}

const dawnhold = (ps: Place[]) => ps.find(p => p.name.startsWith('Castle Dawnhold'));

for (const seed of [7, 4242]) {
  test(`seed ${seed}: the party walks to Castle Dawnhold and goes in`, () => {
    const r = walkIn(seed, dawnhold);
    assert.ok(r.entered >= 0, 'entered the castle');
    assert.equal(r.inside.plan.id, r.q.id);
    assert.equal(r.inside.plan.kind, 'castle');
  });
  test(`seed ${seed}: with two heroes KO'd on the sled, the party still goes into Castle Dawnhold`, () => {
    const r = walkIn(seed, dawnhold, true);
    assert.ok(r.entered >= 0, 'entered the castle with the sled');
    assert.equal(r.inside.plan.kind, 'castle');
  });
  for (const kind of ['town', 'port', 'cave', 'dungeon'] as const) {
    test(`seed ${seed}: a ${kind} the party walks to is entered`, () => {
      const r = walkIn(seed, ps => ps.find(p => p.kind === kind && !p.home && !p.story && startNear(seed, p.p, 22) && (kind !== 'dungeon' || onLand(seed, p.p))) ?? ps.find(p => p.kind === kind && p.story));
      assert.ok(r.entered >= 0, `${kind} ${r.q.name}: entered`);
    });
  }
}

test('a passed-up monster beside the castle does not keep the party out', () => {
  const seed = 7, L = live(seed);
  const q = dawnhold(placesOf(seed))!;
  // Start 20 tiles outside the castle's walls (no monsters spawn inside them; the walk there must be long enough to meet one).
  const s = startNear(seed, q.p, CASTLE_TIERS[0].R + 20)!;
  L.g.world!.p = s; L.W.jump(s, [0, 0, 1]);
  L.W.setDestination({ id: q.id, name: q.name, p: q.p });
  let ignored = 0, entered = false;
  for (let k = 0; k < 20 * 150 && !entered; k++) {
    L.step();
    const e = L.W.enemy;
    if (e && !L.W.battle && (e.left || (e.pick && e.pick.choice !== 'fight')) && angle(e.p, L.g.world!.p) * RADIUS < 24) ignored++;
    entered = !!L.W.inside;
  }
  assert.ok(entered, 'entered');
  assert.ok(ignored > 0, 'an ignored monster was within 24 tiles on the way (the old blocker)');
});

test('entering the castle completes a reach-the-castle quest step', () => {
  const seed = 7, L = live(seed);
  const q = dawnhold(placesOf(seed))!;
  L.sys.st.quests.push({ id: 't:castle', source: 'board', type: 'explore', title: 'See Castle Dawnhold', blurb: '', tier: 9, steps: [{ kind: 'reach', count: 1, targetId: q.id, p: q.p, label: 'Walk to Castle Dawnhold' }], step: 0, have: 0, reward: { xpMin: 1, goldMin: 1 }, state: 'active', acceptedAt: 1 } as never);
  const s = startNear(seed, q.p, 22)!;
  L.g.world!.p = s; L.W.jump(s, [0, 0, 1]);
  L.W.setDestination({ id: q.id, name: q.name, p: q.p });
  let entered = false, doneInside = false;
  for (let k = 0; k < 20 * 240; k++) {
    L.step();
    if (L.W.inside?.plan.id === q.id) entered = true;
    const st = L.sys.byId('t:castle')!.state;
    if (st !== 'active') { doneInside = !!L.W.inside; break; }
  }
  assert.ok(entered, 'went inside');
  assert.equal(L.sys.byId('t:castle')!.state, 'ready', 'quest step completed');
  assert.ok(doneInside, 'completed inside the castle');
});

test('castle size: one world height near and far, growing as the party nears, towering over trees up close', () => {
  // Near sprite height in tiles: art height x the place scale x the castle factor.
  const nearTiles = CASTLE_ART_H * 1.24 * 1.25 * CASTLE_NEAR_K / 18;
  assert.ok(Math.abs(nearTiles - CASTLE_TILES) < 1e-9, 'near sprite has the skyline world height');
  // Screen height (logical px) of the near sprite and of the skyline silhouette at camera depth cd.
  const near = (cd: number) => CASTLE_ART_H * (pxAt(CLOSE, cd) / 18) * 1.24 * 1.25 * CASTLE_NEAR_K;
  const far = (cd: number) => Math.max(4, CASTLE_TILES / 0.62 * pxAt(CLOSE, cd) * 0.62 * landmarkBoost(cd, CLOSE.dp + 48));
  const handoff = CLOSE.dp + 48;
  assert.ok(near(handoff) >= far(handoff) * 0.98, `at the hand-over near ${near(handoff).toFixed(1)} >= far ${far(handoff).toFixed(1)}`);
  let prev = 0;
  for (const ahead of [40, 30, 20, 10, 4, 0]) {
    const h = near(CLOSE.dp + ahead);
    assert.ok(h > prev, `grows on approach (${ahead} tiles ahead: ${h.toFixed(1)})`);
    prev = h;
  }
  // Far out the boosted silhouette still shrinks with distance.
  assert.ok(far(CLOSE.dp + 300) < far(CLOSE.dp + 120) && far(CLOSE.dp + 120) < far(handoff));
  // Up close: well over the tallest trees (~7 tiles) and the party, and taller than the 320 px screen.
  assert.ok(nearTiles > 14, `castle ${nearTiles.toFixed(1)} tiles tall`);
  assert.ok(near(CLOSE.dp) > 300, `up close ${near(CLOSE.dp).toFixed(0)} px tall`);
});

test('castle walls are solid either side of an open gate', () => {
  const out: { x: number; y: number; r: number }[] = [];
  castleWalls(10, 10, 1, 0, out);
  assert.equal(out.length, 2);
  for (const o of out) assert.ok(Math.abs(o.x - 10) - o.r >= CASTLE_GATE_HALF - 1e-9, 'wall starts outside the gate');
  assert.ok(CASTLE_GATE_HALF >= 2.2, 'the whole formation fits through the gate');
});

void poisAround;