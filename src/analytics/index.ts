// Analytics entry point: picks a backend for the platform and exports the `analytics` singleton.
//   Android (Capacitor): native IdleAnalytics plugin -> Firebase Analytics (AnalyticsPlugin.java).
//   Web: gtag.js with the Firebase web measurement ID, same event names and params.
//   Anything else / missing config: no-op (silent in production, console-logged in dev).
// Event taxonomy: docs/analytics.md.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { AnalyticsCore, noopBackend, type Backend } from './core';
import { ANALYTICS_ENABLED, WEB_MEASUREMENT_ID, WEB_SEND_IN_DEV } from './config';
export { ANALYTICS_ENABLED } from './config';
import { GameAnalytics, type KeyValueStore } from './game';
import type { CleanParams } from './taxonomy';

export { EVENTS, USER_PROPERTIES } from './taxonomy';
export { bridgeWorldEvents, WORLD_EVENT_MAP, GameAnalytics } from './game';
export type { QuestInfo, QuestSource, Currency, BusLike } from './game';

interface IdleAnalyticsPlugin {
  info(): Promise<{ available: boolean; debug: boolean }>;
  logEvent(o: { name: string; params: CleanParams }): Promise<void>;
  setUserProperty(o: { name: string; value: string | null }): Promise<void>;
  setEnabled(o: { enabled: boolean }): Promise<void>;
}

function nativeBackend(): Backend {
  const plugin = registerPlugin<IdleAnalyticsPlugin>('IdleAnalytics');
  const swallow = (p: Promise<unknown>) => { p.catch(() => { /* plugin missing or Firebase not configured */ }); };
  return {
    name: 'firebase',
    logEvent: (name, params) => swallow(plugin.logEvent({ name, params })),
    setUserProperty: (name, value) => swallow(plugin.setUserProperty({ name, value })),
    setEnabled: enabled => swallow(plugin.setEnabled({ enabled })),
  };
}

type Gtag = (...args: unknown[]) => void;
declare global { interface Window { dataLayer?: unknown[]; gtag?: Gtag } }

function gtagBackend(id: string, debugMode: boolean): Backend {
  window.dataLayer = window.dataLayer ?? [];
  // gtag.js must receive the real `arguments` object.
  // eslint-disable-next-line prefer-rest-params
  const gtag: Gtag = window.gtag ?? function gtag() { window.dataLayer!.push(arguments); };
  window.gtag = gtag;
  // No ads: deny every advertising signal up front; only anonymous usage measurement is allowed.
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  gtag('js', new Date());
  gtag('config', id, {
    send_page_view: false,              // screens are logged explicitly as screen_view
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    ...(debugMode ? { debug_mode: true } : {}),
  });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  s.onerror = () => { /* blocked by an extension or offline: events stay queued, nothing breaks */ };
  document.head.append(s);
  const props: Record<string, string | null> = {};
  return {
    name: 'gtag',
    logEvent: (name, params) => gtag('event', name, debugMode ? { ...params, debug_mode: true } : params),
    setUserProperty: (name, value) => { props[name] = value; gtag('set', 'user_properties', { ...props }); },
    setEnabled: enabled => { (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = !enabled; },
  };
}

const localStore: KeyValueStore = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

function urlFlag(name: string) {
  try { return new URLSearchParams(location.search).has(name); } catch { return false; }
}

const platform = Capacitor.getPlatform();
const dev = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV; // undefined under node (tests)
const debugFlag = dev || urlFlag('analytics_debug');
const core = new AnalyticsCore(noopBackend, { debug: debugFlag });

if (!ANALYTICS_ENABLED) {
  if (debugFlag) console.debug('[analytics] disabled at build time (set VITE_ANALYTICS=1 to enable)');
} else if (platform === 'android') {
  core.setBackend(nativeBackend());
  // Turn on console logging for the debug variant (BuildConfig.DEBUG on the native side).
  registerPlugin<IdleAnalyticsPlugin>('IdleAnalytics').info()
    .then(i => { if (i.debug && !debugFlag) core.setDebug(true); })
    .catch(() => { /* plugin not registered */ });
} else if (platform === 'web' && WEB_MEASUREMENT_ID && (!dev || WEB_SEND_IN_DEV) && typeof document !== 'undefined') {
  core.setBackend(gtagBackend(WEB_MEASUREMENT_ID, urlFlag('analytics_debug') || dev));
} else if (debugFlag) {
  console.debug(`[analytics] no backend for platform "${platform}"${WEB_MEASUREMENT_ID ? ' (dev: console only)' : ' (no WEB_MEASUREMENT_ID)'}`);
}

/** The game's analytics API. Safe to call from anywhere; never throws. */
export const analytics = new GameAnalytics(core, localStore);
