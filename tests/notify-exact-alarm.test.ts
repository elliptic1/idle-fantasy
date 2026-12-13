// Phone, 2026-12-11 (dev+61d9de6): telling the party to walk somewhere opened Android Settings >
// "Alarms & reminders" with the toggle greyed out, and every back-out sent Todd straight back there.
// Cause: @capacitor/local-notifications 8.3.x defaults isExactNotification to true and, when exact
// alarms are not allowed, schedule() opens ACTION_REQUEST_SCHEDULE_EXACT_ALARM. Our manifest strips
// SCHEDULE_EXACT_ALARM (so the toggle can never be turned on) and the app re-plans on every resume,
// so the prompt looped. Notifications must be scheduled inexact and never ask for exact alarms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as E from '../src/economy';
import { freshWorld } from '../src/bigworld/migrate';
import { homeOf } from '../src/bigworld/places';
import { spotAt } from '../src/bigworld/atlas';
import { tangent, walk } from '../src/bigworld/sphere';
import { rescheduleWith, toPluginNotifications, type SchedulerPlugin } from '../src/notify';

const seed = 7;

/** A fake plugin that records calls; any method outside the scheduler subset throws. */
function fakePlugin(calls: { name: string; arg?: unknown }[]) {
  const impl: Record<string, (arg?: unknown) => Promise<unknown>> = {
    cancel: async a => { calls.push({ name: 'cancel', arg: a }); },
    checkPermissions: async () => { calls.push({ name: 'checkPermissions' }); return { display: 'granted' }; },
    schedule: async a => { calls.push({ name: 'schedule', arg: a }); return { notifications: [] }; },
  };
  return new Proxy({}, {
    get(_t, prop) {
      if (typeof prop !== 'string') return undefined;
      const f = impl[prop];
      if (!f) { calls.push({ name: prop }); return () => Promise.reject(new Error(`unexpected ${prop}()`)); }
      return f;
    },
  }) as unknown as SchedulerPlugin;
}

test('notify: every scheduled notification is inexact (never triggers the exact-alarm prompt)', () => {
  const out = toPluginNotifications([{ id: 1, kind: 'arrived', title: 't', body: 'b', at: 1e12 } as never]);
  assert.equal(out.length, 1);
  assert.equal(out[0].isExactNotification, false);
  assert.equal(out[0].isExactMandatory, false);
  assert.equal(out[0].schedule.allowWhileIdle, true);
});

test('notify: a walk re-plan schedules inexact and never asks for exact alarms', async () => {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const home = homeOf(seed).p, far = walk(home, tangent(home, [0, -1, 0]), 900_000).p;
  g.world.dest = { id: 'pt:far', name: 'the far side', p: spotAt(seed, far, home)!.p };
  const calls: { name: string; arg?: unknown }[] = [];
  // Re-plan repeatedly, as on resume/pause: no call may ever reach the exact-alarm settings.
  for (let i = 0; i < 3; i++) await rescheduleWith(fakePlugin(calls), g, 1e12 + i * 60_000);
  const names = calls.map(c => c.name);
  assert.ok(!names.includes('changeExactNotificationSetting'), names.join(','));
  assert.ok(!names.includes('checkExactNotificationSetting'), names.join(','));
  const scheduled = calls.filter(c => c.name === 'schedule');
  assert.ok(scheduled.length > 0, 'something was scheduled');
  for (const c of scheduled) {
    const ns = (c.arg as { notifications: { isExactNotification?: boolean; schedule: { allowWhileIdle?: boolean } }[] }).notifications;
    assert.ok(ns.length > 0);
    for (const n of ns) {
      assert.equal(n.isExactNotification, false, 'inexact');
      assert.equal(n.schedule.allowWhileIdle, true);
    }
  }
});

function srcFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? srcFiles(p) : /\.(ts|tsx|js)$/.test(f) ? [p] : [];
  });
}

test('notify: no app code opens the exact-alarm settings screen', () => {
  for (const f of srcFiles('src')) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!/changeExactNotificationSetting\s*\(/.test(s), `${f} calls changeExactNotificationSetting`);
  }
  const java = readdirSync('android/app/src/main/java/com/tbse/idlefantasy').map(f => readFileSync(join('android/app/src/main/java/com/tbse/idlefantasy', f), 'utf8'));
  for (const s of java) assert.ok(!s.includes('ACTION_REQUEST_SCHEDULE_EXACT_ALARM'));
});

test('notify: the manifest keeps exact-alarm permissions out (both variants share it)', () => {
  const m = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(m, /android\.permission\.SCHEDULE_EXACT_ALARM"\s+tools:node="remove"/);
  assert.ok(!/USE_EXACT_ALARM"(?![^>]*tools:node="remove")/.test(m), 'USE_EXACT_ALARM is never requested');
});
