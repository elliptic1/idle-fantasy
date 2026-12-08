// System Back (Todd, t296u): Back closes the topmost overlay first; only an empty stack falls through
// to the platform default (main.ts minimises the app).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { backDepth, backStack, handleBack, pushBack, resetBack } from '../src/ui/backstack';

/** A fake overlay that releases itself when closed, like the sheet, Hero view and PixelModal. */
function overlay(name: string, log: string[], opts: { blocking?: () => boolean } = {}) {
  let open = true;
  const close = () => { if (!open) return; open = false; release(); log.push(`close ${name}`); };
  const release = pushBack({ name, close, blocking: opts.blocking });
  return { close, get open() { return open; } };
}

beforeEach(() => resetBack());

test('back stack: empty stack does the default', () => {
  assert.equal(handleBack(), false);
});

test('back stack: Hero view over the Heroes sheet, job picker over the Hero view', () => {
  const log: string[] = [];
  const sheet = overlay('sheet', log);
  const hero = overlay('hero-view', log);
  const picker = overlay('modal:job', log);
  assert.deepEqual(backStack(), ['sheet', 'hero-view', 'modal:job']);
  assert.equal(handleBack(), true);
  assert.ok(!picker.open && hero.open && sheet.open, 'only the picker closes');
  assert.equal(handleBack(), true);
  assert.ok(!hero.open && sheet.open, 'then the Hero view, back to the Heroes list');
  assert.equal(handleBack(), true);
  assert.ok(!sheet.open);
  assert.equal(handleBack(), false, 'then the default');
  assert.deepEqual(log, ['close modal:job', 'close hero-view', 'close sheet']);
});

test('back stack: closing an overlay by its own button removes it from the middle', () => {
  const log: string[] = [];
  overlay('sheet', log);
  const hero = overlay('hero-view', log);
  overlay('modal:about', log);
  hero.close();
  assert.deepEqual(backStack(), ['sheet', 'modal:about']);
  handleBack();
  assert.deepEqual(backStack(), ['sheet']);
});

test('back stack: the away report swallows Back until claimed', () => {
  const log: string[] = [];
  let away = true;
  const sheet = overlay('sheet', log, { blocking: () => away });
  assert.equal(handleBack(), true);
  assert.ok(sheet.open, 'Back does not close or exit while the report is up');
  away = false;
  assert.equal(handleBack(), true);
  assert.ok(!sheet.open);
});

test('back stack: an overlay that forgets to release cannot trap Back', () => {
  pushBack({ name: 'leaky', close: () => {} });
  assert.equal(handleBack(), true);
  assert.equal(backDepth(), 0);
  assert.equal(handleBack(), false);
});

test('back stack: releasing twice is harmless', () => {
  const r = pushBack({ name: 'a', close: () => {} });
  pushBack({ name: 'b', close: () => {} });
  r(); r();
  assert.deepEqual(backStack(), ['b']);
});
