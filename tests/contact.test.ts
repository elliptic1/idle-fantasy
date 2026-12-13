// Todd: "They are allowed to run around enemies to dodge them, but they aren't allowed to run straight
// through them. If they touch, they fight." A straight walk through a foe's spot either routes round
// it with no overlap, or the first overlap starts the fight. Never an overlap without a fight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyRadius, foeBodies, touching, type BodySpec } from '../src/bigworld/contact';
import { HERO_R, inside, pushOut, Sidestep, type Obstacle, type Pt } from '../src/bigworld/sidestep';
import { Drift } from '../src/bigworld/squad';
import { formation } from '../src/bigworld/view3d';

type Outcome = { kind: 'dodged' } | { kind: 'fight'; at: number };

/**
 * The party walks straight along `ang` through a foe standing `ahead` tiles on, `off` tiles across,
 * running the world's rule every frame (world.ts): heroes step round the bodies (soft obstacles), then
 * any hero touching a body starts the fight. `overlapWithoutFight` counts frames where a hero's feet
 * overlap a body (checked independently of touching()) and no fight started.
 */
function walkThrough(members: BodySpec[], ang: number, off: number, ahead = 8, seed = 3) {
  const fx = Math.cos(ang), fy = Math.sin(ang), rx = -fy, ry = fx, dt = 1 / 60, speed = 2.25;
  const bodies = foeBodies(fx * ahead + rx * off, fy * ahead + ry * off, fx, fy, rx, ry, members);
  const sd = new Sidestep(), drift = new Drift(seed), spots: { lat: number; fwd: number }[] = [];
  const base: Pt[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 })), at: Pt[] = [];
  let outcome: Outcome = { kind: 'dodged' }, overlapWithoutFight = 0, closest = Infinity;
  for (let f = 0; f < Math.round((ahead + 8) / speed / dt); f++) {
    const t = f * dt, cx = fx * speed * t, cy = fy * speed * t;
    formation(t, 1, 0, spots);
    drift.apply(spots, dt, true, 1);
    for (let i = 0; i < 4; i++) { base[i].x = cx + fx * spots[i].fwd + rx * spots[i].lat; base[i].y = cy + fy * spots[i].fwd + ry * spots[i].lat; }
    sd.step(base, fx, fy, rx, ry, bodies, dt, at);
    const fight = touching(at, bodies);
    let overlap = false;
    for (const p of at) for (const q of bodies) {
      const gap = Math.hypot(p.x - q.x, p.y - q.y) - q.r - HERO_R;
      closest = Math.min(closest, gap);
      if (gap < 0) overlap = true;
    }
    if (overlap && !fight) overlapWithoutFight++;
    if (fight) { outcome = { kind: 'fight', at: f }; break; }
  }
  return { outcome, overlapWithoutFight, closest };
}

const LONE: BodySpec[] = [{ side: 0, fwd: 0, size: 1 }];
const GREAT: BodySpec[] = [{ side: 0, fwd: 0, size: 2 }];
const PACK: BodySpec[] = [{ side: -1, fwd: 0, size: 1 }, { side: 0, fwd: 0.4, size: 1 }, { side: 1, fwd: 0, size: 1 }, { side: 0, fwd: 1, size: 2 }];

test('Contact: a straight walk through a foe never overlaps it without a fight (lone, great, groups; every line)', () => {
  let fights = 0, dodges = 0;
  for (const members of [LONE, GREAT, PACK]) for (const ang of [0, 0.5, 1.9]) for (const off of [-2, -1.2, -0.6, 0, 0.3, 0.9, 1.6, 2.4]) {
    const r = walkThrough(members, ang, off);
    assert.equal(r.overlapWithoutFight, 0, `${members.length} foe(s), off ${off}: overlapped without a fight`);
    if (r.outcome.kind === 'fight') fights++; else { dodges++; assert.ok(r.closest >= 0, 'a dodge never touches'); }
  }
  // Both happen: small foes off the line are dodged; a whole group across the line is walked into.
  assert.ok(dodges > 0 && fights > 0, `dodges ${dodges}, fights ${fights}`);
});

test('Contact: a lone small foe a little off the line is dodged (stepped round, no fight)', () => {
  for (const off of [-1.2, 1.2, 2.4]) for (const ang of [0, 0.5]) {
    const r = walkThrough(LONE, ang, off);
    assert.equal(r.outcome.kind, 'dodged', `foe at off ${off}, ang ${ang}: walked into it`);
    assert.ok(r.closest >= 0);
  }
});

test('Contact: a big group right across the line is walked into and the fight starts at first touch', () => {
  const r = walkThrough(PACK, 0, 0);
  assert.equal(r.outcome.kind, 'fight');
  assert.equal(r.overlapWithoutFight, 0);
});

test('Contact: foes are soft (never pushed out of: overlap stays a fight), trunks and rocks stay hard', () => {
  const body: Obstacle = { x: 0, y: 0, r: bodyRadius(1), soft: true };
  const p = { x: 0.1, y: 0 };
  pushOut(p, [body], 0, 1, 1);
  assert.deepEqual(p, { x: 0.1, y: 0 }, 'a foe never shoves a hero out of contact');
  assert.equal(inside(p, [body]), false, 'nor counts as solid ground to step out of');
  assert.ok(touching([p], [body]), 'the overlap is a touch');
  const trunk: Obstacle = { x: 0, y: 0, r: 0.3 };
  const q = { x: 0.1, y: 0 };
  pushOut(q, [trunk], 0, 1, 1);
  assert.ok(Math.hypot(q.x, q.y) >= 0.3 + HERO_R - 1e-6, 'a trunk still pushes out');
});

test('Contact: group bodies sit where the map draws them, sized by the monster', () => {
  const b = foeBodies(10, 5, 0, 1, 1, 0, PACK);
  assert.equal(b.length, 4);
  assert.ok(b[0].x < b[1].x && b[1].x < b[2].x, 'left to right across the picture');
  assert.ok(b[3].y > b[0].y, 'the back row further on');
  assert.ok(b[3].r > b[0].r, 'a Great one is bigger');
  assert.ok(b.every(q => q.soft));
});
