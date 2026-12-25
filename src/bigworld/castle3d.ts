// The outside of castles and castle ruins: walls, towers, wards and the keep (laid out for structures.ts).
// structures.ts imports this file, so its exports may only be used inside functions, never at module load.
//
// Todd 2026-12-24 ("make all the landmarks castles towns bigger and better with more interesting details"):
// a castle is a curtain wall with buttresses, banners and timber hoardings, a gatehouse with an arch over the
// road and a raised portcullis, wards with a chapel, a great hall, stables and a smithy, and a keep in steps:
// plinth, main block, upper hall, turrets, flank towers joined to it by bridges, and the great tower. Each
// style (STYLE_LOOK) builds its own: domes and minarets in the sand, crystal spires on the ice, leafy
// galleries and round keeps for the elves, horns and thorns in the dark, lighthouses by the sea. A ruin is the
// same castle long after: half its great tower lies across the ward, and trees grow in the keep.
//
// What hangs over open ground (z0 > 0) is dear to draw: the renderer repaints its whole height at every step across it,
// and creeps along behind it. So only what must hang does (the wall over the gate, pennants, a ruin's broken arches);
// parapets, corbels, banners, the bridges' arches and the portcullis are drawn on the faces (castleAt).
//
// Local frame of the layout: `a` tiles out toward the gate, `b` tiles to the side of it.
import { ihash } from './noise';
import {
  BOX, C_ARMS, C_BANNER, C_BARK, C_CRYSTAL, C_FIG, C_GLASS, C_GLOW, C_GOLD, C_IRON, C_LEAF, C_LIGHT, C_MOSS, C_PLASTER, C_PLASTER2, C_ROCK, C_ROOF, C_ROOF2,
  C_SLIT, C_SNOW, C_STONE, C_STONE_TOP, C_TIMBER, C_TOWER_ROOF, C_TRIM, C_WATER, C_WOOD, CODE_STREET, CODE_YARD, CONE, CRENEL, CYL, DIRS, DOME, FLAT, GABLE, HIP,
  PYRAMID, RUIN, STYLE_LOOK, WALLTOP, W_ASHLAR, W_CORAL, W_CRAFT, W_CRYSTAL, W_CURTAIN, W_GLOW, W_GLYPH, W_HOUSE, W_KEEP, W_LEAF, W_ROCK, W_SMOOTH, W_WATER, W_WOOD,
  box, cyl, disc, gateScore, overlap, place, rgbOut, rnd, street, type Ctx, type Elem, type Gate,
} from './structures';

/**
 * Castle growth (IDLE-45): tier 0 (region level < 20) one curtain wall, a gatehouse and a keep; tier 1 (< 40) a bigger
 * wall that follows the land in shorter steps, a second ring round the keep, square towers along the wall and a
 * higher keep; tier 2 huge, with tall spires, a forecourt before the gate and (castles of any style) black stone.
 * One general rule for every castle: the numbers per tier, not per place.
 */
export const CASTLE_TIER_AT = [20, 40];
export const castleTierOf = (level: number) => level >= CASTLE_TIER_AT[1] ? 2 : level >= CASTLE_TIER_AT[0] ? 1 : 0;
/**
 * R wall radius, nv corners, split pieces per side, wallH; tr/th/trh corner towers (radius, height, roof); gh gatehouse;
 * kd/khs/kh keep (distance behind the middle, half size, height); kt/kth/ktrh its turrets; gt/gth/gtrh the great tower.
 */
export const CASTLE_TIERS = [
  { R: 25, nv: 8, split: 3, wallH: 7.5, tr: 2.8, th: 13, trh: 5, gh: 14.5, kd: 10, kh: 16, khs: 6, kt: 1.8, kth: 21, ktrh: 5, gt: 3.0, gth: 28, gtrh: 8.5 },
  { R: 30, nv: 8, split: 5, wallH: 8.5, tr: 3.1, th: 16, trh: 6.5, gh: 18, kd: 11.5, kh: 21, khs: 7, kt: 2.0, kth: 28, ktrh: 6.5, gt: 3.4, gth: 38, gtrh: 11 },
  { R: 34, nv: 12, split: 5, wallH: 10, tr: 3.2, th: 20, trh: 9, gh: 23, kd: 13, kh: 26, khs: 7.8, kt: 2.2, kth: 36, ktrh: 9.5, gt: 3.8, gth: 48, gtrh: 14 },
];
/** Half the gate's opening (tiles). */
const GATE_HALF = 2.6;
/** Headroom under the raised portcullis, and the crown of the arch over it. */
const GATE_CLEAR = 3.3, ARCH = 5.2;

/** The style's number, carried in the low three bits of an element's seed (castleBegin reads it back). */
const STYLES = ['stone', 'sand', 'ice', 'elven', 'dark', 'sea', 'ruin'];
const STONE = 0, SAND = 1, ICE = 2, ELVEN = 3, DARK = 4, SEA = 5, RUINED = 6;

export function castleLayout(c: Ctx, R: number, ruined: boolean, ct = 0, style = 'stone') {
  // The gate faces the most open approach (a road counts double).
  const scored = DIRS.map(([dx, dy], k) => ({ dx, dy, s: gateScore(c, dx, dy, R) + (k === c.h % 4 ? 0.5 : 0) })).sort((a, b) => b.s - a.s);
  const g0 = scored[0];
  const gates: Gate[] = [{ u: g0.dx * R, v: g0.dy * R, dx: g0.dx, dy: g0.dy }];
  (c as unknown as { gates: Gate[] }).gates = gates;
  street(c, 0, 0, g0.dx * (R + 7), g0.dy * (R + 7), 2.1);
  disc(c, 0, 0, 3.2, CODE_STREET, true);
  const b = new Mason(c, g0.dx, g0.dy, R, ct, ruined ? RUINED : Math.max(0, STYLES.indexOf(style)), style);
  if (ruined) ruinedCastle(b); else castle(b);
  disc(c, 0, 0, R + 4, CODE_YARD);
}

/** One piece of a wall as it was placed, with its outward direction. */
interface Piece { e: Elem; nx: number; ny: number; edge: number; joint: boolean }

/** The builder: the layout's frame, seeds, and how pieces are stood, stacked and hung. */
class Mason {
  readonly h: number;
  readonly T: (typeof CASTLE_TIERS)[number];
  readonly look: { slim: number; spire: number };
  private n = 0;
  constructor(readonly c: Ctx, readonly gx: number, readonly gy: number, readonly R: number, readonly ct: number, readonly si: number, style: string) {
    this.h = c.h; this.T = CASTLE_TIERS[ct]; this.look = STYLE_LOOK[style] ?? STYLE_LOOK.stone;
  }
  /** Local (u, v) of `a` out toward the gate, `b` to its side. */
  u(a: number, b: number) { return this.gx * a - this.gy * b; }
  v(a: number, b: number) { return this.gy * a + this.gx * b; }
  /** The next element seed: the style in its low bits, then room for HUNG, then the charge of the arms. */
  seed() { return ihash(this.h, this.n++, 0x4c3) & ~63 | (this.h >>> 11 & 3) << 4 | this.si; }
  /** A fixed random 0..1 (by number: adding a piece never reshuffles the rest). */
  r(k: number) { return rnd(this.h, k); }
  box(a: number, b: number, turn: number, hl: number, hw: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number, side = 0) {
    const x = Math.cos(turn), y = Math.sin(turn);
    return box(this.u(a, b), this.v(a, b), this.gx * x - this.gy * y, this.gy * x + this.gx * y, hl, hw, h, roof, rh, wall, roofc, pat, this.seed(), side);
  }
  cyl(a: number, b: number, r: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number) {
    return cyl(this.u(a, b), this.v(a, b), r, h, roof, rh, wall, roofc, pat, this.seed());
  }
  /** Stand e on its own ground; `ref`: its top level with one built from ref's ground. Null when it does not fit. */
  stand(e: Elem, steep: number, ref?: Elem, force = false): Elem | null {
    if (!place(this.c, e, steep, force)) return null;
    if (ref) e.h = Math.max(1, e.h + (ref.base - e.base) * 0.42);
    return e;
  }
  /** Stand e only where nothing solid is within `gap` of it (yard buildings, statues, rubble). */
  free(e: Elem, steep = 2.5, gap = 0.5): Elem | null {
    for (const o of this.c.elems) if (!o.open && overlap(e, o, gap)) return null;
    return this.stand(e, steep);
  }
  /** Build e up from inside `on`'s footprint (an upper storey, a turret on a tower). */
  stack(e: Elem, on: Elem): Elem {
    e.base = on.base; e.on = on.on ?? on; this.c.elems.push(e);
    return e;
  }
  /** Hang e from `on`, its underside z0 above on's ground. */
  hang(e: Elem, on: Elem, z0: number): Elem {
    e.z0 = z0; e.open = true;
    return this.stack(e, on);
  }
}

// ---- towers ---------------------------------------------------------------------------------------
/** A pole with a pennant in the castle's colours, from height z. */
function flag(m: Mason, on: Elem, z: number, k = 1) {
  const c = m.c, u = on.cx, v = on.cy;
  m.stack(cyl(u, v, 0.1, z + 2.9 * k, FLAT, 0, C_IRON, C_IRON, W_SMOOTH, m.seed()), on);
  // Every pennant of a castle flies on the same wind. (A sliver of a roof on it: the renderer shades what lies under a
  // hanging part by the hanging part's own top, and the spire's tiles would show a pale stripe under a flat one.)
  const w = rnd(c.h, 77) * Math.PI * 2, x = Math.cos(w), y = Math.sin(w), l = 1.15 * k;
  m.hang(box(u + x * (l + 0.05), v + y * (l + 0.05), x, y, l, 0.07, z + 2.8 * k, GABLE, 0.03, C_BANNER, C_BANNER, W_CRAFT, m.seed()), on, z + 1.5 * k);
}

/** A gold spike on a dome or a spire. */
const finial = (m: Mason, on: Elem, z: number, r = 0.2) => m.stack(cyl(on.cx, on.cy, r, z + 0.4, CONE, 1.3, C_GOLD, C_GOLD, W_SMOOTH, m.seed()), on);

/**
 * The top of a round tower in the castle's style, on a shaft of radius r standing h tall (its wall head at h):
 * what makes a castle its own from far off. `grand`: the keep's and gatehouse's, with more to them.
 */
function crown(m: Mason, on: Elem, r: number, h: number, rh: number, k: number, grand = false) {
  const u = on.cx, v = on.cy, S = m.look.spire;
  const drum = (rr: number, z1: number, roof: number, rise: number, wall = C_STONE, roofc = C_TOWER_ROOF, pat = W_KEEP) =>
    m.stack(cyl(u, v, rr, z1, roof, rise, wall, roofc, pat, m.seed()), on);
  switch (m.si) {
    case SAND: {
      // A minaret: a slimmer drum and a gilded dome.
      const d = r * 0.74, z = h + (grand ? 4.4 : 2.6);
      drum(d, z, DOME, d * 1.25);
      finial(m, on, z + d * 1.25);
      return;
    }
    case ICE:
      // Battlements round a spire of clear ice, smaller shards at its foot.
      drum(r * 0.66, h + 1.2, CONE, rh * S + 1.5, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL);
      if (grand) for (let q = 0; q < 3; q++) {
        const t = q * 2.1 + k;
        m.stack(cyl(u + Math.cos(t) * r * 0.62, v + Math.sin(t) * r * 0.62, r * 0.3, h + 0.6, CONE, rh * 0.62, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL, m.seed()), on);
      }
      return;
    case ELVEN:
      // Slim, a gilded gallery under a high leaf-green spire.
      drum(r * 0.72, h + 1.3, CONE, rh * S);
      if (grand) finial(m, on, h + 1 + rh * S);
      return;
    case DARK: {
      // A crown of thorns round a steep roof.
      const n = grand ? 6 : 4;
      for (let q = 0; q < n; q++) {
        const t = (q + 0.5) / n * Math.PI * 2;
        m.stack(box(u + Math.cos(t) * (r - 0.42), v + Math.sin(t) * (r - 0.42), Math.cos(t), Math.sin(t), 0.36, 0.36, h + 0.4, PYRAMID, grand ? 4.2 : 2.7, C_IRON, C_IRON, W_CURTAIN, m.seed()), on);
      }
      drum(r * 0.6, h + 0.8, CONE, rh * S);
      return;
    }
    case SEA: {
      // A lighthouse: a gallery, a lit lamp room, a blue dome.
      const d = r * 0.7;
      if (grand || k % 2 === 0) {
        drum(d, h + 1.9, FLAT, 0, C_GLOW, C_GLOW, W_GLOW);
        drum(d - 0.02, h + 1.9, DOME, d * 1.15, C_TOWER_ROOF, C_TOWER_ROOF, W_SMOOTH);
        finial(m, on, h + 1.9 + d * 1.1);
      } else drum(d, h + 1.4, DOME, d * 1.15);
      return;
    }
    default:
      // Stone: a pointed roof inside the battlements, some of them on a tall turret.
      if (grand || k % 2 === 0) drum(r * 0.86, h + 0.5, CONE, rh * S);
      else drum(r * 0.62, h + 2.4, CONE, rh * 0.85);
      if (grand) flag(m, on, h + rh * S);
  }
}

/** A round tower: a battered foot, the shaft, the style's crown. */
function tower(m: Mason, a: number, b: number, r0: number, h: number, rh: number, k: number, steep: number, grand = false, ref?: Elem, foot = true): Elem | null {
  const r = r0 * m.look.slim;
  const shaft = m.cyl(a, b, r, h, CRENEL, 0, C_STONE, C_TOWER_ROOF, W_CURTAIN);
  const e = m.stand(shaft, steep, ref, !!ref);
  if (!e) return null;
  // (The foot spreads only where it would not crowd the way past.)
  if (foot) m.hang(m.cyl(a, b, r + 0.4, 1.2, CONE, 1.9, C_STONE, C_STONE_TOP, W_CURTAIN), e, 0);
  crown(m, e, r, e.h, rh, k, grand);
  return e;
}

// ---- walls ----------------------------------------------------------------------------------------
/** A wall from (x0, y0) to (x1, y1) (local tiles), split where the land is too steep for one piece. */
function wall(m: Mason, x0: number, y0: number, x1: number, y1: number, ox: number, oy: number, h: number, thick: number, roof: number, edge: number, out: Piece[], joint = false, steep = 4) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 0.8) return;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const e = box(mx, my, x1 - x0, y1 - y0, len / 2 + 0.4, thick / 2, h, roof, 0, C_STONE, C_STONE_TOP, W_CURTAIN, m.seed());
  const s = (-(mx - ox) * e.ay + (my - oy) * e.ax) >= 0 ? 1 : -1;
  e.side = s;
  if (m.stand(e, steep)) { out.push({ e, nx: -e.ay * s, ny: e.ax * s, edge, joint }); return; }
  if (len <= 2.6) return;
  wall(m, x0, y0, mx, my, ox, oy, h, thick, roof, edge, out, joint, steep);
  wall(m, mx, my, x1, y1, ox, oy, h, thick, roof, edge, out, false, steep);
}

/** A ring of walls round (oa, 0), a flat side to the gate and the gate's gap cut out: its corners and pieces. */
function ring(m: Mason, oa: number, Rr: number, nv: number, split: number, h: number, thick: number, roof = WALLTOP, gap?: (k: number) => number) {
  const ox = m.u(oa, 0), oy = m.v(oa, 0), rot = Math.atan2(m.gy, m.gx) + Math.PI / nv;
  const pts: [number, number][] = [], out: Piece[] = [];
  for (let q = 0; q < nv; q++) { const t = rot + q / nv * Math.PI * 2, rr = Rr / Math.cos(Math.PI / nv) * 0.98; pts.push([ox + Math.cos(t) * rr, oy + Math.sin(t) * rr]); }
  const inGate = (u: number, v: number) => u * m.gx + v * m.gy > 0 && Math.abs(-u * m.gy + v * m.gx) < GATE_HALF + thick * 0.5;
  pts.forEach(([ax, ay], q) => {
    const [bx, by] = pts[(q + 1) % nv];
    for (let s = 0; s < split; s++) {
      const hk = gap ? gap(q * split + s) : 1;
      if (hk <= 0) continue;
      const at = (t: number): [number, number] => [ax + (bx - ax) * (s + t) / split, ay + (by - ay) * (s + t) / split];
      const [x0, y0] = at(0), [x1, y1] = at(1), [mx, my] = at(0.5);
      if (!inGate(mx, my) && !inGate(x0, y0) && !inGate(x1, y1)) { wall(m, x0, y0, x1, y1, ox, oy, h * hk, thick, roof, q, out, s > 0); continue; }
      // The piece that holds the gate: what is left of it either side of the gap.
      const n = 40;
      let run = -1;
      for (let k = 0; k <= n; k++) {
        const open = inGate(...at(k / n));
        if (!open && run < 0) run = k;
        if ((open || k === n) && run >= 0) {
          const e2 = open ? k - 1 : k;
          if (e2 > run) wall(m, ...at(run / n), ...at(e2 / n), ox, oy, h * hk, thick, roof, q, out);
          run = -1;
        }
      }
    }
  });
  return { pts, out };
}

/** Mark a face to carry the castle's banners (castleAt draws them on it). */
const HUNG = 8;

/** What the curtain wall carries: buttresses at its joints, banners, and the style's own work. */
function dressWall(m: Mason, pieces: Piece[], h: number, thick: number) {
  const far = thick / 2;
  pieces.forEach(({ e, nx, ny, edge, joint }, k) => {
    // A buttress over each joint, its head sloped back to the wall.
    if (joint) {
      const s = -e.hl + 0.4, u = e.cx + e.ax * s, v = e.cy + e.ay * s;
      const b = box(u + nx * (far + 0.3), v + ny * (far + 0.3), e.ax, e.ay, 0.6, 0.65, h * 0.66, PYRAMID, 1.3, C_STONE, C_STONE_TOP, W_CURTAIN, m.seed());
      if (m.stand(b, 3, e) && m.si === ICE) m.stack(cyl(b.cx, b.cy, 0.5, h * 0.4, CONE, h * 0.75, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL, m.seed()), b);
      if (m.si === DARK) m.stack(box(u, v, e.ax, e.ay, 0.4, 0.4, h + 0.3, PYRAMID, 2.4, C_IRON, C_IRON, W_CURTAIN, m.seed()), e);
    }
    if (e.hl < 1.6) return;
    const pick = (edge * 2 + k) % 3;
    if (pick === 0) { e.hs |= HUNG; return; }
    if (pick > 1 || e.cx * m.gx + e.cy * m.gy > m.R * 0.8) return;
    const on = (hl: number, hw: number, hh: number, roof: number, rh: number, wall: number, roofc: number, pat: number) =>
      m.stack(box(e.cx, e.cy, e.ax, e.ay, hl, hw, hh, roof, rh, wall, roofc, pat, m.seed()), e);
    // On the wall walk: a roofed timber gallery, a sentry's turret, or a kiosk under a little dome.
    if (m.si === STONE || m.si === DARK) on(e.hl * 0.72, far - 0.2, h + 1.9, GABLE, 1.5, C_WOOD, C_ROOF2, W_CRAFT);
    else if (m.si === ELVEN) on(e.hl * 0.72, far - 0.2, h + 2.1, GABLE, 1.7, C_LIGHT, C_TOWER_ROOF, W_KEEP);
    else if (m.si !== ICE) m.stack(cyl(e.cx, e.cy, far - 0.15, h + 2, DOME, 1.2, C_STONE, C_TOWER_ROOF, W_KEEP, m.seed()), e);
  });
}

/** A gate: two towers, and between them an arch over the road with a raised portcullis and a room over it. */
function gatehouse(m: Mason, a: number, r: number, h: number, rh: number, grand: boolean) {
  const lat = GATE_HALF + r * m.look.slim + 0.05, sides: Elem[] = [];
  for (const s of [-1, 1]) {
    const t = tower(m, a, lat * s, r, h, rh, s + 3, 4.5, grand, undefined, false) ?? tower(m, a, lat * s, r, h, rh, s + 3, 9, grand, undefined, false);
    if (t) sides.push(t);
  }
  // (Only the outer gate has its arch: one behind another is drawn twice over, and hardly seen.)
  if (sides.length < 2 || !grand) return sides;
  const on = sides[0].base > sides[1].base ? sides[0] : sides[1], top = 8.7;
  // One thin wall set back between the towers: the arch, the portcullis drawn up in it, the arms and the windows over
  // it are all drawn on its face (castleAt, side 4).
  m.hang(m.box(a, 0, Math.PI / 2, GATE_HALF + 0.35, 0.05, top, WALLTOP, 0, C_STONE, C_STONE_TOP, W_KEEP, -4), on, GATE_CLEAR);
  return sides;
}

// ---- the keep -------------------------------------------------------------------------------------
/**
 * Where the keep stands: straight back from the gate at full size if the ground allows, else the nearest spot
 * that does, off the gate's road, smaller and on rougher ground only as it must: a castle always has its keep.
 */
function keepSite(m: Mason, hs0: number, kd: number, h: number, roof: number): { e: Elem; a: number; b: number; hs: number } | null {
  const R = m.R, spots: [number, number, number][] = [];
  for (let a = -R; a <= R; a += 1.5) for (let b = -R; b <= R; b += 1.5) {
    if (Math.hypot(a, b) < R * 0.97) spots.push([a, b, Math.hypot(a + kd, b * 1.1)]);
  }
  spots.sort((x, y) => x[2] - y[2]);
  spots.unshift([-kd, 0, 0]);
  // (On a cramped site it may take in a stretch of the curtain wall.)
  for (const [steep, crowd] of [[4.5, false], [8, false], [8, true], [14, true], [30, true]] as [number, boolean][]) for (const k of steep < 14 ? [1, 0.85, 0.7, 0.55] : [0.7, 0.55, 0.42, 0.3]) {
    const hs = hs0 * k, w = hs + 0.8;
    for (const [a, b] of spots) {
      if (!crowd && Math.hypot(a, b) > R * 0.8) continue;
      // Clear of the middle, where the party comes in, and of the road from it to the gate.
      if (a + w > -3.6 && Math.abs(b) < w + 3.4) continue;
      const e = m.box(a, b, 0, w, w, h, roof, 0, C_STONE, C_STONE_TOP, W_CURTAIN);
      if (!crowd && m.c.elems.some(o => !o.open && overlap(e, o, 0.3))) continue;
      if (m.stand(e, steep, undefined, true)) { e.vital = true; return { e, a, b, hs }; }
    }
  }
  return null;
}

function keep(m: Mason) {
  const { T, si, ct } = m, site = keepSite(m, T.khs, T.kd, 3.2, FLAT);
  if (!site) return;
  const { e: foot, a: ka, b: kb, hs } = site, sc = hs / T.khs, K = T.kh;
  // It faces the gate, or the middle when it stands to one side of it.
  const f = ka + hs > -2 ? 0 : 1, da = f, db = f ? 0 : kb > 0 ? -1 : 1;
  /** Keep frame: x tiles to its front, y across. */
  const A = (x: number, y: number) => ka + da * x - db * y, B = (x: number, y: number) => kb + db * x + da * y;
  const turn = f ? 0 : db * Math.PI / 2;
  const bx = (x: number, y: number, hl: number, hw: number, h: number, roof: number, rh: number, roofc = C_TOWER_ROOF, pat = W_KEEP, wallc = C_STONE, side = 0) =>
    m.box(A(x, y), B(x, y), turn, hl, hw, h, roof, rh, wallc, roofc, pat, side);
  const cy = (x: number, y: number, r: number, h: number, roof: number, rh: number, wallc = C_STONE, roofc = C_TOWER_ROOF, pat = W_KEEP) =>
    m.cyl(A(x, y), B(x, y), r, h, roof, rh, wallc, roofc, pat);
  const up = (e: Elem) => m.stack(e, foot);
  const gt = T.gt * Math.max(0.75, sc), GH = T.gth, tx = -hs * 0.45;
  // The main block (the elves build round), a cornice stage, and the upper hall set back on it.
  const round = si === ELVEN;
  if (round) {
    up(cy(0, 0, hs, K * 0.72, CRENEL, 0)).hs |= HUNG;
    up(cy(-hs * 0.1, 0, hs * 0.76, K, CRENEL, 0));
  } else {
    up(bx(0, 0, hs, hs, K, CRENEL, 0)).hs |= HUNG;
    if (si !== SAND) up(bx(hs * 0.36, 0, hs * 0.5, hs * 0.66, K * 1.2, si === DARK ? PYRAMID : si === SEA || si === ICE ? CRENEL : HIP, si === DARK ? K * 0.5 : hs * 0.7));
    // Pilasters up the front and sides, so the great faces are not flat.
    for (const [x, y, l, w] of [[hs, hs * 0.42, 0.35, 0.5], [hs, -hs * 0.42, 0.35, 0.5], [0, hs, 0.5, 0.35], [0, -hs, 0.5, 0.35]]) up(bx(x, y, l, w, K * 0.86, PYRAMID, 1.2, C_STONE_TOP, W_CURTAIN));
  }
  // The forebuilding: a gabled porch with the great door, and long banners either side of it.
  const dh = Math.min(6.4, K * 0.36);
  up(bx(hs + 0.35, 0, 0.75, 1.9, dh, GABLE, 2, C_TOWER_ROOF, W_KEEP, C_STONE, 3));
  // Corner turrets, the back pair higher.
  for (const [q, sa, sb] of [[0, 1, 1], [1, 1, -1], [2, -1, 1], [3, -1, -1]]) {
    const r = T.kt * Math.max(0.75, sc), d = round ? hs * 0.8 : hs, th = T.kth * (sa > 0 ? 0.84 : 1);
    const t = up(cy(sa * d, sb * d, r * m.look.slim, th, CRENEL, 0, C_STONE, C_TOWER_ROOF, W_CURTAIN));
    crown(m, t, r * m.look.slim, th, T.ktrh, q * 2, ct === 2 && sa > 0);
  }
  // The great tower and what the style makes of the skyline.
  const top = (e: Elem, r: number, rh: number) => crown(m, e, r, e.h, rh, 0, true);
  switch (si) {
    case SAND: {
      // A great dome over the hall, ringed by minarets; the tower a tiled one behind it.
      const d = hs * 0.74, z = K + 2.6;
      up(cy(hs * 0.12, 0, d, z, DOME, d * 1.12));
      const cap = up(cy(hs * 0.12, 0, d * 0.2, z + d * 1.12 + 0.9, DOME, d * 0.3, C_GOLD, C_GOLD, W_SMOOTH));
      finial(m, cap, cap.h + cap.rh);
      const g = up(cy(-hs * 0.8, 0, gt * 0.85, GH * 0.95, CRENEL, 0, C_STONE, C_TOWER_ROOF, W_CURTAIN));
      top(g, gt * 0.85, T.gtrh);
      break;
    }
    case ICE: {
      // A mountain of ice shards growing out of the keep.
      const g = up(cy(tx, 0, gt, GH * 0.86, CRENEL, 0));
      top(g, gt, T.gtrh * 1.5);
      for (const [x, y, r, k] of [[-0.75, 0.62, 0.2, 1.42], [-0.75, -0.62, 0.17, 1.28], [0.3, 0.55, 0.17, 1.34], [0.3, -0.55, 0.2, 1.46]]) up(cy(x * hs, y * hs, r * hs, K * 0.95, CONE, K * (k - 0.95), C_CRYSTAL, C_CRYSTAL, W_CRYSTAL));
      break;
    }
    case ELVEN: {
      // Three slim stages, each with its gallery, and one high spire.
      up(cy(-hs * 0.1, 0, gt * 1.35, GH * 0.68, CRENEL, 0));
      const g2 = up(cy(-hs * 0.1, 0, gt * 0.85, GH, CRENEL, 0));
      top(g2, gt * 0.85, T.gtrh);
      break;
    }
    case DARK: {
      // Two horns with a burning eye between them.
      up(bx(tx, 0, gt * 0.95, gt * 1.5, GH * 0.8, CRENEL, 0));
      const y = gt * 1.05;
      for (const s of [-1, 1]) {
        const t = up(cy(tx, s * y, gt * 0.62, GH * 0.94, CONE, T.gtrh * 1.35, C_STONE, C_TOWER_ROOF, W_CURTAIN));
        for (const x of [-1, 1]) m.stack(m.box(A(tx + x * gt * 0.4, s * y), B(tx + x * gt * 0.4, s * y), turn, 0.34, 0.34, GH * 0.9, PYRAMID, 4.5, C_IRON, C_IRON, W_CURTAIN), t);
      }
      up(cy(tx, 0, gt * 0.2, GH * 0.8 + 1, FLAT, 0, C_IRON, C_IRON, W_SMOOTH));
      m.hang(cy(tx, 0, gt * 0.42, GH * 0.8 + 1.8, DOME, gt * 0.42, C_GLOW, C_GLOW, W_GLOW), foot, GH * 0.8 + 0.9);
      break;
    }
    case SEA: {
      // The great light: banded, a gallery, the lamp.
      up(cy(tx, 0, gt * 1.12, GH * 0.6, CRENEL, 0));
      const g2 = up(cy(tx, 0, gt * 0.85, GH, CRENEL, 0, C_STONE, C_TOWER_ROOF, W_CURTAIN));
      top(g2, gt * 0.85, T.gtrh);
      break;
    }
    default: {
      // Stone: a square great tower, bartizans at its corners, a steep roof and the banner over all.
      up(bx(tx, 0, gt, gt, GH, CRENEL, 0));
      up(bx(tx, 0, gt * 0.7, gt * 0.7, GH + 1.4, PYRAMID, T.gtrh));
      flag(m, up(cy(tx, 0, 0.15, GH + T.gtrh, FLAT, 0, C_IRON, C_IRON, W_SMOOTH)), GH + 1.4 + T.gtrh, 1.5);
      for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) up(cy(tx + x * gt, y * gt, 0.85, GH + 1.6, CONE, T.gtrh * 0.42, C_STONE, C_TOWER_ROOF, W_CURTAIN));
    }
  }
  // A light on the keep's highest tip, seen for miles at night.
  let tip = foot;
  for (const e of m.c.elems) if (e.on === foot && !e.z0 && e.h + e.rh > tip.h + tip.rh) tip = e;
  m.hang(cyl(tip.cx, tip.cy, 0.5, tip.h + tip.rh + 0.4, DOME, 0.5, C_GLOW, C_GLOW, W_GLOW, m.seed()), foot, tip.h + tip.rh - 0.3);
  // Flank towers standing off the keep, joined to it by bridges on a high arch (one early, more later).
  if (sc < 0.8) return;
  for (const s of ct ? [-1, 1] : [m.h & 1 ? 1 : -1]) {
    const y = s * (hs + 5.4), x = -hs * 0.35, r = T.kt * 1.1, th = K * (s === (m.h & 1 ? 1 : -1) ? 1.24 : 1.02);
    const t = tower(m, A(x, y), B(x, y), r, th, T.ktrh, s + 5, 6, ct > 0, foot);
    if (!t) continue;
    for (const z of ct === 2 ? [K * 0.42, K * 0.76] : [K * 0.6]) {
      const y0 = hs * (round ? 0.6 : 1) - 0.2, y1 = Math.abs(y) - r * 0.6;
      m.stack(bx(x, s * (y0 + y1) / 2, z > K * 0.6 ? 0.7 : 0.95, (y1 - y0) / 2, z, CRENEL, 0, C_TOWER_ROOF, W_KEEP, C_STONE, -5), foot).on = t;
    }
  }
}

// ---- the wards --------------------------------------------------------------------------------------
/** A brazier: an iron stand with a fire in it. */
function brazier(m: Mason, a: number, b: number) {
  const e = m.free(m.cyl(a, b, 0.32, 1.1, FLAT, 0, C_IRON, C_IRON, W_SMOOTH), 2, 0.2);
  if (e) m.stack(m.cyl(a, b, 0.27, 1.35, CONE, 1, C_GLOW, C_GLOW, W_GLOW), e);
}

/** A guardian on its pedestal (a crystal, a thorn or an urn of fire in some styles), facing across the road. */
function statue(m: Mason, a: number, b: number, k: number) {
  const foot = m.free(m.box(a, b, 0, 0.8, 0.8, 1.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), 2.5, 0.25);
  if (!foot) return;
  const put = (e: Elem) => m.stack(e, foot), s = b > 0 ? -1 : 1;
  if (m.si === ICE) { put(m.cyl(a, b, 0.55, 2.4, CONE, 3.2, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL)); return; }
  if (m.si === DARK && k % 2) { put(m.box(a, b, 0, 0.45, 0.45, 2, PYRAMID, 4, C_IRON, C_IRON, W_CURTAIN)); return; }
  put(m.box(a, b, 0, 0.36, 0.62, 3.9, PYRAMID, 0.9, C_FIG, C_FIG, W_SMOOTH));   // robe and shoulders
  put(m.cyl(a, b, 0.27, 4.75, DOME, 0.3, C_FIG, C_FIG, W_SMOOTH));             // head
  // A great sword or spear held upright before it.
  put(m.box(a, b + s * 0.7, 0, 0.12, 0.09, m.si === ELVEN || m.si === SEA ? 5.9 : 4.2, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH));
}

/** A wild tree or thicket, its leaves down to the ground. */
const tree = (m: Mason, a: number, b: number, k: number) => m.free(m.cyl(a, b, 1.35 * k, 1.5 * k, DOME, 1.7 * k, C_LEAF, C_LEAF, W_LEAF), 3, 0.2);

/** A clipped cypress: no crown to hang, so there may be many. */
const cypress = (m: Mason, a: number, b: number, k: number, leaf = C_LEAF) => m.free(m.cyl(a, b, 0.75 * k, 0.7, CONE, 4.6 * k, leaf, leaf, W_LEAF), 3, 0.2);

/** The well or fountain, by style. */
function fountain(m: Mason, a: number, b: number) {
  const pool = m.si === SEA || m.si === SAND || m.ct > 0, r = pool ? 1.7 : 1;
  const e = m.free(m.cyl(a, b, r, 0.8, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
  if (!e) return;
  m.stack(m.cyl(a, b, r - 0.35, 0.86, FLAT, 0, m.si === ICE ? C_CRYSTAL : C_WATER, C_WATER, m.si === ICE ? W_CRYSTAL : W_WATER), e);
  if (pool) {
    m.stack(m.cyl(a, b, 0.75, 1.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), e);
    m.stack(m.cyl(a, b, 0.45, 2, m.si === ICE ? CONE : DOME, m.si === ICE ? 2.4 : 0.7, m.si === ICE ? C_CRYSTAL : C_WATER, m.si === ICE ? C_CRYSTAL : C_WATER, m.si === ICE ? W_CRYSTAL : W_WATER), e);
  } else {
    // A little well house.
    m.stack(m.box(a, b, 0, 0.62, 0.62, 1.9, PYRAMID, 1.1, C_TIMBER, C_ROOF2, W_WOOD), e);
  }
}

/** The chapel: a rose window in its gable, a bell tower at the back. */
function chapel(m: Mason, a: number, b: number, k: number) {
  const hl = 3.7 * k, hw = 2.2 * k, h = 5 * k;
  const domed = m.si === SAND || m.si === SEA;
  const e = m.free(m.box(a, b, 0, hl, hw, h, domed ? CRENEL : GABLE, domed ? 0 : 3.2 * k, C_STONE, C_TOWER_ROOF, W_KEEP, 2), 3);
  if (!e) return;
  if (domed) { const d = m.stack(m.cyl(a, b, hw * 0.86, h + 0.9, DOME, hw * 0.95, C_STONE, C_TOWER_ROOF, W_KEEP), e); finial(m, d, d.h + d.rh); }
  const t = m.stack(m.box(a - hl + 1.1, b, 0, 1.15, 1.15, h + 5.4 * k, FLAT, 0, C_STONE, C_STONE_TOP, W_KEEP), e);
  t.roof = PYRAMID; t.rh = (domed ? 1.6 : 4.4) * k;
  m.stack(m.cyl(a - hl + 1.1, b, 0.15, t.h + t.rh + 1, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH), e);
  if (!domed) for (const s of [-1, 1]) m.stack(m.box(a + hl * 0.3, b + s * hw, 0, 0.4, 0.45, h * 0.8, PYRAMID, 0.9, C_STONE, C_STONE_TOP, W_CURTAIN), e);
}

/** The great hall: high windows, a steep roof, dormers' worth of chimneys and smoke-black stacks. */
function greatHall(m: Mason, a: number, b: number, k: number) {
  const hl = 4.2 * k, hw = 2.5 * k, h = 5.4 * k;
  const e = m.free(m.box(a, b, 0, hl, hw, h, m.si === SAND ? CRENEL : HIP, m.si === SAND ? 0 : 3.6 * k, C_STONE, C_ROOF, W_KEEP, 3), 3);
  if (!e) return;
  for (const s of [-1, 1]) m.stack(m.box(a + s * hl * 0.45, b + (b > 0 ? 1 : -1) * hw * 0.86, 0, 0.45, 0.45, h + 4.1 * k, FLAT, 0, C_STONE, C_STONE_TOP, W_CURTAIN), e);
  // A louvre on the ridge.
  if (m.si !== SAND) m.stack(m.box(a, b, 0, 0.6, 0.6, h + 4.2 * k, PYRAMID, 1.2, C_WOOD, C_TOWER_ROOF, W_WOOD), e);
  else for (const s of [-1, 0, 1]) m.stack(m.cyl(a + s * hl * 0.6, b, hw * 0.45, h + 0.5, DOME, hw * 0.45, C_TOWER_ROOF, C_TOWER_ROOF, W_SMOOTH), e);
}

/** A working building along the wall at (a, b), its length along `turn`, its front toward the ward (side): stables, smithy, barracks, granary. */
function yardHouse(m: Mason, a: number, b: number, turn: number, side: number, kind: number) {
  const x = Math.cos(turn), y = Math.sin(turn), at = (l: number, w: number): [number, number] => [a + x * l - y * w * side, b + y * l + x * w * side];
  if (kind === 0) {
    // Stables: long and low under thatch, stall doors along the front, hay beside it.
    if (m.free(m.box(a, b, turn, 3.2, 1.35, 2.4, GABLE, 1.7, C_WOOD, C_ROOF2, W_CRAFT), 2)) m.free(m.cyl(...at(4.6, 0.3), 0.75, 0.8, DOME, 0.9, C_GOLD, C_GOLD, W_ROCK), 2, 0.2);
  } else if (kind === 1) {
    // The smithy: a stone forge with a tall stack and its fire.
    const e = m.free(m.box(a, b, turn, 2.2, 1.5, 2.8, HIP, 1.6, C_STONE, C_ROOF, W_KEEP, 0), 2);
    if (!e) return;
    m.stack(m.box(...at(-1.4, 0), turn, 0.55, 0.55, 6, FLAT, 0, C_STONE, C_STONE_TOP, W_CURTAIN), e);
    m.stack(m.box(...at(0.7, 1.45), turn, 0.5, 0.13, 1.5, FLAT, 0, C_GLOW, C_GLOW, W_GLOW), e);
  } else if (kind === 2) {
    const e = m.free(m.box(a, b, turn, 3.1, 1.6, 3.7, GABLE, 2.1, C_PLASTER, C_ROOF, W_HOUSE, side), 2);
    if (e) m.stack(m.box(...at(2.1, -0.8), turn, 0.35, 0.35, 6, FLAT, 0, C_STONE, C_STONE_TOP, W_CURTAIN), e);
  } else {
    m.free(m.cyl(a, b, 1.6, 3.4, CONE, 2.4, C_PLASTER2, C_ROOF2, W_HOUSE), 2);
  }
}

/** Things only this style has, in the wards and round the foot of the walls. */
function styleYard(m: Mason, inner: number) {
  const { R, ct, si } = m, n = 5 + ct * 2;
  for (let q = 0; q < n; q++) {
    const t = 0.55 + (q + 0.5) / n * (Math.PI * 2 - 1.1) + (m.r(900 + q) - 0.5) * 0.3;
    const outer = R + 1.9 + m.r(920 + q) * 1.6, a = Math.cos(t) * outer, b = Math.sin(t) * outer, z = 0.75 + m.r(940 + q) * 0.6;
    if (si === ICE) {
      // Shards standing out of the snow at the walls' foot.
      const e = m.free(m.cyl(a, b, 0.8 * z, 1.2, CONE, 4.2 * z, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL), 3, 0);
      if (e) m.free(m.cyl(a + 1.3 * z, b + 0.6, 0.45, 0.7, CONE, 2, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL), 3, 0);
    } else if (si === DARK) {
      // Black thorns, and fires between them.
      if (q % 3 === 2) brazier(m, a, b);
      else m.free(m.box(a, b, t, 0.5 * z, 0.5 * z, 0.8, PYRAMID, 4.6 * z, C_ROCK, C_ROCK, W_ROCK), 3, 0);
    } else if (si === ELVEN) cypress(m, a, b, z + 0.35, q % 3 ? C_LEAF : C_GOLD);
    else if (si === SEA) m.free(m.cyl(a, b, 0.75 * z, 0.9 * z, DOME, 0.9 * z, q % 2 ? C_BANNER : C_ARMS, q % 2 ? C_BANNER : C_ARMS, W_CORAL), 3, 0);
    else if (si === SAND) {
      // Tall cactus, two or three stems to a clump.
      const e = m.free(m.cyl(a, b, 0.42, 2.6 * z, DOME, 0.5, C_LEAF, C_LEAF, W_LEAF), 3, 0);
      if (e) for (const x of q % 2 ? [-1] : [-1, 1]) m.free(m.cyl(a + x * 0.85, b + 0.2, 0.3, (1.2 + (x + 1) * 0.3) * z, DOME, 0.35, C_LEAF, C_LEAF, W_LEAF), 3, 0);
    } else m.free(m.cyl(a, b, 0.9 * z, 0.5, DOME, 0.8 * z, C_LEAF, C_LEAF, W_LEAF), 3, 0);
  }
  // Tents of the garrison, or a garden, inside.
  for (let q = 0; q < 2 + ct; q++) {
    const s = q % 2 ? 1 : -1, a = 3.5 + (q >> 1) * 3.4, b = s * (5.9 + m.r(960 + q));
    if (Math.hypot(a, b) > inner - 2.5) continue;
    if (si === ELVEN) cypress(m, a, b, 0.9);
    else if (si !== ICE) m.free(m.box(a, b, 0.2 * s, 1.15, 1.15, 1.2, PYRAMID, 1.7, q % 2 ? C_BANNER : C_LIGHT, q % 2 ? C_LIGHT : C_BANNER, W_CRAFT), 2, 0.4);
    else m.free(m.cyl(a, b, 0.7, 1, CONE, 3.4, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL), 2, 0.4);
  }
}

// ---- a castle ---------------------------------------------------------------------------------------
function castle(m: Mason) {
  const { T, R, ct } = m, thick = 2.3, wallH = T.wallH;
  // The curtain wall: a polygon with a flat side to the gate (more, shorter pieces on the later tiers, so it steps with the land).
  const curtain = ring(m, 0, R, T.nv, T.split, wallH, thick);
  const along = (u: number, v: number) => u * m.gx + v * m.gy, across = (u: number, v: number) => -u * m.gy + v * m.gx;
  // Great round towers at its corners.
  curtain.pts.forEach(([u, v], q) => {
    const a = along(u, v), b = across(u, v), k = q + (ct ? 0 : 1);
    if (!tower(m, a, b, T.tr, T.th, T.trh, k, 4.5) && ct > 0) tower(m, a, b, T.tr, T.th, T.trh, k, 8);
  });
  // Square towers along the wall's middle (mid and late castles), but not on the gate's side.
  if (ct > 0) curtain.pts.forEach(([ax, ay], q) => {
    const [bx, by] = curtain.pts[(q + 1) % T.nv], mx = (ax + bx) / 2, my = (ay + by) / 2;
    if (along(mx, my) > R * 0.7 || (ct > 1 && q % 2)) return;
    const e = m.stand(box(mx, my, bx - ax, by - ay, 1.9, 1.9, T.wallH + 3.5 + ct * 1.5, CRENEL, 0, C_STONE, C_TOWER_ROOF, W_KEEP, m.seed()), 4.5);
    if (e) m.stack(box(mx, my, bx - ax, by - ay, 1.3, 1.3, e.h + 1.2, PYRAMID, 3.6 + ct * 1.4, C_STONE, C_TOWER_ROOF, W_CURTAIN, m.seed()), e);
  });
  const gate = gatehouse(m, R * 0.99, 2.7, T.gh, 5.2 + ct * 2, true);
  dressWall(m, curtain.out, wallH, thick);
  // A forecourt before the gate (the last castles): two walls running out from the gatehouse, the road between.
  const lane = ct > 1 ? 4.2 : 3.9;
  if (ct > 1) for (const s of [-1, 1]) {
    const e = m.stand(m.box(R + 3.7, (GATE_HALF + 4.4) * s, 0, 2, 0.8, wallH - 2.5, WALLTOP, 0, C_STONE, C_STONE_TOP, W_CURTAIN, s), 4);
    if (e) m.stack(m.cyl(R + 5.2, (GATE_HALF + 4.4) * s, 0.75, wallH - 1, CONE, 3.4, C_STONE, C_TOWER_ROOF, W_CURTAIN), e);
  }
  // Guardians line the road to the gate, a fire by the last of them.
  for (let q = 0; q < (ct > 1 ? 2 : 1 + ct); q++) for (const s of [-1, 1]) statue(m, R + 3.6 + q * (ct > 1 ? 2 : 2.2), lane * s, q);
  if (gate.length) for (const s of [-1, 1]) brazier(m, R + (ct ? 7.4 : 5.8), 3.4 * s);
  // Rune pillars with gold caps stand guard beyond them (mid and late castles).
  if (ct > 0) for (const s of [-1, 1]) m.free(m.box(R + 6, (lane + 1.9) * s, 0, 0.55, 0.55, 5.5 + ct * 1.5, PYRAMID, 1.3, C_STONE, C_GOLD, W_GLYPH), 4, 0.2);
  // The inner ring (mid and late): a second, higher wall, set back toward the keep, round the keep and the courtyard, the gate in line.
  const back = 3, Ri = R * 0.69, inner = ct > 0 ? Ri - 1.2 : R - thick;
  if (ct > 0) {
    const ip = ring(m, -back, Ri, ct > 1 ? 10 : 8, 3, wallH + 2, 2);
    const g2 = gatehouse(m, Ri * 0.98 - back, 1.7, T.gh * 0.8, T.trh * 0.7, false);
    ip.pts.forEach(([u, v], q) => {
      if (g2.some(e => Math.hypot(e.cx - u, e.cy - v) < 3.6)) return;
      tower(m, along(u, v), across(u, v), T.tr * 0.68, T.th + 1, T.trh * 0.85, q, 4.5, false, undefined, false);
    });
  }
  keep(m);
  // The inner court: chapel and great hall either side, a well or fountain, fires along the road.
  const flip = m.h & 2 ? 1 : -1, ca = [7.5, 4.5, 6.5][ct], cb = [12.5, 10.4, 12.2][ct], ck = [1.05, 0.95, 1.1][ct];
  chapel(m, ca, cb * flip, ck);
  greatHall(m, ca, -cb * flip, ck);
  fountain(m, ct ? 5.5 : 6.5, 5.6 * flip);
  for (const a of ct > 1 ? [5, 10, 15.5, 25] : ct ? [5, 11, 22] : [6, 14]) for (const s of [-1, 1]) brazier(m, a, 3 * s);
  if (ct > 1) for (const s of [-1, 1]) statue(m, 28, 3.7 * s, 0);
  // Working buildings along the curtain wall, in the ward between the walls when there are two.
  const n = [6, 7, 10][ct];
  for (let q = 0; q < n; q++) {
    const t = 0.42 + (q + 0.5) / n * (Math.PI * 2 - 0.84), ri = R * 0.98 - thick / 2;
    // The ring behind it reaches Ri - back toward the gate, Ri + back behind: the middle of what is left.
    const r = ct ? (ri + (Ri + 1 - back * Math.cos(t))) / 2 : ri - 2.4;
    const wide = ct ? ri - (Ri + 1 - back * Math.cos(t)) : 9;
    if (wide < 3.4) continue;
    // Square to the nearest side of the polygon.
    const step = Math.PI * 2 / T.nv, side = Math.round(t / step) * step;
    yardHouse(m, Math.cos(t) * r, Math.sin(t) * r, side + Math.PI / 2, 1, (q + (m.h >>> 4)) % (wide < 5 ? 1 : 4) === 0 && wide < 5 ? 3 : (q + (m.h >>> 4)) % 4);
  }
  styleYard(m, inner);
}

// ---- ruins ------------------------------------------------------------------------------------------
/** Blocks fallen from a wall round (a, b). */
function rubble(m: Mason, a: number, b: number, k: number, n: number, spread: number) {
  for (let q = 0; q < n; q++) {
    const t = m.r(k + q * 3) * Math.PI * 2, d = Math.sqrt(m.r(k + q * 3 + 1)) * spread, z = 0.4 + m.r(k + q * 3 + 2) * 0.55;
    m.free(m.box(a + Math.cos(t) * d, b + Math.sin(t) * d, t * 1.7, z * 1.3, z, z * 1.1, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), 3, 0.05);
  }
}
const bush = (m: Mason, a: number, b: number, r: number) => m.free(m.cyl(a, b, r, 0.5 * r, DOME, 0.75 * r, C_LEAF, C_LEAF, W_LEAF), 3, -r);

function ruinedCastle(m: Mason) {
  const { T, R } = m, thick = 2.1, along = (u: number, v: number) => u * m.gx + v * m.gy, across = (u: number, v: number) => -u * m.gy + v * m.gx;
  // The curtain: a third of it down, the rest at any height.
  const curtain = ring(m, 0, R, T.nv, T.split, 6.4, thick, RUIN, k => m.r(400 + k) < 0.28 ? 0 : 0.5 + 0.55 * m.r(430 + k));
  curtain.pts.forEach(([u, v], q) => {
    const a = along(u, v), b = across(u, v), w = m.r(460 + q), r = T.tr;
    if (w < 0.3) {
      m.stand(m.cyl(a, b, r, 3.4, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), 6);
      rubble(m, a * 1.12, b * 1.12, 500 + q * 20, 3, 2.8);
      return;
    }
    // A tower open to the sky: one side of its shell still stands to the battlements.
    const e = m.stand(m.cyl(a, b, r, 7 + w * 4, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), 6);
    if (!e) return;
    const t = m.r(470 + q) * 6.28, sx = Math.cos(t), sy = Math.sin(t);
    m.stack(box(u + sx * r * 0.62, v + sy * r * 0.62, -sy, sx, r * 0.68, 0.55, 11 + w * 5, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN, m.seed()), e);
    // A sapling has seeded itself in one or two of them.
    if (w > 0.72) m.stack(cyl(u - sx * 0.7, v - sy * 0.7, 1.6, e.h + 0.6, DOME, 2.2, C_LEAF, C_LEAF, W_LEAF, m.seed()), e);
  });
  // The gate: one tower still has half its roof, the other is a stump, and the arch between them broke off short.
  const g = m.h & 1 ? 1 : -1, ga = R * 0.99, lat = GATE_HALF + 2.5;
  const ok = m.stand(m.cyl(ga, lat * g, 2.45, 12, CRENEL, 0, C_STONE, C_TOWER_ROOF, W_CURTAIN), 7);
  if (ok) {
    m.stack(m.cyl(ga, lat * g, 1.5, 12.6, CONE, 3.6, C_TIMBER, C_TOWER_ROOF, W_WOOD), ok);
    for (const [b, z0, z1, w] of [[GATE_HALF - 0.15, 4, 7.6, 0.75], [GATE_HALF - 1.2, 4.9, 7.1, 0.7], [GATE_HALF - 2.2, 5.5, 6.7, 0.5]]) m.hang(m.box(ga, b * g, 0, 0.4, w, z1, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), ok, z0);
    ok.hs |= HUNG;
  }
  const stump = m.stand(m.cyl(ga, -lat * g, 2.45, 6.4, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), 7);
  if (stump) m.hang(m.box(ga, -(GATE_HALF - 0.2) * g, 0, 0.4, 0.7, 5.2, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), stump, 3.6);
  rubble(m, ga + 3.4, -lat * g, 560, 6, 3.2);
  ruinedKeep(m, g);
  // A cloister of which some arches still stand.
  const s = -g, ca = 1.5;
  let last: Elem | null = null;
  for (let q = 0; q < 5; q++) {
    const a = ca + q * 2.5, b = s * 9.4, full = m.r(600 + q) > 0.25;
    const p = m.free(m.box(a, b, 0, 0.42, 0.42, full ? 3.9 : 1.6 + m.r(610 + q), full ? FLAT : RUIN, 0, C_STONE, C_STONE_TOP, W_ASHLAR), 3, 0);
    if (p && full && last) {
      const on = p.base > last.base ? p : last;
      m.hang(m.box(a - 1.25, b, 0, 1.68, 0.2, 5, RUIN, 0, C_STONE, C_STONE_TOP, W_ASHLAR), on, 3.7);
    }
    last = p && full ? p : null;
  }
  // The great hall: three walls and one end of its roof.
  const hb = g * 11, ha = 5;
  const w1 = m.free(m.box(ha, hb + g * 2.3, 0, 4.2, 0.45, 5, RUIN, 0, C_STONE, C_STONE_TOP, W_KEEP), 3);
  m.free(m.box(ha + 4.1, hb, Math.PI / 2, 2, 0.45, 3.2, RUIN, 0, C_STONE, C_STONE_TOP, W_KEEP), 3, -1);
  if (w1) {
    const r = m.stand(m.box(ha - 2.9, hb, 0, 1.5, 2.4, 4.6, GABLE, 2.8, C_STONE, C_ROOF, W_KEEP), 3);
    // Bare rafters beyond the end of the tiles.
    if (r) for (const x of [-0.7, 0.5, 1.7]) m.hang(m.box(ha + x, hb, Math.PI / 2, 2.3, 0.14, 4.75, GABLE, 0, C_TIMBER, C_TIMBER, W_WOOD), r, 4.45);
  }
  rubble(m, ha + 1, hb, 640, 5, 2.4);
  // What has grown since, and who has been here lately: a tent and a fire by the gate road.
  for (let q = 0; q < 9; q++) { const t = m.r(700 + q) * 6.28, d = R * (0.45 + 0.68 * m.r(720 + q)); bush(m, Math.cos(t) * d, Math.sin(t) * d, 0.8 + m.r(740 + q) * 0.8); }
  for (let q = 0; q < 4; q++) { const t = 0.6 + (q + m.r(760 + q) * 0.7) * 1.35, d = R * (0.62 + 0.14 * m.r(780 + q)); tree(m, Math.cos(t) * d, Math.sin(t) * d, 1.2 + m.r(790 + q) * 0.7); }
  for (let q = 0; q < 4; q++) { const t = m.r(800 + q) * 6.28; rubble(m, Math.cos(t) * R, Math.sin(t) * R, 820 + q * 12, 4, 3); }
  // Old rune stones still stand in the yard, and now and then one glows.
  for (let q = 0, n = 5 + m.h % 3; q < n; q++) {
    const t = m.r(900 + q) * 6.28, d = 4.5 + m.r(920 + q) * (R - 9), low = m.r(960 + q) < 0.5;
    m.free(m.box(Math.cos(t) * d, Math.sin(t) * d, t * 3, 0.5, 0.36, 2.6 + m.r(940 + q) * 2.2, low ? RUIN : PYRAMID, 0.5, C_STONE, C_STONE_TOP, W_GLYPH), 3, 0.3);
  }
  brazier(m, 7.2, 3.3 * s);
  m.free(m.box(8.6, 5.6 * s, 0.5, 1.1, 0.9, 0.3, GABLE, 1.5, C_LIGHT, C_LIGHT, W_CRAFT), 2, 0.2);
}

/** The keep of a ruin: a shell round a grown-over floor, its great tower split, the other half lying across the ward. */
function ruinedKeep(m: Mason, g: number) {
  const site = keepSite(m, 5.4, 8.6, 0.7, FLAT);
  if (!site) return;
  const { e: foot, a: ka, b: kb, hs } = site, k = hs / 5.4;
  const up = (x: number, y: number, turn: number, hl: number, hw: number, h: number, roof = RUIN, pat = W_KEEP) => m.stack(m.box(ka + x, kb + y, turn, hl, hw, h, roof, 0, C_STONE, C_STONE_TOP, pat), foot);
  const Q = Math.PI / 2;
  up(-hs + 0.5, 0, Q, hs, 0.6, 14);
  up(0, g * (hs - 0.5), 0, hs, 0.6, 11.5);
  up(-hs * 0.45, -g * (hs - 0.5), 0, hs * 0.5, 0.6, 7);
  up(hs - 0.5, g * hs * 0.62, Q, hs * 0.38, 0.6, 9);
  up(hs - 0.5, -g * hs * 0.78, Q, hs * 0.2, 0.6, 4.6);
  // The chancel arch of the front, still whole or broken off.
  m.hang(m.box(ka + hs - 0.5, kb + g * hs * 0.02, Q, hs * 0.3, 0.2, 7.4, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), foot, 4.8);
  // One end of the upper floor and the roof over it, the rest fallen in.
  m.stack(m.box(ka - hs * 0.55, kb + g * hs * 0.42, Q, hs * 0.42, hs * 0.38, 8.6, GABLE, 3, C_STONE, C_ROOF, W_KEEP), foot);
  for (const [x, y, t] of [[0.1, 0.2, 0.5], [0.35, -0.25, 1.9], [-0.1, -0.35, 1.1]]) m.stack(m.box(ka + x * hs, kb + y * hs, t, 1.9 * k, 0.22, 1.5, GABLE, 0.3, C_TIMBER, C_TIMBER, W_WOOD), foot);
  // A tree in the middle of the floor.
  const ty = -g * hs * 0.2;
  m.stack(m.cyl(ka + 0.4, kb + ty, 2.5 * k, 6.4, DOME, 3.4, C_LEAF, C_LEAF, W_LEAF), foot);
  // The great tower: its base, and the half that still stands, in broken steps.
  const tx = ka - hs * 0.8, tb = kb - g * hs * 0.8, R0 = 3.1 * Math.max(0.8, k);
  const t0 = m.stack(m.cyl(tx, tb, R0, 9, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), foot);
  for (const [t, h] of [[Math.PI, 25], [Math.PI * 0.68, 21], [Math.PI * 1.32, 17.5], [Math.PI * 0.4, 13]]) {
    const x = Math.cos(t) * R0 * 0.72, y = Math.sin(t) * R0 * 0.72 * g;
    m.stack(m.box(tx + x, tb + y, Math.atan2(y, x) + Q, R0 * 0.5, 0.6, h, RUIN, 0, C_STONE, C_STONE_TOP, W_CURTAIN), t0);
  }
  // The other half where it fell: drums of masonry in a line across the ward, then its roof.
  const dir = -g, len = [2.3, 2.1, 1.9, 1.7];
  let y = tb + dir * (R0 + 2);
  len.forEach((l, q) => {
    m.free(m.box(tx + q * 0.75, y, Q + 0.12 * (q % 2 ? 1 : -1), l * 0.72, R0 * (0.78 - q * 0.08), 1.1 - q * 0.12, HIP, 1.3 - q * 0.12, C_STONE, C_STONE, W_CURTAIN), 5, 0);
    y += dir * (l * 1.5 + 0.35);
  });
  m.free(m.cyl(tx + 3, y + dir * 0.4, 1.7, 0.4, CONE, 2.2, C_TIMBER, C_TOWER_ROOF, W_WOOD), 5, 0);
  rubble(m, tx + 1.5, tb + dir * 6, 860, 6, 4.5);
}

// ---- colours ----------------------------------------------------------------------------------------
type RGB = [number, number, number];
/** The arms a castle may bear: field and charge. */
const ARMS: [RGB, RGB][] = [
  [[196, 44, 50], [242, 206, 96]], [[44, 84, 176], [240, 236, 224]], [[36, 128, 82], [244, 214, 104]],
  [[126, 54, 150], [240, 214, 130]], [[232, 178, 52], [152, 32, 40]], [[232, 228, 216], [186, 40, 48]],
];
/** Per style: trim, glow, leaf, water. */
const TINTS: Record<string, { trim: RGB; glow: RGB; leaf: RGB; water: RGB }> = {
  stone: { trim: [206, 170, 88], glow: [255, 176, 74], leaf: [74, 124, 58], water: [70, 138, 200] },
  sand: { trim: [38, 142, 166], glow: [255, 190, 84], leaf: [96, 142, 58], water: [56, 172, 190] },
  ice: { trim: [140, 214, 246], glow: [140, 226, 255], leaf: [112, 150, 140], water: [150, 214, 246] },
  elven: { trim: [222, 188, 92], glow: [206, 255, 170], leaf: [92, 164, 74], water: [84, 178, 190] },
  dark: { trim: [168, 30, 44], glow: [255, 84, 48], leaf: [70, 62, 78], water: [206, 62, 30] },
  sea: { trim: [44, 122, 190], glow: [255, 230, 150], leaf: [66, 142, 104], water: [48, 150, 206] },
};
/** The slots only castles use, over structures.ts colourTable (the arms by the castle's own hash). Its lights: by style, blood red at the last castles, ghost green in a ruin. */
export function castleTints(t: Float32Array, style: string, tier: number, h: number, ruined = false): Float32Array {
  const set = (k: number, c: readonly number[]) => { t[k * 3] = c[0]; t[k * 3 + 1] = c[1]; t[k * 3 + 2] = c[2]; };
  const S = TINTS[style] ?? TINTS.stone, dark = style === 'dark' || tier > 1, [field, charge] = dark ? [[150, 22, 40], [24, 18, 26]] : ARMS[(h >>> 7) % ARMS.length];
  set(C_BANNER, field); set(C_ARMS, charge); set(C_TRIM, S.trim); set(C_GLOW, ruined ? [130, 255, 214] : tier > 1 ? [255, 64, 72] : S.glow); set(C_LEAF, S.leaf); set(C_WATER, S.water);
  set(C_BARK, [104, 76, 54]); set(C_CRYSTAL, tier > 1 ? [126, 186, 236] : [168, 216, 246]); set(C_GOLD, [226, 184, 78]);
  set(C_ROCK, [70, 62, 78]); set(C_SNOW, [238, 244, 252]); set(C_MOSS, [92, 122, 66]); set(C_IRON, dark ? [66, 60, 74] : [74, 76, 88]);
  // The guardians: old green bronze, polished before black walls.
  set(C_FIG, tier > 1 ? [170, 134, 84] : style === 'sand' ? [152, 104, 62] : [92, 138, 122]);
  return t;
}

// ---- faces ------------------------------------------------------------------------------------------
/** The shader's answer: colour slot, shade, window / glow flag. */
const faceOut = { c: 0, k: 1, w: 0 };
/** Pseudo-random 0..1 per cell of the wall. */
const cell = (h: number, a: number, b: number) => (ihash(h, a, b) & 1023) / 1023;
const frac = (x: number) => x - Math.floor(x);
/** Course height and block length by style. */
const COURSE = [0.5, 0.62, 0.9, 0.85, 0.45, 0.7, 0.5], BLOCK = [1.1, 1.6, 1.5, 1.7, 0.95, 1.5, 1.1];
/** Rounded window heads, or tall points. */
/** Styles with a band of glazed tile or gold leaf under the towers' battlements and along the storeys. */
const TRIMMED = [false, true, false, true, false, true, false];
const ROUND = [true, true, false, false, false, true, true];
const STOREY = [3.7, 3.7, 4.6, 4.6, 4.2, 3.7, 3.7], PITCH = [2.5, 2.5, 1.9, 1.9, 1.9, 2.5, 2.5], WIN = [0.5, 0.5, 0.36, 0.36, 0.36, 0.52, 0.5], IVY = [0.24, 0, 0, 0.42, 0, 0, 0.75];

// One column of a face (castleBegin), then its rows (castleAt), as structures.ts faceBegin / faceAt: all that
// stays the same down the column is worked out once.
let E0: Elem = null as never, H = 0, si = 0, hs = 0, X = 0, U = 0, FH = 0, det = 0, fin = 0;
let ich = 2, bx0 = 0, bx1 = 0, joint0 = false, joint1 = false, kVar = 0, kMort = 1, kFoot = 1, footH = 0;
let hung = false, hx = 0;
let runes = 0, runeX = 0, runeZ = 0, litX = 0;
let lastBand = -1, lastRv = 0, lastLeaf = -1, lastG = 0;
let grow = 0, growCol = 0, dArch = 0, dIce = 0, head = false, loop = 0, crack = -1, quoin = 0, winQ = 9, winHalf = 0, topD = 0, end = 0;

/** Start one column of e's face (`fu` along it, half extent fh): W_CURTAIN, W_KEEP or W_CRAFT. */
export function castleBegin(e: Elem, fu: number, fh: number, detail: number, fine: number, late = false) {
  E0 = e; H = e.h; hs = e.hs; si = hs & 7; X = fu + 80; U = fu; FH = fh; det = detail; fin = fine; lastBand = lastLeaf = -1;
  runes = 0; litX = Math.floor(X / 3.3);
  if (e.pat === W_CRAFT) return;
  // Runes that glow: a band round the towers of the last castles, a few low on a ruin's walls.
  if (detail > 0.25 && e.z0 <= 0 && e.wall === C_STONE && (si === RUINED || (late && e.pat === W_CURTAIN && e.shape === CYL && H >= 9))) {
    const q = frac(X / 0.55);
    runes = q > 0.22 && q < 0.78 ? 2 : 1; runeX = Math.floor(X / 0.55);
    runeZ = si === RUINED ? 1.1 : H * 0.62;
  }
  const bl = BLOCK[si], x0 = X / bl, x1 = x0 + 0.5;
  ich = 1 / COURSE[si]; bx0 = Math.floor(x0); bx1 = Math.floor(x1); joint0 = x0 - bx0 < 0.06; joint1 = x1 - bx1 < 0.06;
  kVar = 0.17 * detail; kMort = 1 - 0.16 * detail;
  const dressed = e.wall === C_STONE;
  footH = dressed && H > 5 ? 1.6 : 0; kFoot = 0.88;
  // A banner hangs down this column: in the middle of a wall, either side of the middle on a keep, round a tower at intervals.
  hung = false;
  if (hs & HUNG && detail > 0.15 && fh > 1.5) {
    hx = e.shape === CYL ? (frac(X / 5.13) - 0.5) * 5.13 : e.pat === W_KEEP ? Math.abs(fu) - fh * 0.68 : fu;
    hung = hx > -0.85 && hx < 0.85;
  }
  // What gathers on the stone: snow at the foot, ivy up from it.
  grow = 0;
  if (dressed && detail > 0.2 && H > 3 && e.z0 <= 0) {
    if (si === ICE) grow = 0.5 + 0.7 * cell(hs, Math.floor(X * 1.2), 5);
    else if (IVY[si] > 0) {
      const p = X / 3.2, reach = cell(hs >> 5, Math.floor(p), 11) / IVY[si], q = frac(p) * 2 - 1;
      growCol = Math.floor(X * 2.2);
      if (reach < 1) grow = H * (0.25 + 0.75 * reach) * (0.55 + 0.45 * cell(hs, growCol, 3)) * (1 - q * q);
    }
  }
  if (e.pat === W_CURTAIN) {
    // The parapet's corbel arches (or icicles) and the arrow loops that fall on this column.
    head = dressed && H >= 5 && !(e.z0 > 0 && H - e.z0 < 1.4);
    dArch = dIce = 1e9; loop = 0; crack = -1;
    if (!head) return;
    if (si === ICE) { const len = 0.35 + 0.7 * cell(hs, Math.floor(X / 0.36), 9), q = Math.abs(frac(X / 0.36) - 0.5) / 0.46; dIce = q < 1 ? 0.3 + len * (1 - q) : 0; }
    else { const q = Math.abs(frac(X / 0.95) - 0.5) / 0.34; if (q < 1) dArch = 0.42 + 0.36 * (1 - Math.sqrt(1 - q * q)); }
    if (detail > 0.3 && e.z0 <= 0) { const q = Math.abs(frac(X / 3.3) - 0.5) * 3.3; loop = q < 0.13 ? 3 : q < 0.26 ? 2 : q < 0.36 ? 1 : 0; }
    if (si === DARK && detail > 0.25 && e.z0 <= 0) crack = Math.floor(X / 2.6);
    return;
  }
  // Rooms: quoins at the corners, the window this column falls on, a door or rose window in the end.
  const afu = Math.abs(fu), edge = e.shape === CYL ? 9 : fh - afu;
  quoin = fh > 1.2 ? edge < 0.45 ? 2 : edge < 0.75 ? 1 : 0 : 0;
  winQ = 9;
  if (detail > 0.25 && edge > 0.7) { const p = PITCH[si]; winQ = Math.abs(frac(X / p + (e.shape === CYL ? 0 : 0.5)) - 0.5) * p; winHalf = WIN[si]; if (winQ > winHalf + 0.2) winQ = 9; }
  end = e.side < -3 ? -e.side : e.side > 1 && e.shape === BOX && Math.abs(fh - e.hw) < 1e-3 && Math.abs(e.hl - e.hw) > 1e-3 ? e.side : 0;
  topD = STOREY[si];
}

/** The colour of the column begun at height hT into structures.ts rgbOut (k0: how the sun falls on the face); its window flag. */
export function castleAt(t: Float32Array, hT: number, k0: number): number {
  shade(t, hT);
  const c = faceOut.c * 3, k = faceOut.k * k0;
  rgbOut[0] = t[c] * k; rgbOut[1] = t[c + 1] * k; rgbOut[2] = t[c + 2] * k;
  return faceOut.w;
}

/**
 * The face at height hT of the column begun: W_CURTAIN walls and towers (a battered foot, a string course, loops,
 * the parapet carried on corbel arches), W_KEEP rooms with great windows, W_CRAFT portcullis, banners and timber.
 * Relief is drawn as light and shade; the style decides the stone, the windows and the trim.
 */
function shade(t: Float32Array, hT: number) {
  const O = faceOut, e = E0;
  O.c = e.wall; O.k = 1; O.w = 0;
  if (e.pat === W_CRAFT) { craft(e, U, FH, hT, det); return; }
  const y0 = hT * ich, band = Math.floor(y0), fr = y0 - band, odd = band & 1;
  if (band !== lastBand) { lastBand = band; lastRv = cell(hs, band, odd ? bx1 : bx0); }   // (a block spans many rows)
  const rv = lastRv;
  let k = 1 + (rv - 0.5) * kVar;
  if (fr < 0.12 || (odd ? joint1 : joint0)) k *= kMort;
  else if (fr > 0.86) k *= 1 + 0.08 * fin;
  if (si === SAND && (band & 3) === 1) k *= 0.86;                              // striped courses
  if (hT < footH) k *= kFoot;
  if (hung && hT > H * 0.32 && hT < H * 0.8) { arms((hT - H * 0.32) / (H * 0.48), H * 0.48); return; }
  if (hT < grow) {
    if (si === ICE) { O.c = C_SNOW; O.k = 0.95 + 0.05 * rv; return; }
    const gy = Math.floor(hT * 2.2);
    if (gy !== lastLeaf) { lastLeaf = gy; lastG = cell(hs, growCol, gy); }
    const g = lastG;
    if (g < 0.74) { O.c = si === RUINED && rv > 0.5 ? C_MOSS : C_LEAF; O.k = 0.72 + 0.4 * g; return; }
  }
  const d = H - hT;
  O.k = k;
  if (d < 0) return;
  if (runes && d > 0.5) {
    const y = (hT - runeZ) / 0.55, gy = Math.floor(y), old = si === RUINED;
    if (gy >= 0 && gy < (old ? 3 : 1)) {
      if (runes === 2 && y - gy > 0.18 && y - gy < 0.82 && cell(hs ^ 0x2c, runeX, gy) < (old ? 0.1 : 0.6)) { O.c = C_GLOW; O.k = 1; O.w = 2; return; }
      if (!old) { O.k = k * 0.8; return; }
    }
  }
  if (e.pat === W_CURTAIN) {
    if (!head) return;
    if (d < 1.5) {
      // The parapet: a ledge, then a row of little arches in shadow.
      if (d < 0.3) O.k = k * 1.1;
      else if (d >= 1.35) O.k = k * 0.82;
      else if (e.shape === CYL && TRIMMED[si] && d > 0.95) { O.c = C_TRIM; O.k = 0.92 + 0.12 * rv; }
      else if (si === ICE) { if (d < dIce) { O.c = C_SNOW; O.k = 1; } else O.k = k * 0.92; }
      else O.k = d > dArch ? k * (1 - 0.42 * Math.max(0.5, det)) : k * 1.06;
      return;
    }
    // String courses, by style.
    const m = hT - H * 0.44;
    if (m > 0 && m < 0.7 && H > 6.5 && e.z0 <= 0) {
      const v = Math.abs(m / 0.7 - 0.5);
      if (si === SAND) { O.c = Math.abs(frac(X / 0.8) - 0.5) + v < 0.42 ? C_LIGHT : C_TRIM; O.k = 0.95 + 0.1 * rv; return; }
      if (si === SEA) { if (Math.abs(m / 0.7 - 0.5 - 0.22 * Math.sin(X * 3.6)) < 0.27) { O.c = C_TRIM; O.k = 1; return; } }
      else if (si === ELVEN) { if (v < 0.22) { O.c = C_TRIM; O.k = 0.95 + 0.1 * rv; return; } }
      else k *= m < 0.3 ? 1.13 : m > 0.55 ? 0.94 : 1;
    }
    if (crack >= 0 && hT > 1 && d > 2 && Math.abs(frac(X / 2.6 + 0.16 * Math.sin(hT * 2.3)) - 0.5) < 0.022 && cell(hs, crack, Math.floor(hT * 0.55)) < 0.3) {
      O.c = C_GLOW; O.k = 0.9; O.w = 2; return;                                // fire showing through the cracks
    }
    if (loop && hT > 2.2 && d > 2) {
      // Arrow loops, crossed, some with a light behind them at night.
      const y = hT - Math.floor(hT / 4) * 4;
      if ((loop === 3 && y > 1.7 && y < 3.05) || (y > 2.32 && y < 2.58)) { O.c = C_SLIT; O.k = 1; O.w = t[C_SLIT * 3] > 120 || (si !== RUINED && cell(hs ^ 0x71, litX, Math.floor(hT / 4)) < 0.42) ? 1 : 0; return; }
      if (loop > 1 && y > 1.55 && y < 3.2) k *= 1 + 0.1 * fin;
    }
    O.k = k;
    return;
  }
  if (quoin === 2 || (quoin === 1 && odd)) k *= 1.12;
  if (d < 0.35) k *= 1.1; else if (d < 0.55) k *= 0.8;
  O.k = k;
  const afu = U < 0 ? -U : U;
  if (end === 3) {
    const w = Math.min(1.05, FH * 0.6), y = hT - (Math.min(3.1, H * 0.6) - w), r2 = y < 0 ? afu * afu : afu * afu + y * y;
    if (r2 < w * w) { O.c = C_WOOD; O.k = afu < 0.06 ? 0.45 : frac(X / 0.3) < 0.14 ? 0.62 : 0.8; if (frac(hT / 1.1) < 0.14) { O.c = C_IRON; O.k = 1; } return; }
    if (r2 < (w + 0.28) * (w + 0.28)) { O.c = C_TRIM; O.k = 0.95; }
    return;
  }
  if (end === 5) {
    // A bridge: one tall arch under its walk, in shadow, and small lights along the walk.
    const w = FH * 0.72, q = afu / w, top = H - 1.9, a = q < 1 ? top - 0.5 * w + (ROUND[si] ? Math.sqrt(1 - q * q) : 1 - q * q) * 0.5 * w : 0;
    if (FH > 1.2 && hT < a) { O.k = k * 0.34; return; }
    if (FH > 1.2 && hT < a + 0.35) { if (TRIMMED[si]) { O.c = C_TRIM; O.k = 0.95; } else O.k = k * 1.16; return; }
    if (d > 0.5 && d < 1.2 && Math.abs(frac(X / 1.1) - 0.5) < 0.18) { const red = t[C_SLIT * 3] > 120; O.c = red ? C_SLIT : C_GLASS; O.w = 1; O.k = 1; }
    return;
  }
  if (end === 4) { gateFace(t, k, afu, hT, d); return; }
  if (end === 2) {
    const y = hT - H * 0.76, rr = Math.hypot(afu, y), rad = FH * 0.46;
    if (rr < rad) {
      const pt = Math.atan2(y, U) / (Math.PI / 4);
      if (rr > rad * 0.86 || (rr > rad * 0.34 && Math.abs(frac(pt) - 0.5) > 0.41) || Math.abs(rr - rad * 0.34) < 0.07) { O.c = C_STONE_TOP; O.k = 1.05; return; }
      O.c = rr < rad * 0.34 ? C_GOLD : Math.floor(pt) & 1 ? C_BANNER : C_TRIM; O.k = 1.05; O.w = 1;
    } else if (afu < 0.6 && hT < 1.9) { O.c = C_WOOD; O.k = afu < 0.05 ? 0.5 : 0.8; }
    return;
  }
  const z0 = e.z0 > 0 ? e.z0 : H > 8 ? 2.4 : 0.4, y = hT - z0;
  if (y <= 0) return;
  const fl = Math.floor(y / topD), fy = y - fl * topD;
  if (H > 8 && fy < 0.24) { if (TRIMMED[si]) { O.c = C_TRIM; O.k = 0.95; } else O.k = k * 1.12; return; }
  if (winQ === 9 || fy < 0.75 || (fl + 1) * topD + z0 > H + 1) return;
  const round = ROUND[si], top = Math.min(topD - 0.75, si === ELVEN || si === ICE ? 3.6 : 2.7), spring = top - (round ? winHalf : winHalf * 2.1), up = (fy - spring) / (top - spring);
  const half = up <= 0 ? winHalf : up < 1 ? winHalf * (round ? Math.sqrt(1 - up * up) : 1 - up * up) : 0;
  if (fy > 0.95 && winQ < half) {
    if (fin > 0 && (winQ < 0.05 || Math.abs(fy - spring) < 0.05)) { O.c = C_STONE_TOP; O.k = 0.9; return; }
    const red = t[C_SLIT * 3] > 120;
    O.c = red ? C_SLIT : C_GLASS; O.k = red && up > 0 ? 0.85 + 0.3 * up : 1; O.w = 1;
  } else if (fy < top + 0.2 && winQ < (up <= 0 ? winHalf : Math.max(half, winHalf * 0.4)) + 0.17) {
    if (si === ELVEN) { O.c = C_TRIM; O.k = 0.95; } else O.k = k * 1.15;
  }
}

/** The wall over a gate: the arch with the portcullis drawn up in it, the castle's arms, a window either side. */
function gateFace(t: Float32Array, k: number, afu: number, hT: number, d: number) {
  const O = faceOut, w = GATE_HALF, q = afu / w, rise = ROUND[si] ? Math.sqrt(Math.max(0, 1 - q * q)) : 1 - q ** 1.7, arch = q < 1 ? GATE_CLEAR + (ARCH - GATE_CLEAR) * rise : 0;
  if (hT < arch) {
    const bx = frac(X / 0.62), by = frac(hT / 0.7);
    O.c = C_IRON; O.k = bx < 0.36 || by < 0.26 ? 1.15 - 0.3 * bx : 0.3;
    return;
  }
  if (hT < arch + 0.42 || (q >= 1 && hT < GATE_CLEAR + 0.4)) { if (TRIMMED[si]) { O.c = C_TRIM; O.k = 0.95; } else O.k = k * (Math.floor(Math.atan2(hT - GATE_CLEAR, U) * 5) & 1 ? 1.16 : 1.04); return; }
  // The arms on a shield.
  const y = hT - (ARCH + 0.6), hh = Math.min(2.5, H - ARCH - 1.5), v = y / hh;
  if (v > 0 && v < 1) {
    const half = v > 0.45 ? 0.95 : 0.95 * Math.sqrt(1 - ((0.45 - v) / 0.45) ** 2);
    if (afu < half) {
      if (afu > half - 0.14 || v > 0.94) { O.c = C_GOLD; O.k = 1; return; }
      const cy = y - hh * 0.55, r = 0.5, a = hs >> 4 & 3;
      O.c = (a === 0 ? afu + Math.abs(cy) < r * 1.15 : a === 1 ? afu * afu + cy * cy < r * r : a === 2 ? (afu < 0.15 && Math.abs(cy) < 0.7) || (afu < 0.5 && Math.abs(cy - 0.2) < 0.15) : Math.abs(cy + afu * 0.9) < 0.22) ? C_ARMS : C_BANNER;
      O.k = U < 0 ? 1.05 : 0.93;
      return;
    }
    const wq = Math.abs(afu - 1.85), wh = v < 0.62 ? 0.34 : 0.34 * Math.sqrt(Math.max(0, 1 - ((v - 0.62) / 0.38) ** 2));
    if (v > 0.1 && wq < wh) { const red = t[C_SLIT * 3] > 120; O.c = red ? C_SLIT : C_GLASS; O.k = 1; O.w = 1; return; }
    if (wq < 0.5) { O.k = k * 1.13; return; }
  }
  // Corbels under the battlements.
  if (d > 0.4 && d < 0.95 && Math.abs(frac(X / 0.95) - 0.5) < 0.32) O.k = k * 0.62;
}

/** The castle's arms on a banner 1.7 wide and `span` long, at hx across it and v (0..1) up it: gold border, charge, fringe. */
function arms(v: number, span: number) {
  const O = faceOut, ax = hx < 0 ? -hx : hx, a = hs >> 4 & 3;
  O.c = C_BANNER; O.k = 0.95 + 0.1 * Math.sin(hx * 4 + v * 5) * det;
  if (ax > 0.71 || v > 0.965 || (v < 0.06 && frac(X / 0.24) < 0.6)) { O.c = C_GOLD; return; }
  if (v < 0.06) { O.k *= 0.65; return; }
  const cy = (v - 0.62) * span, r = 0.45;
  if ((a === 0 ? ax + Math.abs(cy) < r * 1.2 : a === 1 ? ax * ax + cy * cy < r * r : a === 2 ? (ax < 0.15 && Math.abs(cy) < 0.65) || (ax < 0.45 && Math.abs(cy - 0.16) < 0.14)
    : Math.abs(cy + ax * 0.9) < 0.18 || Math.abs(cy + 0.5 + ax * 0.9) < 0.18) || (v > 0.15 && v < 0.21)) O.c = C_ARMS;
}

function craft(e: Elem, fu0: number, fh: number, hT: number, detail: number) {
  const O = faceOut, fu = fu0 + 80, y = hT - e.z0;
  if (e.wall === C_IRON) {
    // A portcullis: bars over the dark of the passage.
    const bar = frac(fu / 0.62) < 0.36 || frac(hT / 0.7) < 0.26;
    O.k = bar ? 1.15 - 0.2 * frac(fu / 0.62) : 0.32;
    return;
  }
  if (e.wall === C_WOOD) {
    // A hoarding: planks, beams along top and foot, shutters.
    const rv = Math.sin(Math.floor(fu / 0.34) * 12.9);
    O.k = 0.94 + 0.1 * rv - (frac(fu / 0.34) < 0.16 ? 0.2 * detail : 0);
    if (y < 0.24 || e.h - hT < 0.2 && hT < e.h) { O.c = C_TIMBER; O.k = 0.95; }
    else if (detail > 0.2 && Math.abs(frac(fu / 1.7) - 0.5) < 0.16 && e.h - hT > 0.5 && e.h - hT < 1.2) { O.c = C_SLIT; O.k = 0.8; }
    return;
  }
  // Cloth: broad stripes.
  if (hT < e.h && frac(fu / 1.1) < 0.5) O.k = 0.86;
}
