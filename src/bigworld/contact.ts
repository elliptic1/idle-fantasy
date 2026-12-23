// Enemies are solid (Todd: "They are allowed to run around enemies to dodge them, but they aren't
// allowed to run straight through them. If they touch, they fight.").
//
// Each foe on the map has a body: a circle on the ground under its sprite, laid out the way the map
// draws a group (world.ts: members across the picture by `side`, the back row a little further on).
// The heroes steer round the bodies of a group the party passes up (sidestep.ts, as soft obstacles:
// the same gentle lean and hysteresis as round trunks, but no hard push-out, so a dodge that does not
// make it really touches). Any hero's feet overlapping a body starts that fight at once.
// Pure functions in chart tiles, so the rule is easy to test (tests/contact.test.ts).

import type { Obstacle, Pt } from './sidestep';
import { HERO_R } from './sidestep';

/** A group member's place in its map cluster (world.ts MemberSpec) and its sprite size (1..3); `bulk`: foe-group.ts bulkOf. */
export interface BodySpec { side: number; fwd: number; size: number; bulk?: number }

/** Body radius (tiles) by sprite size: small beasts, the Great ones, the bosses. */
export function bodyRadius(size: number) { return size >= 3 ? 0.8 : size === 2 ? 0.55 : 0.34; }

/** Tiles across the picture per unit of a member's `side` (world.ts draws it 16 sprite px at 18 px a tile). */
export const SIDE_TILES = 16 / 18;
/** Tiles further on per unit of a member's `fwd` behind the front row (world.ts depth offset 0.8). */
export const FWD_TILES = 0.8;

/**
 * The bodies of a foe standing at chart (cx, cy): one per group member (or the lone foe), laid out
 * along the camera's forward (fx, fy) and right (rx, ry) as the map draws them. Pushed onto `out`.
 */
export function foeBodies(cx: number, cy: number, fx: number, fy: number, rx: number, ry: number,
  members: readonly BodySpec[], out: Obstacle[] = []): Obstacle[] {
  const fwd0 = members.length ? members[0].fwd : 0;
  for (const m of members) {
    const a = m.side * SIDE_TILES, b = (m.fwd - fwd0) * FWD_TILES;
    out.push({ x: cx + rx * a + fx * b, y: cy + ry * a + fy * b, r: bodyRadius(m.size) * (m.bulk ?? 1), soft: true });
  }
  return out;
}

/** Whether any of the heroes' feet (radius HERO_R) overlap any body. */
export function touching(feet: readonly Pt[], bodies: readonly Obstacle[]) {
  for (const p of feet) for (const q of bodies) if (Math.hypot(p.x - q.x, p.y - q.y) < q.r + HERO_R) return true;
  return false;
}
