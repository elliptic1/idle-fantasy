// t393u: item reveal cards. A found item shows on a big card for ~4 s or until tapped; several play
// one after another; a burst or loot found away folds into one summary card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { CARD_MS, CARD_QUEUE_MAX, itemCard, LootCards, SUMMARY_MS, summarize } = await import('../src/ui/lootCard');
const { NOTICE_MS } = await import('../src/notices');
const { World, hash } = await import('../src/world');

const game = () => { const g = E.newGame(0, 4242); for (const h of g.heroes) h.level = 20; return g; };

test('an item card: name, rarity, one stats line, who wears it, Upgrade! when it beats the worn gear', () => {
  const g = game();
  const up = itemCard(g, 0, 3, 'Ember Blade', 'Equip it in Heroes');
  assert.equal(up.upgrade, true);
  assert.match(up.stats, /^ATK \+[\d.]+% → \+[\d.]+%$/);
  assert.equal(up.who, `${E.heroNames[0]} · ${E.jobs[g.heroes[0].job].name}`);
  assert.equal(up.rarity, 'Rare');
  const same = itemCard(g, 4, 1, 'Old Coat', 'Sold for 4 gold');
  assert.equal(same.upgrade, false);
  assert.match(same.stats, /^DEF \+\d/);
  assert.match(itemCard(g, 2, 2, 'Lucky Ring', '').stats, /^LUCK \+[\d.]+% → \+[\d.]+%$/);
});

test('the reveal card line is plain and positive: "Party luck +1.9%", never "+0% →"; spares say what became of them', () => {
  const g = game();
  const ring = itemCard(g, 2, 2, 'Sturdy Capelet', 'New gear!', 0);
  assert.match(ring.line, /^Party luck \+[\d.]+%$/);
  assert.doesNotMatch(ring.line, /→|\+0%/);
  const sword = itemCard(g, 0, 3, 'Ember Blade', 'Equip it in Heroes');
  assert.match(sword.line, /^Attack \+[\d.]+%$/);
  assert.match(itemCard(g, 1, 4, 'Coat', '').line, /^Defense \+\d/);
  const spare = itemCard(g, 4, 1, 'Old Coat', 'A spare: sold for 4 gold');
  assert.equal(spare.line, 'A spare: sold for 4 gold');
  for (const c of [ring, sword, spare]) {
    assert.ok(c.blurb.length > 0 && c.blurb.split(/\s+/).length <= 6, c.blurb);
    assert.ok(c.line.length <= 28, `one short line: ${c.line}`);
  }
});

test('a card stays long enough to read (5-6 s, longer than a toast), or closes on a tap', () => {
  const q = new LootCards();
  const c = itemCard(game(), 0, 2, 'A', '');
  assert.equal(q.push(c, 0), c);
  assert.ok(CARD_MS >= 5000 && CARD_MS <= 6000 && CARD_MS > NOTICE_MS);
  assert.equal(q.tick(CARD_MS - 1), null);
  assert.equal(q.tick(CARD_MS), 'hide');
  q.push(c, 10_000);
  assert.equal(q.dismiss(10_100), null, 'a stray tap the instant it appears does not close it');
  assert.equal(q.dismiss(10_500), 'hide', 'a tap closes it at once');
});

test('several items show one after another, each for its full time', () => {
  const g = game(), q = new LootCards();
  const [a, b, c] = ['A', 'B', 'C'].map((n, i) => itemCard(g, i, 2, n, ''));
  assert.equal(q.push(a, 0), a);
  assert.equal(q.push(b, 10), null);
  assert.equal(q.push(c, 20), null);
  assert.equal(q.tick(CARD_MS), b);
  assert.equal(q.tick(CARD_MS + 100), null, 'b gets its own full time');
  assert.equal(q.dismiss(CARD_MS + 500), c, 'a tap moves on to the next');
  assert.equal(q.tick(CARD_MS + 500 + CARD_MS), 'hide');
});

test('a burst never becomes a long chain: the waiting cards fold into one summary', () => {
  const g = game(), q = new LootCards();
  const items = Array.from({ length: 9 }, (_, i) => itemCard(g, i % 12, 1 + (i % 4), `Item ${i}`, ''));
  for (const it of items) q.push(it, 0);
  assert.ok(q.queue.length <= CARD_QUEUE_MAX, `queue ${q.queue.length}`);
  const total = (q.current ? 1 : 0) + q.queue.reduce((n, c) => n + (c.kind === 'item' ? 1 : c.count), 0);
  assert.equal(total, 9, 'every item is still accounted for');
  let t = 0, shown = 0;
  while (q.current && shown < 20) { t += SUMMARY_MS; q.tick(t); shown++; }
  assert.ok(shown <= CARD_QUEUE_MAX + 1);
});

test('loot found away is one summary card: best first, a count, upgrades waiting', () => {
  const g = game();
  const cards = [itemCard(g, 0, 1, 'Spare', 'Sold'), itemCard(g, 3, 4, 'Big Axe', 'Equip it in Heroes'), itemCard(g, 5, 2, 'Charm', 'Equip it in Heroes'), itemCard(g, 7, 1, 'Spare 2', 'Sold')];
  const s = summarize(cards, 'Treasure found while away');
  assert.equal(s.kind, 'summary');
  assert.equal(s.count, 4);
  assert.equal(s.items[0].name, 'Big Axe');
  assert.equal(s.items.length, 3);
  assert.equal(s.more, 1);
  assert.equal(s.upgrades, 2);
  const q = new LootCards();
  assert.equal(q.push(s, 0), s);
  assert.equal(q.tick(SUMMARY_MS), 'hide');
});

test('a chest that holds an item sends its card as the prize rises (one card per item)', () => {
  const g = E.newGame(0, 4242);
  const got: { name: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'itemCard' ? (c: { name: string }) => got.push(c) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  W.dropLoot(3, 'Test chest');
  assert.equal(got.length, 0, 'not before the lid opens');
  for (let f = 0; f < 30 * 2 && !got.length; f++) w.update(1 / 30, 0);
  assert.equal(got.length, 1);
  assert.ok(got[0].name.length > 0);
  for (let f = 0; f < 30 * 6 && W.revealing; f++) w.update(1 / 30, 0);
  assert.doesNotMatch(JSON.stringify(got[0]), /treasure chest|Test chest/, 'the card no longer carries the source');
  assert.equal(got.length, 1, 'one card per item');
});

// Todd (2026-12-11): "If I already have one, then I don't think I should see the message at all."
// economy.ts loot(): an item no better than the hero's (worn or waiting) is sold for gold at once.
function lootWorld(tiers: number) {
  const g = E.newGame(0, 4242);
  for (const r of g.gear) r.tier = tiers;
  const cards: unknown[] = [], toasts: unknown[] = [], pulses: string[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'itemCard' ? (c: unknown) => cards.push(c) : k === 'toast' ? (t: unknown) => toasts.push(t)
    : k === 'collected' ? (kind: string) => pulses.push(kind) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);   // no guardian news
  const run = (s: number) => { for (let f = 0; f < 30 * s; f++) w.update(1 / 30, 0); };
  return { g, w, W, cards, toasts, pulses, run };
}

test('an auto-sold spare (a battle drop) shows nothing at all: no card, reveal, toast or text; the gold goes up', () => {
  const { g, W, cards, toasts, pulses, run } = lootWorld(8);
  const gold = g.gold, stash = JSON.stringify(g.stash ?? null);
  W.dropLoot(2, 'Dropped by a slime');
  assert.ok(g.gold > gold, 'sold for gold');
  assert.equal(JSON.stringify(g.stash ?? null), stash, 'nothing kept');
  assert.equal(W.opening, null, 'no reveal');
  assert.equal(W.revealQueue.length, 0);
  run(6);
  assert.equal(cards.length, 0, 'no item card');
  assert.equal(toasts.length, 0, 'no toast: ' + JSON.stringify(toasts));
  assert.deepEqual(pulses, ['gold'], 'only the gold counter ticks');
});

test('an auto-sold spare in a chest: the chest opens with its gold, never an item card or "sold" text', () => {
  const { g, W, cards, toasts, run } = lootWorld(8);
  const gold = g.gold;
  W.dropLoot(2, 'From a treasure chest', [...W.pos], 2, true);
  assert.ok(g.gold > gold);
  assert.equal(W.opening?.tier, 2, 'the chest still opens');
  const shown = JSON.stringify([W.treasureReveal.opts?.reward, W.revealQueue]);
  assert.match(shown, /"kind":"gold"/);
  assert.doesNotMatch(shown, /sold|spare/i);
  run(6);
  assert.equal(cards.length, 0);
  assert.equal(toasts.length, 0, JSON.stringify(toasts));
});

// Todd 2026-12-28: a chest opened in a dungeon never opens onto nothing, whatever was in it.
test('every dungeon chest starts a reveal, a spare sold on the spot included', () => {
  const { g, W } = lootWorld(8);
  W.inside = { plan: { name: 'Test Deep', level: 1, region: 0, theme: 'cave' }, floor: 0, poi: { p: W.pos } };
  W.revealRumours = () => [];
  let gear = 0;
  for (let i = 0; i < 40; i++) {
    W.treasureReveal.cancel(); W.opening = null; W.revealQueue.length = 0;
    const gold = g.gold;
    W.interiorChest();
    if (hash(g.seed, g.chests, 19) % 4 === 0) gear++;
    assert.ok(g.gold > gold, `chest ${i} paid`);
    assert.ok(W.opening, `chest ${i} shows it`);
    assert.equal(W.treasureReveal.opts.reward.kind, 'gold');
  }
  assert.ok(gear > 3, `some held gear (${gear})`);
});

test('a new, better item still gets its reveal card', () => {
  const { W, cards, run } = lootWorld(0);
  W.dropLoot(3, 'Dropped by a slime');
  run(3);
  assert.equal(cards.length, 1);
  assert.doesNotMatch(JSON.stringify(cards[0]), /sold|spare/i);
});
