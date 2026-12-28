// Paid time is never worth less than free time (Todd 2026-12-28): an hour of Hurry, or a day in an XP pack, pays at least
// the XP that simply being away as long would, and exactly what its quote says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { danger, planet } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { freshWorld } from '../src/bigworld/migrate';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { earnGems } from '../src/gems';
import { EXPLORE_GO, newExplore } from '../src/bigworld/exploremode';
import { applyHurry, hurryConfirmText, hurryEta, hurryQuotes, hurryRewards, type HurryQuote } from '../src/hurry';
import { applyQuote, dayIncome, makeQuote, packGrant } from '../src/iap/packs';

const saves = (JSON.parse(readFileSync(new URL('./fixtures/saves-old-gear.json', import.meta.url), 'utf8')) as { day: number; save: E.Game }[])
  .map(({ day, save }) => {
    const g = E.readSave(JSON.stringify(save), save.stamp);
    g.pending = null;
    return { day, g };
  });
const NOW = 1e12;
const free = (base: E.Game, hours: number) => {
  const g = structuredClone(base);
  g.stamp = NOW;
  E.settleAbsence(g, NOW + hours * 3600_000);
  return g.pending?.xp ?? 0;
};

/** The save out in the world, in lands about as hard as the ones it was in, about to walk to an easier and to a harder place. */
function journeys(base: E.Game) {
  const seed = base.seed, home = planet(seed).spawn, P = E.partyPower(base), hard = (p: readonly number[]) => danger(seed, p as never, home);
  const all = placesOf(seed).filter(q => ['town', 'port', 'ruins', 'castle'].includes(q.kind)).map(q => ({ q, d: hard(q.p) }));
  const from = all.reduce((m, x) => Math.abs(x.d - (base.land! - 0.4)) < Math.abs(m.d - (base.land! - 0.4)) ? x : m);
  const near = all.filter(x => { const t = angle(x.q.p, from.q.p) * RADIUS; return t > 8000 && t < 160_000 && x.d < P + 0.4; }).sort((a, b) => a.d - b.d);
  return [near[near.length >> 1], near[near.length - 1]].map(({ q }) => {
    const g = structuredClone(base);
    g.world = freshWorld(seed); g.world.p = from.q.p; g.land = from.d; g.level = E.encounterLevel(from.d, P);
    g.world.dest = { id: q.id, name: q.name, p: q.p };
    return g;
  });
}

test('an hour of Hurry pays at least the XP of an hour away on the same walk', () => {
  let paying = 0;
  for (const { day, g: base } of saves) for (const g of journeys(base)) {
    const eta = hurryEta(g);
    for (const h of [1, 4, 8, 24]) {
      if (h * 3600 > eta) continue;
      const paid = hurryRewards(g, h * 3600, eta).xp, wait = free(g, h);
      if (wait > 0) paying++;
      // (2%: the skip judges the lands on the straight way there, the walk goes round things.)
      assert.ok(paid >= 0.98 * wait - 1, `day ${day}, ${h} h to ${g.world!.dest!.name}: ${paid} XP paid, ${wait} free`);
    }
  }
  assert.ok(paying >= 8, `only ${paying} walks pay anything`);
});

test('Hurry on the way to an area to explore pays at least the XP of the same time away too', () => {
  let long = 0;
  for (const { day, g: base } of saves) for (const g of journeys(base)) {
    const d = g.world!.dest!;
    g.world!.explore = newExplore(d.p, d.name, 0);
    g.world!.dest = { id: EXPLORE_GO, name: d.name, p: d.p };
    const eta = hurryEta(g);
    for (const h of [1, 8, 20]) {
      if (h * 3600 > eta) continue;
      const paid = hurryRewards(g, h * 3600, eta).xp, wait = free(g, h);
      if (h >= 8 && wait > 1000) long++;
      assert.ok(paid >= 0.98 * wait - 1, `day ${day}, ${h} h: ${paid} XP paid, ${wait} free`);
    }
  }
  assert.ok(long > 0, 'some long trips pay');
});

test('the confirm text leaves out gold there is none of', () => {
  const q = { label: 'Skip 1 h', gems: 12, kind: 'skip', secs: 3600, destId: 'x', dest: 'X', eta: 7200, xp: 500, gold: 0, chests: 0 } as never as HurryQuote;
  assert.equal(hurryConfirmText(q, String, String).gain, 'On the way: +500 XP.');
  assert.equal(hurryConfirmText({ ...q, gold: 9, chests: 1 }, String, String).gain, 'On the way: +500 XP and +9 gold (1 chest).');
});

test('Hurry pays exactly the XP its quote shows', () => {
  let done = 0;
  for (const { g: base } of saves) for (const g of journeys(base)) for (const q of hurryQuotes(g)) {
    const c = structuredClone(g);
    earnGems(c, 1000);
    const xp = c.xpTotal, r = applyHurry(c, q, NOW);
    if (!r.ok) continue;
    assert.equal(c.xpTotal - xp, q.xp);
    if (q.xp > 0) done++;
  }
  assert.ok(done > 0);
});

test('the day an XP pack is sized by is worth at least a real day away, and the pack pays exactly what it shows', () => {
  for (const { day, g: base } of saves) {
    for (const g of [base, ...journeys(base).map(x => { delete x.world!.dest; return x; })]) {
      // A pack's day is a day away and a 30-minute session: the away part alone covers the free day.
      const session = E.rates(g).xpRaw * 1800 * E.LIVE_XP_MULT, away = dayIncome(g).xp - session, wait = free(g, 23.5);
      assert.ok(away >= wait - 1, `day ${day}: ${Math.round(away)} XP in a pack's day away, ${wait} free`);
      assert.ok(packGrant({ game: g }, 0, 'xp').xp >= 0.49 * dayIncome(g).xp, 'the smallest pack is half a day or more');
      const q = makeQuote({ game: g }, 'xp-test', 0, 'xp', false, NOW), c = structuredClone(g), xp = c.xpTotal;
      applyQuote(c, q);
      assert.equal(c.xpTotal - xp, q.xp);
    }
  }
});
