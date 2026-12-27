// Looking around during a fight (Todd 2026-12-27: "spin the camera in a circle around the fight"; in Peaceful
// View "just be normal looking around ... up at the sky, or backwards behind me").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backed, fightCircle, stageFrom, stageTo, type FightView } from '../src/bigworld/fight-view';
import { fightCam } from '../src/bigworld/fight-ground';
import { LookAround, lookCam } from '../src/bigworld/lookaround';
import { camAt, rowAt, STAGE_CLOSER } from '../src/bigworld/view3d';
import { HERO_LINE } from '../src/foe-group';
import { stageFeet, stagePx, groundAt } from '../src/projection';

const near = (a: number, b: number, e: number, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`);
const FOES = [[90, 182], [48, 182], [132, 182], [70, 152], [110, 152]].map(([x, y]) => ({ x, y, rel: 0 }));
const HEROES = [0, 1, 2, 3].map(i => { const q = HERO_LINE[i]; return { ...stageFeet(q.side, q.fwd), rel: 0 }; });
const ALL = [...FOES, ...HEROES];
const ref = camAt(0, STAGE_CLOSER), ring = fightCircle(ref, ALL), c = ring.c * ref.dp, r = ring.r * ref.dp;
const round = (yaw: number, pitch = 0): FightView => ({ ref, cam: lookCam(backed(ref, c, r, Math.min(1, Math.abs(yaw))), pitch), yaw, c, mini: null });
const pref = fightCam(camAt(0)), mini = { k: pref.heroScale / 1.5, y: rowAt(pref, pref.dp, 0) };
const still = (yaw: number): FightView => ({ ref: pref, cam: pref, yaw, c: -pref.dp, mini });

test('in the fight\'s own view every spot stays where it is, whatever ground it stands on', () => {
  for (const v of [round(0), still(0)]) for (const q of ALL) for (const rel of [-1.5, 0, 1]) {
    const p = stageTo(v, q.x, q.y, rel);
    near(p.x, q.x, 0.05); near(p.y, q.y, 0.3); near(p.k, 1, 0.01);
  }
});

test('the view circles the fight: everyone is on screen from every side', () => {
  for (let a = 60; a <= 300; a += 15) for (const q of ALL) {
    const p = stageTo(round((a > 180 ? a - 360 : a) * Math.PI / 180), q.x, q.y);
    assert.ok(p.x > 8 && p.x < 172 && p.y > 90 && p.y < 270, `${a}°: ${Math.round(p.x)},${Math.round(p.y)}`);
  }
  const back = round(Math.PI);
  assert.ok(stageTo(back, 90, 152).y > stageTo(back, HEROES[0].x, HEROES[0].y).y, 'from behind the foes they are the nearer');
  assert.ok(stageTo(back, 48, 182).x > 90, 'and left is right');
});

test('in Peaceful View the camera turns where it stands: looking away, the fight is out of view', () => {
  const x = (yaw: number, q: { x: number; y: number }) => 90 + (stageTo(still(yaw), q.x, q.y).x - 90) * mini.k;
  for (const deg of [90, 135, 180, -90, -135]) for (const q of ALL) assert.ok(Math.abs(x(deg * Math.PI / 180, q) - 90) > 100, `${deg}°`);
  assert.ok(x(0.2, FOES[0]) < 60, 'a little to the right: the fight slides left');
});

test('a prop\'s place on the stage is found again from any side', () => {
  for (const v of [round(1), round(2.6), round(-2)]) for (const q of ALL) {
    const p = stageTo(v, q.x, q.y), s = stageFrom(v, p.x, p.y)!, g = groundAt(q.x, q.y);
    near(s.side, g.side, 0.05); near(s.fwd, g.fwd, 0.05);
  }
  assert.deepEqual(stagePx(10, 20, null), { x: 10, y: 20 });
});

test('round a fight the view comes down out of the sky gently and stays down', () => {
  const l = new LookAround(), run = (s: number, top?: number) => { for (let t = 0; t < s; t += 1 / 60) l.step(1 / 60, true, top); };
  l.press(); l.drag(0, -100); run(1);
  const up = l.pitch;
  assert.ok(up > 1);
  l.step(1 / 60, true, 0);
  assert.ok(l.pitch > up - 0.1, 'no jump');
  run(1.5, 0);
  near(l.pitch, 0, 0.01);
  l.drag(0, -50); run(0.5, 0);
  near(l.pitch, 0, 0.01);
});
