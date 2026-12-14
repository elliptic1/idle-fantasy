// Todd, 2026-12-11: the party goes out of its way to talk to wayside folk (like landmarks and
// chests), the camera zooms in on the person while they speak, then out, and the walk goes on;
// once per person, kept in the save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, readSave } from '../src/economy';
import { markTalked, npcDetour, NPC_DETOUR, NPC_GIVE_UP, talkedTo, TalkScene, TALK_OUT, TALK_SECS, TALK_ZOOM } from '../src/bigworld/npc-talk';
import { walk, norm, RADIUS, type V3 } from '../src/bigworld/sphere';

const at = (tiles: number): V3 => walk(norm([1, 0, 0]), norm([0, 1, 0]), tiles).p;
const party = at(0);

test('detour: the nearest untalked person within NPC_DETOUR; talked-to, far and skipped folk are not targets', () => {
  const g = newGame(0, 3);
  const folk = [{ id: 'town1#0', p: at(5) }, { id: 'town1#1', p: at(9) }, { id: 'far#0', p: at(NPC_DETOUR + 2) }];
  assert.equal(npcDetour(g, folk, party)?.id, 'town1#0');
  markTalked(g, 'town1#0');
  assert.equal(npcDetour(g, folk, party)?.id, 'town1#1', 'a talked-to person is no longer a target');
  assert.equal(npcDetour(g, folk, party, f => f.id === 'town1#1'), null, 'skipped (unreachable) folk are passed over');
  markTalked(g, 'town1#1');
  assert.equal(npcDetour(g, folk, party), null, 'everyone near talked to: no detour');
});

test('once per person: talked-to ids persist across save/load; an old save without them talks to everyone', () => {
  const g = newGame(0, 9);
  delete g.modules;
  const old = readSave(JSON.stringify(g), 0);
  assert.equal(talkedTo(old, 'shrine#0'), false, 'old save: nobody talked to yet');
  markTalked(old, 'shrine#0'); markTalked(old, 'shrine#0');
  const back = readSave(JSON.stringify(old), 0);
  assert.equal(talkedTo(back, 'shrine#0'), true);
  assert.equal(talkedTo(back, 'shrine#1'), false);
  assert.deepEqual((back.modules!.npcTalk as { met: string[] }).met, ['shrine#0']);
});

test('talk scene: eases in to TALK_ZOOM, holds ~3-4 s, eases out; a tap skips to the ease-out', () => {
  const s = new TalkScene('x');
  assert.equal(s.zoom, 1);
  assert.ok(TALK_SECS >= 4 && TALK_SECS <= 5.5);
  s.step(1.5);
  assert.ok(Math.abs(s.zoom - TALK_ZOOM) < 1e-9, 'held in close');
  s.step(TALK_SECS);
  assert.ok(s.done && s.zoom === 1);
  const t = new TalkScene('y');
  t.step(1); t.skip();
  assert.ok(Math.abs(t.left - TALK_OUT) < 1e-9 && !t.done);
  t.step(TALK_OUT);
  assert.ok(t.done);
});

// ---- In the World: detour, talk, zoom, walk on ----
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
g0.DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };

test('in the world: the party walks over to a traveller off its line, zooms in while they talk, then walks on; never again', async () => {
  const { World } = await import('../src/world');
  const { angle } = await import('../src/bigworld/sphere');
  const g = newGame(0, 7);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.nextEnemy = 1e9; W.nextChest = 1e9; W.manualUntil = 0;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  for (let i = 0; i < 3; i++) w.update(1 / 30, 0);
  W.folk.folk.clear();
  w.qaSpawn('npc');   // 7 tiles ahead, 2.4 to the side: off the party's line, so only a detour reaches them
  W.folk.update = () => {};   // just this one person, standing still
  const id = 'qa#0';
  let started = -1, peakZoom = 1, ended = -1, movedAfter = 0;
  for (let f = 0; f < 30 * 40 && (ended < 0 || f < ended + 60); f++) {
    const before: V3 = W.pos;
    w.update(1 / 30, 0);
    if (W.chat && started < 0) started = f;
    if (W.chat) peakZoom = Math.max(peakZoom, W.chat.zoom);
    if (started >= 0 && !W.chat && ended < 0) ended = f;
    if (ended >= 0 && f > ended) movedAfter += angle(before, W.pos) * RADIUS;
  }
  assert.ok(started >= 0, 'the party walked over and started talking');
  assert.ok(talkedTo(g, id), 'the talk is remembered in the save');
  assert.ok(Math.abs(peakZoom - TALK_ZOOM) < 0.01, `the camera zoomed in (${peakZoom})`);
  assert.ok(ended > started && (ended - started) / 30 <= TALK_SECS + 0.2, 'the scene ended');
  assert.ok(movedAfter > 1, `walking resumed after the talk (${movedAfter.toFixed(2)} tiles)`);
  assert.equal(W.talk, null, 'the speech bubble is closed');
  // Back beside them later: no second talk, no detour.
  const n = W.folk.get(id); n.p = W.ahead(1, 0);
  for (let f = 0; f < 60; f++) { w.update(1 / 30, 0); assert.equal(W.chat, null, 'never a second talk scene'); }
});

// ---- [talk-zoom] Todd, 2026-12-13: "a lot of times they'll just run past the person ... the person is
// turning towards them and watches them, but the party just walks away". The cause: a monster anywhere
// within 24 tiles (one nearly always is) called off every talk, and farmers and a town's gossips were never
// walked to. Now only a close monster, a chase or a tapped foe does, everyone counts, and a person it
// cannot reach is given up on after NPC_GIVE_UP s of trying (no circling).
async function fresh(seed: number) {
  const { World } = await import('../src/world');
  const g = newGame(0, seed);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.nextEnemy = 1e9; W.nextChest = 1e9; W.manualUntil = 0;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  for (let i = 0; i < 3; i++) w.update(1 / 30, 0);
  W.folk.folk.clear();
  W.folk.update = () => {};
  return { g, w, W };
}

test('talk-zoom: a passed-up monster 16 tiles off no longer stops the party talking to a farmer by the way', async () => {
  const { g, w, W } = await fresh(7);
  w.qaSpawn('npc');
  const n = W.folk.get('qa#0'); n.role = 'farmer';   // farmers were tap-only before
  w.qaSpawn('foe');   // a passive group the party ignores
  const foeAt: V3 = W.ahead(2, 16);
  let talked = false;
  for (let f = 0; f < 30 * 30 && !talked; f++) {
    if (W.enemy) W.enemy.p = foeAt;   // it stays where it is
    w.update(1 / 30, 0);
    talked = W.chat?.id === 'qa#0';
  }
  assert.ok(talked, 'the party walked over and talked');
  assert.ok(talkedTo(g, 'qa#0'));
});

test('talk-zoom: a monster it means to fight, close by, still calls the talk off', async () => {
  const { w, W } = await fresh(7);
  w.qaSpawn('npc'); w.qaSpawn('foe');
  W.enemy.pick = { choice: 'fight', why: 'test' };   // one it means to fight
  for (let f = 0; f < 30 * 6; f++) {
    if (W.enemy) W.enemy.p = W.ahead(5, 4);   // 6.4 tiles off, always
    w.update(1 / 30, 0);
    assert.notEqual(W.chat?.id, 'qa#0', 'no talk with a monster at hand');
  }
});

test('talk-zoom: someone it cannot reach is given up on (no circling), and the walk goes on', async () => {
  const { w, W } = await fresh(7);
  w.qaSpawn('npc');
  const n = W.folk.get('qa#0');
  const { angle } = await import('../src/bigworld/sphere');
  let chasing = 0, after = 0, moved = 0, gaveUp = -1;
  for (let f = 0; f < 30 * 60; f++) {
    n.p = W.ahead(3, 2.5);   // always a few steps off, like someone across a stream
    const before: V3 = W.pos;
    w.update(1 / 30, 0);
    const on = W.npcChase?.id === 'qa#0';
    if (on) chasing++;
    if (gaveUp < 0 && W.npcUnreachable.has('qa#0')) gaveUp = f;
    if (gaveUp >= 0) { if (on) after++; moved += angle(before, W.pos) * RADIUS; }
    assert.equal(W.chat, null);
  }
  assert.ok(gaveUp > 0 && gaveUp / 30 <= NPC_GIVE_UP + 1, `gave up after ${(gaveUp / 30).toFixed(1)} s`);
  assert.equal(after, 0, 'never chased again');
  assert.ok(moved > 5, `walked on (${moved.toFixed(1)} tiles)`);
});
