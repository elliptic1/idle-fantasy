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
  { id: 'com.tbse.idlefantasy.gold.sack', name: 'Gold Sack', blurb: 'About one gear upgrade of gold', consumable: true, placeholderUsd: '$0.99', kind: 'pack', pack: { tier: 0, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.gold.chest', name: 'Gold Chest', blurb: 'About three gear upgrades of gold', consumable: true, placeholderUsd: '$2.99', kind: 'pack', pack: { tier: 1, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.gold.vault', name: 'Gold Vault', blurb: 'About six gear upgrades of gold', consumable: true, placeholderUsd: '$4.99', kind: 'pack', pack: { tier: 2, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.xp.scroll', name: 'XP Scroll', blurb: 'Half a day of XP, a little gold', consumable: true, placeholderUsd: '$0.99', kind: 'pack', pack: { tier: 0, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.xp.tome', name: 'XP Tome', blurb: 'A day of XP, a little gold', consumable: true, placeholderUsd: '$2.99', kind: 'pack', pack: { tier: 1, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.xp.grimoire', name: 'XP Grimoire', blurb: 'Three days of XP, a little gold', consumable: true, placeholderUsd: '$4.99', kind: 'pack', pack: { tier: 2, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.timeskip.4h', name: 'Hero Pack', blurb: 'A day of XP, two upgrades of gold and a gear item', consumable: true, placeholderUsd: '$2.99', kind: 'time_skip', pack: { tier: 1, lean: 'mix', gear: true } },
  { id: 'com.tbse.idlefantasy.bundle.starter', name: 'Starter Bundle', blurb: 'One time: a week of XP, seven upgrades of gold and a gear item', consumable: false, placeholderUsd: '$4.99', kind: 'bundle', pack: { tier: 3, lean: 'mix', gear: true } },
];

export const productById = (id: string) => PRODUCTS.find(p => p.id === id);

/**
 * Purple Gem packs (t378u): consumable INAPP products that grant a fixed number of gems (gems.ts).
 * Ids are final; the products are NOT yet created in Play Console (they show as unavailable until
 * they are). Granted once per purchase token through the same ledger as the packs above.
 */
export interface GemProduct { id: string; name: string; gems: number; placeholderUsd: string; consumable: true; kind: 'gems' }
export const GEM_PRODUCTS: GemProduct[] = [
  { id: 'com.tbse.idlefantasy.gems.80', name: 'Pouch of Gems', gems: 80, placeholderUsd: '$0.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.450', name: 'Bag of Gems', gems: 450, placeholderUsd: '$4.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.1000', name: 'Chest of Gems', gems: 1000, placeholderUsd: '$9.99', consumable: true, kind: 'gems' },
  { id: 'com.tbse.idlefantasy.gems.2200', name: 'Hoard of Gems', gems: 2200, placeholderUsd: '$19.99', consumable: true, kind: 'gems' },
];
export const gemProductById = (id: string) => GEM_PRODUCTS.find(p => p.id === id);
/** Every product id queried from Play. */
export const ALL_PRODUCT_IDS = [...PRODUCTS.map(p => p.id), ...GEM_PRODUCTS.map(p => p.id)];
