// The crew's stations afloat (bigworld/deck.ts, Todd 2026-12-14): each hero gets one station from their
// class, the same one every time, and every party fills all four.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crewRoles, crewSpots, ROLES, type DeckScene } from '../src/bigworld/deck';
import { JOB_IDS } from '../src/jobs/data';

const job = (id: string) => JOB_IDS.indexOf(id as typeof JOB_IDS[number]);

test('crew roles: by class (the paladin steers, the warrior hauls, the ranger trims, the black mage navigates)', () => {
  assert.deepEqual(crewRoles([job('paladin'), job('warrior'), job('ranger'), job('blackmage')]), ['helm', 'ropes', 'sails', 'nav']);
  assert.deepEqual(crewRoles([job('whitemage'), job('thief'), job('knight'), job('monk')]), ['nav', 'sails', 'helm', 'ropes']);
});

test('crew roles: every party fills all four stations, and the same party always gets the same ones', () => {
  for (let k = 0; k < 400; k++) {
    const jobs = [0, 1, 2, 3].map(i => (k * 7 + i * (k % 5 + 3)) % JOB_IDS.length);
    const r = crewRoles(jobs);
    assert.deepEqual([...r].sort(), [...ROLES].sort(), `party ${jobs}`);
    assert.deepEqual(crewRoles(jobs), r);
  }
  assert.deepEqual(crewRoles([0, 0, 0, 0]), crewRoles([0, 0, 0, 0]));
});

test('airship stations turn with the bow through a full circle and stay distinct', () => {
  const scene: DeckScene = {
    g: {} as DeckScene['g'], kind: 'airship', roles: ROLES, yaw: 0, turn: 0, lee: 1,
    clock: 0, moving: true, night: false, aboard: 1,
  };
  const stern = crewSpots(scene, []);
  for (let i = 0; i < 72; i++) {
    scene.yaw = i * Math.PI / 36;
    const seats = crewSpots(scene, []);
    assert.equal(seats.length, 4);
    for (const [j, a] of seats.entries()) {
      for (const b of seats.slice(j + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 15);
    }
    if (i === 18) assert.ok(seats[3].x > seats[0].x);
    if (i === 36) assert.ok(seats[3].y > seats[0].y);
    if (i === 54) assert.ok(seats[3].x < seats[0].x);
  }
  assert.ok(stern[3].y < stern[0].y);
});
