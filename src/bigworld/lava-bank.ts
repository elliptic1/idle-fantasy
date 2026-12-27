// The heroes keep to the party's side of a lava bank (Todd 2026-12-27: "My party is walking right on top
// of the lava ... they should definitely have to walk around the lava"). The walk's own line always went
// round lava, but the four heroes spread up to two tiles either side of it. Not a job for sidestep.ts: a
// bank is no trunk to step round, and a hero sent round it could come out on the far side. Instead each
// hero is drawn in toward the party's point, which is never on lava: first along the way the party walks,
// then out toward the hero's own spot, as far as the ground goes. Beside a bank the party so falls into
// file. Purely visual: the party's travel point, speed and arrival never change. Pure: no DOM.
import type { Pt } from './sidestep';

/** Ground kept between a hero's feet and the lava where there is room (tiles). */
export const BANK_GAP = 0.3;
/** Fastest a hero is drawn in or let out again (tiles/s); the bank itself is a hard stop. */
export const BANK_SPEED = 4;
/** The pull-in starts for lava this far ahead on the walk (tiles), so it is done by the time it matters. */
export const BANK_AHEAD = 0.7;
/** Sampling step along a line (tiles). */
const STEP = 0.06;

type Lava = (x: number, y: number) => boolean;

/** How far (0..1) from a toward b the ground goes, stopping `gap` tiles short of lava. */
function reach(ax: number, ay: number, bx: number, by: number, gap: number, lava: Lava) {
  const len = Math.hypot(bx - ax, by - ay), n = Math.ceil((len + gap) / STEP);
  if (len < 1e-6) return 1;
  const ux = (bx - ax) / len, uy = (by - ay) / len;
  for (let k = 1; k <= n; k++) {
    const s = Math.min(k * STEP, len + gap);
    if (lava(ax + ux * s, ay + uy * s)) return Math.max(0, Math.min(1, ((k - 1) * STEP - gap) / len));
  }
  return 1;
}

export class LavaBank {
  /** Each hero's eased pull off its spot (chart tiles); the fifth is the KO sled's front. */
  private readonly pull: Pt[] = [0, 1, 2, 3, 4].map(() => ({ x: 0, y: 0 }));

  /**
   * Move `feet` (in place) off the lava, for a party at (px, py) walking along the unit vector (fx, fy).
   * `near`: whether any lava lies within the heroes' reach (nothing to look up otherwise).
   */
  hold(feet: readonly Pt[], px: number, py: number, fx: number, fy: number, dt: number, near: boolean, lava: Lava) {
    const on = near && !lava(px, py);   // (standing on it, an old save: left to the rescue)
    for (let i = 0; i < feet.length; i++) {
      const q = feet[i], c = this.pull[i];
      let ax = px, ay = py, gx = 0, gy = 0;
      if (on) {
        const fwd = (q.x - px) * fx + (q.y - py) * fy, a = fwd * reach(px, py, px + fx * fwd, py + fy * fwd, BANK_GAP, lava);
        ax = px + fx * a; ay = py + fy * a;
        let k = reach(ax, ay, q.x, q.y, BANK_GAP, lava);
        for (const s of [BANK_AHEAD / 2, BANK_AHEAD]) {
          const ox = fx * s, oy = fy * s;
          if (lava(ax + ox, ay + oy)) break;   // the party turns before there
          k = Math.min(k, reach(ax + ox, ay + oy, q.x + ox, q.y + oy, BANK_GAP, lava));
        }
        gx = (ax - q.x) * (1 - k); gy = (ay - q.y) * (1 - k);
      }
      const dx = gx - c.x, dy = gy - c.y, d = Math.hypot(dx, dy), m = d > BANK_SPEED * dt ? BANK_SPEED * dt / d : 1;
      c.x += dx * m; c.y += dy * m;
      if (on) {
        // Never on the lava, however quickly it came up.
        const x = q.x + c.x, y = q.y + c.y, k = reach(ax, ay, x, y, 0, lava);
        if (k < 1) { c.x = ax + (x - ax) * k - q.x; c.y = ay + (y - ay) * k - q.y; }
      }
      q.x += c.x; q.y += c.y;
    }
  }
}
