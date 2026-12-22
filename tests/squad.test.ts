// Dungeon squads (no single file): four heroes, one goal, four paths; and the overworld drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateFloor, passable, planInterior, type Floor } from '../src/bigworld/interior';
import { Drift, Squad } from '../src/bigworld/squad';
import { facingAngle } from '../src/walk-facing';
import * as E from '../src/economy';

const floors: Floor[] = [];
for (let k = 0; k < 12; k++) {
  const plan = planInterior(500 + k, { id: `2:${k}:${k * 5}:0`, kind: 'dungeon', name: 'X', region: 2 }, k % 11, k % 10)!;
  floors.push(generateFloor(plan, 0));
}
const DT = 1 / 30;

function walk(f: Floor, seed: number, goal = f.down ?? f.boss!, reach = 0) {
  const sq = new Squad(f, f.start, seed);
  sq.setGoal(f, goal, reach);
  const cells = sq.w.map(() => [] as string[]);
  let t = 0, hit = -1, spread = 0, apart = 0, n = 0;
  while (t < 60 && hit < 0) {
    hit = sq.step(f, DT, 3.2);
    t += DT;
    sq.w.forEach((h, i) => {
      const c = `${Math.round(h.x)},${Math.round(h.y)}`;
      if (cells[i].at(-1) !== c) cells[i].push(c);
      assert.ok(passable(f, Math.round(h.x), Math.round(h.y)) || (Math.round(h.x) === goal.x && Math.round(h.y) === goal.y), 'never inside a wall');
    });
    const ds = sq.w.map((_, i) => sq.distOf(f, i));
    spread = Math.max(spread, Math.max(...ds) - Math.min(...ds));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { apart += Math.hypot(sq.w[i].x - sq.w[j].x, sq.w[i].y - sq.w[j].y); n++; }
  }
  return { sq, t, hit, cells, spread, apart: apart / n };
}

test('all four reach the same goal, each on its own path, side by side rather than single file', () => {
  let distinct = 0;
  for (const [k, f] of floors.entries()) {
    const r = walk(f, 77 + k);
    assert.ok(r.hit >= 0, `floor ${k}: someone reached the stairs (${r.t.toFixed(1)} s)`);
    const paths = new Set(r.cells.map(c => c.join(' ')));
    distinct += paths.size;
    assert.ok(paths.size >= 3, `floor ${k}: ${paths.size} distinct paths`);
    assert.ok(r.apart > 0.6, `floor ${k}: heroes keep apart (mean gap ${r.apart.toFixed(2)})`);
  }
  assert.ok(distinct / floors.length >= 3.5, 'nearly always four different paths');
});

test('the squad stays together: never more than a few tiles between first and last', () => {
  for (const [k, f] of floors.entries()) {
    const r = walk(f, 9 + k);
    assert.ok(r.spread <= 8, `floor ${k}: spread ${r.spread} tiles of path`);
  }
});

test('squads are seeded: same seed, same walk', () => {
  const f = floors[3];
  const a = walk(f, 42), b = walk(f, 42);
  assert.deepEqual(a.cells, b.cells);
  assert.equal(a.hit, b.hit);
});

test('chests: the first hero to get beside it is the one who opens it', () => {
  let opened = 0;
  for (const f of floors) {
    const c = f.chests[0];
    if (!c) continue;
    const r = walk(f, 5, c, 1);
    assert.ok(r.hit >= 0, 'reached the chest');
    const h = r.sq.w[r.hit];
    assert.ok(Math.abs(Math.round(h.x) - c.x) + Math.abs(Math.round(h.y) - c.y) <= 1, 'the opener stands beside it');
    opened++;
  }
  assert.ok(opened >= 8);
});

test('overworld drift: heroes wander on their own around the loose group and never stack', () => {
  const d = new Drift(3);
  let moved = 0;
  for (let k = 0; k < 600; k++) {
    const spots = [-1.5, -0.5, 0.5, 1.5].map(s => ({ lat: s * 1.3, fwd: 0 }));
    d.apply(spots, 1 / 30, true, 1);
    // Walking (t279u): they may pass close beside each other, but never on the exact same spot.
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(spots[i].lat - spots[j].lat, spots[i].fwd - spots[j].fwd) >= 0.29);
    spots.forEach((s, i) => { assert.ok(Math.abs(s.fwd) < 1.2); moved += Math.abs(s.lat - [-1.5, -0.5, 0.5, 1.5][i] * 1.3) + Math.abs(s.fwd); });
  }
  assert.ok(moved / 2400 > 0.08, 'each hero drifts off its slot');
});

// ---- World: the squad in a real dungeon, and everyone in the fight -------------------------
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

test('in a dungeon the four walk apart, and an encounter pulls all four into one fight, then they walk on', async () => {
  const { World } = await import('../src/world');
  const g = E.newGame(0, 4242);
  for (const h of g.heroes) h.level = 60;
  const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  assert.ok(W.enterInterior({ id: '3:1:4:0', kind: 'dungeon', name: 'Testdeep', region: 0, p: w.pos }), 'entered');
  assert.ok(W.inside.squad, 'dungeons move as a squad');
  let fights = 0, wasFight = false, resumed = false, spreadSeen = 0;
  for (let k = 0; k < 20 * 120 && W.inside; k++) {
    w.update(1 / 20, 0);
    const sq = W.inside?.squad;
    if (!sq) continue;
    if (W.battle && !wasFight) {
      fights++;
      assert.equal(W.battle.interior ?? W.battle.foe.interior, W.battle.foe.interior);
      assert.ok(W.foeFrom?.length, 'foes step in from where they were met');
    }
    if (!W.battle && wasFight && sq.w.some((h: any) => h.moving)) resumed = true;
    wasFight = !!W.battle;
    const xs = sq.w.map((h: any) => `${h.x.toFixed(2)},${h.y.toFixed(2)}`);
    spreadSeen = Math.max(spreadSeen, new Set(xs).size);
  }
  assert.ok(fights >= 1, `fought ${fights} times`);
  assert.ok(resumed, 'after the win they walk on');
  assert.equal(spreadSeen, 4, 'four separate positions');
});

test('heroes face the way they walk, from every side, without flickering (Todd 2026-12-22)', () => {
  const seen = new Set<string>();
  let turns = 0, secs = 0, off = 0, n = 0;
  for (const [k, f] of floors.entries()) {
    const sq = new Squad(f, f.start, 77 + k);
    // to the stairs down and back up again: every direction gets walked
    for (const goal of [f.down ?? f.boss!, f.start]) {
      sq.setGoal(f, goal, 0);
      for (let t = 0; t < 60; t += DT) {
        const was = sq.w.map(h => ({ x: h.x, y: h.y, face: h.face }));
        const hit = sq.step(f, DT, 3.2);
        sq.w.forEach((h, i) => {
          if (h.face !== was[i].face) turns++;
          if (!h.moving) return;
          seen.add(h.face); n++; secs += DT;
          const a = facingAngle(h.face), dx = h.x - was[i].x, dy = h.y - was[i].y;
          if (Math.sin(a) * dx - Math.cos(a) * dy < 0) off++;   // walking backwards
        });
        if (hit >= 0) break;
      }
    }
  }
  assert.equal(seen.size, 8, `all eight views show (${[...seen]})`);
  assert.ok(off / n < 0.05, `rarely walking backwards (${(off / n * 100).toFixed(1)}%)`);
  assert.ok(turns / secs < 2, `calm turning (${(turns / secs).toFixed(2)} changes per second walked)`);
});
