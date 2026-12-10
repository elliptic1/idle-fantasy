// How a Purple Gem pack row looks and what its button does (pure: no DOM, no Capacitor).
//
// 2026-12-10 (Todd: "Why aren't the gem packs in the store yet?"): the gem pack products are not
// created in Play Console yet, and the dev app (com.tbse.idlefantasy.debug) is not on Play at all,
// so Play returns no products and every pack was a greyed-out "Not yet" button. Now:
//   * debug builds (app id *.debug, or the Vite dev server) always offer the packs at their catalog
//     prices with a "DEV: test purchase" that grants the gems locally (no Play, no charge);
//   * release builds sell them through Play when Play lists them, and otherwise still show every
//     pack at its catalog price with the reason it cannot be bought right now.
import type { GemProduct } from './catalog';

/** Debug builds only: the release app id has no suffix, so this is never true on the Play build. */
export const DEV_APP_SUFFIX = '.debug';
export const isDevApp = (appId: string | null | undefined) => typeof appId === 'string' && appId.endsWith(DEV_APP_SUFFIX);

export type PackStoreState = 'web' | 'connecting' | 'ready' | 'unavailable';
export interface PackRowInput {
  state: PackStoreState;
  /** Play's localized price, when Play lists the product. */
  price?: string;
  pending: boolean;
  /** Debug build: offer the local test purchase. */
  dev: boolean;
}
export interface PackRowView {
  /** Button label. */
  label: string;
  /** 'buy' = Play purchase, 'dev' = local test grant (debug only), 'none' = disabled. */
  action: 'buy' | 'dev' | 'none';
  /** A short line under the pack, or null. */
  note: string | null;
}

export const DEV_BUY_LABEL = 'DEV: test purchase';

export function gemPackView(p: GemProduct, c: PackRowInput): PackRowView {
  if (c.pending) return { label: 'Pending', action: 'none', note: 'Waiting for Google Play to confirm' };
  if (c.state === 'ready' && c.price) return { label: c.price, action: 'buy', note: null };
  if (c.dev) return { label: `${DEV_BUY_LABEL} · ${p.placeholderUsd}`, action: 'dev', note: 'Dev build: adds the gems here, no charge' };
  const note = c.state === 'web' ? 'Buy gem packs in the Android app'
    : c.state === 'connecting' ? 'Connecting to Google Play…'
    : c.state === 'unavailable' ? 'Google Play is not available right now. Try again later.'
    : 'Coming soon to Google Play';
  return { label: p.placeholderUsd, action: 'none', note };
}
