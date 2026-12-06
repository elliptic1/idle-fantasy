export type GearType = 'sword' | 'dagger' | 'axe' | 'spear' | 'staff' | 'shield' | 'helmet' | 'armor' | 'ring';
export const TYPES: GearType[];
export const LEVEL_TIERS: number[];
export function generate(seed: string, type: GearType, level: number): {
  size: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  kind: Uint8Array;
  name: string;
  level: number;
  tier: number;
};
