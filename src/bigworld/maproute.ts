// The way ahead on the World Map (Todd 2026-12-13: "make it really clear where I'm going, what my
// current destination is, and what the path is to get there").
//
// A map overlay that only READS the walk's state: the Walk there destination (game.world.dest) and
// the long route the party is following right now (World.routeAhead, route.ts LongRoute). It never
// steers the party.
//
// Where the route comes from, cheapest first:
//   1. The party's own long route (route.ts, checked tile by tile), when it is following one to this
//      destination: reused as is, no pathfinding at all.
//   2. Otherwise one LongRoute of our own, the very planner the walk uses for long routes (the same
//      coarse grid, costs and trail corridors), coarse pass only (the tile-by-tile crossing pass
//      samples whole chunks, far too slow for a map overlay), built a couple of ms a frame while
//      the Map is open, and chained on (MAX_SEGS legs of up to ~240 tiles) toward a far goal.
//   Planned once per destination and cached (also across closing and opening the Map); planned again
//   only when the destination changes, the party strays well off it, or it nears the end of what is
//   planned. Every frame only advances the "where on the route is the party" index (a short window
//   search) and trims what is behind.
// Past the planned legs (a destination thousands of tiles off), the rest is the course the party
// keeps (the great circle), drawn lighter: its chart planner works that part out as it gets there.
import { LongRoute } from './route';
import { baseTerrain, trailCorridor } from './gen';
import { angle, cross, dot, norm, RADIUS, type V3 } from './sphere';
import { pixelRing } from './glyphs';
import { PIXEL_FONT } from '../ui/font';

/** A route planner (route.ts LongRoute or a test double). */
export interface Planner {
  request(from: V3, to: V3, side?: number, final?: boolean): void;
  step(budgetMs?: number): boolean;
  cancel(): void;
  path: V3[];
  plan: { kind: 'goal' | 'exit' | 'nearest' } | null;
}
/** The long route the party is following now (World.routeAhead). */
export interface PartyRoute { goal: V3; path: readonly V3[]; done: boolean }
export interface RouteDest { id: string; name: string; p: V3 }

/** Planned legs at most (each up to ~240 tiles, LongRoute's grid half-width). */
export const MAX_SEGS = 3;
/** Plan again when the party is this many tiles off the route (as the walk's own long route does). */
export const REPLAN_OFF = 40;
/** Plan on when the party is within this many tiles of the end of an unfinished plan. */
export const EXTEND_AT = 30;
/** The party's long route serves this destination when its goal is within this many tiles of it (world.ts updateLong). */
export const GOAL_SNAP = 20;
/** A destination that moved more than this many tiles is a new one. */
const MOVED = 1;

const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

/** The walk's long-route planner, coarse pass only (see the header). */
export const coarsePlanner = (seed: number): Planner =>
  new LongRoute(seed, p => baseTerrain(seed, p), p => trailCorridor(seed, p), null);

export class MapRoute {
  dest: RouteDest | null = null;
  /** The route's points from where it was planned (party end first); `cum[i]`: tiles from pts[0] to pts[i]. */
  pts: V3[] = [];
  cum: number[] = [];
  /** The route reaches the destination (else it ends partway and the course goes on to it). */
  complete = false;
  /** No way on foot past the end of the plan (the planner's "nearest"). */
  blocked = false;
  /** Where the points came from. */
  source: 'party' | 'planned' | 'none' = 'none';
  /** Planner requests made (each a fresh pathfind; tests check this stays put frame to frame). */
  requests = 0;
  /** Index of the route point the party is at (the travelled part is everything before it). */
  at = 0;
  private planner: Planner | null = null;
  private building = false;
  private legs = 0;
  private partyPath: readonly V3[] | null = null;
  private plannedFrom: V3 | null = null;

  constructor(private readonly makePlanner: () => Planner) {}

  /** Planning in progress (the map shows the course meanwhile). */
  get pending() { return this.building; }

  private reset() {
    this.planner?.cancel();
    this.building = false;
    this.pts = []; this.cum = []; this.at = 0; this.legs = 0;
    this.complete = false; this.blocked = false; this.source = 'none'; this.partyPath = null;
  }

  private start(from: V3, to: V3) {
    this.planner ??= this.makePlanner();
    this.planner.request(from, to, 0, true);
    this.plannedFrom = from;
    this.building = true;
    this.requests++;
  }

  private setPts(pts: readonly V3[]) {
    this.pts = pts.slice(); this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + tiles(this.pts[i - 1], this.pts[i]));
    this.at = 0;
  }

  private appendPts(more: readonly V3[]) {
    if (!this.pts.length) { this.setPts(more); return; }
    for (let i = 1; i < more.length; i++) {
      this.pts.push(more[i]);
      this.cum.push(this.cum[this.cum.length - 1] + tiles(this.pts[this.pts.length - 2], more[i]));
    }
  }

  /**
   * Once a frame (cheap): follow the destination and the party, adopt the party's own route when it
   * has one, and give the planner `budgetMs` when it is planning.
   */
  update(party: V3, dest: RouteDest | null, partyRoute: PartyRoute | null, budgetMs = 2) {
    if (!dest) { if (this.dest) { this.reset(); this.dest = null; } return; }
    if (!this.dest || this.dest.id !== dest.id || tiles(this.dest.p, dest.p) > MOVED) { this.reset(); this.dest = { ...dest }; }
    else this.dest.name = dest.name;
    const goal = this.dest.p;

    // 1. The party's own long route to here: reuse it (only when it is a new one).
    if (partyRoute && partyRoute.path.length > 1 && tiles(partyRoute.goal, goal) < GOAL_SNAP && partyRoute.path !== this.partyPath) {
      this.planner?.cancel(); this.building = false;
      this.setPts(partyRoute.path);
      this.partyPath = partyRoute.path;
      this.source = 'party'; this.legs = 1;
      this.complete = partyRoute.done; this.blocked = false;
    }

    if (this.pts.length) {
      this.track(party);
      if (tiles(party, this.pts[this.at]) > REPLAN_OFF) { this.reset(); this.start(party, goal); }
      else if (!this.complete && !this.blocked && !this.building && this.left() < EXTEND_AT) {
        // Near the end of what is planned: plan afresh from here.
        this.reset(); this.start(party, goal);
      }
    } else if (!this.building && (!this.blocked || tiles(party, this.plannedFrom ?? party) > REPLAN_OFF)) { this.blocked = false; this.start(party, goal); }

    // 2. Our own plan, a little each frame.
    if (this.building && this.planner!.step(budgetMs)) {
      this.building = false;
      const P = this.planner!, kind = P.plan?.kind ?? 'nearest';
      const from = this.pts.length ? this.pts[this.pts.length - 1] : party;
      if (P.path.length > 1) { this.appendPts(P.path); if (this.source === 'none') this.source = 'planned'; }
      this.legs++;
      this.complete = kind === 'goal';
      this.blocked = kind === 'nearest';
      const end = this.pts[this.pts.length - 1];
      // A leg that got well closer and stopped at the grid's edge: plan the next leg from its end.
      if (kind === 'exit' && end && this.legs < MAX_SEGS && tiles(end, goal) < tiles(from, goal) - 20) this.start(end, goal);
    }
  }

  /** Tiles of planned route still ahead of the party (to the end of the plan). */
  private left() { return this.pts.length ? this.cum[this.cum.length - 1] - this.cum[this.at] : 0; }

  /** Advance `at` to the route point nearest the party (a little back, well ahead: never a full scan). */
  private track(p: V3) {
    let best = this.at, bd = Infinity;
    for (let i = Math.max(0, this.at - 8); i < Math.min(this.pts.length, this.at + 80); i++) {
      const d = angle(p, this.pts[i]);
      if (d < bd) { bd = d; best = i; }
    }
    this.at = best;
  }

  /** Tiles from the party to the destination along the route (and the course past its end). */
  remaining(party: V3) {
    if (!this.dest) return 0;
    if (!this.pts.length) return tiles(party, this.dest.p);
    const lastI = this.pts.length - 1, last = this.pts[lastI], nx = Math.min(this.at + 1, lastI);
    const d = tiles(party, this.pts[nx]) + this.cum[lastI] - this.cum[nx];
    return d + (this.complete ? 0 : tiles(last, this.dest.p));
  }

  /** What to draw: the route ahead (party first, travelled part trimmed) and the course on past it, if any. */
  ahead(party: V3): { route: V3[]; course: [V3, V3] | null } {
    if (!this.dest) return { route: [], course: null };
    if (!this.pts.length) return { route: [party], course: [party, this.dest.p] };
    const route = [party, ...this.pts.slice(this.at + 1)];
    const end = route[route.length - 1];
    return { route, course: this.complete || tiles(end, this.dest.p) < 1 ? null : [end, this.dest.p] };
  }
}

// ---- words --------------------------------------------------------------------------------------

/** "1 tile", "1,240 tiles", "48,200 tiles", "312k tiles". */
export function formatTiles(n: number) {
  const r = Math.max(0, Math.round(n));
  if (r >= 100_000) return `${Math.round(r / 1000).toLocaleString('en-US')}k tiles`;
  return `${r.toLocaleString('en-US')} tile${r === 1 ? '' : 's'}`;
}

/** A compact ETA for the chip and the flag: "<1m", "~12m", "~3h", "~19d". */
export function shortEta(sec: number) {
  if (!(sec >= 60)) return '<1m';
  if (sec < 3600) return `~${Math.round(sec / 60)}m`;
  if (sec < 36 * 3600) return `~${Math.round(sec / 3600)}h`;
  return `~${Math.round(sec / 86400)}d`;
}

/**
 * Travel time along the route: the great-circle ETA (travel.ts etaSeconds, which knows the terrain
 * and the sea) stretched by how much longer the route is than the straight line.
 */
export const routeEta = (straightSec: number, routeTiles: number, straightTiles: number) =>
  straightSec * (straightTiles > 1 ? Math.max(1, routeTiles / straightTiles) : 1);

export const NO_DEST = 'No destination: tap a place to travel';
/** The chip over the map: "Heading to Brookmere · 1,240 tiles · ~40m", or the no-destination line. */
export function chipText(dest: { name: string } | null, routeTiles = 0, etaSec = 0) {
  return dest ? `Heading to ${dest.name} · ${formatTiles(routeTiles)} · ${shortEta(etaSec)}` : NO_DEST;
}

// ---- framing ------------------------------------------------------------------------------------

/**
 * A view centre and zoom that fit every point (the party, the destination, the route) in a
 * w x h map with `pad` map pixels to spare (orthographic globe: a point θ from the centre is
 * sin θ x k pixels out, k = min(w, h) / 2 x zoom). Points over the horizon: the whole globe.
 */
export function frameRoute(points: V3[], w: number, h: number, pad: number, zmin: number, zmax: number): { c: V3; zoom: number } {
  let s: V3 = [0, 0, 0];
  for (const p of points) s = [s[0] + p[0], s[1] + p[1], s[2] + p[2]];
  const c = Math.hypot(...s) > 1e-9 ? norm(s) : points[0];
  let far = 0;
  for (const p of points) far = Math.max(far, Math.acos(Math.max(-1, Math.min(1, dot(c, p)))));
  const half = Math.min(w, h) / 2, room = Math.max(1, half - pad);
  const zoom = far >= Math.PI / 2 ? zmin : room / (half * Math.max(1e-9, Math.sin(far)));
  return { c, zoom: Math.max(zmin, Math.min(zmax, zoom)) };
}

// ---- drawing ------------------------------------------------------------------------------------

type Pt = { x: number; y: number };
export interface RouteView {
  /** Map pixels of a surface point, null on the far side. */
  project: (p: V3) => Pt | null;
  w: number; h: number;
  /** Map pixels per unit (globe radius 1): sets how finely the course is sampled. */
  k: number;
  /** Basis of the view (for pointing at a destination off the map). */
  c: V3; u: V3;
  /** Map pixels along each edge covered by floating controls (full screen): marks and labels keep inside. */
  safe?: { t: number; r: number; b: number; l: number };
}

const CASE = '#10121e', LINE = '#ffd23c', COURSE = '#fff0b0', HOT = '#ff7a2a';

/** Clip segment a-b to the box grown by m; null when it misses (Liang-Barsky). */
function clip(a: Pt, b: Pt, w: number, h: number, m: number): [Pt, Pt] | null {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x + m], [dx, w + m - a.x], [-dy, a.y + m], [dy, h + m - a.y]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [{ x: a.x + dx * t0, y: a.y + dy * t0 }, { x: a.x + dx * t1, y: a.y + dy * t1 }];
}

/** Screen runs of a polyline on the globe (broken where it goes over the horizon). */
function runs(view: RouteView, pts: V3[]): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  for (const p of pts) {
    const sp = view.project(p);
    if (!sp) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const last = cur[cur.length - 1];
    if (!last || Math.abs(sp.x - last.x) + Math.abs(sp.y - last.y) >= 0.5) cur.push(sp);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** Points along the great circle a -> b, about every 2 map pixels (at most 400). */
export function greatCircle(a: V3, b: V3, k: number): V3[] {
  const a0 = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (a0 < 1e-12) return [a, b];
  const f = norm(cross(cross(a, b), a));
  const n = Math.min(400, Math.max(8, Math.round(a0 * k / 2)));
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 * i / n, c = Math.cos(t), s = Math.sin(t);
    out.push([a[0] * c + f[0] * s, a[1] * c + f[1] * s, a[2] * c + f[2] * s]);
  }
  return out;
}

/**
 * The route line: a dark casing 4 map pixels wide under a bright 2-pixel core in marching dashes
 * (they flow toward the destination), with a chevron every 24 pixels pointing the way. The course
 * on past the planned route is the same casing with paler, sparser dashes. Crisp pixel stamps, not
 * antialiased strokes, so it reads on grass, snow, sand, sea, lava and rock alike.
 */
export function drawRouteLine(ctx: CanvasRenderingContext2D, view: RouteView, route: V3[], course: [V3, V3] | null, time: number) {
  const lines: { pts: V3[]; core: string; on: number; period: number }[] = [];
  if (route.length > 1) lines.push({ pts: route, core: LINE, on: 6, period: 9 });
  if (course) lines.push({ pts: greatCircle(course[0], course[1], view.k), core: COURSE, on: 3, period: 7 });
  const flow = time * 10;
  const stamps: { x: number; y: number; dx: number; dy: number; s: number; line: number }[] = [];
  lines.forEach((ln, li) => {
    let dist = 0;
    for (const run of runs(view, ln.pts)) {
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], b = run[i], len = Math.hypot(b.x - a.x, b.y - a.y);
        const seg = clip(a, b, view.w, view.h, 6);
        if (seg && len > 0) {
          const s0 = Math.hypot(seg[0].x - a.x, seg[0].y - a.y), s1 = Math.hypot(seg[1].x - a.x, seg[1].y - a.y);
          const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
          for (let s = Math.ceil(s0 * 2) / 2; s <= s1; s += 0.5) stamps.push({ x: a.x + dx * s, y: a.y + dy * s, dx, dy, s: dist + s, line: li });
        }
        dist += len;
      }
    }
  });
  if (!stamps.length) return;
  ctx.fillStyle = CASE;
  for (const p of stamps) ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 4, 4);
  for (const p of stamps) {
    const ln = lines[p.line];
    if (((p.s - flow) % ln.period + ln.period) % ln.period >= ln.on) continue;
    ctx.fillStyle = ln.core;
    ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2);
  }
  // Chevrons pointing the way (planned route only): a dark ">" on the bright line, every 24 px.
  ctx.fillStyle = CASE;
  let next = 12;
  for (const p of stamps) {
    if (p.line !== 0 || p.s < next) continue;
    next = p.s + 24;
    const cx = Math.round(p.x), cy = Math.round(p.y);
    ctx.fillStyle = HOT; ctx.fillRect(cx - 2, cy - 2, 4, 4);
    ctx.fillStyle = CASE;
    for (let t = 0; t <= 3; t++) {
      // Two arms from the tip back and out (perpendicular = (-dy, dx)).
      for (const side of [-1, 1]) ctx.fillRect(Math.round(cx + p.dx * (1 - t) - p.dy * side * t * 0.9), Math.round(cy + p.dy * (1 - t) + p.dx * side * t * 0.9), 1, 1);
    }
  }
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const NO_SAFE = { t: 0, r: 0, b: 0, l: 0 };

function labelBox(ctx: CanvasRenderingContext2D, lines: { text: string; color: string; bold?: boolean }[], x: number, y: number, area: Box, below: boolean): Box {
  ctx.textAlign = 'center';
  const widths = lines.map(l => { ctx.font = `${l.bold ? 'bold ' : ''}8px ${PIXEL_FONT}`; return Math.ceil(ctx.measureText(l.text).width); });
  const bw = Math.max(...widths) + 6, bh = lines.length * 9 + 3;
  const lx = Math.round(Math.max(area.x0 + bw / 2 + 1, Math.min(area.x1 - bw / 2 - 1, x)));
  let top = below ? y : y - bh;
  top = Math.round(Math.max(area.y0 + 1, Math.min(area.y1 - bh - 1, top)));
  ctx.fillStyle = CASE; ctx.fillRect(lx - Math.round(bw / 2) - 1, top - 1, bw + 2, bh + 2);
  ctx.fillStyle = '#2a2440'; ctx.fillRect(lx - Math.round(bw / 2), top, bw, bh);
  lines.forEach((l, i) => {
    ctx.font = `${l.bold ? 'bold ' : ''}8px ${PIXEL_FONT}`;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, lx, top + 8 + i * 9);
  });
  return { x0: lx - bw / 2, y0: top, x1: lx + bw / 2, y1: top + bh };
}

/**
 * Which side of a mark its label goes: away from the route where it leaves or arrives (`toward`: the
 * route's next point, screen pixels), so a label never sits on the line; above when the route is level.
 */
export function labelBelow(at: Pt, toward: Pt | null, room: { above: number; below: number }) {
  const fits = (b: boolean) => (b ? room.below : room.above) >= 30;
  const want = toward && Math.abs(toward.y - at.y) > 2 ? toward.y < at.y : false;
  return fits(want) || !fits(!want) ? want : !want;
}

/**
 * The destination flag (pulsing, with a label: name, then tiles and ETA) and the party's
 * "You are here" ring and label. A destination off the map (or under the floating controls) gets an
 * arrow at the edge of the clear area pointing to it. `route`: the way ahead (party first), for
 * keeping the labels off the line.
 */
export function drawRouteMarks(ctx: CanvasRenderingContext2D, view: RouteView, party: V3, dest: { name: string; p: V3 } | null, info: string, time: number, route: V3[] = []) {
  const pulse = (Math.sin(time * 5) + 1) / 2;
  const sf = view.safe ?? NO_SAFE;
  const area: Box = { x0: sf.l, y0: sf.t, x1: view.w - sf.r, y1: view.h - sf.b };
  const pp = view.project(party);
  const inView = (q: Pt | null) => !!q && q.x >= area.x0 + 2 && q.y >= area.y0 + 2 && q.x <= area.x1 - 2 && q.y <= area.y1 - 2;
  const dp = dest ? view.project(dest.p) : null;
  // A route point a few map pixels from a mark, to tell which way the line runs there.
  const near = (from: Pt, pts: V3[]) => {
    for (const p of pts) { const q = view.project(p); if (q && Math.hypot(q.x - from.x, q.y - from.y) > 6) return q; }
    return null;
  };
  if (dest && inView(dp)) {
    const x = Math.round(dp!.x), y = Math.round(dp!.y);
    // A ring pulsing out from the foot of the flag.
    const r = 4 + Math.round(pulse * 5);
    pixelRing(ctx, x, y, r + 1, CASE);
    pixelRing(ctx, x, y, r, HOT);
    // The flag: a 16 px pole and a waving 9x6 flag, outlined.
    const wave = Math.round(pulse);
    ctx.fillStyle = CASE; ctx.fillRect(x - 1, y - 17, 3, 18); ctx.fillRect(x + 1, y - 18 + wave, 11, 8);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y - 16, 1, 16);
    ctx.fillStyle = HOT; ctx.fillRect(x + 1, y - 17 + wave, 9, 6);
    ctx.fillStyle = '#ffd23c'; ctx.fillRect(x + 1, y - 17 + wave, 9, 2);
    ctx.fillStyle = CASE; ctx.fillRect(x - 1, y, 3, 1);
    const below = labelBelow(dp!, near(dp!, [...route].reverse()), { above: y - 18 - area.y0, below: area.y1 - y });
    labelBox(ctx, [{ text: dest.name, color: '#ffffff', bold: true }, { text: info, color: '#ffd23c' }], x + 4, below ? y + 7 : y - 21, area, below);
  } else if (dest) {
    // Off the map (or round the back): an arrow at the edge of the clear area, toward it.
    const e = cross(view.u, view.c);
    let ax = dot(dest.p, e), ay = -dot(dest.p, view.u);
    const cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2;
    if (dp) { ax = dp.x - cx; ay = dp.y - cy; }
    const n = Math.hypot(ax, ay) || 1; ax /= n; ay /= n;
    const m = 14, sx = ((area.x1 - area.x0) / 2 - m) / Math.max(1e-6, Math.abs(ax)), sy = ((area.y1 - area.y0) / 2 - m) / Math.max(1e-6, Math.abs(ay));
    const t = Math.min(sx, sy), x = Math.round(cx + ax * t), y = Math.round(cy + ay * t);
    for (let i = 0; i < 7; i++) for (let j = -i; j <= i; j++) {
      // A filled triangle pointing along (ax, ay), 7 px long.
      const bx = x + ax * (3 - i) - ay * j * 0.7, by = y + ay * (3 - i) + ax * j * 0.7;
      ctx.fillStyle = Math.abs(j) === i || i === 6 ? CASE : HOT;
      ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
    }
    labelBox(ctx, [{ text: dest.name, color: '#ffffff', bold: true }, { text: info, color: '#ffd23c' }], x - ax * 10, ay > 0 ? y - 26 : y + 6, area, ay <= 0);
  }
  if (pp) {
    const x = Math.round(pp.x), y = Math.round(pp.y);
    const r = 6 + Math.round(pulse * 3);
    pixelRing(ctx, x, y, r + 1, CASE);
    pixelRing(ctx, x, y, r, '#ffffff');
    pixelRing(ctx, x, y, r - 1, CASE);
    // The label goes on the side away from where the route leaves, so it never sits on the line.
    const below = labelBelow(pp, near(pp, route.slice(1)) ?? dp, { above: y - 12 - area.y0, below: area.y1 - y - 12 });
    labelBox(ctx, [{ text: 'You are here', color: '#ffffff', bold: true }], x, below ? y + 12 : y - 12, area, below);
  }
}
