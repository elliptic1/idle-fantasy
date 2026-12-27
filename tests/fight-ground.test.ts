// Foes stand on real ground in a fight on the map (Todd 2026-12-27): never in the sky, on water, over a
// cliff edge or in a parked airship; on open land the rows stay as foe-group.ts lays them out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestYaw, fightCam, onStage, placeFoes, LOW_ROW, type FoeSlot, type Probe } from '../src/bigworld/fight-ground';
import { boxOf, groupSlots } from '../src/foe-group';
import { camAt, horizonRow, rowAt, STAGE_CLOSER } from '../src/bigworld/view3d';

const slots = (...sizes: number[]): FoeSlot[] => groupSlots(sizes)!.map((s, i) => ({ x: s.sx, y: s.sy, size: sizes[i], bulk: 1, fly: false }));
const flat: Probe = () => ({ rel: 0, bad: false });
const mini = (zoom: number) => { const c = fightCam(camAt(zoom)); return { cam: c, mini: { k: c.heroScale / 1.5, y: rowAt(c, c.dp) } }; };
const views = [{ cam: camAt(0, STAGE_CLOSER), mini: null }, { cam: camAt(1, STAGE_CLOSER), mini: null }, mini(-1), mini(-0.5), mini(0), mini(1)];


test('on open land every foe stands on the ground, in its row, in every view', () => {
  for (const v of views) for (const sizes of [[1, 1, 1, 1], [2, 1, 1], [1, 1, 1, 1, 1, 1], [3, 1]]) {
    const ss = slots(...sizes), foes = placeFoes(v.cam, v.mini, ss, flat), sky = horizonRow(v.cam);
    const at = foes.map(f => onStage(v.cam, v.mini, f.lat, f.fwd, 0));
    foes.forEach((f, i) => {
      assert.ok(rowAt(v.cam, v.cam.dp + f.fwd) > sky + 8, `${sizes}: foe ${i} stands below the horizon`);
      assert.ok(f.cost < 100, `foe ${i} has good ground`);
      assert.ok(Math.abs(at[i].x - ss[i].x) < 30 && Math.abs(at[i].y - ss[i].y) < 24, `${sizes}: foe ${i} near its slot ${JSON.stringify([ss[i], at[i]])}`);
      assert.ok(at[i].y <= LOW_ROW + 3);
    });
    for (let a = 0; a < at.length; a++) for (let b = 0; b < a; b++) {
      const A = boxOf(sizes[a], at[a].x, at[a].y, foes[a].k), B = boxOf(sizes[b], at[b].x, at[b].y, foes[b].k);
      const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      assert.ok(ox <= 4 || oy <= 6, `${sizes}: foes ${a} and ${b} clear of each other (${ox}, ${oy})`);
    }
  }
});

test('foes step off water, holes and cliffs to the nearest good ground', () => {
  for (const v of views) for (const [name, probe] of Object.entries<Probe>({
    'a lake on the left': lat => ({ rel: 0, bad: lat < -1 }),
    'a pond in the middle': (lat, fwd) => ({ rel: 0, bad: Math.hypot(lat, fwd - 5) < 1.5 }),
    'a drop on the right': lat => ({ rel: lat > 1 ? -6 : 0, bad: false }),
  })) for (const f of placeFoes(v.cam, v.mini, slots(1, 1, 1), probe)) {
    const g = probe(f.lat, f.fwd, false);
    assert.ok(!g.bad && Math.abs(g.rel) <= 3, `${name}: stands at ${f.lat.toFixed(1)}, ${f.fwd.toFixed(1)}`);
  }
});

test('with nothing to stand on ahead the fight turns to where there is, and otherwise holds still', () => {
  const { cam } = views[0], ss = slots(1, 1, 1);
  assert.equal(bestYaw(cam, null, ss, () => flat), 0);
  // Sea ahead and to the left of a shore running off to the right.
  const shore = (yaw: number): Probe => (lat, fwd) => ({ rel: 0, bad: Math.atan2(lat, fwd) + yaw < 0.35 });
  const yaw = bestYaw(cam, null, ss, shore);
  assert.ok(yaw > 0.3, `turned right (${yaw})`);
  for (const f of placeFoes(cam, null, ss, shore(yaw))) assert.ok(!shore(yaw)(f.lat, f.fwd, false).bad);
});
