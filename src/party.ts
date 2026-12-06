// The party on screen: formation, equipped gear drawn on the heroes, and battle animation
// (weapon wind-up / swing / follow-through, shield blocks, hit flashes, projectiles).
// Purely visual: nothing here changes the economy or battle outcomes. world.ts calls
// partyFrame() once per frame, places each hero at partySide()/partyFwd(), and calls
// drawHero(), foePose(), foeHits() and drawShots() from its draw pass.
// No per-frame allocations beyond the canvas API itself: all scratch state is preallocated.
import { armorLook, box, heroBody, heroHand, ink, item } from './art';
import { gearType, jobs, type Game } from './economy';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;
const ease = (t: number) => t * t * (3 - 2 * t);

/** The parts of world.ts's Battle that the animation reads. */
export interface BattleView {
  elapsed: number; hp: number; done: number; flash: number;
  swing: number[]; cast: number[]; actions: number[];
  foe: { boss: boolean; look: { size: number; seed: number } };
}

// ---- formation ------------------------------------------------------------------------
// World units (the road is ~2 units wide). 1.0 had 0.55 between heroes; they now walk 0.8
// apart in a zig-zag and fan out into a shallow arc around the foe when a fight starts.
export const FORMATION = {
  walkSpacing: 0.8,
  walkStagger: 0.3,
  fightSpacing: 0.9,
  fightArc: 0.22,
  /** Forward step (world units) at the moment a melee blow lands. */
  lunge: 0.45,
} as const;

/**
 * In the boat (1.1 sphere world) the heroes sit in a row, BOAT_SEAT_PX apart in sprite
 * pixels. A hero is ~12px wide, so the outer heroes reach 1.5 * 13 + 7 = 26.5px from the
 * centre; the hull below is BOAT_HALF = 31px (62px wide, up from 52px) so nobody stands
 * in the water. world.ts should use these instead of its own seat spacing / boat sprite.
 */
export const BOAT_SEAT_PX = 13;
export const BOAT_HALF = 31;
export const boatSeat = (i: number) => (i - 1.5) * BOAT_SEAT_PX;

let blend = 0;           // 0 = walking formation, 1 = fighting formation
let lastClock = 0;
let scene: BattleView | null = null;

/** Call once per frame before placing heroes. */
export function partyFrame(clock: number, g: Game, b: BattleView | null) {
  gameRef = g;
  const dt = clamp(clock - lastClock, 0, 0.1);
  lastClock = clock;
  blend += ((b ? 1 : 0) - blend) * Math.min(1, dt * 5);
  if (Math.abs(blend - (b ? 1 : 0)) < 0.002) blend = b ? 1 : 0;
  scene = b;
  shotKind.fill(0);
  foeSeen = false;
}

export function partySide(i: number) {
  const k = i - 1.5;
  return k * (FORMATION.walkSpacing + (FORMATION.fightSpacing - FORMATION.walkSpacing) * blend);
}

export function partyFwd(i: number, b: BattleView | null) {
  const walk = -(i % 2) * FORMATION.walkStagger;
  const fight = Math.abs(i - 1.5) * FORMATION.fightArc - 0.18;
  let z = walk + (fight - walk) * blend;
  if (b) {
    const m = melee(b, i);
    if (m >= 0 && !ranged(i)) z += lungeCurve(m) * FORMATION.lunge;
    z -= recoil(b, i) * 0.12;
  }
  return z;
}

// ---- timing ----------------------------------------------------------------------------
const SWING = 0.42;      // seconds for wind-up -> swing -> follow-through
const CAST = 0.5;
const STRIKE_START = 1.3;
const STRIKE_EVERY = 2.1;
const STRIKE_TIME = 0.55;

/** Progress 0..1 of the hero's current melee animation, or -1. */
function melee(b: BattleView, i: number) {
  const t = b.swing[i];
  if (t >= SWING || b.cast[i] < t) return -1;
  return t / SWING;
}

function casting(b: BattleView, i: number) {
  const t = b.cast[i];
  if (t >= CAST || b.swing[i] < t) return -1;
  return t / CAST;
}

function lungeCurve(t: number) {
  if (t < 0.25) return -0.25 * ease(t / 0.25);
  if (t < 0.45) return -0.25 + 1.25 * ease((t - 0.25) / 0.2);
  return 1 - ease((t - 0.45) / 0.55);
}

function mix32(a: number, b: number) {
  let v = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  v = Math.imul(v ^ v >>> 15, 0x2c1b3c6d);
  return (v ^ v >>> 13) >>> 0;
}

/**
 * Cosmetic foe attacks: every STRIKE_EVERY s the foe lunges at one hero, who blocks with a
 * shield or flinches. Heroes have no HP in Idle Fantasy, so this never changes the outcome.
 * Writes the target and progress (0..1) into strike[]; returns false when none is active.
 */
const strike = { target: -1, u: 0 };
function foeStrike(b: BattleView) {
  strike.target = -1;
  if (b.done > 0 || b.hp <= 0) return false;
  const e = b.elapsed - STRIKE_START;
  if (e < 0) return false;
  const n = Math.floor(e / STRIKE_EVERY);
  const u = (e - n * STRIKE_EVERY) / STRIKE_TIME;
  if (u >= 1) return false;
  strike.target = mix32(b.foe.look.seed, n) % 4;
  strike.u = u;
  return true;
}

/** 0..1 reaction strength for hero i (impact happens at u = 0.45). */
function recoil(b: BattleView, i: number) {
  if (!foeStrike(b) || strike.target !== i || strike.u < 0.45) return 0;
  return 1 - (strike.u - 0.45) / 0.55;
}

// ---- gear lookups (cached canvases from art.ts) ---------------------------------------
let gameRef: Game | null = null;
function weaponOf(i: number) { return gameRef ? gearType(gameRef, i * 3) : 'sword'; }
function ranged(i: number) {
  const w = weaponOf(i);
  return w === 'staff' || (w === 'dagger' && scene !== null && scene.actions[i] % 2 === 1);
}

const TIER_GLOW = ['#fff6d0', '#fff6d0', '#a8e8ff', '#ffe48c', '#9ff0d8', '#e0b4ff', '#ff9ac8', '#ffffff'];

// ---- projectile / screen-space scratch (preallocated) -------------------------------------
const shotKind = new Uint8Array(4);          // 0 none, 1 thrown knife, 2 arcane bolt, 3 spell bolt
const shotProg = new Float32Array(4);
const shotX = new Float32Array(4);
const shotY = new Float32Array(4);
const shotImg: (HTMLCanvasElement | null)[] = [null, null, null, null];
const shotColor: string[] = ['', '', '', ''];
let foeX = 0, foeY = 0, foeK = 1, foeSeen = false;

// ---- hero ------------------------------------------------------------------------------------
/** Draw hero i at the current origin (feet), with gear and battle animation. */
export function drawHero(ctx: Ctx, g: Game, i: number, b: BattleView | null, clock: number) {
  const job = g.heroes[i].job;
  const wType = gearType(g, i * 3);
  const weapon = item(g, i * 3, g.gear[i * 3], false);
  const armorRow = g.gear[i * 3 + 1];
  const look = armorLook(armorRow);
  const hasShield = gearType(g, i * 3 + 1) === 'shield';
  const m = b ? melee(b, i) : -1;
  const c = b ? casting(b, i) : -1;
  const r = b ? recoil(b, i) : 0;
  const blocking = r > 0 && hasShield;
  const hurt = r > 0 && !hasShield;

  box(ctx, '#00000038', -6, -1, 12, 3);
  ctx.save();
  // Recoil: pushed back (down-screen) and a 1px shake; blocking only braces.
  if (r > 0) ctx.translate(hurt ? ((Math.floor(clock * 40) & 1) ? 1 : -1) * Math.round(r) : 0, Math.round(r * (hurt ? 3 : 1)));

  let p: number;
  if (c >= 0) p = 4;
  else if (m >= 0) p = m < 0.25 && wType !== 'spear' && wType !== 'dagger' ? 4 : m < 0.8 ? 5 : 0;
  else if (blocking) p = 5;
  else p = b ? 0 : Math.floor(Math.max(0, clock + i / 11) * 8) % 4;
  if (m >= 0 && m >= 0.25 && m < 0.6) ctx.translate(0, -1);

  heroBody(ctx, job, p, look, hurt && r > 0.6);
  // Shield strapped to the left arm (we see the party from behind, so it sits at the side).
  const shieldImg = hasShield ? item(g, i * 3 + 1, armorRow, false) : null;
  if (shieldImg && !blocking) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(shieldImg, -14, -17 + (p < 4 ? (p & 1) : 0), 12, 12);
  }
  if (look >= 5) {
    const tw = Math.floor(clock * 6 + i * 3) % 12;
    if (tw < 3) box(ctx, '#ffffff', -5 + tw * 4, -16 + tw, 1, 1);
  }

  // ---- weapon ----
  const [hx, hy0] = heroHand(p);
  let hy = hy0;
  let angle = 0;
  let offX = 0, offY = 0;
  let show = true;
  let smearFrom = 0, smearTo = 0;
  const tierGlow = TIER_GLOW[clamp(g.gear[i * 3].tier, 1, 7)];
  if (c >= 0) {
    angle = -Math.PI / 4;
  } else if (m >= 0) {
    if (wType === 'spear') {
      angle = -Math.PI / 4;
      offY = m < 0.25 ? 4 * ease(m / 0.25) : m < 0.42 ? 4 - 15 * ease((m - 0.25) / 0.17) : -11 + 11 * ease((m - 0.42) / 0.58);
    } else if (wType === 'dagger') {
      if (b && b.actions[i] % 2 === 1) {
        // Throw: wind up, release at 0.3, a fresh knife appears for the follow-through.
        angle = m < 0.3 ? -1.6 * ease(m / 0.3) : 0.4;
        show = m < 0.3 || m > 0.7;
        if (m >= 0.3 && m < 0.75) {
          shotKind[i] = 1; shotProg[i] = (m - 0.3) / 0.45; shotImg[i] = weapon;
        }
      } else {
        // Two quick stabs.
        const u = m < 0.5 ? m / 0.5 : (m - 0.5) / 0.5;
        angle = -Math.PI / 4 + 0.35;
        offY = -7 * Math.sin(Math.PI * u);
        offX = m < 0.5 ? 0 : -2;
      }
    } else if (wType === 'staff') {
      angle = -Math.PI / 4;
      offY = m < 0.3 ? -3 * ease(m / 0.3) : -3 + 3 * ease((m - 0.3) / 0.7);
      if (m >= 0.3 && m < 0.75) {
        shotKind[i] = 2; shotProg[i] = (m - 0.3) / 0.45; shotColor[i] = jobs[job].color;
      }
    } else {
      // Sword / axe: overhead wind-up, fast arc, follow-through that settles.
      if (m < 0.25) angle = -2.1 * ease(m / 0.25);
      else if (m < 0.45) { const u = ease((m - 0.25) / 0.2); angle = -2.1 + 3.8 * u; smearFrom = -2.1; smearTo = angle; }
      else angle = 1.7 - 1.5 * ease((m - 0.45) / 0.55);
      if (wType === 'axe' && m >= 0.25) offY = 1;
    }
  } else if (blocking) {
    angle = 0.5;
  }

  if (show) {
    ctx.save();
    ctx.translate(hx + offX, hy + offY);
    ctx.rotate(angle);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(weapon, -4.5, -13.5, 18, 18);
    ctx.restore();
  }
  // Smear arc behind the blade tip (sword / axe).
  if (smearTo > smearFrom) {
    ctx.globalAlpha = 0.6;
    for (let k = 0; k <= 6; k++) {
      const a = smearFrom + (smearTo - smearFrom) * k / 6 - Math.PI / 4;
      const rr = 13;
      box(ctx, k > 3 ? '#ffffff' : tierGlow, hx + Math.cos(a) * rr * 0.9 + 4, hy + Math.sin(a) * rr - 2, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  // Spear tip glint at full extension.
  if (m >= 0.36 && m < 0.5 && wType === 'spear') {
    const tx = hx + offX, ty = hy + offY - 16;
    box(ctx, tierGlow, tx - 3, ty, 7, 1);
    box(ctx, tierGlow, tx, ty - 3, 1, 7);
    box(ctx, '#ffffff', tx - 1, ty - 1, 3, 3);
  }
  // Staff orb charging, and the spell flare from the existing cast pose.
  if ((wType === 'staff' && m >= 0 && m < 0.35) || c >= 0) {
    const k = c >= 0 ? Math.min(1, c * 3) : m / 0.35;
    // Tip of an upright (-45deg) weapon icon: (12, -12) rotated -> (0, -17).
    const sx = hx + offX, sy = hy + offY - 17;
    const rr = 1 + Math.round(k * 2) + (Math.floor(clock * 14) & 1);
    ctx.globalAlpha = 0.5;
    box(ctx, jobs[job].color, sx - rr, sy - 1, rr * 2 + 1, 3);
    box(ctx, jobs[job].color, sx - 1, sy - rr, 3, rr * 2 + 1);
    ctx.globalAlpha = 0.95;
    box(ctx, '#fff4c8', sx - rr - 1, sy, rr * 2 + 3, 1);
    box(ctx, '#fff4c8', sx, sy - rr - 1, 1, rr * 2 + 3);
    box(ctx, '#ffffff', sx - 1, sy - 1, 3, 3);
    ctx.globalAlpha = 1;
    if (c >= 0.25 && c < 0.7 && job === 3) { shotKind[i] = 3; shotProg[i] = (c - 0.25) / 0.45; shotColor[i] = '#e6d2ff'; }
  }

  // Shield raised to block.
  if (shieldImg && blocking) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(shieldImg, -10, -26, 15, 15);
    if (r > 0.65) {
      box(ctx, '#ffffff', -4, -29, 3, 3);
      box(ctx, '#fff4b0', -7, -28, 9, 1);
      box(ctx, '#fff4b0', -3, -32, 1, 9);
    }
  }
  if (hurt && r > 0.5) {
    box(ctx, '#ff5a5a', -6, -24, 2, 2);
    box(ctx, '#ffd0d0', 4, -20, 2, 2);
    box(ctx, '#ff5a5a', 1, -27, 1, 1);
  }

  // Remember where the shot leaves from, in screen space, for drawShots().
  if (shotKind[i]) {
    const t = ctx.getTransform();
    const lx = hx + offX + (wType === 'dagger' ? 6 : 0), ly = hy + offY + (wType === 'dagger' ? -10 : -17);
    shotX[i] = t.a * lx + t.c * ly + t.e;
    shotY[i] = t.b * lx + t.d * ly + t.f;
  }
  ctx.restore();
}

// ---- foe -------------------------------------------------------------------------------------
/** Apply the foe's lunge / knockback to the current transform and remember its screen spot. */
export function foePose(ctx: Ctx, b: BattleView) {
  let dx = 0, dy = 0;
  if (foeStrike(b)) {
    const u = strike.u;
    const k = u < 0.45 ? ease(u / 0.45) : 1 - ease((u - 0.45) / 0.55);
    dy = 7 * k;
    dx = (strike.target - 1.5) * 3 * k;
  }
  if (b.flash > 0) dy -= 2;
  ctx.translate(Math.round(dx), Math.round(dy));
  const t = ctx.getTransform();
  const size = b.foe.look.size;
  const mid = size === 3 ? -22 : size === 2 ? -15 : -11;
  foeX = t.c * mid + t.e;
  foeY = t.d * mid + t.f;
  foeK = t.a;
  foeSeen = true;
}

/** Impact sparks on the foe where each melee blow lands (foe-local coordinates). */
export function foeHits(ctx: Ctx, b: BattleView) {
  const size = b.foe.look.size;
  const mid = size === 3 ? -22 : size === 2 ? -15 : -11;
  for (let i = 0; i < 4; i++) {
    const m = melee(b, i);
    if (m < 0.38 || m > 0.62 || ranged(i)) continue;
    const u = (m - 0.38) / 0.24;
    const x = Math.round((i - 1.5) * 5);
    const y = mid + ((i * 5) % 7) - 3;
    const rr = Math.round(2 + u * 5);
    ctx.globalAlpha = 1 - u * 0.7;
    box(ctx, '#ffffff', x - 1, y - 1, 3, 3);
    box(ctx, '#ffe48c', x - rr, y, rr * 2 + 1, 1);
    box(ctx, '#ffe48c', x, y - rr, 1, rr * 2 + 1);
    box(ctx, '#fff6d0', x - rr + 1, y - rr + 1, 1, 1);
    box(ctx, '#fff6d0', x + rr - 1, y + rr - 1, 1, 1);
    ctx.globalAlpha = 1;
  }
}

// ---- projectiles (screen space, drawn after all sprites) -------------------------------------
export function drawShots(ctx: Ctx) {
  if (!foeSeen || !scene) return;
  for (let i = 0; i < 4; i++) {
    const kind = shotKind[i];
    if (!kind) continue;
    const t = clamp(shotProg[i], 0, 1);
    const x = shotX[i] + (foeX - shotX[i]) * t;
    const y = shotY[i] + (foeY - shotY[i]) * t - Math.sin(Math.PI * t) * (kind === 1 ? 10 : 4);
    if (kind === 1) {
      const img = shotImg[i];
      if (!img) continue;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.rotate(t * 14);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, -6, -6, 12, 12);
      ctx.restore();
      if (t > 0.92) { box(ctx, '#ffffff', foeX - 2, foeY - 2, 5, 5); box(ctx, '#ffe48c', foeX - 5, foeY, 11, 1); }
    } else {
      const big = kind === 3;
      const col = shotColor[i] || '#c5a6fe';
      ctx.globalAlpha = 0.5;
      for (let k = 1; k <= 4; k++) {
        const tt = Math.max(0, t - k * 0.06);
        const px = shotX[i] + (foeX - shotX[i]) * tt;
        const py = shotY[i] + (foeY - shotY[i]) * tt - Math.sin(Math.PI * tt) * 4;
        box(ctx, col, px - 1, py - 1, big ? 3 : 2, big ? 3 : 2);
      }
      ctx.globalAlpha = 1;
      // Round-ish orb: a plus shape over a smaller square, with a dark rim and bright core.
      const rr = big ? 3 : 2;
      box(ctx, ink, x - rr - 1, y - rr + 1, rr * 2 + 3, rr * 2 - 1);
      box(ctx, ink, x - rr + 1, y - rr - 1, rr * 2 - 1, rr * 2 + 3);
      box(ctx, col, x - rr, y - rr + 1, rr * 2 + 1, rr * 2 - 1);
      box(ctx, col, x - rr + 1, y - rr, rr * 2 - 1, rr * 2 + 1);
      box(ctx, '#ffffff', x - 1, y - 1, 2, 2);
      if (t > 0.9) {
        const s = Math.round(4 * foeK) + (big ? 3 : 0);
        box(ctx, col, foeX - s, foeY, s * 2 + 1, 1);
        box(ctx, col, foeX, foeY - s, 1, s * 2 + 1);
      }
    }
  }
}

// ---- boat (for the 1.1 sphere world; same art language as bigworld/sprites, 62px wide) ----------
/** Boat back half (mast, sail, rear rail), drawn before the seated heroes. */
export function boatBack(ctx: Ctx, clock: number) {
  const bob = Math.round(Math.sin(clock * 3));
  box(ctx, '#5a3c26', -1, -40 + bob, 2, 34);
  box(ctx, '#f2ead2', 1, -38 + bob, 16, 16);
  box(ctx, '#d8ccae', 1, -24 + bob, 16, 2);
  box(ctx, '#c8463e', 1, -34 + bob, 16, 3);
  box(ctx, '#6e4a2e', -BOAT_HALF + 3, -9 + bob, BOAT_HALF * 2 - 6, 4);
}

/** Boat hull front, drawn over the seated heroes' legs, with bow foam while moving. */
export function boatFront(ctx: Ctx, clock: number, moving: boolean) {
  const bob = Math.round(Math.sin(clock * 3));
  const h = BOAT_HALF;
  box(ctx, ink, -h, -8 + bob, h * 2, 9);
  box(ctx, '#8a5a34', -h + 1, -7 + bob, h * 2 - 2, 6);
  box(ctx, '#a8703f', -h + 1, -7 + bob, h * 2 - 2, 2);
  box(ctx, '#5e3c22', -h + 5, -2 + bob, h * 2 - 10, 2);
  for (const x of [-20, -7, 6, 19]) box(ctx, '#e8c25a', x, -5 + bob, 2, 2);
  if (moving) {
    const f = Math.floor(clock * 8) & 1;
    box(ctx, '#ffffffcc', -h - 3 - f, -1, 6, 2);
    box(ctx, '#ffffffcc', h - 3 + f, -1, 6, 2);
    box(ctx, '#ffffff88', -8 + f * 3, 1, 16, 1);
  }
}
