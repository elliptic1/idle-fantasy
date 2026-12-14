// t398u: compact Quest cards. Content (short title, numbers, reward chips, story behind a tap)
// and ordering (ready, then active with the tracked one first, claimed last).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardModel, claimDetail, closestQuest, MAX_TITLE_WORDS, orderQuests, placeFromLabel, questSections, rewardChips, shortTitle } from '../src/quests/cards';
import type { Quest } from '../src/quests/types';

const q = (id: string, source: Quest['source'], state: Quest['state'], have = 0, count = 5, extra: Partial<Quest> = {}): Quest => ({
  id, source, type: 't', title: `Daily: Quest ${id}`, blurb: 'Out on the water, things bite.', tier: 1,
  steps: [{ kind: 'sea_kill', count, label: `Defeat ${count} sea monsters` }], step: 0, have,
  reward: { xpMin: 1, goldMin: 1 }, state, acceptedAt: 0, ...extra,
});

test('short titles: source prefix dropped, at most 4 words, no dangling "of"/"the"', () => {
  assert.equal(shortTitle('Daily: Sea Legs'), 'Sea Legs');
  assert.equal(shortTitle('Weekly: Over the Horizon'), 'Over the Horizon');
  assert.equal(shortTitle('Word from Brookmere'), 'Word from Brookmere');
  assert.equal(shortTitle('Escort the pilgrim to the Shrine of Dawn'), 'Escort to Shrine…');
  assert.equal(shortTitle('See the Pilgrim to the Needle Rock'), 'Escort to Needle Rock');
  assert.equal(shortTitle('See the Pilgrim to the Old Waystone'), 'Escort to Old Waystone');
  assert.equal(shortTitle('The Keeper of the Last Old Lantern'), 'The Keeper…');
  for (const t of ['A B C D E F G', 'Daily: Pass the Gossip', 'The Barkwalker\'s Apology to the Wood']) {
    assert.ok(shortTitle(t).replace('…', '').split(/\s+/).length <= MAX_TITLE_WORDS, t);
  }
});

test('a card shows numbers, an objective icon, and keeps the story behind the tap', () => {
  const c = cardModel(q('a', 'daily', 'active', 3, 5, { giver: { id: 'g', name: 'Pell' } }));
  assert.equal(c.title, 'Quest a');
  assert.equal(c.fullTitle, 'Daily: Quest a');
  assert.equal(c.progress, '3/5');
  assert.equal(c.pct, 60);
  assert.equal(c.objIcon, 'gear');
  assert.equal(c.glyph, '☀');
  assert.deepEqual(c.details, ['Defeat 5 sea monsters', 'Out on the water, things bite.', 'From Pell']);
  // Over-count is clamped and big numbers get separators.
  assert.equal(cardModel(q('b', 'weekly', 'active', 4000, 3250)).progress, '3,250/3,250');
  // Ready: no numbers, full bar.
  const r = cardModel(q('c', 'story', 'ready', 5, 5));
  assert.equal(r.ready, true);
  assert.equal(r.progress, '');
  assert.equal(r.pct, 100);
  // Multi-step quests say which step in the details only.
  const m = cardModel(q('d', 'side', 'active', 0, 1, { steps: [{ kind: 'kill', count: 8, label: 'Defeat 8 Slimes' }, { kind: 'town', count: 1, label: 'Return home' }], step: 1 }));
  assert.equal(m.objIcon, 'quests');
  assert.equal(m.details[0], 'Return home (step 2 of 2)');
});

test('rewards become icon chips: XP, gold, gems, gear tier, job (no titles)', () => {
  const chips = rewardChips({ xp: 1627, gold: 88, gems: 2, gearTier: 2, unlocks: [{ type: 'unlockJob' }] });
  // Every chip says what it is: numbers, "T2 gear", and the job in words (no bare sparkle "+").
  assert.deepEqual(chips.map(c => [c.icon, c.text]), [['gem', '1,627'], ['coin', '88'], ['pgem', '2'], ['gear', 'T2 gear'], ['heroes', 'New job']]);
  assert.deepEqual(chips.map(c => !!c.wide), [false, false, false, false, true]);
  assert.deepEqual(chips.map(c => c.label), ['1,627 XP', '88 gold', '2 Purple Gems', 'Tier 2 gear', 'New job']);
  assert.ok(!chips.some(c => c.icon === 'sparkle' || /title/i.test(c.label)));
  assert.equal(rewardChips({ xp: 1, gold: 1, gems: 1, gearTier: 0, unlocks: [] })[2].label, '1 Purple Gem');
  assert.deepEqual(rewardChips({ xp: 5, gold: 0, gearTier: 0, unlocks: [] }).map(c => c.icon), ['gem']);
  assert.equal(rewardChips({ xp: 1, gold: 1, gearTier: 0, unlocks: [{ type: 'flag' }] }).at(-1)?.label, 'Job trial');
});

test('order: ready first, then the tracked quest, story, side, board, daily, weekly; claimed last', () => {
  const list = [
    q('wk', 'weekly', 'active', 1), q('dy', 'daily', 'active', 0), q('dy2', 'daily', 'active', 4),
    q('done', 'board', 'claimed'), q('bd', 'board', 'active'), q('rd', 'daily', 'ready', 5),
    q('st', 'story', 'active'), q('sd', 'side', 'active'), q('rs', 'side', 'ready', 5),
  ];
  assert.deepEqual(orderQuests(list, 'wk').map(x => x.id), ['rs', 'rd', 'wk', 'st', 'sd', 'bd', 'dy2', 'dy', 'done']);
  assert.deepEqual(orderQuests(list, null).map(x => x.id).slice(2, 4), ['st', 'sd']);
  const s = questSections(list, null);
  assert.deepEqual(s.ready.map(x => x.id), ['rs', 'rd']);
  assert.deepEqual(s.done.map(x => x.id), ['done']);
  assert.equal(s.active.length, 6);
  // Stable and non-mutating.
  assert.equal(list[0].id, 'wk');
});

test('placeFromLabel: the named place in an objective sentence, or null', () => {
  assert.equal(placeFromLabel('Walk to Brookmere'), 'Brookmere');
  assert.equal(placeFromLabel('Walk to Hollowmere, where the wardens keep the road'), 'Hollowmere');
  assert.equal(placeFromLabel('Arrive at Mossgate'), 'Mossgate');
  assert.equal(placeFromLabel('Reach The Weeping Stone'), 'The Weeping Stone');
  assert.equal(placeFromLabel('Escort the pilgrim to The Moon Well'), 'The Moon Well');
  assert.equal(placeFromLabel('Clear the dungeon beneath the roots'), null);
  assert.equal(placeFromLabel('Defeat 20 foes'), null);
  assert.equal(placeFromLabel('Travel 300 tiles'), null);
});

test('closestQuest: the active quest furthest along its current step; ready and claimed ones do not count', () => {
  const list = [
    q('a', 'daily', 'active', 1), q('b', 'board', 'active', 3), q('c', 'story', 'active', 2),
    q('r', 'side', 'ready', 5), q('d', 'weekly', 'claimed', 5),
  ];
  assert.equal(closestQuest(list)?.id, 'b');
  // Ties keep the earlier quest; nothing active gives null.
  assert.equal(closestQuest([q('x', 'daily', 'active', 2), q('y', 'board', 'active', 2)])?.id, 'x');
  assert.equal(closestQuest([q('r', 'side', 'ready', 5)]), null);
  assert.equal(closestQuest([]), null);
});

test('the claim popup lists every reward paid', () => {
  assert.equal(claimDetail({ xp: 240, gold: 800, gems: 2, gear: { tier: 3, equipped: true, gold: 0 } }), '+240 XP · +800 gold · +2 Purple Gems · Tier 3 gear equipped');
  assert.equal(claimDetail({ xp: 5, gold: 1, gems: 0 }), '+5 XP · +1 gold');
  assert.equal(claimDetail({ xp: 5, gold: 1, gems: 1, gear: { tier: 2, equipped: false, gold: 40 } }), '+5 XP · +1 gold · +1 Purple Gem · gear salvaged for 40 gold');
});
