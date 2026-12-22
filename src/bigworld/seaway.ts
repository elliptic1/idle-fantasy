// The ship steers round what stands or swims in the water (Todd 2026-12-21: "let's not sail directly over
// landmarks and enemies. Go around them."). world.ts lists the hazards near the ship; this picks the
// heading: the one nearest the wanted course that keeps the hull clear of all of them, one side chosen
// once per hazard so the ship never weaves. Pure: no DOM (tests/seaway.test.ts).
import { angle, RADIUS, tangent, turn, walk, type V3 } from './sphere';

/** A circle on the water the ship's centre keeps out of (tiles, the hull's own room included). */
export interface Hazard { p: V3; r: number }

/** The hull as drawn: room (tiles) between the ship's centre and the edge of what it passes. */
export const HULL = 3.2;
/** How far ahead (tiles) the ship starts to go round. */
export const LOOKOUT = 14;
/** Seconds of going round without getting past (a ring of hazards, a bay): then straight on, so a voyage always gets in. */
export const GIVE_UP = 25;
const STEP = 0.06, MOST = 2.2, SWITCH = 0.7;

const away = (p: V3, q: V3): V3 => [(q[0] - p[0]) * RADIUS, (q[1] - p[1]) * RADIUS, (q[2] - p[2]) * RADIUS];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

export class Seaway {
  /** Side being passed on (sign of the turn), 0 with nothing near. */
  private side = 0;
  private t = 0;

  reset() { this.side = 0; this.t = 0; }

  /** Heading to sail from p, wanting f (to a point `reach` tiles off), clear of the hazards and of `dry` ground. */
  course(p: V3, f: V3, hazards: readonly Hazard[], dry: (q: V3) => boolean, dt: number, reach = Infinity): V3 {
    const near = hazards.filter(h => tiles(p, h.p) < h.r + LOOKOUT);
    if (!near.length) { this.reset(); return f; }
    const clear = (g: V3) => near.every(h => {
      const v = away(p, h.p), d = tiles(p, h.p), on = dot(g, v);
      if (on <= 0) return true;                 // astern or abeam
      if (d < h.r) return false;                // inside its room: only outward
      return on - h.r > reach || Math.sqrt(Math.max(0, d * d - on * on)) >= h.r;
    });
    if (clear(f)) { this.t = 0; return f; }
    this.t += dt;
    if (this.t > GIVE_UP) return f;
    let best: V3 | null = null, cost = Infinity, side = 0;
    for (const s of [1, -1]) for (let a = STEP; a <= MOST; a += STEP) {
      const c = a + (this.side && s !== this.side ? SWITCH : 0);
      if (c >= cost) break;
      const g = tangent(p, turn(p, f, a * s));
      if (!clear(g) || dry(walk(p, g, 1).p) || dry(walk(p, g, 3).p)) continue;
      best = g; cost = c; side = s;
      break;
    }
    if (!best) return f;
    this.side = side;
    return best;
  }
}
