import test from 'node:test';
import assert from 'node:assert/strict';
import { castleOf, planet, REGION_COUNT } from '../src/bigworld/gen';
import { generateFloor, passable, planInterior, type Floor } from '../src/bigworld/interior';
import { allHome, archeOf, gateSpots, planVisit, regroup, stepMates, type FindEvent } from '../src/bigworld/companions';
import { JOBS } from '../src/jobs/data';

const town = (k: number): Floor => generateFloor(planInterior(500 + k, { id: `t:${k}`, kind: k % 3 ? 'town' : 'port', name: 'T', region: 2 }, 3, k % 10)!, 0, k);
function castle(): Floor | null {
  for (let seed = 1; seed < 60; seed++) for (let id = 0; id < REGION_COUNT; id++) {
    const c = castleOf(seed, id);
    if (c && !c.ruined) return generateFloor(planInterior(seed, { id: `c:${id}`, kind: 'castle', name: 'C', region: id }, 3, 0, c)!, 0);
  }
  return null;
}
const ARCHES = ['fighter', 'mage', 'rogue', 'healer'] as const;

test('jobs map onto town agendas', () => {
  const by = (n: string) => archeOf(JOBS.find(j => j.name === n)!);
  assert.equal(by('Warrior'), 'fighter');
  assert.equal(by('Black Mage'), 'mage');
  assert.equal(by('Thief'), 'rogue');
  assert.equal(by('White Mage'), 'healer');
  for (const j of JOBS) assert.ok(ARCHES.includes(archeOf(j)), j.name);
});

test('a town visit splits the party: three companions with their own seeded agendas, spread out', () => {
  for (let k = 0; k < 12; k++) {
    const f = town(k);
    const a = planVisit(f, 'town', 77 + k, [...ARCHES], 0);
    const b = planVisit(f, 'town', 77 + k, [...ARCHES], 0);
    assert.deepEqual(a, b, 'deterministic per visit seed');
    assert.equal(a.length, 3, 'everyone but the leader');
    assert.deepEqual(a.map(m => m.i), [1, 2, 3]);
    for (const m of a) {
      assert.ok(m.acts.length >= 2, `companion ${m.i} has things to do`);
      for (const act of m.acts) assert.ok(passable(f, act.at.x, act.at.y), 'stands somewhere walkable');
    }
    // First stops are different places (not single file).
    const firsts = new Set(a.map(m => `${m.acts[0].at.x},${m.acts[0].at.y}`));
    assert.equal(firsts.size, 3, 'each heads somewhere different');
    // After a while they really are apart.
    const ev: FindEvent[] = [];
    for (let t = 0; t < 30; t += 0.1) stepMates(f, a, 0.1, ev);
    const cells = new Set(a.map(m => `${Math.round(m.x)},${Math.round(m.y)}`));
    assert.ok(cells.size >= 2, 'spread out over the town');
    assert.ok(ev.length <= 3 * 6, 'finds are occasional');
    const c2 = planVisit(f, 'town', 78 + k, [...ARCHES], 0);
    if (k === 0) assert.notDeepEqual(c2.map(m => m.acts.map(x => x.label)), a.map(m => m.acts.map(x => x.label)).concat(), 'different visits differ');
  }
});

test('job-flavoured first stops: the fighter goes to the armory or shop, the healer to church or a villager', () => {
  let shop = 0, holy = 0, n = 0;
  for (let k = 0; k < 20; k++) {
    const f = town(k);
    const m = planVisit(f, 'town', k * 13, [...ARCHES], 3);   // the healer leads here...
    const m2 = planVisit(f, 'town', k * 13, [...ARCHES], 1);  // ...and here the mage leads
    n++;
    const a = m[0].acts[0], h = m2[2].acts[0];
    if (a.spot !== undefined && ['armory', 'shop'].includes(f.spots![a.spot].kind)) shop++;
    if ((h.spot !== undefined && f.spots![h.spot].kind === 'church') || /^with /.test(h.label)) holy++;
  }
  assert.ok(shop >= n * 0.8, `fighter at the armory or shop ${shop}/${n}`);
  assert.ok(holy >= n * 0.6, `healer at church or helping ${holy}/${n}`);
});

test('leaving: everyone walks back to the gate and waits there together', () => {
  for (const f of [town(1), town(2), town(3), castle()!]) {
    const mates = planVisit(f, f.tier ? 'town' : 'castle', 5, [...ARCHES], 0);
    for (let t = 0; t < 20; t += 0.1) stepMates(f, mates, 0.1);
    regroup(f, mates);
    let t = 0;
    for (; t < 30 && !allHome(mates); t += 0.1) stepMates(f, mates, 0.1);
    assert.ok(allHome(mates), `regrouped in ${t.toFixed(1)}s`);
    const spots = gateSpots(f, 3);
    for (const m of mates) {
      assert.ok(spots.some(s => s.x === m.cell.x && s.y === m.cell.y), 'at a gate spot');
      assert.ok(Math.abs(m.cell.x - f.up.x) + Math.abs(m.cell.y - f.up.y) <= 3, 'next to the gate');
    }
    assert.equal(new Set(mates.map(m => `${m.cell.x},${m.cell.y}`)).size, 3, 'side by side, not stacked');
  }
});

test('castle: companions explore the halls while the leader has the audience', () => {
  const f = castle();
  assert.ok(f, 'found a castle');
  const mates = planVisit(f!, 'castle', 9, [...ARCHES], 0);
  assert.equal(mates.length, 3);
  const t = f!.rooms!.find(r => r.kind === 'throne')!;
  for (const m of mates) assert.ok(m.acts.every(a => !(a.at.x >= t.x && a.at.x < t.x + t.w && a.at.y >= t.y && a.at.y < t.y + t.h)), 'nobody crowds the throne room');
  void planet;
});
