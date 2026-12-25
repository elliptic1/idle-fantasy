// Analytics entry point: picks a backend for the platform and exports the `analytics` singleton.
//   Android / iOS (Capacitor): native IdleAnalytics plugin -> Firebase Analytics (AnalyticsPlugin.java / .swift).
//   Web: gtag.js with the Firebase web measurement ID, same event names and params.
//   Anything else / missing config: no-op (silent in production, console-logged in dev).
// Event taxonomy: docs/analytics.md.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { AnalyticsCore, noopBackend, type Backend } from './core';
import { ANALYTICS_ENABLED, WEB_MEASUREMENT_ID, WEB_SEND_IN_DEV } from './config';
export { ANALYTICS_ENABLED } from './config';
import { GameAnalytics, type KeyValueStore } from './game';
import type { CleanParams } from './taxonomy';
import { webSuppressReason } from './testEnvironment';

export { EVENT_CATALOG } from './catalog';
export { bridgeWorldEvents, WORLD_EVENT_MAP, GameAnalytics, questSink, jobsSink } from './game';
export type { BusLike, Probe, FightFacts, FightEnd } from './game';
export { webSuppressReason, shouldSuppressWebAnalytics } from './testEnvironment';

interface IdleAnalyticsPlugin {
  info(): Promise<{
    available: boolean;
    debug: boolean;
    deactivated?: boolean;
    testEnvironment?: boolean;
    testEnvironmentReason?: string;
  }>;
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

/**
 * True once a backend that really sends is installed: Android when Firebase is configured and not
 * deactivated for this build (debug builds send to their own GA stream; release builds stay
 * deactivated until built with -Panalytics=on, see docs/analytics-plan.md §Shipping), or the web
 * build with VITE_ANALYTICS=1. Settings shows the opt-out toggle only then.
 */
export let analyticsLive = false;
let onLive: (() => void) | null = null;
/** Run `fn` when (if) analytics goes live (the Android plugin answers asynchronously). */
export function whenAnalyticsLive(fn: () => void) { if (analyticsLive) fn(); else onLive = fn; }

if (platform === 'android' || platform === 'ios') {
  // Native side decides: Android manifest firebase_analytics_collection_deactivated per variant,
  // iOS Info.plist FIREBASE_ANALYTICS_COLLECTION_DEACTIVATED (Debug yes, Release no).
  // Test Lab / Simulator / XCTest: plugin keeps collection off; we treat the install as not live.
  core.setBackend(nativeBackend());
  registerPlugin<IdleAnalyticsPlugin>('IdleAnalytics').info()
    .then(i => {
      if (i.debug && !debugFlag) core.setDebug(true);
      analytics.setDebugBuild(i.debug);
      const testEnv = !!(i.testEnvironment || (i.testEnvironmentReason && i.testEnvironmentReason.length > 0));
      if (testEnv) {
        core.setEnabled(false);
        analyticsLive = false;
        if (debugFlag || i.debug) {
          console.debug('[analytics] suppressed test environment', i.testEnvironmentReason || 'native');
        }
        return;
      }
      analyticsLive = i.available && !i.deactivated;
      if (analyticsLive) onLive?.();
    })
    .catch(() => { /* plugin not registered: calls no-op */ });
} else if (!ANALYTICS_ENABLED) {
  if (debugFlag) console.debug('[analytics] web: disabled at build time (set VITE_ANALYTICS=1 to enable)');
} else if (platform === 'web' && WEB_MEASUREMENT_ID && (!dev || WEB_SEND_IN_DEV) && typeof document !== 'undefined') {
  const suppress = webSuppressReason(typeof navigator !== 'undefined' ? navigator : null);
  if (suppress) {
    if (debugFlag) console.debug('[analytics] web: suppressed automated client', suppress);
  } else {
    core.setBackend(gtagBackend(WEB_MEASUREMENT_ID, urlFlag('analytics_debug') || dev));
    analyticsLive = true;
  }
} else if (debugFlag) {
  console.debug(`[analytics] no backend for platform "${platform}"${WEB_MEASUREMENT_ID ? ' (dev: console only)' : ' (no WEB_MEASUREMENT_ID)'}`);
}

/** The game's analytics API. Safe to call from anywhere; never throws. */
export const analytics = new GameAnalytics(core, localStore);
if (dev) analytics.setDebugBuild(true);
