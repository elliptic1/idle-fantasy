// Todd 2026-12-24: walking over a tree or bush at night, one shadow became a dark circle over everything;
// the light should come from exactly where the lanterns and staffs are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articulate, clearOfLamps, lampSpot, stageLamp } from '../src/dimensional/rig';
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
