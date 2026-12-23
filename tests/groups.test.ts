// Enemy groups (foe-group.ts, combat.ts group math): sizes, layout, balance, turn order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as C from '../src/combat';
import { bulkOf, countByKind, boxOf, layoutGroup, RAIL_X, groupSize, groupSlots, guardianAdds, HERO_LINE_PX, HERO_PX, MAX_GROUP, ROW_Y } from '../src/foe-group';
import { screenOf, STAGE_BOTTOM, STAGE_TOP } from '../src/projection';

/** Every composition the game can roll: 2-6 monsters, a Great leader in groups up to 5, a guardian with 1-2 escorts. */
function compositions() {
  const out: number[][] = [];
  for (let n = 2; n <= MAX_GROUP; n++) {
    out.push(Array(n).fill(1));
    if (n <= 5) out.push([2, ...Array(n - 1).fill(1)]);
  }
  out.push([3, 1], [3, 1, 1]);
  return out;
}

test('groups: every composition lays out on screen with no foe overlapping another or the heroes', () => {
  for (const sizes of compositions()) {
    const slots = groupSlots(sizes);
    assert.ok(slots, `layout for ${sizes}`);
    const boxes = slots.map((s, j) => {
      // The ground spot really projects back to the planned screen spot.
      const p = screenOf(s.side, s.fwd);
      assert.ok(Math.abs(p.x - s.sx) < 0.01 && Math.abs(p.y - s.sy) < 0.01, `slot ${j} of ${sizes} maps back`);
      return boxOf(sizes[j], s.sx, s.sy);
    });
    for (let a = 0; a < boxes.length; a++) {
      const A = boxes[a];
      assert.ok(A.x0 >= 0 && A.x1 <= 180 && A.y0 >= STAGE_TOP - 4, `${sizes}: foe ${a} fully on screen, on the battle stage`);
      for (let b = a + 1; b < boxes.length; b++) {
        const B = boxes[b];
        const overlap = A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1;
        assert.ok(!overlap, `${sizes}: foes ${a} and ${b} overlap`);
      }
      // Heroes (up to 56 px tall at HERO_SCALE with a class change, feet on the low line) stay entirely below every foe.
      for (const [, hy] of HERO_LINE_PX) assert.ok(hy - HERO_PX > A.y1, `${sizes}: foe ${a} clears the heroes' heads and gear`);
      for (const [, hy] of HERO_LINE_PX) assert.ok(hy + 8 <= STAGE_BOTTOM, 'heroes and their HP bars stand on the stage');
    }
  }
  assert.ok(ROW_Y[0] > ROW_Y[1]);
});

test('groups: size scales with region and progress; first fights are single monsters', () => {
  const avg = (region: number, progress: number) => {
    let sum = 0, max = 0, min = 9;
    for (let r = 0; r < 4000; r++) {
      const n = groupSize(region, progress, (Math.imul(r + 1, 2654435761) ^ (r << 7)) >>> 0, false);
      sum += n; max = Math.max(max, n); min = Math.min(min, n);
    }
    return { mean: sum / 4000, max, min };
  };
  assert.equal(groupSize(9, 1, 12345, true), 1, 'a new game starts with single monsters');
  const r0 = avg(0, 0), r0late = avg(0, 0.9), r5 = avg(5, 0.5), r9 = avg(9, 1);
  assert.ok(r0.max <= 2 && r0.min === 1, 'region 0 opens with 1-2 monsters');
  assert.ok(r0late.max <= 3);
  assert.ok(r0.mean < r0late.mean && r0late.mean < r5.mean && r5.mean < r9.mean, 'bigger groups further in');
  assert.ok(r9.max === MAX_GROUP && r9.min >= 3);
  assert.deepEqual([0, 3, 6, 9].map(guardianAdds), [0, 1, 2, 2]);
});

test('groups: HP and rewards grow sub-linearly and stay in step; guardian check unchanged; hits soften', () => {
  const g = E.newGame(0, 7);
  for (const h of g.heroes) h.level = 30;
  const region = 3;
  const single = C.groupHp(g, region, [1])[0];
  assert.equal(single, C.battleHp(g, region, 1), 'a lone monster is exactly as before');
  const one = C.groupReward(g, region, [1]);
  assert.equal(one.xp, E.monsterXp(g, region, 1));
  for (let n = 2; n <= 6; n++) {
    const hp = C.groupHp(g, region, Array(n).fill(1)).reduce((a, b) => a + b, 0);
    const k = hp / single;
    assert.ok(k > 1 && k < n, `group of ${n} is tougher than one monster but less than ${n}`);
    const r = C.groupReward(g, region, Array(n).fill(1));
    assert.ok(Math.abs(r.xp / one.xp - k) / k < 0.05, 'XP per HP unchanged');
    assert.ok(!('gold' in r), 'kills pay no gold (t423u)');
    // A full round of n foes deals less than n times one foe, more than one foe.
    const round = n * C.groupHitScale(n);
    assert.ok(round > 1 && round <= 0.75 * n);
  }
  const boss = C.groupHp(g, region, [3, 1, 1]);
  assert.equal(boss.reduce((a, b) => a + b, 0), C.battleHp(g, region, 3), 'guardian HP budget (10-round check) unchanged with escorts');
  // Overpowered party: no member can be one-shot by a single hero action.
  for (const h of g.heroes) h.level = 200;
  const hps = C.groupHp(g, 0, [1, 1, 1, 1]);
  const sim = C.roundSim(g, hps.reduce((a, b) => a + b, 0), false, E.BOSS_TIME, 4);
  for (let i = 0; i < 4; i++) assert.ok(C.heroActionDamage(g, i, sim, 1, false, 1) < Math.min(...hps));
});

test('groups: every member gets its own turn in speed order', () => {
  const g = E.newGame(0, 5);
  const order = C.turnOrder(g, [0, 5, 9, 2], 2, false, []);
  assert.equal(order.length, 8);
  assert.deepEqual([...order].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(order.indexOf(5) < order.indexOf(6), 'fast archetype (5) acts before slow (9)');
  assert.deepEqual(C.turnOrder(g, 3, 0, false, []).length, 5, 'a lone foe still works');
});

test('the fight pill counts foes by kind, not all as the leader (Todd 2026-12-22)', () => {
  const R = 'Rattlebones', J = 'Star Jelly';
  assert.equal(countByKind([R, J, R, J, 'Dusk Panther']), 'Rattlebones ×2 · Star Jelly ×2 · Dusk Panther');
  assert.equal(countByKind([R, R, R]), 'Rattlebones ×3');
  assert.equal(countByKind([R]), R);
  assert.equal(countByKind(['A', 'B', 'C', 'D', 'D']), 'A · B · 3 more');
  assert.equal(countByKind([]), '');
});

test('treants tower over other monsters, and every group with them still lays out without overlaps (Todd 2026-12-23)', () => {
  assert.ok(bulkOf({ archetype: 10, size: 1 }) >= 1.5);
  assert.equal(bulkOf({ archetype: 5, size: 1 }), 1);
  assert.equal(bulkOf({ archetype: 10, size: 1, body: 'flytrap' }), 1, 'another body plan is not a tree');
  for (const sizes of compositions()) for (let mask = 1; mask < 1 << sizes.length; mask++) {
    const members = sizes.map((size, i) => ({ look: { archetype: mask >> i & 1 ? 10 : 5, size, sapling: undefined as boolean | undefined } }));
    const slots = layoutGroup(members), what = `${sizes} trees ${mask.toString(2)}`;
    assert.ok(slots, what);
    assert.ok(members.some(m => bulkOf(m.look) > 1), `${what}: at least one is full-grown`);
    const boxes = slots.map((s, i) => boxOf(sizes[i], s.sx, s.sy, bulkOf(members[i].look)));
    boxes.forEach((A, a) => {
      if (slots[a].row === 1 && bulkOf(members[a].look) > 1) assert.ok(A.x1 <= RAIL_X + 0.01, `${what}: tree ${a} clear of the tool rail`);
      assert.ok(A.x0 >= -0.01 && A.x1 <= 180.01 && A.y0 >= 80, `${what}: foe ${a} on screen, under the HUD`);
      for (const B of boxes.slice(a + 1)) assert.ok(!(A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1), `${what}: overlap`);
    });
  }
});
