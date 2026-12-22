// Todd (11:00 PM): "Walk to Brookmere" (quest tracker) and "Brookmere · 4 min" (travel pin) said the
// same thing twice; they are one line now, "→ Brookmere · 4 min".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trackerRepeatsDest, trackerText } from '../src/quests/cards';
import type { Quest } from '../src/quests/types';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const q = (o: Partial<Quest['steps'][number]>, state: Quest['state'] = 'active') =>
  ({ id: 'q', state, step: 0, steps: [{ kind: 'reach', count: 1, label: 'Walk to Brookmere', ...o }], progress: 0, source: 'main', title: 'T' } as unknown as Quest);

test('one travel line: a "go there" step is folded into the → line', () => {
  assert.equal(trackerRepeatsDest(q({}), 'Brookmere', 'Brookmere'), true);
  assert.equal(trackerRepeatsDest(q({}), 'brookmere ', 'Brookmere'), true, 'case/space insensitive');
});

test('the quest line stays when it says something the travel line does not', () => {
  assert.equal(trackerRepeatsDest(q({}), 'Brookmere', 'Ashford'), false, 'different place');
  assert.equal(trackerRepeatsDest(q({ kind: 'kill', count: 5, label: 'Defeat 5 slimes near Brookmere' }), 'Brookmere', 'Brookmere'), false, 'a count');
  assert.equal(trackerRepeatsDest(q({}, 'ready'), 'Brookmere', 'Brookmere'), false, 'ready to claim');
  assert.equal(trackerRepeatsDest(q({}), null, 'Brookmere'), false, 'no place');
  assert.equal(trackerRepeatsDest(q({}), 'Brookmere', ''), false, 'not walking anywhere');
  assert.equal(trackerRepeatsDest(null, 'Brookmere', 'Brookmere'), false);
});

test('the quest line is the step on the card, short enough to read, with a count only when there is one', () => {
  const base = { source: 'story' } as Partial<Quest>;
  assert.equal(trackerText({ ...q({ kind: 'clear', label: 'Defeat the last warden at Ruins of Gullspire (you must be there)' }), ...base, have: 0 }),
    '✦ Defeat the last warden at Ruins of Gullspire');
  assert.equal(trackerText({ ...q({ kind: 'kill', count: 5, label: 'Defeat 5 slimes' }), ...base, have: 2 }), '✦ Defeat 5 slimes · 2/5');
});

test('the travel pin reads "→ name · eta", ellipsized, with Hurry beside it', () => {
  const main = src('src/main.ts');
  assert.match(main, /const text = `\\u2192 \$\{d\.name\} · \$\{destEta\.text\}`/);
  const css = src('src/style.css');
  assert.match(css, /\.dest-pin span\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(css, /\.dest-pin \.dest-eta\s*\{[^}]*flex:\s*none/, 'the travel time never shrinks; only the name ellipsizes');
  assert.match(main, /querySelector\('\.dest-eta'\)!\.textContent = ` · \$\{destEta\.text\}`/);
  assert.match(src('index.html'), /class="dest-row"[\s\S]*id="dest"[\s\S]*id="hurry"/);
});
