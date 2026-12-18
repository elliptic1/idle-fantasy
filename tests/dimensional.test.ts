import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchor, articulate, monsterRig, surface, type Rig, type Part } from '../src/dimensional/rig';
import { camAt, colAt, pxAt, rowAt } from '../src/bigworld/view3d';
import { JOBS } from '../src/jobs/data';

function parts(r: Rig) {
  const result: Parameters<Part>[] = [];
  articulate(r, (...args) => result.push(args));
  return result;
}

test('3D feet follow the chase projection through zoom, elevation and curve', () => {
  for (const zoom of [-1, 0, 0.5, 1])
    for (const height of [-2, 0, 4]) {
      const cam = camAt(zoom);
      for (const d of [cam.dp - 1, cam.dp, cam.dp + 22]) {
        const feet = anchor(cam, { x: colAt(cam, d, -3), y: rowAt(cam, d, height), d, k: pxAt(cam, d) / 18 });
        assert.ok(Math.abs(feet.y - surface(cam, d, height)) < 1e-6);
        assert.ok(Math.abs(feet.x + 3) < 1e-6);
        assert.equal(feet.z, -d);
        assert.ok(Math.abs(feet.scale - 1 / 18) < 1e-6);
      }
    }
});

test('all jobs have solid side profiles, planted feet, animated limbs and weapons', () => {
  for (let job = 0; job < JOBS.length; job++) {
    const r: Rig = { body: 'hero', height: 36, job };
    const pose = parts(r);
    assert.ok(
      pose.every(([, x, y, z, w, h, d]) => [x, y, z, w, h, d].every(Number.isFinite) && Math.min(w, h, d) > 0),
    );
    assert.ok(pose.some(([, , y, , w, h, d]) => y > 0.6 && Math.min(w, d, h) > 0.4));
    assert.ok(pose.some(([, , y, , , h]) => Math.abs(y - h / 2) < 0.01));
    assert.notDeepEqual(parts({ ...r, stride: 1 }), parts({ ...r, stride: -1 }));
    assert.notDeepEqual(parts({ ...r, swing: 1 }), pose);
  }
});

test('creature rigs distinguish flyers, quadrupeds and tree monsters', () => {
  const body = (archetype: number) => monsterRig({ archetype, size: 2 }, 1).body;
  assert.equal(body(15), 'winged');
  assert.equal(body(3), 'beast');
  assert.equal(body(10), 'tree');
  assert.equal(body(9), 'hero');
});
