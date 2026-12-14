// The crew's stations afloat (bigworld/deck.ts, Todd 2026-12-14): each hero gets one station from their
// class, the same one every time, and every party fills all four.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crewRoles, ROLES } from '../src/bigworld/deck';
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
