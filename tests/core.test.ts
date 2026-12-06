import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { generate, TYPES, LEVEL_TIERS } from '../src/sprite-forge.js';
import { bounty, buy, collect, cost, income, newGame, output, readSave, region, settleAbsence } from '../src/economy';

test('forge matches the reference pixels, kind buffer, and names for all tiers', () => {
  const html = readFileSync(new URL('../design/sprite-forge.html', import.meta.url), 'utf8');
  const ref = {};
  runInNewContext(html.match(/<script id="forge">([\s\S]*?)<\/script>/)![1], ref);
  for (const seed of ['alpha', 'zeta-9', '12345']) {
    for (const type of TYPES) {
      const seen = new Set();
      for (const level of LEVEL_TIERS) {
        const actual = generate(seed, type, level);
        const expected = (ref as { SpriteForge: { generate: typeof generate } }).SpriteForge.generate(seed, type, level);
        const key = Buffer.from(actual.pixels).toString('base64');
        assert.equal(key, Buffer.from(expected.pixels).toString('base64'));
        assert.equal(actual.name, expected.name);
        assert.deepEqual(Buffer.from(actual.kind), Buffer.from(expected.kind));
        assert.ok(actual.kind.filter(k => k === 1).length >= 15);
        for (let i = 0; i < actual.size; i++) {
          for (const j of [i, i * actual.size, (i + 1) * actual.size - 1, (actual.size - 1) * actual.size + i]) {
            assert.notEqual(actual.kind[j], 1);
          }
        }
        assert.ok(!seen.has(key));
        seen.add(key);
      }
      assert.deepEqual(generate(seed, type, 51).pixels, generate(seed, type, 54).pixels);
    }
  }
});

test('buying charges one row and applies economy milestones and gear tiers', () => {
  const game = newGame(100);
  assert.equal(cost(0, 1), 12);
  assert.equal(income(game), 0.02);
  assert.ok(buy(game, 0));
  assert.equal(game.coins, 12);
  assert.equal(income(game), 0.04);
  assert.equal(buy(game, 0), false);
  assert.equal(output(0, { level: 25, tier: 2 }), 1.5);
  game.total = 9_999;
  assert.equal(region(game), 0);
  assert.equal(bounty(game), 1.25);
  game.total++;
  assert.equal(region(game), 1);
  assert.equal(bounty(game), 5);
});

test('offline cap applies, pending earnings survive reload, and Collect is idempotent', () => {
  const game = newGame(1_000);
  assert.ok(buy(game, 0));
  settleAbsence(game, 120_000);
  assert.equal(game.pending, null);
  const then = 40_000_000;
  settleAbsence(game, then);
  assert.deepEqual(game.pending, { seconds: 7200, coins: 172 });
  const loaded = readSave(JSON.stringify(game), then);
  assert.deepEqual(loaded.pending, game.pending);
  assert.ok(collect(loaded));
  assert.ok(!collect(loaded));
  assert.equal(loaded.coins, 184);
  assert.equal(readSave(JSON.stringify(loaded), then).pending, null);
});

test('backwards clock leaves the high-water timestamp intact', () => {
  const game = newGame(450_000);
  settleAbsence(game, 1);
  assert.equal(game.stamp, 450_000);
  assert.equal(game.pending, null);
  assert.equal(readSave('{', 321).stamp, 321);
});
