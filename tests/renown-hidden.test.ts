// Todd (11:00 PM): take Renown out of the player's view (the HUD counter, its progress bar and the
// word itself) while keeping g.renown's mechanics (level cap, gear cap, unlocks, early offline cap).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { milestoneFoeLevel } from '../src/bigworld/gen';
import * as E from '../src/economy';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(f) ? [p] : []; });
}

test('no player-facing text says Renown (strings, HUD, aria labels)', () => {
  const root = new URL('../', import.meta.url).pathname;
  const hits: string[] = [];
  for (const f of [...files(join(root, 'src')), join(root, 'index.html')]) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const code = l.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '').replace(/\/\*.*?\*\//g, '');
      // Only quoted text counts (identifiers such as g.renown / questOrRenown are mechanics, not wording).
      // A bare 'renown' literal is an internal tag (analytics trigger), not shown text; ${…} holds code.
      for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) if (m[2] !== 'renown' && /renown/i.test(m[2].replace(/\$\{[^}]*\}/g, ''))) hits.push(`${f.slice(root.length)}:${i + 1}: ${m[0]}`);
    });
  }
  assert.deepEqual(hits.filter(h => !/localStorage|save|\bkey\b/i.test(h)), []);
});

test('the renown progress bar and its HUD chip text are gone', () => {
  const html = src('index.html');
  assert.ok(!/id="journey"/.test(html), 'no #journey progress');
  assert.ok(!/toward the next renown/i.test(html));
  const main = src('src/main.ts');
  assert.ok(!/byId<HTMLProgressElement>\('journey'\)/.test(main));
  assert.ok(!/`Renown/.test(main));
});

test('renown still works under the hood: caps rise with the toughest win', () => {
  const g = E.newGame(0, 3);
  const cap0 = E.levelCap(g), gear0 = E.gearCap(g);
  g.renown = 4;
  assert.equal(E.levelCap(g), Math.min(65, 12 + 6 * 4));
  assert.equal(E.gearCap(g), 10 + 12 * 4);
  assert.ok(E.levelCap(g) > cap0 && E.gearCap(g) > gear0);
});

test('milestones are told as the monster level the player sees', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(milestoneFoeLevel), [1, 2, 5, 10, 15, 20, 25]);
  for (let r = 1; r < 12; r++) assert.ok(milestoneFoeLevel(r) >= milestoneFoeLevel(r - 1));
  assert.doesNotMatch(src('src/world.ts'), /title: `?'?Renown/);
});
