// Hometown opening: the scene player (DOM + canvas). The timeline and the save step live in
// plan.ts. Drawn in the game's own 16-bit style: a 1-unit pixel town (pre-rendered once) under the
// HD hero sprites (art.ts avatar), a camera that follows whoever has the line and closes in while
// they talk, the kit's blue window for the lines, and the world pull-back at the end.
//
// Townsfolk talk uses this scene's own zoom-in (the in-world NPC talk scene was still integrating
// when this was written); the look matches: camera closes in on the pair, a name tag and one line.
import { box, ink, walker, type WalkerKit } from '../art';
import type { Dress } from '../hero-hd';
import { facingFrom, facingToward, type Facing } from '../walk-facing';
import { jobs } from '../economy';
import { pushBack } from '../ui/backstack';
import {
  armedAt, beatAt, beats, doorOpen, ELDER_AT, FOLK, FOLK_AT, focusPoint, GATE, heroAt, HOUSE_DOORS,
  MARCH_T1, OPEN, REVEAL_T0, SMITH_AT, TOTAL, TOWN_H, TOWN_W, type TownHero,
} from './plan';
import './hometown.css';

type Ctx = CanvasRenderingContext2D;
/** Meadow drawn round the town wall (units each side), so the camera never shows an edge. */
const M = 150;

export interface HometownOpts {
  heroes: TownHero[];
  /** Each hero's weapon icon (24x24 art.ts item canvas), drawn in hand once it is handed over. */
  icons: (HTMLCanvasElement | undefined)[];
  /** GB-135: each hero's outfit (art.ts heroDress) and kit once armed (art.ts heroKit: shield, bow / harp). */
  dress?: (Dress | undefined)[];
  kit?: (WalkerKit | undefined)[];
  town: string;
  /**
   * The world reveal: draw the planet pulling back from the party (k 0 -> 1) into a buffer of about
   * the given aspect, and return it (main.ts renders the real globe). Missing or failing: a
   * painted horizon instead.
   */
  reveal?: (k: number, time: number, aspect: number) => HTMLCanvasElement | null;
  onDone: (skipped: boolean) => void;
  /**
   * Held: the town is only a backdrop (the first story plays over it). Nobody has come out yet,
   * the clock stays at 0 and there is no Skip, until begin() starts the scene.
   */
  held?: boolean;
}

/** A running hometown scene: begin() starts a held one; dispose() removes it at once. */
export interface HometownScene { begin: () => void; dispose: () => void }

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export function playHometown(root: HTMLElement, opts: HometownOpts): HometownScene {
  const list = beats(opts.heroes, opts.town);
  const layer = document.createElement('section');
  layer.className = 'intro-layer hometown-layer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', `Hometown: ${opts.town}`);
  const canvas = document.createElement('canvas');
  canvas.className = 'hometown-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const top = document.createElement('div');
  top.className = 'intro-topbar hometown-top';
  const chapter = document.createElement('div');
  chapter.className = 'intro-chapter';
  chapter.textContent = opts.town;
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'intro-skip';
  skip.textContent = 'Skip ›';
  skip.setAttribute('aria-label', 'Skip the hometown scene');
  top.append(chapter, skip);
  const say = document.createElement('div');
  say.className = 'intro-window hometown-say';
  say.hidden = true;
  const who = document.createElement('span');
  who.className = 'intro-name';
  const text = document.createElement('span');
  say.append(who, text);
  const live = document.createElement('p');
  live.className = 'intro-sr';
  live.setAttribute('aria-live', 'polite');
  layer.append(canvas, top, say, live);
  root.append(layer);

  const ctx = canvas.getContext('2d')!;
  const town = paintTown();
  const opened = performance.now();
  let started = opened, held = !!opts.held;
  skip.hidden = held;
  let raf = 0, finished = false, disposed = false, fadeTimer = 0, shownBeat: unknown = null;
  let cam = { ...focusPoint(list, 0), z: 0.8 };

  const fit = () => {
    const r = layer.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.round(r.width * dpr)), h = Math.max(160, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  };

  const finish = (skipped: boolean) => {
    if (finished || disposed) return;
    finished = true;
    release();
    try { opts.onDone(skipped); } finally {
      layer.classList.add('intro-out');
      fadeTimer = window.setTimeout(dispose, 420);
    }
  };
  // Back skips the scene (while held, the story on top has Back first).
  let release = () => {};
  const listen = () => { release = pushBack({ name: 'hometown', close: () => finish(true) }); };
  if (!held) listen();
  skip.addEventListener('click', e => { e.stopPropagation(); finish(true); });

  const loop = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    // While held, the scene's clock stands still (only the chimney smoke drifts).
    const t = held ? 0 : (now - started) / 1000, amb = (now - opened) / 1000;
    if (t >= TOTAL) { finish(false); }
    fit();
    const b = beatAt(list, t);
    if (held) { /* the story on top has the words */ } else if (b !== shownBeat) {
      shownBeat = b;
      say.hidden = !b;
      if (b) { who.textContent = b.speaker; who.hidden = !b.speaker; live.textContent = (b.speaker ? b.speaker + ': ' : '') + b.text; }
    }
    if (b && !held) {
      // Typed out at 45 characters a second (all at once with reduced motion).
      const n = reducedMotion() ? b.text.length : Math.floor((t - b.t0) * 45);
      const shown = b.text.slice(0, n);
      if (text.textContent !== shown) text.textContent = shown;
    }
    if (t >= REVEAL_T0) drawReveal(ctx, opts, t);
    else {
      const f = focusPoint(list, t), want = b ? b.zoom : t < OPEN ? 0.8 : 1;
      const k = Math.min(1, 1 - Math.exp(-(reducedMotion() ? 30 : 3) * 0.016));
      cam = { x: cam.x + (f.x - cam.x) * k, y: cam.y + (f.y - cam.y) * k, z: cam.z + (want - cam.z) * k };
      drawTown(ctx, town, cam, t, amb, opts);
      // The march out: the town fades to black as the party reaches the road.
      const out = (t - (MARCH_T1 - 1.2)) / 1.2;
      if (out > 0) { ctx.fillStyle = `rgba(8,8,20,${Math.min(1, out)})`; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    }
  };
  raf = requestAnimationFrame(loop);

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(fadeTimer);
    release();
    layer.remove();
  }
  return {
    begin: () => {
      if (!held || disposed) return;
      held = false;
      started = performance.now();
      skip.hidden = false;
      listen();
    },
    dispose,
  };
}

// ---- the town -----------------------------------------------------------------------

const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x: number, y: number) => (BAY[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
function hash(x: number, y: number) {
  let h = Math.imul(x * 374761393 + y * 668265263, 1274126177);
  h ^= h >>> 13;
  return ((Math.imul(h, 1103515245) >>> 0) % 1000) / 1000;
}
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** House bodies (top-left x, y, width, height of the walls; the door is bottom-centre). */
const HOUSES = HOUSE_DOORS.map(d => ({ x: d.x - 20, y: d.y - 26, w: 40, h: 26 }));
const SHOP = { x: SMITH_AT.x - 26, y: SMITH_AT.y - 34, w: 52, h: 34 };
const WALL = { x0: 8, y0: 14, x1: TOWN_W - 8, y1: GATE.y, gate: 12 };

/** The static town at one unit per pixel, meadow included (offset M). */
function paintTown(): HTMLCanvasElement {
  const W = TOWN_W + 2 * M, H = TOWN_H + 2 * M + 80;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H), d = img.data;
  const inside = (x: number, y: number) => x > WALL.x0 && x < WALL.x1 && y > WALL.y0 && y < WALL.y1;
  const road = (x: number, y: number) =>
    (Math.abs(x - GATE.x) < 9 && y > 86) ||                               // main street to the gate and on south
    (Math.abs(y - 98) < 5 && x > 30 && x < 210) ||                        // cross street (the folk on it)
    (Math.abs(y - 178) < 5 && x > 30 && x < 210) ||
    HOUSE_DOORS.some(h => Math.abs(x - h.x) < 4 && y > h.y && y < h.y + (h.y < 100 ? 28 : 30)) ||
    (Math.abs(x - SMITH_AT.x) < 14 && y > SMITH_AT.y && y < 98);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const x = px - M, y = py - M, i = (py * W + px) * 4;
    const n = hash(px >> 2, py >> 2) * 0.6 + hash(px, py) * 0.4;
    let col: number[];
    if (road(x, y) && (inside(x, y) || (Math.abs(x - GATE.x) < 9 && y >= WALL.y1))) {
      col = n > 0.82 ? [150, 118, 78] : n + bay(px, py) * 0.3 > 0.75 ? [186, 150, 98] : [204, 170, 112];
    } else if (inside(x, y)) {
      col = n + bay(px, py) * 0.35 > 0.78 ? [86, 150, 60] : n > 0.3 ? [108, 176, 72] : [124, 190, 84];
      if (hash(px * 7, py * 3) > 0.985) col = [236, 220, 120];                  // buttercups
    } else {
      col = n + bay(px, py) * 0.35 > 0.8 ? [62, 118, 54] : n > 0.35 ? [80, 140, 62] : [92, 156, 70];
    }
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.translate(M, M);
  const r = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  // Trees round the town (seeded, never on the road south).
  const tree = (x: number, y: number, s: number) => {
    r('#00000030', x - 7 * s, y - 1, 14 * s, 3);
    r('#5a3a26', x - 1, y - 6 * s, 3, 6 * s);
    r('#2e5a2e', x - 8 * s, y - 18 * s, 16 * s, 12 * s);
    r('#3e7a3a', x - 7 * s, y - 20 * s, 13 * s, 11 * s);
    r('#58a048', x - 5 * s, y - 19 * s, 7 * s, 5 * s);
  };
  for (let k = 0; k < 220; k++) {
    const x = Math.round(hash(k, 1) * (TOWN_W + 2 * M) - M), y = Math.round(hash(k, 2) * (TOWN_H + 2 * M + 80) - M);
    if (x > WALL.x0 - 14 && x < WALL.x1 + 14 && y > WALL.y0 - 4 && y < WALL.y1 + 22) continue;
    if (Math.abs(x - GATE.x) < 22 && y > WALL.y1) continue;
    tree(x, y, 0.8 + hash(k, 3) * 0.5);
  }
  // Flower beds and a lamp by each house.
  HOUSES.forEach((h, i) => {
    for (let k = 0; k < 6; k++) r(['#e86a8a', '#f4e070', '#f0f0ff'][(k + i) % 3], h.x + 3 + k * 2, h.y + h.h + 2 + (k & 1), 1, 1);
    r('#3c3c48', h.x + h.w + 3, h.y + h.h - 12, 1, 14); r('#ffe8a0', h.x + h.w + 2, h.y + h.h - 14, 3, 3);
  });
  // Houses: timber walls, a roof in the hero's colour is painted later (jobs differ); here the walls.
  for (const h of HOUSES) {
    r('#00000038', h.x + 2, h.y + h.h, h.w, 3);
    r('#e8d8b0', h.x, h.y, h.w, h.h);
    r('#c8b088', h.x, h.y + h.h - 3, h.w, 3);
    for (const bx of [0, 13, 26, h.w - 2]) r('#7a5236', h.x + bx, h.y, 2, h.h);
    r('#7a5236', h.x, h.y + 10, h.w, 2);
    // Windows with warm light.
    for (const wx of [5, h.w - 13]) { r(ink, wx + h.x, h.y + 13, 8, 7); r('#ffd870', wx + h.x + 1, h.y + 14, 6, 5); r('#7a5236', wx + h.x + 3, h.y + 14, 1, 5); }
    // Doorway (the door itself is drawn live).
    r(ink, h.x + h.w / 2 - 5, h.y + h.h - 13, 10, 13);
  }
  // The weapon shop: stone, a striped awning and a sword sign.
  const s = SHOP;
  r('#00000038', s.x + 2, s.y + s.h, s.w, 3);
  r('#8a8aa0', s.x, s.y, s.w, s.h);
  for (let y = 0; y < s.h; y += 5) for (let x = (y / 5) % 2 ? 0 : 4; x < s.w; x += 8) r('#6e6e86', s.x + x, s.y + y, 7, 1);
  r('#4a3a5a', s.x - 3, s.y - 10, s.w + 6, 11);
  r('#6a5478', s.x - 2, s.y - 9, s.w + 4, 4);
  for (let k = 0; k < 7; k++) r(k % 2 ? '#f4f0e8' : '#c83a3a', s.x + k * 7.6, s.y + 8, 8, 6);
  r(ink, SMITH_AT.x - 7, s.y + s.h - 16, 14, 16);
  r('#ffb050', SMITH_AT.x - 6, s.y + s.h - 15, 12, 4);   // forge glow inside
  r('#5a3a26', s.x + s.w + 2, s.y + 14, 2, 18);          // sign post
  r('#e8c068', s.x + s.w - 4, s.y + 6, 14, 9); r(ink, s.x + s.w - 4, s.y + 6, 14, 1);
  r('#d8e0f0', s.x + s.w - 2, s.y + 10, 10, 1); r('#7a5236', s.x + s.w + 6, s.y + 9, 1, 3);
  r('#3a3a4a', s.x - 10, s.y + s.h - 5, 8, 4); r('#5a5a6a', s.x - 12, s.y + s.h - 7, 12, 3);   // anvil
  // The town wall with the gate towers.
  const stone = (x: number, y: number, w: number, h: number) => {
    r('#6a6478', x, y, w, h);
    for (let yy = 0; yy < h; yy += 4) for (let xx = (yy / 4) % 2 ? 0 : 3; xx < w; xx += 6) r('#585266', x + xx, y + yy, 5, 1);
    r('#8e88a0', x, y, w, 1);
  };
  stone(WALL.x0 - 6, WALL.y0 - 8, WALL.x1 - WALL.x0 + 12, 8);
  stone(WALL.x0 - 6, WALL.y0, 6, WALL.y1 - WALL.y0 + 8);
  stone(WALL.x1, WALL.y0, 6, WALL.y1 - WALL.y0 + 8);
  stone(WALL.x0 - 6, WALL.y1, GATE.x - WALL.gate - WALL.x0 + 6, 8);
  stone(GATE.x + WALL.gate, WALL.y1, WALL.x1 - GATE.x - WALL.gate + 6, 8);
  for (const tx of [GATE.x - WALL.gate - 10, GATE.x + WALL.gate]) {
    stone(tx, WALL.y1 - 12, 10, 22);
    r('#4a4458', tx, WALL.y1 - 15, 10, 3);
    for (let k = 0; k < 10; k += 4) r('#4a4458', tx + k, WALL.y1 - 18, 2, 3);
  }
  return c;
}

const FOLK_JOB = { villager: 0, guard: 1, innkeeper: 0, sage: 2 } as const;
function folkHat(ctx: Ctx, look: typeof FOLK[number]['look'], i: number, face: Facing = 'down') {
  ctx.save();
  if (face === 'left') ctx.scale(-1, 1);
  const front = face === 'down', side = face === 'left' || face === 'right';
  if (look === 'villager') { const c = ['#e86a8a', '#3c6cb8'][i % 2]; box(ctx, c, -6, -25, 12, 4); box(ctx, c, -4, -27, 8, 2); }
  if (look === 'guard') { box(ctx, '#a8b0c8', -6, -26, 12, 5); box(ctx, '#e0e4f0', -1, -30, 2, 4); }
  if (look === 'innkeeper') { if (front) box(ctx, '#f4f0e8', -5, -12, 10, 8); else if (side) box(ctx, '#f4f0e8', 1, -12, 3, 8); }
  if (look === 'sage') { box(ctx, '#6a4aa8', -6, -25, 12, 4); if (front) box(ctx, '#f0f0f4', -4, -14, 8, 4); else if (side) box(ctx, '#f0f0f4', 1, -14, 3, 4); }
  ctx.restore();
}

// ---- GB-135: who faces which way (left, right, down = the face, up = the back) ---------------

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Hero i's heading at t from its path (plan.ts heroAt), as a screen facing. */
function heading(i: number, t: number): Facing | null {
  const a = heroAt(i, t - 0.05).p, b = heroAt(i, t + 0.05).p;
  return Math.hypot(b.x - a.x, b.y - a.y) > 0.01 ? facingFrom(b.x - a.x, b.y - a.y) : null;
}
/**
 * A hometown hero's facing at t: walking, the way it moves; standing, turned to whoever it is with
 * (its townsperson, the smith), otherwise the way it last walked.
 */
export function heroFacing(i: number, t: number): Facing {
  const h = heroAt(i, t);
  if (h.walking) return heading(i, t) ?? 'down';
  const folk = FOLK_AT[i];
  if (folk && dist(h.p, folk) < 30) return facingToward(h.p.x, h.p.y, folk.x, folk.y);
  if (dist(h.p, SMITH_AT) < 40) return facingToward(h.p.x, h.p.y, SMITH_AT.x, SMITH_AT.y);
  for (let back = 0.1; back < 6; back += 0.1) { const f = heroAt(i, t - back).walking ? heading(i, t - back) : null; if (f) return f; }
  return 'down';
}
/** A townsperson faces the camera, and turns to their hero once it has come over. */
export function folkFacing(i: number, t: number): Facing {
  const p = FOLK_AT[i], h = heroAt(i, t);
  return h.shown && dist(h.p, p) < 40 ? facingToward(p.x, p.y, h.p.x, h.p.y) : 'down';
}
/** The smith turns to the nearest hero at the shop door. */
function smithFacing(heroes: { p: { x: number; y: number }; shown: boolean }[]): Facing {
  let best: { x: number; y: number } | null = null;
  for (const h of heroes) if (h.shown && dist(h.p, SMITH_AT) < 50 && (!best || dist(h.p, SMITH_AT) < dist(best, SMITH_AT))) best = h.p;
  return best ? facingToward(SMITH_AT.x, SMITH_AT.y, best.x, best.y) : 'down';
}

export function drawTown(ctx: Ctx, town: HTMLCanvasElement, cam: { x: number; y: number; z: number }, t: number, amb: number, opts: HometownOpts) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  // Base scale: ~200 units across a phone's width, ~130 down a landscape screen.
  const Z = Math.min(W / 200, H / 130) * cam.z;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#3a6a34';
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(Z, 0, 0, Z, Math.round(W / 2 - cam.x * Z), Math.round(H * 0.42 - cam.y * Z));
  ctx.drawImage(town, -M, -M);
  // Roofs in each hero's colour, chimneys with smoke.
  HOUSES.forEach((h, i) => {
    const col = jobs[opts.heroes[i]?.job ?? 0]?.color ?? '#c84a3a';
    for (let k = 0; k < 14; k++) {
      const inset = Math.round(k * 0.9);
      ctx.fillStyle = shade(col, k % 3 === 0 ? 0.62 : k < 4 ? 0.82 : 0.95);
      ctx.fillRect(h.x - 4 + inset, h.y - 1 - k, h.w + 8 - inset * 2, 1);
    }
    box(ctx, shade(col, 0.45), h.x - 4, h.y - 1, h.w + 8, 2);
    box(ctx, '#6a5a5a', h.x + h.w - 12, h.y - 16, 5, 8);
    for (let k = 0; k < 3; k++) {
      const a = ((amb * 0.6 + k / 3 + i * 0.17) % 1);
      ctx.fillStyle = `rgba(236,236,244,${0.55 * (1 - a)})`;
      ctx.fillRect(h.x + h.w - 11 + Math.sin(a * 6 + i) * 2 + a * 4, h.y - 18 - a * 14, 3 + a * 2, 3 + a * 2);
    }
    // The door: swings open (a darker, narrower leaf) as the hero steps out.
    const o = doorOpen(i, t), dw = Math.round(10 * (1 - o * 0.75));
    box(ctx, '#6a4026', h.x + h.w / 2 - 5, h.y + h.h - 13, dw, 13);
    box(ctx, '#8a5a34', h.x + h.w / 2 - 4, h.y + h.h - 12, Math.max(1, dw - 2), 1);
    if (o < 0.3) box(ctx, '#ffd870', h.x + h.w / 2 + 2, h.y + h.h - 6, 1, 1);
  });
  // People, back to front.
  const people: { y: number; draw: () => void }[] = [];
  const at = (x: number, y: number, k: number, left: boolean, fn: () => void) => people.push({ y, draw: () => {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(left ? -k : k, k);
    box(ctx, '#00000038', -6, -1, 12, 3);
    fn();
    ctx.restore();
  } });
  const K = 0.72;
  const heroes = opts.heroes.map((_, i) => heroAt(i, t));
  // Smith at the shop door, facing whoever is being served.
  // GB-135: everyone is drawn from the side they show (walk-facing.ts): front walking down, back walking up.
  const sf = smithFacing(heroes);
  at(SMITH_AT.x, SMITH_AT.y + 2, K, false, () => {
    walker(ctx, 0, sf, null, { clock: t });
    ctx.save(); if (sf === 'left') ctx.scale(-1, 1);
    if (sf === 'down') box(ctx, '#4a3a2a', -4, -13, 8, 9); else if (sf !== 'up') box(ctx, '#4a3a2a', 1, -13, 3, 9);   // apron
    box(ctx, '#3a2a1a', -6, -25, 12, 3);
    ctx.restore();
  });
  FOLK.forEach((f, i) => {
    const p = FOLK_AT[i], face = folkFacing(i, t);
    at(p.x, p.y, K, false, () => { walker(ctx, FOLK_JOB[f.look], face, null, { clock: t + i * 0.7 }); folkHat(ctx, f.look, i, face); });
  });
  at(ELDER_AT.x, ELDER_AT.y, K, false, () => {
    walker(ctx, 2, 'down', null, { clock: t });
    box(ctx, '#e8e4f0', -6, -26, 12, 4); box(ctx, '#f0f0f4', -4, -14, 8, 6);   // white hair and beard
    box(ctx, '#7a5236', -9, -26, 2, 26); box(ctx, '#e8c068', -10, -28, 4, 3);   // staff, in the right hand
  });
  heroes.forEach((h, i) => {
    if (!h.shown) return;
    const hero = opts.heroes[i];
    const armed = armedAt(i, t);
    const kit: WalkerKit = armed ? { ...(opts.kit?.[i] ?? {}), gear: opts.kit?.[i]?.prop ? undefined : opts.icons[i] } : {};
    const face = heroFacing(i, t);
    at(h.p.x, h.p.y, K, false, () => walker(ctx, hero.job, face, h.walking ? t * 1.3 + i / 11 : null, { ...kit, dress: opts.dress?.[i], clock: t + i * 0.4 }));
  });
  people.sort((a, b) => a.y - b.y).forEach(p => p.draw());
  // The handing over: the weapon rises over the hero's head with a glint, then is in hand.
  opts.heroes.forEach((_, i) => {
    const h = heroes[i], icon = opts.icons[i];
    const give = list0(opts).find(b => b.give === i);
    if (!give || !icon || t < give.t0 || t > give.t1) return;
    const k = (t - give.t0) / (give.t1 - give.t0);
    if (k > 0.62) return;
    const y = h.p.y - 22 - Math.min(1, k * 3) * 8;
    ctx.save();
    ctx.translate(h.p.x, y);
    ctx.drawImage(icon, -8, -8, 16, 16);
    const tw = Math.floor(t * 8) % 2;
    box(ctx, '#fff6c2', -1, -12 - tw, 2, 4 + tw * 2); box(ctx, '#fff6c2', -3 - tw, -11, 6 + tw * 2, 2);
    ctx.restore();
  });
  // A "!" over the townsperson while they speak.
  const b = beatAt(list0(opts), t);
  const talking = b && b.focus.kind === 'hero' && b.give === undefined ? b.focus.i : -1;
  if (talking >= 0) {
    const p = FOLK_AT[talking], hop = Math.floor(t * 4) % 2;
    box(ctx, ink, p.x - 3, p.y - 33 - hop, 7, 9); box(ctx, '#ffffff', p.x - 2, p.y - 32 - hop, 5, 7); box(ctx, ink, p.x, p.y - 31 - hop, 1, 3); box(ctx, ink, p.x, p.y - 27 - hop, 1, 1);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
const listCache = new WeakMap<HometownOpts, ReturnType<typeof beats>>();
function list0(opts: HometownOpts) {
  let l = listCache.get(opts);
  if (!l) { l = beats(opts.heroes, opts.town); listCache.set(opts, l); }
  return l;
}

// ---- the reveal ---------------------------------------------------------------------

function drawReveal(ctx: Ctx, opts: HometownOpts, t: number) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const span = TOTAL - REVEAL_T0, u = Math.max(0, Math.min(1, (t - REVEAL_T0) / span));
  // Pull back over the first 70%, then hold on the whole world.
  const k = 1 - Math.pow(1 - Math.min(1, u / 0.7), 3);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  let img: HTMLCanvasElement | null = null;
  try { img = opts.reveal?.(k, t, W / H) ?? null; } catch (err) { console.error('hometown reveal failed', err); img = null; }
  if (img) {
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, W, H);
    const s = Math.max(W / img.width, H / img.height);
    ctx.drawImage(img, Math.round((W - img.width * s) / 2), Math.round((H - img.height * s) / 2), Math.round(img.width * s), Math.round(img.height * s));
  } else horizon(ctx, W, H, k, t);
  // In from black.
  const fin = (t - REVEAL_T0) / 0.8;
  if (fin < 1) { ctx.fillStyle = `rgba(8,8,20,${1 - Math.max(0, fin)})`; ctx.fillRect(0, 0, W, H); }
}

/** Fallback reveal: the camera tilts up from the road to the horizon (a painted 16-bit landscape). */
function horizon(ctx: Ctx, W: number, H: number, k: number, t: number) {
  const P = Math.max(1, Math.round(Math.min(W, H) / 160)), w = Math.ceil(W / P), h = Math.ceil(H / P);
  const lift = Math.round((1 - k) * h * 0.6);
  const sky = ['#1c2a6a', '#2c4a9a', '#4a76c8', '#7aa8e0', '#b8d4f0', '#f4dca8'];
  for (let y = 0; y < h; y++) {
    const f = Math.min(1, Math.max(0, (y + lift) / (h * 0.55))) * (sky.length - 1);
    for (let x = 0; x < w; x += 1) {
      const i = Math.min(sky.length - 1, Math.floor(f + bay(x, y) * 0.9));
      ctx.fillStyle = sky[i];
      ctx.fillRect(x * P, y * P, P, P);
    }
  }
  const ridge = (base: number, amp: number, freq: number, col: string, seed: number) => {
    ctx.fillStyle = col;
    for (let x = 0; x < w; x++) {
      const yy = Math.round(base + lift + Math.sin(x * freq + seed) * amp + Math.sin(x * freq * 2.7 + seed * 3) * amp * 0.4);
      ctx.fillRect(x * P, yy * P, P, (h - yy) * P);
    }
  };
  ridge(h * 0.56, h * 0.05, 0.05, '#6a7ab0', 1);
  ridge(h * 0.62, h * 0.04, 0.08, '#4a6a78', 2);
  ridge(h * 0.7, h * 0.03, 0.11, '#3a6a3a', 3);
  ridge(h * 0.8, h * 0.02, 0.15, '#2e5a2e', 4);
  ctx.fillStyle = `rgba(255,240,200,${0.25 + 0.1 * Math.sin(t)})`;
  ctx.fillRect(Math.round(w * 0.7) * P, Math.round(h * 0.3 + lift) * P, 6 * P, 6 * P);
}
