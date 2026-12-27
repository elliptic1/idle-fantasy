// Todd 2026-12-11: "I don't like the level caps. When I'm in the first area, I can't level up past 18
// ... we're effectively doing the same thing by lessening the experience points you get from killing
// monsters below your level ... I want to remove the actual level cap and just work on making that work."
// There is no hero level cap (it was 12 + 6 x renown, at most 65). The XP level-gap falloff
// (economy.gapShare, measured against the lands' own level) makes a party that stays put plateau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { fightXp } from '../src/combat';
import { hurryRewards } from '../src/hurry';
import { applyQuote, dayIncome, makeQuote, need, packGrant, TIERS, type Tier } from '../src/iap/packs';
import { HINT_EVERY, noXpText, weakFoesHint, WEAK_FOES_HINT, xpHereInfo } from '../src/xphint';
import { grind } from '../tools/plateau';

/** A party of four at `level`, standing in lands of danger `land` (encounters lifted as in play). */
function party(level: number, land: number) {
  const g = E.newGame(0, 7);
  g.heroes.forEach(h => { h.level = level; });
  g.land = land; g.level = E.encounterLevel(land, E.partyPower(g));
  return g;
}

test('no cap: heroes level past the old area cap (18 at renown 1) and past the old hard 65', () => {
  const g = E.newGame(0, 7);
  g.renown = 1;   // before: levelCap 18 ("Max Lv 18")
  assert.equal(E.levelCap(g), E.MAX_HERO_LEVEL);
  assert.ok(E.MAX_HERO_LEVEL >= 999, 'only an engine bound for number safety');
  g.heroes.forEach(h => { h.level = 18; });
  g.heroes[1].level = 65;
  E.earnXp(g, 4 * E.levelCost(65));
  assert.ok(g.heroes[0].level >= 19, 'Lv 18 -> 19 at renown 1');
  assert.equal(g.heroes[1].level, 66, 'Lv 65 -> 66');
  // Stronger monsters keep paying: a party at the old cap in Lv 15-20 lands gets (nearly) full XP.
  const h = party(18, 4);
  assert.ok(E.xpGap(h, h.level) > 0.9, `Lv 18 in danger-4 lands: ${E.xpGap(h, h.level)}`);
  assert.ok(fightXp(h, h.level, [1]) > 0);
  // Simulated: parked in danger-4.5 lands (foes ~Lv 21), the party goes well past 18.
  const top = grind(4.5, 45).at(-1)!;
  assert.ok(top.party > 24, `danger 4.5 for 45 days: Lv ${top.lv.join('/')}`);
});

test('the falloff curve: (1 - gap/14)^3.5 above the foe, full at or below it, zero from 14 levels up', () => {
  assert.equal(E.XP_GAP_ZERO, 14);
  assert.equal(E.XP_GAP_EXP, 3.5);
  const table: [number, number][] = [[-5, 1], [0, 1], [1, 0.7715], [2, 0.5830], [3, 0.4300], [5, 0.2131], [7, 0.0884], [10, 0.0125], [12, 0.0011], [14, 0], [20, 0]];
  for (const [gap, share] of table) assert.ok(Math.abs(E.gapShare(gap) - share) < 1e-3, `${gap} above: ${E.gapShare(gap)} (want ${share})`);
  for (let x = -1; x < 15; x += 0.25) assert.ok(E.gapShare(x + 0.25) <= E.gapShare(x), 'never rises with the gap');
  assert.ok(E.gapShare(13.5) > 0 && E.gapShare(13.5) < 1e-4, 'a trickle, not a cliff');
  for (const s of [0.5, 0.1, 0.05]) assert.ok(Math.abs(E.gapShare(E.gapAt(s)) - s) < 1e-9, 'gapAt inverts it');
});

test('measured against the lands, not the lifted foes: outgrown lands stop paying although their foes grow with the party', () => {
  const g = party(30, 0.5);
  assert.ok(g.level > 1.5, `foes are lifted to the party (encounter ${g.level.toFixed(2)})`);
  assert.ok(Math.abs(E.xpFoeLevel(g, g.level) - 0.5) < 1e-9, 'XP counts them at the lands\' level');
  assert.equal(E.xpGap(g, g.level), 0);
  assert.equal(fightXp(g, g.level, [2, 1, 1], 2), 0, 'not even a Hasted big group pays');
  // Tougher than the lift (a guardian one level up) keeps what it has above it.
  assert.ok(Math.abs(E.xpFoeLevel(g, g.level + 1) - 1.5) < 1e-9);
  // At the frontier nothing is lifted: the encounter level is used as is.
  const f = party(10, 4);
  assert.equal(E.xpFoeLevel(f, f.level), f.level);
  // Old saves (no g.land yet): unchanged behaviour.
  const o = party(30, 0.5); delete o.land;
  assert.equal(E.xpFoeLevel(o, o.level), o.level);
});

test('grinding the home lands for 60 days plateaus near the old cap (~18); the next lands still pay in full', () => {
  const plateaus: number[] = [];
  for (const land of [0, 0.5, 1]) {
    const marks = grind(land, 60);
    const last = marks.at(-1)!, d30 = marks[29];
    plateaus.push(last.party);
    assert.ok(last.party >= 14 && last.party <= 21, `danger ${land}: plateau Lv ${last.lv.join('/')}`);
    assert.ok(last.party - d30.party <= 2, `danger ${land}: flat after a month (${d30.party} -> ${last.party})`);
    assert.ok(last.share < 0.01, `danger ${land}: the lands pay ${(last.share * 100).toFixed(2)}%`);
    // Never past the hard zero of the curve (foe level + 14).
    assert.ok(Math.max(...last.lv) <= Math.ceil(E.foeLevel(land) + E.XP_GAP_ZERO), `danger ${land}`);
    // The next lands (Lv 15-20 foes, danger ~4) pay in full to the plateaued party.
    const next = structuredClone(E.newGame(0, 7));
    next.heroes.forEach((h, i) => { h.level = last.lv[i]; });
    next.land = 4; next.level = E.encounterLevel(4, E.partyPower(next));
    // (2026-12-27: the four level together, so this party ends at 19 where it was 18.5: 77%.)
    assert.ok(E.xpGap(next, next.level) > 0.75, `danger ${land} plateau into danger-4 lands: ${E.xpGap(next, next.level)}`);
  }
  assert.ok(plateaus[0] <= plateaus[1] && plateaus[1] <= plateaus[2], `tougher home lands, higher plateau: ${plateaus}`);
});

test('offline and idle earnings use the same falloff (and so do time skips)', () => {
  const g = party(20, 0.5), fresh = party(5, 0.5);
  assert.equal(E.rates(g).xp, 0, 'the idle rate of outgrown lands');
  assert.equal(E.idleXpPerMin(g), 0);
  assert.equal(E.idleRewards(g, 4 * 3600).xp, 0, 'four hours idle: nothing');
  assert.ok(E.idleRewards(fresh, 4 * 3600).xp > 0, 'a party these lands still teach earns');
  // The real absence path: settle and collect.
  for (const [p, pays] of [[g, false], [fresh, true]] as const) {
    p.stamp = 1e12; p.pending = null;
    const xp0 = p.xpTotal;
    E.settleAbsence(p, 1e12 + 6 * 3600_000);
    E.collect(p);
    assert.equal(p.xpTotal > xp0, pays, `Lv ${p.heroes[0].level}: ${p.xpTotal - xp0} XP away`);
  }
  // Partly outgrown: the absence pays exactly the gapped share of the raw rate.
  const half = party(10, 0.5), r = E.rates(half);
  assert.ok(r.xp > 0 && r.xp < r.xpRaw && Math.abs(r.xp - r.xpRaw * E.xpGap(half, half.level)) < 1e-9);
  // A time skip (applyGrant skipHours) pays idle time the same way.
  const skip = party(20, 0.5);
  assert.equal(E.applyGrant(skip, { skipHours: 4, xpHours: 4 }).xp, 0);
});

test('no back doors in easy lands: finds fade, Hurry stops at the plateau', () => {
  const g = party(20, 0.5);
  assert.equal(E.landShare(g), 0);
  assert.equal(E.xpMinutesHere(g, E.XP_MINUTES.rest), 0, 'resting / praying again, wander finds, town games, errands');
  // Todd 2026-12-15: a landmark in lands the party has far outgrown is no feat; it pays like the monsters there.
  assert.equal(E.xpMinutesHere(g, E.XP_MINUTES.first), 0, 'a first landmark visit in outgrown lands');
  const lv = party(8, 0.5);
  assert.ok(E.xpMinutesHere(lv, E.XP_MINUTES.rest) > 0 && E.xpMinutesHere(lv, E.XP_MINUTES.rest) < E.xpMinutes(lv, E.XP_MINUTES.rest));
  // Plateau here: where the lands pay under 5%.
  const top = E.plateauLevel(g);
  assert.ok(top >= 12 && top <= 18, `home-lands plateau (5% share) Lv ${top}`);
  assert.equal(E.xpToPlateau(g), 0, 'Lv 20 is past it');
  // Gem-paid Hurry (a time skip) gives no XP past the plateau (gold still flows).
  assert.equal(hurryRewards(g, 6 * 3600).xp, 0);
  assert.equal(hurryRewards(party(E.plateauLevel(g), 0.5), 6 * 3600).xp, 0, 'exactly at the plateau: none either');
  assert.ok(hurryRewards(g, 6 * 3600).gold > 0);
  // Below it they still pay, at most up to it.
  const low = party(8, 0.5);
  const room = E.xpToPlateau(low), h = hurryRewards(low, 6 * 3600);
  assert.ok(h.xp > 0 && h.xp <= room);
  assert.ok(packGrant({ game: low }, 3, 'xp').xp > 0);
  // XP banked and spent can never take a parked party past the curve's zero.
  E.earnXp(g, 1e7);
  assert.equal(fightXp(g, g.level, [1]), 0);
});

test('fractional fight XP is kept, so a trickle adds up instead of rounding to 0', () => {
  const g = party(5, 0.5);
  let got = 0;
  for (let k = 0; k < 10; k++) got += E.earnXpFrac(g, 0.25, 'battle');
  assert.equal(got, 2);
  assert.ok(Math.abs((g.xpFrac ?? 0) - 0.5) < 1e-9);
  assert.equal(E.earnXpFrac(g, 0, 'battle'), 0);
});

test('no cap talk: a gentle hint, now and then, where the lands have little left to teach', () => {
  assert.equal(WEAK_FOES_HINT.detail, 'These monsters are too weak to teach you much — head onward!');
  const g = party(20, 0.5), ok = party(5, 4);
  assert.ok(weakFoesHint(g, 100, null), 'first time in outgrown lands');
  assert.ok(!weakFoesHint(g, 100 + HINT_EVERY - 1, 100), 'not every fight');
  assert.ok(weakFoesHint(g, 100 + HINT_EVERY, 100));
  assert.ok(!weakFoesHint(ok, 100, null), 'never where the lands still teach');
  assert.doesNotMatch(noXpText(g), /max|cap/i);
  assert.equal(xpHereInfo(g).short, 'Too easy here · head onward');
  assert.equal(xpHereInfo(ok).short, 'Full XP here');
  assert.doesNotMatch(xpHereInfo(g).hint, /Max Lv/);
});

test('XP packs are sold products: every size grants its full stated XP, at and far above the starter plateau', () => {
  const top = E.plateauLevel(party(20, 0.5));
  for (const lv of [top, top + 5, 40]) {
    for (const t of [0, 1, 2, 3] as Tier[]) {
      for (const lean of ['xp', 'mix', 'gold'] as const) {
        const g = party(lv, 0.5);
        assert.ok(E.landShare(g) < E.PLATEAU_SHARE, 'these lands have (almost) nothing left to teach');
        // The stated size: tier.days x bonus x unit days of income, the pack's XP share of it.
        const day = dayIncome(g), n = need({ game: g });
        const unit = Math.min(2.5, Math.max(1, n.xp / Math.max(1, day.xp) + n.gold / Math.max(1, day.gold)));
        const want = TIERS[t].days * TIERS[t].bonus * unit;
        const q = makeQuote({ game: g }, `p${t}`, t, lean, false, 0);
        const xd = q.xp / day.xp;
        // A gold pack is all gold while the Armory can use it (2026-12-25); XP and mixed packs always carry XP.
        if (lean === 'gold') assert.ok(q.gold > 0 && xd <= want * 1.01, `Lv ${lv} tier ${t} gold: ${q.gold} G`);
        // (A mix is half the XP pack; gold the Armory cannot use is paid as XP, up to the XP pack's worth.)
        else assert.ok(q.xp > 0 && xd > (lean === 'mix' ? 0.47 : 0.98) * want && xd <= want * 1.03, `Lv ${lv} tier ${t} ${lean}: ${q.xp} XP = ${xd.toFixed(2)} of ${want.toFixed(2)} days`);
        if (lean === 'xp') assert.ok(xd > 0.98 * want, `XP pack Lv ${lv} tier ${t}: ${xd.toFixed(2)} of ${want.toFixed(2)} days`);
        // Applied exactly as quoted, and it buys levels past the plateau.
        const xp0 = g.xpTotal, lv0 = g.heroes.map(h => h.level);
        const got = applyQuote(g, q);
        assert.equal(got.xp, q.xp);
        assert.equal(g.xpTotal - xp0, q.xp, 'the full stated XP is earned');
        if (t === 3 && lean === 'xp' && lv === top) assert.ok(g.heroes.some((h, i) => h.level > lv0[i]), `Lv ${lv}: the XP gives levels`);
      }
    }
  }
});
