// Mountains-wide (Todd 2026-12-12): "make the mountains bigger and the paths up the sides of the
// mountains wider", and "they're walking and then some treasure chest appears out of nowhere and they
// change course" (turning round midway up). Ranges are taller with wider flanks; switchbacks are about
// five tiles across, wider still at the hairpins; once on a mountain path the party keeps to it, with no
// chests, wandering or chats, until it is off the path at the top or the bottom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { applyHurry, hurryQuotes } from '../src/hurry';
import { earnGems, gemCount } from '../src/gems';
import { placesOf } from '../src/bigworld/places';
import { naturalAt, BLOCKED, CHUNK, generateChunk, planet, Tile, WATER, walkSample, mountainTrailAt, tileAt } from '../src/bigworld/gen';
import { flood, TILE_COST } from '../src/bigworld/path';
import { rescueParty, WORLD_GEN } from '../src/bigworld/migrate';
import { angle, fromFace, RADIUS, tangent, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';
import { routeWidth } from '../tools/mountain-lib';
import { REACH_SEEDS, SPAWN_SEEDS, survey } from '../tools/mountain-reach-fixture';

/** A crossing over a range on each seed (tools: survey of the first high trails near home): low ground to low ground. */
const CROSSINGS: { seed: number; face: number; from: [number, number]; to: [number, number] }[] = [
  { seed: 3, face: 2, from: [799778, 758236], to: [799895, 758238] },
  { seed: 5, face: 4, from: [223488, 591250], to: [223449, 591367] },
  { seed: 7, face: 1, from: [137050, 445788], to: [136931, 445903] },
  { seed: 4242, face: 1, from: [443786, 241987], to: [443904, 242050] },
];

test('mountain paths are at least 3 tiles wide all the way over a range (seeds 3, 5, 7, 4242)', () => {
  for (const c of CROSSINGS) {
    const r = routeWidth(c.seed, c.face, ...c.from, ...c.to);
    assert.equal(r.kind, 'goal', `seed ${c.seed}: the planner finds the way over`);
    assert.ok(r.top > 30 && r.cells > 60, `seed ${c.seed}: it climbs the range (top ${r.top}, ${r.cells} cells up high)`);
    assert.ok(r.min >= 3, `seed ${c.seed}: narrowest walkable width on the climb ${r.min} tiles`);
  }
});

// ---- the live walk -----------------------------------------------------------------------------
const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

function newWorld(seed: number) {
  const g = E.newGame(0, seed);
  g.heroes.forEach(h => { h.level = 30; });
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  return { w, toasts };
}

/** Walkable distance (tiles) to the goal tile over a window round both ends: the ground truth of progress. */
function truth(seed: number, face: number, a: [number, number], b: [number, number], margin = 40) {
  const i0 = Math.min(a[0], b[0]) - margin, j0 = Math.min(a[1], b[1]) - margin;
  const S = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) + 2 * margin + 1;
  // The chunks as the world has them (rivers and lakes too: the walk goes round them).
  const tiles = new Uint8Array(S * S), alt = new Uint8Array(S * S), chunks = new Map<string, ReturnType<typeof generateChunk>>();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = i0 + x, j = j0 + y, cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), k = `${cx},${cy}`;
    let ch = chunks.get(k);
    if (!ch) { ch = generateChunk(seed, face, cx, cy); chunks.set(k, ch); }
    const o = (j - cy * CHUNK) * CHUNK + (i - cx * CHUNK);
    tiles[y * S + x] = ch.tiles[o]; alt[y * S + x] = ch.alt[o];
  }
  const fl = flood(tiles, S, { x: b[0] - i0, y: b[1] - j0 }, S * S, alt, TILE_COST);
  return (p: V3) => { const t = tileOf(p), x = t.i - i0, y = t.j - j0; return x < 0 || y < 0 || x >= S || y >= S ? Infinity : fl.dist[y * S + x]; };
}

test('a party crosses a mountain with chests, wandering and chats on, and never turns back mid-climb (seeds 3, 5, 7, 4242)', () => {
  for (const c of CROSSINGS) {
    const from = fromFace(c.face, c.from[0] + 0.5, c.from[1] + 0.5), to = fromFace(c.face, c.to[0] + 0.5, c.to[1] + 0.5);
    const dist = truth(c.seed, c.face, c.from, c.to);
    const { w, toasts } = newWorld(c.seed);
    w.jump(from, tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]));
    w.setDestination({ id: 'x', name: 'Farside', p: to });
    const name = `seed ${c.seed}`;
    let held = 0, heldBest = Infinity, back = 0, chestsWhileHeld = 0, bait = false, chestsAfter = 0, maxAlt = 0;
    for (let f = 0; f < 420 * 30 && w.game.world.dest; f++) {
      // No fights (they stop the walk and are covered elsewhere); chests come as often as they may.
      w.nextEnemy = 1e12; w.enemy = null;
      if (!w.pathHold) w.nextChest = Math.min(w.nextChest, w.clock + 4);
      w.seekTarget = null;
      w.update(1 / 30, 0);
      const d = dist(w.pos as V3), t = tileOf(w.pos as V3);
      maxAlt = Math.max(maxAlt, (() => { const o = { tile: 0, alt: 0 }; walkSample(c.seed, t.face, t.i, t.j, o); return o.alt; })());
      if (w.pathHold) {
        held++;
        // The bait (the bug): mid-climb a chest turns up off to the side behind the party.
        if (!bait && held > 30 * 20) {
          bait = true;
          w.treasure = { p: tileCenter(t.face, t.i + 6, t.j - 6), tier: 1 };
        }
        if (w.treasure && !w.treasure.tapped && w.seekTarget === w.treasure.p) chestsWhileHeld++;
        heldBest = Math.min(heldBest, d);
        back = Math.max(back, d - heldBest);
      } else {
        heldBest = Infinity;
        if (w.treasure) chestsAfter++;
      }
    }
    assert.ok(!w.game.world.dest && toasts.some(t => t.title === 'Arrived at Farside'), `${name}: arrived (t ${w.clock.toFixed(0)} s)`);
    assert.ok(maxAlt > 25, `${name}: went over the range (up to ${maxAlt.toFixed(1)})`);
    assert.ok(held > 30 * 20, `${name}: held to the mountain path for ${(held / 30).toFixed(0)} s`);
    assert.ok(back <= 4, `${name}: on the mountain path it never turned back (${back.toFixed(1)} tiles back from its best)`);
    assert.equal(chestsWhileHeld, 0, `${name}: no chest pulled it off the path`);
    void chestsAfter;
  }
});

test('on a mountain path: a near foe on the way still pulls (fights happen), an untapped chest or a far foe does not, a tapped one does', () => {
  const c = CROSSINGS[3];
  const { w } = newWorld(c.seed);
  // Stand on the trail high up (the middle of the planner's route) and let the hold take.
  const o = { tile: 0, alt: 0 };
  let spot: V3 | null = null;
  for (let r = 0; r < 60 && !spot; r++) for (let k = 0; k < 8 * Math.max(1, r) && !spot; k++) {
    const a = k / (8 * Math.max(1, r)) * Math.PI * 2, i = Math.round((c.from[0] + c.to[0]) / 2 + Math.cos(a) * r), j = Math.round((c.from[1] + c.to[1]) / 2 + Math.sin(a) * r);
    walkSample(c.seed, c.face, i, j, o);
    const m = mountainTrailAt(c.seed, c.face, i, j);
    if (o.tile === Tile.Road && m.on && m.grade >= 1 && o.alt > 15) spot = fromFace(c.face, i + 0.5, j + 0.5);
  }
  assert.ok(spot, 'a high trail tile');
  w.jump(spot!, tangent(spot!, [0, 0, 1]));
  w.climbAt = 0; w.updateClimb();
  assert.ok(w.pathHold, 'held to the path');
  const t = tileOf(spot!);
  const near = { p: tileCenter(t.face, t.i, t.j + 1) };
  assert.equal(w.climbGoal(near), near, 'a foe right here on the path: fight');
  assert.equal(w.climbGoal({ p: tileCenter(t.face, t.i + 30, t.j) }), null, 'one far off: not chased up or down the mountain');
  w.treasure = { p: near.p, tier: 1 };
  assert.equal(w.climbGoal(w.treasure), null, 'an untapped chest: not now');
  w.treasure.tapped = true;
  assert.equal(w.climbGoal(w.treasure), w.treasure, 'tapped: the player asked, so it goes');
  // No deadlock with the stuck detector (7a37413): stuck at level 2 lets the hold go for a while.
  w.stuckLevel = 2; w.climbAt = 0; w.updateClimb();
  assert.equal(w.pathHold, null, 'stuck: the hold lets go');
  w.stuckLevel = 0; w.climbAt = 0; w.updateClimb();
  assert.equal(w.pathHold, null, 'and does not take again at once');
  // Off the path (flat ground at home) for CLIMB_OFF seconds: the hold ends.
  w.climbFree = 0; w.climbAt = 0; w.updateClimb();
  assert.ok(w.pathHold, 'held again later');
  const home = planet(c.seed).spawn;
  w.jump(home, tangent(home, [0, 0, 1]));
  for (let f = 0; f < 30 * 4; f++) { w.climbAt = 0; w.clock += 1 / 30; w.updateClimb(); }
  assert.equal(w.pathHold, null, 'off the mountain path: no hold');
});

// ---- nothing reachable became unreachable --------------------------------------------------------
const before = JSON.parse(readFileSync(new URL('./fixtures/mountain-reach.json', import.meta.url), 'utf8'));

test('home stays where it was on every seed (the spawn does not move with the mountains)', () => {
  for (const s of SPAWN_SEEDS) {
    const p = planet(s).spawn;
    assert.deepEqual(p.map(v => +v.toFixed(9)), before.spawns[s], `seed ${s}`);
  }
});

test('places, camps and roads near home are as reachable as before the mountains grew (seeds 3, 5, 7, 4242)', () => {
  for (const seed of REACH_SEEDS) {
    const now = survey(seed), was = before[seed];
    for (const kind of ['places', 'camps'] as const) {
      const byId = new Map(now[kind].map(r => [r.id, r]));
      let roadsWas = 0, roadsNow = 0;
      for (const b of was[kind] as { id: string; tiles: number; roads: number; rim: boolean }[]) {
        const a = byId.get(b.id);
        assert.ok(a, `seed ${seed}: ${b.id} still there`);
        // Walkable from the place out to the edge of an 81-tile window (not walled in), as before.
        if (b.rim) assert.ok(a!.rim, `seed ${seed}: ${b.id} opens out as before (${a!.tiles} tiles reached, was ${b.tiles})`);
        assert.ok(a!.tiles >= Math.min(b.tiles * 0.6, 1500), `seed ${seed}: ${b.id} reaches ${a!.tiles} tiles round it (was ${b.tiles})`);
        roadsWas += b.roads; roadsNow += a!.roads;
      }
      assert.ok(roadsNow >= roadsWas * 0.9, `seed ${seed}: ${kind}: road reached round them ${roadsNow} tiles (was ${roadsWas})`);
    }
  }
});

test('an old save with the party where the mountains now stand loads onto open ground, and world.resync() rescues it too', () => {
  const seed = 4242;
  // Tiles the party could stand on before the mountains grew that are rock now.
  const rock = (before.wasOpen4242 as number[][]).filter(([f, i, j]) => BLOCKED[tileAt(seed, f, i, j)]);
  assert.ok(rock.length > 10, `${rock.length} formerly open tiles are rock now`);
  for (const [f, i, j] of rock.slice(0, 3)) {
    const p = tileCenter(f, i, j);
    const g = E.newGame(Date.now(), seed);
    g.world = { p, f: tangent(p, [0, 0, 1]), gen: WORLD_GEN };
    const back = E.readSave(JSON.stringify(g), g.stamp);
    const q = back.world!.p as V3, t = tileOf(q), u = tileAt(seed, t.face, t.i, t.j);
    assert.ok(!BLOCKED[u] && !WATER[u], 'loaded onto walkable land');
    assert.ok(angle(p, q) * RADIUS < 60, `moved only a little (${(angle(p, q) * RADIUS).toFixed(1)} tiles)`);
    assert.equal(rescueParty(seed, back.world), false, 'and stays put on the next load');
  }
  // The live world: the save moved under it (an offline walk ended up in what is now rock).
  const [f, i, j] = rock[rock.length >> 1];
  const { w } = newWorld(seed);
  const p = tileCenter(f, i, j);
  w.game.world.p = p; w.game.world.f = tangent(p, [0, 0, 1]);
  w.resync();
  const t = tileOf(w.pos as V3), u = tileAt(seed, t.face, t.i, t.j);
  assert.ok(!BLOCKED[u] && !WATER[u], 'resync put the party on walkable land');
  assert.ok(angle(p, w.pos) * RADIUS < 60, 'near where it was');
  for (let k = 0; k < 60; k++) w.update(1 / 30, 0);   // and the world runs from there
  assert.ok(!w.chart.blocked(w.pos), 'not inside rock');
  void CHUNK;
});

test('four-hour Hurry and a stalled older save both resume off the mountain with the same goal', () => {
  const seed = 7, { w } = newWorld(seed), g = w.game as E.Game;
  for (const h of g.heroes) h.level = 60;
  g.gear.forEach(r => { r.level = 120; r.tier = 6; });
  const { id, name, p } = placesOf(seed).find(q => q.id === 'pl:19')!;
  const dest = { id, name, p };
  g.world!.dest = dest;
  earnGems(g, 100);
  const [skip] = hurryQuotes(g);
  assert.equal(skip.secs, 14400);
  const balance = gemCount(g);
  const check = () => {
    const { face, i, j } = tileOf(w.pos);
    assert.equal(naturalAt(seed, face, i, j).range, false);
    for (let x = i - 2; x <= i + 2; x++) for (let y = j - 2; y <= j + 2; y++) {
      const u = tileAt(seed, face, x, y);
      assert.ok(!BLOCKED[u] && !WATER[u]);
    }
    assert.equal(g.world!.dest?.id, id);
    assert.equal(gemCount(g), balance - skip.gems);
  };
  assert.ok(applyHurry(g, skip, 1e12).ok);
  w.resync();
  check();
  // This walk used to finish here, even after the usual resync rescue.
  const old = tileCenter(1, 103206, 441361);
  w.jump(old, tangent(old, p));
  g.world!.dest = dest;
  assert.equal(rescueParty(seed, g.world, true), false);
  w.escalateStuck(4, 0, 10);
  check();
  const start = w.pos;
  for (let frame = 0; frame < 30 * 15; frame++) {
    w.nextEnemy = w.nextChest = 1e12;
    w.update(1 / 30, 0);
  }
  assert.ok(angle(start, w.pos) * RADIUS > 3, 'the live party walks on');
});
