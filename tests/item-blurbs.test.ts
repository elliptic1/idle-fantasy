// Todd (2026-12-10): the found-item card shows a quick ~five-word description. Every base item in
// the forge's catalog has its own line (6 words or fewer), and every type and slot has a fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, ITEM_NOUNS, TYPES } from '../src/sprite-forge.js';
import { ITEM_BLURBS, itemBlurb, SLOT_BLURBS, TYPE_BLURBS } from '../src/ui/itemBlurbs';

const words = (s: string) => s.trim().split(/\s+/).length;

test('every catalog item has a description of 6 words or fewer', () => {
  const nouns = Object.values(ITEM_NOUNS).flat();
  assert.ok(nouns.length >= 40, `catalog ${nouns.length}`);
  for (const n of nouns) {
    const b = ITEM_BLURBS[n];
    assert.ok(b, `no description for ${n}`);
    assert.ok(words(b) <= 6, `${n}: "${b}" is ${words(b)} words`);
  }
  for (const b of [...Object.values(ITEM_BLURBS), ...Object.values(TYPE_BLURBS), ...SLOT_BLURBS]) assert.ok(words(b) >= 2 && words(b) <= 6, b);
});

test('a generic fallback exists for every type and every slot', () => {
  for (const t of TYPES) assert.ok(TYPE_BLURBS[t], `no fallback for ${t}`);
  assert.equal(itemBlurb('Nonexistent Thing', 'ring', 2), TYPE_BLURBS.ring);
  for (let slot = 0; slot < 12; slot++) assert.equal(itemBlurb(undefined, undefined, slot), SLOT_BLURBS[slot % 3]);
  assert.equal(itemBlurb('Capelet', 'cloak', 2), 'Light, warm, and lucky.');
});

test('the forge only names items that are in the catalog', () => {
  for (const t of TYPES) for (let s = 0; s < 12; s++) for (const lvl of [1, 5, 20, 80, 400, 2000]) for (const tier of [0, 1, 3, 6, 8]) {
    const it = generate(`blurb${s}`, t, lvl, tier);
    assert.ok(ITEM_NOUNS[t].includes(it.noun), `${t} named a ${it.noun}`);
  }
});
