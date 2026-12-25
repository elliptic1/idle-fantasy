import { jobOf } from '../jobs/data';
import { bulkOf } from '../foe-group';
import { drop, type Cam } from '../bigworld/view3d';
import type { LightKind, LitPoint } from '../lights';

export type Body = 'hero' | 'tree' | 'rock' | 'beast' | 'winged' | 'box';
export interface Rig {
  body: Body;
  height: number;
  width?: number;
  job?: number;
  yaw?: number;
  stride?: number;
  swing?: number;
  /** The light burning in its hand: a real lamp shines there, so nothing solid may stand on the spot. */
  lit?: LightKind;
}
export interface Actor {
  x: number;
  y: number;
  k: number;
  d?: number;
  rig?: Rig;
  party?: boolean;
}
export type Shape = 'gable' | 'hip' | 'oval' | 'box' | 'cone' | 'round';
export type Part = (
  shape: Shape,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  depth: number,
  tilt?: number,
) => void;

// Camera space in tiles, with forward along -Z. Invert the sprite's actual feet,
// including elevation, curvature, formation offsets and the chase camera lens shift.
export function anchor(c: Cam, a: Actor) {
  const d = a.d ?? c.dp,
    unit = d / c.f;
  return { x: (a.x - 90) * unit, y: c.h - (a.y - c.hy) * unit, z: -d, scale: a.k * unit };
}
export function surface(c: Cam, d: number, relative: number) {
  return relative * c.vz - drop(c, d);
}

/** `cast`: the height it casts shadows from, where its carrier's size is known (same space; else y). */
export interface Spot { x: number; y: number; z: number; cast?: number }
/**
 * How high above its carrier's feet a light casts shadows from, in carrier heights, at the least. A lantern
 * hangs at the knee and a staff's head at the brow: from there every hero beside it threw a shadow that ran
 * on to the edge of the light, a dozen dark wedges turning round the party as it walked, bright slivers
 * between them (Todd 2026-12-25). From over their heads (clear of the tallest hat, 1.16) each body's shadow
 * is short and lies at its own feet.
 */
export const LAMP_CAST = 1.6;
export const castFrom = (s: Spot) => Math.max(s.y, s.cast ?? s.y);
/** Where a lantern or staff light really is (tiles, camera space): in its carrier's upright plane. */
export function lampSpot(c: Cam, l: LitPoint): Spot {
  // No depth noted (a fight's stage): where level ground meets the carrier's feet row.
  const d = l.d ?? (l.foot !== undefined && l.foot > c.hy + 1 ? Math.max(1.5, Math.min(c.dp + 4, (c.f * c.h) / (l.foot - c.hy))) : c.dp);
  const p = anchor(c, { x: l.x, y: l.y, d, k: 1 });
  const y = l.d === undefined ? Math.max(0.4, p.y) : p.y;
  return { x: p.x, y, z: p.z + (l.out ?? 0), cast: l.foot === undefined || !l.tall ? undefined : anchor(c, { x: l.x, y: l.foot, d, k: 1 }).y + LAMP_CAST * l.tall };
}
/** The same on a flat scene (a fight's stage): 18 px a tile, `m` the stage's own transform on screen. */
export function stageLamp(m: { a: number; d: number; e: number; f: number }, l: LitPoint): Spot {
  const x = (l.x - m.e) / m.a, y = (l.y - m.f) / m.d, foot = l.foot === undefined ? 225 : (l.foot - m.f) / m.d;
  return { x: (x - 90) / 18, y: Math.max(0.2, (foot - y) / 18), z: (foot - 160) / 18 + (l.out ?? 0), cast: l.tall ? LAMP_CAST * l.tall : undefined };
}
/**
 * How far toward the camera from its carrier's middle a hand holds its light (a share of the carrier's
 * height): the lantern in the left hand, the staff in the right, turned with the body (0 = walking away).
 */
export function handOut(kind: LightKind, yaw = 0) {
  const x = kind === 'lantern' ? -0.32 : 0.36, z = -0.1;
  return z * Math.cos(yaw) - x * Math.sin(yaw);
}
/**
 * How wide a tree or rock may be for the lamps near it (tiles). A light inside a crown is walled in on
 * every side, and its shadow became a dark circle over everything (Todd 2026-12-24). It narrows as a
 * light comes up to its trunk, so it never hides more than about 60 degrees round the light.
 */
export function clearOfLamps(width: number, x: number, z: number, lamps: Spot[]) {
  for (const l of lamps) width = Math.min(width, Math.hypot(l.x - x, l.z - z));
  return width;
}

// All dimensions are fractions of the art height. The artist's facing is
// independent of the billboard plane. Each limb retains a finite cross section.
export function articulate(r: Rig, add: Part) {
  const aspect = (r.width ?? r.height * 0.65) / r.height;
  const step = r.stride ?? 0;
  if (r.body === 'tree') {
    const trunk = Math.min(0.12, aspect * 0.3);
    add('round', 0, 0.26, 0, trunk, 0.52, trunk);
    add('oval', 0, 0.71, 0, aspect * 0.88, 0.58, aspect * 0.83);
    for (const side of [-1, 1])
      add('oval', side * aspect * 0.24, 0.56, side * 0.05, aspect * 0.54, 0.37, aspect * 0.6);
  } else if (r.body === 'rock' || r.body === 'box') {
    add(r.body === 'rock' ? 'oval' : 'box', 0, 0.46, 0, aspect, 1, aspect * 0.86);
  } else if (r.body === 'beast' || r.body === 'winged') {
    add('oval', 0, 0.47, 0, aspect * 0.76, 0.6, 0.84);
    add('oval', 0, 0.72, -0.38, 0.52, 0.54, 0.48);
    add('oval', 0, 0.48, 0.49, 0.14, 0.16, 0.54);
    for (const s of [-1, 1]) {
      for (const f of [-1, 1]) add('round', s * 0.19, 0.19, f * 0.27 + s * f * step * 0.07, 0.15, 0.4, 0.16);
      if (r.body === 'winged') add('oval', s * 0.54, 0.71 + step * 0.12, 0, 0.83, 0.16, 0.52);
    }
  } else {
    const j = jobOf(r.job ?? 0),
      robe = j.armorClass === 'robe';
    add('oval', 0, 0.745, 0, 0.55, 0.49, 0.48);
    add(robe ? 'cone' : 'round', 0, 0.39, 0, 0.46, 0.43, 0.36);
    if (robe) add('cone', 0, 0.96, 0, 0.6, 0.4, 0.56);
    if (j.armorClass === 'heavy') add('oval', 0, 0.45, 0.17, 0.48, 0.6, 0.16);
    for (const s of [-1, 1]) {
      add('round', s * 0.115, 0.14, s * step * 0.08, 0.17, 0.28, 0.18, -s * step * 0.46);
      add('oval', s * 0.115, 0.055, s * step * 0.14 - 0.03, 0.19, 0.12, 0.23);
      add('round', s * 0.24, 0.43, -s * step * 0.08, 0.14, 0.3, 0.16, s * step * 0.35);
    }
    // A hand with a lantern has no room for the shield: it rides on the back (art.ts).
    if (j.armor === 'shield') {
      if (r.lit === 'lantern') add('oval', 0, 0.42, 0.2, 0.36, 0.42, 0.11);
      else add('oval', -0.32, 0.42, -0.09, 0.11, 0.42, 0.36);
    }
    const staff = j.weapon === 'staff',
      long = staff || j.weapon === 'spear';
    const length = long ? 0.89 : j.weapon === 'dagger' ? 0.28 : 0.51;
    const angle = 0.2 + (r.swing ?? 0) * 1.5,
      reach = long ? 0.14 : length * 0.4;
    add(
      'box',
      0.33,
      0.34 + reach * Math.cos(angle),
      -reach * Math.sin(angle) - step * 0.08,
      long ? 0.054 : 0.092,
      length,
      0.055,
      -angle,
    );
    if (staff && !r.lit)
      add('oval', 0.33, 0.34 + 0.59 * Math.cos(angle), -0.59 * Math.sin(angle) - step * 0.08, 0.14, 0.14, 0.14);
  }
}

export function monsterRig(look: { archetype: number; size: number; body?: string; special?: string; sapling?: boolean }, clock: number): Rig {
  const a = look.archetype, bulk = bulkOf(look);
  const body = [5, 12, 15].includes(a)
    ? 'winged'
    : a === 10
      ? 'tree'
      : [0, 2, 4, 11].includes(a)
        ? 'rock'
        : a === 8 || a === 9
          ? 'hero'
          : 'beast';
  return { body, height: (16 + look.size * 10) * bulk, width: (18 + look.size * 10) * bulk, stride: Math.sin(clock * 6) };
}
