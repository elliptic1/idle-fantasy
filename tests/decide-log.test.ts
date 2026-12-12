// Decision log (Todd 2026-12-11: a log of the party AI's movement decisions he can pull off the phone
// next time the heroes get stuck). The ring buffer is pure (bigworld/decide-log.ts); the sink
// (decideSink.ts) mirrors new lines to logcat and saves the buffer through DecideLogPlugin.java.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DecideLog, DECIDE_CAP, formatLine } from '../src/bigworld/decide-log';
import { createDecideSink, DECIDE_KEY, type DecideBridge } from '../src/decideSink';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const clock = () => { let t = Date.UTC(2026, 11, 11, 20); return { now: () => t, tick: (ms: number) => { t += ms; } }; };

test('ring buffer keeps the newest cap entries, oldest first', () => {
  const c = clock(), log = new DecideLog(5, c.now);
  for (let i = 0; i < 12; i++) { log.add('k', `m${i}`); c.tick(10); }
  assert.equal(log.length, 5);
  assert.deepEqual(log.entries().map(e => e.msg), ['m7', 'm8', 'm9', 'm10', 'm11']);
  assert.equal(new DecideLog().cap, DECIDE_CAP);
  assert.equal(DECIDE_CAP, 2000);
});

test('a repeat of the newest entry is counted, not added', () => {
  const c = clock(), log = new DecideLog(10, c.now);
  log.add('bump', 'touched Rock Golem', 'f1:1.0,2.0');
  c.tick(1500);
  log.add('bump', 'touched Rock Golem', 'f1:1.5,2.0');
  log.add('bump', 'touched Rock Golem');
  assert.equal(log.length, 1);
  const e = log.latest()!;
  assert.equal(e.n, 3);
  assert.equal(e.at, 'f1:1.5,2.0');
  assert.equal(e.last - e.t, 1500);
  assert.match(formatLine(e), /bump +touched Rock Golem \(x3 until \d\d:\d\d:\d\d\)$/);
  log.add('fight', 'start');
  log.add('bump', 'touched Rock Golem');
  assert.equal(log.length, 3);
});

test('note() logs a re-evaluated state only when it changes', () => {
  const log = new DecideLog(10);
  assert.equal(log.note('target', 'target', 'dest: toward Shrine'), true);
  for (let i = 0; i < 100; i++) log.note('target', 'target', 'dest: toward Shrine');
  assert.equal(log.length, 1);
  assert.equal(log.latest()!.n, 1);
  log.note('target', 'target', 'goal: berth Rock Golem');
  log.note('target', 'target', 'dest: toward Shrine');
  assert.equal(log.length, 3);
  log.forget('target');
  assert.equal(log.note('target', 'target', 'dest: toward Shrine'), true);
});

test('serialize / restore round-trip; restored entries come before newer ones; junk is ignored', () => {
  const c = clock(), a = new DecideLog(4, c.now);
  a.add('a', 'one', 'f0:1.0,1.0'); a.add('b', 'two'); a.add('b', 'two');
  const b = new DecideLog(4, c.now);
  b.add('c', 'three');
  b.restore(a.serialize());
  assert.deepEqual(b.entries().map(e => [e.kind, e.msg, e.n]), [['a', 'one', 1], ['b', 'two', 2], ['c', 'three', 1]]);
  assert.equal(b.entries()[0].at, 'f0:1.0,1.0');
  b.restore('not json'); b.restore('{"x":1}'); b.restore('[[1],["x"],null]'); b.restore(null);
  assert.equal(b.length, 3);
  // Over capacity: the oldest restored ones fall off.
  const big = new DecideLog(3, c.now);
  big.restore(JSON.stringify([1, 2, 3, 4, 5].map(i => [i, '', 'k', `m${i}`, 1, i])));
  assert.deepEqual(big.entries().map(e => e.msg), ['m3', 'm4', 'm5']);
});

test('cheap: 200k adds into a full buffer well under a second', () => {
  const log = new DecideLog();
  const t0 = performance.now();
  for (let i = 0; i < 200_000; i++) { log.add('k', i % 3 ? 'same' : `m${i % 50}`); log.note('target', 'target', i % 1000 ? 'a' : 'b'); }
  assert.ok(performance.now() - t0 < 1000, `${(performance.now() - t0).toFixed(0)} ms`);
  assert.equal(log.length, DECIDE_CAP);
});

test('the sink: new lines to logcat in batches, the buffer saved only when it changed, restored at start', async () => {
  const lines: string[][] = [], saves: string[] = [];
  const bridge: DecideBridge = { log: async o => { lines.push(o.lines); }, save: async o => { saves.push(o.text); } };
  const store = new Map<string, string>();
  const st = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  const log = new DecideLog(100);
  const sink = createDecideSink(log, bridge, st, () => '# header');
  log.add('dest', 'walk to Shrine of Dawn'); log.add('berth', 'Rock Golem: pass on the left'); log.add('berth', 'Rock Golem: pass on the left');
  sink.flush(); sink.flush();
  assert.equal(lines.length, 1);
  assert.equal(lines[0].length, 2);
  assert.match(lines[0][1], /berth +Rock Golem: pass on the left$/);
  sink.save(); sink.save();
  assert.equal(saves.length, 1);
  assert.match(saves[0], /^# header\n.*walk to Shrine of Dawn\n.*pass on the left \(x2/);
  assert.ok(store.get(DECIDE_KEY));
  // A restart: a new log restores what was saved.
  const again = new DecideLog(100);
  createDecideSink(again, null, st, () => '');
  assert.deepEqual(again.entries().map(e => e.msg), ['walk to Shrine of Dawn', 'Rock Golem: pass on the left']);
});

test('the native bridge exists: plugin registered, logcat tag IFDecide, files/decide-log.txt', () => {
  const plugin = read('android/app/src/main/java/com/tbse/idlefantasy/DecideLogPlugin.java');
  assert.match(plugin, /@CapacitorPlugin\(name = "IdleDecideLog"\)/);
  assert.match(plugin, /TAG = "IFDecide"/);
  assert.match(plugin, /FILE = "decide-log.txt"/);
  assert.match(read('android/app/src/main/java/com/tbse/idlefantasy/MainActivity.java'), /registerPlugin\(DecideLogPlugin\.class\)/);
  assert.match(read('src/decideSink.ts'), /registerPlugin<DecideBridge>\('IdleDecideLog'\)/);
  assert.match(read('src/main.ts'), /installDecideLog\(/);
  assert.match(read('docs/decision-log.md'), /run-as com\.tbse\.idlefantasy\.debug cat files\/decide-log\.txt/);
});
