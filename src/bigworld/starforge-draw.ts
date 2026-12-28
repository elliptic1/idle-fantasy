// The Starforge's halls, drawn (starforge-interior.ts): black iron and basalt lit from below by the slag.
import { box, ink } from '../art';
import { ihash } from './noise';
import { SOLID, T, THEMES, type Floor } from './interior';

type Ctx = CanvasRenderingContext2D;
const S = 12;
const LAVA = ['#a82408', '#e04c10', '#ff8a24', '#ffd65a'];

/** Everything that stands still. */
export function renderForge(ctx: Ctx, f: Floor, seed: number) {
  const th = THEMES.forge, at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  const lava = (x: number, y: number) => at(x, y) === T.Hazard;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const t = at(x, y), X = x * S, Y = y * S, h = ihash(seed, x, y);
    if (t === T.Wall) {
      let near = false;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near ||= at(x + a, y + b) !== T.Wall;
      if (!near) continue;
      if (at(x, y + 1) !== T.Wall) {
        // The face: riveted plates, a glowing seam at the foot, a burning grate now and then.
        box(ctx, th.wall, X, Y, S, S); box(ctx, th.top, X, Y, S, 2); box(ctx, '#ffffff18', X, Y, S, 1);
        box(ctx, '#00000050', X, Y + 6, S, 1); if (x % 2) box(ctx, '#00000060', X, Y + 2, 1, S - 2);
        box(ctx, '#8a7a80', X + 3, Y + 4, 1, 1); box(ctx, '#8a7a80', X + 9, Y + 9, 1, 1);
        box(ctx, '#7a2410', X, Y + S - 2, S, 1); box(ctx, ink, X, Y + S - 1, S, 1);
        if (x % 5 === 2) { box(ctx, ink, X + 2, Y + 2, 8, 8); box(ctx, LAVA[1], X + 3, Y + 3, 6, 6); box(ctx, LAVA[3], X + 4, Y + 6, 4, 3); for (let k = 0; k < 3; k++) box(ctx, ink, X + 4 + k * 2, Y + 3, 1, 6); }
      } else { box(ctx, th.top, X, Y, S, S); box(ctx, '#00000038', X + h % 8, Y + (h >>> 3) % 8, 4, 2); box(ctx, '#00000030', X, Y + S - 1, S, 1); }
      continue;
    }
    if (t === T.Hazard) { box(ctx, LAVA[1], X, Y, S, S); continue; }   // forgeLive paints the flow
    if (t === T.Bridge) {
      // Iron grating over the slag, with rails at its open sides.
      box(ctx, '#5a2a18', X, Y, S, S);
      for (let k = 0; k < S; k += 3) box(ctx, '#6a6470', X, Y + k, S, 2);
      box(ctx, '#8c8694', X, Y, S, 1);
      if (lava(x - 1, y)) { box(ctx, ink, X, Y, 2, S); box(ctx, '#a8a0b0', X, Y, 1, S); }
      if (lava(x + 1, y)) { box(ctx, ink, X + S - 2, Y, 2, S); box(ctx, '#a8a0b0', X + S - 1, Y, 1, S); }
      continue;
    }
    // Flagstones two tiles wide, cracks with fire under them.
    box(ctx, ((x >> 1) + (y >> 1)) % 2 ? th.floor : th.floor2, X, Y, S, S);
    if (x % 2 === 0) box(ctx, '#00000048', X, Y, 1, S);
    if (y % 2 === 0) box(ctx, '#00000048', X, Y, S, 1);
    if (h % 7 === 0) box(ctx, '#ffffff0e', X + (h >>> 4) % 8, Y + (h >>> 8) % 9, 3, 1);
    if (h % 17 === 0 && t === T.Floor) { const a = (h >>> 5) % 5; box(ctx, '#7a2410', X + a, Y + 4, 5, 1); box(ctx, '#e0581c', X + a + 2, Y + 5, 3, 1); box(ctx, '#7a2410', X + a + 4, Y + 6, 3, 1); }
    if (at(x, y - 1) === T.Wall) box(ctx, '#00000060', X, Y, S, 3);
    // The glow of the slag on the stone beside it.
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (lava(x + a, y + b)) {
      box(ctx, '#ff6a2030', X, Y, S, S);
      if (a) { box(ctx, '#16090a', a > 0 ? X + S - 2 : X, Y, 2, S); box(ctx, '#ff9a3c', a > 0 ? X + S - 1 : X, Y, 1, S); }
      else { box(ctx, '#16090a', X, b > 0 ? Y + S - 2 : Y, S, 2); box(ctx, '#ff9a3c', X, b > 0 ? Y + S - 1 : Y, S, 1); }
    }
    if (t === T.Carpet) {
      // A road let into the floor, its edges lit.
      box(ctx, '#3a2a30', X, Y, S, S); box(ctx, (x + y) % 2 ? '#4a363c' : '#443038', X + 1, Y + 1, S - 2, S - 2);
      const edge = (a: number, b: number) => at(x + a, y + b) === T.Floor || at(x + a, y + b) === T.Wall;
      if (edge(-1, 0)) box(ctx, '#ffb040', X, Y, 1, S);
      if (edge(1, 0)) box(ctx, '#ffb040', X + S - 1, Y, 1, S);
      if (edge(0, -1)) box(ctx, '#ffb040', X, Y, S, 1);
      if (edge(0, 1)) box(ctx, '#ffb040', X, Y + S - 1, S, 1);
    }
    thing(ctx, t, X, Y, h);
  }
}

/** What stands on the floor. Tall things reach over the tile behind. */
function thing(ctx: Ctx, t: number, X: number, Y: number, h: number) {
  const th = THEMES.forge;
  if (SOLID[t]) box(ctx, '#00000058', X, Y + 9, S, 3);
  switch (t) {
    case T.Up: for (let k = 0; k < 4; k++) { box(ctx, k % 2 ? '#8c8694' : '#5a5260', X + 1, Y + k * 3, 10, 3); } box(ctx, ink, X, Y, 1, S); box(ctx, ink, X + 11, Y, 1, S); break;
    case T.Down:
      box(ctx, ink, X - 2, Y - 2, 16, 15);
      for (let k = 0; k < 4; k++) box(ctx, ['#6a6470', '#4a3a40', '#7a2410', '#e0581c'][k], X + k, Y + k * 3, S - k * 2, 3);
      break;
    case T.Pillar:   // a column of black glass, fire in its cracks
      box(ctx, ink, X + 1, Y - 13, 10, 24); box(ctx, th.wall, X + 2, Y - 12, 8, 22); box(ctx, '#6a5a68', X + 2, Y - 12, 2, 22);
      box(ctx, th.top, X + 1, Y - 13, 10, 3); box(ctx, th.top, X, Y + 7, 12, 3);
      box(ctx, '#e0581c', X + 6, Y - 8, 1, 5); box(ctx, '#ffb040', X + 7, Y - 4, 1, 5); box(ctx, '#e0581c', X + 6, Y + 1, 1, 4);
      break;
    case T.Statue:   // a maker in stone, eyes lit
      box(ctx, ink, X, Y + 4, 12, 7); box(ctx, '#5a5260', X + 1, Y + 5, 10, 5); box(ctx, '#7a7280', X + 1, Y + 5, 10, 1);
      box(ctx, ink, X + 1, Y - 13, 10, 18); box(ctx, '#6a6270', X + 2, Y - 6, 8, 10); box(ctx, '#8a8290', X + 2, Y - 6, 3, 10); box(ctx, '#6a6270', X + 3, Y - 12, 6, 6); box(ctx, '#8a8290', X + 3, Y - 12, 6, 1);
      box(ctx, '#ff8a24', X + 4, Y - 9, 1, 1); box(ctx, '#ff8a24', X + 7, Y - 9, 1, 1);
      box(ctx, ink, X + 9, Y - 4, 4, 5); box(ctx, '#a8a0b0', X + 10, Y - 3, 2, 3); box(ctx, '#6a4a30', X + 10, Y, 1, 7);
      break;
    case T.Altar:   // an anvil on its block
      box(ctx, ink, X + 1, Y + 4, 10, 7); box(ctx, '#4a3228', X + 2, Y + 5, 8, 5);
      box(ctx, ink, X - 2, Y - 3, 16, 5); box(ctx, '#8c8694', X - 1, Y - 2, 13, 3); box(ctx, '#d8d0e0', X - 1, Y - 2, 13, 1); box(ctx, ink, X + 3, Y + 1, 6, 4); box(ctx, '#6a6470', X + 4, Y + 1, 4, 3);
      box(ctx, '#ffd65a', X + 4, Y - 3, 4, 1);
      break;
    case T.Hearth:   // a furnace: forgeLive makes it burn
      box(ctx, ink, X - 1, Y - 12, 14, 23); box(ctx, th.wall, X, Y - 11, 12, 21); box(ctx, th.top, X, Y - 11, 12, 3); box(ctx, '#8a7a80', X, Y - 3, 12, 1);
      box(ctx, ink, X + 2, Y - 1, 8, 10); box(ctx, LAVA[1], X + 3, Y, 6, 8);
      break;
    case T.Rubble: box(ctx, ink, X, Y + 1, 9, 9); box(ctx, '#5a5260', X + 1, Y + 2, 7, 7); box(ctx, '#8a8290', X + 1, Y + 2, 5, 2); box(ctx, ink, X + 6, Y + 5, 6, 5); box(ctx, '#6a4a40', X + 7, Y + 6, 4, 3); break;
    case T.Sign: box(ctx, ink, X, Y - 6, 12, 16); box(ctx, '#5a5260', X + 1, Y - 5, 10, 14); for (let k = 0; k < 4; k++) box(ctx, '#ffb040', X + 3, Y - 3 + k * 3, 4 + (h >>> k) % 3, 1); break;
    case T.Shelf: box(ctx, ink, X, Y - 7, 12, 17); box(ctx, '#4a3228', X + 1, Y - 6, 10, 15); for (let k = 0; k < 3; k++) { box(ctx, '#1c1014', X + 2, Y - 5 + k * 5, 8, 4); for (let b = 0; b < 4; b++) box(ctx, ['#c8a050', '#8c8694', '#a83a24', '#d8d0c0'][(h >>> (k * 2 + b)) % 4], X + 2 + b * 2, Y - 4 + k * 5, 1, 3); } break;
    case T.Table: box(ctx, ink, X, Y + 1, 12, 8); box(ctx, '#5a3c2c', X, Y + 2, 12, 5); box(ctx, '#7a543c', X, Y + 2, 12, 1); box(ctx, '#a8a0b0', X + 3, Y + 3, 4, 2); box(ctx, '#ffd65a', X + 9, Y, 1, 3); break;
    case T.Bench: box(ctx, ink, X, Y + 3, 12, 6); box(ctx, '#5a3c2c', X, Y + 4, 12, 3); break;
    case T.Barrel: box(ctx, ink, X + 2, Y - 1, 8, 12); box(ctx, '#5a3c2c', X + 3, Y, 6, 10); box(ctx, '#8c8694', X + 2, Y + 2, 8, 1); box(ctx, '#8c8694', X + 2, Y + 7, 8, 1); break;
    case T.Cart: box(ctx, ink, X - 1, Y, 14, 8); box(ctx, '#6a4a40', X, Y + 1, 12, 6); for (let k = 0; k < 5; k++) box(ctx, k % 2 ? '#fff2b8' : '#a8c8ff', X + 1 + k * 2, Y + (k % 2), 1, 1); box(ctx, ink, X + 1, Y + 7, 3, 4); box(ctx, ink, X + 8, Y + 7, 3, 4); break;
  }
}

/** What moves: the slag flows and bubbles, the furnaces burn, sparks rise. (Tiles x0..x1, y0..y1.) */
export function forgeLive(ctx: Ctx, f: Floor, ox: number, oy: number, clock: number, x0: number, y0: number, x1: number, y1: number) {
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  for (let y = Math.max(0, y0); y <= Math.min(f.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(f.w - 1, x1); x++) {
    const t = f.tiles[y * f.w + x], X = ox + x * S, Y = oy + y * S;
    if (t === T.Hazard) {
      const h = ihash(77, x, y), slide = Math.floor(clock * 3 + h % 12) % 12, beat = Math.sin(clock * 1.3 + x * 0.6 + y * 0.9);
      box(ctx, beat > 0.35 ? '#ec5a14' : LAVA[1], X, Y, S, S);
      // Dark crust drifting, bright seams between.
      if (h % 3) { box(ctx, LAVA[0], X + (slide + 2) % 8, Y + 2 + h % 6, 4, 2); box(ctx, '#5a1408', X + (slide + 3) % 8, Y + 2 + h % 6, 2, 1); }
      box(ctx, LAVA[2], X + slide % 9, Y + (h >>> 4) % 10, 3, 1);
      if (h % 4 === 0) box(ctx, LAVA[3], X + (slide + 5) % 10, Y + (h >>> 7) % 10, 2, 1);
      const pop = (clock * 0.7 + (h % 97) / 97) % 1;
      if (h % 6 === 0 && pop < 0.25) { const r = pop < 0.12 ? 1 : 2; box(ctx, LAVA[3], X + 5 - r, Y + 5 - r, r * 2 + 1, r * 2 + 1); box(ctx, LAVA[1], X + 5, Y + 5, 1, 1); }
      if (h % 23 === 0) { const k = (clock * 0.5 + (h % 31) / 31) % 1; ctx.globalAlpha = 1 - k; box(ctx, '#ffd65a', X + 5 + Math.round(Math.sin(clock * 3 + h) * 2), Y - Math.round(k * 26), 1, 1); ctx.globalAlpha = 1; }
      if (at(x, y - 1) !== T.Hazard && at(x, y - 1) !== T.Bridge) { box(ctx, '#2a0c0a', X, Y, S, 3); box(ctx, '#ffd65a', X, Y + 3, S, 1); }
    } else if (t === T.Hearth) {
      const k = Math.floor(clock * 8 + x * 3) % 3;
      ctx.globalAlpha = 0.14; box(ctx, '#ff8a24', X - 8, Y - 4, 28, 24); ctx.globalAlpha = 1;
      box(ctx, LAVA[1], X + 3, Y, 6, 8); box(ctx, LAVA[2], X + 3, Y + 2 + k, 6, 6 - k); box(ctx, LAVA[3], X + 4 + k % 2, Y + 4, 3, 4);
    } else if (t === T.Portal) {
      for (let k = 4; k > 0; k--) { const r = k * 2 + Math.round(Math.sin(clock * 5 + k)); box(ctx, ['#ffffff', '#ffe9a0', '#ffb040', '#e04c10'][k - 1], X + 6 - r, Y + 4 - r, r * 2, r * 2); }
    }
  }
}
