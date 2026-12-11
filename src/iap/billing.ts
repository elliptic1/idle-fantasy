import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { markGranted, type Game, type PurchaseGrant } from '../economy';
import { applyQuote, emptyQuote, type PackQuote } from './packs';
import { ALL_PRODUCT_IDS, gemProductById, productById, type GemProduct, type Product } from './catalog';
import { earnGems, gemCount, gemsOf } from '../gems';
import { packUnavailableMessage } from './gempacks';
import { analytics } from '../analytics';
import type { RestoreOutcome } from './restore';

// Bridge to the native IdleBilling plugin (android/app/src/main/java/.../BillingPlugin.java).
// Rewards are granted only for purchases Play reports as PURCHASED. Tokens are recorded in the
// save *before* the purchase is acknowledged/consumed, so a crash between the two never grants
// twice, and unfinished purchases are retried on every connect.

export interface NativePurchase {
  token: string; orderId: string | null; productIds: string[];
  state: 'purchased' | 'pending' | 'unspecified'; acknowledged: boolean; quantity: number; purchaseTime: number;
}
interface NativeProduct { id: string; title: string; name: string; description: string; price: string; priceMicros: number; currency: string }
interface IdleBillingPlugin {
  connect(): Promise<{ available: boolean; responseCode: number }>;
  queryProducts(o: { ids: string[] }): Promise<{ products: NativeProduct[] }>;
  purchase(o: { id: string }): Promise<{ launched: boolean; responseCode: number }>;
  getPurchases(): Promise<{ purchases: NativePurchase[] }>;
  finish(o: { token: string; consume: boolean }): Promise<{ ok: boolean; responseCode: number }>;
  /** iOS only (IdleBillingPlugin.swift): AppStore.sync(), then unfinished + current entitlements. Not on Android. */
  restorePurchases(): Promise<{ purchases: NativePurchase[]; synced: boolean }>;
  addListener(event: 'purchasesUpdated', fn: (e: { purchases: NativePurchase[]; snapshot?: boolean; canceled?: boolean; error?: number }) => void): Promise<PluginListenerHandle>;
}

const IdleBilling = registerPlugin<IdleBillingPlugin>('IdleBilling');

export type ShopState = 'web' | 'connecting' | 'ready' | 'unavailable';
export interface ShopEvents {
  granted: (p: Product, g: PurchaseGrant) => void;
  pending: (p: Product) => void;
  canceled: () => void;
  error: (message: string) => void;
  changed: () => void;
  save: () => boolean;
  /** A fresh quote for a product (used when a purchase arrives with no frozen quote, e.g. a restore on another device). */
  quote: (p: Product) => PackQuote;
  /** Purple Gems were granted (t378u). */
  gems?: (p: GemProduct, n: number) => void;
}

export class Shop {
  // Android: Play Billing (BillingPlugin.java). iOS: StoreKit 2 (ios/App/App/IdleBillingPlugin.swift), same bridge contract.
  state: ShopState = Capacitor.getPlatform() === 'android' || Capacitor.getPlatform() === 'ios' ? 'connecting' : 'web';
  prices = new Map<string, string>();
  /** Raw price for analytics (value + ISO currency). */
  priceInfo = new Map<string, { micros: number; currency: string }>();
  pendingIds = new Set<string>();
  /** The offers shown in the open shop (frozen when it opened). */
  offers = new Map<string, PackQuote>();
  private busy = false;
  private loggedPending = new Set<string>();
  private connecting = false;
  private listening = false;
  /** An iOS "Restore Purchases" is running. */
  restoring = false;

  constructor(private readonly game: Game, private readonly events: ShopEvents) {}

  /**
   * Debug builds only (app id *.debug, or the Vite dev server; set by main.ts): gem packs get a
   * local test purchase. Never true on the Play build (com.tbse.idlefantasy).
   */
  dev = false;

  /** True when real purchases are possible (native Android with Play Billing, or iOS with StoreKit, connected). */
  get available() { return this.state === 'ready'; }

  owned(id: string) { return this.game.iap.owned.includes(id); }

  async start() {
    if (this.state === 'web' || this.connecting) return;
    this.connecting = true;
    this.state = 'connecting';
    this.events.changed();
    try {
      if (!this.listening) {
        await IdleBilling.addListener('purchasesUpdated', e => {
          if (e.canceled) { analytics.purchaseCancel(); this.events.canceled(); }
          else if (e.error !== undefined) { analytics.purchaseError(e.error); this.events.error(`Purchase failed (code ${e.error}).`); }
          else void this.process(e.purchases ?? [], e.snapshot === true);
        });
        this.listening = true;
      }
      const c = await IdleBilling.connect();
      if (!c.available) { this.state = 'unavailable'; this.events.changed(); return; }
      const { products } = await IdleBilling.queryProducts({ ids: ALL_PRODUCT_IDS });
      this.prices.clear();
      for (const p of products) { this.prices.set(p.id, p.price); this.priceInfo.set(p.id, { micros: p.priceMicros, currency: p.currency }); }
      this.state = 'ready';
      this.events.changed();
      await this.restore();
    } catch {
      this.state = 'unavailable';
      this.events.changed();
    } finally {
      this.connecting = false;
    }
  }

  async restore() {
    if (this.state === 'unavailable') return this.start();
    if (this.state !== 'ready') return;
    try { await this.process((await IdleBilling.getPurchases()).purchases, true); } catch { /* retried on next connect */ }
  }

  /**
   * iOS "Restore Purchases" (shown only on iOS, see restore.ts): AppStore.sync() then grant/own
   * whatever StoreKit reports, through the same ledger as every other purchase (never twice).
   */
  async restorePurchases(): Promise<RestoreOutcome> {
    if (this.state === 'web') return { kind: 'unsupported' };
    if (this.restoring) return { kind: 'busy' };
    if (this.state !== 'ready') {
      await this.start();
      if ((this.state as ShopState) !== 'ready') return { kind: 'unavailable' };
    }
    this.restoring = true;
    this.events.changed();
    const before = new Set(this.game.iap.owned);
    try {
      const r = await IdleBilling.restorePurchases();
      await this.process(r.purchases ?? [], true);
      const owned = [...this.game.iap.owned];
      return { kind: 'done', synced: r.synced !== false, owned, restored: owned.filter(id => !before.has(id)) };
    } catch {
      return { kind: 'failed' };
    } finally {
      this.restoring = false;
      this.events.changed();
    }
  }

  /** Freeze the offers for this shop visit (the numbers on the buttons). */
  setOffers(list: PackQuote[]) {
    this.offers = new Map(list.map(q => [q.id, q]));
  }

  /** Buy a Purple Gem pack (t378u): a fixed amount, nothing to freeze. */
  async buyGems(id: string) {
    const p = gemProductById(id);
    if (!p || this.busy) return;
    // Never silent (Todd, 2026-12-10: "I still can't buy gems."): say why the store can't sell it.
    if (!this.available || !this.prices.has(id)) {
      this.events.error(packUnavailableMessage(p, { state: this.state, price: this.prices.get(id) }));
      return;
    }
    this.busy = true;
    try {
      analytics.selectItem(p, 'gems');
      const r = await IdleBilling.purchase({ id });
      if (!r.launched) { analytics.purchaseError(r.responseCode, id); this.events.error('The store could not start this purchase.'); }
      else analytics.beginCheckout(p, this.priceInfo.get(id)?.micros, this.priceInfo.get(id)?.currency);
    } catch {
      this.events.error('The store is not available right now.');
    } finally {
      this.busy = false;
    }
  }

  /** DEV test purchase (debug builds only): grant a gem pack's gems locally. No Play, no charge. */
  devGrantGems(id: string) {
    const p = gemProductById(id);
    if (!p || !this.dev) return false;
    earnGems(this.game, p.gems, 'iap_dev');
    if (!this.events.save()) { gemsOf(this.game).n -= p.gems; this.events.error('Progress could not be saved; try again.'); return false; }
    this.events.gems?.(p, p.gems);
    return true;
  }

  async buy(id: string) {
    const p = productById(id);
    if (!p || !this.available || this.busy) return;
    if (!p.consumable && this.owned(id)) return;
    // The amount shown is the amount granted: store the frozen offer before Play opens.
    const offer = this.offers.get(id);
    if (!offer || emptyQuote(offer)) return;
    (this.game.iap.quotes ??= {})[id] = { ...offer, gear: offer.gear ? { ...offer.gear } : undefined };
    if (!offer.gear) delete this.game.iap.quotes[id].gear;
    if (!this.events.save()) { this.events.error('Progress could not be saved; try again.'); return; }
    this.busy = true;
    try {
      const r = await IdleBilling.purchase({ id });
      if (!r.launched) { analytics.purchaseError(r.responseCode, id); this.events.error('The store could not start this purchase.'); }
      else analytics.beginCheckout(p, this.priceInfo.get(id)?.micros, this.priceInfo.get(id)?.currency);
    } catch {
      this.events.error('The store is not available right now.');
    } finally {
      this.busy = false;
    }
  }

  /** Grant + finish every PURCHASED purchase; remember PENDING ones to show them as pending. */
  private async process(list: NativePurchase[], snapshot: boolean) {
    const g = this.game;
    if (snapshot) this.pendingIds.clear();
    for (const pu of list) {
      for (const id of pu.productIds) {
        const gp = gemProductById(id);
        if (gp) { await this.processGems(pu, gp); continue; }
        const product = productById(id);
        if (!product) continue;
        if (pu.state === 'pending') { if (!this.loggedPending.has(pu.token)) { this.loggedPending.add(pu.token); analytics.purchasePending(product); } this.pendingIds.add(id); this.events.pending(product); continue; }
        if (pu.state !== 'purchased') continue;
        this.pendingIds.delete(id);
        const before = structuredClone(g);
        let fresh = false;
        if (!product.consumable && pu.acknowledged && !g.iap.granted.includes(pu.token)) {
          // Already acknowledged on another install / before data was cleared: show as owned,
          // never grant a second time.
          g.iap.granted.push(pu.token);
        } else if (markGranted(g, pu.token)) {
          fresh = true;
        }
        if (!product.consumable && !g.iap.owned.includes(id)) g.iap.owned.push(id);
        // Exactly the frozen offer (even if the party changed since); a fresh quote only if none was stored.
        let result: PurchaseGrant | null = null;
        if (fresh) {
          const q = g.iap.quotes?.[id] ?? this.events.quote(product);
          result = applyQuote(g, q);
          if (g.iap.quotes) delete g.iap.quotes[id];
        }
        if (!this.events.save()) {
          Object.assign(g, before);
          this.events.error('Purchase will be retried when progress can be saved.');
          continue;
        }
        if (result) {
          const price = this.priceInfo.get(id);
          analytics.gemPurchase(product, { transactionId: pu.orderId, priceMicros: price?.micros, currency: price?.currency });
          this.events.granted(product, result);
        }
        try {
          await IdleBilling.finish({ token: pu.token, consume: product.consumable });
        } catch { /* retried via restore() on the next connect */ }
      }
    }
    this.events.changed();
  }

  /** A gem pack purchase: grant its gems once per token (recorded before finish), then consume it. */
  private async processGems(pu: NativePurchase, p: GemProduct) {
    const g = this.game;
    if (pu.state === 'pending') { if (!this.loggedPending.has(pu.token)) { this.loggedPending.add(pu.token); analytics.purchasePending(p); } this.pendingIds.add(p.id); return; }
    if (pu.state !== 'purchased') return;
    this.pendingIds.delete(p.id);
    gemsOf(g);   // so a failed save can roll the gem count back too
    const before = structuredClone(g);
    const fresh = markGranted(g, pu.token);
    if (fresh) earnGems(g, p.gems * Math.max(1, Math.floor(pu.quantity || 1)), 'iap');
    if (!this.events.save()) {
      Object.assign(g, before);
      this.events.error('Purchase will be retried when progress can be saved.');
      return;
    }
    if (fresh) {
      const n = p.gems * Math.max(1, Math.floor(pu.quantity || 1)), price = this.priceInfo.get(p.id);
      analytics.gemPurchase(p, { transactionId: pu.orderId, priceMicros: price?.micros, currency: price?.currency, gems: n, balanceAfter: gemCount(g) });
      this.events.gems?.(p, n);
    }
    try {
      await IdleBilling.finish({ token: pu.token, consume: true });
    } catch { /* retried via restore() on the next connect */ }
  }
}
