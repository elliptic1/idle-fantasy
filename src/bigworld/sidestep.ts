// Heroes walk around tree trunks and rocks (Todd: "They keep walking right through the trees ... It
// would be cool if all four of them were independently walking around the trees."). Purely visual:
// the party's travel point, speed and arrival never change. Each hero keeps a small offset (chart
// tiles) from its formation spot; every frame it looks a little ahead along the way the party walks,
// and if a trunk is coming up in its lane it eases to whichever side of it it is already on, then
// drifts back into formation once past. A hard push-out keeps feet outside every footprint, a gentle
// spacing keeps heroes off each other, and the offset is clamped so nobody wanders off.
// Cheap: four heroes x the dozen-or-so footprints near the party, a few vector ops each, no allocation.

/** A solid footprint on the ground: centre and radius (chart tiles). */
export interface Obstacle {
  x: number; y: number; r: number;
  /** A foe's body (contact.ts): steered round like the rest, but never pushed out of: touching it is a fight. */
  soft?: boolean;
}
export interface Pt { x: number; y: number }

/** A hero's feet (radius, tiles): how close the feet centre may come to a footprint's edge. */
export const HERO_R = 0.2;
/** Extra room kept when stepping round on purpose (the hard push-out allows exactly HERO_R). */
export const MARGIN = 0.1;
/** How far ahead (tiles along the walk) a hero starts to step aside. */
export const LOOK = 1.5;
/** The furthest a hero aims from its formation spot (tiles); the push-out may go a little past. */
export const MAX_OFF = 1.1;
/** Hard cap on the offset (tiles), even while squeezed between trunks. */
export const HARD_MAX = 1.6;
/** Heroes keep at least this far apart (feet, tiles) while stepping round. */
export const HERO_SEP = 0.34;
/** Fastest sideways slide (tiles/s), whatever the pace. */
export const LAT_SPEED = 2.4;
/**
 * Todd: "they seem to be turning all the time back and forth in different directions." The heroes are
 * drawn from behind, facing the way the party walks; a hero sliding sideways almost as fast as it walks
 * forward, and switching sides every few steps, reads as the hero turning left, right, left. So the
 * weave stays a gentle lean off the party's heading: sideways at most LEAN x the walking pace (about
 * 22 degrees off the heading), and a slide only goes the other way after HOLD seconds without sliding
 * (it carries straight on for that moment instead). Standing still, a hero may only settle slowly.
 */
export const LEAN = 0.4;
/** Drifting back into formation leans even less (x the walking pace): it reads as walking straight on. */
export const LEAN_BACK = 0.2;
/** Seconds of open way ahead before a hero drifts back into formation (it keeps its lane meanwhile). */
export const SETTLE = 1.2;
/** Two heroes closer than this across the walk (and LANE_LEN along it) share a lane: seen from behind,
 *  the front one hides the other, so neither holds a dodge lane there. */
export const LANE_W = 0.5;
export const LANE_LEN = 2;
/** Least sideways gap kept between two heroes within LANE_LEN of each other along the walk. */
export const LANE_GAP = 0.3;
/** Seconds without sliding before a hero may slide the other way. */
export const HOLD = 0.9;
/** Sideways settling speed with the party standing still (tiles/s). */
export const LAT_REST = 0.3;
/**
 * Solid footprint radius (tiles) of a treasure chest, closed or opened: art.chest() draws its body 20
 * sprite px wide, at 0.9 x the projection scale (s.k = px / 18), so about 1 tile across.
 */
export const CHEST_R = 0.45;

/**
 * Solid footprint radius (tiles, at the feet) of a prop as drawn. Big trees: the trunk with its root
 * flare (trees.ts draws a trunk about TREE_H * 0.075 px wide, its roots flaring to 1.3x that each
 * side at the very ground; the solid foot is taken at 1.3x the trunk's half width; 1 sprite px is
 * PROP_K / PX_REF tiles). Saplings: a thin stem. Rocks: the boulder. Reeds and grass are not solid.
 */
export function footprint(kind: 'tree' | 'palm' | 'sapling' | 'rock' | 'peak' | 'soft', size = 0): number {
  const PX = 1.25 / 18;   // tiles per sprite pixel (PROP_K / PX_REF in world.ts)
  const TREE_H = [0, 36, 66, 100];
  switch (kind) {
    case 'tree': case 'palm': {
      if (size <= 0) return 0.1;
      const h = TREE_H[Math.min(3, size)] * 1.1;
      const tw = Math.max(2, h * (kind === 'palm' ? 0.05 : 0.075));
      return Math.max(0.12, tw * 0.65 * PX);
    }
    case 'sapling': return 0.1;
    case 'rock': return 0.34;
    case 'peak': return 0.55;
    default: return 0;
  }
}

/**
 * Per-hero obstacle avoidance as visual offsets. Feed it the formation spots as chart positions each
 * frame (`base`), the party's forward and right unit vectors in chart space, and the footprints near
 * the party; it writes where each hero actually stands into `out`.
 */
export class Sidestep {
  /** Each hero's current offset from its formation spot (chart tiles). */
  readonly off: Pt[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
  /** The side (-1 left / 1 right of the walk) each hero last chose, so it doesn't flip mid-pass. */
  private readonly side = [-1, -1, 1, 1];

  /** Which way each hero's sideways slide last went (-1 / 0 / 1 across the walk), and for how long. */
  readonly slide = [0, 0, 0, 0];
  private readonly held = [9, 9, 9, 9];
  private readonly open = [9, 9, 9, 9];
  /** The party's walking pace (tiles/s), from how fast the formation spots move along the walk. */
  pace = 0;
  private readonly prev: Pt[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
  private primed = false;

  /** Back into formation at once (a jump, a boat, a new map). */
  reset() {
    for (const o of this.off) { o.x = 0; o.y = 0; }
    this.slide.fill(0); this.held.fill(9); this.open.fill(9); this.pace = 0; this.primed = false;
  }

  // Scratch for the blocked lanes across the walk (no allocation per frame).
  private readonly lo = new Float64Array(64);
  private readonly hi = new Float64Array(64);

  step(base: readonly Pt[], fx: number, fy: number, rx: number, ry: number, obs: readonly Obstacle[], dt: number, out: Pt[]): Pt[] {
    const n = base.length, e = Math.min(1, dt * 3.2), back = Math.min(1, dt * 1.4);
    const lo = this.lo, hi = this.hi;
    // The walking pace, from the formation spots' motion along the walk (a jump reads as a stop).
    if (dt > 0) {
      let v = 0;
      if (this.primed) for (let i = 0; i < n; i++) v += ((base[i].x - this.prev[i].x) * fx + (base[i].y - this.prev[i].y) * fy) / dt;
      v = this.primed ? v / n : 0;
      if (!(v >= 0 && v < 8)) v = 0;
      this.pace += (v - this.pace) * Math.min(1, dt * 8);
      for (let i = 0; i < n; i++) { this.prev[i] = this.prev[i] ?? { x: 0, y: 0 }; this.prev[i].x = base[i].x; this.prev[i].y = base[i].y; }
      this.primed = true;
    }
    const vmax = Math.min(LAT_SPEED, Math.max(LAT_REST, this.pace * LEAN)) * dt;
    const vback = Math.min(vmax, Math.max(LAT_REST, this.pace * LEAN_BACK) * dt);
    // A slide that shows (a lean past about 8 degrees off the heading); slower drift doesn't count.
    const shows = Math.max(LAT_REST * 0.5, this.pace * 0.15) * dt;
    for (let i = 0; i < n; i++) {
      const b = base[i], o = this.off[i];
      // Sharing a lane with another hero (one behind the other)? Then don't hold this one off formation.
      let shared = false, apart = 0;
      for (let j = 0; j < n; j++) {
        if (j === i || !base[j]) continue;
        const ox = b.x + o.x - base[j].x - this.off[j].x, oy = b.y + o.y - base[j].y - this.off[j].y;
        const dl = ox * rx + oy * ry;
        if (Math.abs(dl) < LANE_W && Math.abs(ox * fx + oy * fy) < LANE_LEN) {
          shared = true;
          // Each eases half the way to a lane apart (the lower index breaks a dead tie).
          const s = Math.abs(dl) > 1e-3 ? Math.sign(dl) : i < j ? -1 : 1;
          const need = s * (LANE_W - Math.abs(dl)) * 0.55;
          if (Math.abs(need) > Math.abs(apart)) apart = need;
        }
      }
      // Where the hero is now, relative to its own formation spot: across the walk and along it.
      let lat = o.x * rx + o.y * ry;
      const fwd = o.x * fx + o.y * fy;
      // Every footprint in the stretch just ahead blocks a band of lanes across the walk.
      let m = 0;
      for (const q of obs) {
        if (m >= lo.length) break;
        const dx = q.x - b.x, dy = q.y - b.y, clear = q.r + HERO_R + MARGIN;
        const along = dx * fx + dy * fy - fwd, across = dx * rx + dy * ry;
        // A wide base (a landmark) needs a longer run-up to step round at a gentle lean (LEAN).
        if (along < -(q.r + HERO_R) || along > LOOK + clear + Math.max(0, q.r - 0.4) / LEAN) continue;
        // Insertion by the band's left edge.
        let k = m++;
        while (k > 0 && lo[k - 1] > across - clear) { lo[k] = lo[k - 1]; hi[k] = hi[k - 1]; k--; }
        lo[k] = across - clear; hi[k] = across + clear;
      }
      // Merge overlapping bands.
      let mm = 0;
      for (let k = 0; k < m; k++) {
        if (mm && lo[k] <= hi[mm - 1]) { if (hi[k] > hi[mm - 1]) hi[mm - 1] = hi[k]; }
        else { lo[mm] = lo[k]; hi[mm] = hi[k]; mm++; }
      }
      // The free gap holding my lane: drift toward home (lane 0) within it, hugging a trunk until
      // past. Inside a band: step out to its nearer edge (keeping the side I chose last while level).
      let target = 0, inBand = -1;
      for (let k = 0; k < mm; k++) if (lat > lo[k] && lat < hi[k]) { inBand = k; break; }
      if (inBand < 0) {
        let gl = -Infinity, gr = Infinity;
        for (let k = 0; k < mm; k++) { if (hi[k] <= lat) gl = hi[k]; else if (lo[k] >= lat && gr === Infinity) gr = lo[k]; }
        target = Math.max(gl, Math.min(gr, 0));
        // Keep the lane while trunks still pass close by (a gap between two trunks is no reason to
        // swing back and out again): drift home only once the way has been open for SETTLE seconds.
        const home = Math.abs(target) < Math.abs(lat) - 1e-6;
        if (mm > 0 && (gl > -Infinity && gl > lat - 0.8 || gr < Infinity && gr < lat + 0.8)) this.open[i] = 0;
        if (home && this.open[i] < SETTLE && !shared) target = lat;
        // One behind another in a lane: step apart, heading home when home lies that way (the
        // formation's lanes are apart), within the free gap.
        if (shared) target = Math.max(gl, Math.min(gr, Math.abs(lat) > 0.05 && Math.sign(-lat) === Math.sign(apart) ? 0 : lat + apart));
      } else {
        this.open[i] = 0;
        const L = lo[inBand] - 1e-3, R = hi[inBand] + 1e-3, s = this.side[i];
        // Prefer the side already chosen, and above all not turning a slide round mid-stride.
        const turnRound = (c: number) => this.slide[i] !== 0 && Math.sign(c - lat) === -this.slide[i] && this.held[i] < 3 * HOLD ? 0.9 : 0;
        const cost = (c: number, side: number) => Math.abs(c - lat) + 0.5 * Math.abs(c) + (side === s ? 0 : 0.25) + turnRound(c) + (Math.abs(c) > MAX_OFF ? 4 * (Math.abs(c) - MAX_OFF) : 0);
        const cl = cost(L, -1), cr = cost(R, 1);
        target = cl <= cr ? L : R;
        this.side[i] = cl <= cr ? -1 : 1;
      }
      target = Math.max(-HARD_MAX, Math.min(HARD_MAX, target));
      // Ease toward it (quicker into a dodge than back into formation), never faster than a sidestep.
      const out_ = Math.abs(target) > Math.abs(lat) || inBand >= 0 || shared, k = out_ ? e : back, cap = out_ ? vmax : vback;
      let v = Math.max(-cap, Math.min(cap, (target - lat) * k));
      // Hysteresis: the other way only after HOLD seconds without sliding; a tiny drift doesn't count.
      this.held[i] += dt; this.open[i] += dt;
      const sv = Math.abs(v) > shows ? Math.sign(v) : 0;
      if (sv !== 0 && sv === this.slide[i]) this.held[i] = 0;
      else if (sv !== 0) {
        if (this.slide[i] !== 0 && this.held[i] < HOLD) v = 0;   // carry straight on a moment first
        else { this.slide[i] = sv; this.held[i] = 0; }
      }
      lat += v;
      const f2 = fwd * (1 - back);
      o.x = rx * lat + fx * f2; o.y = ry * lat + fy * f2;
      out[i] = out[i] ?? { x: 0, y: 0 };
      out[i].x = b.x + o.x; out[i].y = b.y + o.y;
    }
    // Spacing between heroes, then the hard rule: feet never inside a footprint.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = out[i], c = out[j], dx = a.x - c.x, dy = a.y - c.y, d = Math.hypot(dx, dy);
        // One right behind the other (seen from behind, the front one hides the other): ease apart
        // sideways, no faster than a sidestep.
        const dl = dx * rx + dy * ry, da = dx * fx + dy * fy;
        if (pass === 0 && Math.abs(dl) < LANE_GAP && Math.abs(da) < LANE_LEN) {
          const s = Math.abs(dl) > 1e-3 ? Math.sign(dl) : -1, push = Math.min(vmax * 0.5, (LANE_GAP - Math.abs(dl)) / 2) * s;
          a.x += rx * push; a.y += ry * push; c.x -= rx * push; c.y -= ry * push;
        }
        if (d >= HERO_SEP) continue;
        const ux = d > 1e-4 ? dx / d : -rx, uy = d > 1e-4 ? dy / d : -ry, push = (HERO_SEP - d) / 2;
        a.x += ux * push; a.y += uy * push; c.x -= ux * push; c.y -= uy * push;
      }
      for (let i = 0; i < n; i++) free(out[i], obs, rx, ry, this.side[i], base[i]);
    }
    for (let i = 0; i < n; i++) { this.off[i].x = out[i].x - base[i].x; this.off[i].y = out[i].y - base[i].y; }
    return out;
  }
}

/**
 * Move a point to the nearest spot outside every footprint, staying within HARD_MAX of its formation
 * spot `home` where it can. Usually one radial push does it; trunks that crowd together are settled
 * by trying spots round each footprint's edge.
 */
export function free(p: Pt, obs: readonly Obstacle[], rx: number, ry: number, side: number, home: Pt) {
  pushOut(p, obs, rx, ry, side);
  const far = Math.hypot(p.x - home.x, p.y - home.y) > HARD_MAX;
  if (!far && !inside(p, obs)) return;
  let bx = p.x, by = p.y, bd = Infinity;
  for (const q of obs) {
    if (q.soft) continue;
    const rr = q.r + HERO_R + 2e-3;
    if (Math.hypot(p.x - q.x, p.y - q.y) > rr + HARD_MAX) continue;
    for (let a = 0; a < 16; a++) {
      const x = q.x + Math.cos(a * Math.PI / 8) * rr, y = q.y + Math.sin(a * Math.PI / 8) * rr;
      const c = { x, y };
      if (inside(c, obs)) continue;
      const d = Math.hypot(x - p.x, y - p.y) + (Math.hypot(x - home.x, y - home.y) > HARD_MAX ? 100 : 0);
      if (d < bd) { bd = d; bx = x; by = y; }
    }
  }
  if (bd === Infinity) {
    // Nothing free round the footprints (never in practice): fall back to the formation spot's side.
    if (far) { const d = Math.hypot(p.x - home.x, p.y - home.y); p.x = home.x + (p.x - home.x) / d * HARD_MAX; p.y = home.y + (p.y - home.y) / d * HARD_MAX; }
    return;
  }
  if (far || inside(p, obs)) { p.x = bx; p.y = by; }
}

/**
 * Push a point out of every footprint it stands in. Given the walk's right vector (rx, ry), it slides
 * sideways to the footprint's edge (a trunk ahead never shoves a hero backwards); `side` breaks a dead
 * centre. A few rounds settle trunks that touch.
 */
export function pushOut(p: Pt, obs: readonly Obstacle[], rx: number, ry: number, side: number) {
  for (let it = 0; it < 8; it++) {
    let moved = false;
    for (const q of obs) {
      if (q.soft) continue;
      const need = q.r + HERO_R, dx = p.x - q.x, dy = p.y - q.y;
      if (dx * dx + dy * dy >= need * need) continue;
      const c = dx * rx + dy * ry, a2 = dx * dx + dy * dy - c * c;
      const s = Math.abs(c) > 1e-4 ? Math.sign(c) : side;
      const to = s * Math.sqrt(Math.max(0, need * need - a2)) * (1 + 1e-3) + s * 1e-4;
      p.x += rx * (to - c); p.y += ry * (to - c);
      moved = true;
    }
    if (!moved) return;
  }
}

/** Whether a point stands inside any footprint (feet radius included). */
export function inside(p: Pt, obs: readonly Obstacle[], slack = 0) {
  return obs.some(q => !q.soft && Math.hypot(p.x - q.x, p.y - q.y) < q.r + HERO_R - slack);
}
