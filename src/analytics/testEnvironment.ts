/**
 * Detect automated / headless clients that should not inflate GA4 user counts.
 * Native (Android Test Lab, iOS Simulator / XCTest) is reported by the IdleAnalytics plugin;
 * this module covers the web (gtag) path and shared reason labels.
 */

export const TEST_ENV_NONE = '';
export const TEST_ENV_WEBDRIVER = 'webdriver';
export const TEST_ENV_HEADLESS = 'headless';
export const TEST_ENV_NODE = 'node';

export type NavigatorLike = {
  webdriver?: boolean;
  userAgent?: string;
  languages?: readonly string[];
};

/**
 * Why web analytics should stay off, or empty when this looks like a normal browser.
 * Does not hardcode device models — those belong in GA4 UI filters for historical noise.
 */
export function webSuppressReason(
  nav: NavigatorLike | null | undefined,
  opts: { hasDocument?: boolean; hasWindow?: boolean } = {},
): string {
  const hasDocument = opts.hasDocument ?? typeof document !== 'undefined';
  const hasWindow = opts.hasWindow ?? typeof window !== 'undefined';
  // Node unit tests / tooling: never install gtag.
  if (!hasDocument || !hasWindow) return TEST_ENV_NODE;
  if (!nav) return TEST_ENV_NONE;
  if (nav.webdriver === true) return TEST_ENV_WEBDRIVER;
  const ua = (nav.userAgent ?? '').toLowerCase();
  if (ua.includes('headless') || ua.includes('phantomjs') || ua.includes('slimerjs')) {
    return TEST_ENV_HEADLESS;
  }
  return TEST_ENV_NONE;
}

export function shouldSuppressWebAnalytics(
  nav?: NavigatorLike | null,
  opts?: { hasDocument?: boolean; hasWindow?: boolean },
): boolean {
  return webSuppressReason(nav, opts).length > 0;
}
