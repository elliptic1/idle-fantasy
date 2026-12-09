// The globe map (design §5, rev 7 §11.1-11.2): an orthographic view of the whole planet. Terrain comes
// from the seeded biome/height cube-map (globe-terrain.ts) everywhere, dimmed where the party has not
// been; explored ground at close zoom shows the real tiles from the fog cells. Places are pixel glyphs
// with danger rings, rumoured ones a '?'; the sea moves.
import { BIOMES } from '../palettes';
import type { Explorer } from './explore';
import { angle, cross, dot, faceCoords, faceOf, N, norm, RADIUS, type V3 } from './sphere';
import type { PoiKind } from './gen';
import { BASE, levelFor, type GlobeTerrain } from './globe-terrain';
import { drawGlyph, pixelRing } from './glyphs';
import { PIXEL_FONT } from '../ui/font';

export const MAP_PX = 180;
const HALF = MAP_PX / 2;
/** Zoom range: the whole globe at 1; at the top a map pixel is under a tile, so a walking party
 *  visibly moves (t395u; at 1024 it crept a pixel every few seconds). Close up, explored ground is
 *  the 4-tile fog cells, drawn as blocks. */
export const ZOOM_MIN = 1, ZOOM_MAX = 8192;
/** Above this zoom, explored ground is drawn from the fog cells (the real tiles). */
const DETAIL_ZOOM = 180;

export interface GlobeView { c: V3; u: V3; zoom: number }
/** A place symbol on the globe. */
export interface GlobeMarker {
  id: string; p: V3; glyph: string; ring?: string; tint?: string; label?: string;
  /** t384u: rumoured places are drawn faint; armory towns carry their tier; `rank` wins a cluster. */
  faint?: boolean; armory?: number; rank?: number;
  /** t391u: been there (the icon is drawn dimmer). */
  dim?: boolean;
  /** t416u: monsters not yet met live around here (a small purple dot). */
  beasts?: boolean;
}
export interface GlobeScene {
  explorer: Explorer; terrain: GlobeTerrain; party: V3; heading: V3; pole: V3; spawn: V3;
  markers: GlobeMarker[]; selected?: string; trail?: V3[]; dest?: V3;
  /** t385u: a tapped spot (not a place) shown with a pin. */
  spot?: V3;
  /** Animation clock (seconds) for waves, lava and the selection pulse. */
  time: number;
}

export const KIND_COLOR: Record<PoiKind, string> = {
  town: '#ffe066', port: '#ffd08a', dungeon: '#ff8a5c', landmark: '#c8c4ff', shard: '#ffffff',
  lair: '#ff4a6a', island: '#9ff0a0', wreck: '#c0a080', marvel: '#7ad8ff', castle: '#f0e0ff', wonder: '#ffd27a',
  cave: '#c89a6a', tower: '#b8c8ff', shrine: '#9ff0e0', ruins: '#b0a090', volcano: '#ff6a3a',
};

/** Screen position of a surface point, or null when it is on the far side. */
export function projectGlobe(v: GlobeView, p: V3) {
  const e = cross(v.u, v.c);
  const z = dot(p, v.c);
  if (z <= 0) return null;
  const k = HALF * v.zoom;
  return { x: HALF + dot(p, e) * k, y: HALF - dot(p, v.u) * k, z };
}

/** The surface point under a screen position, or null off the disc (t385u: tap anywhere). */
export function unprojectGlobe(v: GlobeView, x: number, y: number): V3 | null {
  const k = HALF * v.zoom, a = (x - HALF) / k, b = (HALF - y) / k, r2 = a * a + b * b;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2), e = cross(v.u, v.c);
  return norm([e[0] * a + v.u[0] * b + v.c[0] * z, e[1] * a + v.u[1] * b + v.c[1] * z, e[2] * a + v.u[2] * b + v.c[2] * z]);
}

/** Glyph scale by zoom: 1x out to a region, 2x and 3x close up (whole pixels). */
export const glyphScale = (zoom: number) => zoom >= 1024 ? 3 : zoom >= 96 ? 2 : 1;
/** Place names are written under the glyphs from this zoom (the selected one always). */
export const LABEL_ZOOM = 12;
/** Markers closer than this many map pixels (times the glyph scale) merge into one with a count. */
export const CLUSTER_PX = 10;

export interface Shown { m: GlobeMarker; sp: { x: number; y: number; z: number }; n: number; ids: string[] }
/**
 * Project the markers and merge those that crowd each other (t384u): the best-ranked marker of a
 * group stands for it (the selected one always wins) with a count; zooming in splits the groups.
 */
export function clusterMarkers(v: GlobeView, markers: GlobeMarker[], selected?: string): Shown[] {
  const px = CLUSTER_PX * glyphScale(v.zoom);
  const all = markers.map(m => ({ m, sp: projectGlobe(v, m.p) })).filter(o => o.sp) as { m: GlobeMarker; sp: Shown['sp'] }[];
  all.sort((a, b) => (b.m.id === selected ? 1 : 0) - (a.m.id === selected ? 1 : 0) || (b.m.rank ?? 0) - (a.m.rank ?? 0));
  const out: Shown[] = [];
  for (const o of all) {
    const g = out.find(k => Math.abs(k.sp.x - o.sp.x) < px && Math.abs(k.sp.y - o.sp.y) < px);
    if (g) { g.n++; g.ids.push(o.m.id); } else out.push({ ...o, n: 1, ids: [o.m.id] });
  }
  return out;
}

// 3x5 digits for cluster counts and armory tiers (crisp at 1x on the 180 px map).
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
function digits(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fg: string, bg: string) {
  const w = text.length * 4 + 1;
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, 7);
  ctx.fillStyle = fg;
  for (let i = 0; i < text.length; i++) {
    const d = text[i] === '+' ? null : DIGITS[+text[i]];
    if (!d) { ctx.fillRect(x + 1 + i * 4, y + 3, 3, 1); ctx.fillRect(x + 2 + i * 4, y + 2, 1, 3); continue; }
    for (let k = 0; k < 15; k++) if (d[k] === '1') ctx.fillRect(x + 1 + i * 4 + (k % 3), y + 1 + Math.floor(k / 3), 1, 1);
  }
}

export function rotateGlobe(v: GlobeView, dx: number, dy: number) {
  const k = HALF * v.zoom;
  const e = cross(v.u, v.c);
  let c = v.c, u = v.u;
  const a = -dx / k, b = dy / k;
  c = norm([c[0] * Math.cos(a) + e[0] * Math.sin(a), c[1] * Math.cos(a) + e[1] * Math.sin(a), c[2] * Math.cos(a) + e[2] * Math.sin(a)]);
  const c2: V3 = norm([c[0] * Math.cos(b) + u[0] * Math.sin(b), c[1] * Math.cos(b) + u[1] * Math.sin(b), c[2] * Math.cos(b) + u[2] * Math.sin(b)]);
  u = norm([u[0] * Math.cos(b) - c[0] * Math.sin(b), u[1] * Math.cos(b) - c[1] * Math.sin(b), u[2] * Math.cos(b) - c[2] * Math.sin(b)]);
  // Keep u tangent at the new centre.
  const d = dot(u, c2);
  v.c = c2;
  v.u = norm([u[0] - c2[0] * d, u[1] - c2[1] * d, u[2] - c2[2] * d]);
}

/** Centre the view on p, keeping north (toward +z) up where possible. */
export function centreGlobe(v: GlobeView, p: V3) {
  v.c = norm(p);
  const up: V3 = Math.abs(v.c[2]) > 0.98 ? [1, 0, 0] : [0, 0, 1];
  const d = dot(up, v.c);
  v.u = norm([up[0] - v.c[0] * d, up[1] - v.c[1] * d, up[2] - v.c[2] * d]);
}

/**
 * The party marker on the Map (t395u): it glides after the live party every frame (an ease of
 * ~80 ms, so frame-to-frame steps and the 8 fps terrain redraw never show as jumps), stays put
 * while the party does (fights, rests), and snaps across a warp or a respawn.
 */
export class PartyMarker {
  p: V3 | null = null;
  step(live: V3, dt: number): V3 {
    if (!this.p || angle(this.p, live) * RADIUS > 60) { this.p = live; return live; }
    const a = 1 - Math.exp(-Math.max(0, dt) * 12), q = this.p;
    this.p = norm([q[0] + (live[0] - q[0]) * a, q[1] + (live[1] - q[1]) * a, q[2] + (live[2] - q[2]) * a]);
    return this.p;
  }
}

/** Follow (after the Party button): keep p at the centre, turning "up" as little as possible. */
export function followGlobe(v: GlobeView, p: V3) {
  const c = norm(p), u = tangent(v.u, c), n = Math.hypot(u[0], u[1], u[2]);
  if (n < 1e-9) { centreGlobe(v, p); return; }
  v.c = c; v.u = [u[0] / n, u[1] / n, u[2] / n];
}

/** The Map opens at zoom 6; flying to the party ends a little closer than that (t377u). */
export const PARTY_ZOOM = 8;

/**
 * A short eased flight of the view (t377u): the centre slides along the shortest great-circle arc,
 * "up" turns smoothly, and the zoom eases from z0 to z1. A long arc at high zoom pulls back a
 * little in the middle so the ground doesn't smear past. Already there: a small zoom pulse.
 */
export interface GlobeFly { c0: V3; u0: V3; c1: V3; u1: V3; z0: number; z1: number; arc: number; dip: number; pulse: number; dur: number; t: number }

export function planFly(v: GlobeView, p: V3, zoom = v.zoom, reduced = false): GlobeFly {
  const end: GlobeView = { c: v.c, u: v.u, zoom: v.zoom };
  centreGlobe(end, p);
  const z0 = v.zoom, z1 = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom));
  const arc = Math.acos(Math.max(-1, Math.min(1, dot(v.c, end.c))));
  const there = arc < 0.002 && Math.abs(Math.log(z1 / z0)) < 0.05;
  const dip = Math.max(0, Math.log(Math.max(z0, z1) * arc / 3));
  const reach = Math.min(1, arc * Math.max(z0, z1) / 4);
  const dur = reduced ? 0 : there ? 0.35 : 0.6 + 0.6 * reach;
  return { c0: v.c, u0: v.u, c1: end.c, u1: end.u, z0, z1, arc, dip, pulse: there && !reduced ? 0.1 : 0, dur, t: 0 };
}

const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const tangent = (a: V3, c: V3): V3 => { const d = dot(a, c); return [a[0] - c[0] * d, a[1] - c[1] * d, a[2] - c[2] * d]; };

/** Advance a flight by dt seconds and apply it to the view; false once it has landed. */
export function stepFly(v: GlobeView, f: GlobeFly, dt: number): boolean {
  f.t = f.dur > 0 ? Math.min(1, f.t + dt / f.dur) : 1;
  const e = ease(f.t);
  // Centre: along the great circle from c0 toward c1 (any direction will do when they're antipodal).
  let dir = tangent(f.c1, f.c0);
  if (Math.hypot(...dir) < 1e-9) dir = f.u0;
  dir = norm(dir);
  const a = f.arc * e;
  const c: V3 = f.t >= 1 ? f.c1 : norm([f.c0[0] * Math.cos(a) + dir[0] * Math.sin(a), f.c0[1] * Math.cos(a) + dir[1] * Math.sin(a), f.c0[2] * Math.cos(a) + dir[2] * Math.sin(a)]);
  // Up: both ends laid flat at the new centre, then turned part of the way between them.
  let u: V3 = f.u1;
  if (f.t < 1) {
    const ua = tangent(f.u0, c), ub = tangent(f.u1, c);
    if (Math.hypot(...ua) > 1e-6 && Math.hypot(...ub) > 1e-6) {
      const pa = norm(ua), pb = norm(ub);
      const turn = Math.atan2(dot(cross(pa, pb), c), dot(pa, pb)) * e;
      const s = cross(c, pa);
      u = norm([pa[0] * Math.cos(turn) + s[0] * Math.sin(turn), pa[1] * Math.cos(turn) + s[1] * Math.sin(turn), pa[2] * Math.cos(turn) + s[2] * Math.sin(turn)]);
    } else u = norm(tangent(f.u1, c));
  }
  const bump = Math.sin(Math.PI * e);
  const lz = Math.log(f.z0) + (Math.log(f.z1) - Math.log(f.z0)) * e - f.dip * bump + f.pulse * bump;
  v.c = c; v.u = u;
  v.zoom = f.t >= 1 ? f.z1 : Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.exp(lz)));
  return f.t < 1;
}

const hash2 = (i: number, j: number, k: number) => {
  let h = Math.imul(i ^ 0x27d4eb2d, 0x9e3779b1) ^ Math.imul(j + 0x165667b1, 0x85ebca77) ^ (k * 0x632be5ab);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
};
const mix = (a: readonly number[], b: readonly number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: readonly number[], m: number) => [a[0] * m, a[1] * m, a[2] * m];
const ROCK = [132, 124, 128], SNOW = [236, 240, 248], SAND = [222, 200, 140], LAVA = [255, 120, 40], DEEP = [26, 52, 104];

/** Colour of a terrain cell (biome * 16 + band) with its texture dot (h) and the clock (waves, lava). */
function terrainColor(v: number, h: number, frame: number): number[] {
  const biome = v >> 4, bnd = v & 15, b = BIOMES[biome] ?? BIOMES[0];
  if (bnd <= 2) {
    // Sea: deeper is darker; waves glint and move.
    let c = bnd === 0 ? mix(DEEP, b.water, 0.35) : bnd === 1 ? mix(DEEP, b.water, 0.7) : mix(b.water, [150, 210, 230], 0.25);
    if (biome === 4) c = mix(c, [200, 220, 235], 0.45);   // polar sea ice
    if (((h >>> 3) + frame) % 29 === 0) c = mix(c, [235, 245, 255], 0.6);
    else if (((h >>> 9) + frame * 2) % 47 === 0) c = mix(c, [220, 238, 255], 0.35);
    return c;
  }
  const t = b.turf, r = h % 16;
  switch (biome) {
    case 1: return r < 6 ? mul(t, 0.62) : r < 8 ? mul(t, 1.15) : t;                       // forest: tree clusters
    case 2: return r < 3 ? mix(t, SAND, 0.6) : r === 3 ? mul(t, 0.82) : t;                 // desert: dune stipple
    case 3: return r < 4 ? mix(t, b.water, 0.7) : r < 6 ? mul(t, 0.75) : t;                // swamp: pools
    case 4: return r < 5 ? SNOW : mix(t, SNOW, 0.35);                                      // tundra: snow
    case 5: return (r < 2 || ((h >>> 5) + frame) % 13 === 0) ? LAVA : r < 6 ? mul(t, 0.6) : t;   // lava: glowing cracks
    case 7: return r < 4 ? mul(t, 0.8) : r < 6 ? mul(t, 1.12) : t;                          // hills
    case 8: {                                                                               // mountains: rock, snowcaps
      const rock = mix(t, ROCK, 0.6);
      if (bnd >= 10) return r < 10 ? SNOW : rock;
      return r < 5 ? mul(rock, 0.7) : r < 8 ? mul(rock, 1.2) : rock;
    }
    case 6: return bnd === 3 ? (r < 3 ? mul(SAND, 0.9) : SAND) : (r < 3 ? mul(t, 0.85) : t);   // coast: beaches
    case 9: return r < 3 ? [170, 120, 220] : r < 5 ? mul(t, 0.7) : t;                        // the Veil
    default: return r < 2 ? mix(t, [250, 236, 140], 0.5) : r < 4 ? mul(t, 0.88) : t;        // plains: flowers
  }
}

/**
 * Per-pixel geometry and lookups for one view (rebuilt only when the view, the fog or the terrain
 * detail changes): animation frames then only recolour (waves, lava), which keeps the Map cheap.
 * kind: 0 space, 1 rim, 2 terrain cell (v = biome*16+band), 3 explored fog cell (v = packed cell).
 */
interface PixCache { key: string; kind: Uint8Array; v: Uint16Array; h: Uint32Array; shade: Float32Array; seen: Uint8Array; complete: boolean }
let pix: PixCache | null = null;
const PIX = MAP_PX * MAP_PX;

function buildPixels(v: GlobeView, s: GlobeScene, key: string): PixCache {
  const c = pix && pix.kind.length === PIX ? pix : { key, kind: new Uint8Array(PIX), v: new Uint16Array(PIX), h: new Uint32Array(PIX), shade: new Float32Array(PIX), seen: new Uint8Array(PIX), complete: true };
  c.key = key; c.complete = true;
  const e = cross(v.u, v.c), k = HALF * v.zoom, ex = s.explorer, ter = s.terrain;
  const lvl = levelFor(v.zoom), n = BASE << lvl;
  const detail = v.zoom >= DETAIL_ZOOM, dim = v.zoom >= 12;
  // Texture dots about a pixel apiece at globe zooms; close up, patches of the finest cells (no static).
  const tn = v.zoom > 96 ? BASE << 9 : n * 2;
  for (let y = 0, o = 0; y < MAP_PX; y++) {
    for (let x = 0; x < MAP_PX; x++, o++) {
      const X = (x + 0.5 - HALF) / k, Y = -(y + 0.5 - HALF) / k;
      const r2 = X * X + Y * Y;
      if (r2 > 1) { c.kind[o] = r2 < 1.02 * 1.02 ? 1 : 0; continue; }
      const Z = Math.sqrt(1 - r2);
      const p: V3 = [X * e[0] + Y * v.u[0] + Z * v.c[0], X * e[1] + Y * v.u[1] + Z * v.c[1], X * e[2] + Y * v.u[2] + Z * v.c[2]];
      const face = faceOf(p), fc = faceCoords(p, face);
      const ti = Math.min(N - 1, Math.max(0, Math.floor(fc.a))), tj = Math.min(N - 1, Math.max(0, Math.floor(fc.b)));
      c.h[o] = hash2(Math.floor(fc.a / N * tn), Math.floor(fc.b / N * tn), lvl);
      c.shade[o] = 0.68 + 0.32 * Z;
      const cell = detail ? ex.cell(face, ti, tj) : null;
      if (cell) {
        c.kind[o] = 3;
        c.v[o] = cell.palette | (cell.water ? 16 : 0) | (cell.blocked ? 32 : 0) | (cell.dread ? 64 : 0);
        continue;
      }
      const at = ter.at(face, fc.a, fc.b, lvl);
      if (at.k < lvl) c.complete = false;
      c.kind[o] = 2; c.v[o] = at.v;
      // Unexplored is dimmer and cooler once the view is close enough for walked land to show.
      c.seen[o] = !dim || ex.chunkSeen(face, ti, tj) ? 1 : 0;
    }
  }
  return c;
}

export function renderGlobe(ctx: CanvasRenderingContext2D, img: ImageData, v: GlobeView, s: GlobeScene) {
  const data = img.data;
  const k = HALF * v.zoom;
  s.terrain.frame();
  const frame = Math.floor(s.time * 4);
  const key = `${v.c.join()}|${v.u.join()}|${v.zoom}|${s.explorer.cellsSeen}`;
  if (!pix || pix.key !== key || !pix.complete) pix = buildPixels(v, s, key);
  const c = pix;
  for (let o = 0, a = 0; o < PIX; o++, a += 4) {
    const kd = c.kind[o];
    let col: number[];
    if (kd === 0) col = [14, 16, 30];
    else if (kd === 1) col = [40, 60, 110];
    else if (kd === 3) {
      const pv = c.v[o], b = BIOMES[pv & 15] ?? BIOMES[0], h = c.h[o];
      col = pv & 16 ? mix(b.water, [235, 245, 255], ((h >>> 3) + frame) % 29 === 0 ? 0.5 : 0) : pv & 32 ? (h % 4 === 0 ? [96, 92, 104] : [128, 124, 136]) : (h % 7 === 0 ? mul(b.turf, 0.8) : b.turf);
      if (pv & 64) col = [col[0] * 0.5 + 110, col[1] * 0.5 + 20, col[2] * 0.5 + 30];
      col = mul(col, c.shade[o]);
    } else {
      col = terrainColor(c.v[o], c.h[o], frame);
      if (!c.seen[o]) col = [col[0] * 0.62 + 8, col[1] * 0.62 + 10, col[2] * 0.62 + 24];
      col = mul(col, c.shade[o]);
    }
    data[a] = col[0]; data[a + 1] = col[1]; data[a + 2] = col[2]; data[a + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Where the party has been (sampled trail).
  if (s.trail?.length) {
    ctx.fillStyle = '#ffffffaa';
    for (const q of s.trail) { const sp = projectGlobe(v, q); if (sp) ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1); }
  }
  // The way ahead: to the "Walk there" destination (orange), else the intended great circle (yellow).
  if (s.dest) {
    const a0 = Math.acos(Math.max(-1, Math.min(1, dot(s.party, s.dest))));
    const f = norm(cross(cross(s.party, s.dest), s.party));
    ctx.fillStyle = '#ffa040';
    const steps = Math.min(400, Math.max(8, Math.round(a0 * k / 2)));
    for (let i = 1; i < steps; i++) {
      if ((i + Math.floor(s.time * 6)) % 3 === 0) continue;
      const tt = a0 * i / steps;
      const q: V3 = [s.party[0] * Math.cos(tt) + f[0] * Math.sin(tt), s.party[1] * Math.cos(tt) + f[1] * Math.sin(tt), s.party[2] * Math.cos(tt) + f[2] * Math.sin(tt)];
      const sp = projectGlobe(v, q);
      if (sp) ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
    }
  } else {
    const pc = norm([s.party[0] - s.pole[0] * dot(s.party, s.pole), s.party[1] - s.pole[1] * dot(s.party, s.pole), s.party[2] - s.pole[2] * dot(s.party, s.pole)]);
    const bdir = cross(s.pole, pc);
    ctx.fillStyle = '#ffe06699';
    for (let i = 1; i < 240; i++) {
      const t = i * Math.PI / 240 * Math.min(1, 4 / v.zoom + 0.02);
      const q: V3 = [pc[0] * Math.cos(t) + bdir[0] * Math.sin(t), pc[1] * Math.cos(t) + bdir[1] * Math.sin(t), pc[2] * Math.cos(t) + bdir[2] * Math.sin(t)];
      const sp = projectGlobe(v, q);
      if (sp && i % 2 === 0) ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
    }
  }
  // Places (t384u): glyphs that grow with the zoom, faint '?' for rumours, an armory tier badge,
  // crowded ones merged with a count, names close up; the selected one pulses and is always named.
  const sc = glyphScale(v.zoom);
  const shown = clusterMarkers(v, s.markers, s.selected);
  shown.sort((a, b) => (a.m.id === s.selected ? 1 : 0) - (b.m.id === s.selected ? 1 : 0) || a.sp.y - b.sp.y);
  for (const { m, sp, n } of shown) {
    if (m.faint) ctx.globalAlpha = 0.55;
    else if (m.dim) ctx.globalAlpha = 0.72;
    if (m.ring) pixelRing(ctx, sp.x, sp.y, 6 * sc, m.ring);
    drawGlyph(ctx, m.glyph, sp.x, sp.y, m.tint, sc);
    ctx.globalAlpha = 1;
    if (m.beasts && n === 1) beastDot(ctx, Math.round(sp.x) - 5 * sc - 1, Math.round(sp.y) - 5 * sc - 1, Math.max(1, Math.round(sc))); // [t416u]
    const bx = Math.round(sp.x) + 3 * sc, by = Math.round(sp.y) - 5 * sc - 2;
    if (n > 1) digits(ctx, n > 9 ? '9+' : String(n), bx, by, '#10121e', '#ffffff');
    else if (m.armory) digits(ctx, String(m.armory), bx, Math.round(sp.y) + 2 * sc, '#10121e', '#ffd84a');
  }
  if (v.zoom >= LABEL_ZOOM) {
    ctx.font = `8px ${PIXEL_FONT}`;
    ctx.textAlign = 'center';
    const taken: number[][] = [];
    for (const { m, sp, n } of [...shown].sort((a, b) => (b.m.rank ?? 0) - (a.m.rank ?? 0))) {
      if (n > 1 || !m.label || m.id === s.selected) continue;
      const w = Math.ceil(ctx.measureText(m.label).width) + 2, x = Math.round(sp.x), y = Math.round(sp.y) + 5 * sc + 7;
      const r = [x - w / 2, y - 7, x + w / 2, y + 2];
      if (r[0] < 0 || r[2] > MAP_PX || r[3] > MAP_PX || taken.some(t => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) continue;
      taken.push(r);
      ctx.fillStyle = '#10121eb0'; ctx.fillRect(Math.round(r[0]), r[1], w, 9);
      ctx.fillStyle = m.faint || m.dim ? '#b4b8cc' : m.glyph === 'goal' || m.glyph === 'rumour' ? '#ffe08a' : '#e8ecff';
      ctx.fillText(m.label, x, y);
    }
  }
  // A tapped spot (t385u): a pin.
  const pin = s.spot && projectGlobe(v, s.spot);
  if (pin) {
    const x = Math.round(pin.x), y = Math.round(pin.y);
    ctx.fillStyle = '#10121e'; ctx.fillRect(x - 3, y - 9, 7, 6); ctx.fillRect(x - 1, y - 3, 3, 3);
    ctx.fillStyle = '#ff6ab0'; ctx.fillRect(x - 2, y - 8, 5, 4); ctx.fillRect(x, y - 4, 1, 4);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1, y - 7, 1, 1);
  }
  // The Walk there goal: a flag (t384u).
  const goal = s.dest && projectGlobe(v, s.dest);
  if (goal) {
    const x = Math.round(goal.x), y = Math.round(goal.y);
    ctx.fillStyle = '#10121e'; ctx.fillRect(x - 1, y - 10, 3, 11); ctx.fillRect(x + 1, y - 11, 6, 6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y - 10, 1, 10);
    ctx.fillStyle = '#ffa040'; ctx.fillRect(x + 1, y - 10, 5, 4);
  }
  const sel = shown.find(o => o.m.id === s.selected);
  if (sel) {
    const r = 8 * sc + Math.round((Math.sin(s.time * 6) + 1) * 1.5);
    pixelRing(ctx, sel.sp.x, sel.sp.y, r, '#ffffff');
    pixelRing(ctx, sel.sp.x, sel.sp.y, r + 1, '#10121e');
    const label = sel.m.label;
    if (label) {
      ctx.font = `bold 8px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      const w = Math.ceil(ctx.measureText(label).width) + 6;
      const lx = Math.max(w / 2 + 1, Math.min(MAP_PX - w / 2 - 1, Math.round(sel.sp.x)));
      const ly = sel.sp.y > 24 + 8 * sc ? Math.round(sel.sp.y) - 8 * sc - 6 : Math.round(sel.sp.y) + 8 * sc + 6;
      ctx.fillStyle = '#10121ed8';
      ctx.fillRect(Math.round(lx - w / 2), ly - 7, w, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, lx, ly);
    }
  }
  // Home (a white cross).
  const st = projectGlobe(v, s.spawn);
  if (st) { ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(st.x) - 1, Math.round(st.y), 3, 1); ctx.fillRect(Math.round(st.x), Math.round(st.y) - 1, 1, 3); }
  // Party with heading.
  const pp = projectGlobe(v, s.party);
  if (pp) {
    const ah = 7 / k;
    const tip = projectGlobe(v, norm([s.party[0] + s.heading[0] * ah, s.party[1] + s.heading[1] * ah, s.party[2] + s.heading[2] * ah]));
    if (tip) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pp.x, pp.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    }
    // Not snapped to whole pixels: close up the marker glides as the party walks (t395u).
    ctx.fillStyle = '#10121e'; ctx.fillRect(pp.x - 3.5, pp.y - 3.5, 7, 7);
    ctx.fillStyle = '#ff5a5a'; ctx.fillRect(pp.x - 2.5, pp.y - 2.5, 5, 5);
  }
}

/** Marker nearest a map tap (within 7 px). */
export function hitGlobe<T extends { p: V3 }>(v: GlobeView, items: T[], x: number, y: number): T | null {
  let best: T | null = null, bd = 7;
  for (const j of items) {
    const sp = projectGlobe(v, j.p);
    if (!sp) continue;
    const d = Math.hypot(sp.x - x, sp.y - y);
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}

/** t416u: the "monsters not yet met here" mark: a 3x3 purple dot, outlined (top-left of a place icon). */
export function beastDot(ctx: CanvasRenderingContext2D, x: number, y: number, s = 1) {
  ctx.fillStyle = '#10121e'; ctx.fillRect(x - s, y - s, 5 * s, 5 * s);
  ctx.fillStyle = '#c070ff'; ctx.fillRect(x, y, 3 * s, 3 * s);
  ctx.fillStyle = '#f0d0ff'; ctx.fillRect(x, y, s, s);
}
