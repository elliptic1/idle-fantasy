// Pixel sprites for the planet: mountain peaks, the party's boat and places of interest.
// Origin is the ground contact point; sprites draw upward (negative y). Original art.
import { monsterTurn, TURN_STEPS } from '../monsters/turned';
import { box, ink } from '../art';
import { BIOMES } from '../palettes';
import { WONDER_BY_PAL, type PoiKind, type WonderKind } from './gen';
import { drawProcLandmark, type LandmarkSpec } from './landmarks';

type Ctx = CanvasRenderingContext2D;
const rgb = (c: number[], k = 0) => `rgb(${Math.max(0, Math.min(255, c[0] + k))},${Math.max(0, Math.min(255, c[1] + k))},${Math.max(0, Math.min(255, c[2] + k))})`;

/** A stepped mountain peak with a snowcap (mountain tiles). */
export function peak(ctx: Ctx, palette: number, variation: number) {
  const b = BIOMES[palette];
  const base = [Math.round(b.path[0] * 0.45 + 70), Math.round(b.path[1] * 0.45 + 66), Math.round(b.path[2] * 0.45 + 74)];
  const h = 26 + (variation % 12);
  const w = 17 + ((variation >>> 4) % 6);
  const lean = ((variation >>> 8) % 5) - 2;
  for (let y = 0; y < h; y++) {
    const k = y / h;
    const half = Math.max(1, Math.round(w * (1 - k)));
    const cx = Math.round(lean * k);
    box(ctx, rgb(base, -26), cx - half, -y - 1, half, 1);
    box(ctx, rgb(base, 8), cx, -y - 1, half, 1);
    if (k > 0.68) box(ctx, k > 0.8 ? '#f4f6ff' : '#d8deef', cx - half + (y & 1), -y - 1, half * 2 - (y & 1), 1);
  }
  box(ctx, rgb(base, -40), -w, -1, w * 2, 1);
}

/** The party's boat, back half (drawn before the heroes). `t` is the embark progress 0..1. */
export function boatBack(ctx: Ctx, clock: number) {
  const bob = Math.round(Math.sin(clock * 3) * 1);
  // Mast and sail.
  box(ctx, '#5a3c26', -1, -40 + bob, 2, 34);
  box(ctx, '#f2ead2', 1, -38 + bob, 14, 16);
  box(ctx, '#d8ccae', 1, -24 + bob, 14, 2);
  box(ctx, '#c8463e', 1, -34 + bob, 14, 3);
  box(ctx, '#6e4a2e', -24, -9 + bob, 48, 4);
}

/** The boat's hull front (drawn over the heroes' legs), with bow foam. */
export function boatFront(ctx: Ctx, clock: number, moving: boolean) {
  const bob = Math.round(Math.sin(clock * 3) * 1);
  box(ctx, ink, -27, -8 + bob, 54, 9);
  box(ctx, '#8a5a34', -26, -7 + bob, 52, 6);
  box(ctx, '#a8703f', -26, -7 + bob, 52, 2);
  box(ctx, '#5e3c22', -22, -2 + bob, 44, 2);
  box(ctx, '#e8c25a', -18, -5 + bob, 3, 2);
  box(ctx, '#e8c25a', 15, -5 + bob, 3, 2);
  if (moving) {
    const f = Math.floor(clock * 8) & 1;
    box(ctx, '#ffffffcc', -30 - f, -1, 6, 2);
    box(ctx, '#ffffffcc', 24 + f, -1, 6, 2);
    box(ctx, '#ffffff88', -8 + f * 3, 1, 16, 1);
  }
}

/** Sprite for a place of interest. Chunk landmarks draw their procedural look when given its spec (t396u). */
export function poiSprite(ctx: Ctx, kind: PoiKind, palette: number, clock: number, seen: boolean, spec?: LandmarkSpec) {
  const b = BIOMES[palette];
  switch (kind) {
    case 'town':
    case 'port': {
      for (const [x, w, h, roof] of [[-14, 12, 10, '#b8483c'], [2, 14, 13, '#3c6cb8'], [-4, 9, 8, '#c8a03c']] as const) {
        box(ctx, ink, x - 1, -h - 1, w + 2, h + 1);
        box(ctx, '#e8dcc0', x, -h, w, h);
        box(ctx, '#5a3c26', x + Math.floor(w / 2) - 1, -4, 3, 4);
        box(ctx, '#ffe9a0', x + 2, -h + 3, 2, 2);
        for (let k = 0; k < 6; k++) box(ctx, roof, x - 1 + k, -h - 1 - k, w + 2 - k * 2, 1);
      }
      if (kind === 'port') {
        box(ctx, '#6e4a2e', 14, -3, 16, 3);
        box(ctx, '#4a3020', 16, 0, 2, 3);
        box(ctx, '#4a3020', 26, 0, 2, 3);
      }
      box(ctx, '#2a2a2a', -1, -30, 1, 10);
      box(ctx, seen ? '#9ff0c8' : '#ffe066', 0, -30, 6, 4);
      break;
    }
    case 'dungeon': {
      box(ctx, ink, -15, -19, 30, 19);
      box(ctx, '#6c6878', -14, -18, 28, 18);
      box(ctx, '#8c889c', -14, -18, 28, 3);
      box(ctx, '#141020', -7, -13, 14, 13);
      box(ctx, '#141020', -5, -15, 10, 2);
      const glow = Math.floor(clock * 4) % 2;
      box(ctx, glow ? '#ff8a3c' : '#ffb85c', -9, -16, 2, 3);
      box(ctx, glow ? '#ffb85c' : '#ff8a3c', 7, -16, 2, 3);
      break;
    }
    case 'landmark': {
      if (spec) { drawProcLandmark(ctx, spec, clock); break; }
      box(ctx, ink, -6, -32, 12, 32);
      box(ctx, '#a8a4b8', -5, -31, 10, 31);
      box(ctx, '#c8c4d8', -5, -31, 3, 31);
      box(ctx, '#7a7690', 2, -31, 3, 31);
      box(ctx, '#7ad8ff', -2, -24, 4, 4);
      box(ctx, '#5a5670', -8, -2, 16, 2);
      break;
    }
    case 'shard': {
      const y = -14 + Math.round(Math.sin(clock * 3) * 2);
      box(ctx, '#fff6c2', -1, y - 8, 2, 16);
      box(ctx, '#fff6c2', -8, y - 1, 16, 2);
      box(ctx, '#ffe066', -3, y - 3, 6, 6);
      box(ctx, '#ffffff', -1, y - 1, 2, 2);
      box(ctx, '#00000030', -5, -1, 10, 2);
      break;
    }
    case 'lair': {
      box(ctx, ink, -10, -40, 20, 40);
      box(ctx, '#3c2c48', -9, -39, 18, 39);
      box(ctx, '#5c4468', -9, -39, 5, 39);
      for (let k = -9; k < 9; k += 4) box(ctx, '#3c2c48', k, -43, 2, 4);
      box(ctx, '#ff4a4a', -2, -30, 4, 3);
      box(ctx, '#ff4a4a', -2, -18, 4, 3);
      box(ctx, '#100818', -4, -8, 8, 8);
      break;
    }
    case 'island': {
      box(ctx, '#5a3c26', -1, -26, 2, 24);
      box(ctx, '#3c9a4a', -10, -28, 20, 3);
      box(ctx, '#2c7a3a', -7, -31, 14, 3);
      box(ctx, '#3c9a4a', -12, -25, 5, 2);
      box(ctx, '#3c9a4a', 7, -25, 5, 2);
      box(ctx, '#e8d8a0', -16, -3, 32, 3);
      box(ctx, '#f8ecc0', -12, -4, 24, 1);
      break;
    }
    case 'wreck': {
      box(ctx, ink, -18, -12, 34, 12);
      box(ctx, '#4a3a30', -17, -11, 32, 10);
      box(ctx, '#3a2c24', -17, -6, 32, 2);
      box(ctx, '#2a2420', 2, -30, 2, 20);
      box(ctx, '#c8c0b0', 4, -28, 9, 7);
      box(ctx, '#a8a090', 6, -21, 6, 3);
      box(ctx, '#7ad8ff', -20, -1, 8, 1);
      box(ctx, '#7ad8ff', 12, -1, 8, 1);
      break;
    }
    case 'marvel': {
      box(ctx, ink, -14, -26, 28, 26);
      box(ctx, rgb(b.water, 60), -13, -25, 26, 25);
      box(ctx, rgb(b.water, -30), -8, -18, 16, 18);
      box(ctx, '#f4f0ff', -13, -25, 26, 3);
      box(ctx, '#ffe066', -2, -14, 4, 4);
      break;
    }
    case 'wonder': {
      const kind = WONDER_BY_PAL[palette];
      box(ctx, '#00000038', -16, -2, 32, 4);
      drawLandmark(ctx, kind, 0, 0, kind === 'peak' || kind === 'volcano' ? 46 : 56, palette, (c, k) => rgb(c, k), clock);
      box(ctx, ink, -4, -9, 8, 9);
      box(ctx, seen ? '#3a3048' : '#14101c', -3, -8, 6, 8);
      break;
    }
    case 'tower': case 'volcano': {
      // Catalog landmarks (world rev 7): drawn like the old wonders, with a dark doorway at the foot.
      box(ctx, '#00000038', -16, -2, 32, 4);
      drawLandmark(ctx, kind, 0, 0, kind === 'volcano' ? 46 : 56, palette, (c, k) => rgb(c, k), clock);
      box(ctx, ink, -4, -9, 8, 9);
      box(ctx, seen ? '#3a3048' : '#14101c', -3, -8, 6, 8);
      break;
    }
    case 'cave': {
      // A rock mound with a dark mouth.
      const rock = rgb(materialRgb('rock', palette), 0), lite = rgb(materialRgb('rock', palette), 30);
      box(ctx, ink, -17, -17, 34, 17);
      box(ctx, rock, -16, -16, 32, 16);
      box(ctx, ink, -12, -21, 24, 5);
      box(ctx, rock, -11, -20, 22, 5);
      box(ctx, lite, -11, -20, 22, 2);
      box(ctx, '#0c0812', -6, -11, 12, 11);
      box(ctx, '#0c0812', -4, -13, 8, 2);
      box(ctx, lite, 8, -9, 4, 2); box(ctx, lite, -13, -6, 3, 2);
      break;
    }
    case 'shrine': {
      // A small open shrine: steps, two pillars, a roof and a glowing stone.
      const stone = '#d8d4e8', shade = '#a8a4b8';
      box(ctx, ink, -13, -3, 26, 3); box(ctx, shade, -12, -2, 24, 2);
      for (const x of [-10, 6]) { box(ctx, ink, x - 1, -20, 6, 18); box(ctx, stone, x, -19, 4, 17); box(ctx, shade, x + 3, -19, 1, 17); }
      box(ctx, ink, -14, -25, 28, 6); box(ctx, '#b8483c', -13, -24, 26, 4); box(ctx, '#d8685c', -13, -24, 26, 1);
      const glow = 0.5 + 0.5 * Math.sin(clock * 3);
      box(ctx, glow > 0.5 ? '#9ff0e0' : '#7ad8c8', -2, -10, 4, 6);
      box(ctx, '#ffffff', -1, -9, 1, 2);
      break;
    }
    case 'spring': {
      // Fairy spring / oasis (springs.ts): a stone-rimmed pool; fairies bob over it (a palm in the desert).
      const oasis = b.flora === 'cactus';
      box(ctx, '#00000030', -20, -2, 40, 4);
      box(ctx, ink, -18, -7, 36, 7); box(ctx, '#a8a4b8', -17, -6, 34, 5);
      box(ctx, ink, -14, -6, 28, 4); box(ctx, '#3a8ad8', -13, -5, 26, 3);
      const ripple = Math.floor(clock * 2) % 3;
      box(ctx, '#9fe0ff', -9 + ripple * 4, -5, 5, 1); box(ctx, '#d8f4ff', 3 - ripple * 2, -4, 3, 1);
      if (oasis) {
        box(ctx, '#7a5432', 12, -24, 3, 18); box(ctx, '#5a3c26', 14, -24, 1, 18);
        for (const [x, y, w] of [[4, -27, 10], [13, -28, 9], [8, -30, 10], [10, -25, 12]] as const) box(ctx, '#4a9a3c', x, y, w, 2);
      }
      for (let k = 0; k < (seen ? 3 : 2); k++) {
        const t = clock * 1.3 + k * 2.1;
        const x = Math.round(Math.sin(t) * 10) - 1, y = -14 - Math.round(Math.abs(Math.sin(t * 1.7)) * 8) - k * 3;
        box(ctx, '#fff6c2', x, y, 2, 2);
        if (Math.floor(clock * 6 + k) % 2) { box(ctx, '#ffe06688', x - 1, y, 1, 1); box(ctx, '#ffe06688', x + 2, y + 1, 1, 1); }
      }
      break;
    }
    case 'ruins': {
      // Broken walls and a toppled tower.
      const stone = '#a8a094', shade = '#7a7468';
      for (const [x, w, h] of [[-20, 8, 22], [-6, 6, 14], [6, 9, 28]] as const) {
        box(ctx, ink, x - 1, -h - 1, w + 2, h + 1);
        box(ctx, stone, x, -h, w, h);
        box(ctx, shade, x + w - 2, -h, 2, h);
        box(ctx, ink, x + 2, -h - 3, 2, 2);
      }
      box(ctx, '#2a2438', 8, -20, 3, 5);
      box(ctx, shade, -14, -3, 10, 3); box(ctx, stone, 15, -4, 8, 4);
      box(ctx, '#5a8a3c', -19, -8, 3, 2); box(ctx, '#5a8a3c', 7, -12, 2, 3);
      break;
    }
    case 'camp': {
      // Castle camp (camps.ts): a squat watchtower with a pennant, two striped tents and a campfire.
      // The pennant is red until the camp is a checkpoint, then green (like a castle's banner).
      const stone = '#b8b4c8', shade = '#8c889c', lite = '#d8d4e8';
      box(ctx, '#00000038', -24, -2, 48, 4);
      // Tower (left of centre).
      box(ctx, ink, -11, -33, 14, 33);
      box(ctx, stone, -10, -32, 12, 32);
      box(ctx, lite, -10, -32, 2, 32);
      box(ctx, shade, 0, -32, 2, 32);
      for (let k = 0; k < 12; k += 4) { box(ctx, ink, -11 + k, -37, 3, 4); box(ctx, stone, -10 + k, -36, 2, 3); }
      box(ctx, '#2a2438', -5, -24, 2, 4);
      box(ctx, '#2a1c14', -6, -9, 6, 9); box(ctx, '#5a3c26', -5, -8, 4, 8);
      box(ctx, '#2a2a2a', -4, -50, 1, 13);
      const wave = Math.floor(clock * 3) % 2, flag = seen ? '#9ff0c8' : '#d84a4a';
      box(ctx, flag, -3, -50, 7, 4); box(ctx, flag, 4, -49 + wave, 2, 2);
      // Tents (striped canvas over a dark doorway).
      const tent = (x: number, w: number, h: number, a: string, b2: string) => {
        for (let y = 0; y < h; y++) {
          const half = Math.max(1, Math.round(w / 2 * (y + 1) / h));
          box(ctx, ink, x - half - 1, -h + y, half * 2 + 2, 1);
          box(ctx, y % 4 < 2 ? a : b2, x - half, -h + y, half * 2, 1);
        }
        box(ctx, '#2a1c14', x - 1, -Math.round(h * 0.55), 3, Math.round(h * 0.55));
        box(ctx, '#5a3c26', x, -h - 3, 1, 3);
      };
      tent(14, 16, 14, '#f2ead2', '#c8463e');
      tent(-20, 12, 11, '#f2ead2', '#4a78c8');
      // Campfire in front, with a flicker.
      const f = Math.floor(clock * 8) % 3;
      box(ctx, '#5a3c26', 3, -2, 8, 2);
      box(ctx, '#ff8a2a', 4, -6 - (f === 1 ? 1 : 0), 6, 4);
      box(ctx, '#ffd040', 6, -7 - f, 2, 4);
      box(ctx, '#fff6c2', 6, -4, 2, 1);
      break;
    }
    case 'castle': {
      // Curtain wall with a gate, two corner towers and a central keep with a banner.
      const stone = '#b8b4c8', shade = '#8c889c', lite = '#d8d4e8';
      for (const [x, w, h] of [[-22, 9, 30], [13, 9, 30], [-8, 16, 40]] as const) {
        box(ctx, ink, x - 1, -h - 1, w + 2, h + 1);
        box(ctx, stone, x, -h, w, h);
        box(ctx, lite, x, -h, 2, h);
        box(ctx, shade, x + w - 2, -h, 2, h);
        for (let k = 0; k < w; k += 3) box(ctx, ink, x + k, -h - 3, 2, 3), box(ctx, stone, x + k, -h - 2, 2, 2);
        box(ctx, '#2a2438', x + Math.floor(w / 2) - 1, -h + 6, 2, 4);
      }
      box(ctx, ink, -14, -17, 28, 17);
      box(ctx, stone, -13, -16, 26, 16);
      box(ctx, shade, -13, -16, 26, 2);
      box(ctx, '#2a1c14', -4, -10, 8, 10);
      box(ctx, '#5a3c26', -3, -9, 6, 9);
      box(ctx, '#2a2a2a', 0, -52, 1, 12);
      const wave = Math.floor(clock * 3) % 2;
      box(ctx, seen ? '#9ff0c8' : '#d84a4a', 1, -52, 7, 4);
      box(ctx, seen ? '#9ff0c8' : '#d84a4a', 8, -51 + wave, 2, 2);
      break;
    }
  }
}

type Mat = 'trunk' | 'leaf' | 'stone' | 'rock' | 'snow' | 'lava' | 'crystal' | 'roof' | 'dark';
/** Base colours of landmark materials; leaves and rock follow the biome. */
export function materialRgb(m: Mat, palette: number): number[] {
  const b = BIOMES[palette];
  switch (m) {
    case 'trunk': return [96, 66, 44];
    case 'leaf': return b.turf.map(v => Math.round(v * 0.78));
    case 'stone': return [206, 198, 178];
    case 'rock': return [Math.round(b.path[0] * 0.45 + 62), Math.round(b.path[1] * 0.45 + 58), Math.round(b.path[2] * 0.45 + 66)];
    case 'snow': return [240, 244, 255];
    case 'lava': return [255, 122, 46];
    case 'crystal': return [140, 226, 255];
    case 'roof': return [122, 62, 74];
    case 'dark': return [30, 24, 36];
  }
}

/** Horizontal spans [left, right, material] of a landmark at height fraction k (0 base .. 1 top), in units of its height. */
function landmarkSpans(kind: WonderKind | 'castle', k: number): [number, number, Mat][] {
  switch (kind) {
    case 'tree': {
      const out: [number, number, Mat][] = [];
      if (k < 0.5) out.push([-0.06 - (k < 0.08 ? 0.05 * (1 - k / 0.08) : 0), 0.06 + (k < 0.08 ? 0.05 * (1 - k / 0.08) : 0), 'trunk']);
      const e = (k - 0.66) / 0.34;
      if (Math.abs(e) <= 1) { const w = 0.34 * Math.sqrt(1 - e * e) * (1 + 0.08 * Math.sin(k * 40)); out.push([-w, w, 'leaf']); }
      return out;
    }
    case 'obelisk': { const w = k > 0.9 ? 0.07 * (1 - k) / 0.1 : 0.04 + 0.06 * (1 - k); return [[-w, w, 'stone']]; }
    case 'peak': { const w = 0.5 * (1 - k) * (1 + 0.1 * Math.sin(k * 23)); return [[-w, w, k > 0.62 ? 'snow' : 'rock']]; }
    case 'volcano': {
      if (k > 0.86) return [];
      const w = 0.7 * (1 - k) + 0.1;
      return k > 0.8 ? [[-w, -0.12, 'rock'], [-0.12, 0.12, 'lava'], [0.12, w, 'rock']] : [[-w, w, 'rock']];
    }
    case 'tower': {
      if (k > 0.82) { const w = 0.15 * (1 - k) / 0.18; return [[-w, w, 'roof']]; }
      return [[-0.1, 0.1, 'stone']];
    }
    case 'crystal': { const w = 0.02 + 0.22 * (k < 0.55 ? k / 0.55 : (1 - k) / 0.45); return [[-w, w, 'crystal']]; }
    case 'castle': {
      // Curtain wall, two corner towers with pointed roofs and a tall keep, crenellated, so the
      // destination reads as a castle on the horizon (horizon.ts makes far landmarks bigger).
      const out: [number, number, Mat][] = [];
      const teeth = (l: number, r: number, n: number) => { const w = (r - l) / (2 * n - 1); for (let i = 0; i < n; i++) out.push([l + 2 * i * w, l + (2 * i + 1) * w, 'stone']); };
      if (k < 0.4) out.push([-0.5, 0.5, 'stone']);
      else if (k < 0.45) { teeth(-0.32, -0.15, 2); teeth(0.15, 0.32, 2); }
      if (k >= 0.4 && k < 0.66) out.push([-0.5, -0.32, 'stone'], [0.32, 0.5, 'stone']);
      else if (k >= 0.66 && k < 0.84) { const w = 0.11 * (0.84 - k) / 0.18; out.push([-0.41 - w, -0.41 + w, 'roof'], [0.41 - w, 0.41 + w, 'roof']); }
      if (k >= 0.4 && k < 0.93) out.push([-0.15, 0.15, 'stone']);
      else if (k >= 0.93) teeth(-0.15, 0.15, 3);
      return out;
    }
  }
}

/**
 * A wonder or castle drawn row by row at any pixel height, so it reads the same as a far silhouette and
 * as a near sprite (design §3.2). `color(rgb, shade)` applies haze; origin is the base centre.
 */
export function drawLandmark(ctx: Ctx, kind: WonderKind | 'castle', x: number, yBase: number, hpx: number, palette: number, color: (c: number[], shade: number) => string, clock: number) {
  const rows = Math.max(2, Math.round(hpx));
  for (let r = 0; r < rows; r++) {
    const k = (r + 0.5) / rows;
    const y = Math.round(yBase) - r - 1;
    for (const [l, rr, m] of landmarkSpans(kind, k)) {
      const x0 = Math.round(x + l * hpx), x1 = Math.round(x + rr * hpx);
      if (x1 <= x0) continue;
      const base = materialRgb(m, palette);
      const mid = Math.max(x0 + 1, Math.round((x0 + x1) / 2));
      ctx.fillStyle = color(base, -22); ctx.fillRect(x0, y, mid - x0, 1);
      ctx.fillStyle = color(base, 10); ctx.fillRect(mid, y, x1 - mid, 1);
    }
  }
  if (kind === 'volcano' && hpx > 6) {
    // Smoke drifting from the crater.
    for (let i = 0; i < 4; i++) {
      const t = (clock * 0.35 + i / 4) % 1;
      const r = Math.max(1, Math.round(hpx * (0.05 + t * 0.1)));
      ctx.fillStyle = color([150, 140, 146], 0);
      ctx.globalAlpha = 0.7 * (1 - t);
      ctx.fillRect(Math.round(x + t * hpx * 0.3) - r, Math.round(yBase - hpx * (0.86 + t * 0.5)) - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }
  if (kind === 'tower' && hpx > 14) {
    ctx.fillStyle = color([255, 224, 140], 0);
    for (let k = 0.3; k < 0.8; k += 0.18) ctx.fillRect(Math.round(x) - 1, Math.round(yBase - hpx * k), 2, Math.max(1, Math.round(hpx * 0.04)));
  }
}

/** Sea monsters drawn by hand (not from the monster forge): a kraken and a ghost whale. */
export function seaMonster(ctx: Ctx, kind: 'kraken' | 'ghost', size: 1 | 2 | 3, clock: number, flash: boolean, view = 0) {
  const k = size === 3 ? 1.7 : size === 2 ? 1.3 : 1;
  ctx.save();
  ctx.scale(k, k);
  if (view && kind === 'ghost') {
    // Seen from round the fight: broadside to the party's view, then turning to face the party (monsters/turned.ts monsterTurn).
    const side = Math.cos(monsterTurn(view, false) / TURN_STEPS * Math.PI * 2);
    ctx.scale((side < 0 ? -1 : 1) * Math.max(0.45, Math.abs(side)), 1);
  }
  const bob = Math.round(Math.sin(clock * 2.4) * 1.5);
  if (kind === 'kraken') {
    const body = flash ? '#ffffff' : '#7a3c8c', dark = flash ? '#e8e0f0' : '#4e2260', lite = flash ? '#ffffff' : '#a860b8';
    // Tentacles: segmented columns swaying out of the water.
    for (const [x0, ph, h] of [[-20, 0, 20], [-12, 1.7, 26], [12, 3.1, 25], [20, 4.4, 19]] as const) {
      for (let y = 0; y < h; y++) {
        const sway = Math.round(Math.sin(clock * 3 + ph + y * 0.22) * (y / h) * 4);
        const w = Math.max(2, Math.round(4 - y / h * 2));
        box(ctx, ink, x0 + sway - 1, -y - 1 + bob, w + 2, 1);
        box(ctx, y % 4 === 1 ? lite : body, x0 + sway, -y - 1 + bob, w, 1);
      }
    }
    // Head dome.
    for (let y = 0; y < 22; y++) {
      const half = Math.round(Math.sqrt(Math.max(0, 1 - ((y - 2) / 21) ** 2)) * 11);
      if (!half) continue;
      box(ctx, ink, -half - 1, -y - 1 + bob, half * 2 + 2, 1);
      box(ctx, y > 14 ? lite : body, -half, -y - 1 + bob, half * 2, 1);
      box(ctx, dark, -half, -y - 1 + bob, Math.max(1, Math.round(half * 0.5)), 1);
    }
    const blink = Math.floor(clock * 1.3) % 7 === 0;
    for (const x of [-7, 3]) {
      // From the side the eyes slide round the head, and from behind there are none.
      const a = (x + 2) / 11 + view, ex = view ? Math.round(Math.sin(a) * 11) - 2 : x;
      if (view && Math.cos(a) < 0.2) continue;
      box(ctx, '#ffe066', ex, -9 + bob, 4, blink ? 1 : 3);
      if (!blink) box(ctx, ink, ex + 1, -8 + bob, 2, 2);
    }
  } else {
    // Ghost whale: a pale translucent sperm whale breaking the surface, facing the party on the left.
    ctx.globalAlpha *= 0.85 + Math.sin(clock * 1.7) * 0.1;
    const hide = flash ? '#ffffff' : '#a8c4c0', dark = flash ? '#f0f0f0' : '#6c8c8a', belly = flash ? '#ffffff' : '#dcece6';
    const wag = Math.round(Math.sin(clock * 2.2) * 2);
    // Flukes, lifted behind it.
    for (let y = 0; y < 8; y++) {
      const w = 2 + y;
      box(ctx, ink, 22 - w, -18 - y + bob + wag, w * 2 + 2, 1);
      if (y < 7) { box(ctx, dark, 23 - w, -18 - y + bob + wag, w - (y > 4 ? 2 : 0), 1); box(ctx, hide, 23 + (y > 4 ? 2 : 0), -18 - y + bob + wag, w - (y > 4 ? 2 : 0), 1); }
    }
    // Body, column by column: a blunt head tapering to the tail.
    for (let x = -26; x < 25; x++) {
      const t = (x + 26) / 51, top = Math.round(t < 0.08 ? 13 + t * 60 : t < 0.5 ? 18 + Math.sin((t - 0.08) * 5) * 2 : 18 - (t - 0.5) * 10 + Math.max(0, t - 0.85) * 40);
      const low = Math.round(t < 0.55 ? 0 : (t - 0.55) * 28);
      if (top <= low + 1) continue;
      box(ctx, ink, x, -top - 1 + bob, 1, top - low + 2);
      box(ctx, hide, x, -top + bob, 1, top - low);
      box(ctx, dark, x, -top + bob, 1, 3);
      if (t < 0.6) box(ctx, belly, x, -5 + bob, 1, 5);
    }
    // Jaw, glowing eye, flipper, old scars.
    box(ctx, ink, -25, -5 + bob, 17, 1);
    const g = Math.floor(clock * 3) & 1;
    box(ctx, ink, -10, -10 + bob, 4, 4); box(ctx, g ? '#9fffb0' : '#5cff8a', -9, -9 + bob, 2, 2);
    for (let y = 0; y < 5; y++) box(ctx, dark, -2 + y, -6 + y + bob, 6 - y, 1);
    for (let k = 0; k < 3; k++) box(ctx, belly, -20 + k * 3, -14 + k + bob, 2, 1);
    // Spout.
    for (let k = 0; k < 6; k++) box(ctx, '#d8fff0', -20 + (k > 3 ? (k % 2 ? 3 : -3) : 0), -23 - k * 2 + bob - g, 2, 2);
  }
  ctx.restore();
  // Waterline foam.
  const f = Math.floor(clock * 6) & 1;
  box(ctx, '#ffffffaa', Math.round(-22 * k) - f, -1, Math.round(10 * k), 1);
  box(ctx, '#ffffffaa', Math.round(12 * k) + f, -1, Math.round(10 * k), 1);
}

/** A clump of marsh reeds with cattail heads (marsh tiles). */
export function reeds(ctx: Ctx, variation: number) {
  const n = 3 + (variation % 3);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 2 + ((variation >>> (i * 3)) & 1);
    const h = 6 + ((variation >>> (i * 2 + 5)) % 5);
    box(ctx, i % 2 ? '#5f7a3a' : '#71913f', x, -h, 1, h);
    if (i % 2 === 0) box(ctx, '#6b4426', x, -h - 1, 1, 3);
  }
}
