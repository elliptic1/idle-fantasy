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
