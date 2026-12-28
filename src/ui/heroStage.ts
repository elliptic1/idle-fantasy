// The big hero on the Heroes screen (Todd 2026-12-27: "a big, detailed picture of my hero ... showing me
// the armor and the weapon and the helmet on them"). The hero faces us wearing what they have equipped,
// drawn by heroFigure.ts, then scaled in half steps
// (whole ones made one hero half the size of the next). Each item has a tag (gearDollView.ts) tied by a line to where it is worn; tapping the
// tag or the item on the hero picks it, and a change to an item flashes there. "Upgrade best" puts a
// spotlight on the item it is about to change.
import type { Game } from '../economy';
import { hdOffGrip, hdGrip, POSE } from '../hero-hd';
import { jobOf } from '../jobs/data';
import { isPromoted } from '../jobs/state';
import type { DollSpot } from './gearDoll';
import { drawFigure, figureSpace, RES } from './heroFigure';
import { sparkAt, sparkBurst, type Spark } from './heroReveal';
import { stageScale } from './heroStats';
import { paintBackdrop } from './heroView';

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

/** `since`: when the spotlight on this item started (performance.now()), so a re-render carries on with it. */
export interface StageTag { spot: DollSpot; el: HTMLElement; since?: number }

/** Fill `stage` with hero `i`; the tags are placed beside the items they name. */
export function heroStage(stage: HTMLElement, g: Game, i: number, tags: StageTag[], pick: (tag: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.className = 'hs-scene';
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const art = mk(W * RES, H * RES), wash = mk(W * RES, H * RES);
  const adult = isPromoted(g, i), job = g.heroes[i].job, spots = tags.map(t => wornAt(t.spot, adult));

  const drawHero = (frame: number) => drawFigure(figureSpace(art, FX, FY), g, i, frame);
  drawHero(0);
  // The drawn bounds size and centre the hero.
  let x0 = art.width, y0 = art.height, x1 = 0;
  const px = art.getContext('2d')!.getImageData(0, 0, art.width, art.height).data;
  for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) if (px[(y * art.width + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); }

  let k = 1, lw = 1, lh = 1, ox = 0, oy = 0, dpr = 1, back = mk(1, 1), shade = mk(1, 1), laid = '';
  const layout = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    dpr = Math.max(1, window.devicePixelRatio || 1);
    if (!w || !h || laid === `${w}x${h}@${dpr}`) return false;
    laid = `${w}x${h}@${dpr}`;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // The name sits above the hero, the tags beside them.
    const heroH = FY * RES - y0, mid = (x0 + x1) / 2 - FX * RES;
    k = stageScale(canvas.width, canvas.height - 34 * dpr, x1 - x0, heroH, 0.84, 0.93, 0.5);
    lw = Math.ceil(canvas.width / k); lh = Math.ceil(canvas.height / k);
    const cx = Math.round(lw / 2 - mid * 0.8);   // the weapon reaches out to the left: the body stands right of the middle
    ox = cx - FX * RES;
    const floor = lh - Math.max(5, Math.round((canvas.height / k - 34 * dpr / k - heroH) * 0.45));
    oy = floor - FY * RES;
    back = mk(lw, lh); shade = mk(lw, lh);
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

  /** The item in the spotlight: its tag is `up-next`, and `changed` too once it wears its new look. */
  const litTag = () => tags.findIndex(t => t.el.classList.contains('up-next'));
  const changed = (n: number) => n >= 0 && tags[n].el.classList.contains('changed');
  /** Darken all but item n: a gold ring closes in on it, then pulses; once it changed, no ring. Returns the lit radius. */
  const spotlight = (v: CanvasRenderingContext2D, n: number, now: number) => {
    const s = spots[n], done = changed(n), t = done || still ? Infinity : Math.max(0, now - (tags[n].since ?? 0));
    const far = Math.max(0, 1 - t / 380), pulse = Number.isFinite(t) && !far && Math.floor(t / 130) % 2 ? 2 : 0;
    const r = s.r * RES * 1.25 + lh * 0.5 * far * far + pulse;
    const c = shade.getContext('2d')!, cx = Math.round(ox + (FX + s.x) * RES), cy = Math.round(oy + (FY + s.y) * RES);
    // Row by row, so the circle keeps hard pixel edges.
    const disc = (rad: number, color = '') => {
      c.fillStyle = color || '#000';
      for (let y = -Math.floor(rad); y <= rad; y++) {
        const w = Math.floor(Math.sqrt(rad * rad - y * y));
        if (color) c.fillRect(cx - w, cy + y, 2 * w + 1, 1); else c.clearRect(cx - w, cy + y, 2 * w + 1, 1);
      }
    };
    c.clearRect(0, 0, lw, lh);
    c.fillStyle = '#05060fc8'; c.fillRect(0, 0, lw, lh);
    if (!done) { disc(r + 5, '#10121e'); disc(r + 3, '#ffd04a'); }
    disc(r);
    v.globalAlpha = Math.min(1, t / 150);
    v.drawImage(shade, 0, 0);
    v.globalAlpha = 1;
    return r;
  };

  const paint = (now: number) => {
    const v = canvas.getContext('2d')!;
    v.setTransform(1, 0, 0, 1, 0, 0);
    v.imageSmoothingEnabled = false;
    v.globalAlpha = 1;
    v.setTransform(k, 0, 0, k, 0, 0);
    v.drawImage(back, 0, 0);
    v.drawImage(art, ox, oy);
    const lit = litTag(), litR = lit >= 0 ? spotlight(v, lit, now) : 0;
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
    // A line from each tag to its item (in the spotlight: to the ring's edge, the others faint).
    v.setTransform(1, 0, 0, 1, 0, 0);
    tags.forEach(({ el, spot }, n) => {
      const s = spots[n], left = spot === 'weapon', on = el.classList.contains('on');
      let tx = (ox + (FX + s.x + (n === lit ? 0 : s.pin ?? 0)) * RES) * k, ty = (oy + (FY + s.y) * RES) * k;
      const fx = (left ? el.offsetLeft + el.offsetWidth : el.offsetLeft) * dpr, fy = (el.offsetTop + el.offsetHeight / 2) * dpr;
      if (n === lit) { const q = Math.max(0, 1 - (litR + 4) * k / Math.hypot(tx - fx, ty - fy)); tx = fx + (tx - fx) * q; ty = fy + (ty - fy) * q; }
      v.globalAlpha = lit >= 0 && n !== lit ? 0.25 : 1;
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
    const lit = litTag(), busy = flashes.length > 0 || (lit >= 0 && !still && !changed(lit));
    for (let n = flashes.length - 1; n >= 0; n--) if (now - flashes[n].t0 > (flashes[n].sparks.length ? 950 : FLASH)) flashes.splice(n, 1);
    const frame = still ? 0 : Math.floor(now / 600) % 4, state = `${frame}|${tags.findIndex(t => t.el.classList.contains('on'))}|${lit}${changed(lit)}`;
    if (state === shown && !resized && !busy) return;
    if (state !== shown) drawHero(frame);
    shown = state;
    paint(now);
  };
  requestAnimationFrame(tick);
  return { flash };
}
