// Towns and castles on the World Map (huge landmarks, Todd 2026-12-12: "We have a huge globe with so much
// open space, so we don't need tiny icons for towns and castles. They should be visible from the world
// map"). Each laid-out place (structures.ts) is painted into the map's pixels from its real layout: walls,
// towers, roofs and streets seen from above, at true scale once zoomed in and grown to a minimum size
// further out, so a castle stays a castle on the map instead of turning into a dot.
import { dot, fromFace, type V3 } from './sphere';
import { CODE_STREET, hasStructure, peekStructure, STRUCT_R, structTop, topOut, topRGB, rgbOut, type Structure } from './structures';
import { placeById, STARFORGE_ID } from './places';
import { forgeFrame, forgeParts, structureStep } from './gen';
import { FORGE_OUT, FORGE_R, forgeGround, Ground, type ForgeFrame } from './forge-ground';

/**
 * Drawn wall width (map pixels; the map is 180 px across on a phone) a place grows to when its true size
 * is smaller, by tier: zoomed out, a castle is still a castle a fifth of the map across, not a dot.
 */
export const FOOT_MIN: Record<string, number> = { hamlet: 22, town: 30, city: 36, castle: 40, ruins: 22, forge: 58 };
/** Below this width (no room between neighbours) a place keeps its glyph instead of a plan. */
export const FOOT_FLOOR = 9;
/** Map scale (tiles per pixel) from which places near the centre are laid out for their real plans. */
export const FOOT_LAYOUT_TPP = 24;

const tierOf = (q: { id: string; kind: string; tier?: string }) => q.id === STARFORGE_ID ? 'forge' : q.kind === 'castle' ? 'castle' : q.kind === 'ruins' ? 'ruins' : q.tier ?? 'town';

interface Frame { ex: V3; ey: V3; g00: number; g01: number; g11: number; det: number }
const frames = new Map<string, Frame>();
function frameOf(s: { id: string; face: number; i: number; j: number }): Frame {
  let f = frames.get(s.id);
  if (!f) {
    const a = fromFace(s.face, s.i, s.j + 0.5), b = fromFace(s.face, s.i + 1, s.j + 0.5);
    const c = fromFace(s.face, s.i + 0.5, s.j), d = fromFace(s.face, s.i + 0.5, s.j + 1);
    const ex: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ey: V3 = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    const g00 = dot(ex, ex), g01 = dot(ex, ey), g11 = dot(ey, ey);
    f = { ex, ey, g00, g01, g11, det: g00 * g11 - g01 * g01 };
    if (frames.size > 256) frames.clear();
    frames.set(s.id, f);
  }
  return f;
}

/**
 * Drawn width (map pixels) of a place of wall radius R at `tpp` tiles per pixel, given `room` (the widest
 * it can be without overlapping a plan already placed), and its magnification over true scale. True
 * scale once that is bigger; a little smaller than FOOT_MIN when the whole globe is in view.
 */
export function footSize(R: number, tier: string, tpp: number, room = Infinity) {
  const globe = tpp > 360 ? Math.max(0.55, 1 - 0.45 * Math.log2(tpp / 360) / 4) : 1;
  const real = 2 * (R + 1.5) / tpp, want = Math.min((FOOT_MIN[tier] ?? 14) * globe, room);
  const px = Math.max(real, want);
  return { px, mag: Math.max(1, px / real) };
}

/** Neighbours at least this far apart (map pixels) both get plans; closer, the bigger one stands for both. */
const SHARE_PX = 16;
/** Which plan is placed first where places crowd: castles, then cities, towns and ports, ruins, hamlets. */
const RANK: Record<string, number> = { forge: -1, castle: 0, city: 1, town: 2, ruins: 3, hamlet: 4 };

export interface FootView { W: number; H: number; k: number; c: V3; u: V3; e: V3 }

export interface Footprints {
  /** Places drawn as plans, with their half-size in map pixels (labels and rings go round it). */
  drawn: Map<string, number>;
  /** Places near the view centre still to be laid out for their real plans (nearest first). */
  pending: string[];
  /** Smaller places inside a bigger place's plan at this zoom: not drawn (zooming in brings them back). */
  hidden: Set<string>;
}

const sub = [0.25, 0.75];

/**
 * Paint the towns and castles among `ids` into rgb (3 bytes per pixel, the map's terrain colours): from
 * the real layout (structures.ts) once there is one, else a stand-in plan of the same kind (walls, towers,
 * roofs and streets). Where places crowd, the bigger kind is placed first at full size; the others
 * shrink to fit beside it, or, inside it, are left out at this zoom (`hidden`).
 */
export function paintFootprints(rgb: Uint8ClampedArray, kind: Uint8Array, anim: Uint8Array, cloud: Float32Array, v: FootView, seed: number, ids: string[], tpp: number): Footprints {
  const drawn = new Map<string, number>(), hidden = new Set<string>(), pending: { id: string; d: number }[] = [];
  const { W, H, k } = v, cx = W / 2, cy = H / 2;
  const cands: { id: string; q: NonNullable<ReturnType<typeof placeById>>; x: number; y: number; tier: string }[] = [];
  for (const id of new Set(ids)) {
    const q = placeById(seed, id);
    if (!q || !hasStructure(q) || dot(q.p, v.c) <= 0.05) continue;
    const x = cx + dot(q.p, v.e) * k, y = cy - dot(q.p, v.u) * k;
    if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
    cands.push({ id, q, x, y, tier: tierOf(q) });
  }
  cands.sort((a, b) => (RANK[a.tier] ?? 5) - (RANK[b.tier] ?? 5) || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const placed: { x: number; y: number; r: number }[] = [];
  // A smaller kind is never drawn bigger than a bigger kind on the same map (a town under a castle's size).
  let cap = Infinity, capNext = Infinity, rank = -9;
  for (let ci = 0; ci < cands.length; ci++) {
    const { id, q, x: px0, y: py0, tier } = cands[ci];
    const rk = RANK[tier] ?? 5;
    if (rk !== rank) { cap = Math.min(cap, capNext); rank = rk; }
    // Room: the widest plan that keeps a pixel clear of every plan placed so far, and leaves a neighbour
    // still to come at least SHARE_PX off room for its own (a closer one is folded into this plan).
    let room = Infinity, inside = false;
    for (const o of placed) {
      const d = Math.hypot(o.x - px0, o.y - py0);
      if (d < o.r) inside = true;
      room = Math.min(room, 2 * (d - o.r - 1));
    }
    for (let cj = ci + 1; cj < cands.length; cj++) {
      const d = Math.hypot(cands[cj].x - px0, cands[cj].y - py0);
      if (d >= SHARE_PX) room = Math.min(room, 1.2 * d);
    }
    if (inside) { hidden.add(id); continue; }
    if (tier === 'forge') {
      const fr = forgeFrame(seed);
      if (!fr) continue;
      if (tpp <= FOOT_LAYOUT_TPP) for (const o of forgeParts(seed)) if (peekStructure(seed, o.id) === undefined) pending.push({ id: o.id, d: Math.hypot(px0 - cx, py0 - cy) });
      const { px, mag } = footSize(FORGE_R, tier, tpp);
      paintForge(rgb, anim, cloud, v, seed, fr, q.p, px / 2, mag);
      placed.push({ x: px0, y: py0, r: px / 2 });
      drawn.set(id, px / 2);
      continue;
    }
    const s = peekStructure(seed, id);
    if (s === undefined && tpp <= FOOT_LAYOUT_TPP) pending.push({ id, d: Math.hypot(px0 - cx, py0 - cy) });
    const R = s ? s.R : STRUCT_R[tier] ?? 15;
    const { px, mag } = footSize(R, tier, tpp, Math.min(room, cap));
    if (px < FOOT_FLOOR) continue;
    placed.push({ x: px0, y: py0, r: px / 2 });
    capNext = Math.min(capNext, px);
    const half = (s ? s.ext / (s.R + 1.5) : 1) * px / 2 + 1;
    const sx = s ? cx + dot(s.p, v.e) * k : px0, sy = s ? cy - dot(s.p, v.u) * k : py0;
    const x0 = Math.max(0, Math.floor(sx - half)), x1 = Math.min(W - 1, Math.ceil(sx + half));
    const y0 = Math.max(0, Math.floor(sy - half)), y1 = Math.min(H - 1, Math.ceil(sy + half));
    if (x0 > x1 || y0 > y1) continue;
    const F = s ? frameOf(s) : null, bw = x1 - x0 + 1, cov = new Float32Array(bw * (y1 - y0 + 1));
    const em = s ? null : emblem(q.kind, tier, hashId(id));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const o = y * W + x;
      if (kind[o] < 2) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const fy of sub) for (const fx of sub) {
        if (em) {
          // Stand-in plan, upright on the screen, in units of its wall radius.
          const c = em((x + fx - px0) / (px / 2), (y + fy - py0) / (px / 2));
          if (c) { r += c[0]; g += c[1]; b += c[2]; n++; }
          continue;
        }
        // The map pixel back to the globe, then to the place's tiles (shrunk by the magnification).
        const a = (x + fx - cx) / k, bb = (cy - (y + fy)) / k, r2 = a * a + bb * bb;
        if (r2 >= 1) continue;
        const zz = Math.sqrt(1 - r2);
        const P: V3 = [v.e[0] * a + v.u[0] * bb + v.c[0] * zz, v.e[1] * a + v.u[1] * bb + v.c[1] * zz, v.e[2] * a + v.u[2] * bb + v.c[2] * zz];
        const st = s!, kk = dot(P, st.p), d: V3 = [P[0] / kk - st.p[0], P[1] / kk - st.p[1], P[2] / kk - st.p[2]];
        const da = dot(d, F!.ex), db = dot(d, F!.ey);
        const u = (F!.g11 * da - F!.g01 * db) / F!.det / mag, w = (F!.g00 * db - F!.g01 * da) / F!.det / mag;
        if (u < -st.ext || u > st.ext || w < -st.ext || w > st.ext) continue;
        const e = structTop(st, u, w);
        if (e >= 0) {
          topRGB(st, st.elems[e], u, w, 0);
          // Taller reads lighter (towers and keeps stand out of the roofs).
          const lift = 0.78 + 0.3 * Math.min(1, topOut.h / 14);
          r += rgbOut[0] * lift; g += rgbOut[1] * lift; b += rgbOut[2] * lift; n++;
        } else {
          // Streets, and the trodden ground of yards and lanes inside the walls: the whole town reads as one place.
          const S = 2 * st.ext + 1, ci = Math.round(u) + st.ext, cj = Math.round(w) + st.ext;
          if (ci >= 0 && cj >= 0 && ci < S && cj < S && st.code[cj * S + ci] === CODE_STREET) { r += 204; g += 182; b += 134; n++; }
          else if (u * u + w * w < st.R * st.R) { r += 150; g += 140; b += 104; n++; }
        }
      }
      if (!n) continue;
      // Under the clouds over unvisited lands it shows only as much as the cloud lets through.
      const t = n / 4 * (1 - cloud[o]);
      if (t < 0.05) continue;
      rgb[o * 3] = rgb[o * 3] * (1 - t) + (r / n) * t;
      rgb[o * 3 + 1] = rgb[o * 3 + 1] * (1 - t) + (g / n) * t;
      rgb[o * 3 + 2] = rgb[o * 3 + 2] * (1 - t) + (b / n) * t;
      anim[o] = 0;
      cov[(y - y0) * bw + (x - x0)] = t;
    }
    // A dark rim round the built-up part, so the plan reads against any ground.
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y - y0) * bw + (x - x0);
      if (cov[i] > 0.2) continue;
      let m = 0;
      if (x > x0) m = Math.max(m, cov[i - 1]);
      if (x < x1) m = Math.max(m, cov[i + 1]);
      if (y > y0) m = Math.max(m, cov[i - bw]);
      if (y < y1) m = Math.max(m, cov[i + bw]);
      if (m < 0.5) continue;
      const o = (y * W + x) * 3, dk = 0.55;
      rgb[o] *= dk; rgb[o + 1] *= dk; rgb[o + 2] *= dk;
    }
    drawn.set(id, half);
  }
  pending.sort((a, b) => a.d - b.d);
  return { drawn, hidden, pending: pending.slice(0, 8).map(o => o.id) };
}

/** The Starforge: its burnt ground, moat, rivers and roads (forge-ground.ts) and its works from above, or stand-ins for them until they are laid out. */
function paintForge(rgb: Uint8ClampedArray, anim: Uint8Array, cloud: Float32Array, v: FootView, seed: number, fr: ForgeFrame, p: V3, rad: number, mag: number) {
  const { W, H, k } = v, cx = W / 2, cy = H / 2, sx = cx + dot(p, v.e) * k, sy = cy - dot(p, v.u) * k;
  const half = rad * FORGE_OUT / FORGE_R + 1, F = frameOf({ id: `forge@${seed}`, ...fr });
  const parts = forgeParts(seed).map(o => peekStructure(seed, o.id) ?? null);
  for (let y = Math.max(0, Math.floor(sy - half)); y <= Math.min(H - 1, Math.ceil(sy + half)); y++) for (let x = Math.max(0, Math.floor(sx - half)); x <= Math.min(W - 1, Math.ceil(sx + half)); x++) {
    const o = y * W + x;
    let r = 0, g = 0, b = 0, n = 0;
    for (const fy of sub) for (const fx of sub) {
      const qx = (x + fx - cx) / k, qy = (cy - (y + fy)) / k, r2 = qx * qx + qy * qy;
      if (r2 >= 1) continue;
      const zz = Math.sqrt(1 - r2), P: V3 = [v.e[0] * qx + v.u[0] * qy + v.c[0] * zz, v.e[1] * qx + v.u[1] * qy + v.c[1] * zz, v.e[2] * qx + v.u[2] * qy + v.c[2] * zz];
      const kk = dot(P, p), d: V3 = [P[0] / kk - p[0], P[1] / kk - p[1], P[2] / kk - p[2]], da = dot(d, F.ex), db = dot(d, F.ey);
      const u = (F.g11 * da - F.g01 * db) / F.det / mag, w = (F.g00 * db - F.g01 * da) / F.det / mag;
      const a = u * fr.gx + w * fr.gy, c = w * fr.gx - u * fr.gy, gr = forgeGround(a, c);
      if (gr.g === Ground.Natural) continue;
      const share = gr.g === Ground.Lava ? 1 : gr.share, hot = Math.sin(a * 0.3) * Math.sin(c * 0.3);
      let col: ArrayLike<number> = gr.g === Ground.Lava ? [246 + 9 * hot, 112 + 50 * hot, 30] : gr.g === Ground.Road ? [122, 88, 74] : [58 + 8 * hot, 44 + 6 * hot, 48 + 6 * hot];
      let lift = 1;
      for (let q = 0; q < parts.length; q++) {
        const s = parts[q];
        if (!s) continue;
        const lu = u - (s.i - fr.i), lw = w - (s.j - fr.j);
        if (Math.abs(lu) > s.ext || Math.abs(lw) > s.ext) continue;
        const e = structTop(s, lu, lw);
        if (e < 0) continue;
        lift = 0.85 + 0.75 * Math.min(1, topOut.h / 60);
        topRGB(s, s.elems[e], lu, lw, 0);
        col = rgbOut;
        break;
      }
      if (!parts[0]) col = forgeEmblem(a, c) ?? col;
      r += col[0] * lift * share; g += col[1] * lift * share; b += col[2] * lift * share; n += share;
    }
    const t = n / 4 * (1 - cloud[o]);
    if (t < 0.03) continue;
    rgb[o * 3] = rgb[o * 3] * (1 - t) + r / n * t; rgb[o * 3 + 1] = rgb[o * 3 + 1] * (1 - t) + g / n * t; rgb[o * 3 + 2] = rgb[o * 3 + 2] * (1 - t) + b / n * t;
    if (t > 0.5) anim[o] = 0;
  }
}
const KEEP_DARK: RGB3 = [44, 34, 44], SPIRE: RGB3 = [140, 28, 28], STAR: RGB3 = [255, 226, 150], FIRE: RGB3 = [255, 140, 40];
/** Stand-ins for its works, in tiles out from the middle toward the gate and to its side. */
function forgeEmblem(a: number, b: number): RGB3 | null {
  const r = Math.hypot(a + 20, b), ab = Math.abs(b), at = (x: number, y: number) => Math.hypot(a - x, ab - y);
  if (r < 7) return STAR;
  if (r < 16) return KEEP_DARK;
  for (const [x, y] of [[-7, 18], [-31, 18], [32, 7], [76, 10]]) if (at(x, y) < 5) return SPIRE;
  const R = Math.hypot(a, b);
  if (R > 30.5 && R < 35 && Math.min(Math.abs(a), ab) > 6) return KEEP_DARK;
  for (const [x, y, w] of [[31, 74, 9], [-75, 32, 17]]) { const d = at(x, y); if (d < 5) return FIRE; if (d < w) return KEEP_DARK; }
  return null;
}

/** One layout step for the first pending place (a chunk of its ground, or the layout); true when one was laid out. */
export function layoutStep(seed: number, pending: string[]): boolean {
  for (const id of pending) {
    if (peekStructure(seed, id) !== undefined) continue;
    const q = placeById(seed, id) ?? forgeParts(seed).find(o => o.id === id);
    if (!q) continue;
    return !!structureStep(seed, q, 1);
  }
  return false;
}

function hashId(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

type RGB3 = readonly [number, number, number];
const STONE: RGB3 = [176, 170, 152], TOWER: RGB3 = [204, 198, 180], CONE: RGB3 = [70, 92, 168], KEEP: RGB3 = [214, 208, 192];
const YARD: RGB3 = [150, 140, 104], STREET: RGB3 = [204, 182, 134], GATE: RGB3 = [112, 92, 70];
const ROOFS: RGB3[] = [[178, 74, 58], [190, 92, 60], [80, 96, 158], [146, 100, 66], [168, 62, 52]];
const RUBBLE: RGB3 = [138, 134, 126];

/**
 * A stand-in plan for a place not laid out yet (the map zoomed far out, or before its ground is in):
 * returns the colour at (x, y), in units of the wall radius (y down), or null outside it.
 */
function emblem(kind: string, tier: string, h: number): (x: number, y: number) => RGB3 | null {
  const circ = (x: number, y: number, ax: number, ay: number, r: number) => (x - ax) ** 2 + (y - ay) ** 2 < r * r;
  if (kind === 'castle') {
    return (x, y) => {
      const m = Math.max(Math.abs(x), Math.abs(y));
      for (const [ax, ay] of [[-0.84, -0.84], [0.84, -0.84], [-0.84, 0.84], [0.84, 0.84], [-0.84, 0], [0.84, 0], [0, -0.84]]) {
        const r = ax && ay ? 0.2 : 0.14;
        if (circ(x, y, ax, ay, r)) return circ(x, y, ax, ay, r * 0.5) ? CONE : TOWER;
      }
      if (Math.abs(x) < 0.16 && y > 0.66 && y < 1.02) return Math.abs(x) < 0.07 ? GATE : TOWER;   // gatehouse
      if (m > 1.02) return null;
      if (m > 0.78) return STONE;
      if (circ(x, y, 0, -0.18, 0.17)) return circ(x, y, 0, -0.18, 0.09) ? CONE : TOWER;          // great tower
      if (Math.abs(x) < 0.36 && Math.abs(y + 0.18) < 0.3) return KEEP;                         // keep
      if (Math.abs(x) < 0.08 && y > 0) return STREET;
      if (Math.abs(y - 0.45) < 0.12 && Math.abs(x) > 0.3 && Math.abs(x) < 0.68) return ROOFS[(h >>> 3) % ROOFS.length];
      return YARD;
    };
  }
  const walled = kind !== 'ruins' && tier !== 'hamlet', cell = tier === 'city' ? 0.24 : tier === 'hamlet' ? 0.36 : 0.3;
  const towers = tier === 'city' ? 10 : 8;
  return (x, y) => {
    const r = Math.hypot(x, y), ang = Math.atan2(y, x);
    if (kind === 'ruins') {
      // A broken ring of walls round rubble.
      const seg = Math.floor((ang + Math.PI) / (Math.PI * 2) * 9);
      if (r > 0.84 && r < 0.98) return (h >>> seg) & 1 && seg % 3 ? RUBBLE : null;
      if (r >= 0.84) return null;
      const gx = Math.floor(x / 0.28), gy = Math.floor(y / 0.28), hh = Math.imul(h ^ (gx * 73 + gy * 151), 2654435761) >>> 0;
      return (hh & 7) < 2 ? RUBBLE : null;
    }
    if (walled) {
      for (let t = 0; t < towers; t++) {
        const a = (t + 0.5) / towers * Math.PI * 2;
        if (circ(x, y, Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0.12)) return circ(x, y, Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0.06) ? CONE : TOWER;
      }
      if (r > 1.0) return null;
      if (r > 0.86) return Math.abs(x) < 0.1 && y > 0 ? STREET : STONE;   // the wall, a gate at the bottom
    } else if (r > 0.95) return null;
    // Main streets crossing at the market, and houses in blocks between them.
    if (Math.abs(x) < 0.07 || Math.abs(y) < 0.07) return STREET;
    if (tier === 'city' && r < 0.22) return circ(x, y, 0, 0, 0.12) ? CONE : TOWER;   // the city's tower
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const fx = x / cell - gx, fy = y / cell - gy;
    const hh = Math.imul(h ^ (gx * 73 + gy * 151), 2654435761) >>> 0;
    if ((hh & 7) === 0 || (!walled && (hh & 3) === 1)) return YARD;
    if (fx < 0.14 || fy < 0.14) return YARD;
    return ROOFS[(hh >>> 4) % ROOFS.length];
  };
}
