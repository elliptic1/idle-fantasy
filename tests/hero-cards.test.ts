// t387u: the Heroes screen shows each hero once, on one card: name, job, level, HP bar, four
// icon stats, and the hero-level and job-level buttons (cost, Max, greyed when unaffordable).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { CARD_STATS, heroCardModel, heroCards } from '../src/ui/heroCards';
import { jobLevelCost } from '../src/jobs/progression';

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

test('level and job-level buttons: cost text, greyed when unaffordable, Max at the cap', () => {
  const g = E.newGame(0, 7);
  g.xp = 0;
  const poor = heroCardModel(g, 0);
  assert.equal(poor.levelBtn.text, `${E.format(E.levelCost(1))} XP`);
  assert.equal(poor.levelBtn.what, 'Level up');
  assert.equal(poor.jobBtn.what, 'Job level up');
  assert.equal(poor.levelBtn.disabled, true);
  assert.equal(poor.jobBtn.text, `${E.format(jobLevelCost(1, poor.jl))} XP`);
  assert.equal(poor.jobBtn.disabled, true);
  assert.match(poor.levelBtn.label, /^Level up Mira to 2 for .* XP$/);
  g.xp = 1_000_000;
  const rich = heroCardModel(g, 0);
  assert.equal(rich.levelBtn.disabled, false);
  assert.equal(rich.jobBtn.disabled, false);
  g.heroes[0].level = E.levelCap(g);
  const capped = heroCardModel(g, 0);
  assert.equal(capped.levelBtn.text, 'Max');
  assert.equal(capped.levelBtn.capped, true);
  assert.equal(capped.levelBtn.disabled, true);
});

test('Todd 2026-12-10: card buttons sit in their own row (never over the HP or stats) and say what they do', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const rule = (sel: string) => css.match(new RegExp(`^${sel.replace('.', '\\.')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';
  assert.match(css, /\.hero-card \{\s*display: grid; grid-template-columns: auto minmax\(0, 1fr\);/, 'two columns: portrait and text, no button column');
  assert.match(rule('.hc-acts'), /grid-column: 1 \/ -1/, 'the buttons span the card under the text');
  assert.match(rule('.hc-btn'), /min-height: 44px/, 'big tap targets');
  const ui = readFileSync(new URL('../src/jobs/ui.ts', import.meta.url), 'utf8');
  assert.match(ui, /Job level cap \$\{/);
  assert.match(ui, /PixelModal\('Levels and job levels'\)/);
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /`Level cap \$\{levelCap\(game\)\}`/);
});
