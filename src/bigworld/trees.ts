// Big overworld trees (Todd, t383u: "All the trees are like the same height as the characters and
// they don't really look like intimidating big forest trees"). Saplings and shrubs keep the small
// flora sprites (art.ts tree()); young, mature and old-growth trees are drawn here at their real size
// in the same prop pixel scale, so a mature tree stands about three to four heroes tall and an old
// giant five to six. Each biome has its own species mix. A soft dithered canopy shadow is baked
// under every tree so it sits on the ground.
import { BARK, BONE, CRIMSON, Pix, WHITE, rampHex, rng, type RGB } from '../pix';

/** Size classes (flora.ts lays them out): shrub/sapling, young, mature, old growth. */
export const TreeSize = { Shrub: 0, Young: 1, Mature: 2, Old: 3 } as const;
/** Tree height in prop art pixels per size class (a hero is about 19 prop pixels tall at the party). */
export const TREE_H = [0, 36, 66, 100];

export type Species = 'oak' | 'birch' | 'fir' | 'snowfir' | 'willow' | 'cypress' | 'dead' | 'palm' | 'glow' | 'saguaro' | 'shard';

/** Species mix per biome flora (palettes.ts Biome.flora). */
export const SPECIES: Record<string, Species[]> = {
  round: ['oak', 'oak', 'birch'],
  pine: ['fir', 'fir', 'oak'],
  snowpine: ['snowfir'],
  reed: ['willow', 'cypress'],
  deadtree: ['dead'],
  coral: ['palm'],
  spire: ['cypress', 'oak'],
  crystal: ['shard', 'fir'],
  veil: ['glow'],
  cactus: ['saguaro'],
};

export function speciesFor(flora: string, look: number): Species {
  const list = SPECIES[flora] ?? SPECIES.round;
  return list[look % list.length];
}

const LEAF: Record<string, RGB[]> = {
  oak: rampHex('#1c4c38', '#2e7a44', '#5cac4c', '#a8dc6c'),
  oakDeep: rampHex('#123a2c', '#205c38', '#3c8a44', '#78b85c'),
  birch: rampHex('#2c5c2c', '#4c8c3c', '#84bc54', '#c8e884'),
  fir: rampHex('#0c2c2c', '#164c3c', '#2c7448', '#5ca05c'),
  snowfir: rampHex('#14304c', '#1e4c5c', '#346c6c', '#5c9484'),
  willow: rampHex('#24402c', '#3c6440', '#64904c', '#9cbc6c'),
  cypress: rampHex('#14202c', '#243c3c', '#3c5c4c', '#68845c'),
  palm: rampHex('#145c4c', '#20906c', '#4cc488', '#a8f0b0'),
  glow: rampHex('#0c1430', '#1c2c54', '#2c4878', '#486ca0'),
  shard: rampHex('#28183c', '#48305c', '#6c4c80', '#9c7ca8'),
  saguaro: rampHex('#1c4c34', '#34784a', '#5ca85c', '#a0d888'),
  // Bare, charred branches (lava fields, 2026-12-12): without it the far crowns of dead woods fell back to
  // green oak leaves, a green treeline on the horizon of the ash plains.
  dead: rampHex('#160e10', '#281a1a', '#3e2c28', '#5a4238'),
};
/** Leaf colour ramp (dark .. highlight) of a species, for canopy impostors seen far off (horizon.ts). */
export const leafRamp = (sp: Species): RGB[] => LEAF[sp] ?? LEAF.oak;
const CHAR = rampHex('#140c10', '#2c1c1e', '#48302c', '#6c4c40');
const EMBER = rampHex('#7c1c08', '#e04c10', '#ffa030', '#fff0a0');
const GLOW = rampHex('#0c6c5c', '#1cb498', '#5cf0c8', '#e4fff4');
const BIRCH_BARK = rampHex('#5c5860', '#b4b0b0', '#e4e0d8', '#fcfaf0');
const BLOOM = rampHex('#a04c7c', '#e47ca8', '#ffb4cc', '#fff0f4');

/** Canopy half-width (art px) of a tree of height h, by species. */
export function crownOf(sp: Species, h: number) {
  return h * (sp === 'cypress' ? 0.16 : sp === 'birch' ? 0.24 : sp === 'fir' || sp === 'snowfir' || sp === 'shard' ? 0.27 : sp === 'saguaro' ? 0.2 : sp === 'palm' ? 0.36 : 0.38);
}

/** A cloud of overlapping leaf clumps: back ones darker, front ones lit (a broad canopy). */
function crown(b: Pix, cx: number, cy: number, rx: number, ry: number, leaf: number, r: () => number, n: number) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r());
      const x = cx + Math.cos(a) * rx * 0.62 * d, y = cy + Math.sin(a) * ry * 0.55 * d + (pass ? ry * 0.12 : -ry * 0.05);
      const s = (0.34 + r() * 0.2) * (pass ? 0.85 : 1);
      b.ell(x, y, rx * s, ry * s * 1.05, leaf, { bias: pass ? 0.06 : -0.22 });
    }
  }
  b.ell(cx - rx * 0.12, cy - ry * 0.3, rx * 0.42, ry * 0.36, leaf, { bias: 0.14 });
}

/** Draw one big tree into a Pix (origin at the trunk's foot). */
function drawTree(b: Pix, sp: Species, h: number, r: () => number) {
  const bark = b.mat(sp === 'birch' ? BIRCH_BARK : sp === 'dead' ? CHAR : BARK);
  const tw = Math.max(2, h * (sp === 'birch' || sp === 'cypress' ? 0.045 : sp === 'palm' ? 0.05 : 0.075));
  const W = crownOf(sp, h);
  switch (sp) {
    case 'oak': case 'glow': {
      const leaf = b.mat(sp === 'glow' ? LEAF.glow : h > 80 ? LEAF.oakDeep : LEAF.oak);
      const trunkTop = h * 0.5;
      b.poly([-tw * 1.3, 0, -tw * 0.5, -h * 0.08, tw * 0.5, -h * 0.08, tw * 1.3, 0], bark, 0.3);   // root flare
      b.cyl(-tw / 2, -trunkTop, tw, trunkTop, bark);
      for (const s of [-1, 1]) b.limb(0, -trunkTop * 0.82, s * W * 0.45, -trunkTop - h * 0.12, Math.max(0.8, tw * 0.28), bark);
      b.limb(0, -trunkTop, W * 0.1, -h * 0.78, Math.max(0.8, tw * 0.3), bark);
      crown(b, 0, -h * 0.7, W, h * 0.3, leaf, r, 7 + Math.round(h / 22));
      if (sp === 'glow') { const g = b.mat(GLOW); for (let i = 0; i < 4 + h / 14; i++) b.dot((r() - 0.5) * W * 1.6, -h * 0.5 - r() * h * 0.42, g, 3 + (i & 1), 1); }
      else if (h > 50 && r() < 0.5) { const m = b.mat(r() < 0.5 ? CRIMSON : BLOOM); for (let i = 0; i < h / 10; i++) b.dot((r() - 0.5) * W * 1.6, -h * 0.5 - r() * h * 0.42, m, 3, 1); }
      break;
    }
    case 'birch': {
      const leaf = b.mat(LEAF.birch), mark = b.mat(CHAR);
      b.cyl(-tw / 2, -h * 0.78, tw, h * 0.78, bark);
      for (let y = -4; y > -h * 0.75; y -= 3 + r() * 5) b.rect(-tw / 2 + (r() < 0.5 ? 0 : tw * 0.4), y, Math.max(1, tw * 0.5), 1, mark, 1);
      b.limb(0, -h * 0.5, -W * 0.5, -h * 0.66, 0.7, bark);
      b.limb(0, -h * 0.58, W * 0.45, -h * 0.74, 0.7, bark);
      crown(b, 0, -h * 0.74, W, h * 0.24, leaf, r, 6 + Math.round(h / 30));
      break;
    }
    case 'fir': case 'snowfir': case 'shard': {
      const leaf = b.mat(LEAF[sp]), snow = sp === 'snowfir' ? b.mat(WHITE) : -1;
      b.cyl(-tw / 2, -h * 0.2, tw, h * 0.2, bark);
      const tiers = 4 + Math.round(h / 24);
      for (let i = 0; i < tiers; i++) {
        const f = i / tiers, y0 = -h * (0.1 + f * 0.8), y1 = -h * (0.1 + (i + 1.6) / tiers * 0.8);
        const w = W * (1 - f * 0.78) * (0.92 + r() * 0.16);
        const ya = Math.max(y1, -h), droop = h * 0.03;
        b.poly([-w, y0 + droop, -w * 0.55, y0 - 1, w * 0.55, y0 - 1, w, y0 + droop, w * 0.12, ya + 2, 0, ya, -w * 0.12, ya + 2], leaf,
          (x, y) => 0.62 - x / W * 0.4 - (y - ya) / h * 0.5);
        if (snow >= 0) b.poly([-w * 0.5, (y0 + ya) / 2 + 2, 0, ya, w * 0.4, (y0 + ya) / 2 + 1, 0, (y0 + ya) / 2], snow, (x) => 0.75 - x / W * 0.2);
      }
      if (sp === 'shard') { const g = b.mat(rampHex('#5c1460', '#a02c9c', '#e468d4', '#ffd4f8')); for (let i = 0; i < h / 16; i++) b.dot((r() - 0.5) * W, -h * 0.2 - r() * h * 0.6, g, 3, 1); }
      break;
    }
    case 'cypress': {
      const leaf = b.mat(LEAF.cypress);
      b.cyl(-tw / 2, -h * 0.14, tw, h * 0.14, bark);
      b.ell(0, -h * 0.55, W, h * 0.45, leaf, { bias: -0.05 });
      for (let i = 0; i < 4; i++) b.ell((r() - 0.5) * W * 0.8, -h * (0.3 + r() * 0.5), W * 0.55, h * 0.16, leaf, { bias: 0.05 });
      break;
    }
    case 'willow': {
      const leaf = b.mat(LEAF.willow);
      b.poly([-tw * 1.4, 0, -tw * 0.5, -h * 0.1, tw * 0.5, -h * 0.1, tw * 1.4, 0], bark, 0.3);
      b.cyl(-tw / 2, -h * 0.55, tw, h * 0.55, bark);
      b.limb(0, -h * 0.5, -W * 0.5, -h * 0.72, tw * 0.3, bark);
      b.limb(0, -h * 0.52, W * 0.55, -h * 0.7, tw * 0.3, bark);
      crown(b, 0, -h * 0.74, W, h * 0.2, leaf, r, 6 + Math.round(h / 30));
      // Hanging curtains of fronds.
      for (let x = -W * 0.95; x <= W * 0.95; x += 2 + r() * 1.5) {
        const top = -h * 0.74 + Math.abs(x) / W * h * 0.12, len = h * (0.25 + r() * 0.22) * (1 - Math.abs(x) / W * 0.35);
        b.line(x, top, x + (r() - 0.5) * 2, top + len, leaf, 1 + (r() < 0.3 ? 1 : 0) + Math.round(r()), 1);
      }
      break;
    }
    case 'dead': {
      const ember = b.mat(EMBER);
      b.limb(0, 0, r() * 4 - 2, -h * 0.62, tw * 0.55, bark);
      const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
        const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
        b.limb(x, y, ex, ey, w, bark);
        if (depth < 3) { branch(ex, ey, a - 0.35 - r() * 0.4, len * 0.7, w * 0.65, depth + 1); branch(ex, ey, a + 0.35 + r() * 0.4, len * 0.7, w * 0.65, depth + 1); }
      };
      branch(0, -h * 0.55, -Math.PI / 2 - 0.5, h * 0.22, tw * 0.35, 0);
      branch(0, -h * 0.62, -Math.PI / 2 + 0.45, h * 0.22, tw * 0.35, 0);
      for (let i = 0; i < 3 + h / 25; i++) b.dot((r() - 0.5) * tw, -2 - r() * h * 0.55, ember, 3 + (i & 1), 1);
      break;
    }
    case 'palm': {
      const leaf = b.mat(LEAF.palm), nut = b.mat(BONE);
      const lean = (r() - 0.5) * h * 0.3;
      let px = 0, py = 0;
      for (let i = 1; i <= 6; i++) { const t = i / 6, x = lean * t * t, y = -h * 0.8 * t; b.limb(px, py, x, y, tw * (0.62 - t * 0.15), bark); px = x; py = y; }
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.48 + (r() - 0.5) * 0.2, len = W * (0.9 + r() * 0.3);
        const mx = px + Math.cos(a) * len * 0.55, my = py + Math.sin(a) * len * 0.45 - h * 0.05;
        const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len * 0.3 + h * 0.12;
        b.line(px, py, mx, my, leaf, 2, 2.2); b.line(mx, my, ex, ey, leaf, 1, 1.6);
      }
      b.ell(px, py + 2, 2.4, 1.8, nut);
      break;
    }
    case 'saguaro': {
      const g = b.mat(LEAF.saguaro), spine = b.mat(BONE);
      const cw = Math.max(3, h * 0.11);
      b.cyl(-cw / 2, -h, cw, h, g); b.ell(0, -h, cw / 2, cw * 0.4, g, { bias: 0.15 });
      for (const [s, y0, len] of [[-1, 0.45, 0.28], [1, 0.58, 0.24]] as const) {
        const ax = s * W * 0.9, ay = -h * y0;
        b.cyl(Math.min(0, ax), ay - cw * 0.3, Math.abs(ax), cw * 0.6, g);
        b.cyl(ax - cw * 0.35, ay - h * len, cw * 0.7, h * len, g); b.ell(ax, ay - h * len, cw * 0.35, cw * 0.3, g, { bias: 0.15 });
      }
      for (let i = 0; i < h / 5; i++) b.dot((r() - 0.5) * cw, -2 - r() * (h - 3), spine, 4, 1);
      break;
    }
  }
}

/** A finished big tree: canvas and feet point (prop art pixels, drawn at the prop scale). */
export interface TreeSprite { c: HTMLCanvasElement; ox: number; oy: number; w: number; h: number }
const cache = new Map<string, TreeSprite>();

/** The sprite for one tree (cached by species, size, biome and look). */
export function bigTree(sp: Species, size: number, look: number): TreeSprite {
  const key = `${sp}|${size}|${look}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const h = Math.round(TREE_H[size] * (0.9 + (look % 5) * 0.05));
  const W = crownOf(sp, h);
  const cw = Math.ceil(W * 2 + 10), chh = h + 10;
  const b = new Pix(cw, chh, Math.floor(cw / 2), h + 5);
  drawTree(b, sp, h, rng(look * 977 + size * 31 + sp.length * 7 + 5));
  b.outline();
  const art = b.canvas();
  // Canopy shadow: a dithered oval under the crown, a little to the right (the light is from the upper left).
  const c = document.createElement('canvas');
  c.width = cw; c.height = chh;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  const sx = W * 0.85, sy = Math.max(2, W * 0.24), ox = Math.floor(cw / 2) + W * 0.12, oy = h + 5;
  x.fillStyle = 'rgba(12,24,20,0.28)';
  for (let yy = -Math.ceil(sy); yy <= Math.ceil(sy); yy++) for (let xx = -Math.ceil(sx); xx <= Math.ceil(sx); xx++) {
    const e = (xx / sx) ** 2 + (yy / sy) ** 2;
    if (e > 1) continue;
    if (e > 0.55 && ((xx + yy) & 1)) continue;   // dithered rim
    x.fillRect(Math.round(ox + xx), Math.round(oy + yy), 1, 1);
  }
  x.drawImage(art, 0, 0);
  const s: TreeSprite = { c, ox: Math.floor(cw / 2), oy: h + 5, w: W * 2, h };
  cache.set(key, s);
  if (cache.size > 240) cache.delete(cache.keys().next().value!);
  return s;
}
