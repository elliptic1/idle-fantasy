// Todd 2026-12-11: "if I'm so good now, then if I fight an easy monster, that wouldn't really give me
// any more experience ... the amount of experience I get should be calculated from the difference
// between my level and the enemy's level. And if I'm much more advanced, then I'm not going to get
// any experience at all." Fight and idle XP fall with the level gap (economy.xpGap); none at the cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { fightXp } from '../src/combat';
import { noXpText, xpFloatText } from '../src/levelcap';
import { simulate } from '../tools/progress';

/** A mid-game party (Lv 30, renown 5: cap 42) and the encounter level whose foes are `gap` levels below it. */
function party(level = 30) {
  const g = E.newGame(0, 7); g.renown = 5; g.heroes.forEach(h => { h.level = level; });
  return g;
}
const levelBelow = (g: E.Game, gap: number) => {
  let lo = 0, hi = 12;
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (E.foeLevel(m) < E.partyLevel(g) - gap) lo = m; else hi = m; }
  return hi;
};

test('the curve: full at or below the foe, then 75% / 55% / 35% / 20% / 10%, nothing 6+ levels above', () => {
  const want: [number, number][] = [[-5, 1], [-1, 1], [0, 1], [1, 0.75], [2, 0.55], [3, 0.35], [4, 0.2], [5, 0.1], [6, 0], [9, 0], [40, 0]];
  for (const [gap, share] of want) assert.ok(Math.abs(E.gapShare(gap) - share) < 1e-9, `${gap} above: ${E.gapShare(gap)}`);
  for (let x = 0; x < 7; x += 0.25) assert.ok(E.gapShare(x + 0.25) <= E.gapShare(x), 'never rises with the gap');
  assert.ok(E.gapShare(5.5) > 0 && E.gapShare(5.5) < 0.1, 'smooth to zero, no floor');
});

test('party level is the average hero level; foe level is the level it fights at, on the hero scale', () => {
  const g = party(); g.heroes[0].level = 34; g.heroes[1].level = 26;
  assert.equal(E.partyLevel(g), 30);
  assert.ok(E.foeLevel(5.5 - E.HOME_LIFT * E.homeShare(5.5)) <= 27 + 1e-9 && E.foeLevel(5.5) === 27, 'danger 5.5 fights like Lv 27 (gen.levelOf)');
});

test('fight XP follows the gap: full when even, ~35% three levels up, 0 six or more up (no floor)', () => {
  const g = party();
  for (const [gap, share] of [[0, 1], [1, 0.75], [3, 0.35], [5, 0.1], [6, 0], [10, 0]] as const) {
    g.level = levelBelow(g, gap);
    const full = Math.round(E.xpMinutes(g, E.XP_MINUTES.fight));
    const xp = fightXp(g, g.level, [1]);
    assert.ok(Math.abs(xp - full * share) <= 1, `${gap} levels above: ${xp} XP of ${full} (${share})`);
  }
  g.level = levelBelow(g, 7);
  assert.equal(fightXp(g, g.level, [2, 1, 1], 2), 0, 'not even a big group with Haste pays from far below');
  g.level = levelBelow(g, -2);
  assert.equal(E.xpGap(g, g.level), 1, 'tougher foes: full XP');
});

test('idle XP comes from the area: scaled by the same gap, nothing where every foe is far below', () => {
  const g = party();
  g.level = levelBelow(g, 3);
  const r = E.rates(g);
  assert.ok(Math.abs(r.xp - r.xpRaw * 0.35) < 1e-9, 'idle rate x35% three levels up');
  assert.ok(Math.abs(E.idleXpPerMin(g) - E.baseXpPerMin(g) * 0.35) < 1e-9, 'the HUD rate shows it');
  g.level = levelBelow(g, 6.5);
  assert.equal(E.rates(g).xp, 0);
  assert.equal(E.idleRewards(g, 3600).xp, 0, 'an hour idling in weak lands: nothing');
  assert.ok(E.rates(g).xpRaw > 0, 'purchases (packs, Hurry) still use the rate before the gap');
});

test('at the level cap nothing is earned and nothing piles up', () => {
  const g = party(42);   // renown 5: cap 42, every hero there
  assert.equal(E.levelCap(g), 42);
  assert.ok(E.atLevelCap(g));
  g.level = levelBelow(g, -3);   // even tough foes
  assert.equal(fightXp(g, g.level, [1]), 0);
  assert.equal(E.xpMinutes(g, E.XP_MINUTES.first), 0, 'landmarks and other one-offs: 0');
  assert.equal(E.capOneOff(g, 500), 0, 'quests: 0');
  assert.equal(E.rates(g).xp, 0, 'idle: 0');
  const xp0 = g.xp, total0 = g.xpTotal;
  g.stamp = 1e12; g.pending = null;
  E.settleAbsence(g, 1e12 + 8 * 3600_000);
  E.collect(g);
  assert.equal(g.xp, xp0, 'an absence at the cap banks no XP');
  assert.equal(g.xpTotal, total0);
  // One hero below the cap: XP flows again.
  g.heroes[0].level = 41;
  assert.ok(!E.atLevelCap(g) && fightXp(g, g.level, [1]) > 0);
});

test('a fight that pays nothing says why in one short line', () => {
  const g = party();
  g.level = levelBelow(g, 8);
  assert.equal(xpFloatText(g, 0, E.format), 'Too strong here · no XP');
  assert.equal(xpFloatText(g, 12, E.format), '+12 XP');
  g.heroes.forEach(h => { h.level = 42; });
  assert.equal(noXpText(g), 'Max Lv 42 · no XP');
});

test('an absence in an outgrown area pays no XP but still gets its summary (the walk, the chests)', () => {
  // The day-7 pacing save (it has a world to walk), its heroes at Lv 50: under the Lv 54 cap, far above Lv ~34 lands.
  const g = structuredClone(simulate(7, 7, [7]).saves.get(7)!);
  g.heroes.forEach(h => { h.level = 50; });
  assert.ok(!E.atLevelCap(g) && E.xpGap(g, g.level) === 0);
  g.stamp = 1e12; g.pending = null;
  E.settleAbsence(g, 1e12 + 3 * 3600_000);
  assert.ok(g.pending, 'the away summary is kept');
  assert.equal(g.pending!.xp, 0);
  assert.ok(g.pending!.effective > 0 && (g.pending!.walked ?? 0) > 0 && (g.pending!.chests ?? 0) > 0, 'time, walk and chests still counted');
  assert.equal(xpFloatText(g, g.pending!.xp, E.format), 'Too strong here · no XP');
});
