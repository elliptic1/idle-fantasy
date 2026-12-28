// Todd 2026-12-12: "These pop-up messages are always covering up something." The layout rules
// behind src/ui/overlayHost.ts (pure geometry, no DOM): a message goes in the free band the blockers
// leave, an open panel never gives way (the world's news waits behind it), modal windows queue, and a covered
// message's clock stops. The real-DOM check (tools/overlay-shot/run.mjs) is tests/overlay-dom.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ModalQueue, coversWorldToasts, freeBands, holdsPopups, holdsToasts, intersects, placeBand, placeCard, placeOverPanel, surfaceOf, type Rect } from '../src/ui/overlayLayout';
import { NoticeQueue } from '../src/notices';
import { CARD_MS, LootCards } from '../src/ui/lootCard';

const rect = (top: number, bottom: number, left = 0, right = 412): Rect => ({ left, right, top, bottom });
const H = 915;

test('freeBands cuts blockers out of the range', () => {
  assert.deepEqual(freeBands(0, 100, []), [[0, 100]]);
  assert.deepEqual(freeBands(0, 100, [{ top: 20, bottom: 40 }, { top: 30, bottom: 60 }]), [[0, 20], [60, 100]]);
  assert.deepEqual(freeBands(10, 100, [{ top: -5, bottom: 50 }, { top: 90, bottom: 200 }]), [[50, 90]]);
  assert.deepEqual(freeBands(0, 100, [{ top: 0, bottom: 100 }]), []);
});

test('intersects: touching edges are not an overlap', () => {
  assert.equal(intersects(rect(0, 10), rect(10, 20)), false);
  assert.equal(intersects(rect(0, 11), rect(10, 20)), true);
  assert.equal(intersects(rect(0, 10, 0, 5), rect(0, 10, 5, 9)), false);
});

test('a toast hugs the tab bar when nothing else is up', () => {
  const tabs = rect(835, 903);
  const r = placeBand({ lo: 140, hi: 915, blockers: [tabs], h: 60, gap: 4 });
  assert.deepEqual(r, { top: 835 - 4 - 60 });
});

test('with a panel open the toast goes above the panel, never over it (Todd: Quests claim toast)', () => {
  const sheet = rect(300, 827), tabs = rect(835, 903);
  const r = placeBand({ lo: 60, hi: 915, blockers: [sheet, tabs], h: 60, gap: 4 });
  assert.ok(r.top !== null);
  assert.ok(r.top + 60 <= sheet.top - 4, 'ends above the panel');
  assert.ok(r.top >= 60);
});

test('a hint above the tabs pushes the toast above the hint', () => {
  const r = placeBand({ lo: 140, hi: 915, blockers: [rect(835, 903), rect(790, 830)], h: 60, gap: 4 });
  assert.deepEqual(r, { top: 790 - 4 - 60 });
});

test('no band tall enough: the answer is how much is missing', () => {
  const r = placeBand({ lo: 60, hi: 915, blockers: [rect(100, 827), rect(835, 903)], h: 110, gap: 4 });
  assert.equal(r.top, null);
  assert.ok('deficit' in r && r.deficit > 0 && r.deficit <= 110);
});

test('hug top picks the highest band that fits', () => {
  const r = placeBand({ lo: 100, hi: 900, blockers: [rect(300, 400)], h: 80, gap: 0, hug: 'top' });
  assert.deepEqual(r, { top: 100 });
});

test('a panel reply with no free band sits just above the panel, below the safe area', () => {
  assert.equal(placeOverPanel(90, 42, 24), 44);
  assert.equal(placeOverPanel(54, 60, 0), 0);
});

test('panels cover the world\'s toasts; the open world and the full-screen map do not', () => {
  assert.deepEqual((['world', 'sheet', 'hero', 'map-full'] as const).map(coversWorldToasts), [false, true, true, false]);
});

test('news from the world waits behind an open panel and shows once it closes (Todd 2026-12-27)', () => {
  const q = new NoticeQueue();
  const found = { title: 'Discovered The Giant\'s Chair', detail: '', world: true }, reply = { title: 'Already best', detail: '' };
  q.cover(true, 0);
  assert.equal(q.push(found, 10), null, 'behind the panel');
  assert.equal(q.push(reply, 20), reply, 'the panel\'s own reply shows');
  assert.equal(q.tick(5000), 'hide');
  assert.equal(q.tick(60_000), null, 'still waiting, however long the panel is open');
  q.cover(false, 60_100);
  assert.equal(q.tick(60_100), found);
});

test('opening a panel takes a world toast off the screen; it returns only if barely seen', () => {
  const n = { title: 'Discovered', detail: '', world: true };
  for (const [seen, back] of [[100, n], [2000, null]] as const) {
    const q = new NoticeQueue();
    q.push(n, 0);
    assert.equal(q.cover(true, seen), true);
    assert.equal(q.current, null);
    q.cover(false, 9000);
    assert.equal(q.tick(9000), back);
  }
});

test('the item card takes the free band nearest its usual spot and keeps off buttons', () => {
  const camp = rect(200, 250);
  const top = placeCard({ lo: 140, hi: 820, blockers: [camp], h: 280, prefer: 0.3 * H + 140, gap: 6 });
  assert.ok(top !== null && top >= 250 + 6, 'below the camp button');
  assert.ok(top + 280 <= 820);
  assert.equal(placeCard({ lo: 140, hi: 400, blockers: [], h: 280, prefer: 300 }), null, 'too small: waits');
});

test('surfaces: takeovers hold toasts, every panel holds big pop-ups', () => {
  assert.equal(surfaceOf({}), 'world');
  assert.equal(surfaceOf({ sheet: true }), 'sheet');
  assert.equal(surfaceOf({ sheet: true, modal: true }), 'modal');
  assert.equal(surfaceOf({ blocking: true, modal: true }), 'blocking');
  assert.equal(surfaceOf({ sheet: true, mapFull: true }), 'map-full');
  assert.equal(holdsToasts('world'), false);
  assert.equal(holdsToasts('sheet'), false);
  assert.equal(holdsToasts('hero'), false);
  assert.equal(holdsToasts('modal'), true);
  assert.equal(holdsToasts('blocking'), true);
  assert.equal(holdsPopups('world'), false);
  assert.equal(holdsPopups('sheet'), true);
  assert.equal(holdsPopups('hero'), true);
});

test('modal windows queue instead of stacking', () => {
  const q = new ModalQueue<string>();
  assert.equal(q.request('a'), true);
  assert.equal(q.request('b'), false);
  assert.equal(q.request('c'), false);
  assert.equal(q.release('b'), null, 'a waiting window withdrawn: nothing opens');
  assert.equal(q.release('a'), 'c', 'the first one closed: the next waiting opens');
  assert.equal(q.current, 'c');
  assert.equal(q.release('c'), null);
  assert.equal(q.current, null);
  assert.equal(q.request('d'), true);
});

test('a toast hidden behind a window keeps its time (the clock stops)', () => {
  const q = new NoticeQueue();
  assert.ok(q.push({ title: 'A', detail: 'x' }, 1000));
  const until = q.until;
  // Covered from 1500 to 6500, ticked every 250 ms.
  for (let t = 1500; t <= 6500; t += 250) q.freeze(t);
  assert.ok(q.until - until >= 4500, 'the deadline moved by the covered time');
  assert.equal(q.tick(6500 + 100), null, 'still showing right after the window closes');
  assert.equal(q.tick(6500 + (until - 1500) + 300), 'hide');
});

test('freezing with nothing showing changes nothing', () => {
  const q = new NoticeQueue();
  q.freeze(100); q.freeze(5000);
  assert.ok(q.push({ title: 'B', detail: 'y' }, 6000));
  assert.equal(q.until, 6000 + 2500);
});

test('an item card waits behind a panel and keeps its time', () => {
  const c = new LootCards();
  const card = { kind: 'item', name: 'Sword' } as never;
  assert.ok(c.push(card, 0));
  const until = c.until;
  for (let t = 200; t <= 10_000; t += 200) c.freeze(t);
  assert.ok(c.until >= until + 9000);
  assert.equal(c.tick(10_100), null);
  assert.equal(c.until > 10_100 && c.until - 10_100 <= CARD_MS, true);
});


test('the "While you were away" window is a blocking modal: toasts wait behind it (Todd 2026-12-12, "still overlap")', () => {
  const away = surfaceOf({ sheet: true, away: true });
  assert.equal(away, 'modal');
  assert.equal(holdsToasts(away), true);
  assert.equal(holdsPopups(away), true);
  // An ordinary panel is still a sheet: toasts go above it, they are not held.
  assert.equal(surfaceOf({ sheet: true }), 'sheet');
  assert.equal(holdsToasts(surfaceOf({ sheet: true })), false);
  // A window found generically (dialog / aria-modal) is a modal too.
  assert.equal(holdsToasts(surfaceOf({ modal: true, sheet: true })), true);
  assert.equal(holdsToasts(surfaceOf({ blocking: true, away: true })), true);
});
