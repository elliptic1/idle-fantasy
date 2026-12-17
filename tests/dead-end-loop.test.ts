// Todd 2026-12-17: "They are walking in circles around the same spot again" (on a coast, the ship in sight,
// a destination far off). Two causes, found with tools/circle-hunt.ts (seed 6, the ship, a town on another
// landmass): planSea looked only at the 60 harbours nearest the party, all on an inland sea, so it found
// no voyage and the party walked; and the long route (480 tiles across) led from A to an exit at B, from
// B (the way on shut) back to A, and so on, ~100 s a lap. Now planSea looks further, a long route that only
// leads back marks the last one's end a dead end (world.ts noteDeadEnd), and a walk across the water that
// gets no nearer climbs the sea ladder (acrossOnFoot).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshWorld } from '../src/bigworld/migrate';
import { placesOf } from '../src/bigworld/places';
import { homeHarbour, landOf, planSea } from '../src/bigworld/ports';
import { AVOID_R, LongRoute } from '../src/bigworld/route';
import { Tile } from '../src/bigworld/gen';
import { angle, RADIUS, tangent, walk } from '../src/bigworld/sphere';

test('planSea: a great landmass whose nearest docks are on an inland sea still sails (seed 6, to Mossstead)', () => {
  const seed = 6, from = freshWorld(seed).p, to = placesOf(seed).find(q => q.name === 'Mossstead')!;
  assert.ok(to, 'the fixture town exists (generation changed: pick another)');
  assert.notEqual(landOf(seed, from), landOf(seed, to.p), 'across the water');
  const plan = planSea(seed, from, to.p, homeHarbour(seed, from));
  assert.ok(plan.sail, `a voyage (was: ${'why' in plan ? plan.why : ''})`);
});

test('LongRoute: a dead end to avoid is kept AVOID_R tiles off; none given, the route goes straight through', () => {
  const from = freshWorld(1).p, f = tangent(from, [0, 0, 1]);
  const goal = walk(from, f, 150).p, mid = walk(from, f, 75).p;
  const run = (avoid: typeof mid[]) => {
    const L = new LongRoute(1, () => Tile.Ground, () => false, null);
    L.request(from, goal, 0, true, avoid);
    for (let k = 0; k < 1000 && !L.step(50); k++);
    return Math.min(...L.path.map(p => angle(p, mid) * RADIUS));
  };
  assert.ok(run([]) < 6, 'straight through');
  assert.ok(run([mid]) > AVOID_R - 6, 'round the dead end');
});
