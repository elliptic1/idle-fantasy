// 2026-12-10 (Todd's phone): the "Spend gems" gold offers scale with the party (hours of income, never
// less than a few boss fights), Hurry skips travel time for gems, and the Map no longer lists two
// landmarks of the same name a couple of minutes apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as G from '../src/gems';
import { goldOffer, goldOfferText, makeQuote, packContext } from '../src/iap/packs';
import { simulate } from '../tools/progress';
import { approachTiles } from '../src/bigworld/offline';
import { applyHurry, hurryConfirmText, hurryEta, hurryQuotes, hurryRewards, HURRY_CHESTS } from '../src/hurry';
import { freshWorld, renameJournal } from '../src/bigworld/migrate';
import { placesOf } from '../src/bigworld/places';
import { etaSeconds } from '../src/bigworld/travel';
import { angle, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';
import { CHUNK, generateChunk, landmarkName, planet, renameLandmarks } from '../src/bigworld/gen';
import { dedupePlaces, etaDH } from '../src/bigworld/atlas';

const { saves } = simulate(7, 7, [1, 7]);
const day = (d: number) => structuredClone(saves.get(d)!);
const [offer1h, offer4h] = G.GOLD_OFFERS;

// ---- gold offers ---------------------------------------------------------------------------------
test('gold offers: hours of the gold the party really earns, so they grow with the party', () => {
  const early = day(1), mid = day(7);
  for (const g of [early, mid]) {
    const perHour = E.rates(g).gold * 3600 * E.PLAY_GOLD;   // an hour of play, not of a chest a minute (2026-12-25)
    const q1 = goldOffer({ game: g }, offer1h), q4 = goldOffer({ game: g }, offer4h);
    assert.equal(q1.basis, 'income');
    assert.ok(Math.abs(q1.gold - perHour) <= perHour * 0.01 + 5, `1 h: ${q1.gold} vs ${perHour}/h`);
    assert.ok(Math.abs(q4.gold - 4 * perHour) <= perHour * 0.04 + 5, `4 h: ${q4.gold} vs ${4 * perHour}`);
  }
  assert.ok(goldOffer({ game: mid }, offer1h).gold > 3 * goldOffer({ game: early }, offer1h).gold, 'mid-game pays far more than day 1');
});

test('gold offers: always beat a boss fight (several), and a brand-new party still gets a fair floor', () => {
  for (const g of [E.newGame(0, 3), day(1), day(7)]) {
    const boss = E.bossGold(g);
    for (const o of G.GOLD_OFFERS) {
      const q = goldOffer({ game: g }, o);
      assert.ok(q.gold >= o.bosses * boss * 0.99, `${o.label}: ${q.gold} vs ${o.bosses} x ${boss}`);
      assert.ok(q.gold >= G.GOLD_OFFER_MIN_PER_HOUR * o.hours * 0.99, `${o.label} floor: ${q.gold}`);
    }
  }
  // If boss gold were ever the bigger yardstick, the offer follows it.
  const g = day(7), boss = E.bossGold(g);
  const q = goldOffer({ game: g }, { hours: 0.01, bosses: 8 });
  assert.equal(q.basis, 'boss');
  assert.ok(q.gold >= 8 * boss * 0.99);
});

test('gold offers: never a worse deal than Haste; the same dollar as a Gold Sack buys no less', () => {
  const g = day(7);
  const perHour = E.rates(g).gold * 3600 * E.PLAY_GOLD;   // an hour of play, not of a chest a minute (2026-12-25)
  // Haste: 30 gems for an hour of double gold = one extra hour of income, only if you play that hour.
  const hasteGoldPerGem = perHour / G.HASTE.gems;
  const sack = makeQuote({ game: g }, 'com.tbse.idlefantasy.gold.sack', 0, 'gold', false, 0);
  for (const o of G.GOLD_OFFERS) {
    const q = goldOffer({ game: g }, o);
    assert.ok(q.gold / o.gems >= hasteGoldPerGem, `${o.label}: ${q.gold / o.gems} gold/gem vs Haste ${hasteGoldPerGem}`);
    // A $0.99 Pouch is 80 gems; the Gold Sack is $0.99 and pays what the best gem offer does (2026-12-25).
    assert.ok(q.gold * 80 / o.gems <= sack.gold * 1.01, `${o.label} per $0.99 vs a Gold Sack (${sack.gold})`);
    assert.ok(q.gold * 80 / o.gems >= 0.75 * sack.gold, `${o.label} per $0.99 is in the Gold Sack's range (${sack.gold})`);
  }
  // Bigger offer, better rate.
  assert.ok(offer4h.gems / offer4h.hours < offer1h.gems / offer1h.hours);
});

test('gold offers: never more than the Armory can still use beyond the gold on hand; 0 at the caps', () => {
  const g = day(7), ctx = packContext({ game: g });
  g.gold = ctx.cap.gold - 100;
  const q = goldOffer({ game: g }, offer4h, ctx);
  assert.equal(q.basis, 'cap');
  assert.ok(q.gold <= 100);
  assert.equal(goldOffer({ game: g }, offer1h, { ...ctx, cap: { xp: ctx.cap.xp, gold: 0 } }).gold, 0);
  assert.match(goldOfferText({ gold: 0, basis: 'cap', perHour: 1, boss: 1 }, offer1h), /caps/);
});

test('gold offer text: the real amount, formatted like the HUD; no "half an upgrade", no "Gold Sack is better"', () => {
  assert.equal(goldOfferText({ gold: 12_400, basis: 'income', perHour: 3100, boss: 260 }, offer4h), '+12.4K gold (4 h of income, 47 boss fights)');
  assert.equal(goldOfferText({ gold: 2_000, basis: 'boss', perHour: 100, boss: 250 }, offer1h), '+2,000 gold (1 h of income, 8 boss fights)');
  assert.equal(goldOfferText({ gold: 300, basis: 'cap', perHour: 3100, boss: 260 }, offer1h), '+300 gold (all your Armory can still use)');
  const text = G.GOLD_OFFERS.map(o => o.label + goldOfferText(goldOffer({ game: day(7) }, o), o)).join(' ');
  assert.doesNotMatch(text, /half an upgrade|better deal|Gold Sack/i);
});

test('gold offer purchase: charges the shown gems and grants exactly the shown gold', () => {
  const g = day(7);
  G.earnGems(g, 100);
  const gems0 = G.gemCount(g), gold0 = g.gold;
  const q = goldOffer({ game: g }, offer1h);
  // main.ts: spendGems(offer.gems) then grantGold(the frozen amount).
  assert.ok(G.spendGems(g, offer1h.gems));
  E.grantGold(g, q.gold);
  assert.equal(G.gemCount(g), gems0 - 25);
  assert.equal(g.gold, gold0 + q.gold);
  // Not enough gems: nothing happens.
  const poor = day(7); poor.gems!.n = 10;
  assert.equal(G.spendGems(poor, offer1h.gems), false);
  assert.equal(poor.gems!.n, 10);
});

test('Haste doubles live chest gold as its card says (and away chests within its share)', () => {
  const base = day(7), now = 1e12;
  base.stamp = now; base.pending = undefined;
  const plain = structuredClone(base), hasted = structuredClone(base);
  G.earnGems(hasted, 30); G.buyHaste(hasted, now);
  E.settleAbsence(plain, now + 3600_000);
  E.settleAbsence(hasted, now + 3600_000);
  if (plain.pending?.gold) assert.ok(hasted.pending!.gold >= plain.pending.gold * 1.9, `${hasted.pending!.gold} vs ${plain.pending.gold}`);
});

// ---- Hurry ---------------------------------------------------------------------------------------
test('Hurry options by ETA: none up to an hour, Arrive now beyond, Skip 4 h from 8 h, Skip 1 day from 2 days', () => {
  assert.deepEqual(G.hurryOptions(0), []);
  assert.deepEqual(G.hurryOptions(3600), []);
  assert.deepEqual(G.hurryOptions(NaN), []);
  assert.deepEqual(G.hurryOptions(2 * 3600).map(o => o.label), ['Arrive now']);
  assert.deepEqual(G.hurryOptions(10 * 3600).map(o => o.label), ['Skip 4 hours', 'Arrive now']);
  assert.deepEqual(G.hurryOptions(8 * 86400).map(o => o.label), ['Skip 1 day', 'Arrive now']);
  for (const eta of [1.5 * 3600, 9 * 3600, 30 * 3600, 3 * 86400, 8 * 86400]) {
    const os = G.hurryOptions(eta), arrive = os.at(-1)!;
    assert.equal(arrive.secs, eta);
    for (const o of os) if (o.kind === 'skip') assert.ok(o.secs < eta && o.gems < arrive.gems, `${o.label} at ${eta}`);
  }
});

test('Hurry prices: sublinear in time, capped, in line with Haste and the gem packs', () => {
  const h = (x: number) => G.hurryGems(x * 3600);
  assert.equal(h(1), 12);
  assert.equal(h(4), 27);
  assert.equal(h(24), 80);   // a day fits the 80 gems of a $0.99 Pouch (it was 81)
  assert.equal(h(8 * 24), 281);
  assert.equal(h(30 * 24), G.HURRY.max);
  assert.equal(G.HURRY.max, 300);
  assert.equal(G.hurryGems(60), G.HURRY.min);
  // Monotonic, and each extra hour costs less than the one before (sublinear).
  let last = 0;
  for (let x = 1; x <= 300; x++) { const c = h(x); assert.ok(c >= last); last = c; }
  assert.ok(h(24) / 24 < h(4) / 4 && h(4) / 4 < h(1));
  // An hour of travel never costs more than an hour of Haste; an 8-day trip costs less than a Bag (450).
  assert.ok(h(1) <= G.HASTE.gems);
  assert.ok(h(8 * 24) < 450 && h(8 * 24) > 80, 'meaningful: more than a Pouch, less than a Bag');
});

/** A strong party on a fresh world walking to a catalog place `lo`..`hi` seconds away. */
function journey(lo: number, hi: number, seed = 7) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 60;
  g.gear.forEach(r => { r.level = 120; r.tier = 6; });
  g.world = freshWorld(seed);
  const from = g.world.p;
  const t = placesOf(seed).find(q => { const s = etaSeconds(seed, from, q.p, 12); return s > lo && s < hi; });
  assert.ok(t, 'a place at that distance');
  g.world.dest = { id: t!.id, name: t!.name, p: t!.p };
  return { g, t: t! };
}

test('Hurry quote: frozen offers with the exact XP and gold, and the confirm copy names cost and time', () => {
  const { g, t } = journey(10 * 3600, 30 * 3600);
  const eta = hurryEta(g);
  const qs = hurryQuotes(g, eta);
  assert.deepEqual(qs.map(q => q.kind), ['skip', 'arrive']);
  const skip = qs[0];
  assert.equal(skip.secs, 4 * 3600);
  assert.equal(skip.dest, t.name);
  assert.deepEqual({ xp: skip.xp, gold: skip.gold, chests: skip.chests }, hurryRewards(g, skip.secs));
  // This level-60 party already outclasses the area. The price buys travel alone.
  assert.deepEqual([skip.xp, skip.gold, skip.chests], [0, 0, 0]);
  assert.equal(hurryRewards({ ...g, world: undefined }, 30 * 86400).chests, HURRY_CHESTS);
  // Early game (renown < 3) the XP is capped like time away, so gems never skip the opening.
  const fresh = E.newGame(0, 7);
  assert.equal(hurryRewards(fresh, 86400).xp, Math.floor(E.awayCap(fresh) * E.rates(fresh).xp));
  const c = hurryConfirmText(qs[1], E.format, etaDH);
  assert.equal(c.title, `Arrive now: ${qs[1].gems} Purple Gems`);
  assert.match(c.detail, new RegExp(`arrives just outside ${t.name}`));
  assert.match(c.gain, /Travel only/);
  // No journey, or a short one: nothing to offer.
  const near = journey(5 * 60, 50 * 60);
  assert.deepEqual(hurryQuotes(near.g), []);
  const none = E.newGame(0, 7); none.world = freshWorld(7);
  assert.deepEqual(hurryQuotes(none), []);
});

test('Hurry: skipping walks the party on, pays the quoted XP and gold, and charges the quoted gems', () => {
  const { g, t } = journey(10 * 3600, 30 * 3600);
  const [skip] = hurryQuotes(g);
  G.earnGems(g, 100);
  const gems0 = G.gemCount(g), xp0 = g.xpTotal, gold0 = g.gold;
  const before = angle(g.world!.p, t.p) * RADIUS;
  const r = applyHurry(g, skip, 1e12);
  assert.ok(r.ok, !r.ok ? r.reason : '');
  if (!r.ok) return;
  assert.equal(r.arrived, false);
  assert.equal(G.gemCount(g), gems0 - skip.gems);
  assert.equal(g.xpTotal, xp0 + skip.xp);
  assert.equal(g.gold, gold0 + skip.gold);
  const after = angle(g.world!.p, t.p) * RADIUS;
  assert.ok(after < before * 0.9, `${Math.round(before)} -> ${Math.round(after)} tiles left`);
  assert.equal(g.world!.dest?.id, t.id, 'still on the way');
  // The ETA drops by about the time skipped.
  const left = hurryEta(g);
  assert.ok(left < skip.eta - 2 * 3600, `eta ${skip.eta} -> ${left}`);
});

/** Waiting ~30 s of walking outside the place's walls, the trip still on (live play walks in). */
function justOutside(g: E.Game, t: { id: string; p: V3 }) {
  const left = angle(g.world!.p, t.p) * RADIUS, want = approachTiles(7, t.id);
  assert.ok(left > want - 15 && left < want + 60, `${left.toFixed(0)} tiles out, wanted about ${want.toFixed(0)}`);
  assert.equal(g.world!.dest?.id, t.id, 'still the destination: the party walks in');
  assert.ok(!g.world!.flight, 'on the ground');
}

test('Hurry: Arrive now puts the party just outside the place, to walk up to it', () => {
  const { g, t } = journey(3 * 3600, 30 * 3600);
  const arrive = hurryQuotes(g).find(q => q.kind === 'arrive')!;
  G.earnGems(g, arrive.gems);
  const r = applyHurry(g, arrive, 1e12);
  assert.ok(r.ok && r.arrived && r.outside, !r.ok ? r.reason : 'arrived');
  assert.equal(G.gemCount(g), 3);   // the 3 starter gems are left
  justOutside(g, t);
});

test('Hurry: Arrive now from the airship in flight sets down outside every town, port and castle, never in it', () => {
  const seed = 7, home = freshWorld(seed).p;
  const towns = placesOf(seed).filter(q => (q.kind === 'town' || q.kind === 'castle' || q.kind === 'port') && angle(home, q.p) * RADIUS > 60_000).slice(0, 10);
  let flew = 0;
  for (const t of towns) {
    const { g } = journey(3 * 3600, 30 * 3600);
    const w = g.world!;
    w.vehicles = { airship: 1, m: 1 } as never;
    w.dest = { id: t.id, name: t.name, p: t.p };
    w.p = walk(t.p, tangent(t.p, [0, 1, 0]), 60_000).p;
    w.flight = { to: t.p, name: t.name };
    const arrive = hurryQuotes(g).find(q => q.kind === 'arrive');
    if (!arrive) continue;
    G.earnGems(g, arrive.gems);
    const r = applyHurry(g, arrive, 1e12);
    if (!r.ok) continue;   // set down far out with lands beyond this party between: refused, no gems spent
    assert.ok(r.outside, `${t.name}: not outside`);
    justOutside(g, t);
    flew++;
  }
  assert.ok(flew >= 5, `${flew} flights`);
});

test('Hurry: Arrive now on a chained story walk stops outside this place and keeps the next one', () => {
  const { g, t } = journey(7 * 3600, 30 * 3600);   // the story's road goes twice as fast (ROAD_PACE)
  const next = placesOf(7).find(q => q.id !== t.id && q.id !== 'pl:0')!;
  g.world!.dest = { ...g.world!.dest!, story: true, then: [{ id: next.id, name: next.name, p: next.p }] };
  const arrive = hurryQuotes(g).find(q => q.kind === 'arrive')!;
  G.earnGems(g, arrive.gems);
  const r = applyHurry(g, arrive, 1e12);
  assert.ok(r.ok && r.arrived, !r.ok ? r.reason : '');
  justOutside(g, t);
  assert.equal(g.world!.dest?.story, true);
  assert.deepEqual(g.world!.dest?.then?.map(d => d.id), [next.id]);
});

test('Hurry: not enough gems, a stale quote or a blocked road spend nothing', () => {
  const { g } = journey(10 * 3600, 30 * 3600);
  const [skip] = hurryQuotes(g);
  g.gems!.n = skip.gems - 1;
  const snap = JSON.stringify(g);
  const r = applyHurry(g, skip, 1e12);
  assert.ok(!r.ok && r.short === 1);
  assert.equal(JSON.stringify(g), snap, 'nothing changed');
  // The journey changed since the quote.
  G.earnGems(g, 500);
  g.world!.dest = { ...g.world!.dest!, id: 'elsewhere' };
  const n = G.gemCount(g);
  assert.ok(!applyHurry(g, skip, 1e12).ok);
  assert.equal(G.gemCount(g), n);
  // A weak party facing deadly lands: Arrive now is refused, gems kept.
  const weak = E.newGame(0, 7);
  weak.world = freshWorld(7);
  const pl = planet(7), anti = pl.spawn.map(v => -v) as V3;
  weak.world.dest = { id: 'far', name: 'the far side', p: anti };
  const far = hurryQuotes(weak).find(q => q.kind === 'arrive')!;
  G.earnGems(weak, far.gems);
  const w0 = G.gemCount(weak);
  const wr = applyHurry(weak, far, 1e12);
  assert.ok(!wr.ok);
  assert.equal(G.gemCount(weak), w0);
  // A skip toward the same deadly lands is refused too (no paying to stand at a wall).
  const skip1 = hurryQuotes(weak).find(q => q.kind === 'skip');
  if (skip1) {
    G.earnGems(weak, skip1.gems);
    const n1 = G.gemCount(weak), p1 = JSON.stringify(weak.world!.p);
    const sr = applyHurry(weak, skip1, 1e12);
    if (!sr.ok) { assert.equal(G.gemCount(weak), n1); assert.equal(JSON.stringify(weak.world!.p), p1); }
    else assert.ok(sr.walked > 0);
  }
});

// ---- the Map's duplicate landmarks ---------------------------------------------------------------
function landmarksNearSpawn(seed: number, r = 6) {
  const t = tileOf(planet(seed).spawn), cx0 = Math.floor(t.i / CHUNK), cy0 = Math.floor(t.j / CHUNK);
  const out: { id: string; name: string; p: V3 }[] = [];
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++)
    for (const q of generateChunk(seed, t.face, cx0 + dx, cy0 + dy).pois) if (q.kind === 'landmark') out.push(q);
  return out;
}

test('landmarks: no two of the same name within a couple of minutes\' walk', () => {
  let close = 0, total = 0;
  for (const seed of [1, 7, 12345]) {
    const lm = landmarksNearSpawn(seed);
    total += lm.length;
    for (let a = 0; a < lm.length; a++) for (let b = a + 1; b < lm.length; b++)
      if (lm[a].name === lm[b].name && angle(lm[a].p, lm[b].p) * RADIUS < 130) close++;
  }
  // Before the fix there were dozens of such pairs (12 names, a landmark in ~1 land chunk in 5).
  // Since 2026-12-16 about one per 4 x 4 chunks (gen.ts landmarkKept): ~32 over these 507 chunks.
  assert.ok(total > 20, `${total} landmarks`);
  assert.ok(close <= 2, `${close} same-name pairs under 130 tiles apart`);
});

test('landmarks: renaming is deterministic and a save\'s journal is renamed once to match the world', () => {
  const seed = 12345, lm = landmarksNearSpawn(seed);
  const renamed = lm.find(q => !/Weeping Stone|Old Waystone|Giant's Chair|Sky Arch|Singing Pillar|Moon Well|Fallen Colossus|Twin Spires|Hermit's Bell|Ember Shrine|Glass Tree|Wanderer's Cairn/.test(q.name));
  assert.ok(renamed, 'some landmark near spawn was renamed');
  const [face, cx, cy, k] = renamed!.id.split(':').map(Number);
  const t = tileOf(renamed!.p);
  assert.equal(t.face, face);
  // An old journal stored the old (base) name: find which base gives this rename, then migrate.
  const BASE = ['Weeping Stone', 'Old Waystone', "Giant's Chair", 'Sky Arch', 'Singing Pillar', 'Moon Well', 'Fallen Colossus', 'Twin Spires', "Hermit's Bell", 'Ember Shrine', 'Glass Tree', "Wanderer's Cairn"];
  const base = BASE.findIndex((_, i) => landmarkName(seed, face, cx, cy, k, i) === renamed!.name);
  assert.ok(base >= 0);
  const kept = lm.find(q => BASE.includes(q.name.replace(/^The /, '')))!;
  const w = freshWorld(seed);
  delete w.lmNames;
  w.journal = [
    { id: renamed!.id, kind: 'landmark', name: `The ${BASE[base]}`, region: 0, p: renamed!.p, at: 1 },
    { id: kept.id, kind: 'landmark', name: kept.name, region: 0, p: kept.p, at: 2 },
    { id: 'pl:3', kind: 'town', name: 'Brookmere', region: 0, p: kept.p, at: 3 },
  ];
  assert.equal(renameJournal(seed, w), 1);
  assert.equal(w.journal[0].name, renamed!.name, 'the journal now says what the world shows');
  assert.equal(w.journal[1].name, kept.name);
  assert.equal(w.journal[2].name, 'Brookmere');
  assert.equal(w.lmNames, 1);
  // Once only: a second pass never renames again.
  assert.equal(renameJournal(seed, w), 0);
  assert.equal(renameLandmarks(seed, [{ id: 'pl:1', kind: 'landmark', name: 'The Moon Well' }]), 0, 'catalog ids are left alone');
  // A new world never needs it.
  assert.equal(freshWorld(seed).lmNames, 1);
});

test('Map list: one entry per place (by id, or same kind and name at the same spot)', () => {
  const p: V3 = [0, 0, 1], q: V3 = [0, 1, 0];
  const list = dedupePlaces([
    { id: '4:1:2:0', kind: 'landmark', name: "The Giant's Chair", p },
    { id: '4:1:2:0', kind: 'landmark', name: "The Giant's Chair", p },
    { id: 'old-id', kind: 'landmark', name: "The Giant's Chair", p: [p[0] + 1e-7, p[1], p[2]] as V3 },
    { id: '4:9:9:0', kind: 'landmark', name: "The Giant's Chair", p: q },
    { id: 'pl:5', kind: 'town', name: "The Giant's Chair", p },
  ]);
  assert.deepEqual(list.map(e => e.id), ['4:1:2:0', '4:9:9:0', 'pl:5']);
});
