// World entity lifetime: nothing visible may vanish on screen (Todd's bug reports: a monster
// beside a chest disappeared as the party reached the chest; trees blinked out mid-screen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

// Minimal canvas stand-ins: the world's update/props logic never needs real pixels.
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World, project } = await import('../src/world');

const signals = new Proxy({}, { get: () => noop }) as never;
function makeWorld(region = 0) {
  const g = E.newGame(0, 4242);
  g.unlocked = 3; g.region = region;
  for (const h of g.heroes) h.level = 60;
  g.gear.forEach(r => { r.level = 120; r.tier = 5; });
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { w, g, W: w as unknown as Record<string, any> };
}
const DT = 1 / 30;
const onScreen = (x: number, z: number, camX: number, camZ: number, margin = 24) => {
  const p = project(x - camX, z - camZ);
  return !!p && p.x > -margin && p.x < 180 + margin && p.y > -margin && p.y < 320 + margin;
};

test('a monster beside a chest is never dropped: it engages (now or right after the reveal)', () => {
  for (const side of [-1, 1]) {
    const { w, g, W } = makeWorld();
    W.nextEnemy = 1e9; W.nextChest = 1e9;
    // Todd's scene: chest off to one side, a monster near it on the other side of the party's lane.
    W.treasure = { x: g.x + side * 1.7, z: g.z + 6, tier: 2 };
    const foe = { x: g.x - side * 0.9, z: g.z + 6.4, look: { archetype: 1, hue: 40, size: 1, seed: 7 }, name: 'Test Wolf', boss: false };
    W.enemy = foe;
    let fought = false;
    for (let f = 0; f < 30 * 30; f++) {
      const before = W.enemy;
      w.update(DT, 0);
      if (before && !W.enemy) {
        assert.ok(W.battle && W.battle.foe === before, 'the monster left the world only by starting its battle');
        fought = true;
      }
      if (W.battle) { W.battle.hp = 0; }   // end fights quickly; the outcome is not under test
    }
    assert.ok(fought, 'the encounter happened');
    assert.equal(W.treasure, null);
  }
});

test('a chest the party steers past stays on screen until it scrolls away behind the camera', () => {
  const { w, g, W } = makeWorld();
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  W.treasure = { x: g.x + 4, z: g.z + 4, tier: 1 };
  const chest = W.treasure;
  let seenPassed = false;
  for (let f = 0; f < 30 * 8; f++) {
    w.update(DT, -1);                       // keep steering away from it
    const listed = W.treasure === chest || W.passed.includes(chest);
    if (W.passed.includes(chest)) seenPassed = true;
    if (!listed) assert.ok(!onScreen(chest.x, chest.z, g.x, g.z - 2.3, 0), 'removed only once off screen');
  }
  assert.ok(seenPassed);
});

test('props are world-anchored: none appears, vanishes or changes region on screen, even across a biome blend', () => {
  const { w, g, W } = makeWorld(0);
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  let prev = new Map<string, { region: number; kind: number }>();
  let changes = 0, vanished = 0;
  for (let f = 0; f < 30 * 40; f++) {
    if (f === 30 * 5) g.region = 1;          // Waystone relit: the blend starts while props are on screen
    const steer = Math.sin(f / 40);         // weave left and right (the old bug hid props near the party's x)
    w.update(DT, steer);
    const camX = g.x, camZ = g.z - 2.3;
    W.freezeCells(camX, camZ);
    const now = new Map<string, { region: number; kind: number }>();
    for (const p of w.props(camX, camZ)) now.set(`${p.key}`, { region: p.region, kind: p.kind, x: p.x, z: p.z } as never);
    for (const [key, a] of prev) {
      const b = now.get(key) as (typeof a & { x: number; z: number }) | undefined;
      const pa = a as typeof a & { x: number; z: number };
      if (!b) { if (onScreen(pa.x, pa.z, camX, camZ)) vanished++; continue; }
      if (b.region !== a.region || b.kind !== a.kind) changes++;
    }
    prev = now;
  }
  assert.equal(vanished, 0, 'no prop disappeared while within the viewport + margin');
  assert.equal(changes, 0, 'no prop changed region while listed');
  assert.ok(W.blend.k > 0.15, 'the blend advanced meanwhile');
});

test('a group fight: members fall one by one, knocked-out foes never act, the whole group pays out', () => {
  const { w, g, W } = makeWorld(1);
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  W.rollEncounter = W.rollEncounter.bind(w);
  let e: any = null;
  for (let k = 1; k < 400 && !(e && e.group && e.group.length >= 4); k++) { g.totalKills = 50; g.kills[1] = 20; W.spawnCount = k; e = W.rollEncounter(k * 7919, false); }
  assert.ok(e?.group?.length >= 4, 'region 1 late rolls groups of 4');
  const sizes = e.group.map((m: any) => m.look.size);
  const expect = (C: typeof import('../src/combat')) => C.groupReward(g, g.region, sizes);
  W.startBattle(e);
  const b = W.battle;
  const gold0 = g.gold, kills0 = g.totalKills;
  const seenDown = new Set<number>();
  for (let f = 0; f < 30 * 240 && W.battle; f++) {
    const before = b.foes.map((m: any) => m.hp);
    w.update(DT, 0);
    b.foes.forEach((m: any, j: number) => {
      assert.ok(m.hp <= before[j], 'foe HP only goes down');
      if (m.hp <= 0) seenDown.add(j);
    });
    assert.equal(Math.round(b.foes.reduce((a: number, m: any) => a + Math.max(0, m.hp), 0)), Math.round(b.hp), 'total = sum of members');
  }
  assert.equal(W.battle, null, 'the fight ended');
  assert.equal(seenDown.size, e.group.length, 'every member was knocked out');
  return import('../src/combat').then(C => {
    assert.equal(g.gold - gold0 >= expect(C).gold, true, 'gold for the whole group');
    assert.equal(g.totalKills - kills0, e.group.length, 'each monster counts toward the lifetime total');
  });
});
