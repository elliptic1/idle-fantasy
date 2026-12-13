// GB-137: the campfire rest's pixel art. A ring of stones round crossed logs with a flickering
// fire, its glow on the ground, rising sparks, pitched tents, the heroes sitting round it (the
// four-direction, gear-aware walker) and one marshmallow on a stick, toasting. Sprite units with the
// fire's foot at the origin; world.ts scales them by the hero scale. Pre-rendered pieces are cached
// per raster, so a frame is a handful of drawImage calls (phone: 60 fps).

import { gearType, type Game } from './economy';
import { heroDress, heroKit, item, walker } from './art';
import { isPromoted } from './jobs/state';
import { BARK, Pix, rampHex, resOf, blitAt, sprite, type Sprite } from './pix';
import { SEATS, TENTS, tentCount, toastColor, type CampHero, type CampScene } from './camp-scene';

type Ctx = CanvasRenderingContext2D;
const cache = new Map<string, Sprite>();
const once = (key: string, make: () => Sprite) => { let s = cache.get(key); if (!s) { s = make(); cache.set(key, s); } return s; };

/** Stones and logs (no flame), at raster k. */
function hearth(k: number): Sprite {
  return once(`hearth${k}`, () => {
    const b = new Pix(34 * k, 12 * k, 17 * k, 8 * k, k);
    const stone = b.mat(rampHex('#2c3038', '#525864', '#848c94', '#bcc4c4'));
    const wood = b.mat(BARK);
    const ember = b.mat(rampHex('#5a1c10', '#a8341c', '#e8701c', '#ffc860'));
    b.ell(0, 0.5, 9, 2.6, ember, { rim: false });
    b.limb(-8, 1.5, 7, -2, 1.7, wood);
    b.limb(-7, -2, 8, 1.8, 1.7, wood);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (i / 8);   // the front half of the ring; the back half hides behind the fire
      b.ell(Math.cos(a) * 12, 0.5 + Math.sin(a) * 3.2, 2.4, 1.8, stone);
    }
    b.ell(-12.5, -1, 2.2, 1.6, stone); b.ell(12.5, -1, 2.2, 1.6, stone);
    return sprite(b);
  });
}
/** The back stones (drawn before the flame). */
function hearthBack(k: number): Sprite {
  return once(`hearthB${k}`, () => {
    const b = new Pix(30 * k, 8 * k, 15 * k, 6 * k, k);
    const stone = b.mat(rampHex('#24282e', '#454a54', '#6c747c', '#9ca4a8'));
    for (let i = 1; i < 6; i++) { const a = -Math.PI * (i / 6); b.ell(Math.cos(a) * 11, -0.5 + Math.sin(a) * 2.6, 2.2, 1.6, stone); }
    return sprite(b);
  });
}
/** Flame frame f (0-5) at raster k: tongues that lick up and sway. */
function flame(f: number, k: number): Sprite {
  return once(`flame${f}|${k}`, () => {
    const b = new Pix(20 * k, 24 * k, 10 * k, 22 * k, k);
    const fire = b.mat(rampHex('#a8200c', '#e8501c', '#ffa83c', '#fff4b0'));
    const core = b.mat(rampHex('#e8701c', '#ffb43c', '#ffe47c', '#ffffff'));
    const w = [0, 1, 0.5, -0.5, -1, 0][f], h = [0, 1.5, 3, 1, -0.5, 2][f];
    b.poly([-7, 0, -6 + w, -8 - h * 0.3, -4, -5, -1.5 - w, -15 - h, 0.5, -7, 3 + w, -12 + h * 0.4, 4.5, -5, 6 - w * 0.5, -8 + h * 0.2, 7, 0], fire,
      (x, y) => 0.25 - y * 0.05 - Math.abs(x) * 0.04, { rim: false });
    b.poly([-4, 0, -2 + w, -8 - h * 0.4, 0, -4.5, 1.5 - w, -9 + h * 0.3, 4, 0], core, (_x, y) => 0.5 - y * 0.06, { rim: false });
    return { c: b.canvas(), ox: b.ox, oy: b.oy };
  });
}

/** Warm light pooled on the ground round the fire (and a soft dusk at the screen edges), under everything. */
export function drawFireGlow(ctx: Ctx, clock: number, alpha: number) {
  const flick = 1 + Math.sin(clock * 9.1) * 0.04 + Math.sin(clock * 23.7) * 0.03;
  ctx.save();
  ctx.scale(1, 0.36);
  const r = 46 * flick;
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
  g.addColorStop(0, `rgba(255,190,90,${0.55 * alpha})`);
  g.addColorStop(0.45, `rgba(255,140,50,${0.22 * alpha})`);
  g.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

/** The fire itself: back stones, flame, front stones and logs, sparks. */
export function drawCampfire(ctx: Ctx, clock: number) {
  ctx.save();
  ctx.scale(FIRE, FIRE);   // a campfire, not a bonfire: the flame tops out at a sitting hero's chest
  const k = Math.max(1, resOf(ctx));
  blitAt(ctx, hearthBack(k), k);
  const f = Math.floor(clock * 10) % 6;
  // a soft halo behind the flame
  ctx.globalAlpha = 0.13 + Math.sin(clock * 11) * 0.03;
  ctx.fillStyle = '#ffb04a';
  ctx.beginPath(); ctx.ellipse(0, -6, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save(); ctx.translate(0, -1); blitAt(ctx, flame(f, k), k); ctx.restore();
  blitAt(ctx, hearth(k), k);
  // sparks: a few motes drifting up, each on its own loop
  for (let i = 0; i < 5; i++) {
    const u = (clock * (0.55 + i * 0.09) + i * 0.37) % 1;
    const x = Math.round((Math.sin(i * 2.1 + u * 5) * 3 + (i - 2) * 1.2) * 2) / 2, y = -9 - u * 22;
    ctx.globalAlpha = 1 - u;
    ctx.fillStyle = u < 0.4 ? '#fff0a0' : u < 0.75 ? '#ffa040' : '#e05020';
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
/** The fire is drawn at this size (its sprites are built a little large for detail). */
export const FIRE = 0.7;

const TENT_COLS = [
  ['#5c3a28', '#8a5a3a', '#b88456', '#e0b07a'],   // tan canvas
  ['#2a3c52', '#3e5a7a', '#5c80a4', '#8eb0cc'],   // blue
  ['#4a2a2a', '#7a3a34', '#a85a48', '#d08a6c'],   // red
  ['#33402a', '#4f6238', '#70884e', '#9cb070'],   // green
];
/** A pitched A-frame tent (variant v), its door flap open toward the fire (`side` -1: door on the left). */
export function drawTent(ctx: Ctx, v: number, side: number) {
  const k = Math.max(1, resOf(ctx));
  const s = once(`tent${v % 4}|${side}|${k}`, () => {
    const b = new Pix(32 * k, 22 * k, 16 * k, 20 * k, k);
    const cloth = b.mat(rampHex(...TENT_COLS[v % 4]));
    const dark = b.mat(rampHex('#120c10', '#24181c', '#3a2a2a', '#4e3a34'));
    const pole = b.mat(BARK);
    b.poly([-13, 0, 0, -16, 13, 0], cloth, (x, y) => 0.55 + x * 0.012 * side - y * 0.01);
    b.poly([-12, 0, -13, -1.5, 0, -16, -1, -14], cloth, 0.3);   // shaded slope
    const dx = side * 2;
    b.poly([dx - 4, 0, dx, -10, dx + 4, 0], dark, 0.3, { rim: false });
    b.poly([dx, -10, dx + side * 4, 0, dx + side * 6.5, 0], cloth, 0.75);   // the flap tied back
    b.limb(0, -16, 0, -18.5, 0.6, pole);
    b.limb(-14.5, 0.5, -12.5, -1, 0.4, pole); b.limb(14.5, 0.5, 12.5, -1, 0.4, pole);
    return sprite(b);
  });
  blitAt(ctx, s, k);
}

/**
 * Hero i in the scene at the current origin (its feet): walking in or out with its kit, or sat by
 * the fire with its weapon laid down beside it (the shield leant against it).
 */
export function drawCampHero(ctx: Ctx, g: Game, i: number, h: CampHero, clock: number) {
  const adult = isPromoted(g, i), dress = heroDress(g, i), job = g.heroes[i].job;
  ctx.fillStyle = '#00000038'; ctx.fillRect(-6, -1, 12, 3);
  if (!h.seated) {
    walker(ctx, job, h.face, h.walk, { ...heroKit(g, i), dress, adult, clock, ...(h.walk === null ? { pose: h.pose } : {}) });
    return;
  }
  // the weapon (or bow / harp) laid on the ground behind the hero, off its fire side
  const side = h.face === 'right' ? -1 : h.face === 'left' ? 1 : i < 2 ? -1 : 1;
  const kit = heroKit(g, i);
  const lay = kit.gear ?? (kit.prop ? null : item(g, i * 3, g.gear[i * 3], false));
  if (lay) {
    ctx.save();
    ctx.translate(side * 7, -1.5);
    ctx.rotate(side > 0 ? Math.PI * 0.25 + 0.15 : -Math.PI * 0.75 - 0.15);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lay, -4, -12, 14, 14);
    ctx.restore();
  }
  if (kit.shield && gearType(g, i * 3 + 1) === 'shield') {
    ctx.save(); ctx.translate(side * 9.5, -5); ctx.scale(0.7, 1);
    ctx.drawImage(kit.shield, -5, -5, 10, 10);
    ctx.restore();
  }
  walker(ctx, job, h.face, null, { dress, adult, clock, pose: h.pose });
}

/**
 * The marshmallow stick, in fire coordinates: from the holder's hands (hx, hy) out over the edge
 * of the flames, the marshmallow at its tip in its toasting colour.
 */
export function drawMarshmallow(ctx: Ctx, hx: number, hy: number, toast: number, clock: number) {
  const tx = hx > 0 ? 4 : -4, ty = -7 + Math.sin(clock * 1.7) * 0.5;   // just at the flame's edge
  ctx.strokeStyle = '#6a4630'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
  ctx.strokeStyle = '#9a6e48'; ctx.lineWidth = 0.35;
  ctx.beginPath(); ctx.moveTo(hx, hy - 0.3); ctx.lineTo(tx, ty - 0.3); ctx.stroke();
  const mx = Math.round(tx * 2) / 2 - 1, my = Math.round(ty * 2) / 2 - 1;
  ctx.fillStyle = '#2a2026'; ctx.fillRect(mx - 0.5, my - 0.5, 3, 3);
  ctx.fillStyle = toastColor(toast); ctx.fillRect(mx, my, 2, 2);
  ctx.fillStyle = toast < 3 ? '#ffffff' : '#f0c878'; ctx.fillRect(mx, my, 1, 0.5);
  if (toast > 4.5) { ctx.fillStyle = '#5a3018'; ctx.fillRect(mx + 1.5, my + 1.5, 0.5, 0.5); }
}

/** A layer of the scene: `y` (fire units, + toward the camera) orders it among the map's objects. */
export interface CampLayer { y: number; x: number; draw: () => void }
/**
 * Everything in the scene as layers in fire coordinates (sprite units from the fire's foot).
 * `from(i)`: hero i's formation spot in the same units (where it walks in from and back to).
 * The caller translates to the fire and scales by the hero scale before each draw().
 */
export function campLayers(ctx: Ctx, g: Game, sc: CampScene, clock: number, from: (i: number) => { x: number; y: number }): CampLayer[] {
  const out: CampLayer[] = [];
  const a = sc.k;
  out.push({ y: -60, x: 0, draw: () => drawFireGlow(ctx, clock, a) });
  const n = tentCount(g.heroes.length);
  for (let t = 0; t < n; t++) {
    const p = TENTS[t];
    out.push({ y: p.y, x: p.x, draw: () => { ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = a; drawTent(ctx, (sc.seed + t) % 4, p.x < 0 ? 1 : -1); ctx.restore(); } });
  }
  out.push({ y: 0, x: 0, draw: () => drawCampfire(ctx, clock) });
  for (let i = 0; i < 4; i++) {
    const f = from(i), seat = SEATS[i];
    const h = sc.hero(i, seat.x - f.x, seat.y - f.y);
    const x = f.x + (seat.x - f.x) * h.at, y = f.y + (seat.y - f.y) * h.at;
    out.push({ y, x, draw: () => { ctx.save(); ctx.translate(Math.round(x * 2) / 2, Math.round(y * 2) / 2); drawCampHero(ctx, g, i, h, clock); ctx.restore(); } });
    if (h.holder) {
      // hands out in front, toward the fire
      const hx = x + (seat.face === 'right' ? 6 : seat.face === 'left' ? -6 : seat.x < 0 ? 3 : -3), hy = y - 9;
      out.push({ y: Math.max(y, 0) + 0.5, x, draw: () => drawMarshmallow(ctx, hx, hy, sc.toast(i), clock) });
    }
  }
  return out;
}
