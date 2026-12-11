// GA4 limits, reserved names and param sanitizers. Pure: no DOM, no Capacitor, safe in tests.
// Events: catalog.ts. Plan: docs/analytics-plan.md.

// Event names and their params live in catalog.ts (the typed source of truth).

/** GA4 / Firebase Analytics collection limits. */
export const LIMITS = {
  eventName: 40,
  paramName: 40,
  paramValue: 100,
  paramsPerEvent: 25,
  userPropName: 24,
  userPropValue: 36,
  items: 200,
} as const;

/** Events Firebase reserves for automatic collection; logging them manually is rejected. */
export const RESERVED_EVENTS = new Set([
  'ad_activeview', 'ad_click', 'ad_exposure', 'ad_impression', 'ad_query', 'ad_reward', 'adunit_exposure',
  'app_background', 'app_clear_data', 'app_exception', 'app_remove', 'app_store_refund',
  'app_store_subscription_cancel', 'app_store_subscription_convert', 'app_store_subscription_renew',
  'app_update', 'app_upgrade', 'dynamic_link_app_open', 'dynamic_link_app_update', 'dynamic_link_first_open',
  'error', 'first_open', 'first_visit', 'in_app_purchase', 'notification_dismiss', 'notification_foreground',
  'notification_open', 'notification_receive', 'os_update', 'session_start', 'session_start_with_rollout',
  'user_engagement',
]);
const RESERVED_PREFIXES = ['firebase_', 'google_', 'ga_'];
const RESERVED_USER_PROPS = new Set(['first_open_time', 'first_visit_time', 'last_deep_link_referrer', 'user_id', 'first_open_after_install']);

/** Keys that must never be sent (privacy: no PII, no identifiers). */
const BLOCKED_KEYS = /(^|_)(email|e_mail|name_of_player|player_id|playerid|player_name|display_name|user_id|userid|gamer_tag|phone|lat|lng|latitude|longitude|location|ad_id|adid|gaid|idfa)($|_)/i;

const NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

export type ParamValue = string | number | boolean | null | undefined;
export interface Item { item_id: string; item_name?: string; item_category?: string; price?: number; quantity?: number; index?: number; item_list_name?: string }
export type Params = Record<string, ParamValue | Item[]>;
/** What actually reaches a backend: strings and finite numbers only (booleans become "true"/"false"). */
export type CleanValue = string | number;
export type CleanItem = Record<string, CleanValue>;
export type CleanParams = Record<string, CleanValue | CleanItem[]>;

/** True when `name` is a legal, non-reserved GA4 event name. */
export function isValidEventName(name: string) {
  return typeof name === 'string' && name.length > 0 && name.length <= LIMITS.eventName && NAME_RE.test(name) &&
    !RESERVED_EVENTS.has(name) && !RESERVED_PREFIXES.some(p => name.startsWith(p));
}

/** True when `name` is a legal parameter name. */
export function isValidParamName(name: string) {
  return name.length > 0 && name.length <= LIMITS.paramName && NAME_RE.test(name) &&
    !RESERVED_PREFIXES.some(p => name.startsWith(p)) && !BLOCKED_KEYS.test(name);
}

export function isValidUserPropertyName(name: string) {
  return name.length > 0 && name.length <= LIMITS.userPropName && NAME_RE.test(name) &&
    !RESERVED_USER_PROPS.has(name) && !RESERVED_PREFIXES.some(p => name.startsWith(p)) && !BLOCKED_KEYS.test(name);
}

/** Lowercase snake_case slug for ids built from display text ("Ember Wastes" -> "ember_wastes"). */
export function slug(text: string, max = LIMITS.paramValue) {
  return String(text).normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_').slice(0, max);
}

function cleanScalar(v: ParamValue): CleanValue | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const s = String(v);
  return s.length > LIMITS.paramValue ? s.slice(0, LIMITS.paramValue) : s;
}

/**
 * Drop null/undefined/non-finite values and illegal or PII-looking keys, trim strings to 100 chars,
 * convert booleans to strings, keep at most 25 params (in insertion order) and 200 items.
 */
export function sanitizeParams(params: Params = {}): CleanParams {
  const out: CleanParams = {};
  let n = 0;
  for (const [k, raw] of Object.entries(params)) {
    if (n >= LIMITS.paramsPerEvent) break;
    if (!isValidParamName(k)) continue;
    if (Array.isArray(raw)) {
      if (k !== 'items') continue;
      const items = raw.slice(0, LIMITS.items).map(it => {
        const o: CleanItem = {};
        for (const [ik, iv] of Object.entries(it)) {
          const c = cleanScalar(iv as ParamValue);
          if (c !== undefined && isValidParamName(ik)) o[ik] = c;
        }
        return o;
      }).filter(o => typeof o.item_id === 'string' || typeof o.item_name === 'string');
      if (items.length) { out.items = items; n++; }
      continue;
    }
    const c = cleanScalar(raw);
    if (c === undefined) continue;
    out[k] = c;
    n++;
  }
  return out;
}

/** Normalize a user property value: string, ≤36 chars; null clears the property. */
export function sanitizeUserProperty(value: string | number | boolean | null): string | null {
  if (value === null) return null;
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  const s = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
  return s.slice(0, LIMITS.userPropValue);
}

/** Convert Play Billing price micros to a GA4 `value` (2 decimals). */
export function microsToValue(micros: number) {
  if (!Number.isFinite(micros) || micros < 0) return 0;
  return Math.round(micros / 10_000) / 100;
}

/** ISO 4217 code for GA4 `currency`; anything malformed becomes undefined (GA4 then ignores value). */
export function currencyCode(code: string | null | undefined) {
  const c = String(code ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : undefined;
}
