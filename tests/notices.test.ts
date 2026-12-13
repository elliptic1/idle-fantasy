// t379u (Todd: after steering, a "walk there was cancelled" message stayed up for a really long time
// and could not be closed) and t392u (the drag hint goes away for good after the first drag).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { NOTICE_LONG_MS, NOTICE_MS, NoticeQueue, QUEUE_MAX } from '../src/notices';
import { showDragHint } from '../src/hints';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const a = { title: 'Heading changed', detail: 'Walk there stopped.' };
const b = { title: 'Treasure!', detail: 'A chest.', tone: 'loot' };

test('a notice times out on its own after about 2.5 s (toned ones a little longer)', () => {
  const q = new NoticeQueue();
  assert.equal(q.push(a, 0), a);
  assert.equal(q.tick(NOTICE_MS - 1), null);
  assert.equal(q.tick(NOTICE_MS), 'hide');
  assert.ok(NOTICE_MS >= 2000 && NOTICE_MS <= 3000);
  assert.equal(q.push(b, 10_000), b);
  assert.equal(q.tick(10_000 + NOTICE_LONG_MS), 'hide');
});

test('a tap closes it at once, and the next waiting notice takes its place', () => {
  const q = new NoticeQueue();
  q.push(a, 0);
  q.push(b, 100);                       // waits behind a
  assert.equal(q.dismiss(200), b);
  assert.equal(q.dismiss(300), 'hide');
  assert.equal(q.current, null);
});

test('the same notice is never stacked or repeated, however often its event fires', () => {
  const q = new NoticeQueue();
  let shown = 0;
  // An event firing every frame for 10 s (the old bug: a cancel each tick queued another toast).
  for (let t = 0; t < 10_000; t += 16) { if (q.push(a, t) === a) shown++; q.tick(t); }
  assert.ok(shown <= 3, `shown ${shown} times in 10 s`);
  assert.equal(q.queue.length, 0, 'no copies waiting');
  // And the screen is clear soon after the event stops.
  assert.equal(q.tick(10_000 + NOTICE_MS + 1), 'hide');
});

test('the queue is short: a burst of different notices never piles up minutes of toasts', () => {
  const q = new NoticeQueue();
  for (let i = 0; i < 50; i++) q.push({ title: `n${i}`, detail: '' }, i);
  assert.ok(q.queue.length <= QUEUE_MAX);
  let t = 100, n = 0;
  while (q.current && n++ < 20) { t += NOTICE_MS; q.tick(t); }
  assert.equal(q.current, null);
  assert.ok(t < 100 + (QUEUE_MAX + 2) * NOTICE_MS);
});

function makeWorld() {
  const g = E.newGame(0, 4242);
  const toasts: string[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  return { w, g, W, toasts };
}

test('steering over the story walk takes over quietly; it never re-cancels every frame', () => {
  const { w, g, toasts } = makeWorld();
  const p = w.ahead(400, 1);
  w.setDestination({ id: 'story-x', name: 'Story Place', p, story: true });
  for (let f = 0; f < 30 * 4; f++) {
    w.update(1 / 30, 1);
    // The quest engine re-asserts the story destination every tick (engine.steerStory).
    w.setDestination({ id: 'story-x', name: 'Story Place', p, story: true });
  }
  assert.equal(toasts.filter(t => /Course|Heading/.test(t)).length, 0, `toasts: ${toasts.join(', ')}`);
  assert.equal(g.world!.dest?.id, 'story-x', 'the story walk resumes when the player lets go');
});

test('steering off a Map "Walk there" ends it with one short note per drag', () => {
  const { w, g, toasts } = makeWorld();
  w.setDestination({ id: 'map-x', name: 'Somewhere', p: w.ahead(400, 1) });
  for (let f = 0; f < 30 * 4; f++) w.update(1 / 30, 1);
  assert.equal(g.world!.dest, undefined);
  assert.deepEqual(toasts.filter(t => /Course|Heading/.test(t)), ['Heading changed']);
});

test('the drag hint: shown until the first drag, then gone for good across save and load', () => {
  const g = E.newGame(0, 3);
  assert.equal(g.dragged, false);
  assert.equal(showDragHint(g), true);
  g.dragged = true;
  const back = E.readSave(JSON.stringify(g), 0);
  assert.equal(back.dragged, true);
  assert.equal(showDragHint(back), false);
  // Older saves (no flag) get it as false; a damaged value is repaired.
  const old = JSON.parse(JSON.stringify(g)); delete old.dragged;
  assert.equal(E.readSave(JSON.stringify(old), 0).dragged, false);
  assert.equal(E.readSave(JSON.stringify({ ...old, dragged: 'yes' }), 0).dragged, false);
});
