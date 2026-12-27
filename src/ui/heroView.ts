// Hero status screen (Todd: "a status screen like the FF menus"; t295u: "the character bigger, more
// detail, fill out the empty space"). A full-screen 16-bit window:
//  - a framed stage filling the top ~45%: a job-themed backdrop (arched window, pillars, tiled floor,
//    a stone pedestal and floor shadow) with the hero LARGE (~2/3 of the stage width) at a crisp
//    scale of a 4x sprite (heroFigure.ts, the same picture as the Heroes screen,
//    so the equipped procedural weapon, shield, helmet, armor, cape and ring all show), a rarity glow
//    from the best equipped tier and, for Epic and Legendary gear, a shimmer and sparkles. Idle
//    breathing and cloak stir; tap for a move (heroMoves.ts: the job's signature, then a
//    shuffled deck of the rest); swipe or arrows to switch;
//  - the job / level banner built into the stage frame;
//  - big equipment icons (tap one for its details), HP / ATK / DEF / SPD / MAG pixel stat bars, abilities and the ones still
//    to come by hero level ("Lv 20: Twin Cleave"; job milestones, 2026-12-10),
//    the XP toward the next level (heroes level up by themselves, 2026-12-27), and Change job in a
//    bar under the scrolling body (v3: always on screen with the hero); after a level or job change the body scrolls back to the stage and heroReveal.ts plays.
// Everything on the stage is drawn at one pixel grid: the backdrop at sprite-pixel resolution, then
// the whole stage scaled by the same k (half steps) with nearest-neighbour sampling.
import { format, heroNames, slots, type Game } from '../economy';
import { drawFigure, figureSpace, OLD_PX, RES } from './heroFigure';
import type { Sfx } from '../audio';
import { jobOf, rankedName } from '../jobs/data';
import { isPromoted } from '../jobs/state';
import { jobTitle, learnedAbilities, milestoneText, upcomingAbilities } from '../jobs/progression';
import { rarityOf } from '../treasure';
import { PixelBar, PixelButton, PixelPanel } from './pixel';
import { heroXp } from './heroCards';
import { bestTier, heroStats, stageScale } from './heroStats';
import { pushBack } from './backstack';
import { GLYPHS, MoveDeck, moveAt, moveFx, movesFor, moveSounds, moveTime, type FxBit, type MoveFrame, type MoveId } from './heroMoves';
import { REVEAL, revealFor, revealFrame, sparkAt, sparkBurst, type HeroSnap, type Reveal, type Spark } from './heroReveal';

export interface HeroViewDeps {
  game: Game;
  node: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => HTMLElementTagNameMap[K];
  button: (label: string, className: string, onClick: () => void) => HTMLButtonElement;
  gearName: (row: number) => string;
  gearPicture: (row: number) => HTMLCanvasElement;
  /** Open the detail sheet for gear row `row`. */
  gearDetail: (row: number) => void;
  /** Open the job picker for hero i. */
  changeJob: (i: number) => void;
  /** t387u: the spells the old rows listed (optional). */
  spellText?: (i: number) => { known: string; next?: string };
  sound: (s: Sfx) => void;
  onClose: () => void;
}

/** Sprite canvas (backing px) and where the feet sit in it. */
const AW = 56 * RES, AH = 72 * RES, FOOT_X = 28 * RES, FOOT_Y = 68 * RES;   // (room above for a tossed weapon)
/** Backing px per px of the tap moves' distances, and per dot of their little bitmaps and sparks. */
const MOVE = RES / OLD_PX, DOT = Math.round(MOVE), GLOW = 2;
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- colour helpers ----------------------------------------------------------------------------
const hexRgb = (h: string) => { const n = parseInt(h.replace('#', '').slice(0, 6).padEnd(6, '0'), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a: string, b: string, t: number) => {
  const x = hexRgb(a), y = hexRgb(b);
  return '#' + x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, '0')).join('');
};
const hash = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; return (Math.imul(h, 0x2c1b3c6d) >>> 0) % 1000 / 1000; };

/** A twinkle: one dot, or a small cross. */
function star(c: CanvasRenderingContext2D, x: number, y: number, cross: boolean) {
  c.fillRect(x, y, DOT, DOT);
  if (cross) { c.fillRect(x, y - DOT, DOT, 3 * DOT); c.fillRect(x - DOT, y, 3 * DOT, DOT); }
}

/** A filled pixel ellipse (row by row, so the edge stays crisp). */
function ellipse(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string) {
  c.fillStyle = color;
  for (let y = -Math.floor(ry); y <= Math.floor(ry); y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    c.fillRect(cx - w, cy + y, 2 * w + 1, 1);
  }
}

/**
 * The stage backdrop at sprite-pixel resolution (lw x lh), themed by the job colour: a dark hall
 * with an arched, lit window behind the hero, pillars, hanging banners, a tiled floor and a pedestal.
 */
export function paintBackdrop(c: CanvasRenderingContext2D, lw: number, lh: number, cx: number, floor: number, heroW: number, jc: string) {
  const horizon = floor - Math.max(10, Math.round(lh * 0.12));
  // Wall: 8 hard bands, darkest at the top (the FF window gradient, tinted by the job).
  for (let b = 0; b < 8; b++) {
    c.fillStyle = mix(mix(jc, '#06071a', 0.86), mix(jc, '#1c2152', 0.62), b / 7);
    c.fillRect(0, Math.floor(horizon * b / 8), lw, Math.ceil(horizon / 8) + 1);
  }
  // The arched window behind the hero, with mullions and a warm glow.
  const r = Math.max(14, Math.round(heroW * 0.62)), top = Math.max(6, horizon - Math.round(lh * 0.62));
  const glow = mix(jc, '#fff4d8', 0.55), glass = mix(jc, '#bfe4ff', 0.35), frame = mix(jc, '#0a0b20', 0.7);
  for (let y = top - r; y <= horizon; y++) {
    const dy = y - top;
    const w = dy < 0 ? Math.round(Math.sqrt(Math.max(0, r * r - dy * dy))) : r;
    if (w <= 0) continue;
    c.fillStyle = frame; c.fillRect(cx - w - 2, y, 2 * w + 5, 1);
    c.fillStyle = mix(glass, glow, Math.max(0, Math.min(1, (y - top + r) / (horizon - top + r)))); c.fillRect(cx - w, y, 2 * w + 1, 1);
  }
  c.fillStyle = frame;
  for (const m of [-0.5, 0, 0.5]) c.fillRect(cx + Math.round(m * r) - 1, top - r + 2, 2, horizon - top + r);
  c.fillRect(cx - r, top + Math.round((horizon - top) * 0.35), 2 * r + 1, 2);
  // Pillars with capitals, and banners in the job colour between them.
  const step = Math.max(26, Math.round(r * 1.3));
  for (let n = 1; n < 6; n++) for (const s of [-1, 1]) {
    const x = cx + s * (r + 6 + (n - 1) * step);
    if (x < -8 || x > lw + 8) continue;
    c.fillStyle = mix(jc, '#0b0c22', 0.78); c.fillRect(x - 3, top - r, 7, horizon - top + r);
    c.fillStyle = mix(jc, '#5a6090', 0.55); c.fillRect(x - 3, top - r, 2, horizon - top + r);
    c.fillStyle = mix(jc, '#8a90c0', 0.5); c.fillRect(x - 5, top - r - 3, 11, 3);
    const bx = x + s * Math.round(step / 2) - 4, by = top - r + 6, bh = Math.round((horizon - top + r) * 0.45);
    if (bx > -10 && bx < lw + 2) {
      c.fillStyle = mix(jc, '#000000', 0.25); c.fillRect(bx, by, 9, bh);
      c.fillStyle = mix(jc, '#ffffff', 0.25); c.fillRect(bx, by, 9, 2); c.fillRect(bx + 3, by + Math.round(bh * 0.4), 3, 3);
      c.fillStyle = mix(jc, '#000000', 0.5); c.fillRect(bx + 4, by + bh - 2, 1, 2);
      c.clearRect(bx + 3, by + bh - 1, 3, 1);
    }
  }
  // Tiled floor: rows grow toward the viewer, seams fan out from the middle.
  const fa = mix(jc, '#262a48', 0.72), fb = mix(jc, '#1a1d36', 0.76), seam = mix(jc, '#0c0d1e', 0.8);
  c.fillStyle = mix(jc, '#8a90c0', 0.45); c.fillRect(0, horizon, lw, 1);
  for (let y = horizon + 1, row = 0, hgt = 2; y < lh; y += hgt, row++, hgt = Math.min(9, hgt + 1)) {
    c.fillStyle = row % 2 ? fa : fb; c.fillRect(0, y, lw, hgt);
    c.fillStyle = seam; c.fillRect(0, y, lw, 1);
    const spread = 1 + (y - horizon) / 14;
    for (let n = -12; n <= 12; n++) c.fillRect(Math.round(cx + (n + (row % 2) * 0.5) * 12 * spread), y, 1, hgt);
  }
  // Pedestal: a stone dais under the hero.
  const prx = Math.round(heroW * 0.6) + 5, pry = Math.max(3, Math.round(prx * 0.2));
  ellipse(c, cx, floor + 3, prx + 1, pry, mix(jc, '#090a18', 0.8));
  ellipse(c, cx, floor + 2, prx, pry, mix('#6c7096', jc, 0.18));
  ellipse(c, cx, floor, prx, pry, mix('#9ea4c8', jc, 0.15));
  ellipse(c, cx, floor - 1, prx - 2, pry - 1, mix('#b8bede', jc, 0.12));
  // Corner vignette.
  c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(0, 0, 2, lh); c.fillRect(lw - 2, 0, 2, lh); c.fillRect(0, 0, lw, 2);
}

export function openHeroView(d: HeroViewDeps, start: number, host: HTMLElement = document.getElementById('game')!) {
  const g = d.game;
  let i = start, raf = 0, last = performance.now();
  /** The tapped move playing now (t 0..1), and each hero's deck of moves (a new job deals a new one). */
  let move: { id: MoveId; t: number } | null = null;
  const decks: { job: number; deck: MoveDeck }[] = [];
  const playMove = () => {
    const h = g.heroes[i], job = jobOf(h.job);
    if (decks[i]?.job !== h.job) decks[i] = { job: h.job, deck: new MoveDeck(movesFor(job.anim, !!job.look.prop)) };
    move = { id: decks[i].deck.next(), t: 0 };
    for (const s of moveSounds(move.id, -1, 0)) d.sound(s);
  };
  const root = PixelPanel('hero-view');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const head = d.node('div', 'hero-view-head');
  // Back (top left) returns to the Heroes list, like the system Back; prev / next flank the stage.
  const backBtn = PixelButton('', 'stone', () => close(), 'icon-button hv-back');
  backBtn.textContent = '◀'; backBtn.setAttribute('aria-label', 'Back to Heroes');
  const prev = PixelButton('', 'stone', () => go(-1), 'icon-button hv-prev');
  prev.textContent = '‹'; prev.setAttribute('aria-label', 'Previous hero');
  const next = PixelButton('', 'stone', () => go(1), 'icon-button hv-next');
  next.textContent = '›'; next.setAttribute('aria-label', 'Next hero');
  const title = d.node('h2', 'hv-title');
  const count = d.node('span', 'hv-count');
  head.append(backBtn, title, count);
  const body = d.node('div', 'hero-view-body');

  // The stage: a framed window with the scene canvas, the banner and the page dots.
  const stage = PixelPanel('hv-stage', 'dark') as HTMLDivElement;
  const canvas = d.node('canvas', 'hv-scene');
  canvas.setAttribute('aria-label', 'Tap the hero to see their moves');
  const banner = d.node('div', 'hv-banner');
  const dots = d.node('div', 'hv-dots');
  stage.append(canvas, banner, dots, prev, next);
  // Taps on the arrows are not stage taps (no pose, no swipe).
  for (const b of [prev, next]) b.addEventListener('pointerdown', e => e.stopPropagation());
  const info = d.node('div', 'hv-info');
  body.append(stage, info);
  // The actions sit in a bar under the scrolling body, so they are always on screen with the hero.
  const acts = d.node('div', 'hv-actions');
  root.append(head, body, acts);
  // Abilities start folded (the stage and the buttons fit together); the choice sticks while open.
  let abilOpen = false;
  // Dims the world edge to edge (behind the system bars too); the window itself clears the insets.
  const backing = d.node('div', 'hero-view-backing');
  host.append(backing, root);

  // Off-screen layers: the sprite (backing px), its silhouette (glow), the shimmer, the backdrop and
  // the composed stage at sprite-pixel resolution.
  const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const art = mk(AW, AH), sil = mk(AW, AH), shim = mk(AW, AH);
  let back = mk(1, 1), comp = mk(1, 1);
  let k = 1, devW = 1, devH = 1, lw = 1, lh = 1, cx = 0, floor = 0;
  let bbox = { x0: 0, y0: 0, x1: AW, y1: AH };
  let backKey = '';

  const drawSprite = (clock: number, m: MoveFrame | null) => {
    // At rest the hero breathes and blinks.
    const frame = reduceMotion ? 0 : Math.floor(((clock / 2.2 + i * 0.27) % 1) * 4);
    drawFigure(figureSpace(art, FOOT_X / RES, FOOT_Y / RES), g, i, frame, m, !reduceMotion && (clock + i * 1.3) % 3.7 < 0.13);
  };

  /** The hero's drawn bounds (backing px) in the idle pose: sets the scale and centring. */
  const measure = () => {
    drawSprite(0.01, null);
    const px = art.getContext('2d')!.getImageData(0, 0, AW, AH).data;
    let x0 = AW, y0 = AH, x1 = -1, y1 = -1;
    for (let y = 0; y < AH; y++) for (let xx = 0; xx < AW; xx++) if (px[(y * AW + xx) * 4 + 3] > 8) {
      if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    bbox = x1 < 0 ? { x0: 0, y0: 0, x1: AW, y1: AH } : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
  };

  const layout = () => {
    const r = stage.getBoundingClientRect();
    const cs = getComputedStyle(stage);
    const bw = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth), bh = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    devW = Math.max(1, Math.floor((r.width - bw) * dpr)); devH = Math.max(1, Math.floor((r.height - bh) * dpr));
    canvas.width = devW; canvas.height = devH;
    canvas.style.width = `${devW / dpr}px`; canvas.style.height = `${devH / dpr}px`;
    const heroW = bbox.x1 - bbox.x0, heroH = FOOT_Y - bbox.y0;
    // Leave the banner band at the top and the dots / pedestal at the bottom.
    k = stageScale(devW, devH * 0.74, heroW, heroH, 0.68, 1, 0.5);
    lw = Math.ceil(devW / k); lh = Math.ceil(devH / k);
    cx = Math.floor(lw / 2); floor = Math.min(lh - 6, Math.round(lh * 0.86));
    back = mk(lw, lh); comp = mk(lw, lh);
    backKey = '';
  };

  const paint = (clock: number, fx?: { flash: number; hop: number; sparkT: number }, m: MoveFrame | null = null, bits: FxBit[] = []) => {
    const h = g.heroes[i], jc = jobOf(h.job).color;
    const key = `${i}:${h.job}:${lw}x${lh}`;
    if (frozenBack) {
      // Before the reveal's swap: keep the old job's backdrop.
      const b = back.getContext('2d')!;
      b.clearRect(0, 0, lw, lh); b.drawImage(frozenBack, 0, 0);
      backKey = '';
    } else if (key !== backKey) {
      const b = back.getContext('2d')!;
      b.clearRect(0, 0, lw, lh);
      paintBackdrop(b, lw, lh, cx, floor, bbox.x1 - bbox.x0, jc);
      backKey = key;
    }
    const c = comp.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.drawImage(back, 0, 0);
    // Twinkles in the window and motes drifting up in its light.
    if (!reduceMotion) for (let s = 0; s < 7; s++) {
      const on = (clock * 0.7 + hash(s, 3)) % 1 < 0.35;
      if (!on) continue;
      c.fillStyle = s % 2 ? '#ffffff' : '#fff1b8';
      const sx = Math.round(cx + (hash(s, 1) - 0.5) * (bbox.x1 - bbox.x0) * 1.3), sy = Math.round(floor - 10 - hash(s, 2) * (floor - 20) - (clock * 3 * (1 + hash(s, 4))) % 18 * MOVE);
      star(c, sx, sy, false);
    }
    // Floor shadow under the feet.
    const mx0 = cx + Math.round((m?.dx ?? 0) * MOVE), lift = Math.round((m?.lift ?? 0) * MOVE);
    const ox = m?.hidden ? -9999 : mx0 - Math.round((bbox.x0 + bbox.x1) / 2), oy = floor - FOOT_Y - Math.round((fx?.hop ?? 0) * MOVE) - lift;
    // It shrinks as a leap takes the hero up.
    const sw = Math.round((bbox.x1 - bbox.x0) * 0.36 * Math.max(0.35, 1 - lift / (90 * MOVE)));
    if (!m?.hidden) ellipse(c, mx0, floor, sw, 5, 'rgba(8,8,24,0.45)');
    // Rarity glow: the silhouette in the best gear's rarity colour, a pixel out all round.
    const tier = bestTier(g, i), rar = rarityOf(tier);
    const sc = sil.getContext('2d')!;
    sc.globalCompositeOperation = 'source-over'; sc.clearRect(0, 0, AW, AH); sc.drawImage(art, 0, 0);
    sc.globalCompositeOperation = 'source-in'; sc.fillStyle = rar.color; sc.fillRect(0, 0, AW, AH);
    const pulse = reduceMotion ? 0.55 : 0.42 + 0.22 * Math.sin(clock * 2.4);
    c.globalAlpha = tier >= 3 ? pulse : pulse * 0.6;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.drawImage(sil, ox + dx * GLOW, oy + dy * GLOW);
    if (tier >= 5) { c.globalAlpha = pulse * 0.4; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [-1, -1], [1, -1], [-1, 1], [1, 1]]) c.drawImage(sil, ox + dx * GLOW, oy + dy * GLOW); }
    c.globalAlpha = 1;
    c.drawImage(art, ox, oy);
    if (fx && fx.flash > 0) {
      // Reveal flash: a gold halo and the hero washing to white.
      sc.globalCompositeOperation = 'source-over'; sc.clearRect(0, 0, AW, AH); sc.drawImage(art, 0, 0);
      sc.globalCompositeOperation = 'source-in'; sc.fillStyle = '#fff3b0'; sc.fillRect(0, 0, AW, AH);
      c.globalAlpha = 0.8 * fx.flash;
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1]]) c.drawImage(sil, ox + dx * GLOW, oy + dy * GLOW);
      sc.globalCompositeOperation = 'source-in'; sc.fillStyle = '#ffffff'; sc.fillRect(0, 0, AW, AH);
      c.globalAlpha = 0.9 * fx.flash; c.drawImage(sil, ox, oy);
      c.globalAlpha = 0.28 * fx.flash; c.fillStyle = '#fff6d8'; c.fillRect(0, 0, lw, lh);
      c.globalAlpha = 1;
    }
    // The move's own pixels: notes, hearts, dust, the trail of a cut.
    for (const b of bits) {
      const rows = GLYPHS[b.g], bx = Math.round(cx + b.x * MOVE - rows[0].length * DOT / 2), by = Math.round(floor + b.y * MOVE - rows.length * DOT / 2);
      c.globalAlpha = b.a;
      c.fillStyle = b.color;
      rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '#') c.fillRect(bx + x * DOT, by + y * DOT, DOT, DOT); });
    }
    c.globalAlpha = 1;
    if (fx && sparks.length && fx.sparkT >= 0) {
      const mx = ox + Math.round((bbox.x0 + bbox.x1) / 2), my = oy + Math.round((bbox.y0 + FOOT_Y) / 2);
      for (const p of sparks) {
        const q = sparkAt(p, fx.sparkT);
        if (!q) continue;
        const sx = Math.round(mx + q.x * MOVE), sy = Math.round(my + q.y * MOVE);
        c.globalAlpha = Math.min(1, q.a * 1.4);
        c.fillStyle = q.a > 0.7 ? '#ffffff' : p.color;
        star(c, sx, sy, p.size > 1);
      }
      c.globalAlpha = 1;
    }
    // Epic / Legendary: a shimmer sweeps across the gear now and then, and sparkles blink nearby.
    if (tier >= 5 && !reduceMotion) {
      const ph = (clock / 3.2) % 1;
      if (ph < 0.4) {
        const sh = shim.getContext('2d')!;
        sh.globalCompositeOperation = 'source-over'; sh.clearRect(0, 0, AW, AH); sh.drawImage(art, 0, 0);
        sh.globalCompositeOperation = 'source-atop';
        sh.fillStyle = tier >= 7 ? 'rgba(255,226,150,0.7)' : 'rgba(255,255,255,0.6)';
        const pos = bbox.x0 - 20 + (bbox.x1 - bbox.x0 + 40) * (ph / 0.4);
        for (let y = bbox.y0; y < bbox.y1; y++) sh.fillRect(Math.round(pos - (y - bbox.y0) * 0.5), y, 3 * DOT, 1);
        c.drawImage(shim, ox, oy);
      }
      for (let s = 0; s < 3; s++) {
        const t = (clock * 0.9 + s / 3) % 1;
        if (t > 0.3) continue;
        const sx = ox + bbox.x0 + Math.round(hash(s, Math.floor(clock * 0.9 + s / 3)) * (bbox.x1 - bbox.x0));
        const sy = oy + bbox.y0 + Math.round(hash(s + 7, Math.floor(clock * 0.9 + s / 3)) * (bbox.y1 - bbox.y0) * 0.8);
        c.fillStyle = t < 0.15 ? '#ffffff' : rar.color;
        star(c, sx, sy, true);
      }
    }
    const v = canvas.getContext('2d')!;
    v.imageSmoothingEnabled = false;
    v.drawImage(comp, 0, 0, lw * k, lh * k);
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (move) {
      const was = move.t;
      move.t += dt / moveTime(move.id);
      for (const s of moveSounds(move.id, was, move.t)) d.sound(s);
      if (move.t >= 1) move = null;
    }
    const fx = revealStep(now);
    if (fx && !fx.swapped && old) {
      // Still the old look: the frame from before the change, at its own bounds.
      const a = art.getContext('2d')!;
      a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, AW, AH); a.drawImage(old.art, 0, 0);
      const keep = bbox; bbox = old.bbox;
      paint(now / 1000, fx);
      bbox = keep;
    } else {
      const m = move && moveAt(move.id, move.t, reduceMotion);
      // Vanished: `art` keeps the last look (a reveal starting now copies it), paint() leaves it out.
      if (!m?.hidden) drawSprite(now / 1000, m);
      paint(now / 1000, fx ?? undefined, m, move && !reduceMotion ? moveFx(move.id, move.t, jobOf(g.heroes[i].job).color) : []);
    }
  };

  // ---- the reveal after a level / job change / class change ----------------------------------------
  const snaps: (HeroSnap | undefined)[] = [];
  const snapOf = (n: number): HeroSnap => ({ level: g.heroes[n].level, job: g.heroes[n].job, adult: isPromoted(g, n) });
  /** The look from before the change (sprite, bounds, backdrop), held until the swap. */
  let old: { art: HTMLCanvasElement; bbox: typeof bbox } | null = null;
  let frozenBack: HTMLCanvasElement | null = null;
  let sparks: Spark[] = [];
  let rev: (Reveal & { phase: 'scroll' | 'play'; t0: number; swapped: boolean; texted: boolean }) | null = null;
  let floatEl: HTMLElement | null = null;
  const reveal = (r: Reveal) => {
    move = null;
    // Freeze what is on the stage right now (the frame loop drew the old look last).
    const oa = mk(AW, AH); oa.getContext('2d')!.drawImage(art, 0, 0);
    old = { art: oa, bbox: { ...bbox } };
    if (!reduceMotion) { frozenBack = mk(back.width, back.height); frozenBack.getContext('2d')!.drawImage(back, 0, 0); }
    floatEl?.remove(); floatEl = null;
    stage.classList.remove('hv-revealing');
    rev = { ...r, phase: 'scroll', t0: performance.now(), swapped: false, texted: false };
    // Back up to the hero first.
    if (body.scrollTop > 0) {
      if (reduceMotion) body.scrollTop = 0;
      else body.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const endReveal = () => {
    rev = null; old = null; frozenBack = null; sparks = [];
    floatEl?.remove(); floatEl = null;
    stage.classList.remove('hv-revealing');
  };
  const swapNow = () => {
    if (!rev) return;
    rev.swapped = true; old = null; frozenBack = null; backKey = '';
    setBanner();
    banner.classList.remove('hv-banner-pop'); void banner.offsetWidth; banner.classList.add('hv-banner-pop');
    const jc = jobOf(g.heroes[i].job).color;
    sparks = reduceMotion ? [] : sparkBurst(26, (bbox.x1 - bbox.x0) / MOVE, (FOOT_Y - bbox.y0) / MOVE, ['#fff1a0', '#ffd34a', jc, '#a8e8ff'], (rev.t0 | 0) + i);
    stage.classList.add('hv-revealing');
  };
  /** One frame of the reveal: scroll -> flash -> swap / hop -> sparkles -> words. */
  const revealStep = (now: number) => {
    if (!rev) return null;
    if (rev.phase === 'scroll') {
      // Wait for the stage to be on screen (the smooth scroll back to the top).
      if (body.scrollTop > 2 && now - rev.t0 < REVEAL.scrollMax) return { flash: 0, hop: 0, swapped: false, sparkT: -1 };
      if (body.scrollTop > 2) body.scrollTop = 0;
      rev.phase = 'play'; rev.t0 = now;
    }
    const f = revealFrame(now - rev.t0, reduceMotion);
    if (f.swapped && !rev.swapped) swapNow();
    if (f.text && !rev.texted) {
      rev.texted = true;
      floatEl = d.node('div', `hv-float hv-float--${rev.kind}`, rev.text);
      floatEl.setAttribute('role', 'status');
      stage.append(floatEl);
    }
    if (f.done) { endReveal(); return null; }
    return f;
  };

  function setBanner() {
    banner.replaceChildren(
      d.node('strong', 'hv-job', jobTitle(g, i)),
      d.node('span', 'hv-lv', `Lv ${g.heroes[i].level}`),
    );
  }

  function render() {
    const h = g.heroes[i], job = jobOf(h.job);
    // Did this hero just level up, change job or grow up? Then celebrate it on the stage.
    const snap = snapOf(i), r = revealFor(snaps[i], snap, jobTitle(g, i));
    snaps[i] = snap;
    if (r) reveal(r);
    title.textContent = heroNames[i];
    count.textContent = `${i + 1}/${g.heroes.length}`;
    dots.replaceChildren(...g.heroes.map((_, n) => d.node('span', n === i ? 'on' : '')));
    // The banner keeps the old words until the reveal swaps the look.
    if (!rev || rev.swapped) setBanner();
    // Equipment: icon, one-line name (full name on long-press / screen readers), tier and level.
    const gear = d.node('div', 'hv-gear-strip');
    for (let n = 0; n < 3; n++) {
      const row = g.gear[i * 3 + n], rar = rarityOf(row.tier), full = d.gearName(i * 3 + n);
      const cell = d.node('button', 'hv-gear-cell');
      cell.type = 'button';
      cell.addEventListener('click', () => d.gearDetail(i * 3 + n));
      cell.title = `${full} · ${slots[n]} · T${row.tier} ${rar.name} · Lv ${row.level}`;
      cell.setAttribute('aria-label', `${cell.title}. Details`);
      const pic = d.gearPicture(i * 3 + n);
      pic.style.borderColor = rar.color;
      const name = d.node('strong', '', full);
      name.style.color = rar.color;
      const meta = d.node('small', '', `T${row.tier} · Lv ${row.level}`);
      const words = d.node('span', 'hv-gear-words');
      words.append(name, meta);
      cell.append(pic, words);
      gear.append(cell);
    }
    // Stat bars, two columns.
    const statWin = PixelPanel('hv-statwin');
    statWin.append(d.node('p', 'hv-role', `${job.role}${isPromoted(g, i) ? ' · grown up' : ''} · ${job.perk}`));
    const xp = heroXp(g, i), xpLine = d.node('div', 'hv-stat'), xpBar = PixelBar('hv-bar', 'xp');
    xpBar.set(xp.frac);
    xpBar.el.setAttribute('aria-label', xp.label);
    xpLine.append(d.node('span', 'hv-stat-k', 'XP'), xpBar.el, d.node('span', 'hv-stat-v', xp.text));
    statWin.append(xpLine);
    const grid = d.node('div', 'hv-stat-grid');
    statWin.append(grid);
    for (const s of heroStats(g, i)) {
      const line = d.node('div', `hv-stat hv-stat--${s.key}`);
      const bar = PixelBar('hv-bar');
      bar.set(s.frac);
      line.append(d.node('span', 'hv-stat-k', s.key), bar.el, d.node('span', 'hv-stat-v', s.text));
      grid.append(line);
    }
    // Abilities and spells, folded to one line until tapped.
    const abil = PixelPanel('hv-abilities', undefined, 'details') as HTMLDetailsElement;
    abil.open = abilOpen;
    abil.addEventListener('toggle', () => { abilOpen = abil.open; });
    const learned = learnedAbilities(g, i), soon = upcomingAbilities(g, i);
    const sum = d.node('summary', 'hv-abil-sum');
    const spellCount = d.spellText ? d.spellText(i).known.split(', ').filter(x => x && x !== 'None yet').length : 0;
    sum.append(d.node('span', 'hv-h', 'Abilities'), d.node('small', 'hv-abil-peek',
      [learned.map(a => rankedName(a, g.heroes[i].level)).join(', ') || 'None yet', spellCount ? `${spellCount} spell${spellCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')));
    abil.append(sum);
    const list = d.node('div', 'hv-ability-list');
    for (const a of learned) list.append(d.node('span', 'stat-chip', rankedName(a, g.heroes[i].level)));
    if (!learned.length) list.append(d.node('small', 'panel-meta', 'None yet'));
    abil.append(list);
    if (soon.length) {
      // Job milestones: what this job teaches next, by hero level.
      abil.append(d.node('h3', 'hv-h', 'Coming up'));
      const up = d.node('ul', 'hv-upcoming');
      for (const a of soon) {
        const li = d.node('li', '', milestoneText(a));
        li.title = a.desc;
        up.append(li);
      }
      abil.append(up);
    }
    if (d.spellText) {
      const sp = d.spellText(i);
      abil.append(d.node('h3', 'hv-h', 'Spells'), d.node('small', 'spells', sp.known));
      if (sp.next) abil.append(d.node('small', 'next', sp.next));
    }
    const job2 = d.button('Change job', 'chip', () => d.changeJob(i));
    acts.replaceChildren(job2);
    info.replaceChildren(gear, statWin, abil);
    measure();
    layout();
  }

  function go(step: number) {
    endReveal();
    i = (i + step + g.heroes.length) % g.heroes.length;
    move = null;
    d.sound('select');
    render();
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    release();
    cancelAnimationFrame(raf);
    removeEventListener('resize', layout);
    ro?.disconnect();
    document.removeEventListener('keydown', key, true);
    root.remove();
    backing.remove();
    d.onClose();
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };

  // Swipe to switch heroes; a tap on the stage plays the hero's next move.
  let downX = 0, downY = 0, down = false;
  stage.addEventListener('pointerdown', e => { down = true; downX = e.clientX; downY = e.clientY; });
  stage.addEventListener('pointerup', e => {
    if (!down) return;
    down = false;
    const dx = e.clientX - downX, dy = e.clientY - downY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) playMove();
  });
  stage.addEventListener('pointercancel', () => { down = false; });
  addEventListener('resize', layout);
  // The stage grows into spare height (and gives it back when Abilities opens): re-fit the canvas.
  let lastStageH = 0;
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    const h = stage.clientHeight;
    if (h !== lastStageH) { lastStageH = h; layout(); }
  }) : null;
  ro?.observe(stage);
  document.addEventListener('keydown', key, true);
  const release = pushBack({ name: 'hero-view', close });
  render();
  raf = requestAnimationFrame(frame);
  queueMicrotask(() => backBtn.focus());
  return { close, refresh: render, get hero() { return i; } };
}

export { format };
