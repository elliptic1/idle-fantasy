// fieldtap (Todd, 2026-12-10): tap a monster to fight it, a traveller to talk, a chest to fetch it;
// finger-sized hit areas in screen pixels; the Golden Jelly is a rare worth chasing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bounce, engageOnTap, giftLine, GOLDEN_JELLY, hitRect, hitTest, MIN_TAP_CSS, NPC_GIFT_COOLDOWN, NPC_KINDS, npcGift, npcLine, npcOf,
  pullsParty, rareBounty, rareFlees, RARE_FLEE_S, type Engageable, type TapBox,
} from '../src/bigworld/fieldtap';
import { raresOf, speciesById } from '../src/monsters/species';

const foe: TapBox = { kind: 'foe', id: 'foe', x: 90, y: 150, w: 20, h: 24, d: 10 };
const chest: TapBox = { kind: 'chest', id: 'chest', x: 130, y: 160, w: 8, h: 10, d: 9 };
const npc: TapBox = { kind: 'npc', id: 'npc', x: 40, y: 170, w: 10, h: 18, d: 8 };

test('hit areas are at least ~48 CSS px, whatever the canvas scale', () => {
  for (const css of [1.5, 2, 2.4, 3.5]) {
    const r = hitRect(chest, css);
    assert.ok(r.w * css >= MIN_TAP_CSS - 0.01, `width at ${css}`);
    assert.ok(r.h * css >= MIN_TAP_CSS - 0.01, `height at ${css}`);
    // Centred on the thing and reaching a little below its feet.
    assert.ok(Math.abs(r.x + r.w / 2 - chest.x) < 1e-9);
    assert.ok(r.y + r.h > chest.y);
  }
  // A big sprite keeps its own (bigger) box; a monster's is padded a finger past it (tap-foe.test.ts).
  const big: TapBox = { ...chest, w: 60, h: 70 };
  assert.equal(hitRect(big, 2).w, 60);
  assert.equal(hitRect({ ...foe, w: 60, h: 70 }, 2).w, 60 + 24);
});

test('hitTest picks the thing under the finger and nothing on open ground', () => {
  const boxes = [foe, chest, npc];
  assert.equal(hitTest(boxes, 90, 140, 2.3)?.kind, 'foe');
  // A slightly-off tap on the small chest still lands (finger-sized slop).
  assert.equal(hitTest(boxes, 138, 162, 2.3)?.kind, 'chest');
  assert.equal(hitTest(boxes, 40, 162, 2.3)?.kind, 'npc');
  assert.equal(hitTest(boxes, 90, 60, 2.3), null, 'sky / open ground falls through to steering');
  assert.equal(hitTest([], 90, 140, 2.3), null);
});

test('overlapping boxes: the one closest to the finger wins', () => {
  const a: TapBox = { kind: 'foe', id: 'foe', x: 90, y: 150, w: 20, h: 24, d: 10 };
  const b: TapBox = { kind: 'npc', id: 'npc', x: 100, y: 150, w: 10, h: 18, d: 8 };
  assert.equal(hitTest([a, b], 101, 143, 2.3)?.kind, 'npc');
  assert.equal(hitTest([a, b], 88, 140, 2.3)?.kind, 'foe');
});

test('tapping a monster the party meant to walk past makes it a fight it heads for', () => {
  const e: Engageable = { pick: { choice: 'ignore', why: 'trivial' }, passed: true, left: true, chase: { outcome: 'escaped' } };
  assert.equal(pullsParty(e, 20), false, 'untapped: only a group within 16 tiles pulls the party');
  engageOnTap(e);
  assert.equal(e.pick!.choice, 'fight');
  assert.equal(e.tapped, true);
  assert.equal(e.left, false);
  assert.equal(e.passed, false);
  assert.equal(e.chase, undefined);
  assert.equal(pullsParty(e, 20), true, 'tapped: the party charges it from further away');
  // An avoided (dangerous) group can be fought on purpose too.
  const d: Engageable = { pick: { choice: 'avoid', why: 'deadly' } };
  engageOnTap(d);
  assert.equal(d.pick!.choice, 'fight');
});

test('a tapped chest pulls the party from further away (the no-break path for chests)', () => {
  assert.equal(pullsParty({}, 12), true, 'a chest in range still pulls the party with no tap (idle)');
  assert.equal(pullsParty({}, 20), false);
  assert.equal(pullsParty({ tapped: true }, 20), true);
});

test('the gold crowned creature is the Golden Jelly, the Meadows rare, and it pays a jackpot', () => {
  const s = speciesById(GOLDEN_JELLY)!;
  assert.ok(s, 'species exists');
  assert.equal(s.rank, 'rare');
  assert.equal(s.trait, 'crown');
  assert.ok(raresOf(s.home).some(r => r.id === GOLDEN_JELLY));
  const jelly = rareBounty(GOLDEN_JELLY, 1);
  assert.equal(jelly.gems, 1, 'a Purple Gem every time');
  assert.ok(jelly.chests >= 8, 'a purse worth several chests');
  const other = rareBounty('phoenix-wisp', 1);
  assert.ok(other.chests < jelly.chests);
  assert.equal(rareBounty('phoenix-wisp', 4).gems, 1);
  assert.equal(rareBounty('phoenix-wisp', 5).gems, 0);
});

test('a rare hops away if left too long, unless it was tapped', () => {
  assert.equal(rareFlees(RARE_FLEE_S - 1, false), false);
  assert.equal(rareFlees(RARE_FLEE_S + 1, false), true);
  assert.equal(rareFlees(RARE_FLEE_S + 60, true), false);
});

test('travellers: names, their own lines, gifts on a cooldown', () => {
  const seen = new Set<string>();
  for (let n = 1; n <= 40; n++) {
    const who = npcOf(1234, n);
    assert.ok(NPC_KINDS.includes(who.spec));
    assert.match(who.name, /^\w+ the \w+$/);
    const line = npcLine(1234, n, who.spec.kind, { area: 'Soltir Meadows', dest: 'Brookmere', town: { name: 'Brookmere', dir: 'east' }, rare: 'Golden Jelly', level: 17 });
    assert.ok(line.length > 10);
    assert.ok(!/\{\w+\}/.test(line), `no unfilled slot: ${line}`);
    seen.add(line);
  }
  assert.equal(seen.size, 40, 'everyone says something different');
  // Each has their own story (folk-lines.ts); local news (the rare, a town) comes on a later chat.
  const later = Array.from({ length: 40 }, (_, n) => npcLine(1234, n + 1, npcOf(1234, n + 1).spec.kind, { area: 'Soltir Meadows', town: { name: 'Brookmere', dir: 'east' }, rare: 'Golden Jelly', level: 17 }, 2)).join(' ');
  assert.match(later, /Golden Jelly|Brookmere/);
  // Without context, lines still read (no dangling place names).
  const bare = npcLine(9, 3, 'farmer', { area: 'Briarwood', level: 3 });
  assert.ok(!/\{|undefined/.test(bare));
  // Gifts: never twice within the cooldown; off cooldown about one traveller in two.
  const now = 10_000_000;
  for (let n = 0; n < 20; n++) assert.equal(npcGift(now, now - 1000, 7, n), false);
  let gifts = 0;
  for (let n = 0; n < 200; n++) if (npcGift(now, now - NPC_GIFT_COOLDOWN - 1, 7, n)) gifts++;
  assert.ok(gifts > 60 && gifts < 140, `about half: ${gifts}`);
  assert.match(giftLine('bard', '120'), /120 gold/);
});

test('tap feedback: a short hop that settles', () => {
  assert.equal(bounce(-1), 1);
  assert.ok(bounce(0.17) > 1.1);
  assert.equal(bounce(1), 1);
});
