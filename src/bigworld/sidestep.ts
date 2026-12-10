// Heroes walk around tree trunks and rocks (Todd: "They keep walking right through the trees ... It
// would be cool if all four of them were independently walking around the trees."). Purely visual:
// the party's travel point, speed and arrival never change. Each hero keeps a small offset (chart
// tiles) from its formation spot; every frame it looks a little ahead along the way the party walks,
// and if a trunk is coming up in its lane it eases to whichever side of it it is already on, then
// drifts back into formation once past. A hard push-out keeps feet outside every footprint, a gentle
// spacing keeps heroes off each other, and the offset is clamped so nobody wanders off.
// Cheap: four heroes x the dozen-or-so footprints near the party, a few vector ops each, no allocation.

/** A solid footprint on the ground: centre and radius (chart tiles). */
export interface Obstacle { x: number; y: number; r: number }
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
/** Fastest sideways slide (tiles/s): about a walking pace, so a dodge reads as a step, not a snap. */
export const LAT_SPEED = 2.4;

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

  /** Back into formation at once (a jump, a boat, a new map). */
  reset() { for (const o of this.off) { o.x = 0; o.y = 0; } }

  // Scratch for the blocked lanes across the walk (no allocation per frame).
  private readonly lo = new Float64Array(64);
  private readonly hi = new Float64Array(64);

  step(base: readonly Pt[], fx: number, fy: number, rx: number, ry: number, obs: readonly Obstacle[], dt: number, out: Pt[]): Pt[] {
    const n = base.length, e = Math.min(1, dt * 3.2), back = Math.min(1, dt * 1.4), vmax = LAT_SPEED * dt;
    const lo = this.lo, hi = this.hi;
    for (let i = 0; i < n; i++) {
      const b = base[i], o = this.off[i];
      // Where the hero is now, relative to its own formation spot: across the walk and along it.
      let lat = o.x * rx + o.y * ry;
      const fwd = o.x * fx + o.y * fy;
      // Every footprint in the stretch just ahead blocks a band of lanes across the walk.
      let m = 0;
      for (const q of obs) {
        if (m >= lo.length) break;
        const dx = q.x - b.x, dy = q.y - b.y, clear = q.r + HERO_R + MARGIN;
        const along = dx * fx + dy * fy - fwd, across = dx * rx + dy * ry;
        if (along < -(q.r + HERO_R) || along > LOOK + clear) continue;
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
      } else {
        const L = lo[inBand] - 1e-3, R = hi[inBand] + 1e-3, s = this.side[i];
        const cost = (c: number, side: number) => Math.abs(c - lat) + 0.5 * Math.abs(c) + (side === s ? 0 : 0.12) + (Math.abs(c) > MAX_OFF ? 4 * (Math.abs(c) - MAX_OFF) : 0);
        const cl = cost(L, -1), cr = cost(R, 1);
        target = cl <= cr ? L : R;
        this.side[i] = cl <= cr ? -1 : 1;
      }
      target = Math.max(-HARD_MAX, Math.min(HARD_MAX, target));
      // Ease toward it (quicker into a dodge than back into formation), never faster than a sidestep.
      const k = Math.abs(target) > Math.abs(lat) || inBand >= 0 ? e : back;
      lat += Math.max(-vmax, Math.min(vmax, (target - lat) * k));
      const f2 = fwd * (1 - back);
      o.x = rx * lat + fx * f2; o.y = ry * lat + fy * f2;
      out[i] = out[i] ?? { x: 0, y: 0 };
      out[i].x = b.x + o.x; out[i].y = b.y + o.y;
    }
    // Spacing between heroes, then the hard rule: feet never inside a footprint.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = out[i], c = out[j], dx = a.x - c.x, dy = a.y - c.y, d = Math.hypot(dx, dy);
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
  return obs.some(q => Math.hypot(p.x - q.x, p.y - q.y) < q.r + HERO_R - slack);
}
