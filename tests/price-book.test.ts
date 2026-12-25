// One price book (Todd 2026-12-25: "the price of the gems ... how much time those gems can save you versus how
// much we're charging"). Everything sold for money or gems is hours of the party's income, so the offers can be
// compared, and these rules keep them in step: a bigger pack is never a worse deal per dollar, the same dollar
// a gold pack is never less gold than its price buys as gems, and a bundle never beats a single pack at its own game.
// tools/gem-value.ts prints the whole table; docs/purple-gems.md "What a dollar buys" explains it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/gems';
import { GEM_PRODUCTS, PRODUCTS, productById } from '../src/iap/catalog';
import * as E from '../src/economy';
import { bestPackFor, GOLD_HOURS, goldOffer, makeQuote, packContext, TIERS } from '../src/iap/packs';
import { simulate } from '../tools/progress';

const usd = (p: { placeholderUsd: string }) => Number(p.placeholderUsd.replace('$', ''));
const { saves } = simulate(7, 7, [1, 7]);
const save = (d: number) => { const g = structuredClone(saves.get(d)!); g.gold = 0; return g; };
const quotesOf = (g: E.Game) => {
  const ctx = packContext({ game: g });
  return (name: string) => { const p = PRODUCTS.find(x => x.name === name)!; return { ...makeQuote({ game: g }, p.id, p.pack.tier, p.pack.lean, false, 0, ctx), usd: usd(p), bundle: p.kind !== 'pack' }; };
};
const quotes = (d: number) => quotesOf(save(d));
/** A party whose Armory is full: every row at its tier and level cap. */
const capped = (d: number) => { const g = save(d); g.gear.forEach((r, i) => { r.tier = Math.max(r.tier, Math.min(E.MAX_TIER, E.tierCap(g.level))); r.level = E.rowCap(g, i); }); return g; };
/** Hours of gold a gem buys at the best gem -> gold offer. */
const hoursPerGem = Math.max(...G.GOLD_OFFERS.map(o => o.hours / o.gems));

test('gem packs: the six sizes Clash of Clans sells; a bigger pack is never fewer gems per dollar, and the small one is no trap', () => {
  assert.deepEqual(GEM_PRODUCTS.map(p => [p.gems, usd(p)]), [[80, 0.99], [500, 4.99], [1200, 9.99], [2500, 19.99], [6500, 49.99], [14000, 99.99]]);
  const rate = GEM_PRODUCTS.map(p => p.gems / usd(p));
  for (let i = 1; i < rate.length; i++) assert.ok(rate[i] > rate[i - 1], `${GEM_PRODUCTS[i].name}: ${rate[i].toFixed(1)} gems a dollar vs ${rate[i - 1].toFixed(1)}`);
  assert.ok(rate.at(-1)! / rate[0] < 2, 'the biggest pack is under twice the small one per dollar (the small one must not be a trap)');
});

test('packs: per dollar, a bigger XP or gold pack is never a worse deal than a smaller one', () => {
  for (const d of [1, 7]) {
    const q = quotes(d);
    for (const [names, key] of [[['Gold Sack', 'Gold Chest', 'Gold Vault'], 'gold'], [['XP Scroll', 'XP Tome', 'XP Grimoire'], 'xp']] as const) {
      const per = names.map(n => q(n)[key] / q(n).usd);
      for (let i = 1; i < per.length; i++) assert.ok(per[i] >= per[i - 1], `day ${d} ${names[i]}: ${per[i].toFixed(0)} ${key} a dollar vs ${names[i - 1]} ${per[i - 1].toFixed(0)}`);
      // ... and not so much better that the small pack is a bad buy (under 1.6x).
      assert.ok(per[2] < 1.6 * per[0], `day ${d} ${names[2]} vs ${names[0]}: ${(per[2] / per[0]).toFixed(2)}x a dollar`);
    }
  }
  // The same holds for the sizes themselves (whatever the party).
  const price = [0.99, 2.99, 4.99];
  for (let t = 1; t < 3; t++) {
    assert.ok(TIERS[t].days * TIERS[t].bonus / price[t] > TIERS[t - 1].days * TIERS[t - 1].bonus / price[t - 1], `XP tier ${t}`);
    assert.ok(GOLD_HOURS[t] / price[t] > GOLD_HOURS[t - 1] / price[t - 1], `gold tier ${t}`);
  }
});

test('gold: a gold pack is never less gold than its price buys as Purple Gems, and not much more', () => {
  const [, four] = G.GOLD_OFFERS;
  for (const d of [1, 7]) {
    const g = save(d), q = quotesOf(g), perGem = goldOffer({ game: g }, four).gold / four.gems;
    for (const [name, t] of [['Gold Sack', 0], ['Gold Chest', 1], ['Gold Vault', 2]] as const) {
      const price = q(name).usd;
      // The gems that money buys: the biggest gem pack it covers, at that pack's rate, spent on the best gold offer.
      const pack = GEM_PRODUCTS.filter(p => usd(p) <= price).at(-1)!;
      const viaGems = pack.gems / usd(pack) * price * perGem;
      assert.ok(q(name).gold >= viaGems * 0.99, `day ${d} ${name}: ${q(name).gold} gold vs ${viaGems.toFixed(0)} through a ${pack.name}`);
      assert.ok(q(name).gold <= viaGems * 1.15, `day ${d} ${name}: ${q(name).gold} gold is within 15% of ${viaGems.toFixed(0)} through gems`);
      assert.ok(Math.abs(q(name).gold / (goldOffer({ game: g }, four).gold / four.hours) - GOLD_HOURS[t]) < 0.02 * GOLD_HOURS[t], `day ${d} ${name} is ${GOLD_HOURS[t]} of the offers' hours`);
    }
  }
  // The gem packs from $9.99 up have no gold pack their size: each beats the Gold Vault's rate (the bulk buyer
  // buys gems), the biggest by under 40%.
  const vault = GOLD_HOURS[2] / 4.99;
  for (const p of GEM_PRODUCTS.filter(x => usd(x) > 4.99)) assert.ok(p.gems / usd(p) * hoursPerGem > vault && p.gems / usd(p) * hoursPerGem < 1.4 * vault, p.name);
});

test('gold at the caps: what the Armory cannot use is paid as XP, never more than the XP pack of that price', () => {
  for (const d of [1, 7]) {
    const q = quotesOf(capped(d));
    for (const [goldPack, xpPack] of [['Gold Sack', 'XP Scroll'], ['Gold Chest', 'XP Tome'], ['Gold Vault', 'XP Grimoire']] as const) {
      assert.equal(q(goldPack).gold, 0);
      assert.ok(q(goldPack).xp > 0.95 * q(xpPack).xp && q(goldPack).xp <= q(xpPack).xp, `day ${d} ${goldPack}: ${q(goldPack).xp} XP vs ${xpPack} ${q(xpPack).xp}`);
    }
    // A bigger pack is never less of either than the one below it, capped or not.
    for (const q2 of [q, quotes(d), quotesOf(E.newGame(0, 7))]) for (const names of [['Gold Sack', 'Gold Chest', 'Gold Vault'], ['XP Scroll', 'XP Tome', 'XP Grimoire']]) {
      for (let i = 1; i < 3; i++) assert.ok(q2(names[i]).xp >= q2(names[i - 1]).xp && q2(names[i]).gold >= q2(names[i - 1]).gold, `${names[i]} vs ${names[i - 1]}`);
    }
  }
});

test('bundles: the Hero Pack is one pack\'s worth and never beats the Tome for XP or the Chest for gold; the Starter Bundle is 2.5x its price or more', () => {
  for (const d of [1, 7]) {
    const q = quotes(d);
    const singles = (b: { xp: number; gold: number }, xpPack: string, goldPack: string) => b.xp / (q(xpPack).xp / q(xpPack).usd) + b.gold / (q(goldPack).gold / q(goldPack).usd);
    const hero = singles(q('Hero Pack'), 'XP Tome', 'Gold Chest'), starter = singles(q('Starter Bundle'), 'XP Grimoire', 'Gold Vault');
    assert.ok(hero >= 0.95 * 2.99 && hero <= 1.05 * 2.99, `day ${d}: the Hero Pack is $${hero.toFixed(2)} of single packs (plus its gear item)`);
    assert.ok(starter >= 2.5 * 4.99 && starter <= 6 * 4.99, `day ${d}: the Starter Bundle is $${starter.toFixed(2)} of single packs`);
    // The same $2.99, with room in the Armory, with none, and in between: the single packs win their own side.
    const part = save(d);
    part.gold = Math.max(0, packContext({ game: part }).cap.gold - 2 * q('Gold Sack').gold / 4);   // room for about two hours of gold
    for (const x of [q, quotesOf(capped(d)), quotesOf(part)]) {
      assert.ok(x('Hero Pack').xp <= x('XP Tome').xp, `day ${d}: Hero ${x('Hero Pack').xp} XP vs Tome ${x('XP Tome').xp}`);
      assert.ok(x('Hero Pack').gold <= x('Gold Chest').gold, `day ${d}: Hero ${x('Hero Pack').gold} gold vs Chest ${x('Gold Chest').gold}`);
      assert.ok(x('Hero Pack').xp <= x('Gold Chest').xp || x('Hero Pack').gold < x('Gold Chest').gold, `day ${d}: Hero is not the Chest plus XP`);
    }
  }
  assert.equal(productById('com.tbse.idlefantasy.bundle.starter')!.consumable, false, 'one time only');
});

test('the "Best value" badge goes to the cheapest pack that covers the need, a bundle first at the same price', () => {
  const day = { xp: 1000, gold: 1000 };
  const offers = [
    { id: 'sack', usd: 0.99, bundle: false, xp: 0, gold: 4000 }, { id: 'chest', usd: 2.99, bundle: false, xp: 0, gold: 13_000 }, { id: 'vault', usd: 4.99, bundle: false, xp: 0, gold: 24_000 },
    { id: 'scroll', usd: 0.99, bundle: false, xp: 500, gold: 80 }, { id: 'tome', usd: 2.99, bundle: false, xp: 1650, gold: 260 }, { id: 'grimoire', usd: 4.99, bundle: false, xp: 3600, gold: 480 },
    { id: 'hero', usd: 2.99, bundle: true, xp: 825, gold: 6500 }, { id: 'starter', usd: 4.99, bundle: true, xp: 4375, gold: 48_000 },
  ];
  assert.equal(bestPackFor({ xp: 0, gold: 3000 }, day, offers), 'sack');
  assert.equal(bestPackFor({ xp: 0, gold: 10_000 }, day, offers), 'chest', 'not the dearer Vault when the Chest covers it');
  assert.equal(bestPackFor({ xp: 400, gold: 50 }, day, offers), 'scroll');
  assert.equal(bestPackFor({ xp: 600, gold: 5000 }, day, offers), 'hero', 'both sides: the Hero Pack before the Tome or Chest');
  assert.equal(bestPackFor({ xp: 3000, gold: 20_000 }, day, offers), 'starter');
  const noStarter = offers.filter(o => o.id !== 'starter');
  assert.equal(bestPackFor({ xp: 3000, gold: 400 }, day, noStarter), 'grimoire');
  // Nothing covers it: the most of the side the need is mostly made of.
  assert.equal(bestPackFor({ xp: 100, gold: 90_000 }, day, noStarter), 'vault');
  assert.equal(bestPackFor({ xp: 90_000, gold: 100 }, day, noStarter), 'grimoire');
  assert.equal(bestPackFor({ xp: 1, gold: 1 }, day, []), '');
  // On a real save the badge is always on a pack that is for sale, and never on a dearer pack than one that covers the need.
  for (const d of [1, 7]) {
    const g = save(d), ctx = packContext({ game: g, threat: E.partyPower(g) + 1 }), q = quotesOf(g);
    const real = PRODUCTS.map(p => ({ id: p.id, ...q(p.name) })), pick = real.find(o => o.id === bestPackFor(ctx.need, ctx.day, real))!;
    assert.ok(pick, `day ${d}: a pack is picked`);
    for (const o of real) if (o.xp >= ctx.need.xp && o.gold >= ctx.need.gold) assert.ok(pick.usd <= o.usd, `day ${d}: ${pick.id} ($${pick.usd}) vs ${o.id} ($${o.usd})`);
  }
});

test('gem prices: a longer Hurry and the bigger gold offer cost less per hour; an hour of gold is not dearer than Haste', () => {
  const hours = [1, 4, 24, 72, 192], per = hours.map(h => G.hurryGems(h * 3600) / h);
  for (let i = 1; i < per.length; i++) assert.ok(per[i] < per[i - 1], `Hurry ${hours[i]} h: ${per[i].toFixed(2)} gems an hour`);
  const [one, four] = G.GOLD_OFFERS;
  assert.ok(four.gems / four.hours < one.gems / one.hours);
  assert.ok(one.gems <= G.HASTE.gems, 'an hour of gold outright costs no more than an hour of double gold you have to play');
  // The smallest gem pack covers every single-tap price up to a day's Hurry (a day was 81 gems: one more than a Pouch).
  for (const cost of [G.RALLY_GEMS, G.DYE_GEMS, G.HASTE.gems, one.gems, four.gems, G.hurryGems(86400), ...G.WARP_TIERS.map(w => w.gems)]) assert.ok(cost <= GEM_PRODUCTS[0].gems, `${cost} gems fits a ${GEM_PRODUCTS[0].name}`);
});
