// Front-facing heroes (docs/art-style.md): the party as they look at the camera, for the title
// splash, the Heroes list portraits and the Hero status screen. The overworld and battles keep
// the back view (hero-hd.ts); this file never draws a hero from behind.
//
// The style, in short: chunky 16-bit chibi. A big round head (about as tall as the body below
// it), solid 2x3 dark eyes, a 2-pixel mouth and no nose, brows or blush. Every part is a flat
// shape lit from the upper left in three tones (shadow, base, a highlight on top edges); parts
// in front get a dark contour where they overlap parts behind; the silhouette gets a coloured
// outline (each part's own darkest tone, never black).
//
// One renderer drives every job, head kind, body kind, grown-up (class-changed) height, armour
// rank, dye and cloak, so any hero the game can show has a face. It is DOM-free (an RGBA buffer)
// so tools/hero-front-sheet.ts can render the splash sheet and the proof sheet in Node.
import type { JobLook } from './jobs/data';
import { heroLook } from './outfit';
import type { Dress } from './hero-hd';
import { CRIMSON, GOLD, LEATHER, METAL, SKIN, WHITE, lineOf, rampFrom, rampHex, type RGB } from './pix';

export type FrontPose = 'idle' | 'raise' | 'strike' | 'cheer'
  // the Hero screen's tap moves (ui/heroMoves.ts)
  | 'wave' | 'waveOut' | 'wide' | 'clasp' | 'strum' | 'flex' | 'danceL' | 'danceR' | 'punchL' | 'punchR';
export type FrontWeapon = 'sword' | 'spear' | 'dagger' | 'daggers' | 'staff' | 'axe' | 'bow' | 'harp';

export interface FrontOpts {
  /** Idle breath frame 0-3 (the upper body rises a pixel on 1 and 2; cloth and hair sway). */
  frame?: number;
  blink?: boolean;
  pose?: FrontPose;
  /** Head lowered this many px (a bow, a nod); knees bent this many px (0-3). */
  nod?: number;
  crouch?: number;
  adult?: boolean;
  dress?: Dress;
  /** Draw a weapon in hand (the splash and the proof sheet; the Hero screen draws gear icons). */
  weapon?: FrontWeapon | null;
  shield?: boolean;
}

export interface FrontImage {
  w: number; h: number;
  /** The pixel column of x = 0 (between the two middle columns) and the row under the feet. */
  ox: number; oy: number;
  rgba: Uint8ClampedArray;
  /** Hero-local pixel positions (relative to ox, oy): the weapon hand (the hero's right, on the
   * viewer's left), the off hand, and the drawn weapon's tip (for glints), if any. */
  hand: [number, number]; off: [number, number]; tip: [number, number] | null;
  /** Row of the head's centre (eyes sit just below it). */
  headY: number;
}

/** Sprite size in pixels; feet on the bottom row, x = 0 at the centre. */
export const FRONT = { w: 64, h: 80, ox: 32, oy: 79 } as const;

const INK: RGB = [0x22, 0x18, 0x30];
const BOOT = rampHex('#24161e', '#43282a', '#65402e', '#8c6040');
const STEEL = rampHex('#3a4460', '#7886a4', '#c0cce0', '#ffffff');
const WOOD = rampHex('#3a2018', '#6a4026', '#9a6436', '#c8904c');
const WRAP = rampHex('#7c7468', '#c8bca4', '#ece2cc', '#fffaf0');
const CRYSTAL = rampHex('#1e3a90', '#3a7ae0', '#8ad4ff', '#eaffff');
const BONE = rampHex('#7c6450', '#c8ae8c', '#eedcb8', '#fff8e8');
const STRAW = rampHex('#7c5a24', '#c09440', '#e8c46a', '#fff0b0');

// ---------------------------------------------------------------- raster

type Shade = 'round' | 'flat';
interface ShapeOpt { shade?: Shade; tone?: number; contour?: boolean; hl?: boolean; part?: number }

class Raster {
  readonly w = FRONT.w; readonly h = FRONT.h; readonly ox = FRONT.ox; readonly oy = FRONT.oy;
  mat = new Int16Array(this.w * this.h).fill(-1);
  tone = new Uint8Array(this.w * this.h);
  part = new Int16Array(this.w * this.h).fill(-1);
  mats: { r: RGB[]; line: RGB }[] = [];
  parts = 0;

  addMat(r: RGB[], line: RGB = lineOf(r)) { this.mats.push({ r, line }); return this.mats.length - 1; }
  newPart() { return this.parts++; }
  private at(x: number, y: number) {
    const gx = x + this.ox, gy = y + this.oy;
    return gx < 0 || gy < 0 || gx >= this.w || gy >= this.h ? -1 : gy * this.w + gx;
  }
  matAt(x: number, y: number) { const i = this.at(x, y); return i < 0 ? -1 : this.mat[i]; }

  /**
   * Fill the pixels whose centres pass `inside`, within the hero-local box x0..x1, y0..y1.
   * Tones: 1 deep / contour, 2 shadow, 3 base, 4 highlight (the material's 4-shade ramp).
   */
  shape(m: number, x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, o: ShapeOpt = {}) {
    const X0 = Math.floor(x0), Y0 = Math.floor(y0), X1 = Math.ceil(x1), Y1 = Math.ceil(y1);
    const bw = X1 - X0 + 1, bh = Y1 - Y0 + 1;
    if (bw <= 0 || bh <= 0) return;
    const mask = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (inside(X0 + x + 0.5, Y0 + y + 0.5)) mask[y * bw + x] = 1;
    const has = (x: number, y: number) => x >= 0 && y >= 0 && x < bw && y < bh && mask[y * bw + x] === 1;
    const part = o.part ?? this.newPart();
    const shade = o.shade ?? 'round';
    const writes: number[] = [];
    for (let y = 0; y < bh; y++) {
      let l = -1, r = -1;
      for (let x = 0; x < bw; x++) if (mask[y * bw + x]) { if (l < 0) l = x; r = x; }
      if (l < 0) continue;
      for (let x = l; x <= r; x++) {
        if (!mask[y * bw + x]) continue;
        let t = o.tone ?? 3;
        if (o.tone === undefined && shade === 'round') {
          const wid = r - l + 1, u = (x - l + 0.5) / wid;
          let top = y, bot = y;
          while (has(x, top - 1)) top--;
          while (has(x, bot + 1)) bot++;
          const tall = bot - top + 1;
          if ((wid >= 4 && u > 0.68) || (tall >= 4 && y === bot)) t = 2;
          else if (o.hl && y === top && u < 0.55 && wid >= 3) t = 4;
        }
        const gx = X0 + x, gy = Y0 + y;
        if (o.contour !== false) {
          for (const [dx, dy] of N4) {
            if (has(x + dx, y + dy)) continue;
            const i = this.at(gx + dx, gy + dy);
            if (i >= 0 && this.mat[i] >= 0 && this.part[i] !== part && this.mat[i] !== m) { t = 1; break; }
          }
        }
        writes.push(gx, gy, t);
      }
    }
    for (let k = 0; k < writes.length; k += 3) {
      const i = this.at(writes[k], writes[k + 1]);
      if (i < 0) continue;
      this.mat[i] = m; this.tone[i] = writes[k + 2]; this.part[i] = part;
    }
  }

  ell(m: number, cx: number, cy: number, rx: number, ry: number, o: ShapeOpt = {}) {
    this.shape(m, cx - rx - 1, cy - ry - 1, cx + rx, cy + ry, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, o);
  }
  /** Inclusive pixel rectangle. */
  rect(m: number, x0: number, y0: number, x1: number, y1: number, o: ShapeOpt = {}) {
    this.shape(m, x0, y0, x1, y1, (x, y) => x >= x0 && x <= x1 + 1 && y >= y0 && y <= y1 + 1, o);
  }
  poly(m: number, pts: number[], o: ShapeOpt = {}) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
    this.shape(m, x0 - 1, y0 - 1, x1, y1, (x, y) => {
      let inside = false;
      for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
        const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }, o);
  }
  /** A capsule (thick segment) from a to b with radius r. */
  limb(m: number, ax: number, ay: number, bx: number, by: number, r: number, o: ShapeOpt = {}) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    this.shape(m, Math.min(ax, bx) - r - 1, Math.min(ay, by) - r - 1, Math.max(ax, bx) + r, Math.max(ay, by) + r, (x, y) => {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      return (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 <= r * r;
    }, o);
  }
  /** Single pixels in one tone, no contour (eyes, mouth, studs, glints). */
  px(m: number, t: number, ...xy: number[]) {
    for (let k = 0; k < xy.length; k += 2) {
      const i = this.at(xy[k], xy[k + 1]);
      if (i < 0) continue;
      this.mat[i] = m; this.tone[i] = t; this.part[i] = -2;
    }
  }
  /** Re-tone existing pixels of material m (or any, m = -1) in a box (occlusion shadows). */
  dim(m: number, x0: number, y0: number, x1: number, y1: number, t: number) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = this.at(x, y);
      if (i >= 0 && this.mat[i] >= 0 && (m < 0 || this.mat[i] === m) && this.tone[i] > t) this.tone[i] = t;
    }
  }

  /** Chain links or scale rows over the pixels of material m in parts drawn from `from` on. */
  weave(m: number, from: number, style: 'chain' | 'scale') {
    for (let i = 0; i < this.mat.length; i++) {
      if (this.mat[i] !== m || this.part[i] < from || this.tone[i] < 2) continue;
      const x = i % this.w, y = Math.floor(i / this.w);
      if (style === 'chain' ? (x + y) & 1 : y % 3 === 0 || (y % 3 === 1 && (x + (Math.floor(y / 3) & 1) * 2) % 4 === 0)) this.tone[i]--;
    }
  }

  /** Coloured outline round the silhouette, then the RGBA buffer. */
  finish(): Uint8ClampedArray {
    const { w, h } = this;
    const out = new Uint8ClampedArray(w * h * 4);
    const line = new Int16Array(w * h).fill(-1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (this.mat[i] >= 0) continue;
      let best = -1;
      // prefer the part below (a figure's outline reads as the colour it wraps)
      for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const v = this.mat[ny * w + nx];
        if (v >= 0) { best = v; break; }
      }
      line[i] = best;
    }
    for (let i = 0; i < w * h; i++) {
      let c: RGB | null = null;
      if (this.mat[i] >= 0) { const M = this.mats[this.mat[i]]; c = this.tone[i] === 0 ? M.line : M.r[this.tone[i] - 1]; }
      else if (line[i] >= 0) c = this.mats[line[i]].line;
      if (!c) continue;
      out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255;
    }
    return out;
  }
}
const N4 = [[0, -1], [-1, 0], [1, 0], [0, 1]] as const;

// ---------------------------------------------------------------- per-job hair

type HairStyle = 'swept' | 'short' | 'bob' | 'long' | 'tied';
/** Hair cut by job index (JOB_IDS order). */
const HAIR: HairStyle[] = [
  'swept', 'short', 'bob', 'bob', 'long', 'short', 'bob', 'bob', 'short', 'short',
  'long', 'long', 'tied', 'tied', 'bob', 'long', 'short', 'short', 'long',
  'swept', 'long',
];

// ---------------------------------------------------------------- builder

/** Build hero `job` facing the camera. Deterministic: same inputs, same pixels. */
export function buildFront(realJob: number, o: FrontOpts = {}): FrontImage {
  // GB-134: the outfit comes from the equipped gear (outfit.ts), the same as the world sprite's.
  // `job` drives the job-specific touches and is -1 until the hero dresses as the job.
  const O = heroLook(realJob, o.dress);
  const L: JobLook = O.look, job = O.idJob;
  const dress = o.dress && O.cloak !== o.dress.cloak ? { ...o.dress, cloak: O.cloak } : o.dress;
  const rank = Math.min(dress?.rank ?? 0, 6);
  const frame = (o.frame ?? 0) & 3;
  const pose = o.pose ?? 'idle';
  const R = new Raster();

  // materials
  const mainHex = dress?.dye?.main ?? L.main, accHex = dress?.dye?.accent ?? L.accent;
  const main = R.addMat(rampFrom(mainHex));
  const acc = R.addMat(rampFrom(accHex));
  const hair = R.addMat(rampFrom(L.hair, 0.04));
  const trim = R.addMat(rank >= 3 && dress ? dress.trim : rampFrom(L.trim, 0.04));
  const skin = R.addMat(SKIN, [0x7c, 0x3c, 0x34]);
  const suit = dress?.armor ?? null;               // equipped body armour, worn over the outfit
  const metal = R.addMat(dress && (rank >= 1 || suit) ? dress.metal : METAL);
  const leather = R.addMat(LEATHER);
  const boot = R.addMat(BOOT);
  const gold = R.addMat(GOLD);
  const white = R.addMat(WHITE);
  const wrap = R.addMat(WRAP);
  const ink = R.addMat([INK, INK, INK, INK], INK);
  const steel = R.addMat(STEEL);
  const wood = R.addMat(WOOD);
  const crystal = R.addMat(CRYSTAL);
  const bone = R.addMat(BONE);
  const straw = R.addMat(STRAW);
  const crimson = R.addMat(CRIMSON);

  const heavy = L.body === 'heavy', robe = L.body === 'robe', gi = L.body === 'gi';
  const warrior = job === 0;
  const armored = heavy && !warrior;
  const cloak = dress?.cloak && (job === 0 || job === 2) ? dress.cloak : null;
  const capeMat = cloak ? R.addMat(cloak.body) : warrior || O.robeCape ? R.addMat(rampFrom(mainHex, -0.12)) : acc;
  const hasCape = !!cloak || !!L.cape;
  const girl = !!dress?.girl;
  // the girls' hair is long in every job (the Warrior keeps the swept top over it)
  const cut = HAIR[realJob] ?? 'short', style: HairStyle = girl && cut !== 'swept' ? 'long' : cut;

  // ---- frame: rows are hero-local, y < 0 above the feet
  const A = o.adult ? 1 : 0;
  const legLen = 4 + 2 * A - Math.min(3, o.crouch ?? 0), torsoLen = 11 + 2 * A;
  const b = [0, 1, 1, 0][frame];
  const sway = [0, 1, 1, 0][frame] * (frame === 2 ? 1 : 0) + (frame === 1 ? 0 : 0);
  const U = -b;                                  // upper body rise
  const waist = -6 - legLen;                     // bottom row of the torso
  const sh = waist - torsoLen + 1 + U;           // shoulder row
  const cy = sh - 10 + (o.nod ?? 0);                            // head centre row
  const hop = 0;

  // arms: shoulder and hand (weapon hand on the viewer's left)
  let hR: [number, number] = [-10, waist + 2], hL: [number, number] = [9, waist + 2];
  if (pose === 'raise') hR = [-13, sh - 6];
  else if (pose === 'strike') hR = [-12, waist + 1];
  else if (pose === 'cheer') { hR = [-12, sh - 8]; hL = [11, sh - 8]; }
  else if (pose === 'wave') hL = [12, sh - 8];
  else if (pose === 'waveOut') hL = [16, sh - 4];
  else if (pose === 'wide') { hR = [-16, sh + 3]; hL = [15, sh + 3]; }
  else if (pose === 'clasp') { hR = [-3, sh + 7]; hL = [2, sh + 7]; }
  else if (pose === 'strum') { hR = [-5, sh + 6]; hL = [4, sh + 10]; }
  else if (pose === 'flex') { hR = [-14, sh - 3]; hL = [13, sh - 3]; }
  else if (pose === 'danceL') { hR = [-14, sh - 6]; hL = [13, sh + 8]; }
  else if (pose === 'danceR') { hR = [-14, sh + 8]; hL = [13, sh - 6]; }
  else if (pose === 'punchL') { hR = [-5, sh + 6]; hL = [18, sh + 4]; }
  else if (pose === 'punchR') { hR = [-19, sh + 4]; hL = [4, sh + 6]; }
  const sR: [number, number] = [-8, sh + 2], sL: [number, number] = [7, sh + 2];

  // ---- 1. cape behind the body
  if (hasCape) {
    // seen from the front the cape frames the body: wide at the hem, its lining on the inside
    const hem = -1 - (cloak ? Math.max(0, 8 - cloak.len) : 0);
    const wide = cloak?.wide ? 1 : 0;
    const s = frame === 1 || frame === 2 ? 1 : 0;
    const lining = R.addMat(cloak ? cloak.lining : rampFrom(accHex));
    R.poly(capeMat, [-10, sh - 1, 9, sh - 1, 13 + wide + s, hem, -14 - wide + s, hem], { hl: true });
    const lp = R.newPart();
    R.poly(lining, [-6, sh + 3, 5, sh + 3, 9 + s, hem, -10 + s, hem], { shade: 'flat', tone: 2, part: lp });
  }
  // long hair hangs behind the shoulders
  if ((girl || style === 'long') && L.head !== 'hood') {
    const end = girl ? sh + 10 : sh + 3;
    R.shape(hair, -13, cy - 2, 12, end + 4, (x, y) => Math.abs(x) <= (girl ? 12.5 : 11.5) - Math.max(0, y - end) * 1.5 && y >= cy, { shade: 'flat', tone: 2 });
  }

  // ---- 2. legs and boots
  const bootTop = -5;
  if (robe) {
    R.rect(boot, -6, -2, -2, -1, { hl: true });
    R.rect(boot, 1, -2, 5, -1, { hl: true });
  } else {
    const legMat = armored ? metal : gi ? main : leather;
    R.rect(legMat, -5, waist + 1, -2, bootTop - 1);
    R.rect(legMat, 1, waist + 1, 4, bootTop - 1);
    const bm = armored ? metal : boot;
    R.shape(bm, -6, bootTop, -1, -1, (x, y) => x >= -6 && x <= -1 && (y > bootTop + 1 || x > -5.5), { hl: true });
    R.shape(bm, 0, bootTop, 5, -1, (x, y) => x >= 0 && x <= 6 && (y > bootTop + 1 || x < 5.5), { hl: true });
    const cuff = armored ? gold : rank >= 1 || o.adult ? trim : leather;
    if (!gi) { R.rect(cuff, -6, bootTop, -2, bootTop, { shade: 'flat' }); R.rect(cuff, 1, bootTop, 5, bootTop, { shade: 'flat' }); }
    else { R.rect(wrap, -5, bootTop - 2, -2, bootTop - 1, { shade: 'flat' }); R.rect(wrap, 1, bootTop - 2, 4, bootTop - 1, { shade: 'flat' }); }
  }

  // ---- 3. torso
  const torsoMat = job === 2 ? leather : armored && rank >= 2 ? metal : main;
  if (robe) {
    // robe from the shoulders to the ground, flaring
    R.poly(main, [-7, sh, 7, sh, 10, -2, -10, -2], { hl: false });
    R.rect(trim, -10, -3, 9, -3, { shade: 'flat', contour: false });
    R.rect(trim, -1, sh + 3, 0, -4, { shade: 'flat', contour: false, tone: 2 });
    R.rect(acc, -7, waist - 1, 6, waist, { shade: 'flat' });                     // rope belt
    R.px(acc, 2, -2, waist + 1, -2, waist + 2, -3, waist + 3);
  } else {
    R.shape(torsoMat, -8, sh, 7, waist + 2, (x, y) => {
      const hw = y < sh + 2 ? 7.5 : y > waist ? 7.5 : 6.6;
      return Math.abs(x) <= hw;
    });
    if (armored) {
      // tabard over the plate (the job colour), trim edging
      const tab = rank >= 2 ? main : acc;
      R.rect(tab, -3, sh + 3, 2, waist + 3, { shade: 'flat' });
      R.rect(trim, -3, sh + 3, 2, sh + 3, { shade: 'flat', contour: false });
      if (rank >= 1) R.px(trim, 4, -1, sh + 6, 0, sh + 6, -1, sh + 5, -1, sh + 7);
    }
    if (gi) {
      // open collar
      R.poly(skin, [-3, sh, 3, sh, 0, sh + 5], { shade: 'flat', contour: false });
    } else {
      R.rect(trim, -3, sh, 2, sh, { shade: 'flat', contour: false });
    }
    // belt and buckle
    const beltMat = gi || L.sash ? acc : leather;
    R.rect(beltMat, -7, waist - 1, 6, waist, { shade: 'flat', tone: 2 });
    R.rect(beltMat, -7, waist - 1, 6, waist - 1, { shade: 'flat', tone: 3, part: R.parts - 1 });
    if (!gi && !L.sash) R.rect(gold, -1, waist - 1, 0, waist, { shade: 'flat', contour: false, hl: true });
    if (L.sash || gi) R.poly(beltMat, [3, waist, 5, waist, 6, waist + 4, 4, waist + 4], { shade: 'flat', tone: 2 });
    if (L.sash && !gi) R.limb(beltMat, -6, sh + 1, 5, waist - 1, 0.9, { shade: 'flat', contour: false });
  }
  if (suit) {
    // the equipped armour as its icon shows it: suit with a scooped neck, split skirt, belt, gold edge, gem
    const edge = suit.gem ? gold : metal, hw = (y: number) => y < sh + 3 ? 7.5 : 7.5 - (y - sh - 3) * 0.13;
    const neck = (x: number, y: number) => y < sh + 3 && Math.abs(x) < 4 - (y - sh);
    const from = R.parts;
    R.shape(metal, -8, sh, 7, waist, (x, y) => Math.abs(x) <= hw(y) && !neck(x, y));
    R.poly(metal, [-7, waist + 1, -0.5, waist + 1, -1, waist + 6, -9, waist + 6]);
    R.poly(metal, [0.5, waist + 1, 7, waist + 1, 9, waist + 6, 1, waist + 6], { tone: 2 });
    if (armored) R.rect(main, -2, waist + 1, 1, waist + 6);   // the job's colour between the skirt halves
    if (suit.style !== 'plate') R.weave(metal, from, suit.style);
    else R.rect(metal, 0, sh + 5, 0, waist - 2, { shade: 'flat', tone: 4, contour: false });
    if (suit.gem) for (let y = sh; y < waist - 1; y++) {
      const e = Math.floor(hw(y + 0.5) - 0.5);
      R.px(edge, 4, -e - 1, y); R.px(edge, 2, e, y);
      if (y < sh + 4) { const n = Math.max(0, 4 - (y - sh)); R.px(edge, 3, -n - 1, y); R.px(edge, 2, n, y); }
    }
    R.rect(L.sash ? acc : leather, -7, waist - 1, 6, waist, { shade: 'flat' });
    R.rect(trim, -1, waist - 1, 0, waist, { shade: 'flat', contour: false, hl: true });
    if (suit.gem) {
      const g = R.addMat(suit.gem), y = sh + 5;
      R.px(g, 4, -1, y); R.px(g, 3, 0, y, -1, y + 1); R.px(g, 1, 0, y + 1);
    }
  }
  // the head's shadow on the chest
  R.dim(-1, -6, sh, 5, sh, 2);

  // ---- 4. arms and hands
  const armMat = warrior || gi ? skin : armored ? metal : main;
  const arm = (s: [number, number], hnd: [number, number]) => {
    const [sx, sy] = s, [hx, hy] = hnd;
    if (robe) {
      R.limb(main, sx, sy, hx, hy - 2, 1.9);
      R.limb(trim, hx, hy - 2, hx, hy - 2, 1.6, { shade: 'flat' });
    } else {
      R.limb(armMat, sx, sy, hx, hy - 1, 1.5);
      const brMat = armored ? metal : gi ? wrap : rank >= 1 ? metal : leather;
      const bx = sx + (hx - sx) * 0.65, by = sy + (hy - sy) * 0.65;
      R.limb(brMat, bx, by, hx, hy - 1, 1.6, { shade: 'flat' });
    }
    const glove = armored ? metal : robe || warrior ? skin : gi ? wrap : leather;
    R.ell(glove, hx, hy, 1.7, 1.6, { hl: true });
  };
  arm(sR, hR);
  arm(sL, hL);
  if (suit || L.pauldrons) {
    const pm = suit ? R.addMat(suit.pads) : warrior ? metal : armored ? metal : trim;
    const big = suit ? 0.8 : 0;
    if (suit?.spikes) { R.poly(pm, [-8, sh, -12, sh + 1, -14, sh - 4], { hl: true }); R.poly(pm, [7, sh, 11, sh + 1, 13, sh - 4], { hl: true }); }
    R.ell(pm, -8 - big, sh + 1.5, 3.2 + big, 2.4 + big, { hl: true });
    R.ell(pm, 7 + big, sh + 1.5, 3.2 + big, 2.4 + big, { hl: true });
  }
  // scarf round the neck, a tail over the chest (not when it is pulled up as a mask)
  const scarfMask = L.scarf && L.head === 'mask';

  // the girls' long hair over the shoulders; out of a hood's opening it is drawn after the head
  const locks = (x0: number, x1: number, top: number) => {
    const end = sh + 9;
    for (const s of [-1, 1]) R.shape(hair, s < 0 ? -x1 - 1 : x0 - 1, top, s < 0 ? -x0 : x1, end, (x, y) => {
      const d = Math.abs(x), t = Math.max(0, y - (end - 3));
      return d >= x0 + t * 0.8 && d <= x1 - t * 0.5;
    }, { hl: false });
  };
  if (girl && L.head !== 'hood') locks(7.5, 11.5, cy + 2);

  // ---- 5. head
  const faceTop = cy - 10;
  const inFace = (x: number, y: number) => {
    const dy = (y - cy) / 10, rx = dy > 0 ? 10.5 * (1 - 0.14 * dy * dy) : 10.5;
    return (x / rx) ** 2 + dy * dy <= 1;
  };
  const ears = L.head !== 'hood' && L.head !== 'plume' && L.head !== 'dragon';
  if (ears) { R.rect(skin, -12, cy, -11, cy + 2); R.rect(skin, 10, cy, 11, cy + 2); }
  R.shape(skin, -11, faceTop, 10, cy + 10, inFace);
  // face shading: a soft shadow down the right cheek
  R.dim(skin, 6, cy - 2, 10, cy + 10, 2);

  const hairCap = (bangDrop: (x: number) => number, sideLen = 4) => {
    // the cap over the top of the head, the fringe and the locks framing the face
    R.shape(hair, -12, faceTop - 2, 11, cy + sideLen + 1, (x, y) => {
      const inCap = (x / 11.6) ** 2 + ((y - cy + 0.5) / 11) ** 2 <= 1;
      if (!inCap) return false;
      if (y <= cy - 4 + bangDrop(x)) return true;
      return Math.abs(x) >= 9 && y <= cy + sideLen - (Math.abs(x) < 10 ? 1 : 0);
    }, { hl: true });
  };
  const fringe = (x: number) => {
    if (style === 'swept') { const k = ((Math.floor(x) + 40) % 5); return k - 1; }   // clumps swept to the right
    if (style === 'bob' || style === 'long') return Math.abs(x) < 2 ? -1 : 1;
    return ((Math.floor(x) + 40) % 4 === 0) ? 1 : 0;
  };
  const sideLen = girl || style === 'long' ? 9 : style === 'bob' ? 6 : 3;

  let mouthHidden = false;
  let browShadow = true;
  switch (L.head) {
    case 'hair':
    default: {
      hairCap(fringe, sideLen);
      if (style === 'swept') {
        // thick swept clumps, all leaning to the hero's left (viewer's right): hair, not a crown
        R.poly(hair, [-8, cy - 8, -2, cy - 12, 3, cy - 13, -1, cy - 16, -6, cy - 14, -10, cy - 10], { hl: true });
        R.poly(hair, [-1, cy - 10, 6, cy - 12, 13, cy - 17, 12, cy - 11, 10, cy - 8, 2, cy - 7], { hl: true });
        R.poly(hair, [6, cy - 8, 11, cy - 9, 16, cy - 10, 14, cy - 6, 11, cy - 3, 8, cy - 4], { hl: true });
        R.poly(hair, [-11, cy - 6, -9, cy - 2, -11, cy + 1, -14, cy - 3], { hl: true });
      }
      break;
    }
    case 'santa': {
      // Christmas Day: red cloth folded over to the viewer's right, a white bobble and a fluffy band
      hairCap(style === 'swept' ? () => 0 : fringe, sideLen);
      R.poly(crimson, [-10, cy - 7, -9, cy - 13, -4, cy - 18, 3, cy - 19, 10, cy - 16, 15, cy - 8 + b, 11, cy - 7 + b, 9, cy - 11, 9, cy - 7], { hl: true });
      R.limb(crimson, 2, cy - 15, 8, cy - 12, 0.5, { shade: 'flat', tone: 2, contour: false });
      R.ell(white, 13, cy - 5 + b, 3, 3, { hl: true });
      R.ell(white, -0.5, cy - 7, 12, 2.6, { hl: true });
      break;
    }
    case 'bandana': {
      hairCap(fringe, 2);
      R.rect(acc, -11, cy - 6, 10, cy - 4, { hl: true });
      R.poly(acc, [9, cy - 6, 15, cy - 8 + b, 16, cy - 4 + b, 10, cy - 3], { shade: 'flat', tone: 2 });
      break;
    }
    case 'circlet': {
      hairCap(fringe, sideLen);
      R.rect(trim, -10, cy - 5, 9, cy - 5, { shade: 'flat', contour: false });
      R.px(acc, 4, -1, cy - 5, 0, cy - 5);
      R.px(acc, 3, -1, cy - 4, 0, cy - 4);
      break;
    }
    case 'crown': {
      hairCap(fringe, sideLen);
      R.poly(gold, [-6, cy - 9, 5, cy - 9, 6, cy - 15, 3, cy - 12, 0, cy - 16, -1, cy - 16, -4, cy - 12, -7, cy - 15], { hl: true });
      R.px(acc, 4, -1, cy - 11, 0, cy - 11);
      break;
    }
    case 'mask': {
      hairCap(fringe, sideLen);
      R.shape(L.scarf ? acc : main, -11, cy + 3, 10, cy + 10, (x, y) => inFace(x, y) && y >= cy + 3.5, { hl: false });
      R.rect(L.scarf ? acc : main, -11, cy + 3, 10, cy + 3, { shade: 'flat', tone: 4, contour: false });
      if (L.scarf) R.poly(acc, [9, cy + 3, 14, cy + 6 + b, 13, cy + 9 + b, 10, cy + 6], { shade: 'flat', tone: 2 });
      mouthHidden = true;
      break;
    }
    case 'hood': {
      // the hood frames the face; its rim shades the forehead
      const hm = job === 2 ? main : main;
      R.shape(hm, -14, cy - 15, 13, sh + 3, (x, y) => {
        const head = (x / 13.2) ** 2 + ((y - cy + 1) / 12) ** 2 <= 1;
        const tip = job === 2 && y < cy - 8 && x > -4 && x < 10 && (y - (cy - 15)) >= (x - 4) * 0.9 && (y - (cy - 15)) >= -(x - 4) * 1.4;
        const drape = y > cy + 4 && y <= sh + 1 && Math.abs(x) <= 10.5 + (y - cy - 4) * 0.4;
        return head || tip || drape;
      }, { hl: true });
      // face opening
      R.shape(skin, -9, cy - 7, 8, cy + 10, (x, y) => inFace(x, y) && ((x / 8.6) ** 2 + ((y - cy - 1) / 8.6) ** 2 <= 1));
      R.dim(skin, 5, cy - 4, 9, cy + 10, 2);
      // hair peeking under the rim
      R.shape(hair, -8, cy - 7, 7, cy - 3, (x, y) => y <= cy - 4 + (((Math.floor(x) + 40) % 3) === 0 ? 1 : 0) && (x / 8.2) ** 2 + ((y - cy - 1) / 8.4) ** 2 <= 1, { hl: true });
      R.shape(hm, -9, cy - 8, 8, cy + 10, (x, y) => {
        const d = (x / 8.6) ** 2 + ((y - cy - 1) / 8.6) ** 2;
        return d > 1 && d < 1.35 && y < cy + 8;
      }, { shade: 'flat', tone: 2, contour: false });
      if (scarfMask) {
        R.shape(acc, -9, cy + 3, 8, sh + 2, (x, y) => (y >= cy + 3.5 && (x / 8.6) ** 2 + ((y - cy - 1) / 8.6) ** 2 <= 1) || (y >= sh - 1 && y <= sh + 1 && Math.abs(x) < 8));
        R.rect(acc, -8, cy + 3, 7, cy + 3, { shade: 'flat', tone: 4, contour: false });
        R.poly(acc, [-9, sh - 1, -5, sh, -9 + b, sh + 6, -12 + b, sh + 5], { shade: 'flat', tone: 2 });
        mouthHidden = true;
      }
      browShadow = false;
      break;
    }
    case 'plume':
    case 'dragon': {
      // open-faced helm: dome, brow band, cheek guards
      R.shape(metal, -13, faceTop - 2, 12, cy + 6, (x, y) => {
        const dome = (x / 12.2) ** 2 + ((y - cy + 0.5) / 11.4) ** 2 <= 1;
        if (!dome) return false;
        return y <= cy - 4 || (Math.abs(x) >= 8.5 && y <= cy + 6);
      }, { hl: true });
      R.rect(trim, -11, cy - 5, 10, cy - 4, { shade: 'flat', contour: false });
      R.px(metal, 4, -7, cy - 9, -6, cy - 10, -5, cy - 10);
      R.shape(hair, -8, cy - 3, 7, cy - 3, (x) => Math.abs(x) < 8 && ((Math.floor(x) + 40) % 3) !== 1, { shade: 'flat', tone: 3, contour: false });
      if (L.head === 'plume') {
        const s = b;
        R.poly(acc, [-2, cy - 10, 2, cy - 11, 9 + s, cy - 17, 13 + s, cy - 13, 15 + s, cy - 7, 10 + s, cy - 9, 4, cy - 9], { hl: true });
        R.rect(gold, -2, cy - 12, 1, cy - 10, { hl: true });
      } else {
        // dragon crest and swept horns
        R.poly(metal, [-1, cy - 18, 1, cy - 18, 3, cy - 10, -3, cy - 10], { hl: true });
        R.poly(acc, [-11, cy - 6, -17, cy - 14, -15, cy - 7], { hl: true });
        R.poly(acc, [10, cy - 6, 16, cy - 14, 14, cy - 7], { hl: true });
      }
      break;
    }
    case 'horned': {
      if (heavy) {
        R.shape(metal, -13, faceTop - 2, 12, cy + 2, (x, y) => (x / 12.2) ** 2 + ((y - cy + 0.5) / 11.4) ** 2 <= 1 && (y <= cy - 4 || (Math.abs(x) >= 9 && y <= cy + 3)), { hl: true });
        R.rect(trim, -11, cy - 5, 10, cy - 4, { shade: 'flat', contour: false });
        R.shape(hair, -8, cy - 3, 7, cy - 3, (x) => Math.abs(x) < 8 && ((Math.floor(x) + 40) % 3) !== 1, { shade: 'flat', tone: 3, contour: false });
      } else hairCap(fringe, sideLen);
      R.poly(bone, [-9, cy - 7, -13, cy - 12, -16, cy - 19, -12, cy - 16, -7, cy - 10], { hl: true });
      R.poly(bone, [8, cy - 7, 12, cy - 12, 15, cy - 19, 11, cy - 16, 6, cy - 10], { hl: true });
      break;
    }
    case 'hat': {
      hairCap(fringe, sideLen);
      // brim, band and a tall cone that bends over at the tip
      R.ell(main, -0.5, cy - 7, 16, 3, { hl: true });
      R.poly(main, [-9, cy - 8, 8, cy - 8, 4, cy - 20, 9, cy - 26, 13, cy - 27, 11, cy - 24, 7, cy - 19, 5, cy - 15], { hl: true });
      R.poly(main, [-9, cy - 8, 8, cy - 8, 4, cy - 21, -3, cy - 21], { hl: true });
      R.rect(acc, -8, cy - 11, 7, cy - 9, { shade: 'flat' });
      R.dim(skin, -11, cy - 4, 10, cy - 4, 2);
      browShadow = false;
      break;
    }
    case 'feather': {
      hairCap(fringe, sideLen);
      R.shape(main, -12, cy - 14, 12, cy - 6, (x, y) => ((x - 1) / 12) ** 2 + ((y - cy + 7) / 7) ** 2 <= 1 && y <= cy - 6, { hl: true });
      R.rect(acc, -10, cy - 8, 11, cy - 7, { shade: 'flat' });
      R.limb(white, 9, cy - 10, 15 + b, cy - 20, 1.3, { hl: true });
      R.px(white, 2, 13 + b, cy - 15, 12 + b, cy - 13);
      break;
    }
    case 'wide':
    case 'straw': {
      hairCap(fringe, sideLen);
      const hm = L.head === 'straw' ? straw : main;
      if (L.head === 'straw' || job === 13) {
        R.poly(hm, [-16, cy - 6, 15, cy - 6, 0, cy - 15, -1, cy - 15], { hl: true });
        R.rect(acc, -12, cy - 7, 11, cy - 7, { shade: 'flat', contour: false });
      } else {
        R.ell(hm, -0.5, cy - 7, 16, 3, { hl: true });
        R.rect(hm, -8, cy - 15, 7, cy - 8, { hl: true });
        R.rect(acc, -8, cy - 10, 7, cy - 9, { shade: 'flat' });
      }
      R.dim(skin, -11, cy - 4, 10, cy - 4, 2);
      browShadow = false;
      break;
    }
    case 'turban': {
      hairCap(fringe, 2);
      R.shape(acc, -13, cy - 16, 12, cy - 4, (x, y) => (x / 12.4) ** 2 + ((y - cy + 8) / 8) ** 2 <= 1 && y <= cy - 4, { hl: true });
      for (let k = 0; k < 3; k++) R.limb(acc, -10 + k * 2, cy - 6 - k * 3, 8 - k, cy - 9 - k * 3, 0.5, { shade: 'flat', tone: 2, contour: false });
      R.ell(gold, -0.5, cy - 9, 1.6, 1.6, { hl: true });
      break;
    }
  }
  if (girl && L.head === 'hood') locks(4.5, 7.5, cy + 8);
  // the fringe's shadow on the forehead
  if (browShadow) for (let x = -9; x <= 8; x++) {
    for (let y = cy - 6; y <= cy; y++) {
      if (R.matAt(x, y) === skin) { if (R.matAt(x, y - 1) !== skin) R.dim(skin, x, y, x, y, 2); break; }
    }
  }

  if (L.scarf && !scarfMask) {
    R.rect(acc, -6, sh, 5, sh + 1, { hl: true, contour: false });
    R.poly(acc, [-5, sh + 1, -2, sh + 1, -3 + b, sh + 7, -6 + b, sh + 7], { shade: 'flat', tone: 2 });
  }
  // ---- 6. face: solid 2x3 eyes, a 2-pixel mouth
  const ey = cy + 1;
  if (o.blink) R.px(ink, 1, -5, ey + 2, -4, ey + 2, 3, ey + 2, 4, ey + 2);
  else R.px(ink, 1, -5, ey, -4, ey, -5, ey + 1, -4, ey + 1, -5, ey + 2, -4, ey + 2, 3, ey, 4, ey, 3, ey + 1, 4, ey + 1, 3, ey + 2, 4, ey + 2);
  // eyelashes: two ticks outside each eye (a joined diagonal reads as an angry brow); one, down, when it shuts
  if (dress?.girl) {
    if (o.blink) R.px(ink, 1, -6, ey + 3, 5, ey + 3);
    else R.px(ink, 1, -6, ey - 1, -6, ey + 1, 5, ey - 1, 5, ey + 1);
  }
  if (!mouthHidden) R.px(skin, 1, -1, cy + 6, 0, cy + 6);

  // ---- 7. weapon and shield (splash / proof sheet)
  let tip: [number, number] | null = null;
  const fist = (h: [number, number]) => {
    const glove = armored ? metal : robe || warrior ? skin : gi ? wrap : leather;
    R.ell(glove, h[0], h[1], 1.7, 1.6, { hl: true, contour: false });
  };
  const wep = o.weapon ?? null;
  if (wep) {
    const [hx, hy] = hR;
    const up = pose === 'strike' ? 0 : 1;
    switch (wep) {
      case 'sword': {
        if (up) {
          // blade tilted out from the fist: two columns stepping outward every 4 rows
          for (let k = 0; k < 16; k++) {
            const x = hx - 1 - Math.floor(k / 5), y = hy - 3 - k;
            R.px(steel, k < 2 ? 2 : 3, x, y);
            R.px(steel, k < 2 ? 2 : k % 5 === 1 ? 4 : 4, x - 1, y);
            R.px(steel, 1, x + 1, y);
          }
          const tx = hx - 1 - Math.floor(15 / 5);
          R.px(steel, 3, tx, hy - 19);
          R.rect(gold, hx - 4, hy - 2, hx + 1, hy - 2, { shade: 'flat', hl: true });
          R.rect(leather, hx - 1, hy - 1, hx, hy + 1, { shade: 'flat' });
          R.rect(gold, hx - 1, hy + 2, hx, hy + 2, { shade: 'flat' });
          tip = [tx, hy - 18];
        } else {
          R.limb(steel, hx - 2, hy + 1, hx - 14, hy + 9, 0.8, { hl: true });
          tip = [hx - 14, hy + 9];
        }
        break;
      }
      case 'spear': {
        R.rect(wood, hx - 1, hy - 30, hx - 1, hy + 9, { shade: 'flat' });
        R.poly(steel, [hx - 0.5, hy - 38, hx + 1.5, hy - 33, hx - 0.5, hy - 30, hx - 2.5, hy - 33], { hl: true });
        R.poly(acc, [hx - 1, hy - 29, hx - 7 - b, hy - 27, hx - 5 - b, hy - 25, hx - 8 - b, hy - 23, hx - 1, hy - 24], { shade: 'flat' });
        tip = [hx - 1, hy - 37];
        break;
      }
      case 'dagger':
      case 'daggers': {
        // short blades held point-up, angled away from the body
        const dag = (h: [number, number], dir: number) => {
          for (let k = 0; k < 7; k++) { const x = h[0] + (dir < 0 ? -1 : 0) + dir * Math.floor(k / 3), y = h[1] - 3 - k; R.px(steel, k > 4 ? 4 : 3, x, y); R.px(steel, 1, x - dir, y); }
          R.rect(gold, h[0] - 2, h[1] - 2, h[0] + 1, h[1] - 2, { shade: 'flat' });
        };
        dag(hR, -1);
        tip = [hR[0] - 3, hR[1] - 9];
        if (wep === 'daggers') dag(hL, 1);
        break;
      }
      case 'staff': {
        R.rect(wood, hx - 1, hy - 30, hx - 1, hy + 9, { shade: 'flat' });
        R.poly(gold, [hx - 4, hy - 34, hx - 2, hy - 29, hx, hy - 29, hx + 2, hy - 34, hx, hy - 31, hx - 2, hy - 31], { shade: 'flat', tone: 3 });
        R.ell(crystal, hx - 0.5, hy - 35, 2, 3, { hl: true });
        R.px(crystal, 4, hx - 2, hy - 37);
        tip = [hx - 1, hy - 36];
        break;
      }
      case 'axe': {
        R.rect(wood, hx - 1, hy - 14, hx - 1, hy + 6, { shade: 'flat' });
        R.poly(steel, [hx - 1, hy - 15, hx - 8, hy - 17, hx - 9, hy - 10, hx - 1, hy - 11], { hl: true });
        tip = [hx - 8, hy - 16];
        break;
      }
      case 'bow': {
        R.shape(wood, hx - 7, hy - 14, hx, hy + 12, (x, y) => {
          const d = Math.hypot((x - hx - 6) / 10, (y - hy + 1) / 13);
          return d <= 1 && d >= 0.82 && x < hx;
        }, { shade: 'flat', tone: 3 });
        R.rect(white, hx, hy - 12, hx, hy + 10, { shade: 'flat', tone: 2, contour: false });
        tip = [hx - 3, hy - 11];
        break;
      }
      case 'harp': {
        R.poly(gold, [hx - 2, hy - 1, hx - 8, hy - 12, hx - 4, hy - 13, hx, hy - 3], { hl: true });
        R.rect(gold, hx - 8, hy - 12, hx - 8, hy - 2, { shade: 'flat' });
        for (let k = 0; k < 3; k++) R.rect(white, hx - 6 + k * 2, hy - 10 + k, hx - 6 + k * 2, hy - 3, { shade: 'flat', tone: 4, contour: false });
        tip = [hx - 7, hy - 12];
        break;
      }
    }
    fist(hR);
    if (wep === 'daggers') fist(hL);
  }
  if (o.shield) {
    const [sx, sy] = hL;
    R.poly(metal, [sx - 4, sy - 9, sx + 6, sy - 9, sx + 6, sy - 3, sx + 1, sy + 3, sx, sy + 3, sx - 4, sy - 3], { hl: true });
    R.poly(acc, [sx - 2, sy - 7, sx + 4, sy - 7, sx + 4, sy - 3, sx + 1, sy + 1, sx, sy + 1, sx - 2, sy - 3], { shade: 'flat' });
    R.rect(gold, sx, sy - 7, sx + 1, sy + 1, { shade: 'flat', contour: false });
    R.rect(gold, sx - 2, sy - 5, sx + 3, sy - 4, { shade: 'flat', contour: false });
  }
  void hop; void sway; void crimson; void cloak;

  return { w: R.w, h: R.h, ox: R.ox, oy: R.oy, rgba: R.finish(), hand: hR, off: hL, tip, headY: cy };
}

// ---------------------------------------------------------------- canvas helpers (browser)

const canvasCache = new Map<string, HTMLCanvasElement>();
const imageCache = new Map<string, FrontImage>();
const optKey = (job: number, o: FrontOpts) => [job, o.frame ?? 0, o.blink ? 1 : 0, o.pose ?? 'idle', o.nod ?? 0, o.crouch ?? 0, o.adult ? 1 : 0, o.dress?.key ?? '-', o.weapon ?? '-', o.shield ? 1 : 0].join('|');

/** buildFront, cached. */
export function frontImage(job: number, o: FrontOpts = {}): FrontImage {
  const key = optKey(job, o);
  let img = imageCache.get(key);
  if (!img) {
    img = buildFront(job, o);
    if (imageCache.size > 160) imageCache.delete(imageCache.keys().next().value!);
    imageCache.set(key, img);
  }
  return img;
}

/** The front sprite as a canvas (cached). Draw it with its feet at (ox, oy). */
export function frontCanvas(job: number, o: FrontOpts = {}): HTMLCanvasElement {
  const key = optKey(job, o);
  let c = canvasCache.get(key);
  if (c) return c;
  const img = frontImage(job, o);
  c = document.createElement('canvas');
  c.width = img.w; c.height = img.h;
  const ctx = c.getContext('2d')!;
  const id = ctx.createImageData(img.w, img.h);
  id.data.set(img.rgba);
  ctx.putImageData(id, 0, 0);
  if (canvasCache.size > 160) canvasCache.delete(canvasCache.keys().next().value!);
  canvasCache.set(key, c);
  return c;
}

/** Bounding box (sprite pixels) of everything drawn, for framing portraits. */
export function frontBounds(img: FrontImage) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.rgba[(y * img.w + x) * 4 + 3]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/**
 * Paint a hero portrait canvas facing the camera. 'full': the figure in a 48x48 canvas, feet on
 * the bottom row (tall hats and plumes may be cropped at the top). 'bust': head and shoulders in 32x32 (dialogue boxes).
 */
export function paintFrontPortrait(c: HTMLCanvasElement, job: number, o: FrontOpts = {}, crop: 'full' | 'bust' = 'full') {
  const img = frontImage(job, o), src = frontCanvas(job, o);
  const ctx = c.getContext('2d');
  if (crop === 'bust') {
    c.width = c.height = 32;
    if (!ctx) return c;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, img.ox - 16, img.oy + img.headY - 15, 32, 32, 0, 0, 32, 32);
  } else {
    c.width = c.height = 48;
    if (!ctx) return c;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 24 - img.ox, 47 - img.oy);
  }
  return c;
}
