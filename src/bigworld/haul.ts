// The KO sled crew as one rigid unit (Todd 2026-12-12: "they do walk around trees and objects and
// sometimes the two people walk on either side of an object and then the sled strings or chains just
// go right through it"). Before, each hauler stepped round trunks on its own (sidestep.ts), so two
// pullers could pass either side of a trunk with the ropes (and the sled behind them) cutting through it.
//
// Now the pullers, their ropes and the sled are ONE shape that keeps its form while it steers: a single
// lateral lane for the whole crew (the same look-ahead / settle / no-flip-flop rules the heroes use),
// planned against EVERY part of the shape: the pullers' feet, sample points along both ropes, and the
// sled's runner. In a gap the crew is too wide for, it narrows (the pullers draw together) and, if
// need be, goes single file in front of the sled, then widens again once the way is open. A hard rule
// after the easing keeps every part of the shape outside every footprint (a rope never crosses a trunk).
// Purely visual, like sidestep.ts: the party's travel point, speed and arrival never change.
import { HARD_MAX, HERO_R, HOLD, LAT_REST, LAT_SPEED, MARGIN, MAX_OFF, SETTLE, type Obstacle, type Pt } from './sidestep';

/** Tiles per sprite pixel at hero scale 1 (PX_CLOSE in view3d.ts: 18 px a tile). */
const PX = 1 / 18;
/** The pullers' side-by-side half spread (tiles): the width the crew walks abreast. */
export const PULL_HALF = 0.5;
/** Single file: the front puller this far ahead of the crew's centre, the rear one this far behind (tiles). */
export const FILE_HALF = 0.3;
/** The sled's front rides this far behind the rearmost puller (tiles; the rope's length). */
export const SLED_BACK = 0.8;
/** The sled's half width as an obstacle (tiles); its art is a little wider, the runners are what is solid. */
export const SLED_HALF = 0.3;
/** A rope's thickness as an obstacle (tiles). */
export const ROPE_R = 0.06;
/** How far ahead (tiles along the walk) the crew starts to steer: longer than a lone hero, it is a wider unit. */
export const HAUL_LOOK = 3;
/** Sideways at most this x the walking pace (sidestep.ts LEAN is 0.4; the crew is wider so it may lean a little more). */
export const HAUL_LEAN = 0.55;
/** Fastest the crew changes shape (tiles/s). */
export const SHAPE_SPEED = 1.1;
/** Seconds the wide shape must stay feasible before the crew widens again. */
export const WIDEN_AFTER = 1;
/** A sideways snap bigger than this (tiles) in one frame is not worth keeping the sled's body clear for. */
export const SNAP = 0.12;
/** The sled's centre line as an obstacle (tiles): the least that still keeps the sled off a trunk's middle. */
export const SLED_THIN = 0.1;

/** Sled length (tiles) for n riders, lengthwise (sled.ts sledLength) plus the rider overhang. */
export const sledTiles = (n: number) => n <= 0 ? 0 : (10 + 15 * n) * PX + 0.15;

/** The shapes the crew can take, widest first. */
const MODES = [{ w: PULL_HALF, file: 0 }, { w: PULL_HALF * 0.5, file: 0.6 }, { w: 0, file: 1 }] as const;

/** One round part of the crew's shape in the crew's own frame: l across the walk, a along it (negative behind). */
interface Part { l: number; a: number; r: number; body?: boolean }

export interface HaulPose {
  /** Where each puller stands (chart tiles), in the order of the bases given. */
  pullers: Pt[];
  /** The middle of the sled's front edge (where the ropes tie), and the middle of its far end. */
  front: Pt; tail: Pt;
}

/** The crew's parts for puller spots (l, a), n riders: feet, three points on each rope, then the sled. */
export function crewParts(pl: readonly number[], pa: readonly number[], riders: number, out: Part[] = []): Part[] {
  out.length = 0;
  let aMin = Infinity;
  for (let i = 0; i < pl.length; i++) { out.push({ l: pl[i], a: pa[i], r: HERO_R }); aMin = Math.min(aMin, pa[i]); }
  const af = aMin - SLED_BACK;
  for (let i = 0; i < pl.length; i++) for (const t of ROPE_AT) out.push({ l: pl[i] * (1 - t), a: pa[i] + (af - pa[i]) * t, r: ROPE_R });
  const len = sledTiles(riders);
  for (let d = 0; d <= len + 1e-6; d += 0.2) out.push({ l: 0, a: af - Math.min(d, len), r: SLED_HALF, body: true });
  if (len > 0) out.push({ l: 0, a: af - len, r: SLED_HALF, body: true });
  return out;
}

const ROPE_AT = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => k / 10);
const lo = new Float64Array(2048), hi = new Float64Array(2048);

export class HaulRig {
  /** The crew's lane: how far its axis is from the pullers' formation centre, across the walk (tiles). */
  lat = 0;
  /** Each puller's place in the crew (tiles): across the walk, and along it. */
  readonly pl: number[] = [0, 0];
  readonly pa: number[] = [0, 0];
  /** Which shape (MODES index) the crew is in. */
  mode = 0;
  on = false;
  private side = -1;
  private slide = 0;
  private held = 9;
  private open = 9;
  private widerFor = 0;
  private pace = 0;
  private prevC: Pt | null = null;
  private parts: Part[] = [];
  private nb = 0;

  /** The sled is gone (or a jump): next time the crew forms from wherever the heroes stand. */
  release() { this.on = false; this.prevC = null; this.pace = 0; }

  /** Merged blocked bands of lane offsets (across the walk) for a set of parts; returns the band count. */
  private bands(parts: readonly Part[], c: Pt, fx: number, fy: number, rx: number, ry: number, obs: readonly Obstacle[]): number {
    let m = 0;
    for (const q of obs) {
      const dx = q.x - c.x, dy = q.y - c.y, aq = dx * fx + dy * fy, cq = dx * rx + dy * ry;
      for (const p of parts) {
        const rel = aq - p.a, clear = q.r + p.r + MARGIN;
        if (rel < -clear || rel > HAUL_LOOK + clear) continue;
        if (m >= lo.length) break;
        const l = cq - p.l - clear;
        if (l > HARD_MAX || cq - p.l + clear < -HARD_MAX) continue;   // out of the crew's reach
        let k = m++;
        while (k > 0 && lo[k - 1] > l) { lo[k] = lo[k - 1]; hi[k] = hi[k - 1]; k--; }
        lo[k] = l; hi[k] = cq - p.l + clear;
      }
    }
    let mm = 0;
    for (let k = 0; k < m; k++) {
      if (mm && lo[k] <= hi[mm - 1]) { if (hi[k] > hi[mm - 1]) hi[mm - 1] = hi[k]; }
      else { lo[mm] = lo[k]; hi[mm] = hi[k]; mm++; }
    }
    return mm;
  }

  /** The nearest free lane to `lat` given `mm` merged bands (the lane itself when it is free). */
  private nearestFree(mm: number, lat: number): number {
    for (let it = 0; it < mm + 1; it++) {
      let k = -1;
      for (let j = 0; j < mm; j++) if (lat > lo[j] && lat < hi[j]) { k = j; break; }
      if (k < 0) return lat;
      const L = lo[k] - 1e-3, R = hi[k] + 1e-3;
      lat = Math.abs(L - lat) <= Math.abs(R - lat) ? L : R;
    }
    return lat;
  }

  /**
   * Place the crew for one frame. `base` are the pullers' formation spots (one or two; the first is the
   * left one), `cur` where they stand now (to form up from), (fx, fy) / (rx, ry) the walk's forward and right.
   */
  step(base: readonly Pt[], cur: readonly Pt[], fx: number, fy: number, rx: number, ry: number, obs: readonly Obstacle[], dt: number, riders: number, out: HaulPose = { pullers: [], front: { x: 0, y: 0 }, tail: { x: 0, y: 0 } }): HaulPose {
    const n = base.length;
    const c = { x: 0, y: 0 };
    for (const b of base) { c.x += b.x / n; c.y += b.y / n; }
    if (!this.on || this.nb !== n) {
      // Form up from where the heroes are: the crew's lane, and each puller's place in it, start there.
      this.on = true; this.nb = n; this.mode = 0; this.widerFor = 0; this.slide = 0; this.held = 9; this.open = 9; this.prevC = null;
      let ml = 0;
      for (let i = 0; i < n; i++) ml += ((cur[i].x - c.x) * rx + (cur[i].y - c.y) * ry) / n;
      this.lat = ml;
      for (let i = 0; i < n; i++) {
        this.pl[i] = (cur[i].x - c.x) * rx + (cur[i].y - c.y) * ry - ml;
        this.pa[i] = (cur[i].x - c.x) * fx + (cur[i].y - c.y) * fy;
      }
    }
    if (dt > 0) {
      let v = this.prevC ? ((c.x - this.prevC.x) * fx + (c.y - this.prevC.y) * fy) / dt : 0;
      if (!(v >= 0 && v < 8)) v = 0;
      this.pace += (v - this.pace) * Math.min(1, dt * 8);
      this.prevC = { x: c.x, y: c.y };
    }
    const vmax = Math.min(LAT_SPEED, Math.max(LAT_REST, this.pace * HAUL_LEAN)) * dt;
    const e = Math.min(1, dt * 3.2), back = Math.min(1, dt * 1.4);

    // Which shape: the widest one with a free lane near the crew's own (it narrows at once, widens after a moment).
    const tl: number[] = [], ta: number[] = [];
    const modeTargets = (mi: number) => {
      const md = MODES[mi]; tl.length = 0; ta.length = 0;
      if (n === 1) { tl.push(0); ta.push(0); } else { tl.push(-md.w, md.w); ta.push(FILE_HALF * md.file, -FILE_HALF * md.file); }
    };
    let cand = MODES.length - 1;
    for (let mi = 0; mi < MODES.length; mi++) {
      modeTargets(mi);
      const mm = this.bands(crewParts(tl, ta, riders), c, fx, fy, rx, ry, obs);
      const free = this.nearestFree(mm, this.lat);
      if (Math.abs(free) <= MAX_OFF + 0.2 || n === 1) { cand = mi; break; }
    }
    if (n === 1) cand = 0;
    if (cand > this.mode) { this.mode = cand; this.widerFor = 0; }
    else if (cand < this.mode) { this.widerFor += dt; if (this.widerFor >= WIDEN_AFTER) { this.mode--; this.widerFor = 0; } }
    else this.widerFor = 0;
    modeTargets(this.mode);
    // Ease the shape toward the mode's.
    const oldPl = this.pl.slice(), oldPa = this.pa.slice();
    const sh = SHAPE_SPEED * dt;
    for (let i = 0; i < n; i++) {
      this.pl[i] += Math.max(-sh, Math.min(sh, tl[i] - this.pl[i]));
      this.pa[i] += Math.max(-sh, Math.min(sh, ta[i] - this.pa[i]));
    }

    // The lane: one for the whole crew, from the bands every part of the *eased* shape blocks.
    const mm = this.bands(crewParts(this.pl, this.pa, riders, this.parts), c, fx, fy, rx, ry, obs);
    let lat = this.lat, target = 0, inBand = -1;
    for (let k = 0; k < mm; k++) if (lat > lo[k] && lat < hi[k]) { inBand = k; break; }
    if (inBand < 0) {
      let gl = -Infinity, gr = Infinity;
      for (let k = 0; k < mm; k++) { if (hi[k] <= lat) gl = hi[k]; else if (lo[k] >= lat && gr === Infinity) gr = lo[k]; }
      target = Math.max(gl, Math.min(gr, 0));
      const home = Math.abs(target) < Math.abs(lat) - 1e-6;
      if (mm > 0 && (gl > -Infinity && gl > lat - 0.8 || gr < Infinity && gr < lat + 0.8)) this.open = 0;
      if (home && this.open < SETTLE) target = lat;
    } else {
      this.open = 0;
      const L = lo[inBand] - 1e-3, R = hi[inBand] + 1e-3, s = this.side;
      const turnRound = (x: number) => this.slide !== 0 && Math.sign(x - lat) === -this.slide && this.held < 3 * HOLD ? 0.9 : 0;
      const cost = (x: number, sd: number) => Math.abs(x - lat) + 0.5 * Math.abs(x) + (sd === s ? 0 : 0.25) + turnRound(x) + (Math.abs(x) > MAX_OFF ? 4 * (Math.abs(x) - MAX_OFF) : 0);
      const cl = cost(L, -1), cr = cost(R, 1);
      target = cl <= cr ? L : R;
      this.side = cl <= cr ? -1 : 1;
      if (L < -HARD_MAX && R > HARD_MAX) target = 0;   // no way round within reach (a landmark's wall): stay by the party
    }
    target = Math.max(-HARD_MAX, Math.min(HARD_MAX, target));
    const eager = Math.abs(target) > Math.abs(lat) || inBand >= 0, k = eager ? e : back, cap = eager ? vmax : Math.min(vmax, Math.max(LAT_REST, this.pace * 0.2) * dt);
    let v = Math.max(-cap, Math.min(cap, (target - lat) * k));
    this.held += dt; this.open += dt;
    const sv = Math.abs(v) > Math.max(LAT_REST * 0.5, this.pace * 0.15) * dt ? Math.sign(v) : 0;
    if (sv !== 0 && sv === this.slide) this.held = 0;
    else if (sv !== 0) {
      if (this.slide !== 0 && this.held < HOLD) v = 0;
      else { this.slide = sv; this.held = 0; }
    }
    lat += v;

    // The hard rule: no part of the crew inside a footprint. Where the easing lagged, move to the nearest lane that is clear.
    this.parts = crewParts(this.pl, this.pa, riders, this.parts);
    let { lane: best, move: bestMove } = this.hardLane(lat, c, fx, fy, rx, ry, obs);
    if (bestMove > SNAP) {
      // The shape changing under the lane is what forces a snap: hold the old shape this frame if that is gentler.
      const keepPl = this.pl.slice(), keepPa = this.pa.slice();
      for (let i = 0; i < n; i++) { this.pl[i] = oldPl[i]; this.pa[i] = oldPa[i]; }
      this.parts = crewParts(this.pl, this.pa, riders, this.parts);
      const held = this.hardLane(lat, c, fx, fy, rx, ry, obs);
      if (held.move < bestMove) { best = held.lane; bestMove = held.move; }
      else { for (let i = 0; i < n; i++) { this.pl[i] = keepPl[i]; this.pa[i] = keepPa[i]; } this.parts = crewParts(this.pl, this.pa, riders, this.parts); }
    }
    lat = best;
    this.lat = lat;

    const af = Math.min(...this.pa.slice(0, n)) - SLED_BACK;
    out.pullers.length = n;
    for (let i = 0; i < n; i++) {
      const p = out.pullers[i] ?? (out.pullers[i] = { x: 0, y: 0 }), l = lat + this.pl[i], a = this.pa[i];
      p.x = c.x + fx * a + rx * l; p.y = c.y + fy * a + ry * l;
    }
    out.front.x = c.x + fx * af + rx * lat; out.front.y = c.y + fy * af + ry * lat;
    const at = af - sledTiles(riders);
    out.tail.x = c.x + fx * at + rx * lat; out.tail.y = c.y + fy * at + ry * lat;
    return out;
  }

  /** The nearest lane to `lat` that keeps the crew clear: the sled's body too, then only its centre line, then only the pullers and ropes (the first that needs no snap). */
  private hardLane(lat: number, c: Pt, fx: number, fy: number, rx: number, ry: number, obs: readonly Obstacle[]) {
    // Ropes and pullers are hard rules; the sled's body is too unless that would snap the crew sideways
    // (wedged in a thicket the sled is wider than).
    let lane = lat, move = Infinity;
    for (const br of [SLED_HALF, SLED_THIN, -1]) {
      const x = this.clearLane(lat, c, fx, fy, rx, ry, obs, br);
      if (x === null) continue;
      if (Math.abs(x - lat) < move - 1e-9) { lane = x; move = Math.abs(x - lat); }
      if (move <= SNAP) break;
    }
    // Hemmed in on every side: keep the lane rather than jump to the far side of what is in the way.
    return { lane, move: move === Infinity ? 0 : move };
  }

  /**
   * The nearest lane to `lat` where every part of the crew is outside every (hard) footprint, or null with none
   * within HARD_MAX of the party (Todd 2026-12-27: beside a big landmark the crew was thrown right round it).
   */
  private clearLane(lat: number, c: Pt, fx: number, fy: number, rx: number, ry: number, obs: readonly Obstacle[], bodyR: number): number | null {
    let m = 0;
    for (const q of obs) {
      if (q.soft) continue;
      const dx = q.x - c.x, dy = q.y - c.y, aq = dx * fx + dy * fy, cq = dx * rx + dy * ry;
      for (const p of this.parts) {
        if (p.body && bodyR < 0) continue;
        const rel = aq - p.a, cl = q.r + (p.body ? Math.min(p.r, bodyR) : p.r);
        if (Math.abs(rel) >= cl || m >= lo.length) continue;
        const hw = Math.sqrt(cl * cl - rel * rel) + 1e-3, l = cq - p.l - hw, h = cq - p.l + hw;
        if (l > HARD_MAX || h < -HARD_MAX) continue;
        lo[m] = l; hi[m] = h; m++;
      }
    }
    // Sort and merge the blocked lanes, then step out of the one the lane is in.
    for (let j = 1; j < m; j++) {
      const l = lo[j], h = hi[j]; let k = j - 1;
      while (k >= 0 && lo[k] > l) { lo[k + 1] = lo[k]; hi[k + 1] = hi[k]; k--; }
      lo[k + 1] = l; hi[k + 1] = h;
    }
    let mm = 0;
    for (let j = 0; j < m; j++) {
      if (mm && lo[j] <= hi[mm - 1]) { if (hi[j] > hi[mm - 1]) hi[mm - 1] = hi[j]; }
      else { lo[mm] = lo[j]; hi[mm] = hi[j]; mm++; }
    }
    for (let j = 0; j < mm; j++) if (lat > lo[j] && lat < hi[j]) {
      const L = lo[j] >= -HARD_MAX, R = hi[j] <= HARD_MAX;
      if (!L && !R) return null;
      return L && (!R || lat - lo[j] <= hi[j] - lat) ? lo[j] : hi[j];
    }
    return lat;
  }
}

/** Shortest distance from point p to the segment a-b. */
export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

/** Footprints a pose's ropes (each puller's hand to the sled's front) or sled (front to tail) cross; for tests and tools. */
export function crossings(pose: HaulPose, obs: readonly Obstacle[]): { rope: number; sled: number; feet: number } {
  let rope = 0, sled = 0, feet = 0;
  for (const q of obs) {
    if (q.soft) continue;
    for (const p of pose.pullers) {
      if (distToSegment(q, p, pose.front) < q.r) rope++;
      if (Math.hypot(p.x - q.x, p.y - q.y) < q.r + HERO_R - 1e-6) feet++;
    }
    if (distToSegment(q, pose.front, pose.tail) < q.r) sled++;
  }
  return { rope, sled, feet };
}
