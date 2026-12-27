// Monsters seen from any side (Todd 2026-12-27: "being able to see the fight from any angle ... that would
// require all the enemies to be 3D or at least have sprites for all directions"). Every monster is drawn
// once, from one side, out of simple shapes (art.ts MONSTERS, monsters/bodies/, traits.ts). Instead of
// drawing each again for every direction, a Recorder keeps the shapes as they are drawn, lift() works out
// how deep each one sits (what it was painted over, and what it is attached to), and paintTurned()
// rasterises them again from any side with a depth buffer, in the same shading. A new monster needs nothing.
//
// Model space is the drawing's own: x right, y down, z toward the viewer of the original drawing.
// Pure rasterising (no DOM): art.ts makes, caches and blits the canvas.
import { BAYER, clamp, LX, LY, LZ, N4, Pix, type Lum, type Opt } from '../pix';

interface Base { m: number; /** Depth of its middle, and half its thickness. */ z: number; rz: number; /** The way its surface faces in the x-z plane (marks on a body): drawn only from that side. */ n?: [number, number]; facet?: boolean }
type Shape =
  | { k: 'ell'; x: number; y: number; rx: number; ry: number; o: Opt }
  | { k: 'cyl'; x: number; y: number; w: number; h: number; o: Opt }
  | { k: 'limb'; x0: number; y0: number; x1: number; y1: number; r: number; z1: number; o: Opt }
  | { k: 'poly'; p: number[]; lum: Lum; o: Opt }
  | { k: 'rect'; x: number; y: number; w: number; h: number; s: number }
  | { k: 'dot'; x: number; y: number; s: number; n0: number }
  | { k: 'line'; x0: number; y0: number; x1: number; y1: number; s: number; t: number; z1: number };
export type Op = Shape & Base;
/** The column a slab turns about: its own middle, or the monster's when it is one facet of a solid (a crystal's faces meet there). */
const pivot = (o: Op, q: readonly number[]) => o.facet ? 0 : (q[0] + q[2]) / 2;

/** A Pix that also keeps what is drawn into it (the drawing itself comes out exactly as in a plain Pix). */
export class Recorder extends Pix {
  ops: Op[] = [];
  private add(s: Shape, m: number) { this.ops.push({ ...s, m, z: 0, rz: 0 }); }
  override ell(x: number, y: number, rx: number, ry: number, m: number, o: Opt = {}) { super.ell(x, y, rx, ry, m, o); this.add({ k: 'ell', x, y, rx, ry, o }, m); }
  override cyl(x: number, y: number, w: number, h: number, m: number, o: Opt = {}) { super.cyl(x, y, w, h, m, o); this.add({ k: 'cyl', x, y, w, h, o }, m); }
  override limb(x0: number, y0: number, x1: number, y1: number, r: number, m: number, o: Opt = {}) { super.limb(x0, y0, x1, y1, r, m, o); this.add({ k: 'limb', x0, y0, x1, y1, r, z1: 0, o }, m); }
  override poly(p: number[], m: number, lum: Lum = 0.4, o: Opt = {}) { super.poly(p, m, lum, o); this.add({ k: 'poly', p, lum, o }, m); }
  override rect(x: number, y: number, w: number, h: number, m: number, s: number) { super.rect(x, y, w, h, m, s); this.add({ k: 'rect', x, y, w, h, s }, m); }
  override dot(x: number, y: number, m: number, s: number, size = 0) { super.dot(x, y, m, s, size); this.add({ k: 'dot', x, y, s, n0: size }, m); }
  override line(x0: number, y0: number, x1: number, y1: number, m: number, s: number, t = 1) { super.line(x0, y0, x1, y1, m, s, t); this.add({ k: 'line', x0, y0, x1, y1, s, t, z1: 0 }, m); }
}

const box = (o: Op): [number, number, number, number] => {
  switch (o.k) {
    case 'ell': return [o.x - o.rx, o.y - o.ry, o.x + o.rx, o.y + o.ry];
    case 'cyl': case 'rect': return [o.x, o.y, o.x + o.w, o.y + o.h];
    case 'dot': return [o.x, o.y, o.x + 1, o.y + 1];
    case 'poly': {
      const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < o.p.length; i += 2) { b[0] = Math.min(b[0], o.p[i]); b[2] = Math.max(b[2], o.p[i]); b[1] = Math.min(b[1], o.p[i + 1]); b[3] = Math.max(b[3], o.p[i + 1]); }
      return b;
    }
    default: { const r = o.k === 'limb' ? o.r : o.t / 2; return [Math.min(o.x0, o.x1) - r, Math.min(o.y0, o.y1) - r, Math.max(o.x0, o.x1) + r, Math.max(o.y0, o.y1) + r]; }
  }
};
const area = (o: Op) => {
  switch (o.k) {
    case 'ell': return Math.PI * o.rx * o.ry;
    case 'cyl': case 'rect': return o.w * o.h;
    case 'limb': return Math.hypot(o.x1 - o.x0, o.y1 - o.y0) * 2 * o.r + Math.PI * o.r * o.r;
    case 'poly': { let a = 0; for (let i = 0, j = o.p.length - 2; i < o.p.length; j = i, i += 2) a += o.p[j] * o.p[i + 1] - o.p[i] * o.p[j + 1]; return Math.abs(a) / 2; }
    default: return 1;
  }
};
const inPoly = (p: number[], x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
  }
  return inside;
};
/** A mark on a surface (an eye, a stripe, a highlight) rather than a part with a body of its own. */
const isMark = (o: Op) => o.k === 'dot' || o.k === 'rect' || (o.k === 'ell' && o.o.rim === false) || (o.k === 'line' && o.t < 0.9);

/** The front surface of `o` at (x, y): its depth there and the depth of its middle; null outside it. */
function surface(o: Op, x: number, y: number): { s: number; z: number } | null {
  switch (o.k) {
    case 'ell': { const d = ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2; return d > 1 ? null : { s: o.z + o.rz * Math.sqrt(1 - d), z: o.z }; }
    case 'cyl': { if (x < o.x || x > o.x + o.w || y < o.y || y > o.y + o.h) return null; const u = (x - o.x - o.w / 2) / (o.w / 2); return { s: o.z + o.rz * Math.sqrt(Math.max(0, 1 - u * u)), z: o.z }; }
    case 'limb': {
      const dx = o.x1 - o.x0, dy = o.y1 - o.y0, t = clamp(((x - o.x0) * dx + (y - o.y0) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = ((x - o.x0 - dx * t) ** 2 + (y - o.y0 - dy * t) ** 2) / (o.r * o.r), z = o.z + (o.z1 - o.z) * t;
      return d > 1 ? null : { s: z + o.r * Math.sqrt(1 - d), z };
    }
    case 'poly': return inPoly(o.p, x, y) ? { s: o.z + o.rz * 0.7, z: o.z } : null;
    default: return null;
  }
}

/** Designs the mirror test below misjudges: an outstretched arm or a held weapon, or a head turned aside. By body id or archetype number. */
export const FRONTAL: Record<string, boolean> = { 13: true, scarecrow: true, urchin: true, skeleton: true, cyclops: true, beholder: true, yeti: true, reaper: true, octo: true, penguin: false,
  hedgehog: false, mole: false, puffer: false, skull: true, armor: true, monkey: true };

/** Is the drawing much the same mirrored about its middle: drawn from the front, not in profile? */
export function looksFrontal(b: Pix) {
  let both = 0, any = 0;
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.ox; x++) {
    const l = b.data[y * b.w + b.ox - 1 - x] >= 0, r = b.ox + x < b.w && b.data[y * b.w + b.ox + x] >= 0;
    if (l && r) both++;
    if (l || r) any++;
  }
  return any > 0 && both / any > 0.7;
}

/** Give every shape of a drawing its depth. `frontal`: the monster faces the viewer; otherwise it is in profile, facing left. */
export function lift(src: readonly Op[], frontal: boolean): Op[] {
  const ops = src.map(o => ({ ...o })) as Op[], areas = ops.map(area);
  let core = 0;
  ops.forEach((o, i) => { if (!isMark(o) && o.k !== 'line' && areas[i] > (isMark(ops[core]) ? 0 : areas[core])) core = i; });
  const thick = (o: Op): number => {
    const [x0, y0, x1, y1] = box(o), w = x1 - x0, h = y1 - y0, mid = Math.abs(x0 + x1) / 2 < 0.8 + w * 0.1;
    switch (o.k) {
      case 'ell': return isMark(o) ? Math.min(o.rx, o.ry) * 0.45 : frontal && mid ? o.rx * 0.9 : Math.min(o.rx, o.ry) * 0.95;
      case 'cyl': return o.w / 2;
      case 'limb': return o.r;
      case 'poly': return frontal && mid && w > 5 ? w * 0.36 : Math.min(w, h) * 0.3;
      default: return 0;
    }
  };
  ops.forEach(o => {
    o.rz = thick(o);
    if (frontal && o.k === 'poly') { const [x0, , x1] = box(o); if (x1 - x0 > 2.5 && (Math.abs(x0) < 0.2 || Math.abs(x1) < 0.2)) { o.facet = true; o.rz = (x1 - x0) * 0.75; } }
  });
  // A swarm has no body: its members hang at depths of their own.
  const swarm = ops.length > 20 && areas[core] < 0.12 * areas.reduce((t, a) => t + a, 0), members: { x: number; y: number; z: number }[] = [];
  const C = ops[core], cb = box(C), cy = (cb[1] + cb[3]) / 2, legZ = C.rz * 0.6;
  /** The topmost shape painted before `i` at (x, y). */
  const under = (i: number, x: number, y: number) => {
    for (let j = i - 1; j >= 0; j--) if (!isMark(ops[j]) && ops[j].k !== 'line') { const s = surface(ops[j], x, y); if (s) return { ...s, j }; }
    return null;
  };
  // Legs. In profile the ones drawn before the body are the far pair, the ones after it the near pair; from
  // the front a crawler's several legs a side are spread along its body.
  const legSign = new Map<number, number>(), limbish = (o: Op) => o.k === 'cyl' || o.k === 'limb' || o.k === 'line' || (o.k === 'ell' && o.y > -2.2 && o.ry < 2);
  if (!frontal) {
    const legs = ops.map((o, i) => i).filter(i => { const o = ops[i], b = box(o); return i !== core && limbish(o) && !isMark(o) && (b[1] + b[3]) / 2 > cy && b[2] - b[0] < (cb[2] - cb[0]) * 0.6 && b[3] > cb[3] - 1; });
    const after = legs.some(i => i > core);
    for (const i of legs) legSign.set(i, i > core ? 1 : after || ops[i].m === ops[legs[0]].m ? -1 : 1);
  } else for (const side of [-1, 1]) {
    const legs = ops.map((o, i) => i).filter(i => { const o = ops[i]; return i !== core && (o.k === 'line' || o.k === 'limb') && !isMark(o) && Math.max(o.y0, o.y1) > -4 && Math.sign(o.x1) === side && Math.abs(o.x1) > 3; });
    if (legs.length > 1) legs.forEach((i, k) => legSign.set(i, (k / (legs.length - 1) - 0.5) * 2));
  }
  const out: Op[] = [];
  ops.forEach((o, i) => {
    out.push(o);
    if (i === core) return;
    const mark = isMark(o), leg = legSign.get(i);
    if (swarm) {
      const [x0, y0, x1, y1] = box(o), x = (x0 + x1) / 2, y = (y0 + y1) / 2;
      let m = members.find(q => Math.hypot(q.x - x, q.y - y) < 3.4);
      if (!m) members.push(m = { x, y, z: 9 * Math.sin(members.length * 2.4) });
      o.z = m.z; if (o.k === 'limb' || o.k === 'line') o.z1 = m.z;
      return;
    }
    if (leg !== undefined) {
      o.z = leg * legZ;
      if (o.k === 'limb' || o.k === 'line') { o.z1 = frontal ? o.z * 1.5 : o.z; }
      return;
    }
    if (o.k === 'limb' || o.k === 'line') {
      // Each end sits on what it was painted over; a free end stays level with the other.
      const a = under(i, o.x0, o.y0), b = under(i, o.x1, o.y1);
      const end = (u: typeof a) => u && (mark || areas[i] < 0.12 * areas[u.j] ? u.s - (o.k === 'limb' ? o.r * 0.3 : 0) : u.z + (u.s - u.z) * 0.4);
      const za = end(a), zb = end(b), free = i < core && !a && !b ? -C.rz * 0.1 : 0;
      o.z = za ?? zb ?? free; o.z1 = zb ?? za ?? free;
      if (mark && a) o.n = normal(ops[a.j], o.x0, a.s);
    } else {
      const [x0, y0, x1, y1] = box(o), x = (x0 + x1) / 2, y = (y0 + y1) / 2, u = under(i, x, y);
      if (u) {
        const q = box(ops[u.j]), inside = i > core && u.j !== core && x0 >= q[0] - 0.3 && x1 <= q[2] + 0.3 && y0 >= q[1] - 0.3 && y1 <= q[3] + 0.3;   // an eye in its socket
        if (inside && !mark) o.rz *= 0.5;
        o.z = mark ? u.s : inside || areas[i] < 0.3 * areas[u.j] ? u.s - o.rz * 0.4 : Math.max(u.z, u.s - o.rz * 0.85);
        if (mark) o.n = normal(ops[u.j], x, u.s);
      } else if (i < core && surface(C, x, y)) o.z = -C.rz * (frontal ? 0.35 : 0.5);
      else {
        // Beside the body: level with whatever it touches (a claw with its leg, a snout with the head).
        const near = [[x0, y], [x1, y], [x, y0], [x, y1], [x0, y1], [x1, y1]].map(([a, b]) => under(i, a, b)).filter(v => v !== null);
        o.z = near.length ? near.reduce((t, v) => t + v.z, 0) / near.length : 0;
      }
    }
    // In profile only the near eye, ear or stripe was drawn: the far side has one too.
    const mid = o.k === 'limb' || o.k === 'line' ? (o.z + o.z1) / 2 : o.z;
    if (!frontal && mid > 0.5 && (mark || areas[i] < 0.12 * areas[core])) {
      const c = { ...o, z: -o.z, n: o.n && [o.n[0], -o.n[1]] } as Op;
      if (c.k === 'limb' || c.k === 'line') c.z1 = -c.z1;
      out.push(c);
    }
  });
  return out;
}

function normal(o: Op, x: number, s: number): [number, number] | undefined {
  if (o.k === 'limb' || o.k === 'poly') return [0, Math.sign(s) || 1];
  const [x0, , x1] = box(o), r = (x1 - x0) / 2 || 1, a = (x - (x0 + x1) / 2) / (r * r), b = (s - o.z) / (Math.max(0.5, o.rz) ** 2), l = Math.hypot(a, b) || 1;
  return [a / l, b / l];
}

/** Rasterise lifted shapes turned `a` radians (+: what faced the viewer now faces screen right) into the empty `b`, which has the palette. */
export function paintTurned(b: Pix, ops: readonly Op[], a: number) {
  const c = Math.cos(a), s = Math.sin(a), k = b.k, zb = new Float32Array(b.w * b.h).fill(-1e9);
  const X = (x: number, z: number) => x * c + z * s, D = (x: number, z: number) => z * c - x * s;
  /** Pix.fill with depth: `at` gives light and depth (units), or null outside the shape. */
  const fill = (x0: number, y0: number, x1: number, y1: number, m: number, o: Opt, at: (x: number, y: number) => number | null, depth: () => number) => {
    const xs = Math.max(-b.ox, Math.floor(x0)), ys = Math.max(-b.oy, Math.floor(y0)), bw = Math.min(b.w - b.ox - 1, Math.ceil(x1)) - xs + 1, bh = Math.min(b.h - b.oy - 1, Math.ceil(y1)) - ys + 1;
    if (bw <= 0 || bh <= 0) return;
    const mask = new Int8Array(bw * bh).fill(-1), dep = new Float32Array(bw * bh), writes: number[] = [];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const l = at(xs + x + 0.5, ys + y + 0.5);
      if (l === null) continue;
      const gx = xs + x + b.ox, gy = ys + y + b.oy, v = l + (o.bias ?? 0) + (BAYER[(gy & 3) * 4 + (gx & 3)] / 16 - 0.47) * 0.2;
      mask[y * bw + x] = v > 0.86 && o.spec !== false ? 4 : v > 0.5 ? 3 : v > 0.14 ? 2 : 1;
      dep[y * bw + x] = depth();
    }
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let sh = mask[y * bw + x];
      if (sh < 0) continue;
      const i = (ys + y + b.oy) * b.w + xs + x + b.ox, d = dep[y * bw + x];
      if (d < zb[i]) continue;
      if (o.rim !== false) for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && mask[ny * bw + nx] >= 0) continue;
        const gx = xs + nx + b.ox, gy = ys + ny + b.oy, prev = gx < 0 || gy < 0 || gx >= b.w || gy >= b.h ? -1 : b.data[gy * b.w + gx];
        if (prev >= 0 && Math.floor(prev / 5) !== m) { sh = 0; break; }
      }
      writes.push(i, m * 5 + sh, d);
    }
    for (let i = 0; i < writes.length; i += 3) { b.data[writes[i]] = writes[i + 1]; zb[writes[i]] = writes[i + 2]; }
  };
  const mark = (x: number, y: number, w: number, h: number, v: number, d: number) => {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const gx = x + xx + b.ox, gy = y + yy + b.oy;
      if (gx < 0 || gy < 0 || gx >= b.w || gy >= b.h || d < zb[gy * b.w + gx]) continue;
      b.data[gy * b.w + gx] = v; zb[gy * b.w + gx] = d;
    }
  };
  const mid = (o: Op) => { if (o.k === 'limb' || o.k === 'line') return D((o.x0 + o.x1) / 2, (o.z + o.z1) / 2); const q = box(o); return D((q[0] + q[2]) / 2, o.z); };
  const order = ops.map((o, i) => ({ o, i, d: isMark(o) ? 1e4 : mid(o) })).sort((p, q) => p.d - q.d || p.i - q.i);
  let dNow = 0;
  const depth = () => dNow;
  for (const { o, i: nth } of order) {
    const over = 0.7 + nth * 0.03;   // marks lie on the surface, each over the ones drawn before it
    const face = o.n ? D(o.n[0], o.n[1]) : 1;   // how squarely a mark's surface faces the viewer
    if (face < 0.05) continue;
    switch (o.k) {
      case 'ell': {
        const flat = isMark(o), cx = X(o.x, o.z) * k, y0 = o.y * k, rx = Math.max(0.6, Math.hypot(o.rx * c, o.rz * s) * k), ry = Math.max(0.6, o.ry * k), rd = flat ? 0 : Math.hypot(o.rx * s, o.rz * c), d0 = D(o.x, o.z) + (flat ? over : 0);
        fill(cx - rx, y0 - ry, cx + rx, y0 + ry, o.m, o.o, (x, y) => {
          const nx = (x - cx) / rx, ny = (y - y0) / ry, d = nx * nx + ny * ny;
          if (d > 1) return null;
          const u = Math.sqrt(1 - d); dNow = d0 + rd * u;
          return nx * LX + ny * LY + u * LZ;
        }, depth);
        break;
      }
      case 'cyl': {
        const cx = X(o.x + o.w / 2, o.z) * k, hw = Math.max(0.5, o.w / 2 * k), X0 = Math.round(cx - hw), Y0 = Math.round(o.y * k), W = Math.max(1, Math.round(hw * 2)), H = Math.max(1, Math.round(o.h * k)), d0 = D(o.x + o.w / 2, o.z);
        fill(X0, Y0, X0 + W - 1, Y0 + H - 1, o.m, o.o, (x, y) => {
          if (x < X0 || x > X0 + W || y < Y0 || y > Y0 + H) return null;
          const nx = clamp((x - X0 - W / 2) / (W / 2), -1, 1), u = Math.sqrt(1 - nx * nx);
          dNow = d0 + o.rz * u;
          return nx * LX + u * LZ + (0.5 - (y - Y0) / H) * 0.32 - 0.04;
        }, depth);
        break;
      }
      case 'limb': {
        const ax = X(o.x0, o.z) * k, ay = o.y0 * k, bx = X(o.x1, o.z1) * k, by = o.y1 * k, R = Math.max(0.7, o.r * k), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, da = D(o.x0, o.z), db = D(o.x1, o.z1);
        fill(Math.min(ax, bx) - R, Math.min(ay, by) - R, Math.max(ax, bx) + R, Math.max(ay, by) + R, o.m, o.o, (x, y) => {
          const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1), nx = (x - ax - dx * t) / R, ny = (y - ay - dy * t) / R, d = nx * nx + ny * ny;
          if (d > 1) return null;
          const u = Math.sqrt(1 - d); dNow = da + (db - da) * t + o.r * u;
          return nx * LX + ny * LY + u * LZ;
        }, depth);
        break;
      }
      case 'poly': {
        // A slab: it narrows to its own thickness edge on, and shows mirrored from behind.
        const q = box(o), xm = pivot(o, q), hw = Math.max(0.3, o.facet ? q[2] - q[0] : (q[2] - q[0]) / 2), f = Math.hypot(c, o.rz / hw * s) * (c < 0 ? -1 : 1), cx = X(xm, o.z), d0 = D(xm, o.z) + o.rz * 0.7;
        const p = o.p.map((v, i) => (i & 1 ? v : cx + (v - xm) * f) * k), e = hw * Math.abs(f) * k;
        fill(cx * k - e, q[1] * k, cx * k + e, q[3] * k, o.m, o.o, (x, y) => {
          if (!inPoly(p, x, y)) return null;
          const ox = (x / k - cx) / f; dNow = d0 - ox * s;
          return typeof o.lum === 'number' ? o.lum : o.lum(xm + ox, y / k);
        }, depth);
        break;
      }
      case 'rect': {
        const w = Math.max(1, Math.round(o.w * (o.n ? Math.max(0.3, face) : Math.max(0.3, Math.abs(c))) * k)), h = Math.max(1, Math.round(o.h * k));
        mark(Math.round(X(o.x + o.w / 2, o.z) * k - w / 2), Math.round(o.y * k), w, h, o.m * 5 + o.s, D(o.x + o.w / 2, o.z) + over);
        break;
      }
      case 'dot': {
        const n = o.n0 ? Math.max(1, Math.round(o.n0 * b.ds)) : Math.max(1, Math.round(k * 0.8)), hw = n / k / 2;
        mark(Math.round((X(o.x + hw, o.z) - hw) * k), Math.round(o.y * k), n, n, o.m * 5 + o.s, D(o.x + hw, o.z) + over);
        break;
      }
      case 'line': {
        const x0 = X(o.x0, o.z), x1 = X(o.x1, o.z1), d0 = D(o.x0, o.z) + (isMark(o) ? over : 0.5), d1 = D(o.x1, o.z1) + (isMark(o) ? over : 0.5), T = Math.max(1, Math.round(o.t * k)), n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(o.y1 - o.y0)) * k) + 1, off = Math.floor(T / 2);
        for (let i = 0; i <= n; i++) mark(Math.round((x0 + (x1 - x0) * i / n) * k) - off, Math.round((o.y0 + (o.y1 - o.y0) * i / n) * k) - off, T, T, o.m * 5 + o.s, d0 + (d1 - d0) * i / n);
        break;
      }
    }
  }
}

/** Steps a full turn is drawn in: fine enough to look smooth, few enough to cache. */
export const TURN_STEPS = 24;
/**
 * How far to turn a monster's drawing when the camera has swung `view` radians round the fight. It faces the
 * party: head on from the party's side, its back from behind. One drawn in profile stands side-on in the
 * party's own view (as it always has) and squares up to the party as the camera leaves that view.
 */
export function monsterTurn(view: number, frontal: boolean) {
  const v = Math.atan2(Math.sin(view), Math.cos(view)), u = clamp(Math.abs(v) / (75 * Math.PI / 180), 0, 1);
  const step = Math.round((v + (frontal ? 0 : Math.PI / 2 * u * u * (3 - 2 * u))) / (Math.PI * 2) * TURN_STEPS);
  return ((step % TURN_STEPS) + TURN_STEPS) % TURN_STEPS;
}
