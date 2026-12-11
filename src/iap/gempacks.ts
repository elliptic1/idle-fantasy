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

// 2026-12-10 20:13 (Todd: "I still can't buy gems."): a DEV test purchase now asks first, on its own
// sheet, so it can never be mistaken for a real charge; confirming grants the gems and saves.
export const DEV_CONFIRM_TITLE = 'Dev test purchase';
export const DEV_CONFIRM_LINE = 'Dev build - test purchase, no charge';
export interface DevConfirmView { title: string; line: string; detail: string; confirm: string; cancel: string }
export function devConfirmView(p: GemProduct): DevConfirmView {
  return {
    title: DEV_CONFIRM_TITLE,
    line: DEV_CONFIRM_LINE,
    detail: `${p.name}: +${p.gems.toLocaleString('en-US')} Purple Gems right away. Google Play is not used and nothing is charged (the Play price would be ${p.placeholderUsd}).`,
    confirm: `Get ${p.gems.toLocaleString('en-US')} gems (no charge)`,
    cancel: 'Cancel',
  };
}

/** Release: why a pack cannot be bought now (shown when its unavailable button is tapped, never a dead button). */
export function packUnavailableMessage(p: GemProduct, c: Pick<PackRowInput, 'state' | 'price'>): string {
  if (c.state === 'web') return 'Gem packs can be bought in the Android app.';
  if (c.state === 'connecting') return 'Still connecting to Google Play. Try again in a moment.';
  if (c.state === 'unavailable') return 'Google Play Billing is not available right now. Check that you are signed in to the Play Store, then try again.';
  if (!c.price) return `${p.name} is not on Google Play yet. It is coming soon.`;
  return '';
}
