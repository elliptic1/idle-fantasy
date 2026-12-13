// Keep screen on (Todd, 2026-12-11: "Since it's an idle game ... I would want to turn the game on and
// just leave it running"). FLAG_KEEP_SCREEN_ON via KeepAwakePlugin.java ("IdleKeepAwake"), driven by
// the "Keep screen on" setting (default on) and the app lifecycle (src/keepAwake.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { createKeepAwake, keepAwakeBridge, type KeepAwakeBridge } from '../src/keepAwake';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const mock = () => { const calls: boolean[] = []; const b: KeepAwakeBridge = { set: async ({ on }) => { calls.push(on); } }; return { b, calls }; };

test('default is ON: new games, and saves from before the setting', () => {
  assert.equal(E.newGame(0, 1).keepAwake, true);
  const old = E.newGame(0, 2) as unknown as Record<string, unknown>;
  delete old.keepAwake;
  assert.equal(E.readSave(JSON.stringify(old), 1000).keepAwake, true);
});

test('the toggle persists through a save and reload', () => {
  const g = E.newGame(0, 3);
  g.keepAwake = false;
  assert.equal(E.readSave(JSON.stringify(g), 1000).keepAwake, false);
  g.keepAwake = true;
  assert.equal(E.readSave(JSON.stringify(g), 1000).keepAwake, true);
});

test('launch in front with the setting on: keeps the screen on at once (the splash too)', () => {
  const { b, calls } = mock();
  const k = createKeepAwake(b, true, true);
  assert.deepEqual(calls, [true]);
  assert.equal(k.applied, true);
});

test('turning the setting off releases it immediately; on again re-applies it', () => {
  const { b, calls } = mock();
  const k = createKeepAwake(b, true, true);
  k.setEnabled(false);
  assert.deepEqual(calls, [true, false]);
  k.setEnabled(false);
  assert.deepEqual(calls, [true, false], 'no repeat calls');
  k.setEnabled(true);
  assert.deepEqual(calls, [true, false, true]);
});

test('background releases it, resume re-applies it; with the setting off, the lifecycle never turns it on', () => {
  const { b, calls } = mock();
  const k = createKeepAwake(b, true, true);
  k.setForeground(false);
  k.setForeground(true);
  assert.deepEqual(calls, [true, false, true]);
  k.setEnabled(false);
  k.setForeground(false);
  k.setForeground(true);
  assert.deepEqual(calls, [true, false, true, false]);
  const off = mock();
  createKeepAwake(off.b, false, true).setForeground(true);
  assert.deepEqual(off.calls, [false]);
});

test('a launch in the background does not keep the screen on until it comes to the front', () => {
  const { b, calls } = mock();
  const k = createKeepAwake(b, true, false);
  assert.deepEqual(calls, [false]);
  k.setForeground(true);
  assert.deepEqual(calls, [false, true]);
});

test('web / no bridge: a harmless no-op', async () => {
  assert.equal(keepAwakeBridge(), null, 'not a native platform here');
  const k = createKeepAwake(null, true, true);
  k.setEnabled(false); k.setForeground(false); k.setForeground(true);
  assert.equal(k.applied, false);
  // An older APK without the plugin rejects: swallowed.
  const k2 = createKeepAwake({ set: () => Promise.reject(new Error('not implemented')) }, true, true);
  k2.setEnabled(false);
  await new Promise(r => setTimeout(r, 0));
});

test('main.ts: created at launch from the save, fed by updateActivity and the Settings toggle', () => {
  const main = read('src/main.ts');
  assert.match(main, /const keepAwake = createKeepAwake\(keepAwakeBridge\(\), game\.keepAwake !== false, active\)/);
  assert.ok(main.indexOf('const keepAwake = createKeepAwake') < main.search(/\n(void )?boot\(\);/), 'before the splash');
  const act = main.slice(main.indexOf('function updateActivity'), main.indexOf('function syncNotifications'));
  assert.match(act, /active = open;\n\s*keepAwake\.setForeground\(open\)/);
  assert.match(main, /'Keep screen on: on' : 'Keep screen on: off', \(\) => \{ game\.keepAwake = game\.keepAwake === false; keepAwake\.setEnabled\(game\.keepAwake\); save\(\);/);
});

test('Android: the plugin is registered, uses FLAG_KEEP_SCREEN_ON, and needs no WAKE_LOCK permission', () => {
  const java = read('android/app/src/main/java/com/tbse/idlefantasy/KeepAwakePlugin.java');
  assert.match(java, /@CapacitorPlugin\(name = "IdleKeepAwake"\)/);
  assert.match(java, /addFlags\(WindowManager\.LayoutParams\.FLAG_KEEP_SCREEN_ON\)/);
  assert.match(java, /clearFlags\(WindowManager\.LayoutParams\.FLAG_KEEP_SCREEN_ON\)/);
  assert.match(java, /handleOnStop\(\)[\s\S]*apply\(false\)/);
  assert.match(read('android/app/src/main/java/com/tbse/idlefantasy/MainActivity.java'), /registerPlugin\(KeepAwakePlugin\.class\)/);
  assert.doesNotMatch(read('android/app/src/main/AndroidManifest.xml'), /WAKE_LOCK/);
});
