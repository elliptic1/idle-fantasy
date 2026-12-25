// Single source of truth for in-app products (Google Play Billing, all "INAPP" one-time products).
// Reference USD prices are approved; real prices come from Play at runtime. Product ids never change.
// Grants are progress-scaled packs (packs.ts): each sells time skipped, sized to what the party
// needs next, frozen when the shop opens and applied exactly once per purchase token.
import type { Lean, Tier } from './packs';

export interface PackSpec { tier: Tier; lean: Lean; /** Also one gear item a tier under the cap. */ gear?: boolean }
export interface Product {
  id: string;
  name: string;
  blurb: string;
  consumable: boolean;
  placeholderUsd: string;
  /** Analytics item category. */
  kind: 'pack' | 'time_skip' | 'bundle';
  pack: PackSpec;
}

export const PRODUCTS: Product[] = [
  { id: 'com.tbse.idlefantasy.gold.sack', name: 'Gold Sack', blurb: 'Four hours of gold', consumable: true, placeholderUsd: '$0.99', kind: 'pack', pack: { tier: 0, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.gold.chest', name: 'Gold Chest', blurb: 'Thirteen hours of gold', consumable: true, placeholderUsd: '$2.99', kind: 'pack', pack: { tier: 1, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.gold.vault', name: 'Gold Vault', blurb: 'A full day of gold', consumable: true, placeholderUsd: '$4.99', kind: 'pack', pack: { tier: 2, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.xp.scroll', name: 'XP Scroll', blurb: 'Half a day of XP, a little gold', consumable: true, placeholderUsd: '$0.99', kind: 'pack', pack: { tier: 0, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.xp.tome', name: 'XP Tome', blurb: 'A day and a half of XP, a little gold', consumable: true, placeholderUsd: '$2.99', kind: 'pack', pack: { tier: 1, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.xp.grimoire', name: 'XP Grimoire', blurb: 'Three days of XP, a little gold', consumable: true, placeholderUsd: '$4.99', kind: 'pack', pack: { tier: 2, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.timeskip.4h', name: 'Hero Pack', blurb: 'Most of a day of XP, six hours of gold and a gear item', consumable: true, placeholderUsd: '$2.99', kind: 'time_skip', pack: { tier: 1, lean: 'mix', gear: true } },
  { id: 'com.tbse.idlefantasy.bundle.starter', name: 'Starter Bundle', blurb: 'One time: four days of XP, two days of gold and a gear item', consumable: false, placeholderUsd: '$4.99', kind: 'bundle', pack: { tier: 3, lean: 'mix', gear: true } },
];

export const productById = (id: string) => PRODUCTS.find(p => p.id === id);

/**
 * Purple Gem packs (t378u): consumable INAPP products that grant a fixed number of gems (gems.ts).
 * Granted once per purchase token through the same ledger as the packs above.
 *
 * 2026-12-25 (Todd: balance it the way Clash of Clans and AdVenture Capitalist do): the six-step ladder
 * Clash of Clans sells, 80 / 500 / 1,200 / 2,500 / 6,500 / 14,000 gems for $0.99 to $99.99 (24%, 49%,
 * 55%, 61% and 73% more gems a dollar than the Pouch). It was 80 / 450 / 1,000 / 2,200 (12%, 24%, 36%)
 * and stopped at $19.99. Product ids never change, so three ids keep the old size in their name. The
 * first four are live in both stores, the two big ones on Google Play; until a store lists a pack the
 * shop shows it greyed with the reason (gempacks.ts).
 */
export interface GemProduct { id: string; name: string; gems: number; placeholderUsd: string; consumable: true; kind: 'gems' }
export const GEM_PRODUCTS: GemProduct[] = [
  { id: 'com.tbse.idlefantasy.gems.80', name: 'Pouch of Gems', gems: 80, placeholderUsd: '$0.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.450', name: 'Bag of Gems', gems: 500, placeholderUsd: '$4.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.1000', name: 'Chest of Gems', gems: 1200, placeholderUsd: '$9.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.2200', name: 'Hoard of Gems', gems: 2500, placeholderUsd: '$19.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.6500', name: 'Trove of Gems', gems: 6500, placeholderUsd: '$49.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.14000', name: 'Mountain of Gems', gems: 14000, placeholderUsd: '$99.99', consumable: true, kind: 'gems' },
];
export const gemProductById = (id: string) => GEM_PRODUCTS.find(p => p.id === id);
/** Every product id queried from Play. */
export const ALL_PRODUCT_IDS = [...PRODUCTS.map(p => p.id), ...GEM_PRODUCTS.map(p => p.id)];
