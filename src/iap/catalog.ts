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
  { id: 'com.tbse.idlefantasy.gold.sack', name: 'Gold Sack', blurb: 'Half a day, mostly gold', consumable: true, placeholderUsd: '$0.99', kind: 'pack', pack: { tier: 0, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.gold.chest', name: 'Gold Chest', blurb: 'A day, mostly gold', consumable: true, placeholderUsd: '$2.99', kind: 'pack', pack: { tier: 1, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.gold.vault', name: 'Gold Vault', blurb: 'Three days, mostly gold', consumable: true, placeholderUsd: '$4.99', kind: 'pack', pack: { tier: 2, lean: 'gold' } },
  { id: 'com.tbse.idlefantasy.xp.scroll', name: 'XP Scroll', blurb: 'Half a day, mostly XP', consumable: true, placeholderUsd: '$0.99', kind: 'pack', pack: { tier: 0, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.xp.tome', name: 'XP Tome', blurb: 'A day, mostly XP', consumable: true, placeholderUsd: '$2.99', kind: 'pack', pack: { tier: 1, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.xp.grimoire', name: 'XP Grimoire', blurb: 'Three days, mostly XP', consumable: true, placeholderUsd: '$4.99', kind: 'pack', pack: { tier: 2, lean: 'xp' } },
  { id: 'com.tbse.idlefantasy.timeskip.4h', name: 'Hero Pack', blurb: 'A day of gold and XP, weighted to what you need, plus a gear item', consumable: true, placeholderUsd: '$2.99', kind: 'time_skip', pack: { tier: 1, lean: 'mix', gear: true } },
  { id: 'com.tbse.idlefantasy.bundle.starter', name: 'Starter Bundle', blurb: 'One time: a week of gold and XP, plus a gear item', consumable: false, placeholderUsd: '$4.99', kind: 'bundle', pack: { tier: 3, lean: 'mix', gear: true } },
];

export const productById = (id: string) => PRODUCTS.find(p => p.id === id);
