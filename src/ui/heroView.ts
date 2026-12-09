// Hero status screen (Todd: "a status screen like the FF menus"; t295u: "the character bigger, more
// detail, fill out the empty space"). A full-screen 16-bit window:
//  - a framed stage filling the top ~45%: a job-themed backdrop (arched window, pillars, tiled floor,
//    a stone pedestal and floor shadow) with the hero LARGE (~2/3 of the stage width) at an integer
//    scale of the 2x-backing sprite (party.ts drawHeroPortrait: the same hi-res renderer as the world,
//    so the equipped procedural weapon, shield, helmet, armor, cape and ring all show), a rarity glow
//    from the best equipped tier and, for Epic and Legendary gear, a shimmer and sparkles. Idle
//    breathing and cloak stir; tap for an attack, then a victory pose; swipe or arrows to switch;
//  - the job / JL / level banner built into the stage frame;
//  - big equipment icons, HP / ATK / DEF / SPD / MAG pixel stat bars, abilities and the next one,
//    Change job and Level up pinned to the bottom (no dead band; the body scrolls on short phones).
// Everything on the stage is drawn at one pixel grid: the backdrop at sprite-pixel resolution, then
// the whole stage scaled by the same integer k with nearest-neighbour sampling.
import { format, heroNames, slots, type Game } from '../economy';
import { drawHeroPortrait, PORTRAIT_BOX, type PortraitPose } from '../party';
import { jobOf } from '../jobs/data';
import { jobLevel, isPromoted } from '../jobs/state';
import { jobTitle, learnedAbilities, nextAbility } from '../jobs/progression';
import { rarityOf } from '../treasure';
import { BASE, setBase } from '../projection';
import { PixelBar, PixelButton, PixelPanel } from './pixel';
import { bestTier, heroStats, stageScale } from './heroStats';
import { pushBack } from './backstack';

export interface HeroViewDeps {
  game: Game;
  node: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => HTMLElementTagNameMap[K];
  button: (label: string, className: string, onClick: () => void) => HTMLButtonElement;
  gearName: (row: number) => string;
  gearPicture: (row: number) => HTMLCanvasElement;
  /** Hero level-up: label for the button, whether it is affordable, and the action. */
  levelLabel: (i: number) => string;
  canLevel: (i: number) => boolean;
  levelUp: (i: number) => void;
  /** Open the job picker for hero i. */
  changeJob: (i: number) => void;
  /** t387u: the Heroes card's job-level button, and the spells the old rows listed (optional). */
  jobLabel?: (i: number) => string;
  canJob?: (i: number) => boolean;
  jobUp?: (i: number) => void;
  spellText?: (i: number) => { known: string; next?: string };
  sound: (s: 'select' | 'hit' | 'victory') => void;
  onClose: () => void;
}

const POSE_TIME = 0.9;
/** Sprite canvas (backing px) and where the feet sit in it. */
const AW = PORTRAIT_BOX.w * BASE, AH = PORTRAIT_BOX.h * BASE;
const FOOT_X = PORTRAIT_BOX.footX * BASE, FOOT_Y = PORTRAIT_BOX.footY * BASE;
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- colour helpers ----------------------------------------------------------------------------
const hexRgb = (h: string) => { const n = parseInt(h.replace('#', '').slice(0, 6).padEnd(6, '0'), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a: string, b: string, t: number) => {
  const x = hexRgb(a), y = hexRgb(b);
  return '#' + x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, '0')).join('');
};
const hash = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; return (Math.imul(h, 0x2c1b3c6d) >>> 0) % 1000 / 1000; };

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
function paintBackdrop(c: CanvasRenderingContext2D, lw: number, lh: number, cx: number, floor: number, heroW: number, jc: string) {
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
  let i = start, raf = 0, pose: PortraitPose = 'idle', poseT = 0, taps = 0, last = performance.now();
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
  canvas.setAttribute('aria-label', 'Tap the hero to pose');
  const banner = d.node('div', 'hv-banner');
  const dots = d.node('div', 'hv-dots');
  stage.append(canvas, banner, dots, prev, next);
  // Taps on the arrows are not stage taps (no pose, no swipe).
  for (const b of [prev, next]) b.addEventListener('pointerdown', e => e.stopPropagation());
  const info = d.node('div', 'hv-info');
  body.append(stage, info);
  root.append(head, body);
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

  const drawSprite = (clock: number, p: PortraitPose, t: number) => {
    const a = art.getContext('2d')!;
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.clearRect(0, 0, AW, AH);
    a.setTransform(BASE, 0, 0, BASE, 0, 0);
    setBase(a, BASE);
    a.imageSmoothingEnabled = false;
    a.translate(PORTRAIT_BOX.footX, PORTRAIT_BOX.footY);
    drawHeroPortrait(a, g, i, clock, p, t);
  };

  /** The hero's drawn bounds (backing px) in the idle pose: sets the scale and centring. */
  const measure = () => {
    drawSprite(0.01, 'idle', 0);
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
    k = stageScale(devW, devH * 0.74, heroW, heroH, 0.68, 1);
    lw = Math.ceil(devW / k); lh = Math.ceil(devH / k);
    cx = Math.floor(lw / 2); floor = Math.min(lh - 6, Math.round(lh * 0.86));
    back = mk(lw, lh); comp = mk(lw, lh);
    backKey = '';
  };

  const paint = (clock: number) => {
    const h = g.heroes[i], jc = jobOf(h.job).color;
    const key = `${i}:${h.job}:${lw}x${lh}`;
    if (key !== backKey) {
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
      const sx = Math.round(cx + (hash(s, 1) - 0.5) * (bbox.x1 - bbox.x0) * 1.3), sy = Math.round(floor - 10 - hash(s, 2) * (floor - 20) - (clock * 3 * (1 + hash(s, 4))) % 18);
      c.fillRect(sx, sy, 1, 1);
    }
    // Floor shadow under the feet.
    const ox = cx - Math.round((bbox.x0 + bbox.x1) / 2), oy = floor - FOOT_Y;
    const sw = Math.round((bbox.x1 - bbox.x0) * 0.36);
    ellipse(c, cx, floor, sw, 2, 'rgba(8,8,24,0.45)');
    // Rarity glow: the silhouette in the best gear's rarity colour, a pixel out all round.
    const tier = bestTier(g, i), rar = rarityOf(tier);
    const sc = sil.getContext('2d')!;
    sc.globalCompositeOperation = 'source-over'; sc.clearRect(0, 0, AW, AH); sc.drawImage(art, 0, 0);
    sc.globalCompositeOperation = 'source-in'; sc.fillStyle = rar.color; sc.fillRect(0, 0, AW, AH);
    const pulse = reduceMotion ? 0.55 : 0.42 + 0.22 * Math.sin(clock * 2.4);
    c.globalAlpha = tier >= 3 ? pulse : pulse * 0.6;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.drawImage(sil, ox + dx, oy + dy);
    if (tier >= 5) { c.globalAlpha = pulse * 0.4; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [-1, -1], [1, -1], [-1, 1], [1, 1]]) c.drawImage(sil, ox + dx, oy + dy); }
    c.globalAlpha = 1;
    c.drawImage(art, ox, oy);
    // Epic / Legendary: a shimmer sweeps across the gear now and then, and sparkles blink nearby.
    if (tier >= 5 && !reduceMotion) {
      const ph = (clock / 3.2) % 1;
      if (ph < 0.4) {
        const sh = shim.getContext('2d')!;
        sh.globalCompositeOperation = 'source-over'; sh.clearRect(0, 0, AW, AH); sh.drawImage(art, 0, 0);
        sh.globalCompositeOperation = 'source-atop';
        sh.fillStyle = tier >= 7 ? 'rgba(255,226,150,0.7)' : 'rgba(255,255,255,0.6)';
        const pos = bbox.x0 - 20 + (bbox.x1 - bbox.x0 + 40) * (ph / 0.4);
        for (let y = bbox.y0; y < bbox.y1; y++) sh.fillRect(Math.round(pos - (y - bbox.y0) * 0.5), y, 3, 1);
        c.drawImage(shim, ox, oy);
      }
      for (let s = 0; s < 3; s++) {
        const t = (clock * 0.9 + s / 3) % 1;
        if (t > 0.3) continue;
        const sx = ox + bbox.x0 + Math.round(hash(s, Math.floor(clock * 0.9 + s / 3)) * (bbox.x1 - bbox.x0));
        const sy = oy + bbox.y0 + Math.round(hash(s + 7, Math.floor(clock * 0.9 + s / 3)) * (bbox.y1 - bbox.y0) * 0.8);
        c.fillStyle = t < 0.15 ? '#ffffff' : rar.color;
        c.fillRect(sx, sy - 1, 1, 3); c.fillRect(sx - 1, sy, 3, 1);
      }
    }
    const v = canvas.getContext('2d')!;
    v.imageSmoothingEnabled = false;
    v.drawImage(comp, 0, 0, lw * k, lh * k);
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (pose !== 'idle') { poseT += dt / POSE_TIME; if (poseT >= 1) { pose = 'idle'; poseT = 0; } }
    drawSprite(now / 1000, pose, poseT);
    paint(now / 1000);
  };

  function render() {
    const h = g.heroes[i], job = jobOf(h.job), jl = jobLevel(g, i);
    title.textContent = heroNames[i];
    count.textContent = `${i + 1}/${g.heroes.length}`;
    dots.replaceChildren(...g.heroes.map((_, n) => d.node('span', n === i ? 'on' : '')));
    banner.replaceChildren(
      d.node('strong', 'hv-job', `${jobTitle(g, i)} · JL ${jl}`),
      d.node('span', 'hv-lv', `Lv ${h.level}`),
    );
    // Big equipment icons with name, tier and rarity.
    const gear = d.node('div', 'hv-gear-strip');
    for (let n = 0; n < 3; n++) {
      const row = g.gear[i * 3 + n], rar = rarityOf(row.tier);
      const cell = d.node('div', 'hv-gear-cell');
      const pic = d.gearPicture(i * 3 + n);
      pic.style.borderColor = rar.color;
      const name = d.node('strong', '', d.gearName(i * 3 + n));
      name.style.color = rar.color;
      const meta = d.node('small', '', `${slots[n]} · T${row.tier} · Lv ${row.level}`);
      const r = d.node('small', 'hv-rarity', rar.name);
      r.style.color = rar.color;
      cell.append(pic, name, meta, r);
      gear.append(cell);
    }
    // Stat bars.
    const statWin = PixelPanel('hv-statwin');
    statWin.append(d.node('p', 'hv-role', `${job.role}${isPromoted(g, i) ? ' · grown up' : ''} · ${job.perk}`));
    for (const s of heroStats(g, i)) {
      const line = d.node('div', `hv-stat hv-stat--${s.key}`);
      const bar = PixelBar('hv-bar');
      bar.set(s.frac);
      line.append(d.node('span', 'hv-stat-k', s.key), bar.el, d.node('span', 'hv-stat-v', s.text));
      statWin.append(line);
    }
    // Abilities.
    const abil = PixelPanel('hv-abilities');
    const learned = learnedAbilities(g, i), nx = nextAbility(g, i);
    abil.append(d.node('h3', 'hv-h', 'Abilities'));
    const list = d.node('div', 'hv-ability-list');
    for (const a of learned) list.append(d.node('span', 'stat-chip', a.name));
    if (!learned.length) list.append(d.node('small', 'panel-meta', 'None yet'));
    abil.append(list);
    if (nx) abil.append(d.node('small', 'next', `Next: ${nx.name} at JL ${nx.jl}. ${nx.desc}`));
    if (d.spellText) {
      const sp = d.spellText(i);
      abil.append(d.node('h3', 'hv-h', 'Spells'), d.node('small', 'spells', sp.known));
      if (sp.next) abil.append(d.node('small', 'next', sp.next));
    }
    const acts = d.node('div', 'hv-actions');
    const job2 = d.button('Change job', 'chip', () => d.changeJob(i));
    const lv = d.button(d.levelLabel(i), 'buy xp-buy', () => { d.levelUp(i); render(); });
    lv.disabled = !d.canLevel(i);
    acts.append(job2, lv);
    if (d.jobLabel && d.jobUp) {
      const jb = d.button(d.jobLabel(i), 'buy xp-buy', () => { d.jobUp!(i); render(); });
      jb.disabled = !(d.canJob?.(i) ?? true);
      acts.append(jb);
    }
    info.replaceChildren(gear, statWin, abil, acts);
    measure();
    layout();
  }

  function go(step: number) {
    i = (i + step + g.heroes.length) % g.heroes.length;
    pose = 'idle'; poseT = 0;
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
    document.removeEventListener('keydown', key, true);
    root.remove();
    backing.remove();
    d.onClose();
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };

  // Swipe to switch heroes; a tap on the stage plays an attack, then a victory pose.
  let downX = 0, downY = 0, down = false;
  stage.addEventListener('pointerdown', e => { down = true; downX = e.clientX; downY = e.clientY; });
  stage.addEventListener('pointerup', e => {
    if (!down) return;
    down = false;
    const dx = e.clientX - downX, dy = e.clientY - downY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      pose = taps++ % 2 ? 'victory' : 'attack'; poseT = 0;
      d.sound(pose === 'attack' ? 'hit' : 'victory');
    }
  });
  stage.addEventListener('pointercancel', () => { down = false; });
  addEventListener('resize', layout);
  document.addEventListener('keydown', key, true);
  const release = pushBack({ name: 'hero-view', close });
  render();
  raf = requestAnimationFrame(frame);
  queueMicrotask(() => backBtn.focus());
  return { close, refresh: render, get hero() { return i; } };
}

export { format };
