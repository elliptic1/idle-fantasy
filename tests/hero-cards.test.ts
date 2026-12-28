// t387u: the Heroes screen shows each hero once, on one card: name, job, level, HP bar, four
// icon stats, the XP toward the next level and, since the job
// milestones (2026-12-10), the next job ability by level instead of a job-level button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { classChange } from '../src/jobs/progression';
import { CARD_STATS, heroCardModel, heroCards } from '../src/ui/heroCards';

test('one card per hero, each with name, job, level, HP and four icon stats', () => {
  const g = E.newGame(0, 7);
  const cards = heroCards(g);
  assert.equal(cards.length, g.heroes.length);
  assert.deepEqual(cards.map(c => c.name), E.heroNames);
  assert.equal(new Set(cards.map(c => c.name)).size, cards.length, 'each hero appears once');
  for (const c of cards) {
    assert.ok(c.job.length > 0);
    assert.equal(c.level, 1);
    assert.ok(c.hp.max > 0 && c.hp.now === c.hp.max, 'missing party HP = full');
    assert.equal(c.stats.length, 4);
    assert.deepEqual(c.stats.map(s => s.icon), CARD_STATS.map(s => s.icon));
    for (const s of c.stats) assert.match(s.text, /^[\d.,]+[KMB]?$/, 'numbers only on the card');
  }
  g.hp = 0.5;
  const half = heroCardModel(g, 0);
  assert.equal(half.hp.now, Math.round(half.hp.max / 2));
});

test('XP toward the next level, "Max level" at the bound; no level button (Todd 2026-12-27)', () => {
  const g = E.newGame(0, 7), need = E.levelCost(1);
  assert.equal(heroCardModel(g, 0).xp.text, `0 / ${E.format(need)} XP`, 'a save without hero XP reads as 0');
  E.earnXp(g, need * 2);   // half a level each
  const half = heroCardModel(g, 0);
  assert.deepEqual([half.level, half.xp.frac, half.xp.text], [1, 0.5, `${E.format(need / 2)} / ${E.format(need)} XP`]);
  assert.match(half.xp.label, /XP to level 2$/);
  assert.equal('levelBtn' in half, false);
  g.heroes[0].level = E.levelCap(g);
  assert.deepEqual([heroCardModel(g, 0).xp.text, heroCardModel(g, 0).xp.frac], ['Max level', 1]);
});

test('the card is text only: HP and XP share a row, the next ability wraps under the stats when narrow', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const rule = (sel: string) => css.match(new RegExp(`^${sel.replace('.', '\\.')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';
  assert.match(css, /\.hero-card \{\s*display: grid; grid-template-columns: minmax\(0, 1fr\);/, 'text only (the hero is above it), no button column');
  assert.match(rule('.hc-meters'), /grid-template-columns: 1fr 1fr/);
  assert.match(rule('.hc-line'), /flex-wrap: wrap/, 'never over the stats');
  const ui = readFileSync(new URL('../src/jobs/ui.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /Job level cap|JL \$\{|Job level up/, 'no job-level chips or buttons (job milestones)');
  assert.match(ui, /PixelModal\('Levels and jobs'\)/);
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /xpHereInfo\(game\)/, 'the Heroes strip says how much the lands here teach (xphint.ts; no level cap)');
});

test('job milestones: the card shows the next job ability and its level ("Lv 5: Sunder")', () => {
  const g = E.newGame(0, 7);
  const m = heroCardModel(g, 0); // Mira, Warrior, Lv 1
  assert.deepEqual(m.next && { lv: m.next.lv, name: m.next.name }, { lv: 'Lv 5', name: 'Sunder' });
  g.heroes[0].level = 12;
  assert.deepEqual(heroCardModel(g, 0).next && heroCardModel(g, 0).next!.lv, 'Lv 20', 'Brace (Lv 10) is learned at 12');
  g.renown = 10; g.heroes[0].level = 60;
  assert.equal(heroCardModel(g, 0).next, null, 'every base ability by Lv 30 (class-change ones need the class change)');
  assert.equal(heroCardModel(g, 0).classChangePending, true);
  classChange(g, true);
  const promoted = heroCardModel(g, 0);
  assert.equal(promoted.classChangePending, false);
  assert.equal(promoted.next?.lv, 'Lv 65');
  assert.equal(promoted.next?.name, 'Warforge');
});
