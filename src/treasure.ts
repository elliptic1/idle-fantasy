import { logical } from './projection';
// TreasureReveal: the "you opened a chest" moment, as a reusable canvas component.
//
// Used by world.ts for road chests; built so the big-world explorer and dungeons can reuse it
// for any container (chest, urn, guardian hoard). It is presentation only: the caller grants
// the reward FIRST (equip / add gold / save), then calls start(). Nothing in the game's math
// waits on it, and it can be skipped or cancelled at any time without changing the outcome.
//
// API
//   const reveal = new TreasureReveal();
//   reveal.start({
//     tier,                      // 1..8: prize rarity (see rarityOf); chestTier? sets the chest look
//     reward: { kind: 'item', icon, name, note? }   // icon: 24x24 canvas (art.item); note: 2nd line
//           | { kind: 'gold', text },               // text: e.g. '+1.2K gold'
//     sound?: (s: Sfx) => void,  // plays 'chest' on open, then 'loot' / 'coin' / 'victory'
//     target?: () => { x, y } | null,  // where the prize flies at the end (canvas px), e.g. the Heroes tab
//     onDone?: () => void,       // after the fly-in (also after skip(); not after cancel())
//   });
//   reveal.update(dt);           // each frame; returns true while busy (the caller holds the party still)
//   reveal.reach();              // 0..1: how far the opening hero has stepped up / knelt (party.setReach)
//   reveal.drawChest(ctx);       // in world space at the chest's feet, instead of art.chest()
//   reveal.drawOverlay(ctx);     // in screen space after all sprites: banner and the prize flying in
//   reveal.skip();               // tap: jump to the fly-in (0.25 s), so the prize still visibly lands
//   reveal.cancel();             // drop it immediately (region change, wipe...)
//   reveal.busy;
//
// Timeline (Todd: a savoured moment, so every beat runs SLOW = 2x the 1.0 timings): the hero
// steps up 0-0.6 s, the lid rattles and pops at 0.6 s with sparkles and the jingle, the prize
// rises (0.76-1.4 s) and hovers, gently bobbing, under its "Obtained X!" banner in the rarity
// colour, then flies to `target` over the last 0.7 s. Total 2.8 s (common), 3.2 s (rare: glow),
// 3.6 s (epic and up: glow rays, extra sparkle, fanfare). skip() still lands the prize in 0.25 s.
// Smooth motion only: no flashing.
//
// Offline / idle: never call start(). Grant the reward and log it (the big-world journal);
// the reveal is only for chests opened on screen.
import { box, chest, ink } from './art';
import type { Sfx } from './audio';
import { PIXEL_FONT } from './ui/font';

type Ctx = CanvasRenderingContext2D;
export type TreasureReward =
  | { kind: 'item'; icon: CanvasImageSource; name: string; note?: string }
  | { kind: 'gold'; text: string };
export interface TreasureOptions {
  tier: number;
  /** Chest look 1..8 if it differs from the prize's rarity tier (defaults to tier). */
  chestTier?: number;
  reward: TreasureReward;
  sound?: (s: Sfx) => void;
  target?: () => { x: number; y: number } | null;
  onDone?: () => void;
  /**
   * t393u: an item shows on a reveal card (main.ts) instead of the canvas "Obtained X!" ribbon:
   * `onPrize` fires as the prize rises (with the jingle), and the ribbon is not drawn.
   */
  card?: boolean;
  onPrize?: () => void;
}

const RARITY = [
  { name: 'Common', color: '#e8e0d0' },
  { name: 'Uncommon', color: '#8fe070' },
  { name: 'Rare', color: '#6ab8ff' },
  { name: 'Epic', color: '#c88bff' },
  { name: 'Legendary', color: '#ffb04a' },
];
/** Rarity for a loot tier 1..8: 1 Common, 2 Uncommon, 3-4 Rare, 5-6 Epic, 7-8 Legendary. */
export function rarityOf(tier: number) {
  const t = Math.max(1, Math.min(8, Math.floor(tier) || 1));
  return RARITY[t <= 2 ? t - 1 : Math.min(4, Math.floor((t - 3) / 2) + 2)];
}

const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Every beat of the reveal is this many times its 1.0 length (anticipation, lid, rise, glow, banner, fly-in). */
export const SLOW = 2;
const REACH = 0.3 * SLOW, OPEN = 0.3 * SLOW, RISE = 0.38 * SLOW, RISEN = 0.7 * SLOW, BANNER = 0.45 * SLOW, FLY = 0.35 * SLOW;
const SPARKS = 18;

export class TreasureReveal {
  private opts: TreasureOptions | null = null;
  private t = 0;
  private total = 1.4 * SLOW;
  private opened = false;
  private announced = false;
  private finished = false;
  // Prize position in screen px (from the last drawChest), where the fly-in starts.
  private px = 90; private py = 160; private scale = 1; private cx = 90; private cy = 160;
  private readonly sx = new Float32Array(SPARKS);
  private readonly sy = new Float32Array(SPARKS);
  private readonly svx = new Float32Array(SPARKS);
  private readonly svy = new Float32Array(SPARKS);
  private readonly sage = new Float32Array(SPARKS).fill(9);
  private readonly slife = new Float32Array(SPARKS);

  get busy() { return this.opts !== null; }

  start(opts: TreasureOptions) {
    this.opts = opts;
    this.t = 0;
    this.opened = this.announced = this.finished = false;
    const tier = opts.tier;
    this.total = (tier >= 5 ? 1.8 : tier >= 3 ? 1.6 : 1.4) * SLOW;
    this.sage.fill(9);
  }

  cancel() { this.opts = null; }

  skip() {
    if (!this.opts) return;
    if (!this.opened) this.open();
    if (!this.announced) this.opts.onPrize?.();
    this.announced = true;
    this.t = Math.max(this.t, this.total - 0.25);
  }

  update(dt: number) {
    const o = this.opts;
    if (!o) return false;
    this.t += dt;
    if (!this.opened && this.t >= OPEN) this.open();
    if (!this.announced && this.t >= RISE) {
      this.announced = true;
      o.sound?.(o.reward.kind === 'gold' ? 'coin' : o.tier >= 5 ? 'victory' : 'loot');
      o.onPrize?.();
    }
    for (let k = 0; k < SPARKS; k++) {
      if (this.sage[k] >= this.slife[k]) continue;
      this.sage[k] += dt;
      this.sx[k] += this.svx[k] * dt; this.sy[k] += this.svy[k] * dt;
      this.svy[k] += 40 / SLOW * dt;
    }
    if (this.t >= this.total && !this.finished) {
      this.finished = true;
      this.opts = null;
      o.onDone?.();
    }
    return this.opts !== null;
  }

  /** 0..1 how far the opening hero has stepped up and knelt. */
  reach() {
    if (!this.opts) return 0;
    const t = this.t;
    if (t < REACH) return ease(t / REACH);
    const back = this.total - 0.4 * SLOW;
    return t < back ? 1 : 1 - ease(clamp((t - back) / (0.4 * SLOW), 0, 1));
  }

  private open() {
    this.opened = true;
    this.opts?.sound?.('chest');
    const n = (this.opts?.tier ?? 1) >= 5 ? SPARKS : 12;
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (k / n - 0.5) * 2.4;
      const v = (28 + (k * 37 % 23)) / Math.sqrt(SLOW);
      this.sx[k] = 0; this.sy[k] = -12;
      this.svx[k] = Math.cos(a) * v; this.svy[k] = Math.sin(a) * v;
      this.sage[k] = 0; this.slife[k] = (0.45 + (k % 4) * 0.08) * SLOW;
    }
  }

  /** Draw the chest (closed, popping, open), its glow, sparkles and the rising prize at the current origin. */
  drawChest(ctx: Ctx, fallbackTier = 1) {
    const o = this.opts;
    if (!o) { chest(ctx, false, fallbackTier); return; }
    const t = this.t, rar = rarityOf(o.tier);
    const flyAt = this.total - FLY;
    // Rare+ glow behind the open chest: soft rays that swell and fade (no blinking).
    if (this.opened && o.tier >= 3 && t < flyAt + 0.1) {
      const g = clamp((t - OPEN) / (0.2 * SLOW), 0, 1) * (1 - clamp((t - flyAt) / (0.1 * SLOW), 0, 1));
      ctx.globalAlpha = 0.28 * g;
      const rays = o.tier >= 5 ? 7 : 4;
      for (let k = 0; k < rays; k++) {
        const a = -Math.PI / 2 + (k - (rays - 1) / 2) * 0.32 + Math.sin(t * 1.5 / SLOW) * 0.05;
        for (let d = 6; d < (o.tier >= 5 ? 40 : 28); d += 2) box(ctx, rar.color, Math.round(Math.cos(a) * d) - 1, -12 + Math.round(Math.sin(a) * d), 3, 2);
      }
      ctx.globalAlpha = 1;
    }
    // Lid: a little rattle before it pops, then the open sprite with a 1px hop.
    if (!this.opened) {
      // Anticipation: a slow rattle that builds over the last beat before the lid pops.
      const w = 0.1 * SLOW, k = (t - OPEN + w) / w;
      const shake = k > 0 ? Math.round(Math.sin((t - OPEN + w) * 60 / SLOW * 1.5) * (0.4 + 0.6 * k)) : 0;
      ctx.translate(shake, 0); chest(ctx, false, o.chestTier ?? o.tier); ctx.translate(-shake, 0);
    } else {
      const hop = t < OPEN + 0.08 * SLOW ? -1 : 0;
      ctx.translate(0, hop); chest(ctx, true, o.chestTier ?? o.tier); ctx.translate(0, -hop);
    }
    // Sparkles.
    for (let k = 0; k < SPARKS; k++) {
      const a = this.sage[k], life = this.slife[k];
      if (a >= life) continue;
      ctx.globalAlpha = 1 - a / life;
      const big = k % 3 === 0;
      box(ctx, k % 2 ? '#fff4c8' : rar.color, Math.round(this.sx[k]), Math.round(this.sy[k]), big ? 2 : 1, big ? 2 : 1);
    }
    ctx.globalAlpha = 1;
    // Remember where the chest is on screen: the prize rises from here in drawOverlay, above
    // every sprite, so the hero kneeling beside the chest never hides it.
    const m = logical(ctx);
    this.cx = m.e + m.c * -12; this.cy = m.f + m.d * -12; this.scale = m.a;
  }

  private prizeAt(t: number) {
    const u = ease(clamp((t - RISE) / (RISEN - RISE), 0, 1));
    const s = Math.max(1, this.scale);
    this.px = this.cx;
    this.py = this.cy - (30 * u + (t > RISEN ? Math.sin((t - RISEN) * 6 / SLOW) : 0)) * s;
    return 0.5 + 0.5 * u;
  }

  private drawPrize(ctx: Ctx, x: number, y: number, s: number) {
    const o = this.opts!;
    if (o.reward.kind === 'item') {
      const w = Math.round(22 * s);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(o.reward.icon, Math.round(x - w / 2), Math.round(y - w / 2), w, w);
    } else {
      // A little stack of coins.
      for (let k = 0; k < 3; k++) {
        const cx = Math.round(x + (k - 1) * 5 * s), cy = Math.round(y - (k === 1 ? 2 : 0));
        box(ctx, ink, cx - 3, cy - 3, 6, 6);
        box(ctx, '#e8a82c', cx - 2, cy - 2, 4, 4);
        box(ctx, '#ffe48c', cx - 2, cy - 2, 2, 2);
      }
    }
  }

  /** Banner and fly-in, in screen space (call after all world sprites). */
  drawOverlay(ctx: Ctx) {
    const o = this.opts;
    if (!o) return;
    const t = this.t, rar = rarityOf(o.tier);
    const flyAt = this.total - FLY;
    // The prize rises out of the chest and hovers until the fly-in.
    const ps = this.prizeAt(Math.min(t, flyAt));
    if (t >= RISE && t < flyAt) this.drawPrize(ctx, this.px, this.py, ps * Math.max(1, this.scale));
    // Banner: "Obtained X!" in a pixel ribbon, rarity coloured, above the hovering prize.
    if (t >= BANNER && !o.card) {
      const fade = clamp((t - BANNER) / (0.1 * SLOW), 0, 1) * (1 - clamp((t - flyAt) / (0.2 * SLOW), 0, 1));
      if (fade > 0) {
        const title = o.reward.kind === 'item' ? `Obtained ${o.reward.name}!` : o.reward.text;
        const note = o.reward.kind === 'item' ? (o.reward.note ?? rar.name) : '';
        // 11 px puts the pixel font's own pixels on canvas pixels (crisp); long names step down.
        const fit = (px: number) => { ctx.font = `bold ${px}px ${PIXEL_FONT}`; return ctx.measureText(title).width <= 162; };
        const big = fit(11);
        if (!big && !fit(8)) ctx.font = `bold 7px ${PIXEL_FONT}`;
        const w = Math.min(176, Math.ceil(ctx.measureText(title).width) + 14);
        const h = note ? (big ? 25 : 21) : (big ? 15 : 13);
        const x = Math.round(clamp(this.px - w / 2, 2, 178 - w));
        const y = Math.round(clamp(this.py - 18 * Math.max(1, this.scale) - h, 4, 300));
        ctx.globalAlpha = fade;
        box(ctx, ink, x - 1, y - 1, w + 2, h + 2);
        box(ctx, '#1c1830', x, y, w, h);
        box(ctx, rar.color, x, y, w, 1);
        box(ctx, rar.color, x, y + h - 1, w, 1);
        box(ctx, rar.color, x - 3, y + 2, 3, h - 4);       // ribbon tails
        box(ctx, rar.color, x + w, y + 2, 3, h - 4);
        ctx.textAlign = 'center';
        ctx.fillStyle = o.reward.kind === 'gold' ? '#ffd76a' : rar.color;
        ctx.fillText(title, Math.round(x + w / 2), y + (big ? 11 : 9), w - 6);   // never past the ribbon
        if (note) {
          ctx.font = `bold ${big && ctx.measureText(note).width <= 162 ? 11 : 7}px ${PIXEL_FONT}`;
          ctx.fillStyle = '#d8d0c0';
          ctx.fillText(note, Math.round(x + w / 2), y + (big ? 21 : 18), w - 6);
        }
        ctx.globalAlpha = 1;
      }
    }
    // Fly-in to the target (Heroes tab / gold counter), shrinking, with a short trail.
    if (t >= flyAt) {
      const u = ease(clamp((t - flyAt) / FLY, 0, 1));
      const to = o.target?.() ?? { x: this.px, y: this.py - 40 };
      for (let k = 3; k >= 0; k--) {
        const uu = Math.max(0, u - k * 0.06);
        const x = this.px + (to.x - this.px) * uu, y = this.py + (to.y - this.py) * uu - Math.sin(Math.PI * uu) * 24;
        if (k) { ctx.globalAlpha = 0.5 - k * 0.1; box(ctx, rar.color, Math.round(x) - 1, Math.round(y) - 1, 2, 2); continue; }
        ctx.globalAlpha = 1;
        this.drawPrize(ctx, x, y, Math.max(0.35, Math.max(1, this.scale) * (1 - 0.6 * u)));
      }
      ctx.globalAlpha = 1;
    }
  }
}
