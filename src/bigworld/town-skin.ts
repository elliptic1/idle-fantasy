// A town looks the same inside as outside (Todd 2026-12-28): the streets seen from above (town-draw.ts) are
// painted from the very colours its walls, houses and roofs have on the land (structures.ts townColours), on the
// ground of the country it stands in (palettes.ts BIOMES). Pure; one per visit.
import { BIOMES, familyOf, type Biome } from '../palettes';
import {
  C_ARCANE, C_ARCROOF, C_BANNER, C_CLOTH, C_CLOTH2, C_GLASS, C_GOLD, C_HAY, C_LEAF, C_LIGHT, C_PLASTER, C_PLASTER2, C_PLASTER3, C_ROOF, C_ROOF2, C_ROOF3,
  C_STONE, C_STONE_TOP, C_TIMBER, C_TOWER_ROOF, C_WOOD, townColours,
} from './structures';

export interface TownSkin {
  /** The land: turf (two shades of a checker, a blade), the street and its paving, the bank at the map's edge. */
  turf: string; turf2: string; blade: string; bank: string; bankTop: string;
  road: string; road2: string; roadDark: string; roadLight: string;
  pave: string; pave2: string; paveDark: string; paveLight: string;
  water: string; leaf: string; leafLight: string; leafDark: string; flora: Biome['flora'];
  /** The buildings: three plasters, dressed stone, timber, the three house roofs and the tower roofs. */
  plaster: string[]; plasterDark: string; stone: string; stoneTop: string; timber: string; wood: string; woodLight: string; glass: string; light: string;
  roofs: string[]; tower: string; banner: string; gold: string; cloth: string; cloth2: string; hay: string; arcane: string; arcaneRoof: string;
}

type C3 = ArrayLike<number>;
/** `c` times k, as #rrggbb. */
export const shade = (c: C3, k = 1) => '#' + [0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(c[i] * k))).toString(16).padStart(2, '0')).join('');
const mix = (a: C3, b: C3, k: number) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * k);

/** What the ground is on the spot: looks (palettes.ts BIOMES) and their shares, the strongest first (gen.ts paletteBlend). */
export type Ground = readonly { pal: number; w: number }[];
/** A colour of the ground's looks, by their shares. */
export function blendOf(ground: Ground, of: (pal: number) => C3): number[] {
  const out = [0, 0, 0];
  let sum = 0;
  for (const { pal, w } of ground) { const c = of(pal); sum += w; for (let k = 0; k < 3; k++) out[k] += c[k] * w; }
  return sum > 0 ? out.map(v => v / sum) : Array.from(of(0));
}

/** The look of town `q`, built in the manner of a region of palette `pal`, on `ground` (default: that region's own). */
export function townSkin(seed: number, q: { id: string; n?: number }, pal: number, ground: Ground = [{ pal, w: 1 }]): TownSkin {
  const t = townColours(seed, q, familyOf(pal)), land = (k: 'turf' | 'path' | 'water') => blendOf(ground, i => (BIOMES[i] ?? BIOMES[0])[k]);
  const b = { turf: land('turf'), path: land('path'), water: land('water'), flora: (BIOMES[ground[0]?.pal ?? pal] ?? BIOMES[0]).flora };
  const at = (k: number) => t.subarray(k * 3, k * 3 + 3), c = (k: number, m = 1) => shade(at(k), m);
  const pave = mix(b.path, [150, 146, 140], 0.6).map(v => v + 6);   // ground3d.ts: the paving round a town's walls
  // Hedges and clipped trees: the outside's green, leaning toward the country's own.
  const leaf = mix(at(C_LEAF), b.turf, 0.2);
  return {
    turf: shade(b.turf), turf2: shade(b.turf, 1.05), blade: shade(b.turf, 0.76), bank: shade(b.turf, 0.6), bankTop: shade(b.turf, 0.8),
    road: shade(b.path), road2: shade(b.path, 0.95), roadDark: shade(b.path, 0.8), roadLight: shade(b.path, 1.1),
    pave: shade(pave), pave2: shade(pave, 0.95), paveDark: shade(pave, 0.84), paveLight: shade(pave, 1.12),
    water: shade(b.water), leaf: shade(leaf), leafLight: shade(leaf, 1.3), leafDark: shade(leaf, 0.68), flora: b.flora,
    plaster: [c(C_PLASTER), c(C_PLASTER2), c(C_PLASTER3)], plasterDark: c(C_PLASTER, 0.78), stone: c(C_STONE, 0.9), stoneTop: c(C_STONE_TOP, 1.08),
    timber: c(C_TIMBER), wood: c(C_WOOD, 0.72), woodLight: c(C_WOOD, 1.05), glass: c(C_GLASS), light: c(C_LIGHT),
    roofs: [c(C_ROOF), c(C_ROOF2), c(C_ROOF3)], tower: c(C_TOWER_ROOF), banner: c(C_BANNER), gold: c(C_GOLD), cloth: c(C_CLOTH), cloth2: c(C_CLOTH2),
    hay: c(C_HAY), arcane: c(C_ARCANE), arcaneRoof: c(C_ARCROOF),
  };
}
/** A town with no place on the land (tools, tests): the home meadows. */
export const HOME_SKIN: TownSkin = townSkin(0, { id: 'home' }, 0);
/** The skin as an interior theme (interior.ts THEMES): the floor art's ground, edge and water. */
export const skinTheme = (s: TownSkin) => ({ wall: s.bank, top: s.bankTop, floor: s.turf, floor2: s.turf2, accent: s.gold, hazard: s.water, label: 'Town' });
