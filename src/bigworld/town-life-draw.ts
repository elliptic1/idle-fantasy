// Town life art (town-life.ts): townsfolk and animals, activity props and their little shows, the
// rare merchant's stall, chimney smoke, torch glow and emote bubbles. Pixel boxes in the game's style;
// every function is cheap and draws only what is on screen.
import { avatar, box, ink } from '../art';
import { drawTownsperson, LIFE_LOOK } from '../townsfolk';
import { toCardinal, type Facing } from '../walk-facing';
import { PIXEL_FONT } from '../ui/font';
import type { Activity, ActivityResult, Folk } from './town-life';
import { wrestleLean } from './town-life';

type Ctx = CanvasRenderingContext2D;
const HUES = ['#c84a3c', '#3c6cb8', '#d8a03c', '#6a4aa8', '#3c8a5a', '#c86a9a'];

/**
 * One of the townsfolk, at the origin (feet), already scaled by the caller. GB-135: people walk
 * four ways (townsfolk.ts / art.ts walker), `face` from their movement (walk-facing.ts facingFrom);
 * animals keep their left/right flip.
 */
export function drawFolk(ctx: Ctx, p: Folk, clock: number, walking: boolean, face8: Facing = p.dir < 0 ? 'left' : 'right') {
  const face = toCardinal(face8);   // townsfolk walk four ways (the heroes eight)
  const t = clock, hue = HUES[p.hue % HUES.length];
  box(ctx, '#00000030', -5, -1, 10, 2);
  ctx.save();
  const human = p.kind === 'kid' || p.kind === 'stroller' || p.kind === 'crier';
  if (!human && (face === 'left' || (face !== 'right' && p.dir < 0))) ctx.scale(-1, 1);
  switch (p.kind) {
    case 'kid': {
      ctx.scale(0.62, 0.62);
      const hop = walking ? -Math.abs(Math.round(Math.sin(t * 12 + p.hue) * 2)) : 0;
      ctx.translate(0, hop);
      drawTownsperson(ctx, { ...LIFE_LOOK.kid, hat: hue }, face, walking ? t * 1.4 + p.hue : null, t, p.hue);
      break;
    }
    case 'stroller': case 'crier': {
      ctx.scale(0.9, 0.9);
      const crier = p.kind === 'crier';
      drawTownsperson(ctx, crier ? LIFE_LOOK.crier : { job: p.hue % 4, hat: hue }, face, walking ? t * 0.8 + p.hue : null, t, p.hue);
      if (crier) {
        // Tricorn hat and a hand bell that swings while he shouts (in the right hand: screen-left from the front).
        if (face === 'left') ctx.scale(-1, 1);
        box(ctx, ink, -8, -28, 16, 5); box(ctx, '#b8483c', -7, -27, 14, 3); if (face !== 'up') box(ctx, '#ffe066', -1, -28, 2, 2);
        const sw = Math.round(Math.sin(t * 14) * 2), bx = face === 'down' ? -11 : 6;
        if (face !== 'up' && face !== 'left') { box(ctx, ink, bx + sw, -16, 5, 6); box(ctx, '#ffd040', bx + 1 + sw, -15, 3, 4); }
      }
      break;
    }
    case 'dog': {
      const wag = Math.floor(t * 8) % 2, leg = walking ? Math.floor(t * 10) % 2 : 0;
      box(ctx, ink, -7, -8, 13, 6); box(ctx, '#a8703c', -6, -7, 11, 4);
      box(ctx, ink, 3, -11, 6, 6); box(ctx, '#a8703c', 4, -10, 4, 4); box(ctx, ink, 7, -9, 1, 1); box(ctx, '#5a3420', 3, -11, 2, 3);
      box(ctx, '#5a3420', -5 + leg, -3, 2, 3); box(ctx, '#5a3420', 2 - leg, -3, 2, 3);
      box(ctx, '#a8703c', -9, -10 + wag, 3, 2);
      break;
    }
    case 'cat': {
      const tail = Math.floor(t * 3) % 2;
      box(ctx, ink, -5, -7, 10, 7); box(ctx, p.hue % 2 ? '#3a3440' : '#d8a060', -4, -6, 8, 5);
      box(ctx, p.hue % 2 ? '#3a3440' : '#d8a060', 2, -9, 3, 3); box(ctx, '#9ff0c8', 3, -8, 1, 1);
      box(ctx, p.hue % 2 ? '#3a3440' : '#d8a060', -6, -10 + tail, 2, 5);
      break;
    }
    case 'chicken': {
      const peck = !walking && Math.floor(t * 3 + p.hue) % 3 === 0 ? 2 : 0;
      box(ctx, ink, -4, -7, 8, 6); box(ctx, '#f4f0e8', -3, -6, 6, 4);
      box(ctx, ink, 1, -10 + peck, 4, 4); box(ctx, '#f4f0e8', 2, -9 + peck, 2, 2); box(ctx, '#d84a3c', 2, -11 + peck, 2, 1); box(ctx, '#ffb040', 4, -8 + peck, 2, 1);
      box(ctx, '#ffb040', -2, -1, 1, 1); box(ctx, '#ffb040', 1, -1, 1, 1);
      break;
    }
  }
  ctx.restore();
}

/** A small emote bubble centred at (x, y) (zoomed map units). */
export function drawEmote(ctx: Ctx, x: number, y: number, text: string) {
  ctx.font = `bold 7px ${PIXEL_FONT}`;
  const tw = Math.max(5, Math.ceil(ctx.measureText(text).width)), bw = tw + 5;
  const bx = Math.round(x - bw / 2), by = Math.round(y - 9);
  box(ctx, ink, bx - 1, by - 1, bw + 2, 10);
  box(ctx, '#fbf8ef', bx, by, bw, 8);
  box(ctx, ink, Math.round(x) - 1, by + 9, 2, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = text === '♥' || text === '!' ? '#c8402c' : text === '♪' ? '#3c6cb8' : '#2a2438';
  ctx.fillText(text, Math.round(x), by + 7);
}

/** Chimney smoke: a few soft puffs rising and drifting from (x, y) (map px). */
export function drawSmoke(ctx: Ctx, x: number, y: number, clock: number, phase: number) {
  for (let k = 0; k < 4; k++) {
    const a = (clock * 0.35 + k / 4 + phase) % 1;
    const s = 2 + Math.round(a * 3);
    ctx.globalAlpha = 0.55 * (1 - a);
    box(ctx, '#e8e4f0', Math.round(x + a * 6 + Math.sin(clock * 1.3 + k) * 1.2 - s / 2), Math.round(y - a * 16 - s), s, s);
  }
  ctx.globalAlpha = 1;
}

/** A flickering torch glow on a castle wall (static torch art is in the floor). */
export function drawTorchGlow(ctx: Ctx, px: number, py: number, clock: number, seed: number) {
  const f = 0.5 + 0.25 * Math.sin(clock * 11 + seed) + 0.15 * Math.sin(clock * 23 + seed * 3);
  ctx.globalAlpha = 0.12 + f * 0.1;
  box(ctx, '#ffb04a', px - 7, py + 1, 26, 18);
  ctx.globalAlpha = 0.18 + f * 0.12;
  box(ctx, '#ffd27a', px - 2, py + 4, 16, 12);
  ctx.globalAlpha = 1;
  const fh = 3 + Math.round(f * 2);
  box(ctx, '#ff8a2a', px + 4, py + 4 - fh, 4, fh + 1);
  box(ctx, '#ffe066', px + 5, py + 5 - fh + 1, 2, fh - 1);
}

/** Knights sparring: two guards lunge and parry; a spark when the blades meet. Draw over a guard at the origin. */
export function sparLunge(clock: number, side: number) {
  const ph = (clock * 1.6 + (side > 0 ? 0.5 : 0)) % 1;
  return ph < 0.3 ? Math.round(Math.sin(ph / 0.3 * Math.PI) * 4) * side : 0;
}
export function drawSpark(ctx: Ctx, x: number, y: number, clock: number) {
  const ph = (clock * 1.6) % 0.5;
  if (ph > 0.12) return;
  box(ctx, '#fff6c2', x - 3, y, 7, 1); box(ctx, '#fff6c2', x, y - 3, 1, 7); box(ctx, '#ffe066', x - 1, y - 1, 3, 3);
}

/**
 * An activity's prop (map px origin ox, oy, tile size T), idle or mid-show. `play` is null when idle;
 * `lead` is where the leader stands (map tiles), for the fishing line and the coin's arc.
 */
export function drawActivity(ctx: Ctx, a: Activity, ox: number, oy: number, T: number, clock: number, play: { t: number; dur: number; res: ActivityResult } | null) {
  const px = ox + a.prop.x * T, py = oy + a.prop.y * T, lx = ox + (a.at.x + 0.5) * T, ly = oy + a.at.y * T;
  const k = play ? Math.min(1, play.t / play.dur) : 0;
  switch (a.kind) {
    case 'wish': {
      // A little stone rim, and during the wish a coin arcs in, then sparkles rise.
      box(ctx, ink, px, py + T - 3, T, 3); box(ctx, '#9a96a8', px + 1, py + T - 2, T - 2, 1);
      if (play && k < 0.4) {
        const q = k / 0.4, cx = lx + (px + T / 2 - lx) * q, cy = ly + (py + T / 2 - ly) * q - Math.sin(q * Math.PI) * 14;
        box(ctx, ink, cx - 2, cy - 2, 4, 4); box(ctx, '#ffd040', cx - 1, cy - 1, 2, 2);
      } else if (play) {
        for (let i = 0; i < 4; i++) {
          const s = (k * 3 + i / 4) % 1;
          ctx.globalAlpha = 1 - s;
          box(ctx, i % 2 ? '#fff6c2' : '#9ff0ff', px + 2 + i * 2, py + 6 - s * 18, 2, 2);
        }
        ctx.globalAlpha = 1;
      } else if (Math.floor(clock * 1.5 + a.at.x) % 5 === 0) box(ctx, '#fff6c2', px + 5, py + 4, 2, 1);
      break;
    }
    case 'wrestle': {
      // The table, and the champion behind it; during the bout two arms lock and lean.
      box(ctx, '#00000030', px, py + 9, T, 3);
      box(ctx, ink, px - 1, py + 2, T + 2, 8); box(ctx, '#8a6040', px, py + 3, T, 3); box(ctx, '#5a3c26', px, py + 6, T, 3);
      box(ctx, '#5a3c26', px + 1, py + 9, 2, 3); box(ctx, '#5a3c26', px + T - 3, py + 9, 2, 3);
      ctx.save();
      ctx.translate(px + T * 1.5, py + T - 1);
      ctx.scale(-0.62, 0.62);
      const flex = play ? 0 : Math.round(Math.abs(Math.sin(clock * 2)) * 2);
      ctx.translate(0, -flex);
      avatar(ctx, 0, 0);
      box(ctx, '#c87a5a', -9, -19, 4, 6);   // big arms
      ctx.restore();
      if (play) {
        const lean = wrestleLean(play.t, play.dur, play.res.win);
        const mx = px + T / 2 + Math.round(lean * 4);
        box(ctx, ink, px + 1, py + 1, mx - px, 3); box(ctx, '#e8b890', px + 2, py + 2, mx - px - 2, 1);
        box(ctx, ink, mx, py + 1, px + T - mx + 1, 3); box(ctx, '#c87a5a', mx + 1, py + 2, px + T - mx - 1, 1);
        box(ctx, ink, mx - 2, py - 1, 5, 5); box(ctx, '#e8b890', mx - 1, py, 3, 3);
        if (Math.floor(clock * 6) % 2 === 0 && k < 0.75) { box(ctx, '#ffffff', mx - 5, py - 4, 1, 2); box(ctx, '#ffffff', mx + 5, py - 4, 1, 2); }
      }
      break;
    }
    case 'fortune': {
      // A striped tent with a crystal ball that glows (brightly during a reading).
      box(ctx, '#00000030', px - 2, py + T - 2, T + 4, 3);
      box(ctx, ink, px - 3, py - 6, T + 6, T + 6);
      for (let i = 0; i < T + 4; i += 3) box(ctx, i % 6 ? '#6a4aa8' : '#c8a050', px - 2 + i, py - 5, 3, T + 4);
      box(ctx, ink, px - 4, py - 8, T + 8, 3); box(ctx, '#c8a050', px - 3, py - 7, T + 6, 1);
      box(ctx, '#2a1a3c', px + 3, py + 2, T - 6, T - 2);
      const glow = play ? 0.6 + 0.4 * Math.sin(clock * 9) : 0.35 + 0.15 * Math.sin(clock * 2);
      ctx.globalAlpha = glow * 0.5; box(ctx, '#c8b8ff', px + 1, py + 1, T - 2, 8); ctx.globalAlpha = 1;
      box(ctx, ink, px + 3, py + 3, 6, 6); box(ctx, '#9ff0ff', px + 4, py + 4, 4, 4); box(ctx, '#ffffff', px + 4, py + 4, 1, 1);
      if (play) for (let i = 0; i < 3; i++) {
        const s = (k * 2 + i / 3) % 1;
        ctx.globalAlpha = 1 - s;
        box(ctx, '#ffe066', px + 2 + i * 4, py - 2 - s * 16, 1, 1);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'fish': {
      if (!play) { box(ctx, '#5a3c26', lx + 2, ly - 10, 1, 12); break; }
      // Rod out, line to a bobber that dips; near the end the catch leaps out.
      const bx = px + T / 2, by = py + T / 2 + (k > 0.6 && k < 0.8 ? Math.round(Math.sin(clock * 20)) * 2 : Math.round(Math.sin(clock * 3)));
      box(ctx, '#5a3c26', lx + 2, ly - 8, 6, 1);
      ctx.strokeStyle = '#f4f0e8'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(lx + 8, ly - 8); ctx.quadraticCurveTo((lx + bx) / 2, ly - 12, bx, by); ctx.stroke();
      box(ctx, ink, bx - 1, by - 1, 3, 3); box(ctx, '#d84a3c', bx, by - 1, 1, 1); box(ctx, '#f4f0e8', bx, by, 1, 1);
      if (k > 0.8) {
        const q = (k - 0.8) / 0.2, fx = bx + (lx - bx) * q, fy = by + (ly - 6 - by) * q - Math.sin(q * Math.PI) * 12;
        box(ctx, ink, fx - 3, fy - 2, 7, 4); box(ctx, play.res.win ? '#9ad0f0' : '#6e5a4c', fx - 2, fy - 1, 5, 2);
      }
      break;
    }
    case 'dummy': {
      // A straw dummy on a post; it wobbles under each blow, with a number popping up.
      const hitPh = play ? (play.t % 0.8) / 0.8 : 1;
      const wob = play && hitPh < 0.3 ? Math.round(Math.sin(hitPh / 0.3 * Math.PI) * 2) : 0;
      box(ctx, '#00000030', px + 1, py + T - 2, T - 2, 3);
      box(ctx, '#5a3c26', px + 5, py - 2, 2, T + 1);
      box(ctx, ink, px + 1 + wob, py - 6, 10, 10); box(ctx, '#d8c070', px + 2 + wob, py - 5, 8, 8); box(ctx, '#a88a40', px + 2 + wob, py - 1, 8, 1);
      box(ctx, ink, px + 3 + wob, py - 11, 6, 6); box(ctx, '#e8d890', px + 4 + wob, py - 10, 4, 4); box(ctx, '#5a3c26', px + 5 + wob, py - 8, 1, 1); box(ctx, '#5a3c26', px + 7 + wob, py - 8, 1, 1);
      if (play && hitPh < 0.5) {
        ctx.font = `bold 7px ${PIXEL_FONT}`; ctx.textAlign = 'center';
        ctx.fillStyle = ink; ctx.fillText(String(8 + Math.floor(play.t * 7) % 23), px + 7, py - 13 - hitPh * 8);
        ctx.fillStyle = '#fff6a8'; ctx.fillText(String(8 + Math.floor(play.t * 7) % 23), px + 6, py - 14 - hitPh * 8);
        box(ctx, '#e8d890', px - 2 + Math.round(hitPh * 6), py - 2 - Math.round(hitPh * 5), 1, 1);
      }
      break;
    }
  }
}

/** The rare merchant's stall: a gold-trimmed canopy over a table of odd wares, the merchant behind it. */
export function drawRareStall(ctx: Ctx, px: number, py: number, T: number, clock: number) {
  box(ctx, '#00000030', px - 2, py + T - 2, T + 4, 3);
  box(ctx, '#5a3c26', px - 3, py - 10, 2, T + 9); box(ctx, '#5a3c26', px + T + 1, py - 10, 2, T + 9);
  box(ctx, ink, px - 4, py - 13, T + 8, 6);
  for (let i = 0; i < T + 6; i += 3) box(ctx, i % 6 ? '#2a8a8a' : '#ffe066', px - 3 + i, py - 12, 3, 4);
  ctx.save(); ctx.translate(px + T / 2, py + T - 2); ctx.scale(0.62, 0.62);
  avatar(ctx, 3, 0);
  box(ctx, ink, -8, -30, 16, 6); box(ctx, '#2a8a8a', -7, -29, 14, 4); box(ctx, '#ffe066', -2, -33, 4, 4);
  ctx.restore();
  box(ctx, ink, px - 2, py + 3, T + 4, 6); box(ctx, '#8a6040', px - 1, py + 4, T + 2, 4);
  const tw = Math.floor(clock * 3) % 3;
  box(ctx, '#c8b8ff', px, py + 2, 3, 3); box(ctx, '#9ff0c8', px + 4, py + 1, 2, 4); box(ctx, '#ffd040', px + 8, py + 2, 3, 3);
  box(ctx, '#fff6c2', px + 1 + tw * 4, py - 1, 1, 1);
}

/** A faint glint over a secret stash a hero is near (closer: brighter). */
export function drawGlint(ctx: Ctx, px: number, py: number, clock: number, near: number) {
  const tw = Math.floor(clock * 5) % 4;
  ctx.globalAlpha = Math.max(0.25, Math.min(1, 1.4 - near * 0.3));
  box(ctx, '#fff6c2', px - (tw === 0 ? 3 : 1), py, tw === 0 ? 6 : 2, 1);
  box(ctx, '#fff6c2', px, py - (tw === 2 ? 3 : 1), 1, tw === 2 ? 6 : 2);
  ctx.globalAlpha = 1;
}
