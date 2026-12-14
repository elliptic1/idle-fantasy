// Hometown opening: the scene player (DOM + canvas). The timeline and the save step live in
// plan.ts. Drawn in the game's own 16-bit style: a 1-unit pixel town (pre-rendered once) under the
// HD hero sprites (art.ts avatar), a camera that follows whoever has the line and closes in while
// they talk, the kit's blue window for the lines, and the world pull-back at the end.
//
// Townsfolk talk uses this scene's own zoom-in (the in-world NPC talk scene was still integrating
// when this was written); the look matches: camera closes in on the pair, a name tag and one line.
import { box, ink, walker, type WalkerKit } from '../art';
import type { Dress } from '../hero-hd';
import { cardinalFrom, cardinalToward, facingFrom, facingToward, type Facing } from '../walk-facing';
import { jobs } from '../economy';
import { pushBack } from '../ui/backstack';
import {
  armedAt, beatAt, beats, doorOpen, FOLK, focusPoint, heroAt, MARCH_T1, OPEN, REVEAL_T0, TOTAL, type TownHero,
} from './plan';
import {
  AV_Y, BUILDINGS, CRITTERS, DOCK, ELDER_AT, FIELDS, FOLK_AT, FOUNTAIN, GARDEN, GATE, GATE_HALF, HERO_HOUSES, inBuilding, MAIN_X,
  MUSTER, onRoad, PLAZA, POND, SCHOOL_YARD, SMITH_AT, STANDERS, TOWN_H, TOWN_W, WALKERS, walkerAt, WALL,
  type Building, type BuildingKind, type FolkLook,
} from './layout';
import './hometown.css';

type Ctx = CanvasRenderingContext2D;
/** Meadow drawn round the town wall (units each side), so the camera never shows an edge. */
const M = 150;

/**
 * The reveal draw function. warm (optional) pre-computes what the globe needs for a screen of the
 * given aspect, about ms milliseconds per call, and returns true once the whole globe is ready;
 * the scene holds the fade on black (at most REVEAL_HOLD_MAX seconds) until it is.
 */
export type HometownReveal = ((k: number, time: number, aspect: number) => HTMLCanvasElement | null) & {
  warm?: (aspect: number, ms: number) => boolean;
};
/** Longest the fade waits for the globe to finish loading, so a slow phone never hangs the scene. */
export const REVEAL_HOLD_MAX = 6;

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
  reveal?: HometownReveal;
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
  const town = paintTown(opts.heroes.map(h => h.job));
  const opened = performance.now();
  let started = opened, held = !!opts.held;
  skip.hidden = held;
  let raf = 0, finished = false, disposed = false, fadeTimer = 0, shownBeat: unknown = null, lastFrame = performance.now();
  let cam = { ...focusPoint(list, 0), z: 0.7 };
  let lastTick = performance.now(), holdSpent = 0, globeReady = !opts.reveal?.warm;
  const warmGlobe = (aspect: number, ms: number) => {
    try { return opts.reveal?.warm?.(aspect, ms) ?? true; } catch (err) { console.error('globe preload failed', err); return true; }
  };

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
    fit();
    const sinceTick = Math.min(250, now - lastTick); lastTick = now;
    let t = held ? 0 : (now - started) / 1000;
    const amb = (now - opened) / 1000;
    // Todd 2026-12-12: the whole globe loads at full detail while the town plays; if it is not ready
    // when the fade reaches it, the fade waits (on black) for it, up to REVEAL_HOLD_MAX seconds.
    if (!held && !globeReady) {
      globeReady = warmGlobe(canvas.width / canvas.height, t >= REVEAL_T0 ? 14 : 7);
      if (!globeReady && t >= REVEAL_T0 && holdSpent < REVEAL_HOLD_MAX * 1000) {
        holdSpent += sinceTick; started += sinceTick; t = REVEAL_T0 - 0.001;
      }
    }
    if (t >= TOTAL) { finish(false); }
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
      const f = focusPoint(list, t), want = b ? b.zoom : t < OPEN ? 0.7 : 1;
      // Eased by real time (any frame rate); a jump in the clock (back from the background) cuts.
      const dt = Math.min(1, Math.max(0, (now - lastFrame) / 1000));
      const k = dt >= 1 ? 1 : 1 - Math.exp(-(reducedMotion() ? 30 : 3) * dt);
      cam = { x: cam.x + (f.x - cam.x) * k, y: cam.y + (f.y - cam.y) * k, z: cam.z + (want - cam.z) * k };
      drawTown(ctx, town, cam, t, amb, opts);
      lastFrame = now;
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
const inRect = (r: { x: number; y: number; w: number; h: number }, x: number, y: number, pad = 0) => x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad;
const inPond = (x: number, y: number, grow = 0) => ((x - POND.x) / (POND.rx + grow)) ** 2 + ((y - POND.y) / (POND.ry + grow)) ** 2 < 1;
const HOUSE_ROOFS = ['#b8483c', '#3c6cb8', '#5a8a3c', '#8a5a34', '#6a6a8a', '#a86a2c', '#7a3c6a'];
/** Roof height (units above the walls) by kind. */
const ROOF_H: Record<BuildingKind, number> = { hero: 14, house: 13, inn: 18, chapel: 16, hall: 18, school: 14, bakery: 13, armory: 10, mill: 15, barn: 16, stall: 0 };

/** The static town at one unit per pixel, meadow included (offset M). Hero roofs in their colours. */
function paintTown(heroJobs: readonly number[]): HTMLCanvasElement {
  const W = TOWN_W + 2 * M, H = TOWN_H + 2 * M + 80;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H), d = img.data;
  const inside = (x: number, y: number) => x > WALL.x0 && x < WALL.x1 && y > WALL.y0 && y < WALL.y1;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const x = px - M, y = py - M, i = (py * W + px) * 4;
    const n = hash(px >> 2, py >> 2) * 0.6 + hash(px, py) * 0.4;
    let col: number[];
    const southRoad = Math.abs(x - MAIN_X) < 9 && y >= WALL.y1;
    if (inside(x, y) && inPond(x, y)) {
      const e = inPond(x, y, -4) ? 0 : 1;
      col = e ? [96, 150, 196] : n + bay(px, py) * 0.4 > 0.92 ? [180, 220, 240] : n > 0.4 ? [58, 110, 176] : [70, 124, 188];
    } else if (inside(x, y) && inRect(PLAZA, x, y)) {
      const cob = ((x >> 2) + (y >> 2)) & 1;
      col = (x & 3) === 0 || (y & 3) === 0 ? [136, 128, 120] : cob ? [196, 184, 164] : [180, 170, 150];
    } else if ((inside(x, y) && onRoad(x, y)) || southRoad) {
      col = n > 0.82 ? [150, 118, 78] : n + bay(px, py) * 0.3 > 0.75 ? [186, 150, 98] : [204, 170, 112];
    } else if (inside(x, y) && inRect(FIELDS, x, y)) {
      const row = Math.floor((y - FIELDS.y) / 6) % 2, crop = (x - FIELDS.x) < FIELDS.w / 2;
      col = row ? (crop ? (n > 0.5 ? [208, 180, 72] : [190, 160, 60]) : (n > 0.5 ? [96, 156, 56] : [80, 140, 48])) : [122, 88, 56];
    } else if (inside(x, y) && (inRect(SCHOOL_YARD, x, y) || inRect(GARDEN, x, y))) {
      col = inRect(GARDEN, x, y) ? (hash(px * 3, py * 5) > 0.8 ? [232, 110, 140] : hash(px * 5, py * 3) > 0.85 ? [244, 224, 112] : [70, 136, 56]) : [194, 168, 120];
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
  const tree = (x: number, y: number, s: number, kind = 0) => {
    r('#00000030', x - 7 * s, y - 1, 14 * s, 3);
    r('#5a3a26', x - 1, y - 6 * s, 3, 6 * s);
    if (kind === 1) {   // a pine
      for (let k = 0; k < 4; k++) r(k % 2 ? '#2e5a3a' : '#3a6a44', x - (7 - k * 1.5) * s, y - (8 + k * 5) * s, (14 - k * 3) * s, 6 * s);
      return;
    }
    r('#2e5a2e', x - 8 * s, y - 18 * s, 16 * s, 12 * s);
    r('#3e7a3a', x - 7 * s, y - 20 * s, 13 * s, 11 * s);
    r('#58a048', x - 5 * s, y - 19 * s, 7 * s, 5 * s);
    if (kind === 2) for (let k = 0; k < 4; k++) r('#e04848', x - 5 * s + k * 3 * s, y - (15 - (k % 2) * 4) * s, 2, 2);   // an apple tree
  };
  // Woods all round the town (seeded), and a few trees inside on open grass.
  for (let k = 0; k < 520; k++) {
    const x = Math.round(hash(k, 1) * (TOWN_W + 2 * M) - M), y = Math.round(hash(k, 2) * (TOWN_H + 2 * M + 80) - M);
    if (x > WALL.x0 - 16 && x < WALL.x1 + 16 && y > WALL.y0 - 6 && y < WALL.y1 + 24) continue;
    if (Math.abs(x - MAIN_X) < 24 && y > WALL.y1) continue;
    tree(x, y, 0.8 + hash(k, 3) * 0.5, hash(k, 4) > 0.6 ? 1 : 0);
  }
  const clearAt = (x: number, y: number) => !onRoad(x, y) && !inBuilding(x, y, -14) && !inRect(FIELDS, x, y, 6) && !inPond(x, y, 10) && !inRect(PLAZA, x, y, 8)
    && !inRect(SCHOOL_YARD, x, y, 4) && !inRect(GARDEN, x, y, 4) && !BUILDINGS.some(b => inRect({ x: b.x, y: b.y - ROOF_H[b.kind] - 4, w: b.w, h: b.h + ROOF_H[b.kind] + 22 }, x, y, 6))
    && x > WALL.x0 + 8 && x < WALL.x1 - 8 && y > WALL.y0 + 22 && y < WALL.y1 - 10
    && ![...STANDERS.map(s => s.at), ...FOLK_AT, ELDER_AT, ...MUSTER].some(p => Math.abs(p.x - x) < 14 && Math.abs(p.y - y) < 20);
  const inner: [number, number, number][] = [];
  for (let k = 0; k < 900 && inner.length < 46; k++) {
    const x = Math.round(WALL.x0 + hash(k, 11) * (WALL.x1 - WALL.x0)), y = Math.round(WALL.y0 + 20 + hash(k, 12) * (WALL.y1 - WALL.y0 - 20));
    if (clearAt(x, y) && inner.every(([a, b]) => Math.hypot(a - x, b - y) > 16)) inner.push([x, y, k]);
  }
  // Fences round the fields and the chapel garden; a scarecrow and haystacks.
  const fence = (x0: number, y0: number, w: number, h: number) => {
    for (let x = x0; x <= x0 + w; x += 4) { r('#8a6a44', x, y0 - 3, 1, 4); r('#8a6a44', x, y0 + h - 3, 1, 4); }
    for (let y = y0; y <= y0 + h; y += 4) { r('#8a6a44', x0, y - 3, 1, 4); r('#8a6a44', x0 + w, y - 3, 1, 4); }
    r('#b08a5a', x0, y0 - 2, w, 1); r('#b08a5a', x0, y0 + h - 2, w, 1); r('#b08a5a', x0, y0, 1, h); r('#b08a5a', x0 + w, y0, 1, h);
  };
  fence(FIELDS.x - 3, FIELDS.y - 3, FIELDS.w + 6, FIELDS.h + 6);
  fence(GARDEN.x - 2, GARDEN.y - 2, GARDEN.w + 4, GARDEN.h + 4);
  r('#6a4a2a', 80, 392, 2, 14); r('#6a4a2a', 75, 396, 12, 2); r('#d8b048', 76, 386, 10, 4); r('#c84a3a', 78, 391, 6, 4);   // scarecrow
  for (const [hx, hy] of [[214, 348], [224, 356]]) { r('#a8842c', hx - 6, hy - 6, 12, 7); r('#d8b048', hx - 5, hy - 8, 10, 4); }
  // Gravestones in the chapel garden's shade.
  for (let k = 0; k < 3; k++) { r('#8a8aa0', 128 + k * 6, 116, 4, 5); r('#b0b0c4', 128 + k * 6, 116, 4, 1); }
  // Buildings, back to front.
  const sorted = [...BUILDINGS].sort((a, b) => a.y + a.h - (b.y + b.h));
  const roofOf = (b: Building, k: number) => b.kind === 'hero' ? jobs[heroJobs[b.hero ?? 0] ?? 0]?.color ?? '#c84a3a'
    : b.kind === 'house' ? HOUSE_ROOFS[(k + Math.round(b.x / 7)) % HOUSE_ROOFS.length]
    : ({ inn: '#8a3c2c', chapel: '#5a5a7a', hall: '#3a4a7a', school: '#a8542c', bakery: '#b8783c', armory: '#4a3a5a', mill: '#6a4a2a', barn: '#7a2a22', stall: '#c83a3a' } as const)[b.kind];
  const trees = [...inner].sort((p, q) => p[1] - q[1]);
  let ti = 0;
  sorted.forEach((b, k) => {
    // Trees standing behind this building first.
    while (ti < trees.length && trees[ti][1] < b.y + b.h) { const [x, y, s] = trees[ti++]; tree(x, y, 0.75 + hash(s, 5) * 0.35, hash(s, 6) > 0.7 ? 2 : hash(s, 6) > 0.4 ? 1 : 0); }
    building(g, b, roofOf(b, k));
  });
  for (; ti < trees.length; ti++) { const [x, y, s] = trees[ti]; tree(x, y, 0.75 + hash(s, 5) * 0.35, hash(s, 6) > 0.7 ? 2 : hash(s, 6) > 0.4 ? 1 : 0); }
  // The fountain in the plaza, benches, lamps along the avenue, crates by the market.
  r('#00000030', FOUNTAIN.x - 13, FOUNTAIN.y + 6, 27, 4);
  r('#8a8aa0', FOUNTAIN.x - 13, FOUNTAIN.y - 6, 26, 13); r('#b0b0c4', FOUNTAIN.x - 13, FOUNTAIN.y - 6, 26, 2);
  r('#4a8ad0', FOUNTAIN.x - 11, FOUNTAIN.y - 3, 22, 8); r('#6a6a80', FOUNTAIN.x - 2, FOUNTAIN.y - 14, 4, 10);
  for (const bx of [272, 314]) { r('#6a4a2a', bx, 270, 16, 2); r('#8a6a44', bx, 266, 16, 3); r('#4a3a2a', bx + 1, 272, 2, 3); r('#4a3a2a', bx + 13, 272, 2, 3); }
  for (let x = 40; x < 570; x += 64) { if (Math.abs(x - MAIN_X) < 20) continue; r('#3c3c48', x, AV_Y - 26, 1, 16); r('#ffe8a0', x - 1, AV_Y - 28, 3, 3); }
  for (const [cx, cy] of [[232, 254], [366, 206], [416, 378], [420, 384], [140, 260]]) { r('#7a5236', cx, cy, 7, 6); r('#a87a4c', cx, cy, 7, 2); r('#5a3a26', cx + 3, cy, 1, 6); }
  // The dock on the pond.
  r('#00000030', DOCK.x, DOCK.y + DOCK.h, DOCK.w, 2);
  r('#9a7448', DOCK.x, DOCK.y, DOCK.w, DOCK.h);
  for (let x = DOCK.x; x < DOCK.x + DOCK.w; x += 4) r('#7a5636', x, DOCK.y, 1, DOCK.h);
  // The town wall with the gate towers.
  const stone = (x: number, y: number, w: number, h: number) => {
    r('#6a6478', x, y, w, h);
    for (let yy = 0; yy < h; yy += 4) for (let xx = (yy / 4) % 2 ? 0 : 3; xx < w; xx += 6) r('#585266', x + xx, y + yy, 5, 1);
    r('#8e88a0', x, y, w, 1);
  };
  stone(WALL.x0 - 6, WALL.y0 - 8, WALL.x1 - WALL.x0 + 12, 8);
  stone(WALL.x0 - 6, WALL.y0, 6, WALL.y1 - WALL.y0 + 8);
  stone(WALL.x1, WALL.y0, 6, WALL.y1 - WALL.y0 + 8);
  stone(WALL.x0 - 6, WALL.y1, GATE.x - GATE_HALF - WALL.x0 + 6, 8);
  stone(GATE.x + GATE_HALF, WALL.y1, WALL.x1 - GATE.x - GATE_HALF + 6, 8);
  for (const tx of [GATE.x - GATE_HALF - 10, GATE.x + GATE_HALF]) {
    stone(tx, WALL.y1 - 14, 10, 24);
    r('#4a4458', tx, WALL.y1 - 17, 10, 3);
    for (let k = 0; k < 10; k += 4) r('#4a4458', tx + k, WALL.y1 - 20, 2, 3);
    r('#c83a3a', tx + 4, WALL.y1 - 30, 1, 13); r('#e8c068', tx + 5, WALL.y1 - 30, 5, 4);   // banners
  }
  for (const [tx, ty] of [[WALL.x0 - 8, WALL.y0 - 12], [WALL.x1 - 2, WALL.y0 - 12], [WALL.x0 - 8, WALL.y1 - 12], [WALL.x1 - 2, WALL.y1 - 12]]) stone(tx, ty, 10, 18);   // corner towers
  return c;
}

/** One building: walls, windows and trim by kind, a roof, and its sign. */
function building(g: Ctx, b: Building, roof: string) {
  const r = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const { x, y, w, h } = b, cx = x + w / 2, rh = ROOF_H[b.kind];
  r('#00000038', x + 2, y + h, w, 3);
  if (b.kind === 'stall') {
    r('#7a5236', x, y + 4, w, h - 4); r('#a87a4c', x, y + 4, w, 2);
    for (let k = 0; k < 5; k++) r(k % 2 ? '#f4f0e8' : roof, x - 2 + k * 5, y - 3, 5, 6);
    r('#5a3a26', x, y - 3, 1, h + 3); r('#5a3a26', x + w - 1, y - 3, 1, h + 3);
    for (let k = 0; k < 4; k++) r(['#e04848', '#f4e070', '#7ac04a', '#e8a040'][(k + x) % 4], x + 3 + k * 4, y + 5, 3, 2);
    return;
  }
  const stoneWall = b.kind === 'chapel' || b.kind === 'hall' || b.kind === 'armory';
  const wall = b.kind === 'barn' ? '#a83a2c' : b.kind === 'school' ? '#e8cc8a' : b.kind === 'mill' ? '#b08a5a' : stoneWall ? (b.kind === 'armory' ? '#8a8aa0' : '#c8c4d0') : '#e8d8b0';
  r(wall, x, y, w, h);
  r(shade(wall, 0.82), x, y + h - 3, w, 3);
  if (stoneWall) for (let yy = 0; yy < h; yy += 5) for (let xx = (yy / 5) % 2 ? 0 : 4; xx < w; xx += 8) r(shade(wall, 0.85), x + xx, y + yy, 7, 1);
  else if (b.kind === 'barn') { for (let xx = 2; xx < w; xx += 4) r('#8a2a22', x + xx, y, 1, h); }
  else { for (const bx of [0, Math.round(w / 3), Math.round(2 * w / 3), w - 2]) r('#7a5236', x + bx, y, 2, h); r('#7a5236', x, y + Math.round(h * 0.38), w, 2); }
  // Windows with warm light (two floors on the inn and the hall).
  const rows = b.kind === 'inn' || b.kind === 'hall' ? [y + 6, y + h - 22] : [y + Math.round(h * 0.45)];
  if (b.kind !== 'barn') for (const wy of rows) for (const wx of [x + 5, x + w - 13, ...(w > 60 ? [x + 18, x + w - 26] : [])]) {
    r(ink, wx, wy, 8, 7); r('#ffd870', wx + 1, wy + 1, 6, 5); r('#7a5236', wx + 3, wy + 1, 1, 5);
  }
  // Roof: stepped rows, darker eaves; the chapel and hall get a spire / a pediment.
  for (let k = 0; k < rh; k++) {
    const inset = Math.round(k * (b.kind === 'hall' || b.kind === 'armory' ? 0.5 : 0.9));
    g.fillStyle = shade(roof, k % 3 === 0 ? 0.62 : k < 4 ? 0.82 : 0.95);
    g.fillRect(x - 4 + inset, y - 1 - k, w + 8 - inset * 2, 1);
  }
  r(shade(roof, 0.45), x - 4, y - 1, w + 8, 2);
  if (b.kind !== 'armory' && b.kind !== 'barn') r('#6a5a5a', x + w - 12, y - rh - 2, 5, 8);   // chimney
  // Door (hero doors are drawn live, they open).
  if (b.kind === 'barn') { r('#5a1a14', cx - 9, y + h - 20, 18, 20); r('#e8e0d0', cx - 9, y + h - 20, 18, 1); r('#e8e0d0', cx - 9, y + h - 20, 1, 20); r('#e8e0d0', cx + 8, y + h - 20, 1, 20); for (let k = 0; k < 18; k++) { r('#e8e0d0', cx - 9 + k, y + h - 20 + k * 20 / 18, 1, 1); r('#e8e0d0', cx + 8 - k, y + h - 20 + k * 20 / 18, 1, 1); } }
  else if (b.kind !== 'hero') { r(ink, cx - 5, y + h - 13, 10, 13); r('#6a4026', cx - 4, y + h - 12, 8, 12); r('#ffd870', cx + 2, y + h - 6, 1, 1); }
  else r(ink, cx - 5, y + h - 13, 10, 13);
  switch (b.kind) {
    case 'chapel': {
      r('#c8c4d0', cx - 6, y - rh - 22, 12, 24); r(shade(roof, 0.8), cx - 8, y - rh - 30, 16, 8); r(shade(roof, 0.6), cx - 5, y - rh - 36, 10, 6);
      r('#e8c068', cx - 1, y - rh - 44, 2, 9); r('#e8c068', cx - 4, y - rh - 41, 8, 2);           // the cross
      r(ink, cx - 4, y - rh - 14, 8, 8); r('#7ab0e0', cx - 3, y - rh - 13, 6, 6); r('#e04848', cx - 1, y - rh - 11, 2, 2);   // rose window
      break;
    }
    case 'hall': {
      for (const px of [x + 4, x + w - 8, x + 22, x + w - 26]) r('#e8e4f0', px, y + 2, 4, h - 4);
      r('#e8e4f0', cx - 8, y - rh - 8, 16, 10); r(ink, cx - 5, y - rh - 6, 10, 7); r('#f4f0e0', cx - 4, y - rh - 5, 8, 5); r(ink, cx, y - rh - 4, 1, 3); r(ink, cx, y - rh - 2, 3, 1);   // the clock
      r('#5a3a26', x + w - 6, y - rh - 24, 1, 22); r('#3c6cb8', x + w - 5, y - rh - 24, 10, 6); r('#e8c068', x + w - 3, y - rh - 22, 3, 2);   // the flag
      break;
    }
    case 'school': {
      r('#8a5a34', cx - 4, y - rh - 12, 8, 10); r('#e8c068', cx - 2, y - rh - 9, 4, 4);   // the bell
      break;
    }
    case 'bakery': {
      for (let k = 0; k < 6; k++) r(k % 2 ? '#f4f0e8' : '#a8542c', x + k * (w / 6), y + h - 22, w / 6 + 1, 5);
      r('#e8c068', x + w + 1, y + 4, 12, 7); r('#a8642c', x + w + 3, y + 6, 8, 3);   // the bread sign
      break;
    }
    case 'inn': {
      r('#5a3a26', x + w + 2, y + 6, 2, 22); r('#e8c068', x + w - 2, y + 2, 14, 10); r(ink, x + w - 2, y + 2, 14, 1);
      r('#f4f0e8', x + w + 2, y + 4, 5, 6); r('#a86a2c', x + w + 2, y + 7, 5, 3);   // a mug of ale
      for (const bx of [x - 10, x - 4]) { r('#7a5236', bx, y + h - 8, 5, 8); r('#a87a4c', bx, y + h - 8, 5, 2); }     // barrels
      break;
    }
    case 'armory': {
      r('#4a3a5a', x - 3, y - 10, w + 6, 11); r('#6a5478', x - 2, y - 9, w + 4, 4);
      for (let k = 0; k < 7; k++) r(k % 2 ? '#f4f0e8' : '#c83a3a', x + k * (w / 7), y + 8, w / 7 + 1, 6);
      r('#ffb050', cx - 4, y + h - 12, 8, 3);                                          // forge glow
      r('#5a3a26', x + w + 2, y + 14, 2, 18);                                          // sign: a sword
      r('#e8c068', x + w - 4, y + 6, 14, 9); r(ink, x + w - 4, y + 6, 14, 1);
      r('#d8e0f0', x + w - 2, y + 10, 10, 1); r('#7a5236', x + w + 6, y + 9, 1, 3);
      r('#3a3a4a', x - 10, y + h - 5, 8, 4); r('#5a5a6a', x - 12, y + h - 7, 12, 3);   // anvil
      for (let k = 0; k < 3; k++) { r('#7a5236', x + w + 10 + k * 4, y + h - 14, 1, 14); r('#d8e0f0', x + w + 10 + k * 4, y + h - 18, 1, 5); }   // a rack of spears
      break;
    }
    case 'mill': break;   // the wheel turns (drawn live)
  }
}

const FOLK_JOB = { villager: 0, guard: 1, innkeeper: 0, sage: 2 } as const;
function folkHat(ctx: Ctx, look: FolkLook, i: number, face: Facing = 'down') {
  ctx.save();
  if (face === 'left') ctx.scale(-1, 1);
  const front = face === 'down', side = face === 'left' || face === 'right', back = face === 'up';
  // Things on the chest show from the front (a sliver from the side); hats show from every side.
  const chest = (c: string, x: number, y: number, w: number, h: number) => { if (front) box(ctx, c, x, y, w, h); else if (side) box(ctx, c, 1, y, Math.min(3, w), h); };
  if (look === 'villager') { const c = ['#e86a8a', '#3c6cb8', '#c8a03c', '#6a4aa8'][i % 4]; box(ctx, c, -6, -25, 12, 4); box(ctx, c, -4, -27, 8, 2); }
  if (look === 'guard') { box(ctx, '#a8b0c8', -6, -26, 12, 5); box(ctx, '#e0e4f0', -1, -30, 2, 4); }
  if (look === 'innkeeper') chest('#f4f0e8', -5, -12, 10, 8);
  if (look === 'sage') { box(ctx, '#6a4aa8', -6, -25, 12, 4); chest('#f0f0f4', -4, -14, 8, 4); }
  if (look === 'merchant') { box(ctx, '#3c8a4c', -6, -25, 12, 4); chest('#8a5a34', -5, -12, 10, 6); }
  if (look === 'farmer') { box(ctx, '#d8b048', -9, -25, 18, 3); box(ctx, '#e8c868', -5, -28, 10, 3); }
  if (look === 'priest') { box(ctx, '#f4f0ff', -6, -26, 12, 5); chest('#ffe066', -1, -12, 2, 5); }
  if (look === 'baker') { box(ctx, '#f8f8f8', -5, -31, 10, 8); chest('#f4f0e8', -5, -12, 10, 8); }
  if (look === 'fisher') { box(ctx, '#3c6cb8', -6, -25, 12, 4); if (!back) box(ctx, '#3c6cb8', 3, -23, 5, 2); }
  if (look === 'crier') { box(ctx, '#c83a3a', -6, -26, 12, 4); box(ctx, '#f4f0e8', 4, -31, 2, 6); }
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
  return h.shown && dist(h.p, p) < 40 ? cardinalToward(p.x, p.y, h.p.x, h.p.y) : 'down';   // townsfolk: four ways
}
/** The smith turns to the nearest hero at the shop door. */
function smithFacing(heroes: { p: { x: number; y: number }; shown: boolean }[]): Facing {
  let best: { x: number; y: number } | null = null;
  for (const h of heroes) if (h.shown && dist(h.p, SMITH_AT) < 50 && (!best || dist(h.p, SMITH_AT) < dist(best, SMITH_AT))) best = h.p;
  return best ? cardinalToward(SMITH_AT.x, SMITH_AT.y, best.x, best.y) : 'down';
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
  // Chimney smoke over every house, the mill wheel turning, the fountain playing, the pond rippling.
  BUILDINGS.forEach((b, i) => {
    if (b.kind === 'stall' || b.kind === 'armory' || b.kind === 'barn') return;
    for (let k = 0; k < 3; k++) {
      const a = ((amb * 0.5 + k / 3 + i * 0.17) % 1);
      ctx.fillStyle = `rgba(236,236,244,${0.5 * (1 - a)})`;
      ctx.fillRect(b.x + b.w - 11 + Math.sin(a * 6 + i) * 2 + a * 4, b.y - ROOF_H[b.kind] - 4 - a * 14, 3 + a * 2, 3 + a * 2);
    }
  });
  const mill = BUILDINGS.find(b => b.kind === 'mill')!, wx = mill.x + mill.w + 6, wy = mill.y + mill.h - 12;
  box(ctx, '#5a3a26', wx - 1, wy - 1, 3, 3);
  for (let k = 0; k < 4; k++) {
    const a = amb * 1.2 + k * Math.PI / 4;
    for (let s = 2; s < 12; s += 1.5) box(ctx, '#7a5236', Math.round(wx + Math.cos(a) * s), Math.round(wy + Math.sin(a) * s), 2, 2);
    for (let s = -12; s < -2; s += 1.5) box(ctx, '#7a5236', Math.round(wx + Math.cos(a) * s), Math.round(wy + Math.sin(a) * s), 2, 2);
  }
  for (let k = 0; k < 6; k++) {
    const a = (amb * 1.6 + k / 6) % 1;
    box(ctx, '#d8f0ff', Math.round(FOUNTAIN.x - 1 + Math.cos(k) * a * 9), Math.round(FOUNTAIN.y - 14 + a * a * 16 - a * 6), 1, 1);
  }
  for (let k = 0; k < 5; k++) {
    const a = (amb * 0.3 + k / 5) % 1, rx = POND.x - 20 + k * 9, ry = POND.y - 12 + (k % 3) * 9;
    ctx.fillStyle = `rgba(220,240,255,${0.5 * (1 - a)})`;
    ctx.fillRect(rx - a * 4, ry, 2 + a * 8, 1);
  }
  // The hero doors: swing open (a darker, narrower leaf) as each one steps out.
  HERO_HOUSES.forEach((h, i) => {
    const o = doorOpen(i, t), dw = Math.round(10 * (1 - o * 0.75));
    box(ctx, '#6a4026', h.x + h.w / 2 - 5, h.y + h.h - 13, dw, 13);
    box(ctx, '#8a5a34', h.x + h.w / 2 - 4, h.y + h.h - 12, Math.max(1, dw - 2), 1);
    if (o < 0.3) box(ctx, '#ffd870', h.x + h.w / 2 + 2, h.y + h.h - 6, 1, 1);
  });
  // People, back to front.
  const people: { y: number; draw: () => void }[] = [];
  const at = (x: number, y: number, k: number, left: boolean, fn: () => void, shadow = true) => people.push({ y, draw: () => {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(left ? -k : k, k);
    if (shadow) box(ctx, '#00000038', -6, -1, 12, 3);
    fn();
    ctx.restore();
  } });
  const K = 0.72;
  const heroes = opts.heroes.map((_, i) => heroAt(i, t));
  const list = list0(opts), b = beatAt(list, t);
  // Smith at the armory door, facing whoever is being served.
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
  // The town at work: standers at their posts, walkers on their rounds, hens and cats.
  STANDERS.forEach((s, i) => {
    let x = s.at.x, y = s.at.y, face: Facing = s.left ? 'left' : 'down', phase: number | null = null;
    const k = s.look === 'kid' ? K * 0.66 : K;
    if (s.work === 'sway') x += Math.round(Math.sin(amb * 0.8 + i));
    if (s.work === 'fish') face = s.left ? 'left' : 'right';
    if (s.work === 'play') {
      const a = amb * (1.4 + i * 0.13) + i * 2;
      x += Math.cos(a) * 9; y += Math.sin(a) * 4;
      face = cardinalFrom(-Math.sin(a) * 9, Math.cos(a) * 4);
      phase = amb * 2;
    }
    const hoe = s.work === 'hoe' ? Math.max(0, Math.sin(amb * 2.2 + i * 1.7)) : 0;
    at(x, y, k, false, () => {
      walker(ctx, s.job, face, phase, { clock: amb + i * 0.37 });
      folkHat(ctx, s.look, i, face);
      ctx.save(); if (face === 'left') ctx.scale(-1, 1);
      if (s.work === 'fish') { box(ctx, '#7a5236', 6, -20, 1, 12); for (let q = 0; q < 10; q++) box(ctx, '#e8e8e8', 7 + q, -20 + q * q * 0.12, 1, 1); }
      if (s.work === 'hoe') { box(ctx, '#7a5236', 5, -16 + hoe * 3, 1, 14); box(ctx, '#8a8aa0', 4, -3 + hoe * 3, 4, 2); }
      ctx.restore();
    });
    if (s.work === 'call' && Math.sin(amb * 0.9 + i * 2.3) > 0.75) people.push({ y: y + 0.01, draw: () => bubble(ctx, x, y - 30, '!') });
  });
  WALKERS.forEach((w, i) => {
    const { p } = walkerAt(w, amb), q = walkerAt(w, amb + 0.1).p;
    const face = cardinalFrom(q.x - p.x, q.y - p.y);
    const k = w.look === 'kid' ? K * 0.66 : K;
    at(p.x, p.y, k, false, () => { walker(ctx, w.job, face, amb * 1.1 + i / 7, { clock: amb }); folkHat(ctx, w.look, i + 3, face); });
  });
  CRITTERS.forEach((c, i) => {
    const a = amb * (0.7 + i * 0.11) + i;
    const x = c.at.x + Math.cos(a) * c.r, y = c.at.y + Math.sin(a * 1.3) * c.r * 0.5, peck = Math.sin(amb * 5 + i) > 0.5 ? 1 : 0;
    people.push({ y, draw: () => {
      if (c.kind === 'hen') { box(ctx, '#00000030', x - 3, y, 6, 1); box(ctx, '#f4f0e8', x - 3, y - 4, 6, 4); box(ctx, '#f4f0e8', x + 1, y - 6 + peck, 3, 3); box(ctx, '#e04848', x + 2, y - 7 + peck, 1, 1); box(ctx, '#e8a040', x + 4, y - 5 + peck, 1, 1); }
      else { box(ctx, '#3a3040', x - 3, y - 3, 6, 3); box(ctx, '#3a3040', x + 2, y - 5, 3, 3); box(ctx, '#3a3040', x - 4, y - 5, 1, 3); }
    } });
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
  people.sort((a, c) => a.y - c.y).forEach(p => p.draw());
  // The handing over: the weapon rises over the hero's head with a glint, then is in hand.
  if (b?.give !== undefined) {
    const i = b.give, h = heroes[i], icon = opts.icons[i], k = (t - b.t0) / (b.t1 - b.t0);
    if (icon && k <= 0.62) {
      const y = h.p.y - 22 - Math.min(1, k * 3) * 8;
      ctx.save();
      ctx.translate(h.p.x, y);
      ctx.drawImage(icon, -8, -8, 16, 16);
      const tw = Math.floor(t * 8) % 2;
      box(ctx, '#fff6c2', -1, -12 - tw, 2, 4 + tw * 2); box(ctx, '#fff6c2', -3 - tw, -11, 6 + tw * 2, 2);
      ctx.restore();
    }
  }
  // A "!" over the townsperson while they speak.
  if (b && b.focus.kind === 'hero' && b.give === undefined) {
    const p = FOLK_AT[b.focus.i];
    bubble(ctx, p.x, p.y - 30 - (Math.floor(t * 4) % 2), '!');
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** A small speech bubble with one character, centred at (x, y). */
function bubble(ctx: Ctx, x: number, y: number, ch: '!') {
  void ch;
  box(ctx, ink, x - 3, y - 3, 7, 9); box(ctx, '#ffffff', x - 2, y - 2, 5, 7); box(ctx, ink, x, y - 1, 1, 3); box(ctx, ink, x, y + 3, 1, 1);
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
