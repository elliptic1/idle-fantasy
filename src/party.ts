// The party on screen: formation and the boat they share at sea. Purely visual.
// world.ts calls partyFrame() once per frame and places each hero at partySide()/partyFwd().
import { box, ink } from './art';
import type { Game } from './economy';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;
const ease = (t: number) => t * t * (3 - 2 * t);

/** The parts of world.ts's Battle that the animation reads. */
export interface BattleView { swing: number[] }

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

/** Call once per frame before placing heroes. */
export function partyFrame(clock: number, _g: Game, b: BattleView | null) {
  const dt = clamp(clock - lastClock, 0, 0.1);
  lastClock = clock;
  blend += ((b ? 1 : 0) - blend) * Math.min(1, dt * 5);
  if (Math.abs(blend - (b ? 1 : 0)) < 0.002) blend = b ? 1 : 0;
}

export function partySide(i: number) {
  const k = i - 1.5;
  return k * (FORMATION.walkSpacing + (FORMATION.fightSpacing - FORMATION.walkSpacing) * blend);
}

export function partyFwd(i: number, b: BattleView | null) {
  const walk = -(i % 2) * FORMATION.walkStagger;
  const fight = Math.abs(i - 1.5) * FORMATION.fightArc - 0.18;
  let z = walk + (fight - walk) * blend;
  if (b) z += Math.max(0, 1 - b.swing[i] * 4) * FORMATION.lunge;
  return z;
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
