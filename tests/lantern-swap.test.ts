// Todd (2026-12-22): "At night they are walking with their lanterns, when they get into a fight they
// should put them down on the ground and get their shields out. I want to see them put the lanterns down
// and put on the shields."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { JOB_INDEX } from '../src/jobs/data';
import { setPartyLights } from '../src/lights';
import * as P from '../src/party';

const DT = 1 / 60;
let clock = 0;
const g = E.newGame(0, 4242);
[JOB_INDEX.warrior, JOB_INDEX.thief, JOB_INDEX.whitemage, JOB_INDEX.warrior].forEach((j, i) => { g.heroes[i].job = j; });
const up = [false, false, false, false];
const fight = (): any => ({ elapsed: 0, hp: 100, max: 100, done: 0, foe: { boss: false, look: { size: 1, seed: 1 } },
  foes: [{ look: { size: 1, seed: 1, hue: 0 }, hp: 90, max: 100, side: 0, fwd: 1.95 }] });
const run = (b: any, s: number) => { for (let t = 0; t < s; t += DT) { clock += DT; P.partyFrame(clock, g, b); if (b) P.stepTurns(b, DT, () => {}); } };
const at = () => [0, 1, 2, 3].map(i => P.lanternState(i).at);

test('night: the lanterns go down before the first turn and come up again after the win', () => {
  P.setHeroStates(up, up, [1, 1, 1, 1]); setPartyLights(1, false);
  run(null, 0.1);
  assert.deepEqual(at(), ['hand', 'hand', null, 'hand']);   // the mage's staff is its light
  const b = fight();
  run(b, 0.3);
  assert.deepEqual(at(), ['hand', 'hand', null, 'hand'], 'seen carrying them as the fight opens');
  run(b, P.lanternDownTime() - 0.3 + DT * 2);
  assert.deepEqual(at(), ['ground', 'ground', null, 'ground']);
  assert.equal(P.lanternState(0).k, 1, 'the shield is on the arm by the first turn');
  b.done = 1;
  run(b, P.lanternUpTime() + DT * 2);
  assert.deepEqual(at(), ['hand', 'hand', null, 'hand']);
  assert.equal(P.lanternState(0).k, 0);
});

test('the lantern stands still while its hero runs to the foe', () => {
  const b = fight();
  run(b, 3);
  const home = P.partyHome(1);
  P.queueTurn(b, 1, 10, false, null, null, 0);
  run(b, 0.4);
  assert.ok(P.stepInfo(1).k > 0.9, 'out at the foe');
  assert.deepEqual(P.partyHome(1), home);
  assert.equal(P.lanternState(1).at, 'ground');
});

test('a hero knocked out leaves its lantern on the ground; running away brings them all along', () => {
  const b = fight();
  run(b, 3);
  P.setHeroStates([true, false, false, false], up, [0, 1, 1, 1]);
  b.done = 1; run(b, 1);
  assert.deepEqual(at(), ['ground', 'hand', null, 'hand']);
  run(null, 0.05);
  assert.deepEqual(at(), ['hand', 'hand', null, 'hand']);
  P.setHeroStates(up, up, [1, 1, 1, 1]);
});

test('by day there is no lantern and the shield is on the arm from the start', () => {
  setPartyLights(0, false);
  run(fight(), 0.05);
  assert.deepEqual(at(), [null, null, null, null]);
  assert.equal(P.lanternState(0).k, 1);
});
