// Todd 2026-12-27: no party XP total at the top of the screen. XP goes to each hero, who levels on
// their own, so the HUD keeps only gold and Purple Gems. The total stays in the save (g.xpTotal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the HUD ledger shows gold and Purple Gems, not the XP total', () => {
  const html = src('index.html');
  const ledger = html.match(/<div class="ledger">([\s\S]*?)\n {8}<\/div>/)?.[1] ?? '';
  assert.match(ledger, /id="gold"/);
  assert.match(ledger, /id="gem-count"/);
  assert.doesNotMatch(html, /id="xp"|xp-cell|title="Experience"/);
});

test('nothing writes or pulses the removed #xp counter', () => {
  const main = src('src/main.ts');
  assert.doesNotMatch(main, /byId\('xp'\)|pulseStat\('xp'\)/);
  assert.doesNotMatch(src('src/style.css'), /\.xp-cell/);
});
