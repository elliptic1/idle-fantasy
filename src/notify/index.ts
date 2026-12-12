// Local travel notifications (design §12.5). Device-local only: @capacitor/local-notifications
// schedules them with the OS alarm service, INEXACT (a few minutes of drift is fine). No server, no
// push service, no network. On the web this is a no-op.
//
// Exact alarms are never used and never asked for (alarm-loop fix, 2026-12-11). The manifest strips
// SCHEDULE_EXACT_ALARM, so Android's "Alarms & reminders" toggle is greyed out for this app and
// canScheduleExactAlarms() is always false. Plugin 8.3.x defaults every notification to
// isExactNotification: true and, when exact alarms are not allowed, schedule() opens that Settings
// screen; the app re-plans on every resume, so backing out of Settings re-opened it forever. Every
// notification is therefore sent with isExactNotification: false (see toPluginNotifications), and the
// plugin's exact-alarm settings call is never made.
//
// When: re-planned on every open and every pause from forecast.ts (the same offline walk, run
// ahead on a copy of the save). Permission (POST_NOTIFICATIONS, Android 13+) is asked once, on the
// first long leg of the main story (quest 4 onward), never at launch. A Settings switch turns
// them off (cancels everything pending).
import { Capacitor } from '@capacitor/core';
import { moduleState, partyPower, type Game } from '../economy';
import { forecast } from './forecast';
import { ALL_NOTIFY_IDS, DEFAULT_NOTIFY, planNotifications, type Planned } from './plan';

export interface NotifyState {
  on: boolean; asked: boolean; quietFrom: number; quietTo: number;
  /** t385u: the stall the "stuck" notification was last scheduled for (place + party power), and when. */
  stuckKey: string; stuckAt: number;
}
export const notifyState = (g: Game) =>
  moduleState<NotifyState>(g, 'notify', 1, { on: DEFAULT_NOTIFY.on, asked: false, quietFrom: DEFAULT_NOTIFY.quietFrom, quietTo: DEFAULT_NOTIFY.quietTo, stuckKey: '', stuckAt: 0 });

/** A stall is the same while the party is stuck at the same place with the same power. */
export const stallKey = (g: Game, place: string) => `${place}|${Math.round(partyPower(g) * 100)}`;

/** The main quest number from which the permission is asked (the first long leg). */
export const ASK_FROM_QUEST = 4;
const CHANNEL = 'travel';

type LN = typeof import('@capacitor/local-notifications').LocalNotifications;
/**
 * The plugin is a Capacitor proxy: any property read becomes a native call, `then` included. It
 * must never be resolved from a promise or awaited (the thenable check calls `proxy.then()`, which
 * Android rejects: "LocalNotifications.then() is not implemented", and the promise never settles).
 * So it travels boxed: `{ ln }`.
 */
export type LNBox = { ln: LN };
/** Load the plugin once (createChannel first); null when it is missing. Exported for the tests. */
export function loadPlugin(load: () => Promise<{ LocalNotifications: LN }>): Promise<LNBox | null> {
  return load()
    .then(async (m): Promise<LNBox> => {
      const ln = m.LocalNotifications;
      try { await ln.createChannel({ id: CHANNEL, name: 'Travel', description: 'Your party\'s journey: arrivals, boss doors, and when they need upgrades', importance: 3 }); } catch { /* old Android / web */ }
      return { ln };
    })
    .catch(() => null);
}
let plugin: Promise<LNBox | null> | null = null;
/** The boxed plugin (null on the web). Unbox it after the await: `const p = (await ln())?.ln`. */
function ln(): Promise<LNBox | null> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(null);
  return plugin ??= loadPlugin(() => import('@capacitor/local-notifications'));
}

/** Ask for the notification permission once, at the first long leg (call while in the foreground). */
export async function maybeAsk(g: Game, mainQuestN: number) {
  const st = notifyState(g);
  if (st.asked || !st.on || mainQuestN < ASK_FROM_QUEST) return;
  const p = (await ln())?.ln;
  if (!p) return;
  st.asked = true;
  try {
    const cur = await p.checkPermissions();
    if (cur.display !== 'granted') await p.requestPermissions();
  } catch (err) { console.warn('notify permission', err); }
}

/** Cancel everything this game scheduled. */
export async function cancelAll() {
  const p = (await ln())?.ln;
  if (!p) return;
  try { await p.cancel({ notifications: ALL_NOTIFY_IDS.map(id => ({ id })) }); } catch { /* none pending */ }
}

/** What would be scheduled now (pure; also used by tests and the debug view). */
export function planFor(g: Game, now: number): Planned[] {
  const st = notifyState(g);
  // One "stuck" notification per stall (t385u): once it has gone out, re-plans on later opens and
  // pauses leave it out until the party gets stronger or is stuck somewhere else.
  const events = forecast(g, now).filter(e => !(e.kind === 'stuck' && st.stuckKey === stallKey(g, e.place) && st.stuckAt <= now));
  const plan = planNotifications(events, st, now);
  const stuck = plan.find(p => p.kind === 'stuck');
  const ev = stuck && events.find(e => e.kind === 'stuck');
  if (stuck && ev) { st.stuckKey = stallKey(g, ev.place); st.stuckAt = stuck.at; }
  return plan;
}

/** Plugin payload for a plan: inexact (never prompts for exact alarms), allowed to fire in Doze. */
export function toPluginNotifications(plan: Planned[]) {
  return plan.map(n => ({
    id: n.id, title: n.title, body: n.body, channelId: CHANNEL,
    schedule: { at: new Date(n.at), allowWhileIdle: true },
    isExactNotification: false, isExactMandatory: false,
  }));
}

/** The plugin calls reschedule needs (a subset, so the tests can pass a fake). */
export type SchedulerPlugin = Pick<LN, 'cancel' | 'checkPermissions' | 'schedule'>;

/** Re-plan with a given plugin: cancel what is pending, then schedule from a fresh forecast. */
export async function rescheduleWith(p: SchedulerPlugin, g: Game, now: number) {
  try { await p.cancel({ notifications: ALL_NOTIFY_IDS.map(id => ({ id })) }); } catch { /* none pending */ }
  const st = notifyState(g);
  if (!st.on) return;
  try {
    if ((await p.checkPermissions()).display !== 'granted') return;
    const plan = planFor(g, now);
    if (!plan.length) return;
    await p.schedule({ notifications: toPluginNotifications(plan) });
  } catch (err) { console.warn('notify schedule', err); }
}

/** Re-plan: cancel what is pending, then schedule from a fresh forecast. Safe to call often. */
export async function reschedule(g: Game, now = Date.now()) {
  const p = (await ln())?.ln;
  if (!p) return;
  await rescheduleWith(p, g, now);
}
