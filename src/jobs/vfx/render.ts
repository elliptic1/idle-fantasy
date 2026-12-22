// Renders a SpellPlan (gen.ts) at one moment of a cast. Pixel art: every mark is an integer
// fillRect on the low-res battle canvas (180x320, upscaled with pixelated CSS). No allocation per
// particle; positions are closed-form functions of (seed, index, time), so frames are stateless
// and a cast can be scrubbed (the gallery) or sped up (tap) freely. An op budget caps the work.
import { hash32, type Emitter, type SpellPlan } from './gen';

export interface P { x: number; y: number }
/** Minimal 2D context surface (the tests pass a recorder). */
export interface Ctx2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  save(): void; restore(): void;
}
export interface CastScene {
  plan: SpellPlan;
  /** Turn progress 0..1 (whole cast, including the caster's step out and back). */
  t: number;
  /** Caster's feet and the foe's centre / feet, screen px. */
  caster: P; target: P; ground: P;
  /** Allies (feet) for heals and buffs. */
  allies: P[];
  W: number; H: number;
  /**
   * Peaceful View: the stage is a miniature on the map. `top` is the screen's top edge and `px` one screen
   * pixel, both in stage units; `foes` is every foe the spell catches (sky strikes and sweeps land on them).
   */
  mini?: { top: number; px: number; foes: { target: P; ground: P }[] };
}

/**
 * Where a cast's light shafts, emitters, bolts and scorch land: the foe for an attack spell, the
 * healed ally (or the middle of the party) for heals and buffs, never the foe.
 */
export function castFocus(target: SpellPlan['target'], foe: P, foeGround: P, allies: P[]): { target: P; ground: P } {
  if (target === 'foe' || !allies.length) return { target: foe, ground: foeGround };
  let x = 0, y = 0;
  for (const a of allies) { x += a.x; y += a.y; }
  x /= allies.length; y /= allies.length;
  return { target: { x, y: y - 14 }, ground: { x, y } };
}

/** Cast timeline (fractions of the turn). The blow / heal lands at `impact`. */
export const PHASE = { runeIn: 0.08, castEnd: 0.6, fxIn: 0.36, fxOut: 0.96, impact: 0.7 } as const;
export const OP_BUDGET = 2600;
export const OP_BUDGET_REDUCED = 1400;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (u: number) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const curveOf = (c: Emitter['curve'], u: number) => c === 'out' ? 1 - (1 - u) * (1 - u) : c === 'inout' ? smooth(u) : c === 'back' ? 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2 : u;
const fract = (v: number) => v - Math.floor(v);

let ops = 0, want = 0, budget = OP_BUDGET, lastFill = '', dotStep = 1.6;
/** Smallest mark: grows on a miniature stage so sparks and bolts do not thin out to nothing. */
let dot = 1;
const dotOf = (s: CastScene) => s.mini ? Math.max(1, s.mini.px * 0.6) : 1;
function px(ctx: Ctx2D, color: string, x: number, y: number, w = 1, h = 1) {
  want++;
  if (ops >= budget) return;
  ops++;
  if (w < dot && h < dot) w = h = dot;
  if (color !== lastFill) { ctx.fillStyle = color; lastFill = color; }
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
function line(ctx: Ctx2D, color: string, x0: number, y0: number, x1: number, y1: number, w = 1) {
  w = Math.max(w, dot);
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / w));
  for (let i = 0; i <= n; i++) px(ctx, color, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, w, w);
}
function ellipse(ctx: Ctx2D, color: string, cx: number, cy: number, rx: number, ry: number) {
  if (rx < 0.5 || ry < 0.5) return;
  for (let y = -Math.floor(ry); y <= ry; y++) { const hw = rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)); px(ctx, color, cx - hw, cy + y, Math.max(1, Math.round(hw * 2)), 1); }
}
/** A steep line in vertical runs: far fewer marks than line() for a bolt that crosses the whole sky. */
function runs(ctx: Ctx2D, color: string, x0: number, y0: number, x1: number, y1: number, w: number) {
  w = Math.max(w, dot);
  const n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / w)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) px(ctx, color, x0 + (x1 - x0) * (i + 0.5) / n, y0 + h * i, w, Math.ceil(h) + 1);
}
function ringDots(ctx: Ctx2D, color: string, cx: number, cy: number, r: number, flat: number, rot = 0, step = dotStep) {
  const n = Math.max(6, Math.min(72, Math.round(2 * Math.PI * r / step)));
  for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; px(ctx, color, cx + Math.cos(a) * r, cy + Math.sin(a) * r * flat); }
}

/** Effect-phase time (0..1) for a turn progress t. */
export const fxTime = (t: number) => clamp((t - PHASE.fxIn) / (PHASE.fxOut - PHASE.fxIn), 0, 1);
/** Cast-glow strength (rune, aura, dim) for a turn progress t. */
export const castGlow = (t: number) => smooth((t - PHASE.runeIn) / 0.14) * (1 - smooth((t - 0.82) / 0.16));
/** Subtle camera zoom (never a shake): eases in to the impact and back out. */
export function zoomOf(plan: SpellPlan, t: number) {
  if (plan.zoom <= 1) return 1;
  const k = t < PHASE.impact ? smooth((t - 0.5) / (PHASE.impact - 0.5)) : 1 - smooth((t - PHASE.impact) / 0.26);
  return 1 + (plan.zoom - 1) * k;
}

// ---- under the sprites: dim + vignette, scorch, rune, aura -----------------------------------------
let vignette: { w: number; h: number; g: CanvasGradient } | null = null;
export function drawUnder(ctx: Ctx2D & Partial<CanvasRenderingContext2D>, s: CastScene) {
  ops = 0; want = 0; budget = s.plan.reduced ? OP_BUDGET_REDUCED : OP_BUDGET; lastFill = ''; dotStep = s.plan.reduced ? 2.4 : 1.6; dot = dotOf(s);
  const g = castGlow(s.t);
  const p = s.plan;
  if (p.dim > 0 && g > 0 && !s.mini) {   // a miniature fight never dims the map: it would be a dark box around it
    ctx.globalAlpha = p.dim * g;
    px(ctx, p.tint, 0, 0, s.W, s.H);
    if (ctx.createRadialGradient) {
      if (!vignette || vignette.w !== s.W || vignette.h !== s.H) {
        const v = ctx.createRadialGradient(s.W / 2, s.H / 2, s.H * 0.22, s.W / 2, s.H / 2, s.H * 0.62);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.9)');
        vignette = { w: s.W, h: s.H, g: v };
      }
      ctx.fillStyle = vignette.g; lastFill = '';
      ctx.fillRect(0, 0, s.W, s.H);
    }
    ctx.globalAlpha = 1;
  }
  if (s.t >= PHASE.impact) drawScorch(ctx, p, s.ground, (s.t - PHASE.impact) * 1.3);
  if (g <= 0) return;
  // rune / magic circle under the caster
  const r = (8 + p.level * 1.6) * (0.4 + 0.6 * smooth((s.t - PHASE.runeIn) / 0.18));
  const rot = s.t * p.rune.spin * 6;
  const cx = s.caster.x, cy = s.caster.y + 1;
  ctx.globalAlpha = 0.85 * g;
  for (let k = 0; k < p.rune.rings; k++) ringDots(ctx, k ? p.rune.accent : p.rune.color, cx, cy, r * (1 - k * 0.28), 0.42, rot * (k % 2 ? -1 : 1));
  const n = p.rune.sides;
  for (let k = 0; k < (p.reduced ? 0 : n); k++) {
    const a0 = rot + k * 2 * Math.PI / n, a1 = rot + (k + 2) * 2 * Math.PI / n;
    line(ctx, p.rune.accent, cx + Math.cos(a0) * r * 0.9, cy + Math.sin(a0) * r * 0.38, cx + Math.cos(a1) * r * 0.9, cy + Math.sin(a1) * r * 0.38);
  }
  for (let k = 0; k < p.rune.glyphs; k++) {
    const a = -rot * 0.7 + k * 2 * Math.PI / p.rune.glyphs;
    px(ctx, p.rune.color, cx + Math.cos(a) * (r + 2), cy + Math.sin(a) * (r + 2) * 0.42, 2, 1);
  }
  // element aura around the caster: soft glow + rising motes
  ctx.globalAlpha = 0.16 * g;
  ellipse(ctx, p.aura.color, cx, cy - 13, p.aura.radius * 0.7, p.aura.radius);
  ctx.globalAlpha = 0.9 * g;
  const motes = p.reduced ? 5 : 8 + p.level;
  for (let k = 0; k < motes; k++) {
    const h = hash32(p.seed, k, 77);
    const u = fract(s.t * 2.2 + (h & 255) / 255);
    px(ctx, k % 3 ? p.aura.color : p.rune.accent, cx + ((h >>> 8) % 17) - 8 + Math.sin(u * 6 + k) * 1.5, cy - u * (22 + p.level * 2));
  }
  ctx.globalAlpha = 1;
}

/** Ground decal after the impact (also drawn while it lingers after the turn). age 0..1. */
export function drawScorch(ctx: Ctx2D, p: SpellPlan, at: P, age: number) {
  if (p.scorch === 'none' || age >= 1) return;
  const fade = 1 - smooth((age - 0.55) / 0.45);
  const rx = 9 + p.level * 2.2, ry = rx * 0.32;
  ctx.globalAlpha = 0.55 * fade;
  const n = 6 + p.level;
  switch (p.scorch) {
    case 'burn':
      ellipse(ctx, '#1a0e08', at.x, at.y, rx, ry);
      ctx.globalAlpha = fade;
      for (let k = 0; k < n; k++) { const h = hash32(p.seed, k, 5); if ((h >>> 3) % 3 === Math.floor(age * 9) % 3) px(ctx, p.emitters[0]?.colors[0] ?? '#ffb040', at.x + ((h & 63) / 63 - 0.5) * rx * 1.6, at.y + (((h >>> 6) & 63) / 63 - 0.5) * ry * 1.6); }
      break;
    case 'frost':
      ellipse(ctx, '#bfe9ff', at.x, at.y, rx, ry);
      ctx.globalAlpha = fade;
      for (let k = 0; k < n; k++) { const h = hash32(p.seed, k, 6); const x = at.x + ((h & 63) / 63 - 0.5) * rx * 1.7, y = at.y + (((h >>> 6) & 63) / 63 - 0.5) * ry * 1.4; px(ctx, '#ffffff', x - 1, y, 3, 1); px(ctx, '#ffffff', x, y - 1, 1, 3); }
      break;
    case 'crack':
      ctx.globalAlpha = 0.7 * fade;
      for (let k = 0; k < n; k++) {
        const h = hash32(p.seed, k, 7); const a = (h & 1023) / 1023 * Math.PI * 2, len = rx * (0.5 + ((h >>> 10) & 255) / 512);
        const mx = at.x + Math.cos(a) * len * 0.5 + (((h >>> 18) & 7) - 3), my = at.y + Math.sin(a) * len * 0.5 * 0.32;
        line(ctx, '#20160e', at.x, at.y, mx, my); line(ctx, '#20160e', mx, my, at.x + Math.cos(a) * len, at.y + Math.sin(a) * len * 0.32);
      }
      break;
    case 'stain':
      ellipse(ctx, p.emitters[0]?.colors[2] ?? '#301040', at.x, at.y, rx, ry);
      break;
    case 'glow':
      ctx.globalAlpha = 0.6 * fade;
      ringDots(ctx, p.rune.color, at.x, at.y, rx, 0.32);
      break;
  }
  ctx.globalAlpha = 1;
}

// ---- over the sprites: shafts, emitters, impact flash -----------------------------------------------
export function drawOver(ctx: Ctx2D, s: CastScene) {
  dot = dotOf(s);
  const p = s.plan;
  const fx = fxTime(s.t);
  if (fx <= 0 || fx >= 1) return;
  // light shafts from the sky onto the target
  if (p.shafts) {
    const a = Math.sin(Math.PI * fx);
    for (let k = 0; k < p.shafts; k++) {
      const h = hash32(p.seed, k, 9);
      const off = ((h & 255) / 255 - 0.5) * 50, slope = 0.12 + ((h >>> 8) & 63) / 400, w = 3 + ((h >>> 14) & 3);
      ctx.globalAlpha = 0.16 * a;
      if (s.mini) { beam(ctx, p.rune.color, s.target.x + off * 0.4, s.mini.top, s.target.y + 8, w, slope * 0.3); continue; }
      for (let y = 0; y < s.target.y + 8; y += 2) px(ctx, p.rune.color, s.target.x + off - (s.target.y - y) * slope, y, w, 2);
    }
    ctx.globalAlpha = 1;
  }
  for (const e of p.emitters) drawEmitter(ctx, s, e, fx);
  // impact flash: a quick bright ring on the target(s)
  const iu = (s.t - PHASE.impact) / 0.1;
  if (iu >= 0 && iu < 1) {
    const pts = p.target === 'foe' ? s.mini?.foes.map(f => f.target) ?? [s.target] : s.allies.map(a => ({ x: a.x, y: a.y - 14 }));
    ctx.globalAlpha = 1 - iu;
    for (const c of pts) {
      ringDots(ctx, '#ffffff', c.x, c.y, 4 + iu * (8 + p.level * 2), 0.8);
      if (p.target === 'foe' && iu < 0.4) { ctx.globalAlpha = 0.5 * (1 - iu / 0.4); ellipse(ctx, p.rune.accent, c.x, c.y, 6 + p.level, 5 + p.level); ctx.globalAlpha = 1 - iu; }
    }
    ctx.globalAlpha = 1;
  }
}

/** A miniature stage's beam from the top of the screen: faint in the sky, full where it lands, narrowing up. */
function beam(ctx: Ctx2D, color: string, x: number, top: number, bottom: number, w: number, slope = 0) {
  const a = ctx.globalAlpha, n = slope ? 40 : 16, h = (bottom - top) / n;
  for (let i = 0; i < n; i++) {
    const u = (i + 1) / n, ww = Math.max(dot, w * (0.4 + 0.6 * u)), y0 = Math.round(top + h * i);
    ctx.globalAlpha = a * (0.08 + 0.92 * u * u);
    px(ctx, color, x - ww / 2 - (bottom - y0) * slope, y0, ww, Math.round(top + h * (i + 1)) - y0);
  }
  ctx.globalAlpha = a;
}

/** Beams and pillars are dealt out to the foes in turn; those on the same foe stand side by side. */
function sideBySide(m: NonNullable<CastScene['mini']>, k: number) {
  const nth = Math.floor(k / Math.max(1, m.foes.length));
  return (nth + 1 >> 1) * (nth & 1 ? -7 : 7);
}

function originOf(s: CastScene, e: Emitter, k: number): P {
  switch (e.origin) {
    case 'ground': return s.ground;
    case 'sky': return s.target;
    case 'allies': { const a = s.allies[k % Math.max(1, s.allies.length)] ?? s.caster; return { x: a.x, y: a.y - 14 }; }
    default: return s.target;
  }
}

function drawEmitter(ctx: Ctx2D, s: CastScene, e: Emitter, fx: number) {
  const span = e.t1 - e.t0;
  const u0 = (fx - e.t0) / span;
  if (u0 <= 0 || u0 >= 1.0001) return;
  const sweep = s.plan.sweep && e.origin !== 'allies' && e.motion !== 'strike';   // strikes always land on the target
  for (let k = 0; k < e.count; k++) {
    const h = hash32(e.seed, k);
    const r1 = (h & 0xffff) / 0x10000, r2 = (h >>> 16) / 0x10000, r3 = fract(r1 * 7.31 + r2 * 3.17);
    const single = e.prim === 'silhouette' || e.prim === 'clock' || e.prim === 'shield' || e.prim === 'ring' || e.prim === 'column';
    const delay = single ? k * 0.12 / Math.max(1, e.count) : r3 * 0.4;
    const u = clamp((u0 - delay) / (1 - delay), 0, 1);
    if (u <= 0 || u >= 1) continue;
    const c = curveOf(e.curve, u);
    let o = originOf(s, e, k);
    const at = (s.plan.sweep || e.origin === 'sky') && e.origin !== 'allies' ? s.mini?.foes[k % s.mini.foes.length] : undefined;
    if (at) o = e.origin === 'ground' ? at.ground : at.target;   // on the foes, not strewn over the map
    else if (sweep && (e.origin === 'target' || e.origin === 'ground' || e.origin === 'sky')) o = { x: o.x + (r2 - 0.5) * s.W * 0.7, y: o.y };
    const ang = e.sym > 1 ? (k % e.sym) * 2 * Math.PI / e.sym + r1 * 0.6 : r1 * Math.PI * 2;
    let x = o.x, y = o.y;
    // Dealt out to several foes, each share gathers closer; a falling pillar drops straight onto its foe.
    const pillar = at && e.prim === 'column', spread = !at ? e.spread : pillar ? 0 : s.mini!.foes.length > 1 ? e.spread * 0.6 : e.spread;
    switch (e.motion) {
      case 'burst': x += Math.cos(ang) * spread * c * (0.4 + 0.6 * r2); y += Math.sin(ang) * spread * c * (0.4 + 0.6 * r2) * 0.7; break;
      case 'implode': x += Math.cos(ang) * spread * (1 - c) * (0.5 + 0.5 * r2); y += Math.sin(ang) * spread * (1 - c) * (0.5 + 0.5 * r2) * 0.8; break;
      case 'rise': x += (r1 - 0.5) * 2 * spread + Math.sin(u * 7 + k) * 1.5; y += spread * 0.4 - c * (18 + 14 * r2) * e.speed; break;
      case 'fall': { const top = -60 - r2 * 50; x += (r1 - 0.5) * 2 * spread + (pillar ? 0 : (1 - c) * 10); y += top * (1 - c); break; }
      case 'orbit': { const a = r1 * Math.PI * 2 + u * Math.PI * 2 * (e.spin || 1); const rr = spread * (0.4 + 0.6 * r2) * (1 - 0.4 * u); x += Math.cos(a) * rr; y += Math.sin(a) * rr * 0.5 - u * 6; break; }
      case 'sweep': x += (c - 0.5) * spread * 2.4 + (r1 - 0.5) * 6; y += (r2 - 0.5) * spread * 0.8 + Math.sin(u * 9 + k) * 2; break;
      case 'drift': x += (r1 - 0.5) * 2 * spread + Math.sin(u * 5 + k) * 3; y += (r2 - 0.5) * spread - u * 8; break;
      case 'ground': { const v = 26 + 18 * r2; x += (r1 - 0.5) * 2 * spread; y += -(v * u - 30 * u * u) ; break; }
      default: break;
    }
    const col = u < 0.3 ? e.colors[0] : u < 0.7 ? e.colors[1] : e.colors[2];
    ctx.globalAlpha = 1 - smooth((u - 0.72) / 0.28);
    drawPrim(ctx, at ? { ...s, target: at.target, ground: at.ground } : s, e, k, x, y, u, c, col, h, ang);
  }
  ctx.globalAlpha = 1;
}

function drawPrim(ctx: Ctx2D, s: CastScene, e: Emitter, k: number, x: number, y: number, u: number, c: number, col: string, h: number, ang: number) {
  const z = e.size;
  switch (e.prim) {
    case 'mote': px(ctx, col, x, y, z, z); if (u < 0.7) px(ctx, e.colors[2], x, y + z, 1, 1); break;
    case 'sparkle': { const tw = (Math.floor(u * 10) + k) % 3; if (tw === 0) { px(ctx, '#ffffff', x - 1, y, 3, 1); px(ctx, '#ffffff', x, y - 1, 1, 3); } else px(ctx, e.colors[3], x, y); break; }
    case 'flame': { const hgt = Math.max(2, Math.round(z * 2 * (1 - u * 0.5))); for (let i = 0; i < hgt; i++) { const w = Math.max(1, Math.round(z * (1 - i / hgt))); px(ctx, i < hgt / 3 ? e.colors[2] : i < (2 * hgt) / 3 ? e.colors[1] : e.colors[0], x - w / 2, y - i, w, 1); } break; }
    case 'petal': { const a = ang + u * 3; const dx = Math.round(Math.cos(a) * z), dy = Math.round(Math.sin(a) * z * 0.5); px(ctx, col, x, y, 1, 1); px(ctx, col, x + dx * 0.5, y + dy * 0.5); px(ctx, e.colors[3], x + dx, y + dy); break; }
    case 'feather': { const sw = Math.sin(u * 8 + k) * 3; px(ctx, '#ffffff', x + sw - z, y, z * 2 + 1, 1); px(ctx, e.colors[0], x + sw - z + 1, y + 1, z * 2 - 1, 1); px(ctx, e.colors[1], x + sw, y - 1); break; }
    case 'column': {
      if (s.mini && e.origin === 'sky' && e.motion !== 'fall') {
        const bx = x + sideBySide(s.mini, k);
        const bw = Math.max(2 * dot, z * (0.6 + 0.6 * Math.sin(Math.PI * u))), save = ctx.globalAlpha;
        ctx.globalAlpha = save * 0.55; beam(ctx, e.colors[1], bx, s.mini.top, s.ground.y, bw);
        ctx.globalAlpha = save; beam(ctx, e.colors[0], bx, s.mini.top, s.ground.y, dot);
        break;
      }
      const top = e.origin === 'sky' ? s.mini?.top ?? 0 : y - 40 - e.spread;
      // On a miniature the pillars stand on the foes (or fly at them); the full stage fans them out.
      const cx = s.mini ? x + (e.origin === 'allies' ? 0 : sideBySide(s.mini, k)) : e.count > 1 ? x + ((k / Math.max(1, e.count - 1)) - 0.5) * e.spread * (e.origin === 'allies' ? 0 : 1) : x;
      const bottom = e.origin === 'sky' ? s.ground.y : y + 14;
      const w = Math.max(2, Math.round(z * (0.6 + 0.6 * Math.sin(Math.PI * u))));
      const len = e.motion === 'fall' ? 10 + z * 2 : bottom - top;
      const yy = e.motion !== 'fall' ? top : s.mini ? top + (bottom - len - top) * Math.min(1, c) : top + (bottom - top) * c;
      const save = ctx.globalAlpha;
      ctx.globalAlpha = save * 0.55; px(ctx, e.colors[1], cx - w / 2, yy, w, len);
      ctx.globalAlpha = save; px(ctx, e.colors[0], cx - 0.5, yy, 1, len);
      break;
    }
    case 'shard': { const a = e.motion === 'fall' ? Math.PI / 2 : ang + Math.PI; const dx = Math.cos(a), dy = Math.sin(a); for (let i = 0; i < z + 2; i++) px(ctx, i < 1 ? '#ffffff' : i < z ? e.colors[0] : e.colors[1], x + dx * i, y + dy * i, i < z / 2 + 1 ? 2 : 1, 1); break; }
    case 'bolt': {
      if ((Math.floor(u * 14) + k) % 4 === 3) break;   // crackle: flicker
      const tx = s.mini ? s.target.x + (k ? (k % 2 ? -4 : 4) : 0) : e.motion === 'sweep' ? x + (k - (e.count - 1) / 2) * e.spread : x + (k ? (k % 2 ? -1 : 1) * 3 * Math.ceil(k / 2) : 0), ty = s.target.y;
      const wide = Math.sqrt(s.mini?.px ?? 1);   // a miniature's bolt falls from far up: wilder, but still onto the foe
      const x0 = tx + ((h & 31) - 16) * wide, y0 = s.mini?.top ?? 0;
      const seg = Math.round((6 + Math.min(6, Math.round(e.spread / 6))) * wide);
      let lx = x0, ly = y0;
      const frame = Math.floor(u * 10);
      for (let i = 1; i <= seg; i++) {
        const j = hash32(h, i, frame);
        const nx = i === seg ? tx : x0 + (tx - x0) * i / seg + ((j & 15) - 7.5) * wide;
        const ny = y0 + (ty - y0) * i / seg;
        (s.mini ? runs : line)(ctx, i % 2 ? '#ffffff' : e.colors[0], lx, ly, nx, ny, 2);   // chunky 2px bolt
        if (e.branch && !(s.mini && i % 3) && i > 1 && i < seg - 1 && (j >>> 8) % 4 < e.branch) {
          const bl = (6 + ((j >>> 12) & 7)) * wide, dir = (j >>> 16) & 1 ? 1 : -1;
          line(ctx, e.colors[1], nx, ny, nx + dir * bl, ny + bl * 0.8);
        }
        lx = nx; ly = ny;
      }
      break;
    }
    case 'ring': {
      const rr = Math.max(2, e.spread * (0.25 + 0.75 * c));
      ringDots(ctx, col, x, e.origin === 'allies' ? y + 14 : y, rr, e.origin === 'ground' || e.origin === 'allies' ? 0.36 : 0.75, u * 2);
      break;
    }
    case 'spiral': { const a = ang + u * 8 * (e.spin || 1); const rr = 2 + (e.motion === 'implode' ? 0 : 6 * u); px(ctx, col, x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.6, e.size, e.size); px(ctx, e.colors[2], x + Math.cos(a - 0.6) * rr, y + Math.sin(a - 0.6) * rr * 0.6); break; }
    case 'bubble': { const rr = z + (u > 0.85 ? (u - 0.85) * 20 : 0); if (u > 0.92) { px(ctx, e.colors[0], x - rr, y); px(ctx, e.colors[0], x + rr, y); } else ringDots(ctx, col, x, y, rr, 1, 0, 1.2); break; }
    case 'rock': px(ctx, '#1c140c', x - 1, y - 1, z + 2, z + 2); px(ctx, col, x, y, z, z); px(ctx, e.colors[0], x, y, 1, 1); break;
    case 'clock': {
      // One clock over each foe on a miniature, not a row of them.
      const cx = e.count > 1 && !(s.mini && s.mini.foes.length > 1) ? x + (k - (e.count - 1) / 2) * e.spread : x, cy = y - (e.count > 1 ? 8 : 0);
      const R = z * (0.6 + 0.4 * c);
      ringDots(ctx, col, cx, cy, R, 1);
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; px(ctx, e.colors[3], cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2)); }
      const a1 = -Math.PI / 2 + u * Math.PI * 4 * (e.spin >= 0 ? 1 : -1), a2 = -Math.PI / 2 + u * Math.PI * 0.6;
      line(ctx, '#ffffff', cx, cy, cx + Math.cos(a1) * (R - 2), cy + Math.sin(a1) * (R - 2));
      line(ctx, e.colors[0], cx, cy, cx + Math.cos(a2) * (R - 4), cy + Math.sin(a2) * (R - 4));
      break;
    }
    case 'shield': {
      const R = z + Math.sin(u * 12) * 0.6;
      const cy = y;
      for (let i = 0; i < 6; i++) {
        const a0 = Math.PI / 6 + i * Math.PI / 3, a1 = a0 + Math.PI / 3;
        line(ctx, i % 2 ? e.colors[0] : '#ffffff', x + Math.cos(a0) * R, cy + Math.sin(a0) * R * 1.2, x + Math.cos(a1) * R, cy + Math.sin(a1) * R * 1.2);
      }
      break;
    }
    case 'silhouette': drawCreature(ctx, e, s.target.x, s.ground.y, u, c, s.plan.level); break;
  }
}

/** Big procedural creature behind the foe (summons). */
function drawCreature(ctx: Ctx2D, e: Emitter, x: number, gy: number, u: number, c: number, level: number) {
  const sc = (0.75 + level * 0.06) * (0.8 + 0.2 * c);
  const rise = (1 - c) * 18;
  const a = ctx.globalAlpha;
  const dark = e.colors[2], rim = e.colors[0];
  const by = gy - 30 * sc + rise;
  const parts: [number, number, number, number][] = [];   // ellipses: dx, dy, rx, ry (scaled)
  const tri = (ax: number, ay: number, bx: number, bY: number, cx: number, cy: number) => {
    // filled triangle via spans
    const ys = [ay, bY, cy].map(v => by + v * sc), xs = [ax, bx, cx].map(v => x + v * sc);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let yy = Math.ceil(y0); yy <= y1; yy++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, ya = ys[i], yb = ys[j];
        if ((yy >= Math.min(ya, yb)) && (yy <= Math.max(ya, yb)) && ya !== yb) { const xx = xs[i] + (xs[j] - xs[i]) * (yy - ya) / (yb - ya); lo = Math.min(lo, xx); hi = Math.max(hi, xx); }
      }
      if (hi >= lo) px(ctx, dark, lo, yy, Math.max(1, Math.round(hi - lo)), 1);
    }
  };
  switch (e.form) {
    case 'serpent': parts.push([0, 0, 10, 14], [8, -16, 7, 6], [-10, 10, 8, 5], [-18, 4, 5, 4]); tri(8, -20, 4, -30, 14, -20); tri(-10, -6, -30, -22, -14, 4); break;
    case 'bird': parts.push([0, 0, 8, 10], [0, -14, 5, 5]); tri(-4, -6, -34, -20, -6, 6); tri(4, -6, 34, -20, 6, 6); tri(0, -14, 6, -12, 0, -11); break;
    case 'fox': parts.push([0, 0, 14, 8], [12, -8, 6, 5], [-16, -6, 9, 4]); tri(10, -12, 12, -18, 14, -11); tri(15, -12, 17, -18, 18, -10); break;
    case 'bear': parts.push([0, 0, 16, 11], [14, -8, 7, 7], [-10, 8, 5, 5], [10, 8, 5, 5]); tri(11, -14, 13, -18, 15, -14); break;
    case 'stag': parts.push([0, 0, 13, 7], [12, -10, 4, 4], [-8, 8, 2, 7], [8, 8, 2, 7]); tri(12, -14, 6, -26, 10, -14); tri(13, -14, 20, -26, 15, -14); break;
    default: parts.push([0, -2, 10, 14], [0, -20, 6, 6], [-12, -4, 4, 10], [12, -4, 4, 10]); tri(-4, -24, 0, -34, 4, -24); break;
  }
  ctx.globalAlpha = a * 0.85;
  for (const [dx, dy, rx, ry] of parts) ellipse(ctx, dark, x + dx * sc, by + dy * sc, rx * sc, ry * sc);
  ctx.globalAlpha = a;
  for (const [dx, dy, rx, ry] of parts) for (let i = -2; i <= 2; i++) px(ctx, rim, x + dx * sc + i * rx * sc * 0.3, by + (dy - ry) * sc);
  // glowing eyes
  const head = parts[1] ?? parts[0];
  px(ctx, '#ffffff', x + (head[0] + 1) * sc, by + (head[1] - 1) * sc, 1, 1);
}

/** Ops drawn by the last drawUnder + drawOver pair (tests / gallery stats). */
export const lastOps = () => ops;
/** Ops the last frame wanted; above the budget means marks were dropped (tests keep it under). */
export const lastOpsWanted = () => want;
