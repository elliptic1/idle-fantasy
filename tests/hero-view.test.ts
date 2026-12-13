// Heroes panel (Todd, 705174a): the big Hero status sprite and the compact jobs chips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { heroScale } from '../src/ui/heroScale';
import { PORTRAIT_BOX } from '../src/party';
import { classChangeChip } from '../src/jobs/progression';

test('hero view: an integer scale that fits a 360x800 phone, about half the height', () => {
  for (const dpr of [1, 2, 2.625, 3]) {
    const { k, css } = heroScale(340, 760, dpr, PORTRAIT_BOX.w);
    assert.ok(Number.isInteger(k) && k >= 1);
    assert.ok(css <= 340 * 0.92 + 1, `css ${css} fits the width at dpr ${dpr}`);
    assert.ok(css >= 760 * 0.3, `css ${css} is big at dpr ${dpr}`);
  }
});

test('jobs chips: the class-change chip names what is missing', () => {
  const g = E.newGame(0, 7);
  const t = classChangeChip(g);
  assert.ok(t && t.startsWith('Class change:'));
  assert.ok(!t.includes('✦'));
});

// t295u: the redesigned Hero view (big framed stage, stat bars).
import { heroStats, stageScale, bestTier, STAT_KEYS } from '../src/ui/heroStats';

test('hero stage: integer scale puts the hero at about 2/3 of the stage width on 360 and 412 phones', () => {
  const heroW = 52, heroH = 70; // backing px of the idle pose's drawn bounds (2x sprite)
  for (const [w, h, dpr] of [[340, 352, 3], [392, 402, 2.625], [340, 352, 2]] as const) {
    const devW = Math.floor(w * dpr), devH = Math.floor(h * dpr);
    const k = stageScale(devW, devH * 0.74, heroW, heroH, 0.68, 1);
    assert.ok(Number.isInteger(k) && k >= 1);
    const share = heroW * k / devW;
    assert.ok(share <= 0.68 + 1e-9 && share >= 0.45, `share ${share.toFixed(2)} at ${w}@${dpr}`);
    assert.ok(heroH * k <= devH * 0.74 + 1e-9);
  }
});

test('hero stats: five bars, fractions in (0,1], the strongest hero fills each bar', () => {
  const g = E.newGame(0, 7);
  for (let i = 0; i < g.heroes.length; i++) {
    const s = heroStats(g, i);
    assert.deepEqual(s.map(x => x.key), [...STAT_KEYS]);
    for (const x of s) assert.ok(x.frac > 0 && x.frac <= 1 && Number.isFinite(x.value), `${x.key} ${x.frac}`);
    assert.ok(bestTier(g, i) >= 1);
  }
  for (const k of STAT_KEYS) assert.ok(g.heroes.some((_, i) => heroStats(g, i).find(x => x.key === k)!.frac === 1), k);
});
