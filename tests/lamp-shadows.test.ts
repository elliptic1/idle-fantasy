// Todd 2026-12-24: walking over a tree or bush at night, one shadow became a dark circle over everything;
// the light should come from exactly where the lanterns and staffs are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articulate, castFrom, clearOfLamps, handOut, LAMP_CAST, lampSpot, stageLamp } from '../src/dimensional/rig';
import { JOBS } from '../src/jobs/data';
import { lightKindOf } from '../src/lights';
import { camAt, colAt, pxAt, rowAt } from '../src/bigworld/view3d';

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} not ${b}`);

test('a carried light shines from its own spot: beside its carrier, at its height, at their depth', () => {
  for (const zoom of [0, 0.5, 1]) {
    const cam = camAt(zoom);
    for (const [lat, d, h] of [[-1, cam.dp + 0.8, 0.7], [1.2, cam.dp - 0.6, 1.6]]) {
      const foot = rowAt(cam, d, 0), at = lampSpot(cam, { x: colAt(cam, d, lat), y: foot - h * pxAt(cam, d), foot, d, kind: 'lantern' });
      near(at.x, lat, 'x'); near(at.z, -d, 'z');
      near(at.y - lampSpot(cam, { x: 90, y: foot, foot, d, kind: 'lantern' }).y, h, 'height');
    }
  }
});

test('with no depth noted it still stands above the ground, never under it', () => {
  const cam = camAt(0);
  for (const foot of [undefined, 210, 260, 300]) assert.ok(lampSpot(cam, { x: 90, y: (foot ?? 330) - 12, foot, kind: 'staff' }).y >= 0.4);
});

test("on a fight's stage a light keeps its place whatever the stage's size on screen", () => {
  const plain = stageLamp({ a: 1, d: 1, e: 0, f: 0 }, { x: 60, y: 200, foot: 214, kind: 'lantern' });
  const small = stageLamp({ a: 0.5, d: 0.5, e: 45, f: 90 }, { x: 75, y: 190, foot: 197, kind: 'lantern' });
  near(small.x, plain.x, 'x'); near(small.y, plain.y, 'y'); near(small.z, plain.z, 'z');
  near(plain.y, 14 / 18, 'height');
});

test('no light is ever inside the tree or bush it lights', () => {
  assert.equal(clearOfLamps(2, 0, 0, []), 2);
  assert.equal(clearOfLamps(2, 0, 0, [{ x: 5, y: 1, z: 0 }]), 2, 'one farther off leaves it whole');
  for (const dist of [1.5, 0.6, 0.1]) {
    const width = clearOfLamps(3, 0, 0, [{ x: 4, y: 1, z: 0 }, { x: 0, y: 1, z: dist }]);
    articulate({ body: 'tree', height: 1, width }, (_, x, _y, z, w, _h, d) =>
      assert.ok(Math.abs(x) + w / 2 < dist && Math.abs(z) + d / 2 < dist, `a part reaches the light ${dist} away`));
  }
});

test('the light turns with the body: the lantern is behind a hero walking right, before one walking left', () => {
  const right = -Math.PI / 2, left = Math.PI / 2;   // yaw, as world.ts passes it
  assert.ok(handOut('lantern', right) < -0.2 && handOut('lantern', left) > 0.2);
  assert.ok(handOut('staff', right) > 0.2 && handOut('staff', left) < -0.2);
  assert.ok(handOut('lantern', Math.PI) > 0 && handOut('lantern', 0) < 0, 'held a little ahead of the body');
});

test('every hero blocks light with a solid body, but nothing it carries stands on its own light', () => {
  JOBS.forEach((_, job) => {
    const lit = lightKindOf(job), at = lit === 'staff' ? [0.55, 0.93, -0.1] : [-0.32, 0.22, -0.1];
    let parts = 0;
    articulate({ body: 'hero', height: 36, job, lit }, (_s, x, y, z, w, h, d) => {
      parts++;
      assert.ok(Math.abs(at[0] - x) > w / 2 || Math.abs(at[1] - y) > h / 2 || Math.abs(at[2] - z) > d / 2, `job ${job}: a part covers its ${lit}`);
    });
    assert.ok(parts > 8);
  });
});

// Todd 2026-12-25: "there's a lot of crazy shadows going on when they're walking": lit from knee height, each
// hero's shadow from each neighbour's lantern ran on to the edge of the light.
test("a light casts from over its carrier's head, so a hero beside it throws a short shadow, not an endless one", () => {
  const cam = camAt(0), d = cam.dp, foot = rowAt(cam, d, 0), tall = 2;
  for (const h of [0.22, 0.93]) {   // a lantern at the knee, a staff's head
    const l = lampSpot(cam, { x: 90, y: foot - h * tall * pxAt(cam, d), foot, d, kind: 'lantern', tall });
    const up = castFrom(l) - lampSpot(cam, { x: 90, y: foot, foot, d, kind: 'lantern' }).y;
    near(up, LAMP_CAST * tall, 'cast height');
    // A neighbour one tile off, hat and all (1.16 of its height, rig.ts): its shadow ends within three tiles of it.
    const top = 1.16 * tall, reach = up / (up - top) - 1;
    assert.ok(up > top && reach < 3, `shadow runs ${reach} tiles`);
  }
  const s = stageLamp({ a: 1, d: 1, e: 0, f: 0 }, { x: 60, y: 210, foot: 214, kind: 'lantern', tall: 3 });
  near(castFrom(s), LAMP_CAST * 3, 'on a stage');
  assert.equal(castFrom({ x: 0, y: 9, z: 0, cast: 4 }), 9, 'never below where it hangs (up on the airship)');
});
