// Big overworld trees (Todd, t383u: "All the trees are like the same height as the characters and
// they don't really look like intimidating big forest trees"). Saplings and shrubs keep the small
// flora sprites (art.ts tree()); young, mature and old-growth trees are drawn here at their real size
// in the same prop pixel scale, so a mature tree stands about three to four heroes tall and an old
// giant five to six. Each biome has its own species mix. A soft dithered canopy shadow is baked
// under every tree so it sits on the ground.
import { BARK, BONE, CRIMSON, Pix, WHITE, rampHex, rng, type RGB } from '../pix';
import type { Species } from './tree-species';

/** Size classes (flora.ts lays them out): shrub/sapling, young, mature, old growth. */
export const TreeSize = { Shrub: 0, Young: 1, Mature: 2, Old: 3 } as const;
/** Tree height in prop art pixels per size class (a hero is about 19 prop pixels tall at the party). */
export const TREE_H = [0, 36, 66, 100];

// Species and where each grows: tree-species.ts (2026-12-13, tree variety).
export { SPECIES, speciesFor, type Species } from './tree-species';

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
  // Tree variety (2026-12-13).
  maple: rampHex('#1a4a2a', '#2c7c38', '#58b048', '#b4e070'),
  autumn: rampHex('#5c1c14', '#b4441c', '#ec8a2c', '#ffd468'),
  pine: rampHex('#10302a', '#1c5038', '#327044', '#5c9c58'),
  spruce: rampHex('#0c2430', '#143c44', '#24604c', '#4c8868'),
  snowspruce: rampHex('#122c48', '#1c4456', '#2e6266', '#58907e'),
  blossom: rampHex('#8c3c64', '#d0709c', '#f4a8c8', '#fff0f6'),
  twisted: rampHex('#1c2418', '#34402a', '#566038', '#86884c'),
  mangrove: rampHex('#0e3426', '#1a5434', '#36804a', '#6cb064'),
  joshua: rampHex('#2c3c24', '#4c6434', '#74904c', '#b4c47c'),
  ancient: rampHex('#0e3024', '#1c5432', '#3a8040', '#78b45c'),
  // Climates (2026-12-14): the jungle's emergent giants and big-leaved understory.
  kapok: rampHex('#0a3418', '#14602a', '#2c9a3c', '#7cd85c'),
  banana: rampHex('#1c4c14', '#3c8424', '#6cc038', '#c4f070'),
};
/** Autumn crowns: orange, crimson and gold stands. */
const AUTUMN = [LEAF_A('#5c1c14', '#b4441c', '#ec8a2c', '#ffd468'), LEAF_A('#4c0c18', '#9c1c24', '#dc4430', '#ffa070'), LEAF_A('#5c3c0c', '#a8701c', '#e4b030', '#fff08c')];
function LEAF_A(a: string, b: string, c: string, d: string) { return rampHex(a, b, c, d); }
/**
 * Per-tree tint within a species (tint 0..2): as drawn, a little lighter and warmer, a little darker and
 * cooler, so a grove of one species is not a row of copies.
 */
export function tinted(r: RGB[], tint: number): RGB[] {
  if (!tint) return r;
  const d = tint === 1 ? [12, 10, -6] : [-12, -6, 8];
  return r.map(c => c.map((v, k) => Math.max(0, Math.min(255, v + d[k]))) as RGB);
}
/** Leaf colour ramp (dark .. highlight) of a species, for canopy impostors seen far off (horizon.ts). */
export const leafRamp = (sp: Species): RGB[] => LEAF[sp] ?? LEAF.oak;
const PINE_BARK = rampHex('#3a1c18', '#7c3c28', '#b46a3c', '#e0a060');
const GNARL = rampHex('#1c1614', '#3a2e28', '#5c4c40', '#85725c');
const MOSS = rampHex('#1c3418', '#2e5424', '#4c7c34', '#80ac4c');
const PETAL = rampHex('#a8507c', '#f4a0c4', '#ffd0e4', '#ffffff');
const CHAR = rampHex('#140c10', '#2c1c1e', '#48302c', '#6c4c40');
const EMBER = rampHex('#7c1c08', '#e04c10', '#ffa030', '#fff0a0');
const GLOW = rampHex('#0c6c5c', '#1cb498', '#5cf0c8', '#e4fff4');
const BIRCH_BARK = rampHex('#5c5860', '#b4b0b0', '#e4e0d8', '#fcfaf0');
const BLOOM = rampHex('#a04c7c', '#e47ca8', '#ffb4cc', '#fff0f4');

/** Canopy half-width (art px) of a tree of height h, by species. */
export function crownOf(sp: Species, h: number) {
  return h * (sp === 'cypress' ? 0.16 : sp === 'birch' ? 0.24 : sp === 'fir' || sp === 'snowfir' || sp === 'shard' ? 0.27
    : sp === 'spruce' || sp === 'snowspruce' ? 0.2 : sp === 'pine' ? 0.26 : sp === 'saguaro' ? 0.2 : sp === 'joshua' ? 0.3
    : sp === 'palm' ? 0.36 : sp === 'twisted' ? 0.32 : sp === 'mangrove' ? 0.42 : sp === 'maple' || sp === 'autumn' ? 0.36
    : sp === 'blossom' ? 0.4 : sp === 'ancient' ? 0.44 : sp === 'kapok' ? 0.5 : sp === 'banana' ? 0.42 : 0.38);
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
function drawTree(b: Pix, sp: Species, h: number, r: () => number, tint = 0, look = 0, W = crownOf(sp, h)) {
  const bark = b.mat(sp === 'birch' ? BIRCH_BARK : sp === 'dead' ? CHAR : sp === 'pine' ? PINE_BARK : sp === 'twisted' ? GNARL : BARK);
  const leafOf = (k: Species) => b.mat(tinted(k === 'autumn' ? AUTUMN[(look >> 1) % 3] : LEAF[k] ?? LEAF.oak, tint));
  const tw = Math.max(2, h * (sp === 'birch' || sp === 'cypress' ? 0.045 : sp === 'palm' ? 0.05 : sp === 'pine' ? 0.055 : 0.075));
  switch (sp) {
    case 'oak': case 'glow': {
      const leaf = sp === 'glow' ? b.mat(LEAF.glow) : b.mat(tinted(h > 80 ? LEAF.oakDeep : LEAF.oak, tint));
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
      const leaf = leafOf('birch'), mark = b.mat(CHAR);
      b.cyl(-tw / 2, -h * 0.78, tw, h * 0.78, bark);
      for (let y = -4; y > -h * 0.75; y -= 3 + r() * 5) b.rect(-tw / 2 + (r() < 0.5 ? 0 : tw * 0.4), y, Math.max(1, tw * 0.5), 1, mark, 1);
      b.limb(0, -h * 0.5, -W * 0.5, -h * 0.66, 0.7, bark);
      b.limb(0, -h * 0.58, W * 0.45, -h * 0.74, 0.7, bark);
      crown(b, 0, -h * 0.74, W, h * 0.24, leaf, r, 6 + Math.round(h / 30));
      break;
    }
    case 'fir': case 'snowfir': case 'shard': {
      const leaf = leafOf(sp), snow = sp === 'snowfir' ? b.mat(WHITE) : -1;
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
      const leaf = leafOf('cypress');
      b.cyl(-tw / 2, -h * 0.14, tw, h * 0.14, bark);
      b.ell(0, -h * 0.55, W, h * 0.45, leaf, { bias: -0.05 });
      for (let i = 0; i < 4; i++) b.ell((r() - 0.5) * W * 0.8, -h * (0.3 + r() * 0.5), W * 0.55, h * 0.16, leaf, { bias: 0.05 });
      break;
    }
    case 'willow': {
      const leaf = leafOf('willow');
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
      const leaf = leafOf('palm'), nut = b.mat(BONE);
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
    case 'maple': case 'autumn': {
      // A rounder, fuller crown than an oak's, on a straight trunk; autumn maples in orange, crimson or gold.
      const leaf = leafOf(sp);
      b.poly([-tw * 1.2, 0, -tw * 0.5, -h * 0.07, tw * 0.5, -h * 0.07, tw * 1.2, 0], bark, 0.3);
      b.cyl(-tw / 2, -h * 0.46, tw, h * 0.46, bark);
      for (const sx of [-1, 1]) b.limb(0, -h * 0.36, sx * W * 0.4, -h * 0.56, Math.max(0.8, tw * 0.26), bark);
      crown(b, 0, -h * 0.66, W, h * 0.33, leaf, r, 9 + Math.round(h / 18));
      b.ell(0, -h * 0.82, W * 0.55, h * 0.14, leaf, { bias: 0.1 });
      if (sp === 'autumn') { const fall = b.mat(AUTUMN[(look >> 1) % 3]); for (let i = 0; i < 3 + h / 14; i++) b.dot((r() - 0.5) * W * 2, -r() * 2, fall, 2 + (i & 1), 1); }
      break;
    }
    case 'blossom': {
      // A cherry: a short, leaning trunk, wide spreading limbs, a cloud of pink with white highlights.
      const leaf = leafOf('blossom'), petal = b.mat(PETAL);
      const lean = (r() - 0.5) * tw * 2;
      b.poly([-tw * 1.3, 0, -tw * 0.5, -h * 0.08, tw * 0.5, -h * 0.08, tw * 1.3, 0], bark, 0.3);
      b.limb(0, 0, lean, -h * 0.4, tw * 0.5, bark);
      for (const sx of [-1, 1]) b.limb(lean, -h * 0.38, sx * W * 0.7, -h * 0.6, Math.max(0.8, tw * 0.28), bark);
      b.limb(lean, -h * 0.4, lean + W * 0.1, -h * 0.72, Math.max(0.8, tw * 0.25), bark);
      for (const sx of [-1, 0, 1]) crown(b, lean + sx * W * 0.45, -h * (sx ? 0.62 : 0.74), W * 0.62, h * 0.2, leaf, r, 4 + Math.round(h / 30));
      for (let i = 0; i < 4 + h / 7; i++) b.dot(lean + (r() - 0.5) * W * 1.8, -h * 0.5 - r() * h * 0.35, petal, 3 + (i % 2), 1);
      for (let i = 0; i < 3 + h / 16; i++) b.dot((r() - 0.5) * W * 2.1, -r() * 2.5, petal, 2 + (i & 1), 1);   // fallen petals
      break;
    }
    case 'pine': {
      // A Scots pine: a tall, bare, orange-barked trunk with flat, layered clumps of needles at the top.
      const leaf = leafOf('pine');
      const lean = (r() - 0.5) * h * 0.08;
      b.limb(0, 0, lean, -h * 0.82, tw * 0.55, bark);
      const n = 3 + Math.round(h / 30);
      for (let i = 0; i < n; i++) {
        const f = i / Math.max(1, n - 1), y = -h * (0.55 + f * 0.33), x = lean * (0.6 + f * 0.4) + (i % 2 ? 1 : -1) * W * (0.35 - f * 0.25);
        b.limb(lean * 0.7, y + h * 0.04, x, y, Math.max(0.7, tw * 0.22), bark);
        b.ell(x, y - h * 0.02, W * (0.75 - f * 0.35), h * 0.07, leaf, { bias: -0.05 });
        b.ell(x - W * 0.1, y - h * 0.045, W * (0.5 - f * 0.22), h * 0.045, leaf, { bias: 0.18 });
      }
      break;
    }
    case 'spruce': case 'snowspruce': {
      // A spruce: a tall, narrow, many-tiered spire with drooping tiers; snow on every tier in a snow biome.
      const leaf = leafOf(sp), snow = sp === 'snowspruce' ? b.mat(WHITE) : -1;
      b.cyl(-tw / 2, -h * 0.12, tw, h * 0.12, bark);
      const tiers = 6 + Math.round(h / 16);
      for (let i = 0; i < tiers; i++) {
        const f = i / tiers, y0 = -h * (0.06 + f * 0.86), y1 = -h * (0.06 + (i + 2.2) / tiers * 0.86);
        const w = W * (1 - f * 0.9) * (0.9 + r() * 0.2), ya = Math.max(y1, -h), droop = h * 0.035;
        b.poly([-w, y0 + droop, -w * 0.4, y0 - 1, w * 0.4, y0 - 1, w, y0 + droop, 0, ya], leaf, (x, y) => 0.55 - x / W * 0.45 - (y - ya) / h * 0.4);
        if (snow >= 0 && i % 2 === 0) b.poly([-w * 0.85, y0 + droop * 0.6, -w * 0.3, y0 - 1 - (y0 - ya) * 0.25, w * 0.5, y0 - (y0 - ya) * 0.2, w * 0.2, y0 + 1], snow, (x) => 0.78 - x / W * 0.2);
      }
      if (snow >= 0) b.ell(0, -h + 2, Math.max(1.2, W * 0.12), 1.6, snow, { bias: 0.3 });
      break;
    }
    case 'twisted': {
      // A gnarled tree: a crooked, knotted trunk, a few sickly clumps of leaves, a hollow.
      const leaf = leafOf('twisted'), hollow = b.mat(CHAR);
      b.poly([-tw * 1.6, 0, -tw * 0.4, -h * 0.12, tw * 0.6, -h * 0.1, tw * 1.7, 0], bark, 0.3);
      let px = 0, py = 0;
      const ph = r() * 6, amp = tw * (1.1 + r() * 0.6);
      for (let i = 1; i <= 7; i++) {
        const t = i / 7, x = Math.sin(ph + t * 5.2) * amp * t, y = -h * 0.62 * t;
        b.limb(px, py, x, y, tw * (0.62 - t * 0.28), bark); px = x; py = y;
      }
      b.ell(Math.sin(ph + 1.6) * amp * 0.25, -h * 0.22, tw * 0.28, tw * 0.45, hollow, { rim: false });
      const arm = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
        const mx = x + Math.cos(a) * len * 0.5 + (r() - 0.5) * len * 0.3, my = y + Math.sin(a) * len * 0.5;
        const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
        b.limb(x, y, mx, my, w, bark); b.limb(mx, my, ex, ey, w * 0.75, bark);
        if (depth < 2) { arm(ex, ey, a - 0.5 - r() * 0.4, len * 0.6, w * 0.6, depth + 1); arm(ex, ey, a + 0.4 + r() * 0.4, len * 0.6, w * 0.6, depth + 1); }
        else if (r() < 0.55) b.ell(ex, ey, W * 0.22, h * 0.06, leaf, { bias: -0.1 });
      };
      arm(px, py, -Math.PI / 2 - 0.7, h * 0.26, tw * 0.32, 0);
      arm(px, py, -Math.PI / 2 + 0.6, h * 0.24, tw * 0.3, 0);
      break;
    }
    case 'mangrove': {
      // A mangrove: arching stilt roots, a short trunk and a broad, flat, dark crown.
      const leaf = leafOf('mangrove');
      const top = -h * 0.28;
      for (let k = 0; k < 6; k++) {
        const fx = (k - 2.5) / 2.5, fx2 = fx * W * 0.7;
        b.limb(0, top, fx2 * 0.55, top * 0.45, Math.max(0.7, tw * 0.22), bark);
        b.limb(fx2 * 0.55, top * 0.45, fx2, 0, Math.max(0.6, tw * 0.18), bark);
      }
      b.cyl(-tw / 2, -h * 0.55, tw, h * 0.3, bark);
      for (const sx of [-1, 1]) b.limb(0, -h * 0.5, sx * W * 0.55, -h * 0.66, Math.max(0.7, tw * 0.25), bark);
      crown(b, 0, -h * 0.72, W, h * 0.18, leaf, r, 7 + Math.round(h / 24));
      break;
    }
    case 'joshua': {
      // A joshua tree: a shaggy trunk forking into crooked arms, each ending in a spiky tuft.
      const leaf = leafOf('joshua');
      const tuft = (x: number, y: number) => {
        b.ell(x, y + W * 0.02, W * 0.17, W * 0.13, leaf, { bias: -0.1 });
        for (let a = 0; a < 13; a++) { const t = -Math.PI * 1.08 + a * Math.PI * 1.16 / 12; b.line(x, y, x + Math.cos(t) * W * 0.3, y + Math.sin(t) * W * 0.28, leaf, 2 + (a % 3 === 0 ? 1 : 0), 1); }
        b.ell(x - W * 0.04, y - W * 0.03, W * 0.1, W * 0.08, leaf, { bias: 0.2 });
      };
      b.limb(0, 0, 0, -h * 0.5, tw * 0.6, bark);
      { const shag = b.mat(LEAF.joshua); for (let i = 0; i < h / 6; i++) b.dot((r() - 0.5) * tw * 0.9, -h * 0.08 - r() * h * 0.4, shag, 1 + (i & 1), 1); }   // dead leaf shag on the trunk
      const arms: [number, number, number][] = [[-1, 0.5, 0.82], [1, 0.48, 0.72], [r() < 0.5 ? -0.3 : 0.35, 0.5, 0.98]];
      for (const [sx, y0, y1] of arms) {
        const mx = sx * W * 0.45, my = -h * (y0 + y1) / 2 + h * 0.05, ex = sx * W * 0.7, ey = -h * y1;
        b.limb(0, -h * y0, mx, my, tw * 0.4, bark); b.limb(mx, my, ex, ey, tw * 0.34, bark);
        tuft(ex, ey);
      }
      break;
    }
    case 'kapok': {
      // A jungle emergent: buttress roots, a tall straight trunk hung with vines, an umbrella of layered
      // crowns with a lower tier beneath, and bright flowers in the leaves.
      const leaf = leafOf('kapok'), deep = b.mat(tinted(LEAF.oakDeep, tint)), vine = b.mat(MOSS), flower = b.mat(r() < 0.5 ? CRIMSON : BLOOM);
      const T = tw * 1.2;
      for (const sx of [-1, 1]) { b.poly([sx * T * 2.2, 0, sx * T * 0.4, -h * 0.16, sx * T * 0.1, 0], bark, 0.25); }
      b.cyl(-T / 2, -h * 0.72, T, h * 0.72, bark);
      crown(b, -W * 0.5, -h * 0.5, W * 0.5, h * 0.12, deep, r, 4 + Math.round(h / 40));   // the lower tier
      crown(b, W * 0.5, -h * 0.46, W * 0.48, h * 0.12, deep, r, 4 + Math.round(h / 40));
      for (const sx of [-1, 1]) b.limb(0, -h * 0.66, sx * W * 0.7, -h * 0.8, Math.max(0.8, T * 0.3), bark);
      crown(b, 0, -h * 0.84, W, h * 0.16, leaf, r, 10 + Math.round(h / 16));
      for (let i = 0; i < 4 + h / 14; i++) {
        const x = (r() - 0.5) * W * 1.6, top = -h * (0.78 + r() * 0.06), len = h * (0.18 + r() * 0.34);
        b.line(x, top, x + (r() - 0.5) * 3, top + len, vine, 1, 1);
      }
      for (let i = 0; i < 3 + h / 18; i++) b.dot((r() - 0.5) * W * 1.7, -h * (0.8 + r() * 0.12), flower, 3 + (i & 1), 1);
      break;
    }
    case 'banana': {
      // Understory: a few soft stems and big, drooping paddle leaves.
      const leaf = leafOf('banana');
      for (const sx of [-0.25, 0.3]) b.limb(sx * W * 0.4, 0, sx * W * 0.6, -h * 0.55, Math.max(1, tw * 0.6), leaf);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.5 + (r() - 0.5) * 0.2, len = W * (0.85 + r() * 0.3), ox = (i % 2 ? 0.3 : -0.25) * W * 0.6;
        const ex = ox + Math.cos(a) * len, ey = -h * 0.55 + Math.sin(a) * len * 0.5 + h * 0.08;
        b.line(ox, -h * 0.55, (ox + ex) / 2, (ey - h * 0.55) / 2 - h * 0.08, leaf, 3, 3); b.line((ox + ex) / 2, (ey - h * 0.55) / 2 - h * 0.08, ex, ey, leaf, 2, 2.4);
      }
      break;
    }
    case 'ancient': {
      // The rare ancient giant: a vast buttressed trunk wrapped in moss, a canopy of many crowns.
      const leaf = leafOf('ancient'), moss = b.mat(MOSS), deep = b.mat(tinted(LEAF.oakDeep, tint));
      const T = tw * 1.7;
      b.poly([-T * 1.6, 0, -T * 0.7, -h * 0.13, T * 0.7, -h * 0.13, T * 1.7, 0], bark, 0.3);
      for (const sx of [-1, 1]) b.limb(sx * T * 0.4, -h * 0.07, sx * T * 1.8, -0.5, T * 0.16, bark);
      b.cyl(-T / 2, -h * 0.5, T, h * 0.5, bark);
      for (let i = 0; i < 5; i++) b.ell((r() - 0.5) * T * 0.8, -h * (0.05 + r() * 0.4), T * 0.22, h * 0.04, moss, { bias: -0.05 });
      for (const sx of [-1, 1]) { b.limb(0, -h * 0.42, sx * W * 0.62, -h * 0.58, T * 0.3, bark); b.limb(sx * W * 0.3, -h * 0.5, sx * W * 0.5, -h * 0.76, T * 0.2, bark); }
      crown(b, -W * 0.45, -h * 0.62, W * 0.62, h * 0.2, deep, r, 6);
      crown(b, W * 0.45, -h * 0.6, W * 0.62, h * 0.2, deep, r, 6);
      crown(b, 0, -h * 0.76, W * 0.85, h * 0.24, leaf, r, 9 + Math.round(h / 30));
      const g = b.mat(GLOW);
      for (let i = 0; i < 4; i++) b.dot((r() - 0.5) * W * 1.4, -h * 0.55 - r() * h * 0.35, g, 3, 1);   // a few drifting motes
      break;
    }
  }
}

/** The ancient giant stands this much taller than other old growth (its footprint is an old tree's). */
export const ANCIENT_K = 1.45;

/** A finished big tree: canvas and feet point (prop art pixels, drawn at the prop scale). */
export interface TreeSprite { c: HTMLCanvasElement; ox: number; oy: number; w: number; h: number }
const cache = new Map<string, TreeSprite>();

/** The sprite for one tree (cached by species, size, biome and look). */
export function bigTree(sp: Species, size: number, look: number): TreeSprite {
  const key = `${sp}|${size}|${look}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // Size and tint variation within a species (look 0..11): height 90..110%, crown 92..108%, three tints.
  const h = Math.round(TREE_H[size] * (0.9 + (look % 5) * 0.05) * (sp === 'ancient' ? ANCIENT_K : 1));
  const W = crownOf(sp, h) * (0.92 + ((look >> 2) % 3) * 0.08);
  const cw = Math.ceil(W * 2 + 10), chh = h + 10;
  const b = new Pix(cw, chh, Math.floor(cw / 2), h + 5);
  drawTree(b, sp, h, rng(look * 977 + size * 31 + sp.length * 7 + 5), look % 3, look, W);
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
