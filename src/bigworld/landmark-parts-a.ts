// Six of the land landmarks, built grand (Todd 2026-12-24: "make all the landmarks castles towns bigger and
// better with more interesting details"): the ruined tower, the stone arch, the ancient tree, the forest
// shrine, the crystal spire and the dwarven gate. landmark3d.ts BUILD calls them; everything here is made of
// the same solids and the same seeded randoms (LmB). Each is a scene: one great silhouette, then a choice of
// extras that differs from one landmark to the next (a stair or a turret, a belfry or a beacon, a rope bridge,
// a ring of mushrooms, prayer flags, floating shards, a face of stone over a gate).
//
// Local frame as in landmark3d.ts; the front (door, steps, road) looks along local -y. A piece of the monument
// What stands wholly inside the footprint of something solid below it stands on the ground itself (z0 = 0, its
// foot hidden in it), and a wide thing hung over a solid one gets a solid core up to its top: the near ray march
// (ground3d.ts) walks every hanging part finely from end to end but strides over solid ones, so a tower built of
// hanging storeys costs several times as much to draw as the same tower built of solid ones.
//
// A piece of the monument
// itself goes through `b.core` / `b.coreE` (one common ground level); anything standing apart goes through
// `group`, which puts all its parts on the same ground, or none of them.
import type { LmB } from './landmark3d';
import type { LandmarkSpec } from './landmarks';
import {
  C_BARK, C_DYED, C_CRYSTAL, C_DOOR, C_FIG, C_GLOW, C_GOLD, C_LEAF, C_LIGHT, C_PLASTER, C_ROCK, C_ROOF, C_ROOF2, C_ROOF3, C_SLIT, C_STONE,
  C_STONE_TOP, C_WATER, C_WOOD, CONE, CRENEL, CYL, DOME, FLAT, GABLE, HIP, PYRAMID, RUIN, W_ASHLAR, W_BARK, W_CARVED, W_CRYSTAL, W_GATE,
  W_GLOW, W_GLYPH, W_HOUSE, W_LEAF, W_PLANK, W_ROCK, W_SMOOTH, W_STONE, W_WATER, W_WOOD, type Elem,
} from './structures';

const TAU = Math.PI * 2;

// ---- helpers --------------------------------------------------------------------------------------
/**
 * Stand `parts` (a thing apart from the monument: a mushroom, a lantern, a tent) round local (x, y) within
 * radius r, all on one ground level: they are placed by the same patch of ground, so nothing of it floats or
 * sinks alone. Only on open ground, clear of the monument and of the groups before it; false if there is no room.
 */
export function group(b: LmB, x: number, y: number, r: number, parts: Elem[], steep = 2, gap = 0.4): boolean {
  if (!b.free(x, y, r, gap)) return false;
  const cx = b.px(x, y), cy = b.py(x, y), pr = Math.max(r, 0.75);   // at least one tile's middle under it
  for (const e of parts) {
    const { shape, cx: ex, cy: ey, r: er, bound } = e;
    e.shape = CYL; e.cx = cx; e.cy = cy; e.r = pr; e.bound = pr;
    const ok = b.k.decor(e, steep);
    e.shape = shape; e.cx = ex; e.cy = ey; e.r = er; e.bound = bound;
    if (!ok) return false;
  }
  b.foot.push(x, y, r);
  return true;
}
/** Run `n` of the `all` scenes, a different choice (and order) for each landmark. */
function some(b: LmB, n: number, all: (() => void)[]) {
  const left = all.slice();
  while (n-- > 0 && left.length) left.splice(Math.floor(b.r() * left.length), 1)[0]();
}
/** Every tile within r of local (x, y) is open walkable ground. */
function dry(b: LmB, x: number, y: number, r: number) {
  const u = b.px(x, y), v = b.py(x, y);
  for (let j = Math.floor(v - r); j <= Math.ceil(v + r); j++) for (let i = Math.floor(u - r); i <= Math.ceil(u + r); i++)
    if (Math.hypot(i - u, j - v) <= r + 0.5 && !b.k.walkable(i, j)) return false;
  return true;
}
/** A fire in an iron basket or bowl on a post, standing from z0 (parts for `group` or the core). */
function fire(b: LmB, x: number, y: number, z0: number, post: number, r: number): Elem[] {
  const z = z0 + post, p = b.cyl(x, y, r * 0.55, z, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR);
  return [z0 > 0 ? b.lift(p, z0) : p, b.lift(b.cyl(x, y, r, z + r * 0.7, FLAT, 0, C_DOOR, C_DOOR, W_SMOOTH), z - 0.05),
    b.lift(b.cyl(x, y, r * 0.78, z + r * 1.5, CONE, r * 1.7, C_GLOW, C_GLOW, W_GLOW), z + r * 0.7)];
}
/** A stone lantern: post, lit box, cap. */
const lantern = (b: LmB, x: number, y: number, h = 1.5): Elem[] => [
  b.box(x, y, 0, 0.24, 0.24, h, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR),
  b.lift(b.box(x, y, 0, 0.36, 0.36, h + 0.6, FLAT, 0, C_GLOW, C_GLOW, W_GLOW), h),
  b.lift(b.box(x, y, 0, 0.55, 0.55, h + 0.68, PYRAMID, 0.45, C_STONE, C_STONE_TOP, W_ASHLAR), h + 0.6)];
/** Lie flat: a low open slab (walked over). */
const slab = (b: LmB, x: number, y: number, a: number, hl: number, hw: number, h: number) => b.open(b.box(x, y, a, hl, hw, h, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
/** A string from (x0, y0, z0) to (x1, y1, z1), sagging, as n thin boxes of pattern pat (depth deep). */
function strung(b: LmB, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sag: number, n: number, hw: number, deep: number, wall: number, pat: number, side = 0) {
  const a = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, z = z0 + (z1 - z0) * t - sag * 4 * t * (1 - t);
    b.coreE(b.lift(b.box(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, a, len / n / 2 + 0.03, hw, z, FLAT, 0, wall, wall, pat, side), z - deep));
  }
}
/** A robed, hooded guardian H tall standing from z on something solid, facing local f (+1 or -1 along y), a sword or a staff before it. */
function guardian(b: LmB, x: number, y: number, f: number, z: number, H: number, sword: boolean): Elem[] {
  const F = C_FIG, up = (e: Elem, z0: number) => b.lift(e, z + z0);
  const out = [
    b.box(x, y, 0, H * 0.18, H * 0.13, z + H * 0.72, GABLE, H * 0.06, F, F, W_WOOD),
    b.cyl(x, y, H * 0.095, z + H * 0.88, DOME, H * 0.1, F, F, W_SMOOTH),
    up(b.box(x, y + f * H * 0.1, 0, H * 0.045, H * 0.02, z + H * 0.87, FLAT, 0, C_SLIT, C_SLIT, W_SMOOTH), H * 0.81)];
  const wy = y + f * H * 0.17;
  if (sword) out.push(up(b.box(x, wy, 0, H * 0.035, H * 0.02, z + H * 0.56, FLAT, 0, C_LIGHT, C_LIGHT, W_SMOOTH), 0),
    up(b.box(x, wy, 0, H * 0.11, H * 0.03, z + H * 0.6, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH), H * 0.55));
  else out.push(up(b.box(x + H * 0.19, wy, 0, H * 0.025, H * 0.025, z + H, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), 0),
    up(b.cyl(x + H * 0.19, wy, H * 0.06, z + H * 1.06, DOME, H * 0.05, C_GLOW, C_GLOW, W_GLOW), H));
  return out;
}
/** A dwarf lord of stone H tall standing from z on something solid, facing -y: broad, bearded, helmed, a hammer or an axe on its `side`. */
function dwarf(b: LmB, x: number, y: number, z: number, H: number, side: number, axe: boolean, horned: boolean): Elem[] {
  const F = C_FIG, S = W_SMOOTH, up = (e: Elem, z0: number) => b.lift(e, z + z0);
  const out = [
    b.box(x, y, 0, H * 0.25, H * 0.17, z + H * 0.7, FLAT, 0, F, F, W_WOOD),
    up(b.box(x, y - H * 0.185, 0, H * 0.255, H * 0.015, z + H * 0.42, FLAT, 0, C_GOLD, C_GOLD, S), H * 0.36),
    up(b.box(x, y - H * 0.225, 0, H * 0.13, H * 0.05, z + H * 0.76, FLAT, 0, C_LIGHT, C_LIGHT, W_WOOD), H * 0.55),
    up(b.box(x, y - H * 0.22, 0, H * 0.075, H * 0.045, z + H * 0.56, FLAT, 0, C_LIGHT, C_LIGHT, W_WOOD), H * 0.36),
    b.cyl(x, y, H * 0.14, z + H * 0.89, CONE, H * 0.14, F, C_GOLD, S),
    up(b.box(x, y - H * 0.12, 0, H * 0.09, H * 0.035, z + H * 0.825, FLAT, 0, C_SLIT, C_SLIT, S), H * 0.795),
    up(b.cyl(x, y, H * 0.17, z + H * 0.89, FLAT, 0, C_GOLD, C_GOLD, S), H * 0.84)];
  if (horned) for (const h of [-1, 1]) out.push(up(b.box(x + h * H * 0.2, y, 0, H * 0.035, H * 0.035, z + H * 1.02, PYRAMID, H * 0.06, C_LIGHT, C_LIGHT, S), H * 0.86));
  for (const h of [-1, 1]) out.push(up(b.box(x + h * H * 0.325, y - H * 0.04, 0, H * 0.075, H * 0.12, z + H * 0.68, FLAT, 0, F, F, W_ASHLAR), H * 0.34));
  const wx = x + side * H * 0.36, wy = y - H * 0.24;
  out.push(up(b.box(wx, wy, 0, H * 0.03, H * 0.03, z + H * 0.98, FLAT, 0, C_WOOD, C_WOOD, S), 0),
    axe ? up(b.box(wx, wy, 0, H * 0.15, H * 0.035, z + H * 0.96, FLAT, 0, C_LIGHT, C_LIGHT, S), H * 0.76)
      : up(b.box(wx, wy, 0, H * 0.13, H * 0.075, z + H * 0.98, FLAT, 0, C_FIG, C_STONE_TOP, S), H * 0.82));
  return out;
}
/** A tent with a fire before it. */
function camp(b: LmB, r0: number, r1: number) {
  for (let k = 0; k < 6; k++) {
    const a = b.r() * TAU, d = b.ab(r0, r1), x = Math.cos(a) * d, y = Math.sin(a) * d, t = a + b.ab(-0.5, 0.5);
    const cloth = b.r() < 0.5 ? C_DYED : C_PLASTER, fx = x - Math.cos(t) * 1.8, fy = y - Math.sin(t) * 1.8;
    if (!group(b, x, y, 1.9, [
      b.box(x + Math.cos(t) * 0.5, y + Math.sin(t) * 0.5, t, 1.3, 1.0, 0.12, GABLE, 1.6, cloth, cloth, W_SMOOTH),
      b.box(x - Math.cos(t) * 0.75, y - Math.sin(t) * 0.75, t, 0.12, 0.35, 0.05, GABLE, 1.0, C_SLIT, C_SLIT, W_SMOOTH),
      b.open(b.cyl(fx, fy, 0.55, 0.22, FLAT, 0, C_STONE, C_STONE, W_ROCK)),
      b.lift(b.cyl(fx, fy, 0.32, 0.5, CONE, 0.75, C_GLOW, C_GLOW, W_GLOW), 0.2)])) continue;
    return;
  }
}
/** Standing stones in a ring, a few of them joined by a lintel. */
function henge(b: LmB, n: number, rr: number, h: number, lintels: boolean) {
  const a0 = b.r() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + i / n * TAU, x = Math.cos(a) * rr, y = Math.sin(a) * rr, t = a + Math.PI / 2, hh = h * b.ab(0.8, 1.15);
    if (lintels && i % 3 === 0) {
      const dx = Math.cos(t) * 0.95, dy = Math.sin(t) * 0.95;
      group(b, x, y, 1.5, [b.box(x - dx, y - dy, t, 0.42, 0.42, h, FLAT, 0, C_STONE, C_STONE_TOP, W_ROCK), b.box(x + dx, y + dy, t, 0.42, 0.42, h, FLAT, 0, C_STONE, C_STONE_TOP, W_ROCK),
        b.lift(b.box(x, y, t, 1.6, 0.5, h + 0.6, FLAT, 0, C_STONE, C_STONE_TOP, W_ROCK), h)]);
    } else group(b, x, y, 0.6, [b.box(x, y, t, b.ab(0.45, 0.65), 0.36, hh, b.r() < 0.5 ? RUIN : FLAT, 0, C_STONE, C_STONE_TOP, W_ROCK)], 3);
  }
}

// ---- the ruined tower -----------------------------------------------------------------------------
/** What is left at the top of a tower. */
type Head = 'shell' | 'crown' | 'spire' | 'bell';

/** One tower of radius rad, H tall over all: a battered foot, a drum, and its head. Returns the height of the drum. */
function tower(b: LmB, x: number, y: number, rad: number, H: number, head: Head, worn: boolean, beacon: boolean, tree: boolean) {
  const top = H * (head === 'shell' ? 0.6 : head === 'crown' ? 0.82 : head === 'spire' ? 0.62 : 0.7);
  b.core(b.cyl(x, y, rad + 0.5, 1.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, rad + 0.5);
  b.coreE(b.cyl(x, y, rad, top, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE));
  if (head === 'shell') {
    // The upper floors broken open: a ragged ring of wall, high on one side and gone on the other, with the
    // floors that hung in it still sticking out of the high side.
    const n = 12, hl = rad * Math.sin(Math.PI / n), d = rad * Math.cos(Math.PI / n) - 0.56, hi = b.r() * TAU, a0 = hi - Math.PI;
    b.coreE(b.lift(b.cyl(x, y, rad + 0.25, top - 0.02, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), top - 0.5));
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + 0.5) / n * TAU, k = 0.5 + 0.5 * Math.cos(a - hi), h = (H - top) * (Math.pow(k, 1.4) * 0.82 + b.ab(0, 0.18));
      if (h < 0.7) continue;
      b.coreE(b.box(x + Math.cos(a) * d, y + Math.sin(a) * d, a + Math.PI / 2, hl + 0.02, 0.4, top + h, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE));
    }
    for (const [f, len] of [[0.3, 0.62], [0.62, 0.4]]) {
      const z = top + (H - top) * f, m = rad * (0.85 - len);
      b.coreE(b.lift(b.box(x + Math.cos(hi) * m, y + Math.sin(hi) * m, hi, rad * len, rad * (0.7 - f * 0.3), z + 0.3, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), z));
      const q = m - rad * len - 0.55;   // two joists that outlived their floor
      for (const s of [-1, 1]) b.coreE(b.lift(b.box(x + Math.cos(hi) * q - Math.sin(hi) * s * 0.8, y + Math.sin(hi) * q + Math.cos(hi) * s * 0.8, hi, 0.65, 0.14, z + 0.24, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), z));
    }
    const fx = x - Math.cos(hi) * rad * 0.3, fy = y - Math.sin(hi) * rad * 0.3;
    if (beacon) for (const e of fire(b, fx, fy, top - 0.05, 1.0, rad * 0.32)) b.coreE(e);
    else if (tree) {
      // A tree has seeded itself on the open floor.
      b.coreE(b.lift(b.cyl(fx, fy, 0.3, top + 5, FLAT, 0, C_BARK, C_BARK, W_BARK), top - 0.05));
      b.coreE(b.lift(b.cyl(fx, fy, rad * 0.62, top + 4.9, DOME, rad * 0.6, C_LEAF, C_LEAF, W_LEAF), top + 4));
      b.coreE(b.lift(b.cyl(fx - Math.cos(hi) * rad * 0.5, fy - Math.sin(hi) * rad * 0.5, rad * 0.42, top + 3.6, DOME, rad * 0.4, C_LEAF, C_LEAF, W_LEAF), top + 2.9));
    }
    return top;
  }
  // A fighting gallery on corbels, wider than the drum.
  const gz = top + (head === 'crown' ? 1.7 : 1.1);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + 0.2;
    b.coreE(b.lift(b.box(x + Math.cos(a) * (rad + 0.2), y + Math.sin(a) * (rad + 0.2), a, 0.45, 0.24, top - 0.1, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), top - 0.95));
  }
  b.coreE(b.lift(b.cyl(x, y, rad + 0.7, gz, CRENEL, 0, C_STONE, C_STONE_TOP, W_ASHLAR), top - 0.15));
  b.coreE(b.cyl(x, y, rad - 0.05, gz + 0.02, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
  if (head === 'spire') {
    // Set back behind the gallery: a lit watch room under a tall pointed roof.
    b.coreE(b.cyl(x, y, rad * 0.84, H * 0.8, CONE, H * 0.28, C_STONE, C_DYED, W_STONE));
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.coreE(b.lift(b.box(x + Math.cos(a) * rad * 0.8, y + Math.sin(a) * rad * 0.8, a + Math.PI / 2, 0.32, 0.16, H * 0.8 - 0.35, FLAT, 0, C_GLOW, C_GLOW, W_GLOW), gz + 0.45)); }
    b.coreE(b.lift(b.cyl(x, y, rad * 1.02, H * 0.8 + 0.1, FLAT, 0, C_DYED, C_DYED, W_SMOOTH), H * 0.8 - 0.3));   // the eaves
    b.coreE(b.lift(b.box(x, y, 0, 0.08, 0.08, H * 1.19, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), H * 1.04));
    b.coreE(b.lift(b.box(x + 0.8, y, 0, 0.75, 0.06, H * 1.18, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH), H * 1.18 - 0.8));
  } else if (head === 'bell') {
    // An open belfry: posts, a great bronze bell, a hipped roof.
    const w = rad * 0.6, z1 = H * 0.7 + 5.2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) if (!worn || sx + sy < 2)
      b.coreE(b.box(x + sx * w, y + sy * w, 0, 0.36, 0.36, z1, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
    b.coreE(b.lift(b.box(x, y, 0, w, 0.16, z1 - 0.05, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), z1 - 0.5));
    b.coreE(b.lift(b.cyl(x, y, rad * 0.42, z1 - 0.9, DOME, 0.45, C_GOLD, C_GOLD, W_SMOOTH), z1 - 2.7));
    b.coreE(b.lift(b.cyl(x, y, rad * 0.52, z1 - 2.4, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH), z1 - 2.85));
    b.coreE(b.lift(b.box(x, y, 0, w + 0.8, w + 0.8, z1 + 0.3, PYRAMID, rad * 1.15, C_WOOD, C_DYED, W_ASHLAR), z1));
  } else {
    // A cap house on the roof, beside the beacon or alone.
    b.coreE(b.cyl(x + rad * 0.35, y + rad * 0.3, rad * 0.4, H * 0.94, CONE, rad * 0.95, C_STONE, C_DYED, W_STONE));
    if (beacon) for (const e of fire(b, x - rad * 0.4, y - rad * 0.35, gz - 0.05, 1.4, rad * 0.32)) b.coreE(e);
  }
  return top;
}

/**
 * A broken watchtower on a battered foot: its upper floors torn open, or a fighting gallery, a spired watch
 * room or a belfry still standing; a stair winding up the outside; a hall or a turret against it; the old
 * curtain wall with its gate; a camp, graves, a well.
 */
export function ruinedTower(b: LmB, s: LandmarkSpec, sc: number) {
  const worn = s.wear > 0.35, bell = /bell/i.test(s.name), beacon = /beacon|lantern|light/i.test(s.name) || b.r() < 0.4, tree = s.moss > 0 && b.r() < 0.6;
  const H = b.ab(18.5, 24) * sc, rad = (b.ab(2.9, 3.4) + (s.variant % 2) * 0.3) * (s.twin ? 0.76 : 1);
  const head: Head = bell ? 'bell' : worn ? 'shell' : (['crown', 'spire', 'shell', 'spire'] as Head[])[s.variant];
  const off = s.twin ? rad + 2.1 : 0;
  if (s.twin) {
    const t0 = tower(b, -off, 0, rad, H * 0.8, head === 'shell' ? 'spire' : head, worn, false, false);
    tower(b, off, 0, rad, H, head, worn, beacon, tree);
    // A bridge between the two, whole or fallen in the middle and patched with planks.
    const z = Math.min(t0, H * 0.5) - 1.5, len = off - rad + 0.5;
    if (worn) {
      for (const sx of [-1, 1]) b.coreE(b.lift(b.box(sx * len * 0.72, 0, 0, len * 0.34, 0.95, z, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z - 0.8));
      b.coreE(b.lift(b.box(0, 0.2, 0, len * 0.5, 0.3, z + 0.14, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), z - 0.1));
    } else {
      b.coreE(b.lift(b.box(0, 0, 0, len, 0.95, z, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z - 0.9));
      for (const sy of [-1, 1]) b.coreE(b.lift(b.box(0, sy * 0.8, 0, len, 0.17, z + 0.45, CRENEL, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z - 0.05));
    }
  } else tower(b, 0, 0, rad, H, head, worn, beacon, tree);
  const top = H * (head === 'shell' ? 0.6 : head === 'crown' ? 0.82 : head === 'spire' ? 0.62 : 0.7);
  // The door, in a gabled porch over two steps.
  const dy = -(rad + 0.35);
  b.coreE(b.box(off, dy, 0, 1.25, 0.75, 2.9, GABLE, 1.0, C_STONE, C_STONE_TOP, W_ASHLAR));
  b.coreE(b.box(off, dy - 0.7, 0, 0.72, 0.14, 2.3, FLAT, 0, C_DOOR, C_DOOR, W_WOOD));
  b.coreE(slab(b, off, dy - 1.2, 0, 1.4, 0.5, 0.3));
  b.street(off, dy - 1.4, off, dy - 10, 0.9);
  const stair = b.r() < 0.7;
  if (stair) {
    // Stone treads let into the wall, winding up from beside the door to the gallery or the broken floor.
    const reach = Math.min(top, 14), n = Math.round(reach / 0.62), da = 1.12 / (rad + 0.55), a0 = -Math.PI / 2 + 1.6 / rad;
    for (let i = 1; i <= n; i++) {
      if (worn && i > 5 && b.r() < 0.07) continue;   // one gone here and there
      const a = a0 + i * da, z = reach * i / n;
      if (z < 2.6) { b.coreE(b.box(off + Math.cos(a) * (rad + 0.5), Math.sin(a) * (rad + 0.5), a + Math.PI / 2, 0.6, 0.62, z, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)); continue; }
      b.coreE(b.lift(b.box(off + Math.cos(a) * (rad + 0.5), Math.sin(a) * (rad + 0.5), a + Math.PI / 2, 0.6, 0.62, z, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z - 0.6));
    }
  } else {
    // A stair turret clinging to the side.
    const a = b.ab(0.1, Math.PI - 0.1), d = rad + 0.7, x = off + Math.cos(a) * d, y = Math.sin(a) * d, th = top * b.ab(0.95, 1.12);
    b.core(b.cyl(x, y, 1.3, th, worn ? RUIN : FLAT, 0, C_STONE, C_STONE_TOP, W_STONE), x, y, 1.3);
    if (!worn) b.coreE(b.lift(b.cyl(x, y, 1.6, th + 0.25, CONE, 3.4, C_STONE, C_DYED, W_ASHLAR), th));
  }
  // The hall against its back (where the stair is already high overhead).
  if (!s.twin && s.variant !== 2) {
    const a = stair ? -Math.PI / 2 - b.ab(1.0, 1.35) : b.ab(-0.5, 0.0), d = rad + 2.4, x = Math.cos(a) * d, y = Math.sin(a) * d, hl = b.ab(2.6, 3.2), h = b.ab(4.2, 5.2);
    b.core(b.box(x, y, a, hl, 2.0, h, worn ? RUIN : GABLE, 2.4, C_STONE, C_ROOF2, W_STONE), x, y, 2.4);
    if (!worn) b.coreE(b.box(x + Math.cos(a) * (hl - 0.5) - Math.sin(a) * 1.0, y + Math.sin(a) * (hl - 0.5) + Math.cos(a) * 1.0, a, 0.45, 0.45, h + 3.2, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE));
  }
  // The old curtain wall, broken, and its gateway over the road.
  const wr = rad + off + b.ab(4.6, 5.6), nw = b.int(5, 8), w0 = b.r() * TAU;
  const gy = -(wr + 0.5), gh = b.ab(3.2, 4.2);
  group(b, off, gy, 3.2, [
    b.box(off - 2.6, gy, 0, 0.8, 0.8, gh, RUIN, 0, C_STONE, C_STONE_TOP, W_STONE), b.box(off + 2.6, gy, 0, 0.8, 0.8, gh + 0.4, CRENEL, 0, C_STONE, C_STONE_TOP, W_STONE)], 2, 0.2) ||
    [-1, 1].forEach(sx => group(b, off + sx * 2.6, gy, 0.9, [b.box(off + sx * 2.6, gy, 0, 0.8, 0.8, gh + sx * 0.6, sx < 0 ? RUIN : CRENEL, 0, C_STONE, C_STONE_TOP, W_STONE)], 2, 0.2));
  for (let i = 0; i < nw; i++) {
    const a = w0 + i / nw * TAU + b.ab(-0.15, 0.15), x = Math.cos(a) * wr, y = Math.sin(a) * wr, hl = b.ab(1.2, 2.3);
    group(b, x, y, hl, [b.box(x, y, a + Math.PI / 2, hl, 0.6, b.ab(1.8, 4.2), RUIN, 0, C_STONE, C_STONE_TOP, W_STONE)], 3, 0.2);
  }
  const far = (r: number) => { const a = b.r() * TAU, d = b.ab(rad + off + 2, wr + 3.5); return [Math.cos(a) * d, Math.sin(a) * d, r]; };
  if (!stair && b.r() < 0.7) {   // A long banner down the front.
    const z1 = top - 1.4, w = b.ab(0.7, 0.95);
    b.coreE(b.lift(b.box(off, -(rad + 0.12), 0, w + 0.15, 0.12, z1 + 0.18, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), z1));
    b.coreE(b.lift(b.box(off, -(rad + 0.1), 0, w, 0.07, z1, FLAT, 0, C_DYED, C_DYED, W_SMOOTH), Math.max(4.4, z1 - 5.5)));
    b.coreE(b.lift(b.box(off, -(rad + 0.12), 0, w * 0.45, 0.09, z1 - 1.1, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH), z1 - 2.2));
  }
  some(b, 1 + s.parts % 3, [
    () => camp(b, rad + off + 2.5, wr + 3),
    () => {   // Graves in two rows.
      const [x, y] = far(2);
      const es: Elem[] = [];
      for (let i = 0; i < 6; i++) es.push(b.box(x - 1.4 + (i % 3) * 1.4, y - 0.9 + (i > 2 ? 1.8 : 0), 0, 0.36, 0.16, b.ab(0.8, 1.25), i % 2 ? GABLE : FLAT, 0.25, C_STONE, C_STONE_TOP, W_ASHLAR));
      group(b, x, y, 2, es);
    },
    () => {   // A well under a little roof.
      const [x, y] = far(1.1);
      group(b, x, y, 1.2, [b.cyl(x, y, 1.0, 0.95, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), b.lift(b.cyl(x, y, 0.72, 0.99, FLAT, 0, C_WATER, C_WATER, W_WATER), 0.9),
        b.box(x - 0.9, y, 0, 0.12, 0.12, 2.5, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), b.box(x + 0.9, y, 0, 0.12, 0.12, 2.5, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH),
        b.lift(b.box(x, y, 0, 1.3, 0.95, 2.6, GABLE, 0.8, C_WOOD, C_ROOF2, W_ASHLAR), 2.45)]);
    },
  ]);
  if (/cairn|stones/i.test(s.name)) {   // The heap of stones it is named for.
    const y = -(wr - 2), x = off + 3.4;
    group(b, x, y, 1.5, [b.cyl(x, y, 1.4, 0.7, DOME, 0.5, C_ROCK, C_ROCK, W_ROCK), b.cyl(x + 0.1, y, 0.95, 1.5, DOME, 0.4, C_STONE, C_STONE, W_ROCK), b.cyl(x - 0.05, y, 0.6, 2.2, DOME, 0.3, C_ROCK, C_ROCK, W_ROCK), b.cyl(x, y, 0.35, 2.8, DOME, 0.3, C_STONE, C_STONE, W_ROCK)], 3, 0.1);
  }
  b.rubble(5 + s.parts, rad + off + 1.4, wr + 2);
  b.k.clear(rad + off + 4);
}

// ---- the stone arch -------------------------------------------------------------------------------
/**
 * A great arch over a processional way: stepped plinths, carved piers with guardians standing before them, a
 * ring of wedge stones, an attic (a gable, a winged crown, urns of fire or a second storey of little arches);
 * broken ones lose half the ring. Side arches, a paved way between pylons, ivy hanging from the span.
 */
export function stoneArch(b: LmB, s: LandmarkSpec, sc: number) {
  const span = (b.ab(6.6, 8.0) + s.parts * 0.4) * sc, H = b.ab(13, 16.5) * sc, broken = /broken/i.test(s.name) || s.wear > 0.6 && !/arch/i.test(s.name), half = span / 2;
  const pw = b.ab(1.3, 1.65), pd = b.ab(1.5, 1.85), spring = H * b.ab(0.48, 0.56), rise = H - 1.7 - spring;
  const rune = s.glowK > 0 ? W_GLYPH : W_ASHLAR, sky = /sky|cloud/i.test(s.name), tri = s.variant === 2 && !broken;
  for (const sx of [-1, 1]) {
    const x = sx * (half + pw), stub = broken && sx > 0, h = stub ? H * 0.72 : H;
    b.core(b.box(x, 0, 0, pw + 0.55, pd + 0.55, 1.1, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, 0, pw + 0.6);
    if (stub) for (const q of [-1, 1]) b.coreE(b.box(x + q * pw / 2, 0, Math.PI / 2, pd, pw / 2, h * (q < 0 ? 0.8 : 1), RUIN, 0, C_STONE, C_STONE_TOP, W_CARVED));   // snapped off
    else b.coreE(b.box(x, 0, 0, pw, pd, h - 0.02, FLAT, 0, C_STONE, C_STONE_TOP, sx < 0 && s.glowK > 0 && s.variant % 2 ? W_GLYPH : W_CARVED));
    if (stub) continue;
    // The impost: a moulding on the pier's two faces and under the spring of the arch.
    for (const sy of [-1, 1]) b.coreE(b.lift(b.box(x, sy * (pd + 0.15), 0, pw + 0.3, 0.15, spring + 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), spring - 0.3));
    b.coreE(b.lift(b.box(x - sx * (pw + 0.15), 0, 0, 0.15, pd, spring + 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), spring - 0.3));
  }
  // The ring: wedge stones whose undersides follow a half ellipse. They reach up to the top of the arch's crown
  // themselves (one of four: a gable, a blank attic for figures, a stepped attic, the sky's wings), so it is one
  // layer of stone to draw and not three.
  const n = 11, w = span / n, L = half + 2 * pw, gable = !broken && !sky && s.variant === 0, step = !broken && !sky && s.variant >= 2, deep = pd * 0.92;
  const crown = (x: number) => H + (gable ? 1.9 : step ? Math.abs(x) < half * 0.42 ? 3.0 : Math.abs(x) < half * 0.78 ? 1.9 : 0.5 : 0.5);
  const cap = (x: number, hl: number, z0: number, key: boolean) => {
    const e = b.box(x, 0, 0, hl, deep, broken ? H : crown(x), gable ? GABLE : FLAT, gable ? 1.8 : 0, C_STONE, gable ? C_ROOF2 : C_STONE_TOP, step && Math.abs(x) < half * 0.78 || gable ? rune : W_ASHLAR);
    b.coreE(z0 > 0 ? b.lift(e, z0) : e);
    if (key) b.coreE(b.lift(b.box(x, 0, 0, w * 0.55, pd * 1.04, H - 0.1, FLAT, 0, C_GOLD, C_GOLD, W_GLYPH), z0 - 0.25));
  };
  for (let i = 0; i < n; i++) {
    if (broken && i > 5) break;
    const xm = -half + (i + 0.5) * w, z0 = spring + rise * Math.sqrt(Math.max(0, 1 - (xm / half) ** 2)), hb = broken ? H - Math.max(0, i - 2) * 0.5 : H;
    if (hb - z0 < 0.6) continue;
    if (broken) b.coreE(b.lift(b.box(xm, 0, 0, w / 2, deep, hb, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z0));
    else cap(xm, w / 2, z0, i === 5);
  }
  if (!broken) {
    for (const sx of [-1, 1]) cap(sx * (half + pw), pw - 0.06, 0, false);   // a little inside the pier: never two faces in one plane
    // Cornices along both faces, and what stands on top.
    for (const sy of [-1, 1]) b.coreE(b.lift(b.box(0, sy * (pd + 0.2), 0, L + 0.4, 0.2, H + 0.55, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), H - 0.05));
    if (gable) for (const sy of [-1, 1]) b.coreE(b.lift(b.box(0, sy * (deep + 0.2), 0, L + 0.25, 0.2, H + 2.1, FLAT, 0, C_WOOD, C_ROOF2, W_ASHLAR), H + 1.75));
    const z = H + 0.5;
    if (sky) {
      // Wings of stone either side of an orb: the sky's own arch.
      b.coreE(b.lift(b.box(0, 0, 0, 1.3, 0.9, z + 0.9, FLAT, 0, C_STONE, C_STONE_TOP, rune), z)); b.coreE(b.lift(b.cyl(0, 0, 1.0, z + 1.9, DOME, 1.0, C_GLOW, C_GLOW, W_GLOW), z + 0.9));
      for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) b.coreE(b.lift(b.box(sx * (1.75 + i * 0.85), 0, 0, 0.42, 0.3 - i * 0.03, z + 1.8 + i * 0.95, PYRAMID, 0.7, C_LIGHT, C_LIGHT, W_WOOD), z + i * 0.55));
    } else if (s.variant === 1) {
      // Little arches along the top, a figure standing in the middle.
      for (let i = 0; i <= 6; i++) if (i !== 3) { const x = -L * 0.9 + i / 6 * L * 1.8; b.coreE(b.lift(b.box(x, 0, 0, 0.36, 0.4, z + 2.2, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z)); }
      for (const sx of [-1, 1]) b.coreE(b.lift(b.box(sx * L * 0.6, 0, 0, L * 0.34, 0.5, z + 2.75, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z + 2.2));
      for (const e of guardian(b, 0, 0, -1, z, 4.2, b.r() < 0.5)) b.coreE(e.z0 > 0 ? e : b.lift(e, z));
    } else if (step) for (const sx of [-1, 1]) for (const e of fire(b, sx * (half + pw), 0, z, 0.7, 0.75)) b.coreE(e);
  } else for (let i = 0; i < 6; i++) {
    // Its fallen wedge stones.
    const x = half * b.ab(0.15, 1.5), y = b.ab(-3.6, 3.6), r = b.ab(0.6, 0.95);
    group(b, x, y, r, [b.open(b.box(x, y, b.r() * Math.PI, r, r * 0.75, b.ab(0.7, 1.3), FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR))], 3, 0.1);
  }
  if (tri) {
    // Side arches (a triumphal gate).
    const sp = span * 0.44, H2 = H * 0.64, h2 = sp / 2, m = 5;
    for (const sx of [-1, 1]) {
      const xo = sx * (half + 2 * pw + h2), xp = sx * (half + 2 * pw + sp + pw * 0.75);
      b.core(b.box(xp, 0, 0, pw * 0.75, pd * 0.9, H2, FLAT, 0, C_STONE, C_STONE_TOP, W_CARVED), xp, 0, pw);
      for (let i = 0; i < m; i++) {
        const xm = -h2 + (i + 0.5) * sp / m;
        b.coreE(b.lift(b.box(xo + xm, 0, 0, sp / m / 2, pd * 0.8, H2, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), H2 * 0.5 + (H2 * 0.5 - 1.1) * Math.sqrt(Math.max(0, 1 - (xm / h2) ** 2))));
      }
      b.coreE(b.lift(b.box((xo + xp) / 2 + sx * 0.2, -pd * 0.92, 0, h2 + pw * 0.75, 0.3, H2 + 0.45, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), H2 - 0.05));
    }
  }
  // Guardians on plinths before the piers, on both sides of the arch.
  const GH = b.ab(5.0, 6.2) * sc, sword = b.r() < 0.5;
  if (s.parts >= 3 || s.variant === 1) for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
    if (broken && sx > 0) continue;
    const x = sx * (half + pw + 0.1), y = sy * (pd + 1.75);
    b.core(b.box(x, y, 0, 1.1, 1.0, 1.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 1.1);
    for (const e of guardian(b, x, y, sy, 1.5, GH, sword)) b.coreE(e);
  }
  // The way through it: a paved step under the span and the road beyond, between pylons.
  b.coreE(slab(b, 0, 0, 0, half, pd + 0.9, 0.16));
  b.street(0, -15, 0, 15, 1.5);
  const rows = s.variant === 3 || s.parts >= 4 ? 3 : 2, ph = b.ab(2.2, 3.4), kind = b.int(0, 2);
  for (let k = 0; k < rows; k++) for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
    const x = sx * 3.1, y = sy * (6.2 + k * 3.4);
    if (kind === 0) group(b, x, y, 0.7, [b.box(x, y, 0, 0.7, 0.7, 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), b.box(x, y, 0, 0.42, 0.42, ph, PYRAMID, 0.8, C_STONE, C_STONE_TOP, rune)], 3);
    else if (kind === 1) group(b, x, y, 0.7, lantern(b, x, y, ph * 0.6), 3);
    else group(b, x, y, 0.7, [b.cyl(x, y, 0.45, ph * (b.r() < s.wear ? 0.5 : 1), b.r() < s.wear ? RUIN : DOME, 0.4, C_STONE, C_STONE_TOP, W_ASHLAR)], 3);
  }
  // Ivy hanging in the mouth of it.
  if (s.moss > 0.35) for (let i = 0, m = b.int(3, 5); i < m; i++) {
    const x = -half * 0.9 + b.r() * half * (broken ? 0.9 : 1.8), z = spring + rise * Math.sqrt(1 - (x / half) ** 2);
    b.coreE(b.lift(b.box(x, (b.r() < 0.5 ? -1 : 1) * (pd * 0.96), 0, b.ab(0.35, 0.8), 0.16, Math.min(H - 0.3, z + b.ab(0.6, 1.4)), FLAT, 0, C_LEAF, C_LEAF, W_LEAF), z - b.ab(0.8, 2.2)));
  }
  if (/stone|cairn/i.test(s.name)) henge(b, b.int(7, 10), half + 2 * pw + 3.4, 2.6, true);
  else if (b.r() < 0.4) camp(b, half + 5, half + 8);
  b.rubble(2 + s.parts, half + 2 * pw + 1, half + 2 * pw + 5, C_STONE, W_ASHLAR);
  b.k.clear(half + 5);
}

// ---- the ancient tree -----------------------------------------------------------------------------
/**
 * A colossal old tree: a flared trunk on great roots with a door between them, limbs, and a crown of leaf
 * clumps far overhead. Some hold a tree house with a rope bridge to a lesser tree, some lanterns, some a ring
 * of mushrooms taller than the heroes, some standing stones; a willow trails its leaves to the grass.
 */
export function ancientTree(b: LmB, s: LandmarkSpec, sc: number) {
  const weep = /weeping|willow/i.test(s.name), fruit = s.glowK > 0;
  const tr = b.ab(1.9, 2.4) * sc, th = b.ab(9, 11) * sc, bark = (e: Elem) => b.coreE(e);
  b.core(b.cyl(0, 0, tr, th + 2, FLAT, 0, C_BARK, C_BARK, W_BARK), 0, 0, tr + 0.8);
  // The trunk swells to its foot: lobes, one of them running well up it.
  const a0 = -Math.PI / 2 + b.ab(0.55, 0.75);
  for (let i = 0, n = b.int(3, 4); i < n; i++) {
    const a = a0 + 0.4 + (i + b.ab(-0.2, 0.2)) / n * 5, d = tr * 0.62;
    bark(b.cyl(Math.cos(a) * d, Math.sin(a) * d, tr * b.ab(0.6, 0.8), th * b.ab(0.22, i ? 0.4 : 0.72), DOME, 0.9, C_BARK, C_BARK, W_BARK));
  }
  // Roots, high at the trunk and running out low, the door's side left free.
  const nr = b.int(5, 7);
  for (let i = 0; i < nr; i++) {
    const a = a0 + (i + b.ab(-0.12, 0.12)) / (nr - 1) * (TAU - 1.3), h = b.ab(1.3, 2.2), l1 = b.ab(1.1, 1.5), l2 = b.ab(1.2, 1.9), t = a + b.ab(-0.35, 0.35);
    const d = tr + l1 * 0.7, ex = Math.cos(a) * (tr + l1 * 1.6), ey = Math.sin(a) * (tr + l1 * 1.6);
    bark(b.box(Math.cos(a) * d, Math.sin(a) * d, a, l1, 0.62, h * 0.7, GABLE, h * 0.5, C_BARK, C_BARK, W_BARK));
    bark(b.box(ex + Math.cos(t) * l2 * 0.8, ey + Math.sin(t) * l2 * 0.8, t, l2, 0.4, h * 0.25, GABLE, h * 0.3, C_BARK, C_BARK, W_BARK));
  }
  // The crown: a great middle clump, a ring of clumps round and below it, more on top.
  const R = b.ab(4.2, 4.9) * sc;
  const leaf = (x: number, y: number, r: number, z0: number, rh: number) => {
    const e = b.lift(b.cyl(x, y, r, z0 + r * 0.28, DOME, rh, C_LEAF, C_LEAF, W_LEAF), z0);
    if (fruit) e.side = 1;
    b.coreE(e);
  };
  leaf(0, 0, R, th + 0.6, R * 0.95);
  // Its heart, solid from inside the trunk up to a tuft on top, so no ray has to walk the far half of the crown.
  b.coreE(b.cyl(0, 0, tr * 0.97, th + 0.62 + R * 1.2, DOME, R * 0.12, C_LEAF, C_LEAF, W_LEAF));
  const nc = 5, c0 = b.r() * TAU, limbs: [number, number, number, number][] = [];
  for (let i = 0; i < nc; i++) {
    const a = c0 + (i + b.ab(-0.18, 0.18)) / nc * TAU, r = b.ab(3.1, 3.9) * sc, d = R * 1.04, z = th + (i & 1 ? b.ab(0.4, 1.1) : -b.ab(0.5, 1.5));
    leaf(Math.cos(a) * d, Math.sin(a) * d, r, z, r * b.ab(0.7, 0.95));
    limbs.push([a, d, z, r]);
    // The limb that bears it, coming off the trunk under it.
    if (i % 2 === 0 || s.parts > 3) { const l = (d - tr) / 2 + 0.3; bark(b.lift(b.box(Math.cos(a) * (tr + l - 0.4), Math.sin(a) * (tr + l - 0.4), a, l, 0.5, z + 0.15, FLAT, 0, C_BARK, C_BARK, W_BARK), z - 0.85)); }
  }
  for (let i = 0, nt = b.int(1, 2), t0 = b.r() * TAU; i < nt; i++) {
    const a = t0 + i / nt * TAU, r = b.ab(2.2, 3.0) * sc, d = b.ab(1.4, 2.4) * sc;
    leaf(Math.cos(a) * d, Math.sin(a) * d, r, th + R * 0.75 + b.ab(0, 1.5), r * 0.95);
  }
  // A willow's leaves hang in drapes, in two staggered rings, some nearly to the grass.
  if (weep) for (let i = 0, n = b.int(13, 16); i < n; i++) {
    const a = i / n * TAU + b.ab(-0.1, 0.1), d = (i & 1 ? 7.0 : 5.5) * sc + b.ab(-0.3, 0.3), z1 = th + (i & 1 ? 0 : 0.4);
    if (Math.sin(a) < -0.9) continue;   // parted before the door
    b.coreE(b.lift(b.box(Math.cos(a) * d, Math.sin(a) * d, a + Math.PI / 2 + b.ab(-0.25, 0.25), b.ab(0.75, 1.35), 0.2, z1, FLAT, 0, C_LEAF, C_LEAF, W_LEAF), b.ab(1.8, 5.5)));
  }
  // A door between the roots: someone lives here.
  const home = s.variant !== 2 || b.r() < 0.4, fy = -(tr + 0.05);
  if (home) {
    b.coreE(b.box(0, fy + 0.15, 0, 1.15, 0.75, 2.7, GABLE, 1.1, C_BARK, C_DYED, W_BARK));
    b.coreE(b.box(0, fy - 0.55, 0, 0.7, 0.16, 2.15, FLAT, 0, C_DOOR, C_DOOR, W_WOOD));
    b.coreE(b.lift(b.box(0.42, fy - 0.72, 0, 0.09, 0.07, 1.15, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH), 0.95));
    b.coreE(slab(b, 0, fy - 1.1, 0, 1.0, 0.42, 0.22));
    for (const [x, z] of [[-tr * 0.42, th * 0.42], [tr * 0.35, th * 0.56]]) {
      const y = -Math.sqrt(tr * tr - x * x);
      b.coreE(b.lift(b.box(x, y, 0, 0.5, 0.22, z + 1.05, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), z - 0.1));
      b.coreE(b.lift(b.box(x, y - 0.06, 0, 0.36, 0.22, z + 0.93, FLAT, 0, C_GLOW, C_GLOW, W_GLOW), z + 0.03));
    }
    b.street(0, fy - 1.4, 0, fy - 11, 0.8);
  } else {
    // A hollow with something shining in it.
    b.coreE(b.box(0, fy + 0.2, 0, 1.0, 0.5, 2.6, GABLE, 1.2, C_BARK, C_BARK, W_BARK));
    b.coreE(b.box(0, fy - 0.3, 0, 0.62, 0.1, 1.9, GABLE, 0.7, C_SLIT, C_SLIT, W_SMOOTH));
    b.coreE(b.lift(b.cyl(0, fy - 0.4, 0.3, 1.0, DOME, 0.28, C_GLOW, C_GLOW, W_GLOW), 0.5));
  }
  const mushroom = (x: number, y: number, h: number, r: number): Elem[] => [b.cyl(x, y, r * 0.34, h, FLAT, 0, C_PLASTER, C_PLASTER, W_SMOOTH),
    b.lift(b.cyl(x, y, r, h + r * 0.16, DOME, r * 0.72, C_DYED, C_DYED, W_SMOOTH), h - 0.05), b.lift(b.cyl(x - r * 0.2, y - r * 0.42, r * 0.2, h + r * 0.78, FLAT, 0, C_LIGHT, C_LIGHT, W_SMOOTH), h + r * 0.3)];
  // Scenes of its own: the tree house first (it needs the room), then the rest.
  if (s.variant === 0 || s.variant === 3 || s.parts >= 4) house();
  some(b, 1 + s.parts % 3, [
    () => {   // Lanterns on cords under the limbs.
      for (const [a, d, z, r] of limbs) {
        const x = Math.cos(a) * (d + r * 0.3), y = Math.sin(a) * (d + r * 0.3), l = b.ab(1.4, 3.2);
        b.coreE(b.lift(b.box(x, y, 0, 0.07, 0.07, z + 0.05, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), z - l));
        b.coreE(b.lift(b.box(x, y, a, 0.34, 0.34, z - l, PYRAMID, 0.3, C_GLOW, C_DOOR, W_GLOW), z - l - 0.75));
      }
    },
    () => {   // A ring of great mushrooms.
      for (let i = 0, n = b.int(9, 13), rr = b.ab(7.6, 9.2), m0 = b.r(); i < n; i++) {
        const a = (i + m0) / n * TAU, x = Math.cos(a) * rr, y = Math.sin(a) * rr, r = b.ab(0.55, 1.15);
        group(b, x, y, r * 0.7, mushroom(x, y, r * b.ab(1.1, 1.7), r), 3);
      }
    },
    () => henge(b, b.int(6, 9), b.ab(8.4, 10), 2.4, s.variant % 2 === 1),
    () => {   // Bracket mushrooms climbing the trunk.
      const m0 = b.r() * TAU;
      for (let i = 0; i < 6; i++) { const a = m0 + i * 0.55, z = 2.8 + i * 0.95; b.coreE(b.lift(b.cyl(Math.cos(a) * tr, Math.sin(a) * tr, 0.8 - i * 0.05, z + 0.16, DOME, 0.28, C_DYED, C_DYED, W_SMOOTH), z)); }
    },
    () => {   // Ribbons of cloth tied for luck, from the trunk out to a post.
      const a = -Math.PI / 2 + (b.r() < 0.5 ? -1 : 1) * b.ab(0.7, 1.0), x = Math.cos(a) * 8.6, y = Math.sin(a) * 8.6;
      if (dry(b, x, y, 0.8) && group(b, x, y, 0.5, [b.cyl(x, y, 0.2, 4.2, DOME, 0.2, C_WOOD, C_WOOD, W_SMOOTH)]))
        strung(b, Math.cos(a) * tr, Math.sin(a) * tr, 5.6, x, y, 4.0, 0.9, 5, 0.05, 0.62, C_DYED, W_CARVED, 2);
    },
  ]);
  b.k.clear(8);

  function house() {
    const z = th * b.ab(0.5, 0.6), a = Math.PI / 2 + b.ab(-1.2, 1.2), ca = Math.cos(a), sa = Math.sin(a), hx = ca * (tr + 0.7), hy = sa * (tr + 0.7);
    b.coreE(b.lift(b.cyl(0, 0, tr + 1.2, z, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), z - 0.35));
    b.coreE(b.lift(b.box(hx, hy, a + Math.PI / 2, 1.35, 1.0, z + 1.75, GABLE, 1.2, C_PLASTER, C_DYED, W_HOUSE, -1), z));
    for (const t of [-0.75, 0.75]) b.coreE(b.lift(b.box(Math.cos(a + t) * (tr + 0.75), Math.sin(a + t) * (tr + 0.75), a + t, 0.8, 0.16, z - 0.3, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), z - 1.0));
    b.coreE(b.box(ca * (tr + 1.68), sa * (tr + 1.68), a + Math.PI / 2, 0.36, 0.09, z + 0.3, FLAT, 0, C_WOOD, C_WOOD, W_PLANK));   // the ladder
    // A lesser tree with a lookout on it, and the bridge across.
    for (let k = 0; k < 8; k++) {
      const t = a + (b.r() < 0.5 ? -1 : 1) * b.ab(0.9, 1.9), d = b.ab(9.4, 10.6), x = Math.cos(t) * d, y = Math.sin(t) * d;
      if (!b.free(x, y, 1.2) || Math.abs(x) < 2.6 && y < 0 || !dry(b, x, y, 1.6)) continue;
      const z2 = z - b.ab(0.3, 1.2);
      b.core(b.cyl(x, y, 0.95, z2 + 2.4, FLAT, 0, C_BARK, C_BARK, W_BARK), x, y, 1.4);
      b.coreE(b.cyl(x, y, 1.35, 0.7, DOME, 0.5, C_BARK, C_BARK, W_BARK));
      b.coreE(b.lift(b.cyl(x, y, 1.75, z2, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), z2 - 0.3));
      leaf(x, y, 2.5, z2 + 2.5, 2.2);
      leaf(x + 0.9, y - 0.7, 1.6, z2 + 4.0, 1.7);
      const x0 = Math.cos(t) * (tr + 1.1), y0 = Math.sin(t) * (tr + 1.4), x1 = Math.cos(t) * (d - 1.6), y1 = Math.sin(t) * (d - 1.6), nx = -Math.sin(t) * 0.55, ny = Math.cos(t) * 0.55;
      strung(b, x0, y0, z, x1, y1, z2, 0.7, 6, 0.6, 0.2, C_WOOD, W_PLANK);
      for (const q of [-1, 1]) for (const [px, py, pz] of [[x0, y0, z], [x1, y1, z2]]) b.coreE(b.lift(b.box(px + nx * q, py + ny * q, t, 0.11, 0.11, pz + 1.1, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), pz - 0.3));
      for (const q of [-1, 1]) strung(b, x0 + nx * q, y0 + ny * q, z + 0.95, x1 + nx * q, y1 + ny * q, z2 + 0.95, 0.6, 6, 0.05, 0.14, C_PLASTER, W_SMOOTH);
      break;
    }
  }
}

// ---- the forest shrine ----------------------------------------------------------------------------
/**
 * A shrine in tiers: a stepped terrace, lacquered or stone pillars, two or three roofs one over the other with
 * a gilded tip; a glowing stone or a sacred spring in its heart; a pool with a stream, gateways over the path,
 * lanterns, stone foxes, offerings, strings of prayer flags.
 */
export function forestShrine(b: LmB, s: LandmarkSpec, sc: number) {
  const well = s.variant === 3 || /well|spring|pool/i.test(s.name), lacquer = b.r() < 0.55, post = lacquer ? C_DYED : C_STONE;
  const pw = b.ab(2.9, 3.5) * sc, z = b.ab(0.9, 1.25), PH = z + b.ab(4.0, 4.8) * sc, tiers = b.int(2, 3), hip = s.variant % 2 ? HIP : PYRAMID;
  // The terrace, two steps of it, and a flight of stairs at the front.
  b.core(b.box(0, 0, 0, pw + 1.0, pw + 1.0, z, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), 0, 0, pw + 1.4);
  b.coreE(slab(b, 0, 0, 0, pw + 1.9, pw + 1.9, z * 0.4));
  for (let i = 0; i < 3; i++) b.coreE(slab(b, 0, -(pw + 1.35 + i * 0.5), 0, 1.7, 0.3, z * (0.85 - i * 0.25)));
  for (const sx of [-1, 1]) b.coreE(b.box(sx * 2.0, -(pw + 1.6), 0, 0.28, 0.9, z + 0.35, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
  const pts: [number, number][] = [[-pw, -pw], [pw, -pw], [-pw, pw], [pw, pw], [-pw, 0], [pw, 0], [0, pw]];
  for (const [x, y] of pts) b.coreE(b.cyl(x, y, 0.42, PH, FLAT, 0, post, C_STONE_TOP, lacquer ? W_SMOOTH : W_ASHLAR));
  // Roof over roof round a hall that runs up through them all (its plaster and lit windows show between); a
  // well stands in the open under a single roof with a little lantern on it.
  let w = pw + 1.5, zt = PH, rh = b.ab(1.9, 2.4);
  const n = well ? 1 : tiers;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, nw = w * 0.52, nz = zt + 0.35 + rh * 0.45, k = last ? 1.5 : 1;
    b.coreE(b.lift(b.box(0, 0, 0, w, w, zt + 0.35, last ? PYRAMID : hip, rh * k, C_WOOD, C_ROOF, W_ASHLAR), zt));
    if (!well) b.coreE(b.box(0, 0.01 * i, 0, nw, nw, last ? zt + 0.3 : nz + 1.9, last ? PYRAMID : FLAT, last ? rh * k * 0.5 : 0, C_PLASTER, C_ROOF, W_HOUSE, i ? 0 : -1));
    if (!last) { zt = nz + 1.9; w *= 0.76; continue; }
    const tz = zt + 0.35 + rh * k;
    b.coreE(b.lift(b.cyl(0, 0, 0.2, tz + 1.1, CONE, 0.6, C_GOLD, C_GOLD, W_SMOOTH), tz - 0.35));
    b.coreE(b.lift(b.cyl(0, 0, 0.42, tz + 0.45, DOME, 0.25, C_GOLD, C_GOLD, W_SMOOTH), tz + 0.1));
  }
  // Lanterns at the eaves' corners.
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.coreE(b.lift(b.box(sx * (pw + 1.1), sy * (pw + 1.1), 0, 0.27, 0.27, PH + 0.02, FLAT, 0, C_GLOW, C_GLOW, W_GLOW), PH - 0.75));
  if (well) {
    b.coreE(b.cyl(0, 0, 1.7, z + 0.75, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
    b.coreE(b.lift(b.cyl(0, 0, 1.35, z + 0.8, FLAT, 0, C_WATER, C_WATER, W_WATER), z + 0.7));
    b.coreE(b.cyl(0, 0, 0.3, z + 1.5, DOME, 0.3, C_STONE, C_GLOW, W_ASHLAR));
  } else {
    b.coreE(b.box(0, -pw + 0.1, 0, 1.2, 0.55, z + 0.7, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
    b.coreE(b.cyl(0, -pw + 0.15, 0.45, z + 2.0, DOME, 0.45, C_STONE, C_GLOW, W_GLYPH));
    for (const sx of [-1, 1]) b.coreE(b.box(sx * 0.85, -pw - 0.05, 0, 0.16, 0.16, z + 1.1, PYRAMID, 0.25, C_GLOW, C_GLOW, W_GLOW));   // candles
  }
  // The path out of the front: gateways over it, lanterns beside it.
  const y0 = -(pw + 3);
  b.street(0, y0 + 0.4, 0, -15, 1.0);
  const gates = s.variant === 1 ? 3 : s.parts >= 3 ? 1 : 0;
  for (let i = 0; i < gates; i++) {
    const y = y0 - 2.2 - i * 2.6, h = 4.3, ok = [-1, 1].map(sx => group(b, sx * 2.1, y, 0.45, [b.cyl(sx * 2.1, y, 0.32, h, FLAT, 0, C_DYED, C_DYED, W_SMOOTH), b.cyl(sx * 2.1, y, 0.46, 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)], 3, 0.1));
    if (ok[0] && ok[1]) {
      b.coreE(b.lift(b.box(0, y, 0, 3.0, 0.42, h + 0.5, FLAT, 0, C_DYED, C_DYED, W_SMOOTH), h));
      b.coreE(b.lift(b.box(0, y, 0, 2.5, 0.2, h - 0.65, FLAT, 0, C_DYED, C_DYED, W_SMOOTH), h - 1.05));
    }
  }
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) { const y = y0 - 0.9 - i * 2.6; group(b, sx * 2.6, y, 0.5, lantern(b, sx * 2.6, y, 1.3), 3, 0); }
  // A sacred pool with stepping stones, and the stream running from it.
  const pool = () => {
    const side = b.r() < 0.5 ? -1 : 1, r = b.ab(2.0, 2.6), x = side * (pw + 2.6 + r), y = b.ab(-0.5, 2.2), es: Elem[] = [];
    es.push(b.open(b.cyl(x, y, r + 0.45, 0.3, FLAT, 0, C_ROCK, C_ROCK, W_ROCK)), b.open(b.cyl(x, y, r, 0.36, FLAT, 0, C_WATER, C_WATER, W_WATER)));
    for (let i = 0; i < 3; i++) es.push(b.open(b.cyl(x - r * 0.6 + i * r * 0.6, y - 0.3 + (i & 1) * 0.5, 0.36, 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ROCK)));
    for (let i = 0; i < 3; i++) { const a = b.r() * TAU; es.push(b.open(b.cyl(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75, 0.42, 0.42, FLAT, 0, C_LEAF, C_LEAF, W_LEAF))); }
    if (!group(b, x, y, r + 0.45, es, 1.2, 0)) return;
    let px = x, py = y + r * 0.7, a = Math.PI / 2 - side * 0.35;
    for (let i = 0; i < 4; i++) {
      const nx = px + Math.cos(a) * 1.9, ny = py + Math.sin(a) * 1.9, mx = (px + nx) / 2, my = (py + ny) / 2;
      if (!dry(b, mx, my, 1)) break;
      b.k.decor(b.open(b.box(mx, my, a, 1.15, 0.62, 0.2 - i * 0.02, FLAT, 0, C_WATER, C_WATER, W_WATER)), 1);
      px = nx; py = ny; a += b.ab(-0.55, 0.55);
    }
  };
  // Prayer flags from the eaves to tall poles.
  const flags = () => {
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      if (b.r() < 0.3) continue;
      const x = sx * (pw + 6.2), y = sy * (pw + 3.4);
      if (dry(b, x, y, 0.8) && group(b, x, y, 0.5, [b.cyl(x, y, 0.19, 4.4, DOME, 0.25, C_WOOD, C_GOLD, W_SMOOTH)], 2, 0))
        strung(b, sx * (pw + 1.3), sy * (pw + 1.0), PH, x, y, 4.2, 0.8, 5, 0.05, 0.62, C_DYED, W_CARVED, 2);
    }
  };
  if (well || b.r() < 0.45) pool();
  if (b.r() < 0.65) flags();
  some(b, 1 + s.parts % 2, [
    () => {   // Stone foxes sitting either side of the steps.
      for (const sx of [-1, 1]) {
        const x = sx * (pw + 0.6), y = -(pw + 2.9), F = C_FIG, S = W_SMOOTH;
        group(b, x, y, 0.8, [b.box(x, y, 0, 0.7, 0.9, 0.8, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), b.lift(b.box(x, y + 0.25, 0, 0.4, 0.55, 1.6, GABLE, 0.2, F, F, S), 0.8), b.lift(b.box(x, y - 0.25, 0, 0.32, 0.28, 2.1, FLAT, 0, F, F, S), 0.8),
          b.lift(b.box(x, y - 0.4, 0, 0.3, 0.42, 2.6, FLAT, 0, F, F, S), 2.05), b.lift(b.box(x - 0.2, y - 0.25, 0, 0.1, 0.12, 2.6, PYRAMID, 0.42, F, F, S), 2.5), b.lift(b.box(x + 0.2, y - 0.25, 0, 0.1, 0.12, 2.6, PYRAMID, 0.42, F, F, S), 2.5),
          b.lift(b.cyl(x, y + 0.85, 0.24, 2.1, DOME, 0.4, C_LIGHT, C_LIGHT, S), 0.8)], 3, 0);
      }
    },
    () => {   // Offerings on the terrace: bowls, jars, a heap of coins.
      for (let i = 0, n = b.int(4, 6); i < n; i++) {
        const x = (i & 1 ? 1 : -1) * b.ab(1.2, pw - 0.5), y = -pw + b.ab(-0.3, 0.6), k = i % 3;
        b.coreE(k === 0 ? b.cyl(x, y, 0.4, z + 0.12, CONE, 0.35, C_GOLD, C_GOLD, W_SMOOTH) : k === 1 ? b.cyl(x, y, 0.28, z + 0.6, DOME, 0.15, C_ROOF2, C_ROOF2, W_SMOOTH) : b.box(x, y, 0.4, 0.34, 0.28, z + 0.4, FLAT, 0, C_DYED, C_DYED, W_SMOOTH));
      }
    },
    () => {   // A bell in its own frame.
      for (const sx of b.r() < 0.5 ? [-1, 1] : [1, -1]) { const x = sx * (pw + 4.4), y = 0; if (group(b, x, y, 1.3, [b.box(x - 1.1, y, 0, 0.2, 0.2, 2.9, FLAT, 0, post, post, W_SMOOTH), b.box(x + 1.1, y, 0, 0.2, 0.2, 2.9, FLAT, 0, post, post, W_SMOOTH),
        b.lift(b.box(x, y, 0, 1.6, 0.8, 3.1, GABLE, 0.8, C_WOOD, C_ROOF, W_ASHLAR), 2.85), b.lift(b.cyl(x, y, 0.55, 2.3, DOME, 0.3, C_GOLD, C_GOLD, W_SMOOTH), 1.0)])) break; }
    },
    () => henge(b, b.int(6, 8), pw + 6.5, 1.9, false),
  ]);
  b.k.clear(pw + 5);
}

// ---- the crystal spire ----------------------------------------------------------------------------
/**
 * Crystal burst out of split rock: one great shard (two for the Twin Spires) with lesser ones shouldering
 * against it, slabs of rock thrown up round it, light in the cracks of the ground, shards that hang in the air
 * round it, outlying clusters; some with a miners' camp, a ring of rune stones or crystal arches.
 */
export function crystalSpire(b: LmB, s: LandmarkSpec, sc: number) {
  const slim = /needle|column|pillar/i.test(s.name), glass = /glass|prism|crystal/i.test(s.name), X = W_CRYSTAL, C = C_CRYSTAL;
  const H = b.ab(17.5, 22.5) * sc * (slim ? 1.1 : 1), r0 = b.ab(1.8, 2.3) * (slim ? 0.85 : 1);
  // A shard: six-sided ones turn a flat face or an edge to the eye, round ones are the plain old kind.
  const shard = (x: number, y: number, r: number, h: number, tip: number, a = b.r() * Math.PI) => b.r() < 0.45
    ? b.box(x, y, a, r, r * 0.8, h - tip, PYRAMID, tip, C, C, X) : b.cyl(x, y, r, h - tip, CONE, tip, C, C, X);
  const mains: [number, number][] = s.twin ? [[-(r0 + 0.5), 0.82], [r0 + 0.5, 1]] : [[0, 1]];
  for (const [x, k] of mains) {
    b.core(b.cyl(x, 0, r0, H * k * 0.72, CONE, H * k * 0.28, C, C, X), x, 0, 3.4);
    // A collar of long shards grown against it, so it narrows in steps.
    const m = 4, a0 = b.r() * TAU;
    for (let i = 0; i < m; i++) {
      const a = a0 + (i + b.ab(-0.2, 0.2)) / m * TAU, r = r0 * b.ab(0.5, 0.68), d = r0 * 0.85, h = H * k * b.ab(0.42, 0.74);
      b.coreE(shard(x + Math.cos(a) * d, Math.sin(a) * d, r, h, r * b.ab(2.6, 3.4)));
    }
  }
  // Lesser shards leaning out of the rock round it.
  const ns = 4 + s.parts + (glass ? 2 : 0), a1 = b.r() * TAU, e0 = s.twin ? r0 + 1.6 : r0 + 0.9;
  for (let i = 0; i < ns; i++) {
    const a = a1 + (i + b.ab(-0.3, 0.3)) / ns * TAU, d = e0 + b.ab(0, 1.6), r = b.ab(0.55, 1.05), h = b.ab(3, H * 0.34);
    b.coreE(shard(Math.cos(a) * d, Math.sin(a) * d, r, h, r * b.ab(2.2, 3.2)));
  }
  // The split rock: slabs thrown up round the hole, highest at the back, a gap at the front.
  const nk = b.int(5, 6), k0 = -Math.PI / 2 + 0.75;
  for (let i = 0; i < nk; i++) {
    const a = k0 + i / (nk - 1) * (TAU - 1.5) + b.ab(-0.1, 0.1), d = e0 + b.ab(1.9, 2.5), x = Math.cos(a) * d, y = Math.sin(a) * d, h = b.ab(1.6, 3.0) + 1.8 * Math.max(0, Math.sin(a)), hl = b.ab(1.2, 1.8);
    b.core(b.box(x, y, a + Math.PI / 2 + b.ab(-0.25, 0.25), hl, b.ab(0.9, 1.3), h * 0.45, PYRAMID, h * 1.1, C_ROCK, C_ROCK, W_ROCK), x, y, 1.6);
    b.coreE(b.box(x * 0.94 + b.ab(-0.7, 0.7), y * 0.94 + b.ab(-0.7, 0.7), a + b.ab(-0.5, 0.5), hl * 0.7, 0.8, h * 0.9, RUIN, 0, C_ROCK, C_ROCK, W_ROCK));
  }
  b.coreE(b.cyl(0, 0, e0 + 1.3, 0.7, DOME, 0.7, C_ROCK, C_ROCK, W_ROCK));
  // Light in the cracks running out from it.
  for (let i = 0, n = b.int(3, 5), g0 = b.r() * TAU; i < n; i++) {
    let a = g0 + i / n * TAU, x = Math.cos(a) * (e0 + 2.6), y = Math.sin(a) * (e0 + 2.6);
    for (let j = 0; j < 3; j++) {
      const l = b.ab(0.8, 1.2), x1 = x + Math.cos(a) * l * 2, y1 = y + Math.sin(a) * l * 2, mx = (x + x1) / 2, my = (y + y1) / 2;
      if (!dry(b, mx, my, 1.1)) break;
      b.k.decor(b.open(b.box(mx, my, a, l + 0.08, 0.24 - j * 0.05, 0.1, FLAT, 0, C, C, s.glowK > 0 ? W_GLOW : X)), 1);
      x = x1; y = y1; a += b.ab(-0.7, 0.7);
    }
  }
  // Shards hanging in the air round it: a point above, a point below.
  for (let i = 0, n = b.int(3, 4), f0 = b.r() * TAU; i < n; i++) {
    const a = f0 + i / n * TAU, d = e0 + b.ab(1.4, 3.2), x = Math.cos(a) * d, y = Math.sin(a) * d, z = H * b.ab(0.34, 0.62), r = b.ab(0.55, 0.95);
    b.coreE(b.lift(b.cyl(x, y, r, z + r * 0.8, CONE, r * 2.6, C, C, X), z));
    b.coreE(b.lift(b.cyl(x, y, r * 0.5, z + 0.05, FLAT, 0, C, C, X), z - r * 1.1));
  }
  // Outlying clusters, each round a taller one.
  for (let c = 0, nc = b.int(3, 5); c < nc; c++) {
    const a = b.r() * TAU, d = b.ab(8.2, 12.5), cx = Math.cos(a) * d, cy = Math.sin(a) * d, h = b.ab(2.2, 4.6), es = [b.cyl(cx, cy, 1.15, 0.3, DOME, 0.35, C_ROCK, C_ROCK, W_ROCK), b.cyl(cx, cy, 0.55, h * 0.6, CONE, h * 0.4, C, C, X)];
    for (let i = 0, m = b.int(2, 4); i < m; i++) { const t = b.r() * TAU, r = b.ab(0.25, 0.42); es.push(b.cyl(cx + Math.cos(t) * 0.7, cy + Math.sin(t) * 0.7, r, h * b.ab(0.2, 0.42), CONE, r * 2.4, C, C, X)); }
    group(b, cx, cy, 1.2, es, 2);
  }
  some(b, 1 + s.parts % 2, [
    () => {   // The miners' camp: a crane over the diggings, a cart of crystal.
      const a = b.r() * TAU, d = e0 + 6, x = Math.cos(a) * d, y = Math.sin(a) * d;
      group(b, x, y, 2.0, [b.box(x - 1, y - 0.7, 0, 0.16, 0.16, 4.2, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), b.box(x - 1, y + 0.7, 0, 0.16, 0.16, 4.2, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), b.lift(b.box(x - 1, y, Math.PI / 2, 1.1, 0.2, 4.5, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), 4.15),
        b.lift(b.box(x, y, 0, 1.7, 0.16, 4.75, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), 4.45), b.lift(b.box(x + 1.4, y, 0, 0.07, 0.07, 4.5, FLAT, 0, C_PLASTER, C_PLASTER, W_SMOOTH), 2.8), b.lift(b.cyl(x + 1.4, y, 0.42, 2.4, CONE, 0.6, C, C, X), 1.8),
        b.box(x + 1.0, y - 0.1, 0, 0.8, 0.5, 0.95, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), b.box(x + 0.8, y - 0.1, 0, 0.3, 0.3, 1.0, PYRAMID, 0.7, C, C, X)]);
      camp(b, e0 + 5, e0 + 8);
    },
    () => { const n = b.int(6, 8), rr = e0 + 5.6, r1 = b.r() * TAU; for (let i = 0; i < n; i++) { const a = r1 + i / n * TAU, x = Math.cos(a) * rr, y = Math.sin(a) * rr; group(b, x, y, 0.6, [b.box(x, y, a + Math.PI / 2, 0.6, 0.36, b.ab(2.2, 3.0), GABLE, 0.4, C_STONE, C_STONE_TOP, W_GLYPH)], 3); } },
    () => {   // Crystals meeting overhead in little arches.
      for (let i = 0, a = b.r() * TAU; i < 2; i++, a += b.ab(2, 3)) {
        const x = Math.cos(a) * (e0 + 6), y = Math.sin(a) * (e0 + 6), t = a + Math.PI / 2, es: Elem[] = [];
        for (const q of [-1, 1]) for (let j = 0; j < 4; j++) { const o = q * (1.7 - j * j * 0.17), z0 = j * 0.85, e = b.box(x + Math.cos(t) * o, y + Math.sin(t) * o, t, 0.42, 0.42 - j * 0.04, z0 + 1.0, j === 3 ? PYRAMID : FLAT, 0.5, C, C, X); es.push(j ? b.lift(e, z0) : e); }
        group(b, x, y, 2, es);
      }
    },
  ]);
  b.rubble(3 + s.parts, e0 + 3.4, e0 + 7, C_ROCK, W_ROCK);
  b.k.clear(e0 + 5);
}

// ---- the dwarven gate -----------------------------------------------------------------------------
/**
 * A gate in a cliff of its own: a dressed front with a door for giants, a dwarf king's face, a stepped gable
 * with a hammer, a row of kings or a lit gallery over it; two colossal guardians, braziers, a wide stair and
 * the old road; pines, windows, chimneys or a waterfall on the rock.
 */
export function dwarvenGate(b: LmB, s: LandmarkSpec, sc: number) {
  const dw = b.ab(4.8, 5.8), dh = b.ab(6.8, 8.0) * sc, RH = Math.max(b.ab(17, 21) * sc, dh + 9.5), gh = dh + 2.4, L = dw / 2 + 1.6, rune = s.glowK > 0 ? W_GLYPH : W_ASHLAR;
  // The cliff: a tall middle, broken shoulders stepping down either side, a rounded summit.
  b.core(b.box(0, 5.6, 0, L + 2.2, 3.0, RH * 0.9, RUIN, 0, C_ROCK, C_ROCK, W_ROCK), 0, 5.6, 4);
  const px = b.ab(1.2, 2.4) * (b.r() < 0.5 ? -1 : 1);
  b.coreE(b.cyl(-px, 6.2, 3.0, RH * 1.02, RUIN, 0, C_ROCK, C_ROCK, W_ROCK));
  b.coreE(b.cyl(px, 6.6, 2.5, RH * 1.06, DOME, RH * 0.12, C_ROCK, C_ROCK, W_ROCK));
  const crag: [number, number, number][] = [];
  for (const sx of [-1, 1]) {
    const x = sx * (L + 3.4), y = b.ab(4.8, 5.8), h = RH * b.ab(0.55, 0.72), x2 = sx * (L + 5.4), h2 = h * b.ab(0.5, 0.65);
    b.core(b.box(x, y, sx * b.ab(0.1, 0.3), 2.5, 2.7, h, RUIN, 0, C_ROCK, C_ROCK, W_ROCK), x, y, 2.7);
    b.core(b.cyl(x2, y - 0.4, 2.1, h2, DOME, 1.3, C_ROCK, C_ROCK, W_ROCK), x2, y - 0.4, 2.1);
    crag.push([x, y, h * 0.6], [x2, y - 0.4, h2 + 1.0]);
  }
  // The dressed front: the door, its rune lintel, a frieze, great pilasters.
  b.core(b.box(0, 2.0, 0, L, 1.0, gh, FLAT, 0, C_STONE, C_STONE_TOP, W_GATE, -1), 0, 2, 2);
  b.coreE(b.lift(b.box(0, 0.95, 0, L + 0.35, 0.2, gh + 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), gh));
  b.coreE(b.box(0, 2.1, 0, L - 0.05, 0.95, gh + 0.52, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
  for (const sx of [-1, 1]) {
    const x = sx * (L + 0.75);
    b.core(b.box(x, 1.5, 0, 1.0, 1.15, 1.6, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, 1.5, 1.1);
    b.coreE(b.box(x, 1.6, 0, 0.78, 0.95, gh + 1.6, FLAT, 0, C_STONE, C_STONE_TOP, rune));
    b.coreE(b.lift(b.box(x, 1.6, 0, 1.05, 1.2, gh + 2.2, PYRAMID, 1.5, C_STONE, s.wear < 0.4 ? C_GOLD : C_STONE_TOP, W_ASHLAR), gh + 1.5));
  }
  const z = gh + 0.5, F = C_FIG, S = W_SMOOTH, hang = (x: number, y: number, hl: number, hw: number, z0: number, z1: number, c: number, pat: number, roof = FLAT, rh = 0) => b.coreE(b.lift(b.box(x, y, 0, hl, hw, z1, roof, rh, c, c, pat), z0));
  /** Standing on the front itself (within its footprint). */
  const stand = (y: number, hl: number, hw: number, z1: number, c: number, pat: number, roof = FLAT, rh = 0) => b.coreE(b.box(0, y, 0, hl, hw, z1, roof, rh, c, c, pat));
  if (s.variant === 0) {
    // The face of a dwarf king looking out of the rock, his beard parted over the door.
    const k = Math.min(1.15, (RH * 0.95 - z) / 6.6), y = 2.0;
    stand(y, 2.5 * k, 0.94, z + 5.2 * k, F, W_ROCK);
    for (const sx of [-1, 1]) {
      hang(sx * 1.15 * k, y - 0.95, 0.75 * k, 0.3, z + 3.9 * k, z + 4.5 * k, F, S);             // brow
      hang(sx * 1.1 * k, y - 0.98, 0.42 * k, 0.12, z + 3.3 * k, z + 3.8 * k, C_GLOW, W_GLOW);     // eye
      hang(sx * 0.95 * k, y - 1.2, 0.85 * k, 0.42, z + 1.7 * k, z + 2.35 * k, C_LIGHT, W_WOOD);   // moustache
      hang(sx * 1.55 * k, y - 0.95, 0.5 * k, 0.35, z - 2.0, z + 2.0 * k, C_LIGHT, W_WOOD);        // beard braids, down past the lintel
      hang(sx * 1.55 * k, y - 0.98, 0.56 * k, 0.4, z - 1.2, z - 0.8, C_GOLD, S);
      hang(sx * 2.9 * k, y, 0.4 * k, 0.5, z + 4.6 * k, z + 7.0 * k, C_LIGHT, S, PYRAMID, 0.8);    // horns
    }
    hang(0, y - 1.15, 0.45 * k, 0.55, z + 2.4 * k, z + 3.8 * k, C_STONE_TOP, S);                           // nose
    hang(0, y - 1.12, 0.92 * k, 0.4, z - 0.7, z + 1.65 * k, C_LIGHT, W_WOOD);                    // beard
    hang(0, y, 2.75 * k, 1.2, z + 4.7 * k, z + 5.6 * k, C_GOLD, W_GLYPH);                        // crown
    stand(y, 1.9 * k, 0.9, z + 6.4 * k, C_GOLD, S, PYRAMID, 1.0);
  } else if (s.variant === 1) {
    // A stepped gable, a great hammer standing on it.
    for (let i = 0; i < 3; i++) stand(2.05, L * (0.86 - i * 0.24), 0.92 - i * 0.1, z + (i + 1) * 1.5, C_STONE, i === 0 ? W_CARVED : i === 1 ? W_GLYPH : W_ASHLAR);
    stand(2.05, 0.24, 0.24, z + 7.2, C_WOOD, S);
    hang(0, 1.9, 1.35, 0.6, z + 6.4, z + 7.7, C_GOLD, W_ASHLAR);
  } else if (s.variant === 2) {
    // Three kings in a row on a ledge, under a lintel of their own.
    stand(2.1, L * 0.95, 1.0, z + 0.7, C_STONE, W_GLYPH);
    for (let i = -1; i <= 1; i++) for (const e of dwarf(b, i * L * 0.6, 2.1, z + 0.7, i ? 4.4 : 5.2, i || 1, i === 0, i !== 0)) b.coreE(e);
  } else {
    // A lit gallery, and towers either side of it.
    stand(2.05, L * 0.8, 0.95, z + 4.22, C_STONE, W_ASHLAR);
    for (let i = 0; i < 4; i++) hang((i - 1.5) * L * 0.36, 1.1, 0.42, 0.2, z + 1.0, z + 2.6, C_GLOW, W_GLOW, GABLE, 0.4);
    b.coreE(b.lift(b.box(0, 1.9, 0, L * 0.88, 1.25, z + 4.2, CRENEL, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z + 3.6));
    for (const sx of [-1, 1]) {
      b.coreE(b.cyl(sx * (L + 2.7), 2.6, 1.35, gh + 5.2, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE));
      b.coreE(b.lift(b.cyl(sx * (L + 2.7), 2.6, 1.7, gh + 6.4, CRENEL, 0, C_STONE, C_STONE_TOP, W_ASHLAR), gh + 5.1));
    }
  }
  // The guardians.
  const FH = b.ab(6.8, 8.2) * sc, axe = b.r() < 0.5, horned = b.r() < 0.6, gx = L + 3.6;
  for (const sx of [-1, 1]) {
    const x = sx * gx, y = -0.9;
    b.core(b.box(x, y, 0, FH * 0.32, FH * 0.29, 1.5, FLAT, 0, C_STONE, C_STONE_TOP, W_CARVED), x, y, FH * 0.32);
    for (const e of dwarf(b, x, y, 1.5, FH, -sx, axe, horned)) b.coreE(e);
  }
  // The stair, the braziers, the road.
  for (let i = 0; i < 3; i++) b.coreE(slab(b, 0, 0.5 - i * 0.75, 0, dw / 2 + 0.9 + i * 0.35, 0.55, 0.62 - i * 0.2));
  for (const sx of [-1, 1]) group(b, sx * (dw / 2 + 1.0), -3.3, 0.85, fire(b, sx * (dw / 2 + 1.0), -3.3, 0, 1.7, 0.85), 3, 0);
  b.street(0, -1.6, 0, -15, 1.5);
  // On and about the rock.
  some(b, 1 + s.parts % 3, [
    () => {   // Pines that found a hold up there.
      for (const [x, y, h] of crag) if (b.r() < 0.8) {
        b.coreE(b.cyl(x, y, 0.2, h + 2.2, FLAT, 0, C_BARK, C_BARK, W_BARK));
        for (let i = 0; i < 2; i++) b.coreE(b.lift(b.cyl(x, y, 1.15 - i * 0.35, h + 2.0 + i * 1.3, CONE, 1.9, C_LEAF, C_LEAF, W_LEAF), h + 1.6 + i * 1.3));
      }
    },
    () => {   // Windows of the halls inside.
      for (let i = 0; i < 6; i++) { const sx = i & 1 ? 1 : -1, x = sx * (L + b.ab(2.4, 4.6)), z0 = b.ab(3.2, crag[i & 1 ? 2 : 0][2] - 1.2); b.coreE(b.lift(b.box(x, 3.0 - 0.1 * i % 0.3, 0, 0.34, 0.9, z0 + 0.85, GABLE, 0.3, C_GLOW, C_GLOW, W_GLOW), z0)); }
    },
    () => {   // A forge's chimneys, still warm.
      for (const o of [-1.6, 0.4]) { const x = o + b.ab(-0.4, 0.4); b.coreE(b.cyl(x, 6.6, 0.7, RH * 1.24, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE)); b.coreE(b.lift(b.cyl(x, 6.6, 0.5, RH * 1.24 + 0.12, CONE, 0.9, C_GLOW, C_GLOW, W_GLOW), RH * 1.24 - 0.1)); }
    },
    () => {   // Water falling from the shoulder into a basin.
      const i = b.r() < 0.5 ? 0 : 2, sx = i ? 1 : -1, x = sx * (L + 6.4), y = crag[i + 1][1] - 2.4;
      b.coreE(b.box(x, y + 0.7, 0, 0.7, 0.9, crag[i + 1][2] + 0.2, FLAT, 0, C_WATER, C_WATER, W_WATER));
      b.coreE(b.open(b.cyl(x, y - 0.9, 1.7, 0.4, FLAT, 0, C_ROCK, C_ROCK, W_ROCK)));
      b.coreE(b.open(b.cyl(x, y - 0.9, 1.3, 0.46, FLAT, 0, C_WATER, C_WATER, W_WATER)));
    },
    () => {   // Rails out of the mountain and a cart left on them.
      const x = dw / 2 + 3.2, y = -7;
      group(b, x, y, 1.4, [b.box(x, y, 1.2, 1.1, 0.7, 1.3, FLAT, 0, C_WOOD, C_WOOD, W_PLANK), b.cyl(x, y, 0.55, 1.3, CONE, 0.6, C_GOLD, C_GOLD, W_SMOOTH), b.box(x - 1.3, y - 0.9, 0.3, 0.4, 0.4, 0.8, FLAT, 0, C_WOOD, C_WOOD, W_PLANK)]);
    },
  ]);
  // Waymarks along the road.
  for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) { const x = sx * 3, y = -5.6 - k * 3.2; group(b, x, y, 0.6, b.r() < s.wear * 0.5 ? [b.box(x, y, 0, 0.5, 0.5, 0.9, RUIN, 0, C_STONE, C_STONE_TOP, W_ASHLAR)] : [b.box(x, y, 0, 0.45, 0.45, 2.2, PYRAMID, 0.6, C_STONE, C_STONE_TOP, rune)], 3); }
  b.rubble(3 + s.parts, L + 5, L + 9, C_ROCK, W_ROCK);
  b.k.clear(6);
}
