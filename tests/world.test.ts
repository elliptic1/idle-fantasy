// World entity lifetime on Big World: nothing visible may vanish on screen (Todd's bug reports: a
// monster beside a chest disappeared as the party reached the chest), and group fights (design/08)
// on the sphere: members fall one by one, knocked-out foes never act, the whole group pays out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

// Minimal canvas stand-ins: the world's update logic never needs real pixels.
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const signals = new Proxy({}, { get: () => noop }) as never;
function makeWorld(level = 3) {
  const g = E.newGame(0, 4242);
  g.level = level;
  for (const h of g.heroes) h.level = 80;
  g.gear.forEach(r => { r.level = 160; r.tier = 6; });
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { w, g, W: w as unknown as Record<string, any> };
}
const DT = 1 / 30;
// The overworld view (world.ts drawWorld: VIEW_X 90 / VIEW_Y 206 at 10 px per tile) spans 9 tiles
// to each side, about 20.6 ahead and 11.4 behind: anything within that (+ a sprite margin) is visible.
const onScreen = (l: { side: number; fwd: number }) => Math.abs(l.side) < 9 + 3 && l.fwd < 20.6 + 3 && l.fwd > -11.4 - 3;

test('monsters and chests leave the map only by engaging / opening, or once well off screen', () => {
  const { w, W } = makeWorld();
  let engaged = 0, opened = 0, passed = 0;
  for (let f = 0; f < 30 * 90; f++) {
    if (W.enemy?.left && !W.enemy.counted) { W.enemy.counted = true; passed++; }   // [t399u] walked past (it stays on the map)
    const e = W.enemy, t = W.treasure, wasInside = !!W.inside;
    const le = e ? w.local(e.p) : null, lt = t ? w.local(t.p) : null;
    w.update(DT, f >= 30 * 50 && f < 30 * 70 ? 0.6 : 0);   // walk on, then steer away a while so some pass by
    if (e && W.enemy !== e) {
      if (W.battle?.foe === e || W.swatted === e) engaged++;   // [level-gap] a swat in passing is an engagement too
      else assert.ok(!onScreen(le!), `a monster vanished on screen at ${le!.side.toFixed(1)}, ${le!.fwd.toFixed(1)} (frame ${f}, inside ${!!W.inside}, travel ${!!W.travel}, defeat ${!!W.defeat}, opening ${!!W.opening}, enemy ${W.enemy?.name})`);
    }
    if (t && W.treasure !== t) {
      if (W.opening || W.revealQueue.length || Math.hypot(lt!.side, lt!.fwd) <= 1.2) opened++;
      else if (!wasInside && W.inside) { /* walked into a place: the whole view changes, nothing vanished */ }
      else assert.ok(!onScreen(lt!), 'a chest vanished on screen');
    }
    if (W.battle && W.battle.done === 0) W.battle.hp = Math.min(W.battle.hp, 1);   // keep fights short
    if (W.revealing) w.skipReveal();
  }
  // [t399u] This party is level 80 in easy country: it walks past most groups instead of fighting them.
  assert.ok(engaged + passed > 0, 'encounters happened');
});

test('a party wipe keeps the foe and any chest on the map (the respawn clears them under the dissolve)', () => {
  const { w, W } = makeWorld();
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  const foe = { p: w.ahead(1.2, 0), look: { archetype: 1, hue: 40, size: 1, seed: 7 }, name: 'Test Wolf', boss: false };
  const chest = { p: w.ahead(6, 2), tier: 2 };
  W.treasure = chest;
  W.startBattle(foe);
  W.enemy = foe;   // as drawn behind the stage
  W.wipe();
  assert.equal(W.battle, null);
  assert.equal(W.enemy, foe, 'the foe is still there while the heroes fall');
  assert.equal(W.treasure, chest, 'the chest is still there while the heroes fall');
});

test('a group fight: members fall one by one, knocked-out foes never act, the whole group pays out', () => {
  const { w, g, W } = makeWorld(4);
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  const look = { archetype: 2, hue: 120, size: 1, seed: 99 };
  const e: any = { p: w.ahead(2, 0), look, name: 'Test Imp', boss: false, level: 4 };
  W.rollGroup(e, 4, 12345, 0, false);
  assert.equal(e.group?.length, 4, 'a group of four');
  assert.match(e.name, / ×4$| group$/, 'a pack is counted; a mixed group is not named as if all were the leader\'s kind');
  W.startBattle(e);
  const b = W.battle;
  const kills0 = g.totalKills;
  const seenDown = new Set<number>();
  const labelled = (l: string) => l.split(' · ').reduce((a, part) => a + Number(/×(\d+)$/.exec(part)?.[1] ?? /^(\d+) more$/.exec(part)?.[1] ?? 1), 0);
  assert.equal(labelled(W.status.label), 4, 'the pill counts every member');
  const counts = new Set<number>();
  for (let f = 0; f < 30 * 400 && W.battle; f++) {
    g.hp = 1;   // the heroes never fall: this test is about the foes
    const before = b.foes.map((m: any) => m.hp);
    w.update(DT, 0);
    b.foes.forEach((m: any, j: number) => {
      assert.ok(m.hp <= before[j] + 1e-9, 'foe HP only goes down');
      if (m.hp <= 0) seenDown.add(j);
    });
    assert.ok(Math.abs(b.foes.reduce((a: number, m: any) => a + Math.max(0, m.hp), 0) - b.hp) < 1e-6 * b.max + 1e-6, 'pool = sum of members');
    if (W.battle && b.hp > 0) counts.add(labelled(W.status.label));
    if (W.revealing) w.skipReveal();
  }
  assert.equal(W.battle, null, 'the fight ended');
  assert.equal(seenDown.size, 4, 'every member was knocked out');
  assert.equal(g.totalKills - kills0, 4, 'each monster counts toward the lifetime total');
  assert.ok([...counts].some(c => c > 0 && c < 4), 'the pill counts down as members fall');
});

test('the 2x chest reveal plays in full with the party holding still: no walking, no fight, no skipped frames', () => {
  const { w, W } = makeWorld();
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  for (let k = 0; k < 30; k++) w.update(DT, 0);   // walking
  for (let k = 0; k < 30 * 30 && (W.battle || W.revealing); k++) { if (W.battle) W.battle.hp = 0; if (W.revealing) w.skipReveal(); w.update(DT, 0); }
  assert.equal(W.battle, null, 'no fight in progress (chests only open between fights)');
  W.enemy = null; W.nextEnemy = 1e9;
  W.openChest(5, w.ahead(0.8, 0));                  // the party reaches a chest (what update() does at <= 1.0)
  assert.ok(W.revealing, 'the reveal started');
  // A foe walks up during the reveal: it must wait, not vanish, and not start a fight mid-reveal.
  const foe = { p: w.ahead(5, 0), look: { archetype: 1, hue: 40, size: 1, seed: 7 }, name: 'Test Wolf', boss: false, level: 3 };
  W.enemy = foe;
  const at = JSON.stringify(W.pos);
  let t = 0;
  while (W.revealing && t < 10) {
    w.update(DT, 0); t += DT;
    if (W.revealing) {
      assert.equal(JSON.stringify(W.pos), at, 'the party holds still for the whole reveal');
      assert.equal(W.battle, null, 'no battle starts mid-reveal');
      assert.equal(W.enemy, foe, 'the waiting foe stays put');
    }
  }
  assert.ok(t > 3.4 && t < 4, `an epic reveal runs its full ~3.6 s (${t.toFixed(2)} s)`);
  for (let k = 0; k < 30 * 3; k++) w.update(DT, 0);
  assert.notEqual(JSON.stringify(W.pos), at, 'walking resumes after the reveal');
});

test('a wipe at a wall: the party wakes at camp (too strong there); only a tenth of the gold is lost (2026-12-11 FF rules)', () => {
  const g = E.newGame(0, 4242);
  const toasts: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(`${n.title}: ${n.detail}`) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, sig);
  const W = w as unknown as Record<string, any>;
  g.gold = 999; g.xp = 77;
  const keep = JSON.stringify({ xp: g.xp, heroes: g.heroes, gear: g.gear });
  g.level = E.partyPower(g) + 1;   // far above the party: a wall
  W.wipe();
  for (let k = 0; k < 30 * 8 && W.defeat; k++) w.update(DT, 0);
  assert.ok(toasts.some(t => t.startsWith('The party wakes up at Hearth Camp') && t.includes('Too strong there') && t.includes('Lost 99 gold')), toasts.join(', '));
  assert.equal(JSON.stringify({ xp: g.xp, heroes: g.heroes, gear: g.gear }), keep);
  assert.equal(g.gold, 900, 'a tenth of the carried gold');
  assert.ok((g.hp ?? 0) > 0, 'the party is back on its feet');
});

test('peaceful view keeps the chosen height while a real fight runs and pays out', () => {
  const { w, W, g } = makeWorld();
  g.peacefulView = true;
  w.scout.set('bird', true);
  const before = w.camera, kills = g.totalKills;
  W.startBattle({ p: w.ahead(2, 0), look: { archetype: 2, hue: 120, size: 1, seed: 99 }, name: 'Imp', boss: false, level: 3 });
  assert.ok(w.fighting);
  for (let i = 0; i < 1800 && w.fighting; i++) {
    w.update(DT, 0);
    assert.deepEqual(w.camera, before);
  }
  assert.ok(!w.fighting && g.totalKills > kills);
  w.scout.set('walk', true);
  const walk = w.camera;
  W.stageK = 1;
  assert.deepEqual(w.camera, walk);
  g.peacefulView = false;
  assert.notDeepEqual(w.camera, walk);
});
