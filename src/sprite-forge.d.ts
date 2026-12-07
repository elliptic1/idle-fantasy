export type GearType = 'sword' | 'dagger' | 'axe' | 'spear' | 'staff' | 'shield' | 'helmet' | 'armor' | 'ring' | 'cloak';
export const TYPES: GearType[];
export const LEVEL_TIERS: number[];
/** Icon, name and palette for one item at one level (deterministic; level has no cap). */
export function generate(seed: string, type: GearType, level: number, rarity?: number): {
  size: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  kind: Uint8Array;
  name: string;
  level: number;
  tier: number;
  look: number;
  element: string | null;
  material: string;
  parts: Record<string, unknown> | undefined;
  /** 4-shade hex ramps [dark, mid, light, shine]. */
  palette: { metal: string[]; fit: string[]; cloth: string[]; gem: string[] };
};
