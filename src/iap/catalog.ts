// Single source of truth for in-app products (Google Play Billing, all "INAPP" one-time products).
// Prices are PLACEHOLDERS pending Todd's approval; real prices come from Play at runtime.
// Grants are measured in hours of the player's current frontier idle rate (see design/05 §8),
// so a pack is equally useful early and late and can never skip a region gate.

export type Grant = { xpHours?: number; goldHours?: number; skipHours?: number };
export interface Product {
  id: string;
  name: string;
  blurb: string;
  consumable: boolean;
  placeholderUsd: string;
  grant: Grant;
}

export const PRODUCTS: Product[] = [
  { id: 'com.tbse.idlefantasy.gold.sack', name: 'Gold Sack', blurb: '2 hours of gold', consumable: true, placeholderUsd: '$0.99', grant: { goldHours: 2 } },
  { id: 'com.tbse.idlefantasy.gold.chest', name: 'Gold Chest', blurb: '8 hours of gold', consumable: true, placeholderUsd: '$2.99', grant: { goldHours: 8 } },
  { id: 'com.tbse.idlefantasy.gold.vault', name: 'Gold Vault', blurb: '24 hours of gold', consumable: true, placeholderUsd: '$4.99', grant: { goldHours: 24 } },
  { id: 'com.tbse.idlefantasy.xp.scroll', name: 'XP Scroll', blurb: '2 hours of experience', consumable: true, placeholderUsd: '$0.99', grant: { xpHours: 2 } },
  { id: 'com.tbse.idlefantasy.xp.tome', name: 'XP Tome', blurb: '8 hours of experience', consumable: true, placeholderUsd: '$2.99', grant: { xpHours: 8 } },
  { id: 'com.tbse.idlefantasy.xp.grimoire', name: 'XP Grimoire', blurb: '24 hours of experience', consumable: true, placeholderUsd: '$4.99', grant: { xpHours: 24 } },
  { id: 'com.tbse.idlefantasy.timeskip.4h', name: '4-Hour Time Skip', blurb: '4 hours of XP and gold, plus eligible gear', consumable: true, placeholderUsd: '$2.99', grant: { skipHours: 4 } },
  { id: 'com.tbse.idlefantasy.bundle.starter', name: 'Starter Bundle', blurb: 'One time: 8h gold + 8h XP + a 4h time skip', consumable: false, placeholderUsd: '$7.99', grant: { goldHours: 8, xpHours: 8, skipHours: 4 } },
];

export const productById = (id: string) => PRODUCTS.find(p => p.id === id);
