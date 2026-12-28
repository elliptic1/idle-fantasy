// 16-bit style pixel art for Idle Fantasy. Everything is original and procedural:
// sprites are composed from lit primitives on a small grid (4-shade ramps, Bayer
// dithering, selective dark outlines), rendered once to offscreen canvases and cached.
import { DYES, dyeOf } from './gems';
import { localCalendar } from './quests/calendar';
import { generate } from './sprite-forge.js';
import { gearLevel, gearType, jobs, type Game, type Row } from './economy';
import { JOBS, jobOf } from './jobs/data';
import { BIOMES } from './palettes';
import type { Context, RGB } from './pix';
import { gearInlay, paintGearInlay } from './gear-inlay';
import { buildGearHD, type GearKey } from './gear-hd';
import { heroLook } from './outfit';
import { POSE, buildHeroHD, hdFarGrip, hdGrip, hdHandAt, hdOffGrip, hdHand, hdOffHand, hdPose, legacyPose, yawOf, type Dress, type View } from './hero-hd';
import type { Facing } from './walk-facing';
import { drawLantern, drawStaffLight, lightKindOf, lightsOut, type LightKind } from './lights';
import { bulkOf } from './foe-group';
import { drawTraits, TRAIT_HEADROOM } from './monsters/traits';
import { bodyOf, type Body, type BodyMats } from './monsters/bodies';
import type { Trait } from './monsters/species';
import { FRONTAL, lift, looksFrontal, monsterTurn, paintTurned, Recorder, TURN_STEPS, type Op } from './monsters/turned';
export { POSE } from './hero-hd';
export { resOf } from './pix';
import { blitAt, hexRgb, resOf, BARK, BONE, CRIMSON, EYES, GOLD, LEATHER, METAL, Pix, SKIN, type Sprite, WHITE, blit, clamp, ramp, rampFrom, rampHex, remember, rgbHsl, rng, sprite, toward } from './pix';

export const ink = '#1c1830';

export function box(ctx: Context, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}


// ---------------------------------------------------------------- gear icon

const itemCache = new Map<string, HTMLCanvasElement>();
const temper = ['#efad52', '#75d6cc', '#c5a6fe', '#f38696', '#aed777'];

export function item(g: Game, i: number, row: Row = g.gear[i], detail = true) {
  const type = gearType(g, i);
  const key = [g.seed, i, type, row.level, row.tier, detail].join('|');
  return remember(itemCache, key, 144, () => {
    const result = generate(`${g.seed}:${i}`, type, gearLevel(row), row.tier);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d')!;
    const inlay = i % 3 < 2 ? gearInlay(row.level) : undefined;
    const pixels = inlay ? result.pixels.slice() : result.pixels;
    if (inlay) paintGearInlay(pixels, result.kind, 24, i % 3 === 0, inlay);
    ctx.putImageData(new ImageData(pixels, 24, 24), 0, 0);
    itemInfo.set(canvas, { seed: `${g.seed}:${i}`, type, level: gearLevel(row), tier: row.tier, inlay });
    if (detail && row.level > 0) {
      const mark = temper[row.level % temper.length];
      const pips = 1 + row.level % 5;
      box(ctx, '#1c1830', 0, 23 - pips * 2, 3, pips * 2 + 1);
      for (let p = 0; p < pips; p++) box(ctx, mark, 1, 22 - p * 2, 1, 1);
      if (row.tier > 1) {
        box(ctx, '#1c1830', 19, 1, 4, 4);
        box(ctx, '#ffe4a1', 20, 2, 2, 2);
        box(ctx, '#ffffff', 20, 2, 1, 1);
      }
    }
    return canvas;
  });
}

/** Which forge item each icon canvas shows, so an icon can be swapped for its hi-res raster. */
const itemInfo = new WeakMap<HTMLCanvasElement, GearKey>();
const gearHdCache = new Map<string, HTMLCanvasElement>();

/**
 * The hand-held piece (weapon / shield) of gear row i re-rasterized from the forge's design at
 * `res` backing pixels per unit for a slot `units` wide (16 for the hand slot): a 32 px canvas on
 * the map, 48 px on the battle stage, so it draws 1:1 like the hero. res < 2: the 24 px icon.
 */
export function itemHD(g: Game, i: number, res: number, units = 16): HTMLCanvasElement {
  const row = g.gear[i];
  if (res < 2) return item(g, i, row, false);
  const key: GearKey = { seed: `${g.seed}:${i}`, type: gearType(g, i), level: gearLevel(row), tier: row.tier, inlay: i % 3 < 2 ? gearInlay(row.level) : undefined };
  return gearRaster(key, res, units) ?? item(g, i, row, false);
}

/** Hi-res raster of an icon made by item() (any other canvas comes back unchanged). */
export function gearHD(icon: HTMLCanvasElement, res: number, units = 16): HTMLCanvasElement {
  const info = res >= 2 ? itemInfo.get(icon) : undefined;
  return info ? gearRaster(info, res, units) ?? icon : icon;
}

function gearRaster(key: GearKey, res: number, units: number) {
  const size = Math.round(units * res);
  const id = `${key.seed}|${key.type}|${key.level}|${key.tier}|${key.inlay ?? ''}|${size}`;
  const hit = gearHdCache.get(id);
  if (hit) return hit;
  const c = buildGearHD(key, size);
  if (!c) return null;
  if (gearHdCache.size >= 96) gearHdCache.delete(gearHdCache.keys().next().value!);
  gearHdCache.set(id, c);
  return c;
}

// ---------------------------------------------------------------- party avatar

const heroCache = new Map<string, Sprite>();
interface Pose { bob: number; liftL: number; liftR: number; armL: number; armR: number; up: boolean; hand: [number, number] }

function pose(p: number): Pose {
  if (p === 4) return { bob: 0, liftL: 0, liftR: 0, armL: 0, armR: 0, up: true, hand: [5, -21] };
  if (p === 5) return { bob: -1, liftL: 0, liftR: 1, armL: 1, armR: -4, up: false, hand: [5, -13] };
  const bob = [0, 1, 0, 1][p];
  const swing = [1, 0, -1, 0][p];
  return { bob, liftL: [2, 1, 0, 0][p], liftR: [0, 0, 2, 1][p], armL: swing, armR: -swing, up: false, hand: [5, -8 + bob - swing] };
}

/**
 * What a hero wears, derived from the sprite forge so it changes with every armour and
 * trinket level and never runs out of looks:
 * - metal / trim: the armour slot's generated palette (its metal and fittings) at this level;
 * - rank: tier - 1 + level / 25 (uncapped), which grows pauldrons, trim bands and a tabard;
 * - motif: a chest emblem picked per level (none, stripe, chevron, cross, studs);
 * - cloak: the trinket slot's generated cloak (Warrior and Rogue), its cloth, lining and length.
 * Nothing here is saved: it is recomputed from the gear rows (level and tier), so old saves
 * simply show the new looks.
 */
export type { Dress } from './hero-hd';
const PLAIN: Dress = { key: 'plain', metal: METAL, trim: LEATHER, rank: 0, motif: 0, cloak: null };
const CLOAK_LEN: Record<string, number> = { short: 5, half: 8, long: 10, mantle: 9 };

function strHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const dressCache = new Map<string, Dress>();
export function heroDress(g: Game, h: number, now = Date.now()): Dress {
  const d = outfitDress(g, h);
  return isChristmas(now) ? remember(santaCache, d.key, 64, () => ({ ...d, key: `${d.key}|santa`, santa: true })) : d;
}
/** December 25 by the device's own calendar: the whole party wears Santa hats (Todd 2026-12-24). */
export function isChristmas(ms: number) {
  const { m, d } = localCalendar(ms);
  return m === 11 && d === 25;
}
const santaCache = new Map<string, Dress>();
function outfitDress(g: Game, h: number): Dress {
  const gear = gearDress(g, h);
  const base = GIRLS[h] ? remember(girlCache, gear.key, 64, () => ({ ...gear, key: `${gear.key}|girl`, girl: true })) : gear;
  // Purple Gems dye (t378u): same armour, the outfit in the chosen colours.
  const d = dyeOf(g, h), dye = d === null ? undefined : DYES[d];
  if (!dye) return base;
  return remember(dyedCache, `${base.key}|dye${d}`, 64, () => ({ ...base, key: `${base.key}|dye${d}`, dye: { main: dye.main, accent: dye.accent } }));
}
/** Which heroes are girls (economy.ts heroNames): Mira and Iona. Eyelashes and long hair in every job. */
export const GIRLS = [true, false, false, true];
const girlCache = new Map<string, Dress>();
const dyedCache = new Map<string, Dress>();
function gearDress(g: Game, h: number): Dress {
  const ai = h * 3 + 1, ti = h * 3 + 2;
  const arow = g.gear[ai], trow = g.gear[ti];
  if (!arow || !trow) return PLAIN;
  const aType = gearType(g, ai), tType = gearType(g, ti);
  const id = [g.seed, h, aType, arow.level, arow.tier, tType, trow.level, trow.tier].join('|');
  return remember(dressCache, id, 64, () => {
    const lvl = gearLevel(arow);
    const a = generate(`${g.seed}:${ai}`, aType, lvl, arow.tier);
    const rank = Math.max(0, arow.tier - 1 + Math.floor(lvl / 25));
    const motif = rank >= 1 ? strHash(`${g.seed}|${ai}|${lvl}|motif`) % 5 : 0;
    let cloak: Dress['cloak'] = null, ck = '';
    if (tType === 'cloak') {
      const c = generate(`${g.seed}:${ti}`, 'cloak', gearLevel(trow), trow.tier);
      const parts = (c.parts ?? {}) as { style?: string; pattern?: string };
      const style = parts.style ?? 'half';
      cloak = {
        body: rampHex(...c.palette.cloth), lining: rampHex(...c.palette.fit),
        len: CLOAK_LEN[style] ?? 8, wide: style === 'mantle',
        hem: parts.pattern === 'hem' || parts.pattern === 'zigzag' || parts.pattern === 'runes',
        stripe: parts.pattern === 'stripe' || parts.pattern === 'diamonds',
      };
      ck = [...c.palette.cloth, ...c.palette.fit, style, cloak.hem, cloak.stripe].join('');
    }
    const style = (a.parts as { style?: string; shape?: string } | undefined)?.style ?? '';
    // Body armour is worn as its icon shows it. A starting jerkin (padded) is everyday clothes (outfit.ts).
    const suit = a.suit && a.suit.style !== 'padded' ? a.suit : null;
    const armor: Dress['armor'] = suit ? { style: suit.style as 'chain' | 'scale' | 'plate', pads: rampHex(...suit.pads), gem: suit.jewelled ? rampHex(...suit.gem) : null, spikes: suit.spikes } : null;
    const metal = suit ? suit.body : a.palette.metal;
    const armorInlay = aType === 'shield' ? undefined : gearInlay(arow.level);
    const key = [armorInlay, ...metal, ...a.palette.fit, Math.min(rank, 6), motif, ck, style, 't' + arow.tier, ...(suit ? [...suit.pads, ...suit.gem] : [])].join('');
    return { key, tier: arow.tier, metal: rampHex(...metal), trim: rampHex(...a.palette.fit), rank, motif, cloak, armor, armorInlay, style: aType === 'armor' ? style : '' };
  });
}

/** The generated cloak's hem (half-width, bottom y in hero-local px) for pose 0, or null. */
const hemCache = new WeakMap<Dress, { w: number; bot: number; color: string; lining: string }>();
export function cloakHem(dress: Dress, job: number): null | { w: number; bot: number; color: string; lining: string } {
  const cl = heroLook(job, dress).cloak;   // GB-134: no cloak until the outfit earns it
  if (!cl || (job !== 0 && job !== 2)) return null;
  const hit = hemCache.get(dress);
  if (hit) return hit;
  const w = cl.wide ? 6 : job === 2 ? 4 : 5, bot = Math.min(-2, -14 + cl.len + (job === 2 ? 0 : 1));
  const css = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const v = { w, bot, color: css(cl.body[1]), lining: css(cl.lining[2]) };
  hemCache.set(dress, v);
  return v;
}

function buildHero(job: number, p: number, dress: Dress = PLAIN): Sprite {
  const look = Math.min(dress.rank, 6);
  const b = new Pix(24, 32, 12, 30);
  const P = pose(p);
  const main = b.mat(rampFrom(jobs[job].color));
  const deep = b.mat(rampFrom(jobs[job].color, -0.14));
  const skin = b.mat(SKIN);
  const metal = b.mat(dress.metal);
  const trim = b.mat(look >= 1 ? dress.trim : LEATHER);
  const leather = b.mat(LEATHER);
  const gold = b.mat(GOLD);
  const hair = b.mat([rampHex('#5c1c14', '#a8401c', '#e07030', '#ffb060'), rampHex('#4a3420', '#8a6034', '#c09450', '#ecc880'), rampHex('#1e1626', '#3a2838', '#5c3c4c', '#86606c'), rampHex('#3c3460', '#6c6094', '#9c90c0', '#d0c8ec')][job]);
  const accent = b.mat([CRIMSON, CRIMSON, rampHex('#0c4848', '#188078', '#38b4a0', '#90e8cc'), GOLD][job]);
  const y = P.bob;
  const robe = job === 3;
  const legMat = job === 1 ? metal : leather;
  // Cloaks and robes flare back on the swing (pose 5) and lift on a cast (pose 4).
  const sway = p === 5 ? -2 : p === 4 ? 1 : [0, 1, 0, -1][p % 4];

  // legs
  if (!robe) {
    for (const [x, lift] of [[-4, P.liftL], [1, P.liftR]] as const) {
      b.cyl(x, -7 + y, 3, 7 - y - lift, legMat);
      b.cyl(x, -2 - lift, 3, 2, job === 1 ? metal : leather, { bias: -0.15 });
      if (lift > 0) b.rect(x, -1 - lift, 3, 1, leather, 1);
    }
  } else {
    b.cyl(-4, -2 - P.liftL, 3, 2, leather);
    b.cyl(1, -2 - P.liftR, 3, 2, leather);
  }

  // arms (behind torso when swinging back)
  const armMat = job === 1 ? metal : job === 3 ? main : skin;
  const drawArm = (x: number, top: number, len: number) => {
    b.cyl(x, top, 2, len, armMat);
    b.rect(x, top + len, 2, 1, job === 1 ? metal : skin, 2);
    if (job === 0) b.rect(x, top + len - 2, 2, 1, metal, 3);
  };
  if (P.up) {
    drawArm(-6, -20, 6);
    drawArm(4, -20, 6);
  }

  // torso
  if (robe) {
    b.poly([-4, -14 + y, 4, -14 + y, 6 + sway * 0.5, -1, -6 + sway * 0.5, -1], main, (px, py) => 0.5 - px * 0.08 - (py + 14) * 0.012);
    b.rect(-6, -2, 12, 1, gold, 2);
    b.line(-1, -13 + y, -1, -3, deep, 2);
  } else {
    b.cyl(-4, -14 + y, 8, 8, job === 2 ? leather : main);
    b.rect(-4, -8 + y, 8, 1, look >= 1 ? trim : leather, 1);
    b.dot(-1, -8 + y, gold, 3, 1);
  }
  if (robe && look >= 1) b.rect(-6, -3, 12, 1, trim, 3);

  if (!P.up) {
    drawArm(-6, -13 + y + P.armL, 5);
    drawArm(4, -13 + y + P.armR, 5 + (p === 5 ? 0 : 0));
  }

  // job silhouettes
  // chest emblem in the armour's trim, picked per level (under any cloak)
  if (look >= 1 && job !== 2) {
    const top = -13 + y, mid = robe ? -9 + y : -11 + y;
    if (dress.motif === 1) b.rect(-1, top, 2, robe ? 9 : 5, trim, 2);
    else if (dress.motif === 2) { b.line(-3, mid - 1, 0, mid + 1, trim, 2); b.line(0, mid + 1, 3, mid - 1, trim, 2); }
    else if (dress.motif === 3) { b.rect(-1, mid - 2, 2, 5, trim, 2); b.rect(-3, mid - 1, 6, 1, trim, 2); }
    else if (dress.motif === 4) { b.dot(-2, mid, trim, 3, 1); b.dot(1, mid, trim, 3, 1); b.dot(-2, mid + 2, trim, 3, 1); b.dot(1, mid + 2, trim, 3, 1); }
  }

  // generated cloak (trinket slot): cloth, lining collar, length and trim from the forge
  const cl = dress.cloak;
  if (cl && (job === 0 || job === 2)) {
    const body = b.mat(cl.body), lining = b.mat(cl.lining);
    const w = cl.wide ? 6 : job === 2 ? 4 : 5, bot = Math.min(-2, -14 + y + cl.len + (job === 2 ? 0 : 1));
    b.poly([-4, -14 + y, 4, -14 + y, w + sway, bot, -w + sway, bot], body, (px, py) => 0.62 - px * 0.07 - (py + 14) * 0.02);
    b.line(-1 + sway * 0.5, -12 + y, -1 + sway, bot - 1, body, 0);
    if (cl.stripe) b.line(sway * 0.5, -12 + y, sway, bot - 1, lining, 2);
    b.rect(-w + sway, bot - 1, w * 2, 1, cl.hem ? lining : body, cl.hem ? 2 : 0);
    b.rect(-4, -14 + y, 8, 1, lining, 2);
  }

  if (job === 0) {
    // Warrior: flowing cape (the generated cloak, or the job colour without one), pauldrons, swept-up hair
    if (!cl) {
      b.poly([-4, -14 + y, 4, -14 + y, 5 + sway, -4, -5 + sway, -4], main, (px, py) => 0.62 - px * 0.07 - (py + 14) * 0.02);
      b.line(-1 + sway * 0.5, -12 + y, -1 + sway, -5, deep, 1);
      b.rect(-5 + sway, -5, 10, 1, accent, 1);
    }
    b.ell(-4.5, -13.5 + y, 2.2, 1.8, metal);
    b.ell(4.5, -13.5 + y, 2.2, 1.8, metal);
  } else if (job === 1) {
    b.cyl(-4, -14 + y, 8, 6, main);
    b.rect(-1, -14 + y, 2, 6, gold, 2);
    b.ell(-4.5, -13 + y, 2.6, 2.2, metal);
    b.ell(4.5, -13 + y, 2.6, 2.2, metal);
  } else if (job === 2) {
    b.ell(0, -12.5 + y, 5.5, 2.5, main);
    b.poly([-2, -13 + y, 2, -13 + y, 0, -9 + y], main, 0.3);
    // scarf tail streaming
    b.line(2, -14 + y, 5, -13 + y + sway, accent, 2, 1);
    b.line(5, -13 + y + sway, 8, -12 + y - sway, accent, 2, 1);
  }

  // armour upgrades: bigger pauldrons, trim, and a plume / mantle at the top tiers
  if (look >= 2) {
    const r = job === 3 ? 1.8 : 2.8;
    b.ell(-4.8, -13.6 + y, r, r * 0.8, metal);
    b.ell(4.8, -13.6 + y, r, r * 0.8, metal);
    if (look >= 3) { b.rect(-6, -12 + y, 2, 1, trim, 3); b.rect(4, -12 + y, 2, 1, trim, 3); }
  }
  if (job === 2 && look >= 1) { b.rect(-6, -10 + y + P.armL, 2, 2, metal, 2); b.rect(4, -10 + y + P.armR, 2, 2, metal, 2); }
  if (job === 0 && look >= 1) { b.rect(-4, -7 + y, 3, 2, metal, 2); b.rect(1, -7 + y, 3, 2, metal, 2); }
  if (look >= 4 && job !== 3 && !cl) b.poly([-3, -14 + y, 3, -14 + y, 4 + sway, -3, -4 + sway, -3], trim, (px, py) => 0.55 - px * 0.06 - (py + 14) * 0.02, { rim: false });

  // head (back view)
  const hy = -18 + y;
  b.rect(-1, hy + 3, 2, 1, skin, 1);
  if (dress.girl && job !== 2) b.poly([-4, hy, 4, hy, 4 + sway * 0.5, hy + 8, -4 + sway * 0.5, hy + 8], hair, (px) => 0.5 - px * 0.06);   // long hair
  if (job === 1) {
    b.ell(0, hy, 4.4, 4.2, metal);
    b.rect(-4, hy + 1, 8, 1, metal, 1);
    b.cyl(-1, hy - 6, 2, 6, look >= 4 ? trim : accent);
    b.line(1, hy - 5, 3, hy - 3, accent, 2);
    if (look >= 3) b.rect(-4, hy - 1, 8, 1, trim, 3);
  } else if (job === 2) {
    b.dot(-4, hy + 0.5, skin, 2, 1);
    b.ell(0, hy, 4.6, 4.4, main);
    b.ell(0, hy - 1, 3.4, 3, main, { rim: false, bias: 0.2 });
    b.line(0, hy - 3, 0, hy + 3, deep, 1);
    b.line(-3, hy + 3, 3, hy + 3, deep, 2);
  } else if (job === 3) {
    b.cyl(-3, hy - 1, 6, 4, hair, { bias: -0.2 });
    b.ell(0, hy - 1.5, 6.5, 1.8, deep);
    b.poly([-3.5, hy - 2, 3.5, hy - 2, 2, hy - 7, 4 + sway * 0.5, hy - 10, 0, hy - 7.5], main, (px, py) => 0.55 - px * 0.1 - (py - hy) * -0.01);
    b.rect(-3, hy - 3, 6, 1, gold, 2);
  } else {
    b.dot(-5, hy, skin, 2, 1);
    b.dot(4, hy, skin, 2, 1);
    b.ell(0, hy, 4, 4, hair);
    b.ell(-2.5, hy - 3, 2, 1.8, hair, { rim: false, bias: 0.15 });
    b.ell(1.5, hy - 3.5, 2.2, 2, hair, { rim: false, bias: 0.05 });
    b.poly([-1, hy - 4, 1, hy - 7, 2, hy - 4], hair, 0.6);
    b.line(-4, hy + 1, -6, hy + 3, accent, 2);
    b.rect(-4, hy + 1, 8, 1, look >= 3 ? trim : accent, 2);
  }
  if (dress.armorInlay) b.rect(-1, -10 + y, 3, 2, b.mat(rampFrom(dress.armorInlay)), 3);
  return sprite(b);
}

// [jobs] Jobs 4+ are built from their look spec (jobs/data.ts): body, headgear, cape/scarf,
// pauldrons and sash over the same lit-pixel renderer and poses as the 1.0 heroes (back view).
/** Extra height (px) of a grown-up (class-changed) hero: longer legs and torso, same head. */
export const ADULT_LIFT = 3;

function buildJobHero(job: number, p: number, dress: Dress = PLAIN, adult = false): Sprite {
  const O = heroLook(job, dress), L = O.look;   // GB-134: the outfit the equipped gear earns
  const look = Math.min(dress.rank, 6);
  const A = adult ? ADULT_LIFT : 0;
  const b = new Pix(24, 32 + A + 2, 12, 30 + A + 2);
  const P = pose(p);
  const main = b.mat(rampFrom(dress.dye?.main ?? L.main));
  const deep = b.mat(rampFrom(dress.dye?.main ?? L.main, -0.14));
  const acc = b.mat(rampFrom(dress.dye?.accent ?? L.accent));
  const hair = b.mat(rampFrom(L.hair));
  const trimC = b.mat(look >= 3 ? dress.trim : rampFrom(L.trim));
  const skin = b.mat(SKIN);
  const metal = b.mat(dress.metal);
  const leather = b.mat(LEATHER);
  const gold = b.mat(GOLD);
  const y = P.bob - A;   // grown-ups: everything above the feet sits higher
  const robe = L.body === 'robe';
  const heavy = L.body === 'heavy';
  const sway = [0, 1, 0, -1][p % 4] * (p < 4 ? 1 : 0);

  if (L.cape && !P.up) b.poly([-4, -14 + y, 4, -14 + y, 5 + sway, -3, -5 + sway, -3], O.robeCape ? deep : acc, (px, py) => 0.6 - px * 0.07 - (py + 14) * 0.02);
  // legs
  if (!robe) {
    const legMat = heavy ? metal : L.body === 'gi' ? main : leather;
    for (const [x, lift] of [[-4, P.liftL], [1, P.liftR]] as const) {
      b.cyl(x, -7 + y, 3, 7 - y - lift, legMat);
      b.cyl(x, -2 - lift, 3, 2, heavy ? metal : leather, { bias: -0.15 });
    }
  } else {
    b.cyl(-4, -2 - P.liftL, 3, 2, leather);
    b.cyl(1, -2 - P.liftR, 3, 2, leather);
  }
  const armMat = heavy ? metal : robe ? main : L.body === 'gi' ? skin : main;
  const drawArm = (x: number, top: number, len: number) => {
    b.cyl(x, top, 2, len, armMat);
    b.rect(x, top + len, 2, 1, heavy ? metal : skin, 2);
  };
  if (P.up) { drawArm(-6, -20, 6); drawArm(4, -20, 6); }
  // torso
  if (robe) {
    b.poly([-4, -14 + y, 4, -14 + y, 6 + sway * 0.5, -1, -6 + sway * 0.5, -1], main, (px, py) => 0.5 - px * 0.08 - (py + 14) * 0.012);
    b.rect(-6, -2, 12, 1, trimC, 2);
    b.line(-1, -13 + y, -1, -3, acc, 2);
    if (look >= 1) b.rect(-6, -3, 12, 1, metal, 3);
  } else {
    b.cyl(-4, -14 + y, 8, 8, main);
    if (heavy) b.rect(-1, -14 + y, 2, 6, trimC, 2);
    b.rect(-4, -8 + y, 8, 1, L.sash ? acc : leather, 1);
    if (L.sash) b.line(2, -8 + y, 4, -4 + y + sway, acc, 2, 1);
  }
  if (L.cape && !P.up) b.rect(-5 + sway, -4, 10, 1, trimC, 1);
  if (!P.up) { drawArm(-6, -13 + y + P.armL, 5); drawArm(4, -13 + y + P.armR, 5); }
  if (L.pauldrons || look >= 2) {
    const r = robe ? 1.8 : look >= 2 ? 2.8 : 2.3;
    b.ell(-4.6, -13.5 + y, r, r * 0.8, metal);
    b.ell(4.6, -13.5 + y, r, r * 0.8, metal);
  }
  if (L.scarf) {
    b.ell(0, -12.5 + y, 5, 2.2, acc);
    b.line(2, -14 + y, 5, -13 + y + sway, acc, 2, 1);
    b.line(5, -13 + y + sway, 8, -12 + y - sway, acc, 2, 1);
  }

  // [class change] grown-up detail: mantle, collar, gold belt buckle, gloves and boot cuffs
  if (adult) {
    if (!P.up) b.poly([-5, -15 + y, 5, -15 + y, 6 + sway, -6 + y, -6 + sway, -6 + y], acc, (px, py) => 0.55 - px * 0.06 - (py + 15) * 0.02, { rim: false });
    b.rect(-4, -15 + y, 8, 1, trimC, 3);
    b.rect(-1, -8 + y, 2, 1, gold, 4);
    if (!P.up) { b.rect(-6, -8 + y + P.armL, 2, 1, trimC, 2); b.rect(4, -8 + y + P.armR, 2, 1, trimC, 2); }
    if (!robe) { b.rect(-4, -4 - P.liftL, 3, 1, trimC, 2); b.rect(1, -4 - P.liftR, 3, 1, trimC, 2); }
    else b.rect(-6, -5, 12, 1, gold, 3);
  }

  // head (back view)
  const hy = -18 + y;
  b.rect(-1, hy + 3, 2, 1, skin, 1);
  if (dress.girl && L.head !== 'hood') b.poly([-4, hy, 4, hy, 4 + sway * 0.5, hy + 8, -4 + sway * 0.5, hy + 8], hair, (px) => 0.5 - px * 0.06);   // long hair
  const hairBack = () => { b.ell(0, hy, 4, 4, hair); b.dot(-5, hy, skin, 2, 1); b.dot(4, hy, skin, 2, 1); };
  switch (L.head) {
    case 'hood':
      b.ell(0, hy, 4.6, 4.4, main);
      b.ell(0, hy - 1, 3.4, 3, main, { rim: false, bias: 0.2 });
      b.poly([-2, hy - 3, 2, hy - 3, 0, hy - 6], main, 0.5);
      b.line(-3, hy + 3, 3, hy + 3, acc, 2);
      b.line(0, hy + 3, 0, hy - 2, acc, 2);
      break;
    case 'hat':
      b.cyl(-3, hy - 1, 6, 4, hair, { bias: -0.2 });
      b.ell(0, hy - 1.5, 6.5, 1.8, deep);
      b.poly([-3.5, hy - 2, 3.5, hy - 2, 2, hy - 7, 4 + sway * 0.5, hy - 10, 0, hy - 7.5], main, 0.5);
      break;
    case 'horned':
      b.ell(0, hy, 4.4, 4.2, heavy || L.body === 'gi' ? metal : main);
      b.line(-4, hy - 1, -6, hy - 5, trimC, 3, 1);
      b.line(4, hy - 1, 6, hy - 5, trimC, 3, 1);
      b.dot(-6, hy - 6, trimC, 4, 1); b.dot(6, hy - 6, trimC, 4, 1);
      break;
    case 'plume':
      b.ell(0, hy, 4.4, 4.2, metal);
      b.cyl(-1, hy - 6, 2, 6, acc);
      break;
    case 'dragon':
      b.ell(0, hy, 4.5, 4.3, main);
      b.poly([-2, hy - 3, 2, hy - 3, 0, hy - 8], trimC, 0.6);
      b.line(-4, hy - 1, -7, hy - 3, acc, 3, 1);
      b.line(4, hy - 1, 7, hy - 3, acc, 3, 1);
      b.rect(-4, hy + 1, 8, 1, metal, 2);
      break;
    case 'bandana':
      hairBack();
      b.rect(-4, hy - 1, 8, 2, acc, 2);
      b.line(3, hy, 6, hy + 2 + sway, acc, 2, 1);
      break;
    case 'feather':
      hairBack();
      b.ell(0, hy - 2.5, 5.5, 1.6, main);
      b.ell(0, hy - 3.5, 3.4, 1.8, main);
      b.line(2, hy - 4, 6, hy - 9 - sway, acc, 3, 1);
      break;
    case 'straw':
    case 'wide':
      hairBack();
      b.ell(0, hy - 2, 7, 1.8, L.head === 'wide' ? acc : main);
      b.ell(0, hy - 3.5, 3.2, 2, L.head === 'wide' ? acc : main);
      break;
    case 'turban':
      b.ell(0, hy, 4.6, 4.4, acc);
      b.ell(0, hy - 2, 4, 2.4, acc, { bias: 0.2 });
      b.dot(0, hy - 3, trimC, 4, 1);
      break;
    case 'mask':
      b.ell(0, hy, 4.3, 4.2, main);
      b.rect(-4, hy, 8, 1, acc, 2);
      b.line(3, hy, 6, hy + 3 + sway, acc, 2, 1);
      break;
    case 'circlet':
      hairBack();
      b.ell(-2.5, hy - 3, 2, 1.8, hair, { rim: false, bias: 0.15 });
      b.rect(-4, hy - 1, 8, 1, trimC, 3);
      if (!heavy) b.line(-2, hy + 3, -3, hy + 7, hair, 2, 1);
      break;
    case 'crown':
      hairBack();
      b.rect(-4, hy - 2, 8, 1, trimC, 3);
      for (const x of [-3, 0, 3]) b.rect(x, hy - 4, 1, 2, trimC, 4);
      break;
    case 'santa': {
      const crimson = b.mat(CRIMSON), white = b.mat(WHITE);
      hairBack();
      b.poly([4, hy - 2, 3, hy - 6, 0, hy - 8, -4, hy - 7, -7 + sway * 0.5, hy - 2, -4, hy - 3], crimson, 0.55);
      b.rect(-4, hy - 3, 8, 2, white, 3);
      b.rect(-8 + sway * 0.5, hy - 2, 2, 2, white, 4);
      break;
    }
    default:
      hairBack();
  }
  if (adult && L.head !== 'santa') {
    // a crest / gem on the headgear marks the grown-up form
    b.dot(0, hy - 5, gold, 4, 1);
    b.dot(0, hy - 6, trimC, 4, 0);
  }
  if (dress.armorInlay) b.rect(-1, -10 + y, 3, 2, b.mat(rampFrom(dress.armorInlay)), 3);
  return sprite(b);
}

/**
 * [jobs] Build the body sprite for any job: 1.0 art for 0-3 once they dress as their job (GB-134:
 * outfit.ts; the caster's top-tier cloak only exists in the look specs), look specs otherwise.
 */
function buildAny(job: number, p: number, dress: Dress = PLAIN, adult = false) {
  if (adult || job >= 4 || dress.santa) return buildJobHero(job, p, dress, adult);
  const O = heroLook(job, dress);
  if (O.idJob < 0 || (O.look.cape && !jobOf(job).look.cape)) return buildJobHero(job, p, dress);
  return buildHero(job, p, O.cloak === dress.cloak ? dress : { ...dress, cloak: O.cloak });
}
const jobKey = (job: number) => job >= 4 && job < JOBS.length ? job : ((job % 4) + 4) % 4;

/** A white silhouette of a sprite, for the hit flash. */
function whiteOf(s: Sprite): Sprite {
  const c = document.createElement('canvas');
  c.width = s.c.width;
  c.height = s.c.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(s.c, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ox: s.ox, oy: s.oy };
}

/**
 * Hand position (weapon grip) for a pose: 0-3 walk frames, 4 cast, 5 attack, and the hi-res
 * poses (hero-hd.ts POSE). res: the raster the body is drawn at (resOf); 1 = the classic 1x
 * sprites, 2-3 hi-res. Left out, poses 0-5 keep their 1.0 grips.
 */
export function heroHand(p: number, adult = false, res = 0): readonly [number, number] {
  if (res >= 2 || (res === 0 && p > 5)) return hdHand(p, adult);
  const h = pose(legacyPose(p)).hand;
  return adult ? [h[0], h[1] - ADULT_LIFT] : h;   // [jobs] grown-ups hold their weapon higher
}

/**
 * Cap on cached hi-res hero frames (15 KiB each at 2x, 35 KiB at 3x): 4 heroes x ~30 poses x 2 rasters.
 * 2026-12-14: 480 (was 320): the eight facings use five views (the 3/4 ones built lazily, the first
 * time a hero shows that corner), so a party walking every way needs 240 frames at one raster instead
 * of 144, and the cache is first-in first-out. Worst case ~7 MiB at 2x.
 */
const HD_CAP = 480;
const heroHdCache = new Map<string, Sprite>();
function heroSprite(j: number, p: number, dress: Dress, adult: boolean, res: number, view: View = 'back') {
  if (view !== 'back') return remember(heroHdCache, `${j}|${p}|${dress.key}|${adult ? 1 : 0}|${res}|${view}`, HD_CAP, () => buildHeroHD(j, p, dress, adult, res, view));
  if (res < 2) {
    const lp = legacyPose(p);
    return remember(heroCache, `${j}|${lp}|${dress.key}|${adult ? 1 : 0}`, 256, () => buildAny(j, lp, dress, adult));
  }
  return remember(heroHdCache, `${j}|${p}|${dress.key}|${adult ? 1 : 0}|${res}`, HD_CAP, () => buildHeroHD(j, p, dress, adult, res));
}

/**
 * Draw just the hero body (cached per job, pose, armour look, raster and flash). Weapons,
 * shields and effects are layered on top by the caller (party.ts). The raster follows the
 * transform: one sprite pixel per backing pixel at hero scale 1 (2x) and 1.5 (3x) on the 2x world
 * canvas, the classic 1x sprites anywhere coarser.
 */
export function heroBody(ctx: Context, job: number, p: number, dress: Dress = PLAIN, flash = false, adult = false) {
  const j = jobKey(job);   // [jobs]
  const res = resOf(ctx);
  const base = heroSprite(j, p, dress, adult, res);
  blitAt(ctx, base, res);
  if (flash) {
    // Hit flash: a translucent white wash keeps the silhouette and outline readable.
    ctx.globalAlpha = 0.7;
    const key = `${j}|${p}|${dress.key}|${adult ? 1 : 0}|${res}`;
    blitAt(ctx, remember(heroFgirlCache, key, 64, () => whiteOf(base)), res);
    ctx.globalAlpha = 1;
  }
}
const heroFgirlCache = new Map<string, Sprite>();

/** Walk frame (0-7 of the 8-frame cycle) at a walk phase: the 1.0 speed, 16 frames per unit. */
export const walkFrame = (phase: number) => Math.floor(Math.max(0, phase) * 16) % 8;

/** A job's finished outfit whatever the gear (NPCs, which have no gear rows): outfit.ts heroLook. */
const JOB_OUTFIT: Dress = { ...PLAIN, key: 'job', full: true };
/** The same as a girl wears it, for Mira and Iona out of their own gear (job picker, title splash). */
export const JOB_OUTFIT_GIRL: Dress = { ...JOB_OUTFIT, key: 'job|girl', girl: true };
/** dress: the hero's heroDress (GB-134: the party wears what their gear earns); left out, the job's full outfit (NPCs). */
export function avatar(ctx: Context, job: number, phase: number, gear?: HTMLCanvasElement, attack = 0, cast = 0, adult = false, dress: Dress = JOB_OUTFIT) {
  const j = jobKey(job);   // [jobs]
  const res = resOf(ctx);
  const hd = res >= 2;
  let p: number;
  if (attack > 0.04) p = hd ? (attack > 0.7 ? POSE.WIND : attack > 0.35 ? POSE.STRIKE : POSE.FOLLOW) : 5;
  else if (cast > 0.04) p = 4;
  else p = hd ? POSE.WALK + walkFrame(phase) : Math.floor(Math.max(0, phase) * 8) % 4;
  const s = heroSprite(j, p, dress, adult, res);
  ctx.save();
  if (attack > 0) ctx.translate(0, -Math.round(Math.sin(Math.min(1, attack) * Math.PI) * 2));
  blitAt(ctx, s, res);
  const [hx, hy] = heroHand(p, adult, res);
  if (gear) {
    let angle = 0;
    if (p === 5 || (hd && attack > 0.04)) {
      const a = Math.min(1, attack);
      if (a > 0.7) angle = -1.3 * (1 - a) / 0.3;
      else {
        const t = (0.7 - a) / 0.7;
        angle = t < 0.5 ? -1.3 + 2.9 * (t * 2) * (2 - t * 2) : 1.6 * (1 - (t - 0.5) * 2);
      }
    } else if (p === 4) angle = -Math.PI / 4;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(hd ? gearHD(gear, res, 18) : gear, -4.5, -13.5, 18, 18);
    ctx.restore();
    if (p !== 4 && attack < 0.6 && attack > 0.15) {
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 6; i++) box(ctx, '#fff6d0', hx + 2 + i * 2, hy - 15 + i * i * 0.5, 2, 1);
      ctx.globalAlpha = 1;
    }
  }
  if (p === 4) {
    const pulse = Math.floor(phase * 12) % 2;
    const r = 1 + Math.round(Math.min(1, cast) * 2) + pulse;
    const gx = hx - (gear ? 0 : 1), gy = hy - 2;
    ctx.globalAlpha = 0.5;
    box(ctx, jobs[j].color, gx - r - 1, gy - r - 1, r * 2 + 2, r * 2 + 2);
    ctx.globalAlpha = 0.9;
    box(ctx, '#fff4c8', gx - r, gy, r * 2, 1);
    box(ctx, '#fff4c8', gx, gy - r, 1, r * 2);
    box(ctx, '#ffffff', gx - 1, gy - 1, 2, 2);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// [jobs] Hand-held props drawn instead of the weapon icon (the gear row stays a dagger).
export function drawProp(ctx: Context, kind: 'bow' | 'harp', x: number, y: number, glow: string, pull: number, inlay?: string) {
  if (kind === 'bow') {
    for (let k = -7; k <= 7; k++) {
      const band = Math.abs(k) === 3 || Math.abs(k) === 4;
      box(ctx, (band && inlay) || '#7c5038', x + 3 - Math.round(k * k / 16), y - 8 + k, 2, 1);
    }
    box(ctx, glow, x + 3, y - 15, 1, 1); box(ctx, glow, x + 3, y - 1, 1, 1);
    const sx = x - Math.round(pull * 4);
    box(ctx, '#e8e0d0', sx, y - 14, 1, 13);
    if (pull > 0.1) box(ctx, '#d8c8a0', sx, y - 8, 7, 1);
  } else {
    box(ctx, ink, x - 1, y - 15, 9, 14);
    box(ctx, '#c08a3c', x, y - 14, 2, 12);
    box(ctx, inlay ?? '#e8b848', x, y - 14, 7, 2);
    for (let k = 0; k < 3; k++) box(ctx, '#f4eee2', x + 2 + k * 2, y - 12, 1, 10 - k * 2);
    box(ctx, glow, x + 6, y - 15, 1, 1);
  }
}

/**
 * GB-135: the sprite view and mirroring for a screen facing (left is the right profile mirrored).
 * The corners (2026-12-14) are the 3/4 views: down-right the 'front3' build, down-left it mirrored;
 * up-left the 'back3' build, up-right it mirrored (walker() keeps the weapon in the right hand).
 */
export function viewOf(face: Facing): { view: View; flip: boolean } {
  switch (face) {
    case 'up': return { view: 'back', flip: false };
    case 'down': return { view: 'front', flip: false };
    case 'right': return { view: 'side', flip: false };
    case 'left': return { view: 'side', flip: true };
    case 'down-right': return { view: 'front3', flip: false };
    case 'down-left': return { view: 'front3', flip: true };
    case 'up-left': return { view: 'back3', flip: false };
    case 'up-right': return { view: 'back3', flip: true };
  }
}
/** Idle breath frame (0-3) at a clock (s): a slow rise and fall while standing. */
export const breathFrame = (clock: number) => Math.floor(Math.max(0, clock) * 2.2) % 4;
/** The pose a walker shows: a walk frame while it walks (phase), else an idle breath. */
export const walkerPose = (phase: number | null, clock = 0) => phase === null ? POSE.IDLE + breathFrame(clock) : POSE.WALK + walkFrame(phase);

/**
 * GB-135: anyone walking about a town (party heroes, townsfolk, wayside folk), drawn from the side
 * the camera sees: `face` from walk-facing.ts (facingFrom the movement). phase: the walk phase
 * while walking (the 8-frame cycle), null standing (idle breathing at `clock`, keeping the facing).
 * The weapon stays in the hero's right hand: in front from the front and the right, behind the
 * body (on the far side) when walking left.
 */
export function walker(ctx: Context, job: number, face: Facing, phase: number | null, o: WalkerKit & { dress?: Dress; adult?: boolean; clock?: number; pose?: number; /** Raster (default: from the transform, up to 3). */ res?: number } = {}) {
  const j = jobKey(job), adult = !!o.adult, dress = o.dress ?? JOB_OUTFIT;
  const res = o.res ?? Math.max(2, resOf(ctx));
  const { view, flip } = viewOf(face);
  const p = o.pose ?? walkerPose(phase, o.clock ?? 0);   // pose: any body pose (battle runs, the victory dance)
  const s = heroSprite(j, p, dress, adult, res, view);
  const bob = view === 'back' || view === 'back3' ? 0 : hdPose(p).bob;
  // the weapon (or the job's bow / harp) in the right hand; mirror: blade pointing outward
  const sw = o.swing;
  const weapon = (at: [number, number], mirror: boolean) => {
    walkerGrip.x = flip ? -at[0] : at[0]; walkerGrip.y = at[1];
    if (!o.gear && !o.prop) return;
    ctx.save();
    ctx.translate(at[0], at[1] - (sw?.toss ?? 0));
    if (mirror && !o.prop) ctx.scale(-1, 1);   // a bow / harp is held string-out whichever way
    ctx.imageSmoothingEnabled = false;
    if (sw && !o.prop) { sw.trail?.(ctx); ctx.rotate(sw.angle + sw.aim * AIM[view] * (mirror ? -1 : 1)); ctx.translate(-sw.slide, sw.slide); }
    if (o.prop) drawProp(ctx, o.prop, o.res && o.prop === 'harp' ? -5 : -2, o.res && o.prop === 'harp' ? 9 : 6, '#fff6d0', sw?.pull ?? 0, o.propInlay);   // carried low, clear of the face (the big harp further out in the close-ups)
    else if (sw && !sw.show) { ctx.restore(); return; }
    else ctx.drawImage(gearHD(o.gear!, res, 18), -4.5, -13.5, 18, 18);
    if (o.light === 'staff' && !o.prop) drawStaffLight(ctx, 11, -11, o.clock ?? 0);   // [lights] the staff's head burns after dark
    ctx.restore();
  };
  // the shield: strapped to the left forearm (edge-on in profile), across the back walking away
  const shield = (at: [number, number], squash: number) => {
    if (!o.shield) return;
    ctx.save();
    ctx.translate(at[0], at[1]);
    ctx.scale(squash, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(gearHD(o.shield, res, 16), -6, -6, 12, 12);
    ctx.restore();
  };
  // a ring (the trinket row's accessory): its gem on the left hand, where that hand is in view
  const ring = (at: [number, number]) => { if (o.ring && !o.shield) box(ctx, o.ring, at[0] - 0.5, at[1] - 0.5, 1, 1); };
  // [lights] a lantern hanging from the off hand after dark (the magicians light their staffs instead)
  const lantern = (at: [number, number]) => { if (o.light === 'lantern') drawLantern(ctx, at[0], at[1] + 1, o.clock ?? 0); };
  const top = adult ? -3 : 0;
  // a hand holding a lantern has no room for a shield: it rides on the back until a fight (party.ts lantern swap)
  const slung = o.light === 'lantern' && lightsOut() && !sw;
  const armShield = (at: [number, number], squash: number) => { if (!slung) shield(at, squash); };
  const backShield = (x: number, squash: number) => { if (slung) shield([x, -7 + top + bob], squash); };
  ctx.save();
  if (flip) ctx.scale(-1, 1);
  if (view === 'side') {
    // profile facing +x (mirrored for left): the near hand is the right one facing right, the left one facing left
    const near = hdGrip(p, adult, 'side'), far = hdFarGrip(p, adult);
    // GB-136: an arm raised overhead (the victory dance) is the near one in profile: facing left,
    // the weapon goes up in it and the shield stays low behind, not held over the face
    // (a bow or harp stays down in the far hand either way: raised, it would cross the face)
    // a bow is held in the near hand facing either way (an archer's bow hand is the left), so walking
    // left it shows in front instead of vanishing behind the body (the big harp shows from behind)
    const raised = hdPose(p).hr[1] < -15, lowProp = raised && !!o.prop;
    const swap = flip && (raised || o.prop === 'bow') && !lowProp;
    // the shield on the far arm sticks out behind the back (it used to hide wholly behind the body)
    const farShield = () => armShield([far[0] - 2.6, far[1] + 1.5], 0.6);
    backShield(-4.5, 0.5);
    if ((flip && !swap) || lowProp) weapon(far, false); else farShield();
    if (lowProp && !flip) farShield();
    if (!flip) lantern(far);   // the off hand is the far one facing right: behind the body
    blitAt(ctx, s, res);
    if (flip && !swap) { armShield([near[0] + 0.5, near[1] + 1.5], 0.6); ring(near); } else if (!lowProp) weapon(near, false);
    if (flip) lantern(near);
  } else if (view === 'front') {
    backShield(0, 1);
    blitAt(ctx, s, res);
    const off = hdOffGrip(p, adult);
    armShield([off[0] + 0.5, off[1] + 1], 1);                // the left arm is on screen-right
    ring(off);
    lantern(off);
    weapon(hdGrip(p, adult, 'front'), true);
  } else if (view === 'back') {
    blitAt(ctx, s, res);
    shield([0, -7 + top + bob], 1);                        // slung across the back, below the head
    ring(hdOffHand(p, adult));
    lantern(hdOffHand(p, adult));
    weapon(hdGrip(p, adult, 'back'), false);
  } else {
    // 3/4 views: as built the screen-right arm is the far one (behind the body). front3 (down-right)
    // holds the weapon in its near, screen-left hand; back3 (up-left) in its far, screen-right hand.
    // Mirrored (down-left, up-right) the hero's hands swap sides, so the weapon goes in the other
    // sprite hand and stays in the hero's right; an arm raised overhead (the victory dance) takes it.
    const L = hdHandAt(p, adult, view, -1), R = hdHandAt(p, adult, view, 1);
    let wSide: -1 | 1 = (view === 'front3') !== flip ? -1 : 1;
    if (hdPose(p).hr[1] < -15 && !o.prop) wSide = view === 'front3' ? -1 : 1;
    if (o.prop === 'bow') wSide = -1;   // the bow in the near hand, in view
    const wAt = wSide < 0 ? L : R, offAt = wSide < 0 ? R : L, wFar = wSide > 0;
    if (view === 'back3') {
      if (wFar) weapon(wAt, wSide < 0);
      blitAt(ctx, s, res);
      if (sw) { if (o.shield) shield([offAt[0] + (wSide > 0 ? -0.5 : 0.5), offAt[1] + 1], 0.75); }
      else shield([yawOf(view).s * -2.6, -7 + top + bob], 0.85);   // across the back, which turns toward the camera's side
      if (wFar) { ring(offAt); lantern(offAt); } else weapon(wAt, wSide < 0);   // the off hand is the near one when the weapon is far
    } else {
      backShield(yawOf(view).s * -2.6, 0.85);
      if (wFar) weapon(wAt, wSide < 0); else { armShield([offAt[0] + 0.5, offAt[1] + 1], 0.75); lantern(offAt); }
      blitAt(ctx, s, res);
      if (wFar) { armShield([offAt[0] + 0.5, offAt[1] + 1], 0.75); ring(offAt); lantern(offAt); } else weapon(wAt, wSide < 0);
    }
  }
  ctx.restore();
}
/** What a hero walks about with: the weapon icon (or the job's bow / harp) and a shield if one is equipped. */
export interface WalkerKit { gear?: HTMLCanvasElement; shield?: HTMLCanvasElement; prop?: 'bow' | 'harp'; propInlay?: string; ring?: string; /** [lights] what the hero lights after dark (lights.ts). */ light?: LightKind; swing?: Swing }
/**
 * The weapon in a fight seen from any side (party.ts): its angle as the back view swings it, how much of a
 * straight thrust it is (`aim` 1: the point goes toward the foe, whichever way that is on screen), how far up
 * the shaft it is held, whether it is in the hand at all, the bowstring's pull, and its trail, drawn at the grip.
 */
export interface Swing { angle: number; aim: number; slide: number; show: boolean; pull: number; /** How far above the hand it flies (a tossed weapon). */ toss?: number; trail?: (ctx: Context) => void }
/** How far the way a hero faces is turned from straight up the screen, in each view (before mirroring). */
const AIM: Record<View, number> = { back: 0, back3: -Math.PI / 4, side: Math.PI / 2, front3: Math.PI * 0.75, front: Math.PI };
/** Where the last walker drawn held its weapon (its own units, feet at the origin). */
export const walkerGrip = { x: 0, y: 0 };
/** Hero i's walking kit from its gear rows (weapon row 0, a shield on the armour row), the same as the overworld party. */
export function heroKit(g: Game, i: number): WalkerKit {
  const prop = jobOf(g.heroes[i].job).look.prop;
  return {
    gear: prop ? undefined : item(g, i * 3, g.gear[i * 3], false),
    shield: gearType(g, i * 3 + 1) === 'shield' ? item(g, i * 3 + 1, g.gear[i * 3 + 1], false) : undefined,
    prop,
    propInlay: prop ? gearInlay(g.gear[i * 3].level) : undefined,
    ring: ringGem(g, i) ?? undefined,
    light: lightKindOf(g.heroes[i].job),
  };
}
/** The gem colour of hero i's ring (its trinket row), or null when the trinket is a cloak. */
export function ringGem(g: Game, i: number): string | null {
  const ti = i * 3 + 2, row = g.gear[ti];
  if (!row || gearType(g, ti) !== 'ring') return null;
  return remember(ringCache, [g.seed, ti, row.level, row.tier].join('|'), 32, () => generate(`${g.seed}:${ti}`, 'ring', gearLevel(row), row.tier).palette.gem[2]);
}
const ringCache = new Map<string, string>();
/** The body sprites a walker uses for a facing (tests, proof sheets): 8 walk frames, the 4 idle breaths and the 2 cheers. */
export function walkerSprites(job: number, face: Facing, res = 2, dress: Dress = JOB_OUTFIT, adult = false) {
  const j = jobKey(job), { view, flip } = viewOf(face);
  return {
    flip,
    walk: Array.from({ length: 8 }, (_, i) => heroSprite(j, POSE.WALK + i, dress, adult, res, view)),
    idle: Array.from({ length: 4 }, (_, i) => heroSprite(j, POSE.IDLE + i, dress, adult, res, view)),
    /** GB-136: the victory dance's arm-up poses (victory, cheer); built when asked for (the cache is capped). */
    get cheer() { return [POSE.VICTORY, POSE.CHEER].map(p => heroSprite(j, p, dress, adult, res, view)); },
    /** GB-137: sitting round the campfire (sit, warm hands, stretch, nod); built when asked for. */
    get camp() { return [POSE.SIT, POSE.WARM, POSE.STRETCH, POSE.NOD].map(p => heroSprite(j, p, dress, adult, res, view)); },
  };
}

/** Body bob (units, + down) of a pose: what a strapped shield and the cloak hem move with. */
export function heroBob(p: number, res: number) {
  return res >= 2 ? hdPose(p).bob - (hdPose(p).breath >= 2 ? 0.5 : 0) : p < 4 ? p & 1 : 0;
}
/** Off-hand position (shield arm, ring hand) of a hi-res pose. */
export function heroOffHand(p: number, adult = false): readonly [number, number] { return hdOffHand(p, adult); }

/**
 * Swing smear: the classic one-frame motion arc a blade leaves in pixel art, a crescent around the
 * grip from angle `from` to `to` (the party's weapon angles; 0 = the icon's up-right blade) between
 * the blade's base and tip, in the weapon's metal and trail colours. Drawn at the grip at the
 * context's raster, cached per quantized arc.
 */
const smearCache = new Map<string, Sprite>();
export function smear(ctx: Context, hx: number, hy: number, from: number, to: number, colors: readonly string[], reach = 1) {
  const res = resOf(ctx);
  const q = (a: number) => Math.round(a * 10) / 10;
  const a0 = q(Math.min(from, to)), a1 = q(Math.max(from, to));
  if (a1 - a0 < 0.15) return;
  const key = `${a0}|${a1}|${colors.join('')}|${reach}|${res}`;
  const s = remember(smearCache, key, 48, () => {
    const k = res, b = new Pix(40 * k, 40 * k, 20 * k, 20 * k, k);
    const m = b.mat(colors.map(hexRgb));
    // the weapon icon's blade runs up-right from the grip: angle a points along (cos(a - pi/4), sin(a - pi/4))
    const r0 = 4.5 * reach, r1 = 12.5 * reach, n = Math.max(3, Math.ceil((a1 - a0) / 0.12));
    const pts: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n - Math.PI / 4;
      pts.push(3 + Math.cos(a) * r1, -2 + Math.sin(a) * r1);
    }
    for (let i = n; i >= 0; i--) {
      const u = i / n, a = a0 + (a1 - a0) * u - Math.PI / 4, r = r1 - (r1 - r0) * (0.25 + 0.75 * u);
      pts.push(3 + Math.cos(a) * r, -2 + Math.sin(a) * r);
    }
    const lead = to >= from ? a1 : a0;
    b.poly(pts, m, (x, y) => {
      const a = Math.atan2(y + 2, x - 3) + Math.PI / 4, d = Math.hypot(x - 3, y + 2);
      const near = 1 - Math.min(1, Math.abs(a - lead) / Math.max(0.3, a1 - a0));
      return 0.15 + near * 0.8 + (d / r1 - 0.7) * 0.4;
    }, { rim: false });
    return { c: b.canvas(), ox: b.ox, oy: b.oy };
  });
  ctx.save();
  ctx.translate(hx, hy);
  blitAt(ctx, s, res);
  ctx.restore();
}

/** Glint sweeping across any icon (hi-res or 24 px), clipped to its pixels; u runs 0..1. */
let glintScratch: HTMLCanvasElement | null = null;
export function glintHD(ctx: Context, img: HTMLCanvasElement, dx: number, dy: number, size: number, u: number, color: string, alpha: number) {
  const n = img.width;
  glintScratch ??= document.createElement('canvas');
  if (glintScratch.width !== n) { glintScratch.width = glintScratch.height = n; }
  const c = glintScratch.getContext('2d')!;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, n, n);
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = alpha;
  c.fillStyle = color;
  const f = n / 24, band = (-8 + 40 * u) * f;
  for (let yy = 0; yy < n; yy++) c.fillRect(Math.round(band - yy * 0.7), yy, Math.max(1, Math.round(3 * f)), 1);
  c.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(glintScratch, dx, dy, size, size);
}

/** QA sprite sheet columns (.qa/sheet.ts): label and pose id. */
export const SHEET_POSES: [string, number][] = [
  ...Array.from({ length: 8 }, (_, i) => [`walk${i}`, POSE.WALK + i] as [string, number]),
  ['idle0', POSE.IDLE], ['idle1', POSE.IDLE + 1], ['idle2', POSE.IDLE + 2],
  ['wind', POSE.WIND], ['strike', POSE.STRIKE], ['follow', POSE.FOLLOW], ['thrust', POSE.THRUST], ['cast', POSE.CAST],
  ['flinch', POSE.FLINCH], ['block', POSE.BLOCK], ['kneel', POSE.KNEEL], ['KO', POSE.KO], ['victory', POSE.VICTORY], ['cheer', POSE.CHEER],
];
/** QA: one sheet cell, hero h of g in pose p with its hi-res weapon and shield (no turn logic). */
export function heroSheetCell(ctx: Context, g: Game, h: number, p: number, dress: Dress, adult: boolean) {
  const res = resOf(ctx);
  const job = g.heroes[h].job;
  const shield = gearType(g, h * 3 + 1) === 'shield' ? itemHD(g, h * 3 + 1, res) : null;
  const angle = p === POSE.CAST ? -Math.PI / 4 : p === POSE.WIND ? -2 : p === POSE.STRIKE ? 0.2 : p === POSE.FOLLOW ? 1.9 : p === POSE.VICTORY || p === POSE.CHEER ? -0.8 : p === POSE.BLOCK ? 0.5 : p === POSE.KO ? 1.9 : 0;
  heroBody(ctx, job, p, dress, false, adult);
  if (shield && p !== POSE.KO) {
    ctx.imageSmoothingEnabled = false;
    if (p === POSE.BLOCK) ctx.drawImage(shield, -10, -27 - (adult ? 3 : 0), 16, 16);
    else ctx.drawImage(shield, -16, -19 - (adult ? 3 : 0) + (p >= POSE.WALK ? hdPose(p).bob : 0), 16, 16);
  }
  if (jobOf(job).look.prop) return;
  const [hx, hy] = heroHand(p, adult, res);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(itemHD(g, h * 3, res), -4, -12, 16, 16);
  ctx.restore();
}

// ---------------------------------------------------------------- monsters

export interface MonsterLook { archetype: number; hue: number; size: 1 | 2 | 3; seed: number; special?: 'kraken' | 'ghost';
  /** t416u: the species (monsters/species.ts): its trait overlay and accent hue, and a rare's sparkle tell. */
  species?: string; trait?: Trait; hue2?: number; shiny?: boolean;
  /** A form's overlay on top (monsters/forms.ts formTrait: "frost:200"). */
  trait2?: string;
  /** A treant kept small because its group has no room for another full-grown one (foe-group.ts bulkOf). */
  sapling?: boolean;
  /** Monster variety: a body plan of its own (monsters/bodies.ts) instead of its family's; unknown ids draw the family. */
  body?: string }
export const ARCHETYPES: string[] = [
  'Slime', 'Beetle', 'Wisp', 'Wolf', 'Mushroom', 'Bat', 'Serpent', 'Crab',
  'Imp', 'Golem', 'Treant', 'Crystal', 'Moth', 'Scorpion', 'Boar', 'Drake',
];
/**
 * What the player reads (t403u): ARCHETYPES stays the internal type (quests, weaknesses, analytics,
 * kill events key on 'Wolf'); the wolf shows as a Shadow Wolf. Wild names drop the land adjective
 * for it ("Shadow Wolf", not "Meadow Shadow Wolf").
 */
export const FOE_NAMES: string[] = ARCHETYPES.map(n => n === 'Wolf' ? 'Shadow Wolf' : n);
export const foeName = (archetype: number) => FOE_NAMES[archetype] ?? 'Beast';
export const wildName = (adj: string, archetype: number) => archetype === 3 ? foeName(3) : `${adj} ${foeName(archetype)}`;
/** Wild beasts (t403u): they dissolve in a smoke-and-sparkle poof when beaten, no body left behind. */
export const BEASTS: ReadonlySet<number> = new Set([1, 3, 5, 6, 7, 12, 13, 14, 15]);

interface Mats { A: number; B: number; D: number; bone: number; eye: number; metal: number; white: number; red: number; dark: number; hue: number }
type Draw = (b: Pix, M: Mats, f: number, r: () => number) => void;

const BOB = [0, -1, -1, 0];
const STEP = [0, 1, 0, 1];
/** Frame value from a 4-frame table, tweened at fractional frames (hi-res monsters run 8 frames). */
function wv(t: readonly number[], f: number) {
  const i = Math.floor(f), u = f - i, a = t[((i % 4) + 4) % 4], b = t[(((i + 1) % 4) + 4) % 4];
  return u ? a + (b - a) * u : a;
}

const MONSTERS: Draw[] = [
  // 0 Slime: a round gel with a floating nucleus
  (b, M, f, r) => {
    const sq = wv([0, 1, 0, -1], f) * 0.8;
    const rx = 9 + sq, ry = 7 - sq;
    b.ell(0, -ry, rx, ry, M.A, { bias: 0.05 });
    b.ell(1.5, -ry + 1.5, 3, 2.2, M.B, { rim: false, bias: -0.1 });
    b.dot(2, -ry + 0.5, M.B, 4);
    b.rect(-rx + 2, -1, 2, 1, M.A, 1);
    b.rect(rx - 4, -1, 2, 1, M.A, 1);
    b.rect(-3, -ry - 1, 1, 2, M.dark, 0);
    b.rect(2, -ry - 1, 1, 2, M.dark, 0);
    b.dot(-6, -ry - 3, M.white, 4, Math.max(2, Math.round(b.k / b.ds * 1.4)));
    b.dot(-4, -ry - 4.5, M.white, 3);
    if (r() < 0.5) { b.dot(5, -ry + 2, M.B, 3); b.dot(-5, -2.5, M.B, 3); }
  },
  // 1 Beetle: domed carapace with a single tall horn
  (b, M, f, r) => {
    const step = wv(STEP, f);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      b.line(s * 5, -4 - i * 1.5, s * (9.5 + (i === 1 ? 1.5 : 0)), (i === 1 ? -step : 0), M.D, 1, 1.2);
    }
    b.ell(0, -8, 10, 6.5, M.A);
    b.line(0, -14, 0, -7, M.A, 0);
    b.ell(0, -4.5, 5, 3.5, M.D);
    b.limb(0, -6, 0, -14, 1.2, M.D);
    if (r() < 0.5) { b.limb(0, -14, -2.5, -18, 0.9, M.D); b.limb(0, -14, 2.5, -18, 0.9, M.D); }
    else { b.limb(0, -14, -1.5, -18, 0.9, M.D); b.limb(-1.5, -18, -4, -19, 0.7, M.D); }
    b.dot(-3, -5, M.eye, 4);
    b.dot(2, -5, M.eye, 4);
    b.dot(-3, -1.5, M.bone, 3);
    b.dot(2, -1.5, M.bone, 3);
    for (let i = 0; i < 3; i++) b.dot((r() - 0.5) * 12, -9 - r() * 3, M.B, 3);
  },
  // 2 Wisp: lantern-flame spirit with a trailing tail
  (b, M, f) => {
    const cy = -12 + wv([0, -1, -2, -1], f);
    const w = wv([0, 1, 0, -1], f);
    b.poly([-4, cy + 6, -1 + w, cy + 10, 1, cy + 6], M.A, 0.3);
    b.poly([-6, cy, -5 - w, cy - 7, -2, cy - 3, 0 + w, cy - 12, 2, cy - 3, 5 - w, cy - 8, 6, cy], M.B, (x, y) => 0.95 - (y - cy) * -0.03 - x * 0.04);
    b.ell(0, cy, 6, 5.5, M.A, { bias: 0.15 });
    b.ell(0.5, cy + 0.5, 3.5, 3, M.B, { rim: false, bias: 0.45 });
    b.rect(-3, cy - 1, 1, 2, M.dark, 0);
    b.rect(2, cy - 1, 1, 2, M.dark, 0);
    b.dot(-8 + w, cy - 4 - f, M.B, 4, 1);
    b.dot(7, cy - 9 + f, M.B, 3, 1);
    b.dot(2 - w, cy + 11, M.A, 3, 1);
  },
  // 3 Shadow Wolf (t403u, Todd: "The wolf looks like a dog and I feel bad killing it"): a hunched
  // night beast facing left in an attack crouch: charcoal-indigo hide, raised spiky hackles, a jagged
  // tail, ears pinned back, red glowing eyes over bared white fangs, dark wisps rising off it.
  (b, M, f, r) => {
    const st = wv(STEP, f), br = wv([0, 0.5, 1, 0.5], f);
    // Wisps of shadow drifting up off its back.
    for (let i = 0; i < 5; i++) {
      const x = -9 + r() * 20, rise = ((f * 1.5 + i * 2.3) % 7);
      b.dot(x, -18.5 - rise, M.B, rise < 3 ? 2 : 3, 1);
    }
    // Jagged tail, held stiff and low (no wag).
    b.poly([8, -14, 12.5, -16.5, 12, -14.2, 15.5, -17.5, 14, -12.8, 16.5, -13, 11, -10.5], M.D, 0.35);
    // Far legs.
    b.cyl(6, -7.5, 2.4, 7.5 - st, M.D);
    b.cyl(-5.5, -7.5, 2.4, 7.5 - (1 - st), M.D);
    // Hunched body: hips high, chest low and forward.
    b.ell(3, -11.5, 8, 4.8, M.A);
    b.ell(-4, -10, 5.5, 5.2, M.A);
    // Near legs, thick, with pale claws.
    b.cyl(7.5, -8.5, 2.8, 8.5 - (1 - st), M.A);
    b.cyl(-7, -8, 3, 8 - st, M.A);
    for (const x of [-8.2, -6.6, 6.6, 8.2]) b.dot(x, -0.8, M.bone, 3, 1);
    // Raised hackles: a ridge of spikes from the nape to the hips.
    for (let i = 0; i < 7; i++) {
      const x = -8 + i * 2.5, y = -14.2 - Math.sin(i / 6 * Math.PI) * 1.8;
      const tall = (i === 1 || i === 2 ? 4.5 : i === 3 ? 4 : 3) + br * 0.4;
      b.poly([x - 1.3, y + 2.2, x + 0.6, y - tall, x + 1.5, y + 2], M.B, 0.25);
    }
    // Head low and thrust forward; ears pinned flat back.
    b.ell(-10.5, -10, 4.2, 3.6, M.A);
    b.poly([-9.5, -12.6, -4.5, -16.2, -7, -11.6], M.B, 0.3);
    // Snarling jaws: a long upper snout, the gaping mouth, the lower jaw dropped open.
    b.poly([-12.5, -12.4, -19.5, -10.6, -19.5, -9.6, -12.5, -9], M.A, 0.5);
    b.poly([-18.8, -9.6, -12.5, -9, -12.5, -6.6, -16.5, -5.8], M.red, 0.1);
    b.poly([-12.5, -6.8, -17.5, -5.6, -17.2, -4.8, -12, -5.4], M.A, 0.3);
    // Bared fangs: two long upper, two lower, bright white.
    for (const [x, y0, y1] of [[-18.2, -9.8, -7.3], [-15.2, -9.4, -7.1], [-16.7, -5.4, -7.5], [-13.8, -5.8, -7.8]] as const) {
      const top = Math.min(y0, y1), len = Math.abs(y1 - y0);
      b.rect(x - 0.5, top, 1, len * 0.7, M.white, 3);
      b.dot(x - 0.2, y1 > y0 ? y1 - 0.8 : y1, M.white, 4, 1);
    }
    b.dot(-19.6, -11.1, M.dark, 0, 1);
    // Heavy brow over a glowing red eye.
    b.poly([-13, -12.4, -8.6, -11.8, -9, -13.2], M.D, 0.2);
    b.dot(-11.6, -11.4, M.red, 2, 2);
    b.dot(-11.2, -11.2, M.eye, 4, 1);
  },
  // 4 Mushroom: cap walker on stubby feet
  (b, M, f, r) => {
    const st = wv(STEP, f);
    b.ell(-3, -1.5 - st, 2.5, 1.6, M.D);
    b.ell(3, -1.5 - (1 - st), 2.5, 1.6, M.D);
    b.limb(-4, -6, -7, -4 + st, 0.9, M.bone);
    b.limb(3, -6, 6, -4 + (1 - st), 0.9, M.bone);
    b.cyl(-4, -10, 8, 8, M.bone);
    b.rect(-2, -7, 1, 2, M.dark, 0);
    b.rect(1, -7, 1, 2, M.dark, 0);
    b.rect(-1, -4, 2, 1, M.dark, 0);
    b.ell(0, -13 + wv(BOB, f) * 0.5, 10, 5.5, M.A);
    b.rect(-7, -9 + wv(BOB, f) * 0.5, 14, 1, M.bone, 1);
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) b.ell(-6 + r() * 12, -16 + r() * 4, 1.4, 1.1, M.white, { rim: false, bias: 0.3 });
  },
  // 5 Bat: leathery flier
  (b, M, f) => {
    const cy = -13 + wv([0, -1, -2, -1], f);
    const tip = wv([-8, -3, 3, -3], f);
    for (const s of [-1, 1]) {
      b.poly([s * 2, cy - 2, s * 12, cy + tip, s * 11, cy + tip + 5, s * 8.5, cy + 2, s * 6, cy + 4, s * 3.5, cy + 3],
        M.D, (x, y) => 0.55 - Math.abs(x) * 0.03 - (y - cy) * 0.04);
      b.line(s * 2, cy - 2, s * 12, cy + tip, M.A, 2);
    }
    b.ell(0, cy, 4, 4.5, M.A);
    b.poly([-3.5, cy - 2, -3, cy - 8, -1, cy - 3.5], M.A, 0.6);
    b.poly([0.5, cy - 3.5, 2.5, cy - 8, 3, cy - 2], M.A, 0.3);
    // t403u: a monster, not a pet: hooked wing claws, angry brows over red eyes, long fangs.
    for (const s of [-1, 1]) b.poly([s * 11.5, cy + tip - 0.5, s * 13.5, cy + tip - 2.5, s * 12.2, cy + tip + 1], M.bone, 0.7);
    b.line(-3.2, cy - 2.6, -0.8, cy - 1.6, M.D, 0);
    b.line(2.2, cy - 2.6, -0.2, cy - 1.6, M.D, 0);
    b.dot(-2, cy - 1, M.red, 2, 2);
    b.dot(1, cy - 1, M.red, 2, 2);
    b.dot(-1.8, cy - 0.8, M.eye, 4, 1);
    b.dot(1.2, cy - 0.8, M.eye, 4, 1);
    b.poly([-1.8, cy + 1.6, -1.2, cy + 4, -0.7, cy + 1.6], M.white, 0.9);
    b.poly([0.2, cy + 1.6, 0.7, cy + 4, 1.2, cy + 1.6], M.white, 0.9);
    b.dot(-2, cy + 4.5, M.D, 1, 1);
    b.dot(1, cy + 4.5, M.D, 1, 1);
  },
  // 6 Serpent: coiled with a raised head
  (b, M, f, r) => {
    const hb = wv(BOB, f);
    b.ell(0, -2.8, 9, 3, M.A);
    b.rect(-6, -1, 12, 1, M.B, 2);
    b.ell(1, -6, 7, 2.8, M.A);
    b.rect(-3, -4.5, 9, 1, M.B, 2);
    b.ell(-1, -9, 5, 2.5, M.A);
    b.limb(-1, -10, -3, -14 + hb, 2.2, M.A);
    if (r() < 0.5) b.ell(-3, -14.5 + hb, 5, 3.5, M.D);
    b.ell(-4, -16 + hb, 4.2, 3, M.A);
    b.ell(-7, -15.5 + hb, 2.2, 1.6, M.A);
    b.dot(-6, -17.5 + hb, M.eye, 4);
    if (f < 2) { b.line(-9, -15 + hb, -11.5, -15 + hb, M.red, 2); b.dot(-12.5, -16 + hb, M.red, 2, 1); b.dot(-12.5, -14 + hb, M.red, 2, 1); }
    for (let i = 0; i < 4; i++) b.dot(-6 + i * 3.5, -4 + (i % 2) * -3.5, M.D, 2);
  },
  // 7 Crab: armoured shell with snapping claws
  (b, M, f) => {
    const open = wv(STEP, f);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.line(s * 5, -5 + i, s * (10 + i * 0.5), -(i === 1 ? open : 0), M.D, 1, 1.2);
    b.limb(-3, -10, -3, -14, 0.7, M.A);
    b.limb(2, -10, 2, -14, 0.7, M.A);
    b.ell(0, -7, 9, 5, M.A);
    for (const s of [-1, 1]) {
      b.limb(s * 6, -7, s * 9.5, -10.5, 1.2, M.A);
      b.ell(s * 11, -12.5, 3.5, 3, M.A);
      b.ell(s * 12, -16.5 - open, 2.4, 1.4, M.A);
    }
    b.dot(-4, -16, M.white, 4);
    b.dot(2, -16, M.white, 4);
    b.dot(-3.5, -15.5, M.dark, 0, 1);
    b.dot(2.5, -15.5, M.dark, 0, 1);
    b.rect(-2, -4, 4, 1, M.dark, 0);
    b.dot(-5, -9, M.B, 3);
    b.dot(4, -9, M.B, 3);
  },
  // 8 Imp: small horned trickster with a spade tail
  (b, M, f) => {
    const cy = wv(BOB, f) - 1;
    const fl = wv(STEP, f);
    for (const s of [-1, 1]) b.poly([s * 3, -10 + cy, s * 10, -16 + cy - fl * 2, s * 9, -10 + cy, s * 6, -8 + cy], M.D, 0.35);
    b.limb(3, -4 + cy, 8, -7 + cy, 0.6, M.D);
    b.limb(8, -7 + cy, 9, -11 + cy, 0.6, M.D);
    b.poly([7.5, -11 + cy, 9, -14 + cy, 10.5, -11 + cy, 9, -10 + cy], M.D, 0.5);
    b.cyl(-3, -5 + cy, 2, 4, M.A);
    b.cyl(1, -5 + cy, 2, 4, M.A);
    b.ell(0, -7 + cy, 4, 3.5, M.A);
    b.limb(-3, -8 + cy, -6, -5 + cy - fl, 0.7, M.A);
    b.limb(2, -8 + cy, 5, -5 + cy + fl - 1, 0.7, M.A);
    b.poly([-4, -14 + cy, -9, -16 + cy, -4.5, -11.5 + cy], M.A, 0.6);
    b.poly([3.5, -14 + cy, 8.5, -16 + cy, 4, -11.5 + cy], M.A, 0.3);
    b.ell(0, -13 + cy, 5, 4.2, M.A);
    b.poly([-3, -16 + cy, -3.5, -20 + cy, -1, -16.5 + cy], M.bone, 0.6);
    b.poly([0.5, -16.5 + cy, 3, -20 + cy, 2.5, -16 + cy], M.bone, 0.4);
    b.dot(-3, -14 + cy, M.eye, 4);
    b.dot(1, -14 + cy, M.eye, 4);
    b.rect(-2, -11 + cy, 4, 1, M.dark, 0);
    b.dot(-1, -11 + cy, M.white, 4, 1);
  },
  // 9 Golem: stacked stone with glowing runes
  (b, M, f, r) => {
    const st = wv(STEP, f);
    b.cyl(-6, -7, 4.5, 7 - st, M.D);
    b.cyl(1.5, -7, 4.5, 7 - (1 - st), M.D);
    b.ell(-10, -12 + st * 0.5, 3.2, 4.6, M.D);
    b.ell(10, -12 + (1 - st) * 0.5, 3.2, 4.6, M.D);
    b.poly([-9, -15, -7, -18, 7, -18, 9, -15, 8, -7, -8, -7], M.D, (x, y) => 0.62 - x * 0.05 - (y + 18) * 0.035);
    b.line(-3, -16, -1, -12, M.D, 0);
    b.line(4, -11, 6, -9, M.D, 0);
    b.ell(-10.5, -6.5, 3, 2.6, M.D);
    b.ell(10.5, -6.5, 3, 2.6, M.D);
    b.cyl(-3.5, -22, 7, 5, M.D);
    b.rect(-2, -20, 1, 1, M.B, 4);
    b.rect(1, -20, 1, 1, M.B, 4);
    b.dot(-1, -14, M.B, 4);
    b.dot(-1, -11, M.B, 3);
    b.dot(-3, -12.5, M.B, 3);
    b.dot(1, -12.5, M.B, 3);
    if (r() < 0.6) { b.dot(-8, -17, M.A, 2); b.dot(-7, -18, M.A, 3); b.dot(6, -18, M.A, 2); }
  },
  // 10 Treant: walking tree with branch arms
  (b, M, f, r) => {
    const st = wv(STEP, f);
    b.limb(-2, -4, -6, 0 - st, 1.1, M.D);
    b.limb(2, -4, 6, 0 - (1 - st), 1.1, M.D);
    b.limb(0, -4, 1, 0, 1, M.D);
    b.cyl(-5, -15, 10, 12, M.D);
    b.line(-2, -14, -2, -5, M.D, 1);
    b.line(2, -13, 2, -6, M.D, 1);
    b.limb(-4, -11, -9, -14 + st, 1, M.D);
    b.limb(-9, -14 + st, -11, -18 + st, 0.8, M.D);
    b.limb(4, -11, 9, -13 - st, 1, M.D);
    b.limb(9, -13 - st, 12, -17 - st, 0.8, M.D);
    b.ell(-11, -19 + st, 3, 2.5, M.A);
    b.ell(12, -18 - st, 3, 2.5, M.A);
    b.ell(-5, -18, 4.5, 3.5, M.A);
    b.ell(5, -18, 4.5, 3.5, M.A);
    b.ell(0, -21, 6.5, 4.5, M.A);
    b.rect(-3, -11, 2, 2, M.dark, 0);
    b.rect(1, -11, 2, 2, M.dark, 0);
    b.dot(-2, -10, M.eye, 4, 1);
    b.dot(2, -10, M.eye, 4, 1);
    b.rect(-1, -7, 3, 1, M.dark, 0);
    if (r() < 0.5) { b.dot(-3, -21, M.red, 3); b.dot(3, -19, M.red, 3); b.dot(-6, -17, M.red, 3); }
  },
  // 11 Crystal: faceted shardling with orbiting fragments
  (b, M, f, r) => {
    const cy = -12 + wv([0, -1, -2, -1], f);
    const tw = r() < 0.5 ? 1 : -1;
    const orbit = (front: boolean) => {
      for (let i = 0; i < 3; i++) {
        const a = (f * Math.PI) / 6 * tw + i * 2.094;
        const sx = Math.cos(a) * 10, sy = cy + Math.sin(a) * 3;
        if ((Math.sin(a) > 0) !== front) continue;
        b.poly([sx, sy - 3, sx + 1.6, sy, sx, sy + 3, sx - 1.6, sy], M.B, 0.7);
      }
    };
    orbit(false);
    const c = [0, cy + 1];
    b.poly([0, cy - 10, -6, cy - 2, c[0], c[1]], M.A, 0.95, { rim: false });
    b.poly([0, cy - 10, 6, cy - 2, c[0], c[1]], M.A, 0.5, { rim: false });
    b.poly([-6, cy - 2, -3, cy + 8, c[0], c[1]], M.A, 0.3, { rim: false });
    b.poly([6, cy - 2, 3, cy + 8, c[0], c[1]], M.A, 0.05, { rim: false });
    b.poly([-3, cy + 8, 3, cy + 8, c[0], c[1]], M.A, 0.15, { rim: false });
    b.line(0, cy - 9, -4, cy - 2, M.A, 4);
    b.ell(0, cy, 2.4, 2.2, M.white, { rim: true });
    b.dot(0, cy, M.eye, 2);
    orbit(true);
  },
  // 12 Moth: eyeball body on patterned wings
  (b, M, f) => {
    const cy = -12 + wv([0, -1, -2, -1], f);
    const up = wv([0, -3, 0, 3], f);
    for (const s of [-1, 1]) {
      b.poly([s * 2, cy - 1, s * 11, cy - 9 + up, s * 12, cy - 2 + up * 0.5, s * 6, cy + 2], M.A, (x, y) => 0.6 - Math.abs(x) * 0.02 - (y - cy) * 0.03);
      b.poly([s * 2, cy + 1, s * 8, cy + 3 - up * 0.3, s * 6, cy + 8, s * 2, cy + 5], M.D, 0.35);
      b.ell(s * 7.5, cy - 3.5 + up * 0.5, 1.8, 1.6, M.bone, { bias: 0.2 });
      b.dot(s * 7.5 - (s > 0 ? 0 : 1) * 0, cy - 3.5 + up * 0.5, M.dark, 0, 1);
    }
    b.limb(-1.5, cy - 4, -4, cy - 10, 0.4, M.D);
    b.limb(1.5, cy - 4, 4, cy - 10, 0.4, M.D);
    b.dot(-5, cy - 11, M.B, 3, 1);
    b.dot(4, cy - 11, M.B, 3, 1);
    b.ell(0, cy + 6, 2, 2.5, M.D);
    b.ell(0, cy, 5, 5, M.white);
    b.ell(-0.5, cy + 0.5, 2.8, 2.8, M.eye, { rim: false });
    b.rect(-1, cy, 1, 2, M.dark, 0);
    b.dot(-2, cy - 1.5, M.white, 4, 1);
  },
  // 13 Scorpion: segmented tail arched over its back
  (b, M, f) => {
    const sw = wv([0, 0.5, 1, 0.5], f);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.line(s * 4, -4 + i * 0.5, s * (9 + i), -wv(STEP, i + f), M.D, 1, 1.1);
    const seg: [number, number][] = [[2, -7], [4, -11], [4.5 + sw, -15], [3 + sw, -18.5], [0 + sw, -20.5]];
    seg.forEach(([x, y], i) => b.ell(x, y, 2.8 - i * 0.3, 2.3 - i * 0.2, M.A));
    b.poly([-1 + sw, -21.5, -4 + sw, -18, -1.5 + sw, -19], M.bone, 0.6);
    b.ell(0, -5, 7, 3.5, M.A);
    for (const s of [-1, 1]) {
      b.limb(s * 5, -5, s * 8.5, -7.5, 1, M.A);
      b.ell(s * 10, -8.5, 3, 2.2, M.A);
      b.ell(s * 11.5, -11, 1.8, 1.1, M.A);
    }
    b.ell(0, -4, 4, 2.4, M.D);
    b.dot(-2, -5, M.eye, 4, 1);
    b.dot(1, -5, M.eye, 4, 1);
  },
  // 14 Boar: armoured charger facing left
  (b, M, f, r) => {
    const st = wv(STEP, f);
    b.cyl(5, -6, 2.5, 6 - st, M.D);
    b.cyl(-4, -6, 2.5, 6 - (1 - st), M.D);
    b.ell(1, -9, 8, 5.5, M.A);
    b.ell(2, -12, 6.5, 3, M.metal);
    b.line(-1, -14.5, -1, -10, M.metal, 1);
    b.line(3, -15, 3, -10, M.metal, 1);
    b.line(7, -14, 7, -10, M.metal, 1);
    // t403u: a war boar, not a pig: a crest of bristle spikes down the back.
    for (let i = 0; i < 6; i++) b.poly([-6 + i * 2.4, -14.2, -5 + i * 2.4, -18 - (i % 2) * 1.2, -4 + i * 2.4, -14.2], M.D, 0.25);
    b.cyl(7, -6, 2.5, 6 - (1 - st), M.A);
    b.cyl(-2, -6, 2.5, 6 - st, M.A);
    b.ell(-7, -9.5, 4, 3.8, M.A);
    b.poly([-6, -12.5, -4, -16, -3.5, -11.5], M.D, 0.4);
    b.ell(-10.5, -8, 2, 2, M.B);
    b.dot(-12, -8.5, M.dark, 0, 1);
    b.poly([-10, -6, -12, -9.5, -11, -6], M.bone, 0.8);
    // Big curved tusks and a glowing eye under a heavy brow.
    b.poly([-10.4, -6.4, -12.6, -7.2, -14.2, -11.6, -13.4, -11.4, -12.2, -8.4, -10.4, -7.6], M.white, 0.9);
    b.poly([-9.5, -12.2, -5.5, -11.6, -6, -12.8], M.D, 0.2);
    b.dot(-8, -11, M.red, 2, 2);
    b.dot(-7.8, -10.8, M.eye, 4, 1);
    b.dot(9.5, -11, M.D, 2, 1);
    if (r() < 0.5) b.dot(1, -12, M.B, 4);
  },
  // 15 Drake: small winged dragon facing left
  (b, M, f, r) => {
    const fl = wv([0, -3, -5, -3], f);
    const cy = wv(BOB, f);
    b.poly([3, -12 + cy, 10, -20 + cy + fl, 13, -15 + cy + fl * 0.5, 7, -10 + cy], M.D, 0.3);
    b.limb(6, -7 + cy, 10, -6 + cy, 1.4, M.A);
    b.limb(10, -6 + cy, 13, -9 + cy, 1, M.A);
    b.poly([12, -9 + cy, 14.5, -12 + cy, 15, -8 + cy], M.D, 0.4);
    b.cyl(4, -5 + cy, 2.5, 5 - cy, M.D);
    b.ell(2, -8.5 + cy, 6, 4.5, M.A);
    b.ell(0.5, -7 + cy, 4, 2.4, M.B, { rim: false });
    b.cyl(-1, -5 + cy, 2.5, 5 - cy, M.A);
    b.limb(-1.5, -10 + cy, -3.5, -14 + cy, 2.2, M.A);
    b.ell(-5, -16.5 + cy, 3.6, 2.8, M.A);
    b.ell(-8, -15.5 + cy, 2.5, 1.8, M.A);
    b.limb(-4, -18.5 + cy, -1, -21 + cy, 0.5, M.bone);
    if (r() < 0.5) b.limb(-6, -18.5 + cy, -5, -21.5 + cy, 0.5, M.bone);
    b.dot(-6, -17.5 + cy, M.eye, 4);
    b.dot(-10, -16 + cy, M.dark, 0, 1);
    b.poly([0, -12 + cy, -2, -21 + cy + fl, 6, -17 + cy + fl * 0.6, 5, -11 + cy], M.B, (x, y) => 0.75 - (y + 12) * -0.02 - x * 0.03);
    b.line(0, -12 + cy, -2, -21 + cy + fl, M.D, 1);
    b.line(1, -12 + cy, 3, -19 + cy + fl * 0.8, M.D, 1);
  },
];

const SIZE_K = { 1: 1, 2: 1.4, 3: 2 } as const;
const monsterCache = new Map<string, Sprite>();
/** Hi-res monster frames: 8 tweened frames per archetype look, about 20-70 KB each. */
const monsterHdCache = new Map<string, Sprite>();

function buildMonster(arch: number, hue: number, k: number, f: number, seed: number, flash: boolean, res = 1, trait?: string, hue2 = 0, bodyId?: string, act = 0): Sprite {
  const cache = res > 1 ? monsterHdCache : monsterCache, cap = res > 1 ? 200 : 640;
  if (flash) {
    const base = remember(cache, monsterKey(arch, hue, k, f, seed, false, res, trait, hue2, bodyId, act), cap, () => buildMonster(arch, hue, k, f, seed, false, res, trait, hue2, bodyId, act));
    const c = document.createElement('canvas');
    c.width = base.c.width;
    c.height = base.c.height;
    const x = c.getContext('2d')!;
    x.drawImage(base.c, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = '#fff8e0';
    x.fillRect(0, 0, c.width, c.height);
    return { c, ox: base.ox, oy: base.oy };
  }
  return sprite(drawMonster(Pix, arch, hue, k, f, seed, res, trait, hue2, bodyId, act));
}

/** A monster's drawing in its pixel grid, before the outline. `Grid`: Pix, or the Recorder that keeps its shapes (monsters/turned.ts). */
function drawMonster<P extends Pix>(Grid: new (w: number, h: number, ox: number, oy: number, k: number) => P, arch: number, hue: number, k: number, f: number, seed: number, res: number, trait: string | undefined, hue2: number, bodyId: string | undefined, act: number, extra = 0): P {
  const body = bodyOf(bodyId);
  if (body) return drawBody(Grid, body, hue, k, f, seed, res, trait, hue2, act, extra);
  // res > 1: the same design rasterized at res pixels per unit (drawn back at 1/res): smoother
  // curves, finer dithering and tweened in-between frames, one pixel per backing pixel.
  // The Shadow Wolf's long snout and tail need a wider canvas (t403u).
  const W = (Math.ceil(((arch === 3 ? 42 : 32) + extra) * k) + 4) * res, H = (Math.ceil((28 + (trait ? TRAIT_HEADROOM : 0)) * k) + 6) * res;
  const b = new Grid(W, H, Math.floor(W / 2), H - 3 * res, k * res);
  b.ds = res;
  const r = rng(seed * 7919 + arch * 131 + 17);
  // t403u: the Shadow Wolf's hide is charcoal-indigo whatever the land (the hue only tints it a
  // little); it, the bats and the boars glare with red eyes.
  // t416u: the other wolves (a species trait set) wear their own land's colours, still dark.
  // (A form's overlay alone, "+horns:40", leaves the Shadow Wolf its own dark coat.)
  const own = !!trait && !trait.startsWith('+');
  const shade = toward(hue, 255, own ? 25 : 120), fur = own ? [0.42, 0.44, 0.5, 0.3] : [0.24, 0.32, 0.3, 0.2];
  const M: Mats = arch === 3 ? {
    hue,
    A: b.mat(ramp(shade, fur[0], fur[1])),
    B: b.mat(ramp(shade, fur[2], fur[3])),
    D: b.mat(rampHex('#06050c', '#110e1e', '#1f1a32', '#302a48')),
    bone: b.mat(BONE),
    eye: b.mat(EYES[1]),
    metal: b.mat(METAL),
    white: b.mat(WHITE),
    red: b.mat(CRIMSON),
    dark: b.mat(rampHex('#100c18', '#241c30', '#3c3048', '#5c4c68')),
  } : {
    hue,
    A: b.mat(arch === 10 ? ramp(hue, 0.55, 0.46) : ramp(hue, 0.62, 0.52)),
    B: b.mat(arch === 9 ? ramp(hue, 0.9, 0.62) : ramp(toward(hue, 55, 30), 0.6, 0.64)),
    D: b.mat(arch === 9 ? ramp(hue, 0.12, 0.5) : arch === 10 ? BARK : ramp(toward(hue, 250, 20), 0.42, 0.36)),
    bone: b.mat(BONE),
    eye: b.mat(arch === 5 || arch === 14 ? EYES[1] : EYES[Math.floor(r() * EYES.length)]),
    metal: b.mat(METAL),
    white: b.mat(WHITE),
    red: b.mat(CRIMSON),
    dark: b.mat(rampHex('#100c18', '#241c30', '#3c3048', '#5c4c68')),
  };
  MONSTERS[arch](b, M, f, r);
  if (trait) drawTraits(b, trait, hue, hue2, f, r, M.eye);   // t416u: the species' own look
  return b;
}

/** Monster variety: a body plan's drawing (monsters/bodies.ts), with the species' accent and trait. */
function drawBody<P extends Pix>(Grid: new (w: number, h: number, ox: number, oy: number, k: number) => P, body: Body, hue: number, size: number, f: number, seed: number, res: number, trait: string | undefined, hue2: number, act: number, extra: number): P {
  const k = size * (body.scale ?? 1);
  const W = (Math.ceil(((body.w ?? 32) + extra) * k) + 4) * res, H = (Math.ceil(((body.h ?? 28) + (trait ? TRAIT_HEADROOM : 0)) * k) + 6) * res;
  const b = new Grid(W, H, Math.floor(W / 2), H - 3 * res, k * res);
  b.ds = res;
  const r = rng(seed * 7919 + hue * 131 + 29);
  const M: BodyMats = {
    A: b.mat(ramp(hue, 0.6, 0.52)),
    B: b.mat(ramp(toward(hue, 55, 30), 0.5, 0.7)),
    D: b.mat(ramp(toward(hue, 250, 20), 0.42, 0.34)),
    G: b.mat(ramp(hue2, 0.85, 0.6)),
    bone: b.mat(BONE),
    eye: b.mat(EYES[Math.floor(r() * EYES.length)]),
    metal: b.mat(METAL),
    white: b.mat(WHITE),
    red: b.mat(CRIMSON),
    dark: b.mat(rampHex('#100c18', '#241c30', '#3c3048', '#5c4c68')),
  };
  body.draw(b, M, f, act, r);
  if (trait) drawTraits(b, trait, hue, hue2, f, r, M.eye);
  return b;
}

/** Whether each design is drawn from the front or in profile (measured once, without its trait), and its shapes with their depths. */
const frontalOf = new Map<string, boolean>(), solids = new Map<string, { grid: Recorder; ops: Op[] }>();
/** Turned frames (monsters/turned.ts), beside the plain ones. */
const turnedCache = new Map<string, Sprite>();
export function monsterFrontal(arch: number, bodyId?: string) {
  return remember(frontalOf, bodyId ?? String(arch), 400, () => FRONTAL[bodyId ?? arch] ?? looksFrontal(drawMonster(Pix, arch, 0, 1, 0, 0, 1, undefined, 0, bodyId, 0)));
}
function turnedMonster(turn: number, frontal: boolean, key: string, make: () => Recorder): Sprite {
  return remember(turnedCache, `${key}|${turn}`, 320, () => {
    const { grid, ops } = remember(solids, key, 64, () => { const g = make(); return { grid: g, ops: lift(g.ops, frontal) }; });
    const b = new Pix(grid.w, grid.h, grid.ox, grid.oy, grid.k);
    b.ds = grid.ds; b.pal = grid.pal;
    paintTurned(b, ops, turn / TURN_STEPS * Math.PI * 2);
    return sprite(b);
  });
}

const monsterKey = (arch: number, hue: number, size: number, f: number, seed: number, flash: boolean, res: number, trait: string | undefined, hue2: number, body: string | undefined, act: number) =>
  `${arch}|${hue}|${size}|${f}|${seed}|${flash ? 1 : 0}|${res}|${trait ?? ''}|${hue2}|${body ?? ''}|${act}`;

/** Monster poses (monster variety): standing still, on the move, an attack's wind-up and its strike. */
export const ACT = { Idle: 0, Walk: 1, Windup: 2, Strike: 3 } as const;

/**
 * Draw a monster with its feet at the origin, facing left. `act` (ACT) picks the pose: body plans
 * (monsters/bodies.ts) have their own idle, walk and attack frames; the classic family bodies keep
 * their one cycle and squash and stretch into an attack. `view`: how far the camera has swung round the
 * fight from the party's side (radians, monsters/turned.ts).
 */
export function monster(ctx: Context, kind: MonsterLook, phase: number, flash: boolean, act = 0, view = 0) {
  const arch = ((Math.floor(kind.archetype) % 16) + 16) % 16;
  const hue = ((Math.round(kind.hue / 10) * 10) % 360 + 360) % 360;
  const size = SIZE_K[kind.size === 2 || kind.size === 3 ? kind.size : 1] * bulkOf(kind);
  const body = bodyOf(kind.body), bodyId = body ? kind.body : undefined;
  const res = resOf(ctx);
  const seed = (kind.seed >>> 0) & 15;
  const trait = kind.trait2 ? `${kind.trait ?? ''}+${kind.trait2}` : kind.trait, hue2 = trait || body ? Math.round((kind.hue2 ?? hue + 150) / 10) * 10 % 360 : 0;
  let f: number, a = 0;
  if (body) {
    // Attack poses hold two frames (a flutter at most); idling runs slower than walking.
    a = act >= 2 && act <= 3 ? act : act === 1 ? 1 : 0;
    const fast = (body.fast ?? 5) * (a === 0 ? 0.6 : 1);
    const t = Math.max(0, phase) * fast;
    f = a >= 2 ? (Math.floor(t) % 2) * 2 : res > 1 ? (Math.floor(t * 2) % 8) / 2 : Math.floor(t) % 4;
  } else {
    const fast = arch === 5 || arch === 12 || arch === 15 ? 9 : 5;
    f = res > 1 ? (Math.floor(Math.max(0, phase) * fast * 2) % 8) / 2 : Math.floor(Math.max(0, phase) * fast) % 4;
  }
  const frontal = view !== 0 && monsterFrontal(arch, bodyId), turn = view === 0 ? 0 : monsterTurn(view, frontal);
  if (turn) f = Math.floor(f);   // every side is built afresh: no in-between frames
  const s = turn ? turnedMonster(turn, frontal, monsterKey(arch, hue, size, f, seed, false, res, trait, hue2, bodyId, a),
    () => drawMonster(Recorder, arch, hue, size, f, seed, res, trait, hue2, bodyId, a, 6)) : remember(res > 1 ? monsterHdCache : monsterCache, monsterKey(arch, hue, size, f, seed, flash, res, trait, hue2, bodyId, a), res > 1 ? 240 : 640,
    () => buildMonster(arch, hue, size, f, seed, flash, res, trait, hue2, bodyId, a));
  if (!body && act >= 2) {
    // Classic bodies: gather (wide and low) for the wind-up, stretch tall into the strike.
    ctx.save();
    if (act === 2) ctx.scale(1.08, 0.92); else ctx.scale(0.93, 1.08);
    blitAt(ctx, s, res);
    ctx.restore();
    return;
  }
  blitAt(ctx, s, res);
}

// ---------------------------------------------------------------- flora

const floraCache = new Map<string, Sprite>();
type Flora = (b: Pix, v: number, r: () => number) => void;

function pine(b: Pix, v: number, leaf: number, snow: number | null, trunk: number) {
  const t = v === 1 ? 1.25 : v === 2 ? 0.8 : 1;
  b.cyl(-1, -5, 2, 5, trunk);
  const tiers = [[8, -5, -14], [6.5, -10, -19], [5, -15, -24]];
  for (const [w, y0, y1] of tiers) {
    const ya = y0 * t, yb = y1 * t;
    b.poly([-w, ya, -w * 0.6, ya - 1, w * 0.6, ya - 1, w, ya, 0, yb], leaf, (x, y) => 0.62 - x * 0.07 - (y - yb) * 0.02);
    if (snow !== null) b.poly([-w * 0.45, (ya + yb) / 2 + 1, 0, yb, w * 0.35, (ya + yb) / 2, 0, (ya + yb) / 2 - 1], snow, (x) => 0.7 - x * 0.05);
  }
}

const FLORA: Record<string, Flora> = {
  // Jungle undergrowth (climates, 2026-12-14): a fern clump, a big-leaved plant, a heliconia in flower.
  jungle(b, v, r) {
    const leaf = b.mat(rampHex('#0c3c1c', '#1c6c2c', '#3ca448', '#8cdc6c')), stem = b.mat(rampHex('#143c1c', '#2c6430', '#4c8c3c', '#88bc5c'));
    if (v === 0) {
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (i - 4) * 0.36 + (r() - 0.5) * 0.15, len = 9 + r() * 5;
        const mx = Math.cos(a) * len * 0.55, my = Math.sin(a) * len * 0.75, ex = Math.cos(a) * len, ey = Math.sin(a) * len * 0.45 + 1;
        b.line(0, -1, mx, my, leaf, 2, 1.8); b.line(mx, my, ex, ey, leaf, 1, 1.2);
      }
      return;
    }
    if (v === 1) {
      b.cyl(-0.8, -12, 1.6, 12, stem);
      for (const [x, y, w, a] of [[-6, -13, 6, 0.15], [6, -15, 6, -0.15], [-4, -20, 5, 0], [5, -8, 5, 0.2]] as const) b.ell(x, y + a * 4, w, 2.4, leaf, { bias: a > 0 ? -0.1 : 0.1 });
      return;
    }
    const red = b.mat(rampHex('#7c0c14', '#d0281c', '#ff7c2c', '#ffe080')), gold = b.mat(rampHex('#7c4c08', '#d0a01c', '#ffe050', '#fffcd0'));
    for (const x of [-4, 0, 4]) { const h = 10 + r() * 8; b.line(x, 0, x + (r() - 0.5) * 2, -h, stem, 1); b.ell(x - 2.5, -h * 0.6, 3.5, 1.4, leaf); }
    for (let i = 0; i < 5; i++) b.ell(-3 + r() * 6, -10 - r() * 8, 1.6, 1.1, i % 2 ? red : gold, { bias: 0.15 });
  },
  round(b, v, r) {
    const bark = b.mat(BARK), leaf = b.mat(rampHex('#1c4c38', '#2e7a44', '#5cac4c', '#a8dc6c')), bloom = b.mat(v === 1 ? CRIMSON : rampHex('#a04c7c', '#e47ca8', '#ffb4cc', '#fff0f4'));
    if (v === 2) {
      b.ell(0, -5, 7.5, 5, leaf);
      b.ell(-3, -7.5, 4, 3.5, leaf, { bias: 0.1 });
      for (let i = 0; i < 4; i++) b.dot(-5 + r() * 10, -8 + r() * 5, bloom, 3, 1);
      return;
    }
    b.cyl(-1.5, -10, 3, 10, bark);
    b.limb(0, -8, 3, -12, 0.6, bark);
    b.ell(-4, -13, 5, 4.5, leaf);
    b.ell(4, -14, 5, 4.5, leaf);
    b.ell(0, -19, 6.5, 5.5, leaf, { bias: 0.08 });
    for (let i = 0; i < (v === 1 ? 4 : 3); i++) b.dot(-6 + r() * 12, -21 + r() * 10, bloom, v === 1 ? 2 : 4, 1);
  },
  pine(b, v) {
    const leaf = b.mat(rampHex('#0c2c2c', '#164c3c', '#2c7448', '#5ca05c'));
    pine(b, v, leaf, null, b.mat(BARK));
    if (v === 2) { const cap = b.mat(CRIMSON); b.ell(5, -2, 2.2, 1.5, cap); b.rect(4.5, -1, 1, 1, b.mat(BONE), 2); }
  },
  snowpine(b, v) {
    pine(b, v, b.mat(rampHex('#14304c', '#1e4c5c', '#346c6c', '#5c9484')), b.mat(WHITE), b.mat(BARK));
  },
  cactus(b, v, r) {
    const g = b.mat(rampHex('#1c4c34', '#34784a', '#5ca85c', '#a0d888'));
    const spine = b.mat(BONE);
    if (v === 2) {
      b.ell(0, -5, 5, 5, g);
      for (const x of [-2.5, 0, 2.5]) b.line(x, -9, x, -1, g, 1);
      b.ell(0, -10, 2, 1.4, b.mat(rampHex('#a03c50', '#e86c78', '#ffacb0', '#fff0e8')));
      return;
    }
    const h = v === 1 ? 22 : 17;
    b.cyl(-2.5, -h, 5, h, g);
    b.ell(0, -h, 2.5, 2, g, { bias: 0.15 });
    b.cyl(-7, -h + 4, 3, 6, g);
    b.ell(-5.5, -h + 4, 1.5, 1.2, g);
    b.cyl(-5, -h + 8, 3, 2.5, g);
    b.cyl(4, -h + 7, 3, 5, g);
    b.ell(5.5, -h + 7, 1.5, 1.2, g);
    b.cyl(2, -h + 10, 3, 2.5, g);
    for (let i = 0; i < 6; i++) b.dot(-2 + r() * 4, -h + 2 + r() * (h - 3), spine, 4, 1);
  },
  reed(b, v, r) {
    if (v === 2) {
      const cap = b.mat(rampHex('#145c6c', '#20a0a8', '#60e0d4', '#e0fff4')), stem = b.mat(rampHex('#3c3c5c', '#6c6c8c', '#a4a4c0', '#dcdcec'));
      for (const [x, h, w] of [[-3, 7, 3.5], [3, 5, 2.5], [0, 10, 4.5]]) { b.cyl(x - 0.5, -h, 1.5, h, stem); b.ell(x, -h, w, w * 0.55, cap, { bias: 0.2 }); }
      return;
    }
    if (v === 1) {
      const bark = b.mat(rampHex('#1c1c24', '#363440', '#565060', '#7c7484')), leaf = b.mat(rampHex('#14281c', '#284434', '#406448', '#6c8c5c')), moss = b.mat(rampHex('#2c3c2c', '#4c6444', '#74905c', '#a4bc7c'));
      b.limb(0, 0, -1, -10, 1.6, bark);
      b.limb(-1, -10, 3, -16, 1.1, bark);
      b.limb(-1, -9, -5, -13, 0.8, bark);
      b.ell(1, -17, 7, 3.5, leaf);
      b.ell(-5, -14, 3.5, 2.5, leaf);
      for (const x of [-6, -2, 3, 6]) b.line(x, -14, x, -9 - r() * 3, moss, 2);
      return;
    }
    const stalk = b.mat(rampHex('#24402c', '#3c6440', '#64904c', '#9cbc6c')), head = b.mat(LEATHER);
    for (let i = 0; i < 6; i++) {
      const x = -5 + i * 2 + (r() - 0.5), h = 8 + r() * 9, lean = (r() - 0.5) * 3;
      b.line(x, 0, x + lean, -h, stalk, 1 + (i % 2));
      if (i % 2 === 0) b.cyl(x + lean - 0.5, -h - 1, 2, 4, head);
    }
  },
  deadtree(b, v, r) {
    const char = b.mat(rampHex('#140c10', '#2c1c1e', '#48302c', '#6c4c40')), ember = b.mat(rampHex('#7c1c08', '#e04c10', '#ffa030', '#fff0a0'));
    if (v === 2) {
      b.poly([-5, 0, -3, -9, 0, -13, 2, -8, 5, 0], char, (x, y) => 0.5 - x * 0.06 - (y + 13) * 0.01);
      b.line(-1, -9, 1, -3, ember, 3);
      b.line(1, -3, 3, -1, ember, 2);
      return;
    }
    const h = v === 1 ? 10 : 16;
    b.limb(0, 0, 0, -h, 1.6, char);
    b.limb(0, -h * 0.55, -6, -h - 2, 0.9, char);
    b.limb(0, -h * 0.75, 5, -h - 4, 0.8, char);
    b.limb(-6, -h - 2, -8, -h - 5, 0.5, char);
    b.limb(0, -h, 1, -h - 6, 0.6, char);
    for (let i = 0; i < 4; i++) b.dot(-1 + r() * 2, -2 - r() * (h - 2), ember, 3 + (i % 2), 1);
    if (v === 1) b.rect(-2, -h - 1, 4, 1, ember, 2);
  },
  coral(b, v, r) {
    if (v === 2) {
      const bark = b.mat(rampHex('#5c3c28', '#8c6440', '#bc9458', '#e8c888')), frond = b.mat(rampHex('#145c4c', '#20906c', '#4cc488', '#a8f0b0'));
      b.limb(0, 0, 2, -12, 1.2, bark);
      b.limb(2, -12, 3, -22, 1, bark);
      for (const [dx, dy] of [[-9, -18], [-7, -26], [3, -29], [10, -24], [11, -18]]) b.line(3, -22, 3 + dx * 0.9, -22 + (dy + 22) * 0.9 + 2, frond, 2, 1.4);
      b.ell(3, -22, 2, 1.6, frond);
      return;
    }
    const pink = b.mat(v === 1 ? rampHex('#7c2c50', '#c8487c', '#f084a8', '#ffd4e0') : rampHex('#8c3c1c', '#e06c34', '#ffa45c', '#ffe4b0'));
    if (v === 1) {
      b.ell(0, -8, 7, 7, pink);
      for (let i = 0; i < 7; i++) b.dot(-5 + r() * 10, -14 + r() * 11, pink, 0, 1);
      b.cyl(-1, -2, 2, 2, pink);
      return;
    }
    const branch = (x: number, y: number, a: number, len: number, d: number) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      b.limb(x, y, ex, ey, 1.1 - d * 0.2, pink);
      if (d < 2) { branch(ex, ey, a - 0.5 - r() * 0.3, len * 0.75, d + 1); branch(ex, ey, a + 0.5 + r() * 0.3, len * 0.75, d + 1); }
      else b.ell(ex, ey, 1.4, 1.4, pink, { bias: 0.2 });
    };
    branch(0, 0, -Math.PI / 2, 7, 0);
  },
  spire(b, v, r) {
    const stone = b.mat(rampHex('#3c3058', '#645478', '#8c7c98', '#c4b4c0')), grass = b.mat(rampHex('#3c4c2c', '#68743c', '#9ca04c', '#d8d07c'));
    if (v === 1) {
      const dark = b.mat(rampHex('#14202c', '#243c3c', '#3c5c4c', '#68845c'));
      b.cyl(-0.5, -3, 1, 3, b.mat(BARK));
      b.ell(0, -13, 3.5, 11, dark);
      return;
    }
    if (v === 2) {
      for (let i = 0; i < 7; i++) b.line(-4 + i * 1.3, 0, -4 + i * 1.3 + 3 + r() * 2, -6 - r() * 5, grass, 2 + (i % 2));
      return;
    }
    b.poly([-5, 0, -4, -12, -2.5, -24, 1.5, -26, 3, -14, 5, 0], stone, (x, y) => 0.6 - x * 0.09 + (y + 26) * -0.004);
    b.line(-1, -20, 0, -8, stone, 1);
    b.ell(0, -26, 3.5, 1.6, grass, { bias: 0.2 });
    b.line(-2, -25, -3, -21, grass, 2);
  },
  crystal(b, v, r) {
    const col = b.mat(v === 1 ? rampHex('#1c3c7c', '#2c78c8', '#64c4f4', '#e4fcff') : rampHex('#5c1460', '#a02c9c', '#e468d4', '#ffd4f8'));
    const base = b.mat(rampHex('#24182c', '#3c2c44', '#5c4864', '#806c88'));
    b.ell(0, -1.5, 6, 2, base);
    const shards = v === 2 ? [[0, 9, 2.5, 0]] : [[-4, 9, 2, -0.35], [3, 12, 2.2, 0.3], [0, 18, 3, 0]];
    for (const [x, h, w, lean] of shards) {
      const tx = x + lean * h, ty = -h - 2;
      b.poly([x - w, -1, x - w + lean * h * 0.8, ty + 3, tx, ty, x + lean * h * 0.8 + w, ty + 3, x + w, -1], col, (px) => px < x + lean * (h / 2) ? 0.85 : 0.25, {});
      b.line(x, -2, tx, ty + 1, col, 4);
    }
    if (v === 2) for (let i = 0; i < 3; i++) b.dot(-5 + r() * 10, -12 - r() * 8, col, 4, 1);
  },
  veil(b, v, r) {
    const bark = b.mat(rampHex('#080c18', '#141c30', '#24304c', '#3c4c6c')), leaf = b.mat(rampHex('#0c1430', '#1c2c54', '#2c4878', '#486ca0')), glow = b.mat(rampHex('#0c6c5c', '#1cb498', '#5cf0c8', '#e4fff4'));
    if (v === 1) {
      b.poly([-3, 0, -2.5, -16, 0, -19, 2.5, -16, 3, 0], bark, (x) => 0.6 - x * 0.12);
      b.line(0, -15, 0, -4, glow, 3);
      b.line(-1, -11, 1, -11, glow, 3);
      b.dot(0, -17, glow, 4, 1);
      return;
    }
    if (v === 2) {
      for (let i = 0; i < 5; i++) { const x = -4 + i * 2; const h = 5 + r() * 7; b.line(x, 0, x + 1, -h, leaf, 2); b.dot(x + 1, -h - 1, glow, 4, 1); }
      return;
    }
    b.limb(0, 0, -1, -9, 1.5, bark);
    b.limb(-1, -9, 2, -15, 1, bark);
    b.ell(1, -17, 7.5, 4, leaf);
    b.ell(-4, -14, 4, 2.5, leaf);
    for (const x of [-6, -3, 1, 4, 7]) { const len = 3 + r() * 5; b.line(x, -14, x, -14 + len, glow, 2); b.dot(x, -13 + len, glow, 4, 1); }
  },
};

export function tree(ctx: Context, x: number, y: number, scale: number, biome: number, variation: number) {
  const bi = ((Math.floor(biome) % BIOMES.length) + BIOMES.length) % BIOMES.length;
  const flora = BIOMES[bi].flora;
  const v = (variation >>> 5) % 3;
  const seed = (variation >>> 9) & 3;
  const s = remember(floraCache, `${flora}|${v}|${seed}`, 160, () => {
    const b = new Pix(36, 38, 18, 35);
    FLORA[flora](b, v, rng(seed * 977 + v * 31 + 5));
    return sprite(b);
  });
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((variation >>> 12) & 1 ? -scale : scale, scale);
  blit(ctx, s);
  ctx.restore();
}

// ---------------------------------------------------------------- rocks

const ROCKS = [
  rampHex('#3c4c4c', '#647468', '#94a088', '#c8ccac'),
  rampHex('#28343c', '#44545c', '#687c78', '#98ac98'),
  rampHex('#6c4430', '#a46c44', '#d09c64', '#f4d094'),
  rampHex('#28283c', '#44445c', '#686480', '#9490a4'),
  rampHex('#4c5c84', '#7c90b4', '#b4c4dc', '#f0f8ff'),
  rampHex('#140c14', '#2c1c24', '#4c3438', '#745450'),
  rampHex('#7c6c5c', '#b4a084', '#dccca4', '#fff4d8'),
  rampHex('#3c3058', '#645478', '#8c7c98', '#c4b4c0'),
  rampHex('#28183c', '#48305c', '#6c4c80', '#9c7ca8'),
  rampHex('#0c141c', '#1c2a38', '#304454', '#4c6474'),
  // Climates (2026-12-14): mossy jungle stone, red sandstone, canyon strata, granite, grey shingle.
  rampHex('#1c3424', '#34543c', '#5c7c54', '#94b07c'),
  rampHex('#5c1c10', '#9c3c20', '#d0683c', '#f4a870'),
  rampHex('#5c2c1c', '#a45c34', '#d8945c', '#f8dcac'),
  rampHex('#3c4048', '#6c7078', '#a0a4ac', '#e0e4ec'),
  rampHex('#383c40', '#5c6064', '#8c9094', '#c4c8c8'),
];
const rockCache = new Map<string, Sprite>();

export function rock(ctx: Context, biome: number, variation: number) {
  const bi = ((Math.floor(biome) % BIOMES.length) + BIOMES.length) % BIOMES.length;
  const v = (variation >>> 3) % 3;
  const s = remember(rockCache, `${bi}|${v}`, 60, () => {
    const b = new Pix(22, 16, 11, 14);
    const st = b.mat(ROCKS[bi]);
    const [r, g, bl] = BIOMES[bi].turf;
    const [h, sa, l] = rgbHsl([r, g, bl]);
    const tuft = b.mat(ramp(h, Math.max(0.3, sa), clamp(l, 0.35, 0.6)));
    if (v === 0) {
      b.ell(0, -3.5, 5.5, 4, st);
      b.ell(-0.5, -1, 5.5, 1.5, st, { rim: false, bias: -0.35 });
      b.line(1, -6, 2, -3, st, 1);
      if (bi === 4) b.ell(-1, -6, 3.5, 1.4, b.mat(WHITE), { rim: false, bias: 0.3 });
    } else if (v === 1) {
      b.ell(-3, -2, 3, 2.2, st);
      b.ell(3, -1.5, 2.2, 1.6, st);
      b.line(-1, 0, -1, -3, tuft, 2);
      b.line(0, 0, 1, -4, tuft, 3);
    } else {
      // A flat slab. Its grass grows out beside it, not under it: tufts under each end read as four legs, and
      // pale slabs on legs were the "sheep" in the meadows (Todd 2026-12-13). A crack and a chipped lump make it stone.
      b.ell(0, -1.5, 6, 1.8, st, { bias: 0.1 });
      b.ell(-2.5, -2.6, 2.6, 1.2, st, { bias: 0.3 });
      b.line(1, -3, 3, -1, st, 1);
      for (const x of [-8, -7, 7, 8]) b.line(x, 0, x + (x > 0 ? 1 : -1), -2 - (x & 1), tuft, 2 + (x & 1));
      if (bi === 5) b.dot(1, -2, b.mat(rampHex('#7c1c08', '#e04c10', '#ffa030', '#fff0a0')), 3, 1);
      if (bi === 8 || bi === 9) b.dot(-1, -2, b.mat(bi === 8 ? EYES[4] : EYES[2]), 4, 1);
    }
    return sprite(b);
  });
  blit(ctx, s);
}

// ---------------------------------------------------------------- chest

const CHEST_TIERS: [RGB[], RGB[]][] = [
  [rampHex('#3c2020', '#6c3c2c', '#9c5c38', '#c8844c'), rampHex('#24242c', '#44444c', '#686874', '#9494a0')],
  [rampHex('#2c1c1c', '#543024', '#7c4830', '#a46840'), METAL],
  [METAL, rampHex('#18305c', '#2c5ca0', '#4c8cd4', '#9ccaf4')],
  [rampHex('#4a1422', '#842838', '#bc4048', '#e8706a'), GOLD],
  [rampHex('#103830', '#206c58', '#38a078', '#7cd4a4'), GOLD],
  [rampHex('#1c386c', '#3474b4', '#68b4e4', '#d0f4ff'), WHITE],
  [rampHex('#1c1424', '#382640', '#5a3c64', '#86608c'), CRIMSON],
  [rampHex('#24104a', '#4a2a8a', '#7a54c8', '#b8a0f4'), GOLD],
];
const chestCache = new Map<string, Sprite>();

/** `empty`: an opened chest already looted (no gold inside); it stays where it was (world.ts). */
export function chest(ctx: Context, open = false, tier = 1, empty = false) {
  const t = clamp(Math.floor(tier) || 1, 1, 8) - 1;
  empty &&= open;
  const s = remember(chestCache, `${t}|${open}|${empty}`, 32, () => {
    const b = new Pix(28, 28, 14, 25);
    const body = b.mat(CHEST_TIERS[t][0]);
    const band = b.mat(CHEST_TIERS[t][1]);
    const gold = b.mat(GOLD);
    const dark = b.mat(rampHex('#100c18', '#241c30', '#3c3048', '#5c4c68'));
    if (open) {
      b.cyl(-10, -20, 20, 6, body, { bias: -0.2 });
      b.cyl(-8, -20, 2, 6, band);
      b.cyl(6, -20, 2, 6, band);
      b.rect(-9, -14, 18, 3, dark, 1);
      if (!empty) for (let i = 0; i < 5; i++) b.dot(-7 + i * 3.2, -13 - (i % 2), gold, 3 + (i % 2), 2);
    }
    b.cyl(-10, -10, 20, 10, body);
    b.line(-9, -6, 8, -6, body, 1);
    b.cyl(-8, -10, 2, 10, band);
    b.cyl(6, -10, 2, 10, band);
    b.rect(-10, -1, 20, 1, band, 1);
    if (!open) {
      b.cyl(-10, -15, 20, 5, body, { bias: 0.1 });
      b.ell(-0.5, -14.5, 9.8, 1.8, body, { rim: false, bias: 0.25 });
      b.cyl(-8, -16, 2, 6, band);
      b.cyl(6, -16, 2, 6, band);
      b.rect(-10, -10, 20, 1, band, 1);
    }
    b.cyl(-2, open ? -10 : -12, 4, 5, gold);
    b.rect(-1, open ? -8 : -10, 1, 2, dark, 0);
    if (t >= 4) { b.dot(-9, -8, gold, 4, 1); b.dot(8, -8, gold, 4, 1); }
    return sprite(b);
  });
  blit(ctx, s);
  if (t >= 5 && !open) {
    const tw = Math.floor(performance.now() / 160) % 6;
    if (tw < 2) box(ctx, '#ffffff', -7 + tw * 9, -16 + tw * 4, 1, 1);
  }
}

// ---------------------------------------------------------------- camp

let campBase: Sprite | null = null;
const flameCache: Sprite[] = [];

function buildFlame(f: number): Sprite {
  const b = new Pix(20, 22, 10, 20);
  const fire = b.mat(rampHex('#a8200c', '#e8501c', '#ffa83c', '#fff4b0'));
  const core = b.mat(rampHex('#e8701c', '#ffb43c', '#ffe47c', '#ffffff'));
  const w = [0, 1, -1][f];
  b.poly([-6, 0, -5 + w, -7, -3, -4, -1 - w, -14, 1, -6, 3 + w, -11, 4, -4, 6, 0], fire, (x, y) => 0.25 - y * 0.05 - Math.abs(x) * 0.04, { rim: false });
  b.poly([-3, 0, -1 + w, -8, 1, -4, 2 - w, -7, 3, 0], core, (x, y) => 0.5 - y * 0.06, { rim: false });
  return { c: b.canvas(), ox: b.ox, oy: b.oy };
}

export function camp(ctx: Context) {
  if (!campBase) {
    const b = new Pix(48, 30, 0, 0);
    const glow = b.mat(rampHex('#3c3c34', '#5c5440', '#8c7448', '#c09c58'));
    const stone = b.mat(rampHex('#2c3038', '#525864', '#848c94', '#bcc4c4'));
    const wood = b.mat(BARK);
    b.ell(24, 25.5, 17, 3.5, glow, { rim: false, bias: -0.1 });
    b.limb(15, 25, 33, 21, 1.6, wood);
    b.limb(16, 21, 33, 25.5, 1.6, wood);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.05 + i * 0.15);
      b.ell(24 + Math.cos(a) * 12, 24 + Math.sin(a) * 2.8, 2.3, 1.8, stone);
    }
    b.ell(11, 23.5, 2.3, 1.8, stone);
    b.ell(37, 23.5, 2.3, 1.8, stone);
    b.outline();
    campBase = { c: b.canvas(), ox: 0, oy: 0 };
    for (let f = 0; f < 3; f++) flameCache.push(buildFlame(f));
  }
  const now = performance.now();
  const f = Math.floor(now / 110) % 3;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(campBase.c, 0, 0);
  const fl = flameCache[f];
  ctx.drawImage(fl.c, 24 - fl.ox, 23 - fl.oy);
  for (let i = 0; i < 3; i++) {
    const t = ((now / 900 + i / 3) % 1);
    box(ctx, t < 0.5 ? '#ffe48c' : '#e8701c', 22 + Math.sin(i * 2.3 + t * 6) * 4, 10 - t * 10, 1, 1);
  }
}

// ---------------------------------------------------------------- spell effects

const FX_SEEDS = { fire: 1, ice: 2, storm: 3, holy: 4, shadow: 5, earth: 6, slash: 7 } as const;
const fxParticles = new Map<string, number[]>();

function particles(el: string, n: number) {
  return remember(fxParticles, el, 16, () => {
    const r = rng(FX_SEEDS[el as keyof typeof FX_SEEDS] * 4999);
    return Array.from({ length: n * 4 }, r);
  });
}

/** Element burst centred on the origin (the target's middle), about 30px tall; t runs 0..1. */
export function spellFx(ctx: Context, element: 'fire' | 'ice' | 'storm' | 'holy' | 'shadow' | 'earth' | 'slash', t: number) {
  t = clamp(t, 0, 1);
  const fade = t < 0.75 ? 1 : (1 - t) / 0.25;
  const P = particles(element, 16);
  ctx.save();
  ctx.globalAlpha = fade;
  const px = (c: string, x: number, y: number, w = 1, h = 1) => box(ctx, c, x, y, w, h);

  if (element === 'fire') {
    const pal = ['#fff6b0', '#ffc048', '#f06a28', '#b82c24', '#4c3040'];
    const grow = Math.min(1, t * 3);
    for (let j = 0; j < 6; j++) {
      const w = Math.max(1, Math.round((7 - j) * 1.6 * grow * (1 - t * 0.4)));
      const flick = Math.round(Math.sin(t * 40 + j) * 1);
      px(pal[Math.min(4, Math.floor(j / 2 + t * 2))], -w / 2 + flick, 8 - j * 3 - t * 6, w, 3);
    }
    for (let i = 0; i < 16; i++) {
      const a = P[i * 4] * Math.PI * 2, d = (4 + P[i * 4 + 1] * 10) * Math.min(1, t * 2.5);
      const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.6 - t * 14 * P[i * 4 + 2];
      const sz = t < 0.5 ? 3 : 2;
      px(pal[Math.min(4, Math.floor(t * 4 + P[i * 4 + 3]))], x - 1, y - 1, sz, sz);
    }
  } else if (element === 'ice') {
    const shard = (x: number, y: number, h: number) => {
      px('#2c5ca8', x - 2, y - h / 2 + 1, 5, h - 2);
      px('#8cd0f4', x - 1, y - h / 2, 3, h);
      px('#e8f8ff', x - 1, y - h / 2 + 1, 1, h - 3);
    };
    if (t < 0.5) {
      const d = 16 * (1 - t / 0.5);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; shard(Math.cos(a) * d, Math.sin(a) * d * 0.8, 7); }
      const h = Math.round(20 * t / 0.5);
      if (h > 2) shard(0, 4 - h / 2, h);
    } else {
      shard(0, -6, 20);
      const d = (t - 0.5) * 34;
      for (let i = 0; i < 12; i++) {
        const a = P[i * 4] * Math.PI * 2;
        px(i % 2 ? '#e8f8ff' : '#8cd0f4', Math.cos(a) * d * (0.6 + P[i * 4 + 1]), Math.sin(a) * d * 0.8 - 4, 2, 2);
      }
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; px('#c4ecff', Math.cos(a) * d * 0.7, 10 + Math.sin(a) * d * 0.2, 1, 1); }
    }
  } else if (element === 'storm') {
    const on = Math.floor(t * 14) % 3 !== 2 && t < 0.8;
    if (on) {
      const r = rng(1 + Math.floor(t * 10) * 71);
      let x = Math.round((r() - 0.5) * 6), y = -28;
      while (y < 8) {
        const nx = x + Math.round((r() - 0.5) * 8), ny = y + 4 + Math.round(r() * 3);
        const steps = ny - y;
        for (let s = 0; s < steps; s++) {
          const cx = Math.round(x + (nx - x) * s / steps);
          px('#f8d040', cx - 1, y + s, 3, 1);
          px('#ffffff', cx, y + s, 1, 1);
        }
        x = nx; y = ny;
      }
      px('#fff4b0', -3, 6, 7, 2);
      px('#ffffff', -1, 6, 3, 1);
    }
    const d = t * 18;
    for (let i = 0; i < 10; i++) {
      const a = Math.PI + P[i * 4] * Math.PI;
      px(i % 2 ? '#fff4b0' : '#80c8ff', Math.cos(a) * d * (0.5 + P[i * 4 + 1]), 8 + Math.sin(a) * d * 0.5, 1, 2);
    }
  } else if (element === 'holy') {
    const w = Math.round(10 * Math.sin(Math.PI * Math.min(1, t * 1.3)));
    if (w > 0) {
      ctx.globalAlpha = fade * 0.45;
      px('#fff0a8', -w / 2 - 2, -30, w + 4, 42);
      ctx.globalAlpha = fade * 0.8;
      px('#fffbe0', -w / 2, -30, w, 42);
      ctx.globalAlpha = fade;
      px('#ffffff', -1, -30, 2, 42);
    }
    for (let i = 0; i < 9; i++) {
      const x = (P[i * 4] - 0.5) * 22, y = 12 - ((t * 30 + P[i * 4 + 1] * 30) % 30);
      px('#fff4b0', x - 1, y, 3, 1);
      px('#fff4b0', x, y - 1, 1, 3);
      px('#ffffff', x, y, 1, 1);
    }
    const rr = t * 16;
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; px('#ffe48c', Math.cos(a) * rr, 11 + Math.sin(a) * rr * 0.25, 1, 1); }
  } else if (element === 'shadow') {
    const core = Math.round(2 + t * 6);
    px('#1c0c2c', -core, -core, core * 2, core * 2);
    px('#4c1c6c', -core + 1, -core + 1, core * 2 - 2, core * 2 - 2);
    px('#120818', -core + 2, -core + 2, Math.max(1, core * 2 - 4), Math.max(1, core * 2 - 4));
    const rr = 16 * (1 - t);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + t * 7;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.8;
      px('#2c1040', x - 2, y - 2, 4, 4);
      px('#9a5ad8', x - 1, y - 1, 2, 2);
      px('#e0b4ff', x - 1, y - 1, 1, 1);
    }
    if (t > 0.7) {
      const d = (t - 0.7) * 50;
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.4; px('#b07ae8', Math.cos(a) * d, Math.sin(a) * d * 0.8, 2, 2); }
    }
  } else if (element === 'earth') {
    const rise = t < 0.7 ? Math.min(1, t * 4) : 1 - (t - 0.7) / 0.3;
    const xs = [-10, -5, 0, 5, 10];
    xs.forEach((x0, i) => {
      const h = Math.round((8 + P[i * 4] * 10 + (i === 2 ? 6 : 0)) * rise);
      for (let row = 0; row < h; row++) {
        const w = Math.max(1, Math.round((h - row) / h * 5));
        const y = 12 - row;
        px('#3c2820', x0 - Math.floor(w / 2) - 1, y, w + 2, 1);
        px(row > h - 3 ? '#e8c894' : '#a07448', x0 - Math.floor(w / 2), y, w, 1);
        px('#d0a46c', x0 - Math.floor(w / 2), y, 1, 1);
      }
    });
    for (let i = 0; i < 8; i++) {
      const vx = (P[i * 4 + 1] - 0.5) * 30, vy = -20 - P[i * 4 + 2] * 14;
      const x = vx * t, y = 10 + vy * t + 40 * t * t;
      px('#3c2820', x - 1, y - 1, 3, 3);
      px('#a07448', x - 1, y - 1, 2, 2);
    }
  } else {
    const slashLine = (x0: number, y0: number, x1: number, y1: number, prog: number, glow: string) => {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) * prog);
      const len = Math.hypot(x1 - x0, y1 - y0);
      for (let i = 0; i < n; i++) {
        const x = x0 + (x1 - x0) * i / len, y = y0 + (y1 - y0) * i / len;
        const thick = Math.sin(Math.PI * i / Math.max(1, len)) * 2.5;
        px(glow, x - thick, y - thick, thick * 2 + 1, thick * 2 + 1);
        px('#ffffff', x, y, 1, 1);
      }
    };
    slashLine(-13, -13, 13, 13, Math.min(1, t * 4), '#a0e8ff');
    if (t > 0.18) slashLine(13, -11, -11, 13, Math.min(1, (t - 0.18) * 4), '#ffe48c');
    if (t > 0.3) for (let i = 0; i < 8; i++) {
      const a = P[i * 4] * Math.PI * 2, d = (t - 0.3) * 30;
      px('#ffffff', Math.cos(a) * d, Math.sin(a) * d, 1, 1);
    }
  }
  ctx.restore();
}
