// t416u: the Bestiary save block (old saves migrate), page and book gems, and the map hook.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOME, HOME_COUNT, HOMES, SPECIES, speciesOf } from '../src/monsters/species';
import { bestiary, BOOK_GEMS, bookProgress, hasUndiscoveredMonsters, ISLE_GEMS, PAGE_GEMS, pageProgress, placeMonsters, seeMonster, undiscoveredMonsters, winMonster } from '../src/monsters/bestiary';
import { loadSave, newGame, SAVE_KEY } from '../src/economy';
import { gemCount } from '../src/gems';

test('bestiary: an old save (no bestiary block) loads clean, and meeting monsters fills it in', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  const old = newGame(Date.now(), 4242) as any;
  delete old.modules;
  store.set(SAVE_KEY, JSON.stringify(old));
  const g = loadSave(storage, Date.now());
  assert.deepEqual(bestiary(g), { seen: {}, won: {}, paid: [], all: false, version: 1 });
  const first = seeMonster(g, 'puffcap')!;
  assert.ok(first.first);
  assert.ok(!seeMonster(g, 'puffcap')!.first);
  winMonster(g, 'puffcap');
  // It persists through a save and reload.
  store.set(SAVE_KEY, JSON.stringify(g));
  const g2 = loadSave(storage, Date.now());
  assert.equal(bestiary(g2).seen.puffcap, 2);
  assert.equal(bestiary(g2).won.puffcap, 1);
  // A damaged block is repaired, not trusted.
  g2.modules!.bestiary = { version: 1, seen: { puffcap: 3, nope: 5, 'thorn-beetle': -2 }, won: 'junk', paid: [1, 99, 'x'], all: 1 };
  assert.deepEqual(bestiary(g2).seen, { puffcap: 3 });
  assert.deepEqual(bestiary(g2).paid, [1]);
  assert.deepEqual(bestiary(g2).won, {});
  assert.equal(bestiary(g2).all, false);
  assert.equal(seeMonster(g2, 'not-a-monster'), null);
});

test('bestiary: completing a page pays its gems once; the whole book pays more; the map hook counts unseen locals', () => {
  const g = newGame(Date.now(), 4242);
  const gems0 = gemCount(g);
  const page = speciesOf(2);
  assert.ok(hasUndiscoveredMonsters(g, { palette: 2, sea: false }));
  assert.equal(undiscoveredMonsters(g, { palette: 2, sea: false }), page.filter(s => s.rank !== 'boss').length);
  page.slice(0, -1).forEach(s => assert.equal(seeMonster(g, s.id)!.page, undefined));
  const last = seeMonster(g, page[page.length - 1].id)!;
  assert.deepEqual(last.page, { home: 2, gems: PAGE_GEMS });
  assert.equal(gemCount(g), gems0 + PAGE_GEMS);
  assert.equal(seeMonster(g, page[0].id)!.page, undefined, 'paid once');
  assert.ok(!hasUndiscoveredMonsters(g, { palette: 2, sea: false }));
  assert.deepEqual(pageProgress(g, 2), { seen: page.length, total: page.length });
  let book = 0, gems = gemCount(g);
  for (const s of SPECIES) { const r = seeMonster(g, s.id)!; if (r.book) book += r.book.gems; if (r.page) gems += r.page.gems; }
  assert.equal(book, BOOK_GEMS);
  assert.equal(gemCount(g), gems + BOOK_GEMS);
  assert.deepEqual(bookProgress(g), { seen: SPECIES.length, total: SPECIES.length });
  assert.equal(bestiary(g).paid.length, HOME_COUNT);
  // Gem rewards stay small (gems are rare): every page plus the book is well under 30 gems.
  const total = HOMES.reduce((n, _, h) => n + (h === HOME.Isle ? ISLE_GEMS : PAGE_GEMS), 0) + BOOK_GEMS;
  assert.ok(total <= 25, `${total} gems`);
});

test('Map hook: placeMonsters counts a place\'s page; the isle places use the isle page', () => {
  const g = newGame(7);
  const land = placeMonsters(g, { palette: 3, sea: false }, 'town:1');
  assert.equal(land.home, 3);
  assert.equal(land.total, speciesOf(3).filter(s => s.rank !== 'boss').length);
  assert.equal(land.unseen, land.total);
  seeMonster(g, speciesOf(3).find(s => s.rank === 'local')!.id);
  assert.equal(placeMonsters(g, { palette: 3, sea: false }).met, 1);
  assert.equal(placeMonsters(g, { palette: 3, sea: true }).home, HOME.Sea);
  assert.equal(placeMonsters(g, { palette: 3, sea: true }, 'isle:mistveil').home, HOME.Isle);
});
