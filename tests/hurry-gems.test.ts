// 2026-12-10 (Todd): "On the hurry screen, I would like to be able to have a button there that will take
// me to the shop to buy more purple gems." The Hurry popup gets "+ Get more gems" beside the balance,
// opening the Purple Gems sheet at its gem packs; an option the player cannot afford says "Need N more"
// and its tap points at that button instead of spending anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HURRY_GET_GEMS, hurryNeedText, hurryShort, hurryTap } from '../src/hurry';
import { hurryOptions } from '../src/gems';

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const fnBody = (name: string) => {
  const at = main.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `main.ts has ${name}()`);
  return main.slice(at, main.indexOf('\n}\n', at));
};

test('get more gems: the button label and its target (Purple Gems sheet, gem packs section)', () => {
  assert.equal(HURRY_GET_GEMS.label, '+ Get more gems');
  assert.equal(HURRY_GET_GEMS.panel, 'gems');
  assert.equal(HURRY_GET_GEMS.anchor, 'gem-packs');
});

test('get more gems: the Hurry popup shows it on the balance row, and it opens the gem packs', () => {
  assert.match(fnBody('showHurry'), /content\.append\(hurryGemBar\(\)\)/, 'Hurry uses the balance row with the button');
  const bar = fnBody('hurryGemBar');
  assert.match(bar, /gemBar\(\)/);
  assert.match(bar, /HURRY_GET_GEMS\.label/);
  assert.match(bar, /openGemPacks\(\)/);
  const open = fnBody('openGemPacks');
  assert.match(open, /showGems\(/, 'opens the Purple Gems sheet (closing Hurry)');
  assert.match(open, /HURRY_GET_GEMS\.anchor/, 'scrolls to the gem packs');
  // The gem packs heading carries the anchor id.
  assert.match(fnBody('showGems'), /packsHead\.id = HURRY_GET_GEMS\.anchor/);
  assert.ok(fnBody('showGems').indexOf('packsHead') < fnBody('showGems').indexOf('gemPackRow'), 'heading sits above the packs');
});

test('need N more: the shortfall and hint for each option', () => {
  const [skip, arrive] = [{ gems: 28 }, { gems: 82 }];
  assert.equal(hurryShort(15, skip), 13);
  assert.equal(hurryShort(15, arrive), 67);
  assert.equal(hurryNeedText(15, skip), 'Need 13 more');
  assert.equal(hurryNeedText(15, arrive), 'Need 67 more');
  assert.equal(hurryNeedText(28, skip), null, 'exactly enough is affordable');
  assert.equal(hurryNeedText(100, arrive), null);
  assert.equal(hurryShort(-5, skip), 28, 'a bad balance counts as 0');
});

test('unaffordable tap: points at the shop button, never the confirm step (nothing spent)', () => {
  for (const o of hurryOptions(30 * 3600)) {
    assert.equal(hurryTap(o.gems - 1, o), 'get-gems', `${o.label} one gem short`);
    assert.equal(hurryTap(0, o), 'get-gems');
    assert.equal(hurryTap(o.gems, o), 'confirm');
  }
  const rows = fnBody('showHurry');
  assert.match(rows, /hurryNeedText\(gemCount\(game\), q\)/, 'each option row gets the "Need N more" hint');
  assert.match(rows, /hurryTap\(gemCount\(game\), q\) === 'get-gems'\) \{ nudgeGetGems\(\); return; \}/, 'an unaffordable tap only nudges the button');
  assert.doesNotMatch(fnBody('nudgeGetGems'), /spendGems|applyHurry/);
});
