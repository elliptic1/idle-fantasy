// A quick flavor line for every base item (Todd, 2026-12-10: the found-item card shows "a fun
// picture, the name of it, how it changes my stats, and maybe a quick five-word description").
// Keyed by the forge's base noun (sprite-forge ITEM_NOUNS); about five words each, never more than
// six (tests/item-blurbs.test.ts). Anything without its own line falls back by type, then by slot.
import type { GearType } from '../sprite-forge.js';

export const ITEM_BLURBS: Record<string, string> = {
  // swords
  Sword: 'Sharp, shiny, and ready.',
  Blade: 'Swift steel for bold heroes.',
  Longsword: 'Long reach, longer legends.',
  Saber: 'Curved, quick, and very dashing.',
  Broadsword: 'Wide blade, big swings.',
  Flamberge: 'A wavy blade that bites.',
  // daggers
  Dagger: 'Small, quick, and sneaky.',
  Knife: 'Tiny blade, big surprises.',
  Dirk: 'Short, sharp, and loyal.',
  // axes
  Axe: 'Chops trees and trolls alike.',
  Hatchet: 'Light, handy, and hungry.',
  Cleaver: 'Heavy chops, no questions.',
  Battleaxe: 'Two edges, twice the fun.',
  // spears
  Spear: 'Poke from a safe distance.',
  Pike: 'Very long. Very pointy.',
  Lance: 'Charge first, ask later.',
  // staves
  Staff: 'Hums softly with old magic.',
  Rod: 'Crackles with tiny sparks.',
  Scepter: 'Royal sparkle, royal power.',
  'Walking Staff': 'Sturdy stick for long roads.',
  // shields
  Shield: 'Blocks blows, keeps smiles.',
  Buckler: 'Small, round, and sassy.',
  'Tower Shield': 'A whole wall to hide behind.',
  'Kite Shield': 'Pointy at the bottom, brave.',
  // helmets
  Helm: 'Keeps your thinking safe.',
  Cap: 'Snug, simple, surprisingly tough.',
  'Horned Helm': 'Horns make everything braver.',
  'Winged Helm': 'Fly-away style, steel inside.',
  Barbute: 'Face guarded, eyes sharp.',
  // armor
  Jerkin: 'Soft leather, quick feet.',
  Chainmail: 'Jingles nicely, stops arrows.',
  'Scale Mail': 'Shiny scales like a dragon.',
  Breastplate: 'Solid steel over your heart.',
  Cuirass: 'Polished, proud, and protective.',
  Mail: 'Linked rings, stout heart.',
  Hauberk: 'Head-to-knee chain comfort.',
  // rings
  Ring: 'A little loop of luck.',
  Band: 'Plain band, lucky owner.',
  Signet: 'Fancy seal, fancier fortune.',
  // cloaks
  Cloak: 'Swishy, mysterious, and lucky.',
  Cape: 'Dramatic flair for every step.',
  Mantle: 'Warm shoulders, bright fortune.',
  Capelet: 'Light, warm, and lucky.',
};

/** By type, for any base item without its own line. */
export const TYPE_BLURBS: Record<GearType, string> = {
  sword: 'A trusty blade for battle.', dagger: 'Quick and quiet steel.', axe: 'Heavy, hungry, and sharp.',
  spear: 'Long, pointy, and proud.', staff: 'Hums with quiet magic.', shield: 'Stands between you and harm.',
  helmet: 'Keeps your head attached.', armor: 'Sturdy cover for brave hearts.', ring: 'A small circle of luck.',
  cloak: 'Swishy, cozy, and lucky.',
};

/** By slot (0 weapon, 1 armor, 2 trinket): the last fallback. */
export const SLOT_BLURBS = ['Sharp and ready for battle.', 'Tough gear for tough days.', 'A little extra luck.'] as const;

/** The flavor line for a found item. */
export function itemBlurb(noun: string | undefined, type: GearType | undefined, slot: number): string {
  return (noun && ITEM_BLURBS[noun]) || (type && TYPE_BLURBS[type]) || SLOT_BLURBS[((slot % 3) + 3) % 3];
}
