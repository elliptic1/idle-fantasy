// Todd 2026-12-12: "These pop-up messages are always covering up something." The layout rules
// behind src/ui/overlayHost.ts (pure geometry, no DOM): a message goes in the free band the blockers
// leave, a panel gives way when no band is tall enough, modal windows queue, and a covered
// message's clock stops. The real-DOM check (tools/overlay-shot/run.mjs) is tests/overlay-dom.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ModalQueue, freeBands, holdsPopups, holdsToasts, intersects, placeBand, placeCard, sheetNaturalHeight, sheetReserve, surfaceOf, type Rect } from '../src/ui/overlayLayout';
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

test('a tall panel shrinks from its top edge by exactly the missing height', () => {
  const hudBottom = 60, h = 60;
  // Natural top right under the HUD: the panel gives way by the toast's height.
  assert.equal(sheetReserve(hudBottom, hudBottom + 8, h), h);
  // A short panel already leaves room: no change.
  assert.equal(sheetReserve(hudBottom, 400, h), 0);
  // After shrinking, the panel's top (HUD + 8 + reserve) leaves toast room above it.
  const r = sheetReserve(hudBottom, hudBottom + 8, h);
  const top = hudBottom + 8 + r;
  const placed = placeBand({ lo: hudBottom, hi: 915, blockers: [rect(top, 827), rect(835, 903)], h, gap: 4 });
  assert.ok(placed.top !== null && placed.top + h <= top - 4);
});

/**
 * The host's toast-room loop, as overlayHost.ts runs it every 150 ms: measure the open panel, work out
 * the reserve, set --toast-reserve (the panel's cap drops by it), lay out again. `content` is how tall
 * the panel's rows want to be; a stretching panel (Heroes) grows to whatever cap it is given.
 */
function runReserveLoop(o: { content: number; stretch: boolean; steps?: number }): number[] {
  const hudBottom = 60, toastH = 60, tabsTop = 827;
  const fullCap = tabsTop - (hudBottom + 8);   // 100% - --nav-h - --top-h
  let reserve = 0;
  const seen: number[] = [];
  for (let i = 0; i < (o.steps ?? 12); i++) {
    const cap = fullCap - reserve;
    const height = o.stretch ? cap : Math.min(o.content, cap);
    const clientH = height, scrollH = o.stretch ? height : Math.max(o.content, height);
    const natural = sheetNaturalHeight({ height, clientH, scrollH, cap, fullCap });
    reserve = Math.round(sheetReserve(hudBottom, tabsTop - Math.min(natural, fullCap), toastH));
    seen.push(tabsTop - (o.stretch ? fullCap - reserve : Math.min(o.content, fullCap - reserve)));   // the panel's top edge
  }
  return seen;
}

test('a panel that fills its window does not grow and shrink while a toast is up (Todd 2026-12-27)', () => {
  // The Heroes panel after a gear upgrade: its hero picture takes all the room it gets. Before the
  // fix the reserve read its shrunken height as "short panel", dropped, and the panel flashed.
  const tops = runReserveLoop({ content: 0, stretch: true });
  assert.equal(new Set(tops).size, 1, `panel top moved: ${tops.join(', ')}`);
  assert.ok(tops[0] >= 60 + 60 + 4, 'and the toast has room above it');
});

test('panels that do not stretch keep their sizes too: short ones untouched, tall ones give way once', () => {
  const short = runReserveLoop({ content: 300, stretch: false });
  assert.deepEqual(new Set(short), new Set([827 - 300]), 'a short panel never shrinks');
  const tall = runReserveLoop({ content: 2000, stretch: false });
  assert.equal(new Set(tall).size, 1, `tall panel moved: ${tall.join(', ')}`);
  // A panel exactly as tall as its window is taken to want it all: it gives way and stays put.
  const exact = runReserveLoop({ content: 827 - 68, stretch: false });
  assert.equal(new Set(exact).size, 1, `exact-fit panel moved: ${exact.join(', ')}`);
});

test('sheetNaturalHeight: overflow is measured; a panel at its cap wants the whole window', () => {
  assert.equal(sheetNaturalHeight({ height: 300, clientH: 250, scrollH: 250, cap: 700, fullCap: 760 }), 300);
  assert.equal(sheetNaturalHeight({ height: 700, clientH: 650, scrollH: 900, cap: 700, fullCap: 760 }), 950);
  assert.equal(sheetNaturalHeight({ height: 700, clientH: 650, scrollH: 650, cap: 700, fullCap: 760 }), 760);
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
