// The battle stage projection: party-relative ground units (side, forward) <-> canvas pixels.
//
// Big World draws every fight on a flat stage in front of the dimmed map (world.ts
// drawBattleStage), not through fix-gold-hud's little-planet camera, so the mapping is linear:
// STAGE.sx px per unit sideways from the centre column, STAGE.sy px per unit forward up from
// the party's feet line. party.ts keeps working in ground units (formation arc, step-outs, the
// group line) and foe-group.ts lays groups out in canvas px, then maps them back here.
// Pure (no DOM) so the battle layout (foe-group.ts) and tests can use the same projection.
export const W = 180;
export const H = 320;
/**
 * cx: centre column; sx / sy: px per ground unit sideways / forward; feet: canvas y of the
 * party's centre (forward 0). A lone foe stands at party.foeDistance() (1.95 units: y ~178; a
 * guardian at 2.5: y 158), the arc of heroes between y ~196 and ~241, and a group's heroes on
 * the low line at y 238-242 (foe-group.ts HERO_LINE_PX).
 */
export const STAGE = { cx: 90, sx: 30, sy: 36, feet: 248 } as const;
/** Top and bottom of the stage floor band (canvas y) and its rim. */
export const STAGE_TOP = 120, STAGE_BOTTOM = 262;

/** Unrounded canvas position of a party-relative ground point (side, fwd from the party). */
export function screenOf(side: number, fwd: number) {
  return { x: STAGE.cx + side * STAGE.sx, y: STAGE.feet - fwd * STAGE.sy, depth: 1 };
}

/** Rounded canvas feet position for drawing (world.ts). */
export function stageFeet(side: number, fwd: number) {
  const p = screenOf(side, fwd);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

/** Inverse of screenOf: the party-relative ground point drawn at canvas (sx, sy). */
export function groundAt(sx: number, sy: number) {
  return { side: (sx - STAGE.cx) / STAGE.sx, fwd: (STAGE.feet - sy) / STAGE.sy };
}

/** Peaceful View's miniature stage: the whole stage scaled by `k` round the party's feet, which stand on canvas row `y`. */
export interface MiniStage { k: number; y: number }

/** The full-size stage pixel drawn at canvas (x, y) (the same point when the stage is drawn full size). */
export function stagePx(x: number, y: number, mini: MiniStage | null) {
  return mini ? { x: STAGE.cx + (x - STAGE.cx) / mini.k, y: STAGE.feet + (y - mini.y) / mini.k } : { x, y };
}

/**
 * The world canvas has 2x backing pixels (360x640) under a base scale of 2, so hi-res sprites can
 * draw 1:1 while everything else keeps working in logical 180x320 units. A context's base scale
 * is stored on it; logical() is getTransform() in logical units (screen positions of sprite parts).
 */
export const BASE = 2;
export function setBase(ctx: CanvasRenderingContext2D, k: number) { (ctx as unknown as { __base?: number }).__base = k; }
export function baseOf(ctx: CanvasRenderingContext2D) { return (ctx as unknown as { __base?: number }).__base ?? 1; }
export function logical(ctx: CanvasRenderingContext2D) {
  const m = ctx.getTransform(), k = baseOf(ctx);
  return k === 1 ? m : new DOMMatrix([m.a / k, m.b / k, m.c / k, m.d / k, m.e / k, m.f / k]);
}
