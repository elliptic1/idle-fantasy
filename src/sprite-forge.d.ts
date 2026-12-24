export type GearType = 'sword' | 'dagger' | 'axe' | 'spear' | 'staff' | 'shield' | 'helmet' | 'armor' | 'ring' | 'cloak';
export const TYPES: GearType[];
export const LEVEL_TIERS: number[];
/** Every base item noun the forge can name, by type (the item catalog). */
export const ITEM_NOUNS: Record<GearType, string[]>;
/** Icon, name and palette for one item at one level (deterministic; level has no cap). */
export function generate(seed: string, type: GearType, level: number, rarity?: number): {
  size: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  kind: Uint8Array;
  name: string;
  /** The base item ("Capelet", "Saber"): one of ITEM_NOUNS[type]. */
  noun: string;
  level: number;
  tier: number;
  look: number;
  element: string | null;
  material: string;
  parts: Record<string, unknown> | undefined;
  /** Body armour as drawn on the icon (type 'armor' only): style, 4-shade ramps, spiked pauldrons, gold edge and gem. */
  suit: { style: 'padded' | 'chain' | 'scale' | 'plate'; spikes: boolean; jewelled: boolean; body: string[]; pads: string[]; gem: string[] } | null;
  /** Design parameters for hi-res re-rasters (weapons and shields; null for the rest). */
  hd: ForgeHD | null;
  /** 4-shade hex ramps [dark, mid, light, shine]. */
  palette: { metal: string[]; fit: string[]; cloth: string[]; gem: string[] };
};
/** The builder's geometry (icon pixels; diagonal s / v space for weapons) plus material keys. */
export interface ForgeHD {
  [k: string]: unknown;
  tier: number;
  level: number;
  mats: { metal: string; fit: string; wrap: string; cloth: string; gem: string; el: string | null };
  /** Material key after any re-dye of the icon. */
  dye: (key: string) => string;
  shift: [number, number];
  glow: string | null;
}
export function forgePalette(key: string): string[] | null;
