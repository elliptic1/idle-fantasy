// The big hero on the Heroes screen (Todd 2026-12-27: "a big, detailed picture of my hero ... showing me
// the armor and the weapon and the helmet on them"). The hero faces us wearing what they have equipped,
// drawn by the world's own renderer (art.ts walker) at RES pixels per unit, then scaled by a whole number
// so it stays crisp. Each item has a tag (gearDollView.ts) tied by a line to where it is worn; tapping the
// tag or the item on the hero picks it, and a change to an item flashes there.
import { heroDress, heroKit, POSE, walker } from '../art';
import { gearType, type Game } from '../economy';
import { hdOffGrip, hdGrip } from '../hero-hd';
import { jobOf } from '../jobs/data';
import { isPromoted } from '../jobs/state';
import { setBase } from '../projection';
import type { DollSpot } from './gearDoll';
import { sparkAt, sparkBurst, type Spark } from './heroReveal';
import { stageScale } from './heroStats';
import { rarityOf } from '../treasure';
import { paintBackdrop } from './heroView';

/** Backing pixels per sprite unit (the world draws heroes at 2, fights at 3). */
const RES = 4;
/** The sprite canvas in units, and where the feet sit in it. */
const W = 52, H = 54, FX = 26, FY = 50;
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each kind of item sits on the front-facing hero: its middle and reach, in units from the feet; `pin`: how far beside it the tag's line ends (a ring is too small to end on). */
export function wornAt(spot: DollSpot, adult: boolean): { x: number; y: number; r: number; pin?: number } {
  const up = adult ? 3 : 0, [gx, gy] = hdGrip(POSE.IDLE, adult, 'front'), [ox, oy] = hdOffGrip(POSE.IDLE, adult, 'front');
  switch (spot) {
    case 'weapon': return { x: gx - 4, y: gy - 4, r: 8 };
    case 'head': return { x: 0, y: -22 - up, r: 8 };
    case 'torso': return { x: 0, y: -11 - up, r: 6.5 };
    case 'offhand': return { x: ox + 0.5, y: oy + 1, r: 7 };
    case 'back': return { x: 6.3, y: -5.5, r: 6 };
    default: return { x: ox, y: oy, r: 4, pin: 2.2 };
  }
}

export interface StageTag { spot: DollSpot; el: HTMLElement }

/** Fill `stage` with hero `i`; the tags are placed beside the items they name. */
export function heroStage(stage: HTMLElement, g: Game, i: number, tags: StageTag[], pick: (tag: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.className = 'hs-scene';
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const art = mk(W * RES, H * RES), wash = mk(W * RES, H * RES);
  const adult = isPromoted(g, i), job = g.heroes[i].job, spots = tags.map(t => wornAt(t.spot, adult));

  const worn = heroDress(g, i), dress = { ...worn, key: `${worn.key}|stage`, showCloak: true, helm: gearType(g, i * 3 + 1) === 'helmet' && !worn.santa };
  const kit = { ...heroKit(g, i), light: undefined }, band = rarityOf(g.gear[i * 3 + 2].tier).color;   // (no lantern: it would hang over the off hand's item)
  const drawHero = (frame: number) => {
    const c = art.getContext('2d', { willReadFrequently: true })!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, art.width, art.height);
    c.setTransform(RES, 0, 0, RES, FX * RES, FY * RES);
    setBase(c, RES);
    walker(c, job, 'down', null, { ...kit, dress, adult, pose: POSE.IDLE + frame });
    if (kit.ring) {
      // The world's ring is one speck of gem; up close it is a band in its rarity's colour with the gem on it.
      const [x, y] = hdOffGrip(POSE.IDLE + frame, adult, 'front');
      for (const [color, dx, dy, w, h] of [['#10121e', -1.25, -0.5, 2.5, 1.25], [band, -1, -0.25, 2, 0.75], ['#10121e', -0.75, -1, 1.5, 1.75], [kit.ring, -0.5, -0.75, 1, 1.25]] as const) {
        c.fillStyle = color; c.fillRect(x + dx, y + dy, w, h);
      }
    }
  };
  drawHero(0);
  // The drawn bounds size and centre the hero.
  let x0 = art.width, y0 = art.height, x1 = 0;
  const px = art.getContext('2d')!.getImageData(0, 0, art.width, art.height).data;
  for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) if (px[(y * art.width + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); }

  let k = 1, lw = 1, lh = 1, ox = 0, oy = 0, dpr = 1, back = mk(1, 1), laid = '';
  const layout = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    dpr = Math.max(1, window.devicePixelRatio || 1);
    if (!w || !h || laid === `${w}x${h}@${dpr}`) return false;
    laid = `${w}x${h}@${dpr}`;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // The name sits above the hero, the tags beside them.
    const heroH = FY * RES - y0, mid = (x0 + x1) / 2 - FX * RES;
    k = stageScale(canvas.width, canvas.height - 34 * dpr, x1 - x0, heroH, 0.84, 0.93);
    lw = Math.ceil(canvas.width / k); lh = Math.ceil(canvas.height / k);
    const cx = Math.round(lw / 2 - mid * 0.8);   // the weapon reaches out to the left: the body stands right of the middle
    ox = cx - FX * RES;
    const floor = lh - Math.max(5, Math.round((canvas.height / k - 34 * dpr / k - heroH) * 0.45));
    oy = floor - FY * RES;
    back = mk(lw, lh);
    paintBackdrop(back.getContext('2d')!, lw, lh, cx, floor, 24 * RES, jobOf(job).color);
    // Tags: the weapon's on the left edge, the others down the right one, level with their item.
    let lastY = -99;
    const order = tags.map((_, n) => n).sort((a, b) => spots[a].y - spots[b].y);
    for (const n of order) {
      const left = tags[n].spot === 'weapon', el = tags[n].el, th = el.offsetHeight || 44;
      let y = (oy + (FY + spots[n].y) * RES) * k / dpr - th / 2;
      if (!left) { y = Math.max(y, lastY + th + 4); }
      y = Math.max(34, Math.min(h - th - 4, y));
      if (!left) lastY = y;
      el.style.top = `${Math.round(y)}px`;
      el.style.left = left ? '4px' : ''; el.style.right = left ? '' : '4px';
    }
    return true;
  };

  /** Flashes under way: which tag, since when, how bright; an upgrade also throws sparks. */
  const flashes: { n: number; t0: number; a: number; sparks: Spark[] }[] = [];
  const FLASH = 650;
  const flash = (n: number, a: number, sparks = false) => {
    flashes.push({ n, t0: performance.now(), a, sparks: sparks && !still ? sparkBurst(18, spots[n].r * RES, spots[n].r * RES, ['#fff1a0', '#ffd34a', '#ffffff'], n + 1) : [] });
  };

  const paint = (now: number) => {
    const v = canvas.getContext('2d')!;
    v.setTransform(1, 0, 0, 1, 0, 0);
    v.imageSmoothingEnabled = false;
    v.globalAlpha = 1;
    v.setTransform(k, 0, 0, k, 0, 0);
    v.drawImage(back, 0, 0);
    v.drawImage(art, ox, oy);
    for (const f of flashes) {
      // The item's part of the hero washes to white-gold and fades.
      const t = now - f.t0, s = spots[f.n], w = wash.getContext('2d')!, cx = (FX + s.x) * RES, cy = (FY + s.y) * RES;
      w.globalCompositeOperation = 'source-over';
      w.clearRect(0, 0, wash.width, wash.height);
      w.drawImage(art, 0, 0);
      w.globalCompositeOperation = 'source-in';
      const glow = w.createRadialGradient(cx, cy, s.r * RES * 0.6, cx, cy, s.r * RES * 1.2);
      glow.addColorStop(0, '#fff3b0'); glow.addColorStop(1, '#fff3b000');
      w.fillStyle = glow; w.fillRect(0, 0, wash.width, wash.height);
      v.globalAlpha = Math.max(0, f.a * (1 - t / FLASH));
      v.drawImage(wash, ox, oy);
      for (const p of f.sparks) {
        const q = sparkAt(p, t);
        if (!q) continue;
        v.globalAlpha = Math.min(1, q.a * 1.4);
        v.fillStyle = q.a > 0.7 ? '#ffffff' : p.color;
        v.fillRect(Math.round(ox + cx + q.x), Math.round(oy + cy + q.y), p.size, p.size);
      }
      v.globalAlpha = 1;
    }
    // A line from each tag to its item.
    v.setTransform(1, 0, 0, 1, 0, 0);
    tags.forEach(({ el, spot }, n) => {
      const s = spots[n], left = spot === 'weapon', on = el.classList.contains('on');
      const tx = (ox + (FX + s.x + (s.pin ?? 0)) * RES) * k, ty = (oy + (FY + s.y) * RES) * k;
      const fx = (left ? el.offsetLeft + el.offsetWidth : el.offsetLeft) * dpr, fy = (el.offsetTop + el.offsetHeight / 2) * dpr;
      const d = 3 * dpr;
      for (const [c, w] of [['#10121e', 4], [on ? '#ffd04a' : '#ffffffa0', 2]] as const) {
        v.strokeStyle = v.fillStyle = c; v.lineWidth = w * dpr;
        v.beginPath(); v.moveTo(fx, fy); v.lineTo(tx, ty); v.stroke();
        v.fillRect(tx - d - (w - 2) * dpr / 2, ty - d - (w - 2) * dpr / 2, 2 * d + (w - 2) * dpr, 2 * d + (w - 2) * dpr);
      }
    });
  };

  // Tap an item on the hero to pick it (the nearest within reach).
  stage.addEventListener('click', e => {
    if (e.target !== canvas) return;
    const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) * dpr / k - ox) / RES - FX, y = ((e.clientY - r.top) * dpr / k - oy) / RES - FY;
    let best = -1, bd = 1.4;
    spots.forEach((s, n) => { const q = Math.hypot(x - s.x, y - s.y) / s.r; if (q < bd) { bd = q; best = n; } });
    if (best >= 0) pick(best);
  });

  // Runs while the stage is on the page: a breath now and then, and any flash. main.ts marks a changed
  // item's tag `just-forged`; that sets off its flash here.
  const forged = new Set<number>();
  let shown = '';
  const tick = (now: number) => {
    if (!canvas.isConnected) return;
    requestAnimationFrame(tick);
    const resized = layout();
    tags.forEach(({ el }, n) => { if (!forged.has(n) && el.classList.contains('just-forged')) { forged.add(n); flash(n, 0.95, true); } });
    const busy = flashes.length > 0;
    for (let n = flashes.length - 1; n >= 0; n--) if (now - flashes[n].t0 > (flashes[n].sparks.length ? 950 : FLASH)) flashes.splice(n, 1);
    const frame = still ? 0 : Math.floor(now / 600) % 4, state = `${frame}|${tags.findIndex(t => t.el.classList.contains('on'))}`;
    if (state === shown && !resized && !busy) return;
    if (state !== shown) drawHero(frame);
    shown = state;
    paint(now);
  };
  requestAnimationFrame(tick);
  return { flash };
}
