// Explore mode: waypoint selection prefers unexplored ground, avoids doubling back, respects
// impassable ground, and the walk terminates with the area mostly charted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceExplore, coverage, EXPLORE_DONE, EXPLORE_MAX_LEGS, EXPLORE_R, newExplore, pickWaypoint, type ExploreEnv } from '../src/bigworld/exploremode.ts';
import { angle, cross, dot, norm, RADIUS, walk, tangent, type V3 } from '../src/bigworld/sphere.ts';

const C: V3 = norm([0.3, 0.5, 0.8]);
// A local frame at C: x, y in tiles.
const ref: V3 = [0, 0, 1];
const ex = norm(cross(ref, C)), ey = cross(C, ex);
const local = (p: V3) => ({ x: dot(p, ex) * RADIUS, y: dot(p, ey) * RADIUS });
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** A fog of 4-tile cells, revealed within 10 tiles of each point walked. */
function fakeWorld(opts: { blocked?: (x: number, y: number) => boolean; seed?: number } = {}) {
  const seen = new Set<string>();
  const key = (x: number, y: number) => `${Math.floor(x / 4)},${Math.floor(y / 4)}`;
  const revealAt = (p: V3) => {
    const { x, y } = local(p);
    for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) if (dx * dx + dy * dy <= 100) seen.add(key(x + dx, y + dy));
  };
  const env: ExploreEnv = {
    seen: p => { const { x, y } = local(p); return seen.has(key(x, y)); },
    passable: p => { const { x, y } = local(p); return !opts.blocked?.(x, y); },
    rnd: rng(opts.seed ?? 7),
  };
  /** Walk a straight line from a to b, revealing as it goes. */
  const walkTo = (a: V3, b: V3) => {
    const d = angle(a, b) * RADIUS, f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    for (let s = 0; s <= d; s += 2) revealAt(walk(a, f, s).p);
    revealAt(b);
    return { tiles: d, heading: f };
  };
  return { env, seen, revealAt, walkTo };
}

test('the first waypoint heads for unexplored ground, not the side already seen', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const w = fakeWorld({ seed });
    // The east half of the area is already charted.
    for (let x = 0; x <= EXPLORE_R + 10; x += 6) for (let y = -EXPLORE_R - 10; y <= EXPLORE_R + 10; y += 6) {
      w.revealAt(norm([C[0] + (ex[0] * x + ey[0] * y) / RADIUS, C[1] + (ex[1] * x + ey[1] * y) / RADIUS, C[2] + (ex[2] * x + ey[2] * y) / RADIUS]));
    }
    const st = newExplore(C, 'Test Downs', 0);
    const q = pickWaypoint(st, C, null, w.env)!;
    assert.ok(q, 'a waypoint');
    assert.ok(local(q).x < 0, `seed ${seed}: west into the fog (x ${local(q).x.toFixed(1)})`);
    assert.ok(angle(C, q) * RADIUS <= EXPLORE_R, 'inside the area');
  }
});

test('it never picks impassable ground', () => {
  const blocked = (x: number, y: number) => x > 5 && x < 60 && Math.abs(y) < 200;   // a ridge east of the start
  const w = fakeWorld({ blocked });
  const st = newExplore(C, 'Test Downs', 0);
  let p = C, h: V3 | null = null;
  for (let k = 0; k < 30; k++) {
    const q = advanceExplore(st, p, h, w.env, 0);
    if (!q) break;
    const { x, y } = local(q);
    assert.ok(!blocked(x, y), `waypoint ${k} at ${x.toFixed(0)},${y.toFixed(0)} is passable`);
    h = w.walkTo(p, q).heading; p = q;
  }
});

test('an exploration walk terminates with the area mostly revealed, without much doubling back', () => {
  for (const seed of [3, 11, 29]) {
    const w = fakeWorld({ seed });
    const st = newExplore(C, 'Test Downs', 0);
    let p = C, h: V3 | null = null, tiles = 0, legs = 0;
    w.revealAt(p);
    for (;;) {
      const q = advanceExplore(st, p, h, w.env, 1000);
      if (!q) break;
      const leg = w.walkTo(p, q);
      tiles += leg.tiles; h = leg.heading; p = q; legs++;
      assert.ok(legs <= EXPLORE_MAX_LEGS, 'bounded');
    }
    const cov = coverage(st, w.env);
    assert.ok(st.done === 1000, 'finished');
    assert.ok(cov >= EXPLORE_DONE, `seed ${seed}: ${Math.round(cov * 100)}% seen`);
    // A 20-tile-wide swath over a 100-tile disc is ~1,600 tiles at best; allow generous overlap.
    assert.ok(tiles < 5200, `seed ${seed}: walked ${Math.round(tiles)} tiles in ${legs} legs`);
  }
});

test('a far-off area: the first leg heads into it', () => {
  const w = fakeWorld();
  const st = newExplore(C, 'Test Downs', 0);
  const far = walk(C, tangent(C, [1, 0, 0]), 3000).p;
  const q = pickWaypoint(st, far, null, w.env)!;
  assert.ok(angle(C, q) * RADIUS <= EXPLORE_R, 'a point inside the area');
  assert.ok(angle(far, q) < angle(far, C), 'on the near side of it');
});

test('an area that is already charted finishes at once', () => {
  const w = fakeWorld();
  for (let x = -EXPLORE_R - 10; x <= EXPLORE_R + 10; x += 6) for (let y = -EXPLORE_R - 10; y <= EXPLORE_R + 10; y += 6) {
    w.revealAt(norm([C[0] + (ex[0] * x + ey[0] * y) / RADIUS, C[1] + (ex[1] * x + ey[1] * y) / RADIUS, C[2] + (ex[2] * x + ey[2] * y) / RADIUS]));
  }
  const st = newExplore(C, 'Test Downs', 0);
  assert.equal(advanceExplore(st, C, null, w.env, 5), null);
  assert.equal(st.done, 5);
  assert.ok((st.pct ?? 0) >= 95);
});

// ---- offline: the party explores while the app is closed, lifting the fog tile by tile ----
import * as E from '../src/economy';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { newExplore as mkExplore } from '../src/bigworld/exploremode';

test('offline: an explore walk charts the area, then the party rests there', () => {
  const g = E.newGame(0, 5);
  g.world ??= freshWorld(g.seed);
  const w = g.world!;
  const st = mkExplore(w.p, 'Testlands', 0);
  w.explore = st;
  w.dest = { id: 'explore:0', name: st.name, p: w.p };
  const out = offlineWalk(g, 8 * 3600, Date.now());
  assert.ok(w.explore, 'still in explore mode');
  assert.ok(w.explore!.done, `area finished (${w.explore!.n} legs, walked ${out.walked})`);
  assert.ok((w.explore!.pct ?? 0) >= 85, `charted ${w.explore!.pct}%`);
  assert.equal(w.dest, undefined, 'no walk to go back to: the quests steer when the game opens');
  assert.ok(angle(w.p, st.c) * RADIUS < st.r + 40, 'stayed in the area');
  assert.ok(out.cells > 100, 'lifted the fog');
});

// Todd 2026-12-16: "walk to an area, explore it, then continue on a quest", with the screen off.
test('offline: once the area is explored the party walks on to the quest place it was heading for', () => {
  const g = E.newGame(0, 5);
  g.world ??= freshWorld(g.seed);
  const w = g.world!;
  const st = mkExplore(w.p, 'Testlands', 0);
  const quest = { id: 'quest:place', name: 'Questford', p: walkFrom(w.p, 120), story: true };
  st.after = quest;
  w.explore = st;
  w.dest = { id: 'explore:0', name: st.name, p: w.p };
  const out = offlineWalk(g, 12 * 3600, Date.now());
  assert.ok(w.explore!.done, `area finished (${w.explore!.n} legs, walked ${out.walked})`);
  const there = angle(w.p, quest.p) * RADIUS;
  assert.ok(w.dest?.id === 'quest:place' || there < 6, `on toward the quest place (dest ${w.dest?.id}, ${there.toFixed(0)} tiles off)`);
  assert.ok(angle(w.p, st.c) * RADIUS > st.r || there < 6, 'left the explored area for the quest');
});
const walkFrom = (p: V3, tiles: number): V3 => walk(p, tangent(p, [0, 0, 1]), tiles).p;
