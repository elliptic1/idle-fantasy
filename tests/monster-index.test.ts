// The monster index (docs/monsters.md) is generated from the roster: this fails when it is out of date.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monsterIndex } from '../tools/monster-index';
import { BODY_GROUPS, BODY_IDS } from '../src/monsters/bodies';

test('monster index: docs/monsters.md matches the roster', () => {
  assert.ok(readFileSync(new URL('../docs/monsters.md', import.meta.url), 'utf8') === monsterIndex(), 'docs/monsters.md is out of date: run npx tsx tools/monster-index.ts');
});

test('monster bodies: no two category files define the same body', () => {
  assert.equal(Object.values(BODY_GROUPS).reduce((n, g) => n + Object.keys(g).length, 0), BODY_IDS.length);
});
