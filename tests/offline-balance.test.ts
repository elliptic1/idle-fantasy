import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLedgerSink } from '../src/analytics/ledger';
import * as E from '../src/economy';
import { freshWorld } from '../src/bigworld/migrate';
import { angle, bearingTo, RADIUS, walk } from '../src/bigworld/sphere';
import { danger, levelOf, planet } from '../src/bigworld/gen';
import { placeThreat } from '../src/bigworld/atlas';
import { storyRoute, straightRoute } from '../src/bigworld/story-route';
import { landGapOf } from '../src/bigworld/level-gap';

function road() {
  const g = E.newGame(0, 7), w = g.world = freshWorld(7);
  const p = straightRoute(7)[7].site, home = planet(7).spawn;
  w.p = walk(p.p, bearingTo(p.p, home), 65000).p;
  w.dest = { id: p.id, name: p.name, p: p.p, story: true, hold: true };
  g.land = g.level = danger(7, w.p, home);
  g.renown = 8;
  // (Lv 46: at 47 a single long absence can stall on the way, power being a hair under those lands.)
  g.heroes.forEach(h => h.level = 46);
  g.gear.forEach(r => { r.level = 28; r.tier = 6; });
  return { g, w, p, land: danger(7, p.p, home) };
}

function spend(g: E.Game) {
  E.collect(g);
  for (const i of E.stashed(g)) E.equipFound(g, i);
  E.buyTiers(g);
  E.upgradeBest(g);
}

test('offline destination stays Fair after a long absence or repeated check-ins and spending', () => {
  for (const hours of [[96], Array(16).fill(6)]) {
    const { g, w, p, land } = road();
    const before = E.partyPower(g);
    for (const h of hours) {
      E.settleAbsence(g, g.stamp + h * 3600000);
      spend(g);
    }
    assert.ok(angle(w.p, p.p) * RADIUS < 100, 'waiting on the final approach');
    assert.ok(g.xpTotal > 0 && g.goldTotal > 0 && E.partyPower(g) >= before);
    // Even shares: all four stop just short of the level that would make the destination easy.
    assert.ok(g.heroes.every(h => h.level > 46 || h.xp! > 0), 'the absence still counts toward a level');
    assert.equal(placeThreat(land, E.partyPower(g)).label, 'Fair');
    assert.ok(landGapOf(g, land) < 0);
  }
});

test('a set destination counts unclaimed rewards, savings and equipment without taking them away', () => {
  const { g, land } = road();
  for (const h of g.heroes) h.xp = E.levelCost(46) / 2;
  g.gold = 500;
  let care = 0;
  setLedgerSink((currency, delta, tag) => {
    if (currency === 'gold' && !['gear_upgrade', 'armory'].includes(tag)) care -= delta;
  });
  let first;
  try {
    E.settleAbsence(g, 2 * 3600000);
    first = structuredClone(g.pending!);
    for (const hour of [4, 12, 24]) E.settleAbsence(g, hour * 3600000);
  } finally { setLedgerSink(null); }
  assert.ok(g.pending!.xp >= first.xp && g.pending!.gold >= first.gold);
  assert.deepEqual(g.pending!.loot.slice(0, first.loot.length), first.loot);
  assert.ok(g.heroes.every(h => h.level === 46 && h.xp === E.levelCost(46) / 2));
  assert.equal(g.gold, 500 - care);
  spend(g);
  assert.ok(landGapOf(g, land) < 0);
  assert.equal(placeThreat(land, E.partyPower(g)).label, 'Fair');
});

test('the opening town still pays, without raising an already stronger starting rating', () => {
  const g = E.newGame(0, 7), w = g.world = freshWorld(7);
  const p = storyRoute(7)[0].site;
  w.dest = { id: p.id, name: p.name, p: p.p };
  const start = levelOf(E.partyPower(g));
  E.settleAbsence(g, 86400000);
  assert.ok(g.pending!.xp > 0 && g.pending!.gold > 0);
  spend(g);
  assert.equal(levelOf(E.partyPower(g)), start);
});
