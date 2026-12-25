// Castle life art (castle-life.ts): the small effects of castle events (a ghost drifting through a wall, stars over
// the telescope, a puff from the cauldron, a portrait's eyes...) and the court folk who walk about (servants with
// trays, a maid with a broom, the patrol, a page). Pixel boxes in the game's style; every effect is a handful of
// boxes, drawn only while it plays.
import { box, ink } from '../art';
import { drawTownsperson, NPC_LOOK } from '../townsfolk';
import { toCardinal, type Facing } from '../walk-facing';
import { PIXEL_FONT } from '../ui/font';
import { drawFolk } from './town-life-draw';
import type { CourtFolk, KeepFx } from './castle-life';

type Ctx = CanvasRenderingContext2D;

/** Cheap seeded scatter for effect particles (no state). */
const rnd = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

/**
 * The effects playing on the map. `ox, oy`: the map's origin on screen (map pixels), `T`: the tile size.
 * Drawn over everyone (they are light, glints and ghosts).
 */
export function drawKeepFx(ctx: Ctx, list: readonly KeepFx[], ox: number, oy: number, T: number, clock: number) {
  for (const e of list) {
    const k = Math.max(0, Math.min(1, e.t / e.dur)), fade = Math.min(1, k * 6, (1 - k) * 4);
    const px = Math.round(ox + (e.at.x + 0.5) * T), py = Math.round(oy + (e.at.y + 0.5) * T);
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    switch (e.kind) {
      case 'ghost': {
        // A pale figure drifting from `at` to `to`, a head and a ragged hem, bobbing as it goes.
        const tx = e.to ? ox + (e.to.x + 0.5) * T : px + 4 * T, ty = e.to ? oy + (e.to.y + 0.5) * T : py;
        const gx = Math.round(px + (tx - px) * k), gy = Math.round(py + (ty - py) * k + Math.sin(clock * 3) * 1.5) - 8;
        ctx.globalAlpha = Math.max(0, fade) * 0.62;
        box(ctx, '#dff4ff', gx - 4, gy - 8, 8, 13);
        box(ctx, '#dff4ff', gx - 3, gy - 10, 6, 2);
        const hem = Math.floor(clock * 6) % 2;
        box(ctx, '#dff4ff', gx - 4 + hem, gy + 5, 2, 2); box(ctx, '#dff4ff', gx - 1 + hem, gy + 5, 2, 3); box(ctx, '#dff4ff', gx + 2 - hem, gy + 5, 2, 2);
        box(ctx, '#3a4a6a', gx - 2, gy - 6, 1, 2); box(ctx, '#3a4a6a', gx + 1, gy - 6, 1, 2);
        ctx.globalAlpha = Math.max(0, fade) * 0.25;
        box(ctx, '#9fd8ff', gx - 6, gy - 11, 12, 20);
        break;
      }
      case 'stars':
        for (let i = 0; i < 7; i++) {
          const sx = px + Math.round((rnd(i, 1) - 0.5) * 30), sy = py - 14 - Math.round(rnd(i, 2) * 22 + k * 6);
          const on = Math.floor(clock * 6 + i * 1.7) % 3;
          if (on === 0) { box(ctx, '#ffffff', sx - 1, sy, 3, 1); box(ctx, '#ffffff', sx, sy - 1, 1, 3); } else box(ctx, on === 1 ? '#fff6c2' : '#9fd8ff', sx, sy, 1, 1);
        }
        break;
      case 'puff':
        for (let i = 0; i < 5; i++) {
          const a = (k + i * 0.17) % 1, s = 2 + Math.round(a * 4);
          ctx.globalAlpha = Math.max(0, fade * (1 - a));
          box(ctx, i % 2 ? '#8ae06a' : '#c8f0a0', px + Math.round((rnd(i, 3) - 0.5) * 10) - (s >> 1), py - 6 - Math.round(a * 20), s, s);
        }
        break;
      case 'notes': case 'heart': case 'zzz': {
        const glyph = e.kind === 'notes' ? '♪' : e.kind === 'heart' ? '♥' : 'z';
        ctx.font = `bold 7px ${PIXEL_FONT}`;
        ctx.textAlign = 'center';
        for (let i = 0; i < (e.kind === 'heart' ? 1 : 3); i++) {
          const a = (k * 1.4 + i * 0.33) % 1;
          const x = px + Math.round(Math.sin(a * 6 + i * 2) * 5) + (i - 1) * 5, y = py - 10 - Math.round(a * 20);
          ctx.fillStyle = '#1a1626'; ctx.fillText(glyph, x + 1, y + 1);
          ctx.fillStyle = e.kind === 'notes' ? '#9fd8ff' : e.kind === 'heart' ? '#ff6a7a' : '#e8e8f4'; ctx.fillText(glyph, x, y);
        }
        ctx.textAlign = 'left';
        break;
      }
      case 'eyes': {
        // Two eyes in the dark of a frame (or a visor), looking left, then right.
        const look = Math.round(Math.sin(e.t * 3.2)), ey = py - 6;
        box(ctx, ink, px - 5, ey - 1, 4, 4); box(ctx, ink, px + 1, ey - 1, 4, 4);
        box(ctx, '#ffffff', px - 4, ey, 3, 2); box(ctx, '#ffffff', px + 2, ey, 3, 2);
        box(ctx, '#2a2438', px - 3 + look, ey, 1, 2); box(ctx, '#2a2438', px + 3 + look, ey, 1, 2);
        break;
      }
      case 'shake': {
        const j = Math.floor(e.t * 18) % 2 ? 1 : -1;
        box(ctx, '#ffffff', px - 8 + j, py - 8, 1, 4); box(ctx, '#ffffff', px + 7 + j, py - 8, 1, 4);
        box(ctx, '#ffffff', px - 10 - j, py - 4, 1, 3); box(ctx, '#ffffff', px + 9 - j, py - 4, 1, 3);
        break;
      }
      case 'shimmer':
        for (let i = 0; i < 6; i++) {
          const a = (k * 1.5 + i / 6) % 1, sx = px - 8 + Math.round(a * 16), sy = py - 12 + Math.round(rnd(i, 4) * 14);
          ctx.globalAlpha = Math.max(0, fade * Math.sin(a * Math.PI));
          box(ctx, '#ffffff', sx, sy, 1, 3); box(ctx, '#bfeaff', sx - 1, sy + 1, 3, 1);
        }
        break;
      case 'dust':
        for (let i = 0; i < 6; i++) {
          const dx = Math.round((rnd(i, 5) - 0.5) * 16 * (0.4 + k)), s = 2 + Math.round(k * 2);
          ctx.globalAlpha = Math.max(0, fade * 0.7);
          box(ctx, i % 2 ? '#c8bca8' : '#a89c88', px + dx - 1, py + 2 - Math.round(k * 6 * rnd(i, 6)), s, s - 1);
        }
        break;
      case 'ring': {
        const r = 3 + Math.round(k * 14);
        ctx.globalAlpha = Math.max(0, (1 - k));
        box(ctx, '#fff6c2', px - r, py - 8 - r, 2 * r, 1); box(ctx, '#fff6c2', px - r, py - 8 + r, 2 * r, 1);
        box(ctx, '#fff6c2', px - r, py - 8 - r, 1, 2 * r); box(ctx, '#fff6c2', px + r, py - 8 - r, 1, 2 * r + 1);
        break;
      }
      case 'splash':
        for (let i = 0; i < 6; i++) {
          const a = Math.min(1, k * 1.6), vx = (rnd(i, 7) - 0.5) * 18, up = 14 * rnd(i, 8) + 6;
          box(ctx, i % 2 ? '#9fd8ff' : '#e8f8ff', px + Math.round(vx * a), py - Math.round(up * 4 * a * (1 - a)), 1, 2);
        }
        break;
      case 'spark': case 'flame':
        for (let i = 0; i < 6; i++) {
          const a = (k * 2 + rnd(i, 9)) % 1;
          const c = e.kind === 'spark' ? (i % 2 ? '#ffe066' : '#ff9a3c') : (i % 2 ? '#9fb8ff' : '#c8a0ff');
          ctx.globalAlpha = Math.max(0, fade * (1 - a));
          box(ctx, c, px + Math.round((rnd(i, 10) - 0.5) * 14), py - 2 - Math.round(a * 16), e.kind === 'spark' ? 1 : 2, e.kind === 'spark' ? 1 : 3);
        }
        break;
      case 'glow': {
        const pulse = 0.25 + 0.2 * Math.sin(e.t * 6);
        ctx.globalAlpha = Math.max(0, fade * pulse);
        box(ctx, '#fff6c2', px - 9, py - 13, 18, 18);
        ctx.globalAlpha = Math.max(0, fade * pulse * 1.6);
        box(ctx, '#ffffff', px - 5, py - 9, 10, 10);
        break;
      }
      case 'flap':
        for (let i = 0; i < 4; i++) {
          const bx = px + Math.round((rnd(i, 11) - 0.3) * 10 + k * (20 + i * 8)), by = py - 8 - Math.round(k * (18 + i * 5)) - i * 3;
          const up = Math.floor(clock * 10 + i) % 2;
          box(ctx, '#e8e8f4', bx - 2, by + (up ? -1 : 0), 2, 1); box(ctx, '#e8e8f4', bx + 1, by + (up ? -1 : 0), 2, 1); box(ctx, '#c8c8d8', bx, by, 1, 1);
        }
        break;
      case 'gears': {
        const q = Math.floor(e.t * 8) % 2;
        for (const [dx, dy] of [[-6, -10], [5, -6]]) {
          box(ctx, ink, px + dx - 3, py + dy - 3, 7, 7); box(ctx, '#d8b050', px + dx - 2, py + dy - 2, 5, 5); box(ctx, ink, px + dx, py + dy, 1, 1);
          if (q) { box(ctx, '#d8b050', px + dx, py + dy - 4, 1, 1); box(ctx, '#d8b050', px + dx, py + dy + 4, 1, 1); box(ctx, '#d8b050', px + dx - 4, py + dy, 1, 1); box(ctx, '#d8b050', px + dx + 4, py + dy, 1, 1); }
          else { box(ctx, '#d8b050', px + dx - 3, py + dy - 3, 1, 1); box(ctx, '#d8b050', px + dx + 3, py + dy - 3, 1, 1); box(ctx, '#d8b050', px + dx - 3, py + dy + 3, 1, 1); box(ctx, '#d8b050', px + dx + 3, py + dy + 3, 1, 1); }
        }
        break;
      }
      case 'frost':
        for (let i = 0; i < 8; i++) {
          const a = (k + rnd(i, 12)) % 1;
          ctx.globalAlpha = Math.max(0, fade * 0.8 * (1 - a));
          box(ctx, i % 3 ? '#dff4ff' : '#9fd8ff', px + Math.round((rnd(i, 13) - 0.5) * 22 + Math.sin(e.t * 2 + i) * 2), py + 3 - Math.round(a * 10), i % 3 ? 1 : 3, 1);
        }
        break;
      case 'coin': case 'key': {
        // Up it pops, glints, and drops into a pocket.
        const y = py - 8 - Math.round(Math.sin(Math.min(1, k * 1.5) * Math.PI) * 14);
        if (e.kind === 'coin') { box(ctx, ink, px - 3, y - 3, 6, 6); box(ctx, '#ffd040', px - 2, y - 2, 4, 4); box(ctx, '#fff6c2', px - 1, y - 1, 1, 2); }
        else { box(ctx, ink, px - 4, y - 3, 5, 5); box(ctx, '#c8a050', px - 3, y - 2, 3, 3); box(ctx, ink, px - 2, y - 1, 1, 1); box(ctx, ink, px, y - 1, 6, 3); box(ctx, '#c8a050', px + 1, y, 4, 1); box(ctx, '#c8a050', px + 3, y + 1, 1, 1); }
        if (Math.floor(e.t * 8) % 3 === 0) { box(ctx, '#ffffff', px + 3, y - 5, 1, 3); box(ctx, '#ffffff', px + 2, y - 4, 3, 1); }
        break;
      }
      case 'bang': {
        const r = 4 + Math.round(k * 10);
        ctx.globalAlpha = Math.max(0, 1 - k * 1.4);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) box(ctx, (dx + dy) % 2 ? '#ffffff' : '#ffe066', px + dx * r - 1, py - 6 + dy * r - 1, 2, 2);
        break;
      }
    }
    ctx.restore();
  }
}

const SERVANT = { job: 0, hat: '#f4f0e8', mark: 'apron' } as const;
const MAID = { job: 2, hat: '#f4f0e8', mark: 'apron' } as const;
const PAGE = { job: 3, hat: '#b8483c' } as const;

/**
 * One of the court folk at the origin (feet), already scaled by the caller: a servant with a tray, a maid with
 * a broom or folded linen, a patrolling guard (a torch by night), a page with a scroll. The cat and the hound
 * are the town's (drawFolk).
 */
export function drawCourtFolk(ctx: Ctx, p: CourtFolk, clock: number, walking: boolean, face8: Facing = p.dir < 0 ? 'left' : 'right') {
  if (!p.look) { drawFolk(ctx, p, clock, walking, face8); return; }
  const face = toCardinal(face8), t = clock;
  box(ctx, '#00000030', -5, -1, 10, 2);
  ctx.save();
  const small = p.look === 'page';
  if (small) { ctx.scale(0.66, 0.66); if (walking) ctx.translate(0, -Math.abs(Math.round(Math.sin(t * 12 + p.hue) * 2))); }
  else ctx.scale(0.9, 0.9);
  const look = p.look === 'servant' ? SERVANT : p.look === 'maid' ? MAID : p.look === 'page' ? PAGE : NPC_LOOK.guard;
  drawTownsperson(ctx, look, face, walking ? t * (small ? 1.4 : 0.8) + p.hue : null, t, p.hue);
  // What they carry, in the hand on the camera's side (hidden behind the body when walking away).
  const side = face === 'left' ? -1 : 1, front = face === 'down', back = face === 'up';
  const hx = front ? 7 : back ? -7 : side * 6;
  switch (p.carry) {
    case 'tray':
      if (back) break;
      box(ctx, ink, hx - 5, -17, 10, 3); box(ctx, '#d8dce8', hx - 4, -16, 8, 1);
      box(ctx, ink, hx - 3, -21, 6, 4); box(ctx, p.hue % 2 ? '#e8b060' : '#c86a4a', hx - 2, -20, 4, 3); box(ctx, '#ffffff', hx - 1, -20, 1, 1);
      break;
    case 'broom':
      box(ctx, ink, hx - 1, -26, 3, 24); box(ctx, '#a8784a', hx, -25, 1, 22);
      box(ctx, ink, hx - 3, -4, 7, 5); box(ctx, '#d8b860', hx - 2, -3, 5, 3);
      break;
    case 'linen':
      if (back) break;
      box(ctx, ink, hx - 4, -18, 9, 7); box(ctx, '#f4f0ff', hx - 3, -17, 7, 2); box(ctx, '#d8dcf0', hx - 3, -15, 7, 1); box(ctx, '#f4f0ff', hx - 3, -14, 7, 2);
      break;
    case 'torch': {
      const fl = Math.floor(t * 9 + p.hue) % 2;
      box(ctx, ink, hx - 1, -24, 3, 14); box(ctx, '#7a5a3a', hx, -23, 1, 12);
      box(ctx, '#ff9a3c', hx - 2, -29 - fl, 5, 5 + fl); box(ctx, '#ffe066', hx - 1, -28, 3, 3); box(ctx, '#ffffff', hx, -27, 1, 1);
      break;
    }
    case 'scroll':
      if (back) break;
      box(ctx, ink, hx - 3, -17, 7, 4); box(ctx, '#f4ecd0', hx - 2, -16, 5, 2); box(ctx, '#c83c3c', hx, -16, 1, 2);
      break;
  }
  if (p.look === 'patrol' && p.carry !== 'torch') {
    // A spear at the shoulder.
    const sx = front ? -8 : back ? 8 : -side * 3;
    box(ctx, ink, sx - 1, -34, 3, 32); box(ctx, '#a8784a', sx, -30, 1, 27); box(ctx, '#d8dce8', sx, -34, 1, 4);
  }
  ctx.restore();
}
