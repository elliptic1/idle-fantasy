// Backend-agnostic analytics core. Pure (no DOM / Capacitor imports) so it is unit-testable.
import {
  isValidEventName, isValidUserPropertyName, sanitizeParams, sanitizeUserProperty,
  type CleanParams, type Params,
} from './taxonomy';

/** A transport: Firebase (Android, via the IdleAnalytics Capacitor plugin), gtag (web), or no-op. */
export interface Backend {
  readonly name: string;
  logEvent(name: string, params: CleanParams): void;
  setUserProperty(name: string, value: string | null): void;
  setEnabled?(enabled: boolean): void;
}

export const noopBackend: Backend = { name: 'noop', logEvent() {}, setUserProperty() {} };

/** Records everything in memory; used by tests and handy in a debugger. */
export class MemoryBackend implements Backend {
  readonly name = 'memory';
  events: { name: string; params: CleanParams }[] = [];
  props: Record<string, string | null> = {};
  logEvent(name: string, params: CleanParams) { this.events.push({ name, params }); }
  setUserProperty(name: string, value: string | null) { this.props[name] = value; }
  named(name: string) { return this.events.filter(e => e.name === name); }
}

export interface CoreOptions {
  /** Log every call (and every rejection) to the console. On in dev / debug builds. */
  debug?: boolean;
  logger?: (...args: unknown[]) => void;
}

export class AnalyticsCore {
  private backend: Backend;
  private debug: boolean;
  private readonly log: (...args: unknown[]) => void;
  private readonly props = new Map<string, string | null>();
  private enabled = true;

  constructor(backend: Backend = noopBackend, opts: CoreOptions = {}) {
    this.backend = backend;
    this.debug = !!opts.debug;
    this.log = opts.logger ?? ((...a) => console.debug(...a));
  }

  get backendName() { return this.backend.name; }

  /** Console-log every call (dev builds, the Android debug variant, or ?analytics_debug on the web). */
  setDebug(on: boolean) { this.debug = on; }

  setBackend(b: Backend) {
    this.backend = b;
    // Replay known user properties so a late-initialised backend still gets them.
    for (const [k, v] of this.props) this.safe(() => b.setUserProperty(k, v));
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.safe(() => this.backend.setEnabled?.(on));
  }

  /** Log one event. Invalid names are dropped (with a debug log); params are trimmed to GA4 limits. */
  track(name: string, params: Params = {}) {
    if (!isValidEventName(name)) {
      if (this.debug) this.log('[analytics] rejected event name', name);
      return false;
    }
    const clean = sanitizeParams(params);
    if (this.debug) this.log(`[analytics:${this.backend.name}]`, name, clean);
    if (!this.enabled) return false;
    this.safe(() => this.backend.logEvent(name, clean));
    return true;
  }

  /** GA4 screen_view. `screenClass` defaults to the screen name. */
  screen(screenName: string, screenClass = screenName) {
    return this.track('screen_view', { screen_name: screenName, screen_class: screenClass });
  }

  /** Set user properties; values are only sent when they change. */
  setUserProperties(props: Record<string, string | number | boolean | null>) {
    for (const [k, raw] of Object.entries(props)) {
      if (!isValidUserPropertyName(k)) {
        if (this.debug) this.log('[analytics] rejected user property', k);
        continue;
      }
      const v = sanitizeUserProperty(raw);
      if (this.props.has(k) && this.props.get(k) === v) continue;
      this.props.set(k, v);
      if (this.debug) this.log(`[analytics:${this.backend.name}] user property`, k, v);
      if (this.enabled) this.safe(() => this.backend.setUserProperty(k, v));
    }
  }

  userProperty(name: string) { return this.props.get(name); }

  /** Analytics must never break the game. */
  private safe(fn: () => void) {
    try { fn(); } catch (e) { if (this.debug) this.log('[analytics] backend error', e); }
  }
}
