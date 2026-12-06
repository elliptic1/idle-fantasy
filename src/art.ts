import { generate } from './sprite-forge.js';
import { gearLevel, gearType, jobs, type Game, type Row } from './economy';

type Context = CanvasRenderingContext2D;
const itemCache = new Map<string, HTMLCanvasElement>();
const palette = ['#efad52', '#75d6cc', '#c5a6fe', '#f38696', '#aed777'];
export const ink = '#202638';

export function box(ctx: Context, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function item(g: Game, i: number, row: Row = g.gear[i], detail = true) {
  const type = gearType(g, i);
  const key = [g.seed, i, type, row.level, row.tier, detail].join('|');
  const cached = itemCache.get(key);
  if (cached) return cached;
  const result = generate(`${g.seed}:${i}`, type, gearLevel(row));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(result.pixels, 24, 24), 0, 0);
  if (detail && row.level > 0) {
    // Preserve the reference silhouette and add a visible temper mark at every level.
    const mark = palette[row.level % palette.length];
    box(ctx, '#241d33', 1, 18, 2, 6);
    box(ctx, mark, 1, 23 - row.level % 5, 2, 1 + row.level % 5);
    if (row.tier > 1) box(ctx, '#ffe4a1', 20, 2, 2, 2);
  }
  if (itemCache.size >= 144) itemCache.delete(itemCache.keys().next().value!);
  itemCache.set(key, canvas);
  return canvas;
}

export function avatar(ctx: Context, job: number, phase: number, gear?: HTMLCanvasElement, attack = 0, facing = true) {
  const c = jobs[job].color;
  const shadow = ['#863e40', '#365781', '#47734d', '#664e99'][job];
  const hair = ['#7c3d37', '#d8b27e', '#593a42', '#ebc8e0'][job];
  const skin = ['#e9aa80', '#e6b28d', '#be805d', '#f1c6a1'][job];
  const step = Math.floor(phase * 8) % 2;
  box(ctx, ink, -5, -5, 4, step ? 5 : 4);
  box(ctx, ink, 1, -5, 4, step ? 4 : 5);
  box(ctx, '#75555e', -4, -3, 2, 2);
  box(ctx, '#75555e', 2, -3 + step, 2, 2);
  box(ctx, ink, -7, -15, 14, 9);
  box(ctx, shadow, -6, -14, 12, 8);
  box(ctx, c, -5, -14, 10, 5);
  box(ctx, '#f9d787', -1, -10, 2, 2);
  box(ctx, ink, -5, -23, 10, 10);
  box(ctx, hair, -4, -22, 8, 4);
  box(ctx, skin, -4, -18, 8, 4);
  box(ctx, '#403349', -3, facing ? -17 : -18, 1, 1);
  box(ctx, '#403349', 2, facing ? -17 : -18, 1, 1);
  box(ctx, '#f7caa0', -1, -16, 2, 1);
  if (job === 1) {
    box(ctx, ink, -6, -22, 12, 4);
    box(ctx, '#a8c7d4', -5, -23, 10, 4);
    box(ctx, '#eef3df', -4, -23, 4, 1);
    box(ctx, '#bc6266', 1, -26, 5, 2);
  }
  if (job === 2) {
    box(ctx, shadow, -6, -21, 12, 2);
    box(ctx, c, -5, -22, 10, 3);
    box(ctx, shadow, -6, -19, 2, 6);
  }
  if (job === 3) {
    box(ctx, ink, -7, -20, 14, 2);
    box(ctx, c, -4, -24, 8, 4);
    box(ctx, c, -2, -26, 4, 3);
    box(ctx, '#f4d78f', -4, -21, 8, 1);
  }
  if (gear) {
    ctx.save();
    ctx.translate(6, -12);
    ctx.rotate(-attack * 1.4);
    ctx.drawImage(gear, -4, -11, 19, 19);
    ctx.restore();
  }
}

export function tree(ctx: Context, x: number, y: number, scale: number, biome: number, variation: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const dark = ['#285455', '#254950', '#856048', '#345261', '#456276', '#605169'][biome];
  const mid = ['#3b784f', '#36645a', '#ae8054', '#526d63', '#7099a1', '#8d6b77'][biome];
  const hi = ['#70a057', '#5b9065', '#e4ac6f', '#7e9a71', '#d6e1d9', '#bc9191'][biome];
  box(ctx, '#493d48', -2, -9, 4, 9);
  if (biome === 2 || biome === 5) {
    box(ctx, dark, -7, -12, 14, 10);
    box(ctx, mid, -6, -14, 10, 10);
    box(ctx, hi, -4, -15, 6, 2);
  } else {
    box(ctx, dark, -8, -19, 16, 13);
    box(ctx, dark, -5, -24, 10, 16);
    box(ctx, mid, -7, -22, 13, 11);
    box(ctx, mid, -4, -26, 8, 12);
    box(ctx, hi, -4, -25, 7, 4);
    box(ctx, hi, -6, -20, 6, 3);
    box(ctx, mid, 1, -16, 6, 4);
    if (variation % 3 === 0) {
      box(ctx, biome === 4 ? '#fbf6e5' : '#e4a970', -4, -15, 2, 2);
      box(ctx, biome === 4 ? '#fbf6e5' : '#e4a970', 3, -18, 2, 2);
    }
  }
  ctx.restore();
}

export function chest(ctx: Context, open = false) {
  box(ctx, '#232234', -11, -14, 22, 14);
  box(ctx, '#743b3e', -9, -9, 18, 8);
  box(ctx, '#c67d48', -9, -7, 18, 3);
  box(ctx, '#f1b65c', -9, -10, 18, 2);
  box(ctx, '#ffe29a', -2, -10, 4, 5);
  box(ctx, '#582f37', -1, -9, 2, 2);
  box(ctx, '#a95944', -9, open ? -18 : -14, 18, 4);
  box(ctx, '#efb762', -7, open ? -20 : -16, 14, 2);
  box(ctx, '#ffe892', -6, open ? -20 : -16, 3, 1);
}

export function monster(ctx: Context, biome: number, phase: number, flash: boolean) {
  const shade = ['#704765', '#604366', '#935149', '#476871', '#545d87', '#723c5b'][biome];
  const mid = ['#b6627d', '#9d6394', '#dd8d58', '#61a092', '#8aa6c5', '#ca6c83'][biome];
  const hi = ['#e78b98', '#cb90b2', '#f2bb81', '#9ec397', '#b7d8dc', '#f1a5a0'][biome];
  const bob = Math.floor(phase * 5) % 2;
  ctx.translate(0, bob);
  box(ctx, ink, -12, -13, 24, 10);
  box(ctx, ink, -9, -20, 18, 15);
  box(ctx, flash ? '#fff3c2' : shade, -11, -12, 22, 7);
  box(ctx, flash ? '#fff3c2' : mid, -8, -19, 16, 12);
  box(ctx, hi, -7, -19, 9, 3);
  box(ctx, '#f9d88f', -9, -22, 4, 5);
  box(ctx, '#f9d88f', 5, -22, 4, 5);
  box(ctx, '#ffe3a5', -6, -14, 4, 3);
  box(ctx, '#ffe3a5', 2, -14, 4, 3);
  box(ctx, ink, -4, -14, 2, 3);
  box(ctx, ink, 2, -14, 2, 3);
  box(ctx, ink, -2, -8, 4, 2);
  box(ctx, shade, -10, -4, 5, 3);
  box(ctx, shade, 5, -4, 5, 3);
}

export function camp(ctx: Context) {
  box(ctx, '#3e4c52', 3, 24, 42, 4);
  box(ctx, '#63706a', 10, 22, 28, 7);
  box(ctx, '#51343d', 16, 21, 16, 5);
  box(ctx, '#82534b', 14, 22, 20, 2);
  box(ctx, '#cd5c48', 17, 12, 15, 9);
  box(ctx, '#ed8e50', 20, 9, 9, 13);
  box(ctx, '#ffca68', 22, 5, 4, 16);
  box(ctx, '#fff1ae', 22, 15, 5, 6);
  box(ctx, '#e6ac69', 16, 6, 2, 2);
  box(ctx, '#e6ac69', 31, 7, 2, 2);
}
