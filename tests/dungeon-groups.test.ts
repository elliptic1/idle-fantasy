// Groups in dungeons (Todd 2027-01-02: "every monster in the dungeons, I only always fight one monster at a time.
// There's never a group, and so it makes it really easy for me to kill them all"). interiorFight never asked for a
// group, so only the overworld had them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { captainAdds, dungeonGroupMax, dungeonGroupSize, MAX_GROUP } from '../src/foe-group';
import { packPain, PACK_PAIN } from '../src/bigworld/fight-pace';
import { PARTIES } from '../tools/combat-parties';
import { run, stats } from '../tools/dungeon-sim';   // (sets up the headless canvas World needs)

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const { World } = await import('../src/world');
const { planInterior } = await import('../src/bigworld/interior');
const TODD = PARTIES['Todd, armor caught up'];

/** A party of Todd's stage inside a five-floor dungeon. */
function inside(level = 5, seed = 1, game?: E.Game) {
  const g = game ?? TODD();
  g.totalKills = Math.max(50, g.totalKills);
  const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  const poi = { id: `2:${seed}:${seed * 5}:0`, kind: 'dungeon' as const, name: 'Testdeep', region: 2 };
  W.planFor = () => ({ castle: null, plan: planInterior(g.seed, poi, level, 2) });
  return { g, w, W, enter: () => assert.ok(W.enterInterior({ ...poi, p: w.pos })) };
}
const settle = (W: Record<string, any>) => { for (let f = 0; f < 200 && W.inside.fade; f++) W.update(1 / 15, 0); };

const rolls = Array.from({ length: 4000 }, (_, r) => (Math.imul(r + 1, 2654435761) ^ (r << 7)) >>> 0);
const sizes = (level: number, depth: number) => rolls.map(r => dungeonGroupSize(level, depth, r, false));
const mean = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;

test('dungeon fights mix loners and groups, more and bigger with the level and with every floor down', () => {
  for (const level of [2, 4, 6, 9]) for (let d = 0; d < 5; d++) {
    const s = sizes(level, d);
    assert.ok(s.includes(1) && s.some(n => n > 1), `level ${level} floor ${d + 1}: both`);
    assert.equal(Math.max(...s), dungeonGroupMax(level, d));
    assert.ok(Math.max(...s) <= MAX_GROUP);
    if (d) assert.ok(mean(s) > mean(sizes(level, d - 1)) - 0.02, `level ${level}: floor ${d + 1} at least as big as the one above`);
  }
  assert.ok(mean(sizes(2, 4)) > mean(sizes(2, 0)) + 0.3, 'deeper floors: clearly more');
  assert.ok(mean(sizes(8, 0)) > mean(sizes(2, 0)) + 0.8, 'farther dungeons: clearly more');
});

test('a new party meets no groups in its first dungeons', () => {
  for (let d = 0; d < 5; d++) assert.ok(sizes(0.9, d).every(n => n === 1));
  assert.ok(rolls.every(r => dungeonGroupSize(9, 4, r, true) === 1), 'nor in the very first fights of a game');
  assert.deepEqual([0, 1.9, 2, 5].map(captainAdds), [0, 0, 1, 2]);
});

test('groups hit harder only as far as the party outclasses them, and never in the home lands', () => {
  assert.equal(packPain(0, 0), 1); assert.equal(packPain(-2, 0), 1);
  assert.equal(packPain(1, 0), PACK_PAIN); assert.equal(packPain(3, 0), PACK_PAIN);
  assert.equal(packPain(1, 1), 1);
});

test('live: a dungeon group fights as one: each has its turn, sweeps reach several, each falls and counts once', () => {
  let groups = 0, swept = 0, foesActed = 0;
  for (let seed = 1; seed < 40 && groups < 4; seed++) {
    const { g, w, W, enter } = inside(4, seed);
    enter(); settle(W);
    W.spawnCount = seed * 31;
    W.interiorFight('fight');
    const b = W.battle, n = b.foes.length;
    if (n < 2) continue;
    groups++;
    assert.equal(W.foeFrom.length, n, 'every one steps in from where it was met');
    assert.equal(new Set(b.foes.map((m: any) => `${m.side},${m.fwd}`)).size, n, 'each on its own spot');
    const acted = new Set<number>(), act = W.foeAction.bind(W), hero = W.heroAction.bind(W);
    W.foeAction = (j: number) => { if (b.foes[j].hp > 0) acted.add(j); act(j); };
    W.heroAction = (i: number) => { const was = b.foes.map((m: any) => m.hp), r = hero(i); if (b.foes.filter((m: any, j: number) => m.hp < was[j]).length > 1) swept++; return r; };
    let kills = 0;
    w.events.on('kill', () => { kills++; });
    const before = g.totalKills;
    for (let f = 0; f < 15 * 240 && W.battle; f++) w.update(1 / 15, 0);
    assert.equal(W.battle, null, 'it ends');
    foesActed += acted.size;
    if (W.inside) {
      assert.ok(b.foes.every((m: any) => m.hp <= 0), 'won: every one of them is down');
      assert.equal(kills, n); assert.equal(g.totalKills - before, n);
    }
  }
  assert.equal(groups, 4);
  assert.ok(foesActed >= 8, `different foes take turns (${foesActed})`);
  assert.ok(swept > 0, 'spells and sweeps catch more than one');
});

test('a dungeon captain keeps its title and brings its pack', () => {
  const { W, enter } = inside(6);
  enter(); settle(W);
  W.interiorFight('mini');
  const b = W.battle;
  assert.equal(b.foes.length, 3);
  assert.equal(b.foe.name, b.foes[0].name);
  assert.match(b.foe.name, /Captain/);
  assert.equal(b.foes[0].look.size, 2);
  for (const m of b.foes.slice(1)) { assert.equal(m.look.size, 1); assert.doesNotMatch(m.name, /Captain|×|group/); }
});

test('a save made in the middle of a dungeon fight carries on from the same floor', () => {
  const a = inside(6);
  a.enter(); settle(a.W);
  a.W.loadFloor(1);
  a.W.interiorFight('fight');
  for (let f = 0; f < 20; f++) a.w.update(1 / 15, 0);
  assert.ok(a.W.battle, 'saved in mid-fight');
  const saved: E.Game = JSON.parse(JSON.stringify(a.g));
  assert.equal(saved.world!.inside!.floor, 1);
  // (A fight was never part of a save: nothing in it knows of groups, so older saves are the same thing.)
  assert.deepEqual(Object.keys(saved.world!.inside!).sort(), ['entry', 'floor', 'id', 'kind', 'name', 'p', 'region']);
  const b = new World({ getContext: () => fakeCtx } as never, saved, new Proxy({}, { get: () => noop }) as never);
  const B = b as unknown as Record<string, any>;
  assert.equal(B.inside?.floor, 1, 'back on that floor');
  assert.equal(B.battle, null);
  let fights = 0;
  const start = B.startBattle.bind(B);
  B.startBattle = (f: unknown) => { fights++; start(f); };
  assert.ok(b.catchUpInterior(120) > 0, 'time away is played on in there');
  assert.ok(fights > 0, 'and it fights on');
});

test('whole runs: groups cost clearly more health, the dungeon can still be cleared, and XP comes in no faster', () => {
  const g = TODD(), P = E.partyPower(g), seeds = [1, 2, 3, 4];
  const was = stats(seeds.map(k => run(g, P - 1, k, true))), now = stats(seeds.map(k => run(g, P - 1, k)));
  assert.equal(was.size, 1); assert.ok(now.size > 1.5);
  assert.ok(now.hurt > was.hurt * 1.8, `damage ${was.hurt.toFixed(2)} -> ${now.hurt.toFixed(2)}`);
  assert.ok(now.clear >= 0.75, `cleared ${now.clear}`);
  assert.ok(now.xpMin < was.xpMin * 1.15 && now.goldMin < was.goldMin * 1.15, `XP/min ${was.xpMin.toFixed(0)} -> ${now.xpMin.toFixed(0)}, gold/min ${was.goldMin.toFixed(0)} -> ${now.goldMin.toFixed(0)}`);
});
