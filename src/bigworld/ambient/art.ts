// Pixel art for the lively overworld (ambient/layer.ts): wildflower clumps and crops in two small
// atlases, the barn and the scarecrow as billboards, and the props folk hold while they work. Every
// sprite is drawn once into a canvas and reused (drawImage from the atlas; nothing per frame).
import { COLORS, SHAPES } from './flowers';
import type { Crop } from './farms';
import type { Carry, Act } from './npcBehavior';

type Ctx = CanvasRenderingContext2D;
const px = (c: Ctx, color: string, x: number, y: number, w = 1, h = 1) => { c.fillStyle = color; c.fillRect(x, y, w, h); };

/** Flower atlas cell size; a clump's feet are at (FW / 2, FH - 1) of its cell. */
export const FW = 10, FH = 10;
const STEM = '#3f7a32', LEAF = '#5c9a3c', DARK = '#2e5a26';

function shade(hex: string, k: number) {
  const v = parseInt(hex.slice(1), 16), f = (s: number) => Math.max(0, Math.min(255, Math.round(((v >> s) & 255) * k)));
  return `rgb(${f(16)},${f(8)},${f(0)})`;
}

/** One clump of a shape and colour, feet at (ox, oy). */
function clump(c: Ctx, shape: typeof SHAPES[number], col: string, ox: number, oy: number) {
  const dk = shade(col, 0.72), eye = col === '#f5d64a' ? '#8a5a1e' : '#f5d64a';
  // A little tuft at the base.
  px(c, LEAF, ox - 3, oy, 2, 1); px(c, DARK, ox + 2, oy, 2, 1); px(c, LEAF, ox - 1, oy - 1, 1, 1);
  if (shape === 'daisy') {
    // Two daisies on stems of different heights: a plus of petals round a bright eye.
    for (const [dx, hgt] of [[-2, 4], [2, 6]] as const) {
      px(c, STEM, ox + dx, oy - hgt + 1, 1, hgt - 1);
      const y = oy - hgt - 1;
      px(c, col, ox + dx - 1, y, 3, 1); px(c, col, ox + dx, y - 1, 1, 3); px(c, eye, ox + dx, y, 1, 1);
    }
  } else if (shape === 'tulip') {
    for (const [dx, hgt] of [[-2, 5], [1, 4], [3, 6]] as const) {
      px(c, STEM, ox + dx, oy - hgt + 1, 1, hgt - 1);
      const y = oy - hgt - 1;
      px(c, col, ox + dx - 1, y - 1, 3, 2); px(c, dk, ox + dx, y, 1, 1); px(c, col, ox + dx - 1, y - 2, 1, 1); px(c, col, ox + dx + 1, y - 2, 1, 1);
    }
    px(c, LEAF, ox - 3, oy - 2, 1, 2);
  } else if (shape === 'spike') {
    // Lupin-like spikes: stacked bells, darker at the bottom.
    for (const [dx, hgt] of [[-1, 7], [2, 5]] as const) {
      px(c, STEM, ox + dx, oy - 2, 1, 2);
      for (let k = 0; k < hgt - 2; k++) px(c, k % 2 ? dk : col, ox + dx - (k < hgt - 4 ? 0 : 0), oy - 3 - k, k < hgt - 4 && k % 2 === 0 ? 2 : 1, 1);
    }
  } else {
    // A low cluster of tiny blooms on a leafy cushion.
    px(c, LEAF, ox - 3, oy - 2, 7, 2); px(c, DARK, ox - 2, oy - 1, 5, 1);
    for (const [dx, dy] of [[-3, -3], [-1, -4], [1, -3], [3, -4], [0, -2], [2, -2]] as const) px(c, (dx + dy) & 1 ? col : dk, ox + dx, oy + dy, 1, 1);
  }
}

let flowerAtlas: HTMLCanvasElement | null = null;
/** Every shape x colour, in sprite order (flowers.ts spr: shape * COLORS.length + colour). */
export function flowerSprites() {
  if (flowerAtlas) return flowerAtlas;
  const cv = document.createElement('canvas');
  cv.width = FW * SHAPES.length * COLORS.length; cv.height = FH;
  const c = cv.getContext('2d')!;
  SHAPES.forEach((s, si) => COLORS.forEach((col, ci) => clump(c, s, col, (si * COLORS.length + ci) * FW + FW / 2, FH - 1)));
  return flowerAtlas = cv;
}

/** Crop atlas cell size; feet at (CW / 2, CH - 1). */
export const CW = 10, CH = 16;
export const CROP_INDEX: Record<Crop, number> = { wheat: 0, corn: 1, cabbage: 2, pumpkin: 3, carrot: 4, tilled: 5 };
/** Crop height (sprite pixels) for sorting and fences. */
export const CROP_H: Record<Crop, number> = { wheat: 9, corn: 14, cabbage: 5, pumpkin: 5, carrot: 5, tilled: 1 };

function crop(c: Ctx, kind: Crop, ox: number, oy: number) {
  switch (kind) {
    case 'wheat':
      for (const [dx, h] of [[-3, 7], [-1, 9], [1, 8], [3, 7]] as const) {
        px(c, '#b89a3a', ox + dx, oy - h + 3, 1, h - 3);
        px(c, '#e8c860', ox + dx, oy - h, 1, 3); px(c, '#f4dc84', ox + dx, oy - h, 1, 1);
        px(c, '#d8b048', ox + dx + (dx < 0 ? -1 : 1), oy - h + 1, 1, 1);
      }
      break;
    case 'corn':
      px(c, '#4a8a30', ox, oy - 13, 1, 13); px(c, '#3a6e26', ox + 1, oy - 10, 1, 10);
      px(c, '#62a83c', ox - 3, oy - 9, 3, 1); px(c, '#62a83c', ox - 4, oy - 8, 1, 1);
      px(c, '#62a83c', ox + 2, oy - 6, 3, 1); px(c, '#62a83c', ox + 5, oy - 5, 1, 1);
      px(c, '#62a83c', ox - 2, oy - 4, 2, 1);
      px(c, '#f0cc4a', ox + 2, oy - 11, 2, 4); px(c, '#c8a030', ox + 3, oy - 9, 1, 2); px(c, '#8ab84a', ox + 2, oy - 7, 2, 1);
      px(c, '#d8c070', ox, oy - 15, 1, 2);
      break;
    case 'cabbage':
      px(c, '#3e7a34', ox - 4, oy - 2, 8, 2);
      px(c, '#6ab44c', ox - 3, oy - 4, 6, 3); px(c, '#9ad270', ox - 2, oy - 5, 4, 2); px(c, '#c4e89a', ox - 1, oy - 5, 1, 1);
      px(c, '#4e9a3e', ox, oy - 4, 1, 2);
      break;
    case 'pumpkin':
      px(c, '#4e8a32', ox - 5, oy - 1, 3, 1); px(c, '#4e8a32', ox + 3, oy - 2, 2, 1);
      px(c, '#e07a22', ox - 3, oy - 4, 6, 4); px(c, '#f49a3c', ox - 2, oy - 5, 4, 1); px(c, '#b85a18', ox - 1, oy - 4, 1, 4); px(c, '#b85a18', ox + 1, oy - 4, 1, 4);
      px(c, '#f6b25a', ox - 2, oy - 4, 1, 1); px(c, '#5a7a2a', ox, oy - 6, 1, 2);
      break;
    case 'carrot':
      for (const dx of [-3, 0, 3]) {
        px(c, '#e8862c', ox + dx, oy - 1, 1, 1);
        px(c, '#5cae3a', ox + dx, oy - 4, 1, 3); px(c, '#78c450', ox + dx - 1, oy - 5, 1, 2); px(c, '#78c450', ox + dx + 1, oy - 5, 1, 2);
      }
      break;
    case 'tilled':
      px(c, '#5a3a22', ox - 2, oy - 1, 2, 1); px(c, '#8a6440', ox + 1, oy - 1, 1, 1);
      break;
  }
}

let cropAtlas: HTMLCanvasElement | null = null;
export function cropSprites() {
  if (cropAtlas) return cropAtlas;
  const cv = document.createElement('canvas');
  const kinds = Object.keys(CROP_INDEX) as Crop[];
  cv.width = CW * kinds.length; cv.height = CH;
  const c = cv.getContext('2d')!;
  for (const k of kinds) crop(c, k, CROP_INDEX[k] * CW + CW / 2, CH - 1);
  return cropAtlas = cv;
}

/** A billboard: canvas and its feet point. */
export interface Sprite { c: HTMLCanvasElement; ox: number; oy: number }

const barns = new Map<number, Sprite>();
/** A barn (red, brown or weathered grey by `v`): gambrel roof, hayloft, big X doors. Feet mid-bottom. */
export function barnSprite(v: number): Sprite {
  const key = v % 3;
  let s = barns.get(key);
  if (s) return s;
  const cv = document.createElement('canvas');
  cv.width = 44; cv.height = 40;
  const c = cv.getContext('2d')!;
  const wall = ['#b23a2c', '#8a5a36', '#8c8a84'][key], wallDk = ['#842820', '#674126', '#6a6862'][key], trim = '#efe6d2', roof = ['#4a3a38', '#3e4a5a', '#5a4434'][key];
  const ink = '#2a1c18';
  // Walls with board lines.
  px(c, ink, 5, 15, 34, 24); px(c, wall, 6, 16, 32, 22);
  for (let x = 8; x < 38; x += 3) px(c, wallDk, x, 17, 1, 21);
  // Gambrel roof.
  px(c, ink, 3, 14, 38, 3); px(c, roof, 4, 14, 36, 2);
  px(c, ink, 7, 7, 30, 8); px(c, roof, 8, 8, 28, 7);
  px(c, ink, 12, 3, 20, 5); px(c, roof, 13, 4, 18, 4); px(c, shade(roof.length === 7 ? roof : '#4a3a38', 1.25), 13, 4, 18, 1);
  // Gable front: hayloft door with hay.
  px(c, trim, 18, 17, 8, 7); px(c, '#3a2a20', 19, 18, 6, 5); px(c, '#e2c25a', 19, 21, 6, 2); px(c, '#f2da7a', 20, 21, 2, 1);
  // Big doors with white X braces.
  px(c, trim, 14, 26, 16, 13); px(c, wallDk, 15, 27, 14, 12);
  for (let k = 0; k < 12; k++) { px(c, trim, 15 + Math.round(k * 13 / 11), 27 + k, 1, 1); px(c, trim, 28 - Math.round(k * 13 / 11), 27 + k, 1, 1); }
  px(c, trim, 22, 27, 1, 12);
  // Trim on the corners; a small window each side.
  px(c, trim, 6, 16, 1, 22); px(c, trim, 37, 16, 1, 22);
  px(c, trim, 8, 22, 4, 4); px(c, '#3a4e6a', 9, 23, 2, 2); px(c, trim, 32, 22, 4, 4); px(c, '#3a4e6a', 33, 23, 2, 2);
  // Hay bale by the door, a shadow along the foot.
  px(c, ink, 32, 33, 9, 6); px(c, '#d8b84a', 33, 34, 7, 4); px(c, '#b89838', 33, 36, 7, 1);
  px(c, 'rgba(0,0,0,0.25)', 4, 38, 38, 2);
  s = { c: cv, ox: 22, oy: 39 };
  barns.set(key, s);
  return s;
}

let crow: Sprite | null = null;
/** A scarecrow: straw hat, patched coat, arms out on a pole. */
export function scarecrowSprite(): Sprite {
  if (crow) return crow;
  const cv = document.createElement('canvas');
  cv.width = 16; cv.height = 22;
  const c = cv.getContext('2d')!;
  px(c, '#6a4a2a', 7, 8, 2, 14);                         // pole
  px(c, '#6a4a2a', 1, 10, 14, 1);                        // crossbar
  px(c, '#5a6a9a', 4, 9, 8, 7); px(c, '#c84a3a', 5, 12, 2, 2); px(c, '#4a5a86', 9, 10, 2, 5);   // coat with a patch
  px(c, '#e2c25a', 1, 9, 2, 3); px(c, '#e2c25a', 13, 9, 2, 3);   // straw hands
  px(c, '#f0dcae', 6, 4, 4, 4); px(c, '#2a1c18', 7, 5, 1, 1); px(c, '#2a1c18', 9, 5, 1, 1);   // sack face
  px(c, '#c8a040', 3, 3, 10, 1); px(c, '#d8b050', 5, 0, 6, 3);   // straw hat
  return crow = { c: cv, ox: 8, oy: 21 };
}

/**
 * What a working folk holds, drawn at its feet origin (drawTownsperson scale: about 30 px tall),
 * `side` 1 facing right, -1 left, 0 toward or away from the camera. `t`: the clock.
 */
export function drawHeld(c: Ctx, act: Act | null | undefined, carry: Carry | null | undefined, side: number, t: number) {
  const s = side === 0 ? 1 : side;
  if (carry === 'crate') {
    px(c, '#3a2614', -6, -28, 12, 8); px(c, '#a8783e', -5, -27, 10, 6); px(c, '#7a5428', -5, -24, 10, 1); px(c, '#c89a58', -5, -27, 10, 1);
  } else if (carry === 'basket') {
    px(c, '#5a3a1a', 4 * s - 3, -16, 7, 5); px(c, '#c8964a', 4 * s - 2, -15, 5, 3); px(c, '#e05a3a', 4 * s - 1, -16, 1, 1); px(c, '#f0cc4a', 4 * s + 1, -16, 1, 1);
    px(c, '#5a3a1a', 4 * s - 2, -19, 1, 3); px(c, '#5a3a1a', 4 * s + 2, -19, 1, 3); px(c, '#5a3a1a', 4 * s - 2, -19, 5, 1);
  } else if (carry === 'sack') {
    px(c, '#6a5232', -5 * s - 3, -27, 7, 8); px(c, '#b89a64', -5 * s - 2, -26, 5, 6); px(c, '#6a5232', -5 * s - 1, -28, 3, 1);
  }
  if (act === 'hoe') {
    // The hoe rises over the shoulder and chops down to the ground in front.
    const ph = (t * 1.3) % 1, up = ph < 0.55 ? ph / 0.55 : 1 - (ph - 0.55) / 0.45;
    const th = (0.9 - up * 1.9), hx = 2 * s, hy = -15, L = 11;   // radians below the horizontal
    const dx = Math.cos(th) * s, dy = Math.sin(th);
    c.fillStyle = '#7a5428';
    for (let k = 0; k <= L; k++) c.fillRect(Math.round(hx + dx * k), Math.round(hy + dy * k), 1, 1);
    const bx = Math.round(hx + dx * L), by = Math.round(hy + dy * L);
    px(c, '#9aa0aa', bx, by, 1, 3); px(c, '#c8ccd4', bx, by, 1, 1);
    if (up < 0.08) { px(c, '#7a5a3a', bx - 2, by - 2, 1, 1); px(c, '#7a5a3a', bx + 2, by - 3, 1, 1); }   // a clod flies
  } else if (act === 'sweep') {
    const sw = Math.sin(t * 5) * 3;
    c.fillStyle = '#8a6a3a';
    for (let k = 0; k < 10; k++) c.fillRect(Math.round(3 * s + sw * k / 10), -16 + k, 1, 1);
    px(c, '#d8b860', Math.round(3 * s + sw) - 2, -6, 5, 4); px(c, '#b8983e', Math.round(3 * s + sw) - 2, -3, 5, 1);
  } else if (act === 'play') {
    px(c, '#8a5a2a', 3 * s - 2, -16, 5, 4); px(c, '#c8964a', 3 * s - 1, -15, 3, 2); px(c, '#6a4a2a', 3 * s + 3 * s, -20, 1, 5);
  }
}

const POSE = { dy: 0, sy: 1 };
/**
 * Squash and bob for an act (applied to the folk's whole sprite): dy pixels up, sy height scale.
 * Returns one shared object (read it at once; nothing is allocated per frame).
 */
export function actPose(act: Act | null | undefined, t: number, n: number) {
  POSE.dy = 0; POSE.sy = 1;
  if (act === 'chat') POSE.dy = Math.max(0, Math.sin(t * 6 + n)) * 1.2;
  else if (act === 'hoe') { const ph = (t * 1.3) % 1; if (ph > 0.55 && ph < 0.75) POSE.sy = 0.94; }
  else if (act === 'sweep') POSE.sy = 1 - Math.abs(Math.sin(t * 5)) * 0.03;
  else if (act === 'pray') POSE.sy = 0.86;
  else if (act === 'play') POSE.dy = Math.max(0, Math.sin(t * 4 + n));
  return POSE;
}
