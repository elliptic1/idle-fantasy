// The globe map (design §5, rev 7 §11.1-11.2): an orthographic view of the whole planet. Terrain comes
// from the seeded biome/height cube-map (globe-terrain.ts) everywhere, dimmed where the party has not
// been; explored ground at close zoom shows the real tiles from the fog cells. Places are pixel glyphs
// with danger rings, rumoured ones a '?'; the sea moves.
import { BIOMES } from '../palettes';
import type { Explorer } from './explore';
import { angle, cross, dot, faceCoords, faceOf, N, norm, RADIUS, type V3 } from './sphere';
import type { PoiKind } from './gen';
import { BASE, levelFor, type GlobeTerrain } from './globe-terrain';
import { drawGlyph, drawSilhouette, pixelRing } from './glyphs';
import { STARFORGE_ID } from './places';
import { layoutStep, paintFootprints } from './map-structs';
import { structVersion } from './structures';
import { northAt } from './north';
import { cloudAlpha, cloudNoise, cloudOctaves, glowAt, glowPulse, type CloudFog } from './cloudfog';
import { PIXEL_FONT } from '../ui/font';
import { areaRing } from './exploremode';
import { altitudeOf, climateLat, planet, regionAt } from './gen';
import { fieldColor, fieldColorShared, fieldsAt, fieldWeight, K, landClass, NFLD, paintRoads, paintWater, settlement, stampSprites, tilesPerPx, vn2, type DetailTarget, type Projector } from './mapdetail';

export const MAP_PX = 180;
/** Zoom range: the whole globe at 1; at the top a map pixel is under a tile, so a walking party
 *  visibly moves (t395u; at 1024 it crept a pixel every few seconds). Close up, explored ground is
 *  the 4-tile fog cells, drawn as blocks. */
export const ZOOM_MIN = 1, ZOOM_MAX = 8192;
/** Within this many tiles a pixel, explored ground is drawn from the fog cells (the real tiles); coarser, the terrain detail draws it. */
const DETAIL_TPP = 4;

/** The view: centre, up, zoom, and the buffer size in map pixels (default MAP_PX square; the
 *  full-screen map, 2026-12-10, draws a buffer the shape of the screen). The globe's diameter is
 *  the shorter side at zoom 1. */
export interface GlobeView { c: V3; u: V3; zoom: number; w?: number; h?: number;
  /** The planet's North Pole (home): "north up" turns this way (north.ts); without it, toward +z. */
  home?: V3 }
/** Buffer width / height of a view, and its pixels per unit (globe radius 1). */
export const viewW = (v: GlobeView) => v.w ?? MAP_PX;
export const viewH = (v: GlobeView) => v.h ?? MAP_PX;
export const viewK = (v: GlobeView) => Math.min(viewW(v), viewH(v)) / 2 * v.zoom;
/** A place symbol on the globe. */
export interface GlobeMarker {
  id: string; p: V3; glyph: string; ring?: string; tint?: string; label?: string;
  /** t384u: rumoured places are drawn faint; armory towns carry their tier; `rank` wins a cluster. */
  /** One of the many small places named by a found map (area-map.ts): a small mark that only merges with its like. */
  small?: boolean;
  faint?: boolean; armory?: number; rank?: number;
  /** t391u: been there (the icon is drawn dimmer). */
  dim?: boolean;
  /** t416u: monsters not yet met live around here (a small purple dot). */
  beasts?: boolean;
  /** 2026-12-10: a place under the clouds, drawn as a dark outline poking through (no name). */
  shroud?: boolean;
}
export interface GlobeScene {
  explorer: Explorer; terrain: GlobeTerrain; party: V3; heading: V3; pole: V3; spawn: V3;
  markers: GlobeMarker[]; selected?: string; trail?: V3[]; dest?: V3;
  /** [mountains-wide] The planned way toward dest (world.wayAhead: the long route, round a range unless the pass is quicker); straight on from its end. Drawn when no `route` is given. */
  way?: V3[] | null;
  /** t385u: a tapped spot (not a place) shown with a pin. */
  spot?: V3;
  /** Where the airship is parked (airship.ts): a little red balloon. */
  airship?: V3;
  /** Where the ship is docked (ports.ts): a little sailing ship. */
  ship?: V3;
  /** The airship or ship picked on the Map (2026-12-20): ringed like a selected place. */
  vehicle?: V3;
  /** Animation clock (seconds) for waves and the selection pulse. */
  time: number;
  /** 2026-12-10: the cloud layer over the lands not yet visited (updated by the caller). */
  fog?: CloudFog;
  /** Centre of the red glow at the far side of the world (the Starforge). */
  glow?: V3;
  /** Names of the regions the party has been to, written across them at middle zooms. */
  regions?: { p: V3; name: string; sea: boolean }[];
  /** Explore mode: the area being roamed (a soft dashed circle), green once it is explored. */
  explore?: { c: V3; r: number; done?: boolean };
  /** KO'd heroes on the sled (vitals.ts, sled.ts): the party marker trails a little sled. */
  sled?: number;
  /** The way ahead (maproute.ts): drawn instead of the plain destination line and flag; `under` below the
   *  place glyphs, `over` on top of everything (the destination flag and "You are here"). */
  route?: { under(ctx: CanvasRenderingContext2D): void; over(ctx: CanvasRenderingContext2D): void };
}

/** Explore mode's area on the globe: a soft dashed circle (dashes drift slowly), never under ~9 px in radius. */
function exploreCircle(ctx: CanvasRenderingContext2D, v: GlobeView, e: { c: V3; r: number; done?: boolean }, time: number) {
  const cp = projectGlobe(v, e.c);
  if (!cp) return;
  const ring = areaRing(e.c, e.r, 96).map(q => projectGlobe(v, q));
  if (ring.some(q => !q)) return;   // on the limb: skip rather than draw half a ring
  const pts = ring as { x: number; y: number }[];
  const mean = pts.reduce((m, q) => m + Math.hypot(q.x - cp.x, q.y - cp.y), 0) / pts.length;
  const grow = mean < 9 ? 9 / Math.max(0.01, mean) : 1;
  const at = (q: { x: number; y: number }) => ({ x: cp.x + (q.x - cp.x) * grow, y: cp.y + (q.y - cp.y) * grow });
  // Walk the ring a pixel at a time: 4 on, 3 off, shifting with time; a dark halo under each dot.
  const dots: number[] = [];
  let run = Math.floor(time * 5);
  for (let i = 0; i < pts.length; i++) {
    const a = at(pts[i]), b = at(pts[(i + 1) % pts.length]);
    const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 0; k < steps; k++, run++) if (run % 7 < 4) dots.push(Math.round(a.x + (b.x - a.x) * k / steps), Math.round(a.y + (b.y - a.y) * k / steps));
  }
  ctx.fillStyle = '#10121e66';
  for (let i = 0; i < dots.length; i += 2) ctx.fillRect(dots[i] - 1, dots[i + 1] - 1, 3, 3);
  ctx.fillStyle = e.done ? '#9ff0a0d0' : '#e8f0ffc8';
  for (let i = 0; i < dots.length; i += 2) ctx.fillRect(dots[i], dots[i + 1], 1, 1);
}

export const KIND_COLOR: Record<PoiKind, string> = {
  town: '#ffe066', port: '#ffd08a', dungeon: '#ff8a5c', landmark: '#c8c4ff', shard: '#ffffff',
  lair: '#ff4a6a', island: '#9ff0a0', wreck: '#c0a080', marvel: '#7ad8ff', castle: '#f0e0ff', wonder: '#ffd27a',
  cave: '#c89a6a', tower: '#b8c8ff', shrine: '#9ff0e0', ruins: '#b0a090', volcano: '#ff6a3a', camp: '#ffb070', spring: '#8fe8ff',
};

/** Screen position of a surface point, or null when it is on the far side. */
export function projectGlobe(v: GlobeView, p: V3) {
  const e = cross(v.u, v.c);
  const z = dot(p, v.c);
  if (z <= 0) return null;
  const k = viewK(v);
  return { x: viewW(v) / 2 + dot(p, e) * k, y: viewH(v) / 2 - dot(p, v.u) * k, z };
}

/**
 * Is zooming this view in zooming in on the party (IDLE-128)? The party has to be within `reach` map pixels
 * of the centre, and what the player picked (a ship, a place, a spot) not nearer the centre than the party.
 */
export function zoomsOnParty(v: GlobeView, party: V3, reach: number, picked?: V3 | null) {
  const at = projectGlobe(v, party);
  if (!at || Math.hypot(at.x - viewW(v) / 2, at.y - viewH(v) / 2) > reach) return false;
  // Within two tiles is the same spot: the party aboard, or on the quay beside the ship.
  return !picked || angle(picked, party) * RADIUS <= 2 || angle(v.c, party) <= angle(v.c, picked);
}

/** The surface point under a screen position, or null off the disc (t385u: tap anywhere). */
export function unprojectGlobe(v: GlobeView, x: number, y: number): V3 | null {
  const k = viewK(v), a = (x - viewW(v) / 2) / k, b = (viewH(v) / 2 - y) / k, r2 = a * a + b * b;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2), e = cross(v.u, v.c);
  return norm([e[0] * a + v.u[0] * b + v.c[0] * z, e[1] * a + v.u[1] * b + v.c[1] * z, e[2] * a + v.u[2] * b + v.c[2] * z]);
}

/** Glyph scale by zoom: 1x out to a region, 2x and 3x close up (whole pixels). */
export const glyphScale = (zoom: number) => zoom >= 1024 ? 3 : zoom >= 96 ? 2 : 1;
/** ...of one marker: the many small places a found map names stay small, to leave room for their names. */
const markScale = (m: GlobeMarker, zoom: number) => m.small ? 1 : glyphScale(zoom);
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
  const crowd = (m: GlobeMarker) => CLUSTER_PX * markScale(m, v.zoom);
  const all = markers.map(m => ({ m, sp: projectGlobe(v, m.p) })).filter(o => o.sp) as { m: GlobeMarker; sp: Shown['sp'] }[];
  all.sort((a, b) => (b.m.id === selected ? 1 : 0) - (a.m.id === selected ? 1 : 0) || (b.m.rank ?? 0) - (a.m.rank ?? 0));
  const out: Shown[] = [];
  for (const o of all) {
    const g = out.find(k => !k.m.small === !o.m.small && Math.abs(k.sp.x - o.sp.x) < crowd(o.m) && Math.abs(k.sp.y - o.sp.y) < crowd(o.m));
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
  const k = viewK(v);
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

/** Turn the globe under the view by `a` radians clockwise on the screen (a two-finger twist). */
export function twistGlobe(v: GlobeView, a: number) {
  const e = cross(v.u, v.c), c = Math.cos(a), s = Math.sin(a);
  v.u = tangent([v.u[0] * c - e[0] * s, v.u[1] * c - e[1] * s, v.u[2] * c - e[2] * s], v.c);
  const n = Math.hypot(...v.u);
  v.u = [v.u[0] / n, v.u[1] / n, v.u[2] / n];
}

/** Centre the view on p, north (toward home, the globe's top) up. */
export function centreGlobe(v: GlobeView, p: V3) {
  v.c = norm(p);
  if (v.home) { v.u = northAt(v.c, v.home); return; }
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
  const end: GlobeView = { c: v.c, u: v.u, zoom: v.zoom, home: v.home };
  centreGlobe(end, p);
  return planFlyTo(v, end, zoom, reduced);
}

/** The same flight to a view of any orientation (its centre and up). */
export function planFlyTo(v: GlobeView, end: { c: V3; u: V3 }, zoom = v.zoom, reduced = false): GlobeFly {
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

/**
 * The map's own clean palette (2026-12-10, "cleaner, less random"): one flat colour per biome, read
 * like an atlas, with height shown by a light hillshade instead of random speckle. Sea by depth.
 */
export const MAP_BIOME: readonly (readonly [number, number, number])[] = [
  [122, 178, 96],   // 0 plains
  [52, 116, 70],    // 1 forest
  [224, 194, 126],  // 2 desert
  [92, 118, 90],    // 3 swamp
  [226, 234, 242],  // 4 tundra
  [70, 54, 54],     // 5 lava fields
  [180, 192, 128],  // 6 coast lowlands
  [156, 158, 104],  // 7 hills
  [132, 122, 116],  // 8 mountains
  [84, 66, 108],    // 9 the Veil
  // Climates (2026-12-14).
  [30, 104, 48],    // 10 jungle
  [198, 104, 62],   // 11 red rock mesas
  [204, 150, 98],   // 12 canyons
  [92, 128, 104],   // 13 snowy peaks (pine slopes)
  [128, 144, 134],  // 14 cold coast
];
/** Names of the map's land colours (the Map key), MAP_BIOME order; null: not shown (the Veil is a mystery). */
export const MAP_LANDS: readonly (string | null)[] = ['Meadows', 'Forest', 'Desert dunes', 'Swamp', 'Tundra and ice', 'Lava fields', 'Tropical coast', 'Hills',
  'Crystal crater', null, 'Jungle', 'Red rock mesas', 'Canyons', 'Snowy peaks', 'Cold coast'];
const SEA_DEEP = [20, 46, 98], SEA = [32, 82, 148], SHALLOW = [70, 140, 190], ICE = [206, 222, 236];
const SNOW = [244, 246, 252], ROCK = [118, 110, 108], LAVA = [255, 112, 40];
const FOAM = [196, 226, 238];

/** Clean terrain colour of a cell (biome * 16 + band); `h` adds a light texture only close up. */
export function mapColor(v: number, h: number, textured: boolean): number[] {
  const biome = v >> 4, bnd = v & 15;
  if (bnd <= 2) {
    const c = bnd === 0 ? SEA_DEEP : bnd === 1 ? SEA : SHALLOW;
    // Polar ice; cold grey seas; tropical turquoise over the shallows.
    return biome === 4 ? mix(c, ICE, 0.55) : biome === 14 ? mix(c, [96, 110, 124], 0.35) : biome === 6 && bnd === 2 ? mix(c, [72, 212, 204], 0.45) : c;
  }
  let c: number[] = (MAP_BIOME[biome] ?? MAP_BIOME[0]) as unknown as number[];
  if (biome === 8 || biome === 13 || (biome === 4 && bnd >= 7) || bnd >= 9) {
    // Rock, then snow on the high peaks.
    c = bnd >= 11 ? SNOW : bnd === 10 ? mix(ROCK, SNOW, 0.5) : bnd === 9 ? mul(ROCK, 0.85) : biome === 4 ? mix(c, ROCK, 0.3) : mix(c, ROCK, 0.5);
  } else if (bnd >= 6) c = mix(c, ROCK, 0.08 * (bnd - 5));
  if (biome === 5 && h % 16 < 2) return LAVA;
  if (!textured) return c;
  const r = h % 16;
  switch (biome) {
    case 1: return r < 4 ? mul(c, 0.8) : c;                     // tree clumps
    case 2: return r < 2 ? mul(c, 1.07) : c;                    // dunes
    case 3: return r < 3 ? mix(c, SHALLOW, 0.5) : c;            // pools
    case 10: return r < 6 ? mul(c, 0.78) : c;                   // dense canopy
    case 11: return r < 2 ? mul(c, 0.72) : c;                   // buttes
    case 12: return r < 3 ? mul(c, 0.7) : r < 5 ? mul(c, 1.1) : c;  // canyon walls and rims
    case 0: return h % 97 === 0 ? mix(c, [246, 230, 140], 0.45) : c;  // a few flowers
    default: return r < 2 ? mul(c, 0.93) : c;
  }
}

/**
 * Per-pixel geometry, base colour and animation hints for one view (rebuilt only when the view, the
 * fog, the clouds or the terrain detail change). Frames then only add the moving bits (wave glints and
 * the red glow's beat), which keeps spinning and zooming smooth on a phone.
 * kind: 0 space, 1 rim, 2 terrain cell, 3 explored fog cell.
 */
interface PixCache {
  key: string; complete: boolean;
  kind: Uint8Array; h: Uint32Array; band: Uint8Array;
  /** Base colour (cloud included), 3 bytes a pixel. */
  rgb: Uint8ClampedArray;
  /** Towns and castles painted as plans (map-structs.ts), with their half-size in pixels: no doodle or glyph over them. */
  foot?: Map<string, number>;
  /** Places near the centre still to be laid out for their real plans (a step a frame, renderGlobe). */
  footPending?: string[];
  /** Smaller places inside a bigger one's plan at this zoom (not drawn). */
  footHidden?: Set<string>;
  /** Cloud opacity (0..1) and the red glow's strength (0..1). */
  cloud: Float32Array; glow: Float32Array;
  /** 1 open water (glints). */
  anim: Uint8Array;
  /** Detail mode (mapdetail.ts): class, painted-flags and biome of a pixel; the road field and altitude (tiles). */
  cls: Uint8Array; flag: Uint8Array; biome: Uint8Array; road: Float32Array; alt: Float32Array;
  /** Tiles a pixel, and the detail's weight 0..1 at this view. */
  tpp: number; fw: number;
  /** Set when a hydrology block was still to be computed: rebuild once s.time passes it (rivers fill in). */
  hydroWait: number;
}
/** Field grid of the detail mode (NFLD channels a point) and the next time a hydrology block may be computed. */
let fgrid = new Float32Array(0);
let hydroNext = 0;
let pix: PixCache | null = null;
const cov = { cover: 0, sea: 0 };
/** Half-resolution cloud-noise grid: NGX x NGY points (resized with the buffer). */
let NGX = (MAP_PX >> 1) + 1, NG = NGX;
let gridNoise = new Float32Array(NGX * ((MAP_PX >> 1) + 1));
/** Cloud noise at pixel (x, y), from the half-resolution grid. */
function noiseAt(x: number, y: number) {
  const gx = x >> 1, gy = y >> 1, tx = (x & 1) * 0.5, ty = (y & 1) * 0.5;
  const g = gy * NG + gx, g1 = gx + 1 < NG ? g + 1 : g, g2 = gy + 1 < NG ? g + NG : g, g3 = gy + 1 < NG ? g1 + NG : g1;
  return (gridNoise[g] * (1 - tx) + gridNoise[g1] * tx) * (1 - ty) + (gridNoise[g2] * (1 - tx) + gridNoise[g3] * tx) * ty;
}

/** Counts builds begun: a build spread over frames starts over if another used the shared grids meanwhile. */
let builds = 0;
/** All in one go, into the shared cache. */
function buildPixels(v: GlobeView, s: GlobeScene, key: string): PixCache {
  const it = pixelSteps(v, s, key, pix);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
/** The same work a few rows at a time (a yield between), into `into` when it fits. */
function* pixelSteps(v: GlobeView, s: GlobeScene, key: string, into: PixCache | null): Generator<void, PixCache> {
  builds++;
  const W = viewW(v), H = viewH(v), PIX = W * H, CX = W / 2, CY = H / 2;
  NGX = NG = (W >> 1) + 1;
  const NGY = (H >> 1) + 1;
  if (gridNoise.length !== NGX * NGY) gridNoise = new Float32Array(NGX * NGY);
  const c: PixCache = into && into.kind.length === PIX ? into : {
    key, complete: true, kind: new Uint8Array(PIX), h: new Uint32Array(PIX), band: new Uint8Array(PIX),
    rgb: new Uint8ClampedArray(PIX * 3), cloud: new Float32Array(PIX), glow: new Float32Array(PIX), anim: new Uint8Array(PIX),
    cls: new Uint8Array(PIX), flag: new Uint8Array(PIX), biome: new Uint8Array(PIX), road: new Float32Array(PIX), alt: new Float32Array(PIX), tpp: 1e9, fw: 0, hydroWait: 0,
  };
  c.key = key; c.complete = true;
  const e = cross(v.u, v.c), k = viewK(v), ex = s.explorer, ter = s.terrain, fog = s.fog, gl = s.glow;
  const lvl = levelFor(v.zoom), n = BASE << lvl;
  const tpp = tilesPerPx(k), fw = fieldWeight(tpp), field = fw > 0.02;
  const detail = tpp <= DETAIL_TPP, textured = v.zoom >= 24 && fw < 0.5;
  c.tpp = tpp; c.fw = fw; c.hydroWait = 0; c.flag.fill(0); c.cls.fill(K.GROUND);
  const seed = s.terrain.seed, seaLv = planet(seed).seaLevel;
  // The generator's fields on a coarse grid (2 or 4 px), bilinear between: coasts, ridges, forests and roads at pixel accuracy.
  const GS = Math.max(3, Math.min(8, Math.round(64 / tpp))), GW = Math.ceil(W / GS) + 2, GH = Math.ceil(H / GS) + 2;
  if (field) {
    if (fgrid.length !== GW * GH * NFLD) fgrid = new Float32Array(GW * GH * NFLD);
    for (let gy = 0, g = 0; gy < GH; gy++) { yield; for (let gx = 0; gx < GW; gx++, g += NFLD) {
      let X = (gx * GS + 0.5 - CX) / k, Y = -(gy * GS + 0.5 - CY) / k;
      const r2 = X * X + Y * Y;
      if (r2 > 0.998) { const r = Math.sqrt(r2 / 0.998); X /= r; Y /= r; }
      const Z = Math.sqrt(Math.max(0, 1 - X * X - Y * Y));
      fieldsAt(seed, [X * e[0] + Y * v.u[0] + Z * v.c[0], X * e[1] + Y * v.u[1] + Z * v.c[1], X * e[2] + Y * v.u[2] + Z * v.c[2]], fgrid, g);
    } }
  }
  // Cells wider than ~2 px get their borders bent (a noise warp of the lookup), so biome edges are not straight blocks.
  const cellTiles = N / (BASE << lvl), warp = cellTiles / tpp >= 2.5 ? cellTiles : 0;
  const fv = [0, 0, 0, 0, 0], tw = Math.max(10, tpp * 3);
  // Zoomed out the ridges are thinner than a pixel: widen them a little so ranges read as ranges, not speckle.
  const ridgeWiden = 0.05 * Math.max(0, Math.min(1, (tpp - 8) / 16));
  const oct = cloudOctaves(v.zoom);
  // Texture dots about a pixel apiece at globe zooms; close up, patches of the finest cells (no static).
  const tn = v.zoom > 96 ? BASE << 9 : n * 2;
  const sea = new Uint8Array(PIX);
  // Cloud noise on a half-resolution grid, bilinear between (soft clouds lose nothing; 4x cheaper).
  // Grid points off the disc use the nearest point on the rim.
  if (fog) {
    for (let gy = 0, g = 0; gy < NGY; gy++) { yield; for (let gx = 0; gx < NGX; gx++, g++) {
      let X = (gx * 2 + 0.5 - CX) / k, Y = -(gy * 2 + 0.5 - CY) / k;
      const r2 = X * X + Y * Y;
      if (r2 > 0.998) { const r = Math.sqrt(r2 / 0.998); X /= r; Y /= r; }
      const Z = Math.sqrt(Math.max(0, 1 - X * X - Y * Y));
      gridNoise[g] = cloudNoise([X * e[0] + Y * v.u[0] + Z * v.c[0], X * e[1] + Y * v.u[1] + Z * v.c[1], X * e[2] + Y * v.u[2] + Z * v.c[2]], oct, s.terrain.seed);
    } }
  }
  for (let y = 0, o = 0; y < H; y++) {
    yield;
    for (let x = 0; x < W; x++, o++) {
      const X = (x + 0.5 - CX) / k, Y = -(y + 0.5 - CY) / k;
      const r2 = X * X + Y * Y;
      c.cloud[o] = 0; c.glow[o] = 0; c.anim[o] = 0; c.band[o] = 0;
      if (r2 > 1) {
        c.kind[o] = r2 < 1.02 * 1.02 ? 1 : 0;
        // The glow spills past the horizon a little when its source is just round the back.
        if (gl) {
          const r = Math.sqrt(r2), hx = X / r, hy = Y / r;
          const d = (hx * e[0] + hy * v.u[0]) * gl[0] + (hx * e[1] + hy * v.u[1]) * gl[1] + (hx * e[2] + hy * v.u[2]) * gl[2];
          const out = (r - 1) * k;
          c.glow[o] = out < 14 ? glowAt(d) * Math.exp(-out / 4) * 0.8 : 0;
        }
        continue;
      }
      const Z = Math.sqrt(1 - r2);
      const p: V3 = [X * e[0] + Y * v.u[0] + Z * v.c[0], X * e[1] + Y * v.u[1] + Z * v.c[1], X * e[2] + Y * v.u[2] + Z * v.c[2]];
      const face = faceOf(p), fc = faceCoords(p, face);
      const ti = Math.min(N - 1, Math.max(0, Math.floor(fc.a))), tj = Math.min(N - 1, Math.max(0, Math.floor(fc.b)));
      // Detail mode: this pixel's fields (bilinear from the grid), class and colour.
      let fcls: number = K.GROUND, falt = 0, flift = 0;
      if (field) {
        const gxf = x / GS, gyf = y / GS, gx0 = Math.floor(gxf), gy0 = Math.floor(gyf), tx = gxf - gx0, ty = gyf - gy0;
        const g00 = (gy0 * GW + gx0) * NFLD, g10 = g00 + NFLD, g01 = g00 + GW * NFLD, g11 = g01 + NFLD;
        for (let q = 0; q < NFLD; q++) fv[q] = (fgrid[g00 + q] * (1 - tx) + fgrid[g10 + q] * tx) * (1 - ty) + (fgrid[g01 + q] * (1 - tx) + fgrid[g11 + q] * tx) * ty;
        flift = fv[0] - seaLv;
        falt = altitudeOf(fv[0], fv[1], fv[2], seaLv);
        fcls = landClass(flift, fv[1] + ridgeWiden, fv[2], fv[4], falt, climateLat(seed, p));
        c.road[o] = fv[3]; c.alt[o] = falt; c.cls[o] = fcls;
      }
      const h = c.h[o] = hash2(Math.floor(fc.a / N * tn), Math.floor(fc.b / N * tn), lvl);
      const lit = 0.7 + 0.3 * Z;
      if (gl) c.glow[o] = glowAt(p[0] * gl[0] + p[1] * gl[1] + p[2] * gl[2]);
      const cell = detail ? ex.cell(face, ti, tj) : null;
      let col: number[];
      let wa = 0, wb = 0;
      if (warp) {
        const w1 = warp * 1.6;
        wa = (vn2(seed ^ 0x3a1, fc.a / w1, fc.b / w1) - 0.5) * 1.0 * warp;
        wb = (vn2(seed ^ 0x3b1, fc.a / w1, fc.b / w1) - 0.5) * 1.0 * warp;
      }
      if (cell) {
        c.kind[o] = 3;
        const turf = (MAP_BIOME[cell.palette] ?? MAP_BIOME[0]) as unknown as number[];
        col = cell.lava ? LAVA : cell.water ? SHALLOW : cell.blocked ? (h % 4 === 0 ? [96, 92, 104] : [128, 124, 136]) : (h % 7 === 0 ? mul(turf, 0.86) : turf);
        if (cell.dread) col = [col[0] * 0.5 + 110, col[1] * 0.5 + 20, col[2] * 0.5 + 30];
        if (cell.water) { c.anim[o] = 1; sea[o] = 1; }
        c.biome[o] = cell.palette;
        // Ordinary explored ground looks like the unexplored (the detail mode draws it); water, rock and dread stay as walked.
        if (field && !cell.water && !cell.blocked && !cell.dread) { c.kind[o] = 2; col = mul(mix(turf, fieldColor(fcls, turf, flift, falt, 1), fw), lit); }
        else col = mul(col, lit);
      } else {
        const at = ter.at(face, Math.min(N - 1e-3, Math.max(0, fc.a + wa)), Math.min(N - 1e-3, Math.max(0, fc.b + wb)), lvl);
        if (at.k < lvl) c.complete = false;
        c.kind[o] = 2;
        const biome = at.v >> 4;
        let bnd = at.v & 15;
        c.biome[o] = biome;
        // Lava fields in detail mode: cracks in blobs, not static.
        const hh = field && biome === 5 ? (h & ~15) | (vn2(seed ^ 0x1a7a, fc.a / Math.max(6, tpp * 2), fc.b / Math.max(6, tpp * 2)) > 0.68 ? 0 : 5) : h;
        // Detail mode: the band comes from the real fields (coast, peaks), the colour from the class.
        if (field && fw >= 0.5) bnd = fcls <= 2 ? fcls : fcls === K.PEAK || fcls === K.SNOW ? 11 : fcls === K.ROCK ? 9 : Math.min(8, 3 + Math.floor(Math.max(0, flift) / 0.03));
        c.band[o] = bnd;
        if (bnd <= 2) { sea[o] = 1; c.anim[o] = 1; }
        const lava = bnd > 2 && biome === 5 && hh % 16 < 2;
        if (field && !lava) {
          const tone = 1 + (vn2(seed ^ 0x70, fc.a / tw, fc.b / tw) - 0.5) * 0.14 + (((h >>> 4) & 7) / 7 - 0.5) * 0.04;
          const fc3 = fieldColorShared(fcls, (MAP_BIOME[biome] ?? MAP_BIOME[0]) as unknown as number[], flift, falt, tone);
          col = fw >= 0.999 ? [fc3[0], fc3[1], fc3[2]] : mix(mapColor(at.v - (at.v & 15) + bnd, hh, textured), fc3, fw);
        } else col = mapColor(at.v - (at.v & 15) + bnd, hh, textured);
        col = mul(col, lit);
        // Clouds over the lands the party has not been to (the sea only partly; peaks poke through).
        if (fog) {
          fog.sample(face, fc.a, fc.b, cov);
          if (cov.cover > 0.001) {
            const nz = noiseAt(x, y);
            let a = cloudAlpha(cov.cover, cov.sea, nz, bnd);
            // A peak above the deck: dark rock flanks and a snow tip, so it stands out from the white.
            if (bnd >= 9 && cov.cover > 0.4) col = mul(bnd >= 12 ? SNOW : bnd === 11 ? mix(ROCK, SNOW, 0.6) : bnd === 10 ? ROCK : mul(ROCK, 0.8), lit);
            // The far side of the world (the Veil, where the glow is) lies under a thick deck, fading out softly.
            if (gl) {
              const d = p[0] * gl[0] + p[1] * gl[1] + p[2] * gl[2], t = Math.min(1, Math.max(0, (d - 0.94) / 0.038));
              if (t > 0) a = Math.max(a, t * t * (3 - 2 * t) * cov.cover * (0.92 + 0.08 * nz));
            }
            if (a > 0.002) {
              c.cloud[o] = a;
              // Puffs: brighter tops, blue-grey hollows, lit like the globe.
              const t = Math.min(1, Math.max(0, (nz - 0.3) * 1.6));
              const cl = lit + 0.08;
              col = mix(col, [(168 + 82 * t) * cl, (176 + 76 * t) * cl, (198 + 56 * t) * cl], a);
            }
          }
        }
      }
      c.rgb[o * 3] = col[0]; c.rgb[o * 3 + 1] = col[1]; c.rgb[o * 3 + 2] = col[2];
    }
  }
  yield;
  // Second pass: hillshade from the height step up-left, and surf where the sea meets the land.
  const foam = v.zoom >= 6;
  for (let y = 1, o = W + 1; y < H - 1; y++, o += 2) {
    for (let x = 1; x < W - 1; x++, o++) {
      if (c.kind[o] !== 2) continue;
      const cl = c.cloud[o], vis = 1 - cl;
      // A peak above the cloud deck casts a shadow on it, down and to the right.
      if (cl > 0.3) {
        const up = o - W - 1;
        if (c.band[up] >= 9 && c.cloud[up] < 0.2) { c.rgb[o * 3] *= 0.74; c.rgb[o * 3 + 1] *= 0.76; c.rgb[o * 3 + 2] *= 0.82; }
      }
      if (vis < 0.05) continue;
      let f = 1;
      if (!sea[o]) {
        const up = o - W - 1;
        if (field && fw >= 0.5) { if (c.kind[up] === 2 && !sea[up]) f -= Math.max(-2.5, Math.min(2.5, (c.alt[up] - c.alt[o]) / tpp)) * 0.1 * vis * fw; }
        else if (c.kind[up] === 2 && !sea[up]) f += Math.max(-2, Math.min(2, c.band[up] - c.band[o])) * -0.07 * vis;
        // A lone speck of land in the sea reads as noise: show it as shallows (islands of 2+ pixels stay).
        if (sea[o - 1] + sea[o + 1] + sea[o - W] + sea[o + W] >= 4) {
          const a = vis;
          c.rgb[o * 3] += (SHALLOW[0] * 0.9 - c.rgb[o * 3]) * a; c.rgb[o * 3 + 1] += (SHALLOW[1] * 0.9 - c.rgb[o * 3 + 1]) * a; c.rgb[o * 3 + 2] += (SHALLOW[2] * 0.9 - c.rgb[o * 3 + 2]) * a;
          f = 1;
        }
      } else if (foam && (!sea[o - 1] || !sea[o + 1] || !sea[o - W] || !sea[o + W])) {
        const a = 0.35 * vis;
        c.rgb[o * 3] += (FOAM[0] - c.rgb[o * 3]) * a; c.rgb[o * 3 + 1] += (FOAM[1] - c.rgb[o * 3 + 1]) * a; c.rgb[o * 3 + 2] += (FOAM[2] - c.rgb[o * 3 + 2]) * a;
        c.anim[o] = 0;
      }
      if (f !== 1) { c.rgb[o * 3] *= f; c.rgb[o * 3 + 1] *= f; c.rgb[o * 3 + 2] *= f; }
    }
  }
  // Detail passes: rivers and lakes, roads, then the pixel-art features on top.
  if (field) {
    yield;
    const T: DetailTarget = { W, H, kind: c.kind, rgb: c.rgb, cloud: c.cloud, cls: c.cls, flag: c.flag, biome: c.biome };
    const pr: Projector = { project: p => projectGlobe(v, p), unproject: (x, y) => unprojectGlobe(v, x, y) };
    const hy = paintWater(T, seed, pr, tpp, fw, s.time >= hydroNext ? 1 : 0);
    if (hy.computed) hydroNext = s.time + 1.2;
    c.hydroWait = hy.missing ? Math.max(hydroNext, s.time + 0.25) : 0;
    yield;
    paintRoads(T, c.road, fw);
    stampSprites(T, seed, pr, tpp, fw);
  }
  yield;
  // Towns and castles as plans (huge landmarks) at every zoom: grown to a readable size wherever there is
  // room round them, their real layouts once laid out.
  const fp = paintFootprints(c.rgb, c.kind, c.anim, c.cloud, { W, H, k, c: v.c, u: v.u, e }, seed,
    s.markers.filter(m => !m.shroud && (FOOT_GLYPH.has(m.glyph) || m.id === STARFORGE_ID) || m.glyph === 'goal' || m.glyph === 'rumour').map(m => m.id), tpp);
  c.foot = fp.drawn; c.footPending = fp.pending; c.footHidden = fp.hidden;
  return c;
}

const SPACE = [14, 16, 30], RIM = [40, 60, 110];

/** The terrain alone (no glyphs, trail or route) into `img`; true while rivers or finer cells are still to come. */
export function renderTerrain(img: { data: Uint8ClampedArray }, v: GlobeView, s: GlobeScene): boolean {
  const data = img.data;
  const W = viewW(v), H = viewH(v);
  s.terrain.frame();
  const frame = Math.floor(s.time * 4);
  const key = `${W}x${H}|${v.c.join()}|${v.u.join()}|${v.zoom}|${s.explorer.cellsSeen}|${s.fog?.key ?? ''}|${s.glow?.join() ?? ''}|${structVersion.n}|${s.markers.length}`;
  if (!pix || pix.key !== key || !pix.complete || (pix.hydroWait > 0 && s.time >= pix.hydroWait)) pix = buildPixels(v, s, key);
  // Lay out the towns and castles near the centre for their real plans, a step at a time with rests
  // between (a finished layout bumps structVersion, so the pixels are rebuilt with it).
  if (pix.footPending?.length && performance.now() >= footNext) {
    const t0 = performance.now();
    layoutStep(s.terrain.seed, pix.footPending);
    const ms = performance.now() - t0;
    footNext = performance.now() + Math.min(500, ms * 4);
  }
  shadePixels(data, pix, s, frame);
  return !pix.complete || pix.hydroWait > 0;
}

/** renderTerrain spread over frames, on pixels of its own: the ground under the camera's rise to the map (mapfade.ts). */
export function* terrainSteps(img: { data: Uint8ClampedArray }, v: GlobeView, s: GlobeScene): Generator<void, boolean> {
  for (;;) {
    const it = pixelSteps(v, s, '', null);
    let r = it.next();
    const mine = builds;
    while (!r.done && builds === mine) { yield; if (builds === mine) r = it.next(); }
    if (!r.done) continue;
    shadePixels(img.data, r.value, s, Math.floor(s.time * 4));
    return !r.value.complete || r.value.hydroWait > 0;
  }
}

/** The pixels with the moving bits of this frame added: wave glints and the red glow's beat. */
function shadePixels(data: Uint8ClampedArray, c: PixCache, s: GlobeScene, frame: number) {
  const rgb = c.rgb, PIX = c.kind.length;
  const beat = glowPulse(s.time);
  for (let o = 0, a = 0; o < PIX; o++, a += 4) {
    const kd = c.kind[o];
    let r: number, g: number, b: number;
    if (kd === 0) { r = SPACE[0]; g = SPACE[1]; b = SPACE[2]; }
    else if (kd === 1) { r = RIM[0]; g = RIM[1]; b = RIM[2]; }
    else {
      r = rgb[o * 3]; g = rgb[o * 3 + 1]; b = rgb[o * 3 + 2];
      const an = c.anim[o];
      if (an) {
        const h = c.h[o], open = 1 - c.cloud[o];
        // Waves glint and move (only where the sea shows).
        const t = ((h >>> 3) + frame) % 97 === 0 ? 0.5 : ((h >>> 9) + frame * 2) % 151 === 0 ? 0.3 : 0;
        if (t) { const w = t * open; r += (235 - r) * w; g += (245 - g) * w; b += (255 - b) * w; }
      }
    }
    const gw = c.glow[o];
    if (gw > 0.004) {
      // The red glow at the far side: it beats like a heart, brightest where it lights the cloud.
      // Light, not paint: added to what is there, reddest on the cloud it shines up through.
      const w = gw * beat * (kd >= 2 ? 0.5 + 0.5 * c.cloud[o] : 1);
      r += (255 - r) * w; g = g * (1 - 0.75 * w) + 40 * w; b = b * (1 - 0.8 * w) + 24 * w;
    }
    data[a] = r; data[a + 1] = g; data[a + 2] = b; data[a + 3] = 255;
  }
}

export function renderGlobe(ctx: CanvasRenderingContext2D, img: ImageData, v: GlobeView, s: GlobeScene) {
  renderTerrain(img, v, s);
  const k = viewK(v), W = viewW(v), H = viewH(v), c = pix!;
  ctx.putImageData(img, 0, 0);

  // Where the party has been (sampled trail).
  if (s.trail?.length) {
    ctx.fillStyle = '#ffffffaa';
    for (const q of s.trail) { const sp = projectGlobe(v, q); if (sp) ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1); }
  }
  if (s.explore) exploreCircle(ctx, v, s.explore, s.time);
  // The way ahead: to the "Walk there" destination (orange), else the intended great circle (yellow).
  if (s.route) s.route.under(ctx);
  if (s.dest && !s.route) {
    ctx.fillStyle = '#ffa040';
    const way = [...(s.way?.length ? s.way : [s.party]), s.dest];
    let n = 0;
    for (let w = 0; w + 1 < way.length; w++) {
      const a = way[w], b = way[w + 1];
      const a0 = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
      if (a0 < 1e-9) continue;
      const f = norm(cross(cross(a, b), a));
      const steps = Math.min(400, Math.max(w + 2 < way.length ? 1 : 8, Math.round(a0 * k / 2)));
      for (let i = 1; i <= steps; i++, n++) {
        if ((n + Math.floor(s.time * 6)) % 3 === 0) continue;
        const tt = a0 * i / steps;
        const q: V3 = [a[0] * Math.cos(tt) + f[0] * Math.sin(tt), a[1] * Math.cos(tt) + f[1] * Math.sin(tt), a[2] * Math.cos(tt) + f[2] * Math.sin(tt)];
        const sp = projectGlobe(v, q);
        if (sp) ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
      }
    }
  } else if (!s.dest) {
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
  const scaleOf = (m: GlobeMarker) => markScale(m, v.zoom);
  // Towns and castles drawn as plans stand alone (the plans are sized to keep clear of their neighbours).
  const foot = c.foot ?? new Map<string, number>();
  const shown = clusterMarkers(v, s.markers.filter(m => !foot.has(m.id) && (!c.footHidden?.has(m.id) || m.id === s.selected)), s.selected);
  for (const m of s.markers) {
    const sp = foot.has(m.id) ? projectGlobe(v, m.p) : null;
    if (sp) shown.push({ m, sp, n: 1, ids: [m.id] });
  }
  shown.sort((a, b) => (a.m.id === s.selected ? 1 : 0) - (b.m.id === s.selected ? 1 : 0) || a.sp.y - b.sp.y);
  // Settlements: roofs, a worn patch and field strips round a town's icon once the ground is close.
  if (c.tpp <= 40) for (const { m, sp, n } of shown) {
    const tier = SETTLE[m.glyph];
    if (tier === undefined || m.shroud || n > 1 || foot.has(m.id)) continue;
    settlement(ctx, m.id, sp.x, sp.y, tier, Math.max(4, Math.min(12, Math.round(40 * (1 + tier * 0.4) / c.tpp))));
  }
  for (const { m, sp, n } of shown) {
    const sc = scaleOf(m);
    if (m.shroud) {
      // Under the clouds: only an outline, as if something tall breaks the cloud top.
      ctx.globalAlpha = 0.78;
      drawSilhouette(ctx, m.glyph, sp.x, sp.y, '#3c3854', sc);
      ctx.globalAlpha = 1;
      if (n > 1) digits(ctx, n > 9 ? '9+' : String(n), Math.round(sp.x) + 3 * sc, Math.round(sp.y) - 5 * sc - 2, '#10121e', '#d8d4ec');
      continue;
    }
    if (m.faint) ctx.globalAlpha = 0.55;
    else if (m.dim) ctx.globalAlpha = 0.72;
    const fh = foot.get(m.id);
    if (m.ring) pixelRing(ctx, sp.x, sp.y, fh ? Math.round(fh) + 1 : 6 * sc, m.ring);
    // A town or castle drawn as its plan needs no icon on top (quest marks still show).
    if (!(fh && (FOOT_GLYPH.has(m.glyph) || (m.id === STARFORGE_ID && m.glyph === 'dungeon')))) drawGlyph(ctx, m.glyph, sp.x, sp.y, m.tint, sc);
    ctx.globalAlpha = 1;
    if (m.beasts && n === 1) beastDot(ctx, Math.round(sp.x) - 5 * sc - 1, Math.round(sp.y) - 5 * sc - 1, Math.max(1, Math.round(sc))); // [t416u]
    const bx = Math.round(sp.x) + 3 * sc, by = Math.round(sp.y) - 5 * sc - 2;
    if (n > 1) digits(ctx, n > 9 ? '9+' : String(n), bx, by, '#10121e', '#ffffff');
    else if (m.armory) digits(ctx, String(m.armory), bx, Math.round(sp.y) + 2 * sc, '#10121e', '#ffd84a');
  }
  // Label space: every marker and the party are kept clear; place names first, then region names.
  const half = (m: GlobeMarker) => foot.get(m.id) ?? 4.5 * scaleOf(m);
  const taken: number[][] = shown.map(({ m, sp }) => [sp.x - half(m), sp.y - half(m), sp.x + half(m), sp.y + half(m)]);
  const pp0 = projectGlobe(v, s.party);
  if (pp0) taken.push([pp0.x - 6, pp0.y - 6, pp0.x + 6, pp0.y + 6]);
  if (v.zoom >= LABEL_ZOOM) {
    ctx.font = `8px ${PIXEL_FONT}`;
    ctx.textAlign = 'center';
    for (const { m, sp, n } of [...shown].sort((a, b) => (b.m.rank ?? 0) - (a.m.rank ?? 0))) {
      if (n > 1 || !m.label || m.shroud || m.id === s.selected) continue;
      // Under the glyph, or under the plan of a town or castle.
      const w = Math.ceil(ctx.measureText(m.label).width) + 2;
      // (A small place near the edge has its name moved in, to be read whole.)
      const x = Math.round(m.small && sp.x > 0 && sp.x < W ? Math.max(w / 2 + 1, Math.min(W - w / 2 - 1, sp.x)) : sp.x);
      let y = Math.round(sp.y + Math.max(5 * scaleOf(m), foot.get(m.id) ?? 0)) + 7;
      const box = () => [x - w / 2, y - 7, x + w / 2, y + 2];
      const free = (r: number[]) => r[0] >= 0 && r[2] <= W && r[3] <= H && !taken.some(t => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
      // No room under a small place: its name goes above it.
      if (m.small && !free(box())) y = Math.round(sp.y) - 7;
      const r = box();
      if (!free(r)) continue;
      taken.push(r);
      ctx.fillStyle = '#10121eb0'; ctx.fillRect(Math.round(r[0]), r[1], w, 9);
      ctx.fillStyle = m.faint || m.dim ? '#b4b8cc' : m.glyph === 'goal' || m.glyph === 'rumour' ? '#ffe08a' : '#e8ecff';
      ctx.fillText(m.label, x, y);
    }
  }
  // The names of the regions the party knows, across the land at middle zooms (an atlas look).
  if (s.regions?.length && v.zoom >= REGION_LABEL_ZOOM[0] && v.zoom <= REGION_LABEL_ZOOM[1]) regionLabels(ctx, v, s.regions, taken);
  if (s.regions?.length && v.zoom > REGION_LABEL_ZOOM[1]) regionBanner(ctx, v, s);
  // A tapped spot (t385u): a pin.
  const pin = s.spot && projectGlobe(v, s.spot);
  if (pin) {
    const x = Math.round(pin.x), y = Math.round(pin.y);
    ctx.fillStyle = '#10121e'; ctx.fillRect(x - 3, y - 9, 7, 6); ctx.fillRect(x - 1, y - 3, 3, 3);
    ctx.fillStyle = '#ff6ab0'; ctx.fillRect(x - 2, y - 8, 5, 4); ctx.fillRect(x, y - 4, 1, 4);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1, y - 7, 1, 1);
  }
  // The parked airship (airship.ts): a little red balloon over its gondola.
  const ap = s.airship && projectGlobe(v, s.airship);
  if (ap) {
    const x = Math.round(ap.x), y = Math.round(ap.y);
    ctx.fillStyle = '#10121e'; ctx.fillRect(x - 5, y - 9, 11, 6); ctx.fillRect(x - 3, y - 3, 7, 3);
    ctx.fillStyle = '#d4584e'; ctx.fillRect(x - 4, y - 8, 9, 4);
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(x - 4, y - 6, 9, 1);
    ctx.fillStyle = '#8a5a30'; ctx.fillRect(x - 2, y - 2, 5, 1);
  }
  // The docked ship (ports.ts): a little hull under a white sail.
  const sp = s.ship && projectGlobe(v, s.ship);
  if (sp) {
    const x = Math.round(sp.x), y = Math.round(sp.y);
    ctx.fillStyle = '#10121e'; ctx.fillRect(x - 6, y - 10, 13, 12);
    ctx.fillStyle = '#f2ead8'; ctx.fillRect(x - 1, y - 9, 5, 6);
    ctx.fillStyle = '#6e4a2e'; ctx.fillRect(x - 2, y - 9, 1, 7); ctx.fillRect(x - 5, y - 2, 11, 3);
    ctx.fillStyle = '#4aa8d8'; ctx.fillRect(x - 5, y + 1, 11, 1);
  }
  // The Walk there goal: a flag (t384u).
  const goal = !s.route && s.dest && projectGlobe(v, s.dest);
  if (goal) {
    const x = Math.round(goal.x), y = Math.round(goal.y);
    ctx.fillStyle = '#10121e'; ctx.fillRect(x - 1, y - 10, 3, 11); ctx.fillRect(x + 1, y - 11, 6, 6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y - 10, 1, 10);
    ctx.fillStyle = '#ffa040'; ctx.fillRect(x + 1, y - 10, 5, 4);
  }
  const vp = s.vehicle && projectGlobe(v, s.vehicle);
  if (vp) {
    const r = 10 + Math.round((Math.sin(s.time * 6) + 1) * 1.5);
    pixelRing(ctx, vp.x, vp.y - 4, r, '#ffffff');
    pixelRing(ctx, vp.x, vp.y - 4, r + 1, '#10121e');
  }
  const sel = shown.find(o => o.m.id === s.selected);
  if (sel) {
    const r = Math.max(8 * scaleOf(sel.m), Math.round(foot.get(sel.m.id) ?? 0) + 2) + Math.round((Math.sin(s.time * 6) + 1) * 1.5);
    pixelRing(ctx, sel.sp.x, sel.sp.y, r, '#ffffff');
    pixelRing(ctx, sel.sp.x, sel.sp.y, r + 1, '#10121e');
    const label = sel.m.label;
    if (label) {
      ctx.font = `bold 8px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      const w = Math.ceil(ctx.measureText(label).width) + 6;
      const lx = Math.max(w / 2 + 1, Math.min(W - w / 2 - 1, Math.round(sel.sp.x)));
      const lr = Math.max(8 * scaleOf(sel.m), Math.round(foot.get(sel.m.id) ?? 0) + 2);
      const ly = sel.sp.y > 24 + lr ? Math.round(sel.sp.y) - lr - 6 : Math.round(sel.sp.y) + lr + 6;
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
    // KO'd heroes (2026-12-11): a little sled on a rope behind the marker, longer for more riders.
    if (s.sled && s.sled > 0) {
      const back = projectGlobe(v, norm([s.party[0] - s.heading[0] * ah, s.party[1] - s.heading[1] * ah, s.party[2] - s.heading[2] * ah]));
      if (back) {
        const dx = back.x - pp.x, dy = back.y - pp.y, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
        ctx.fillStyle = '#6a4a2a';
        for (let t = 4; t < 7; t++) ctx.fillRect(pp.x + ux * t - 0.5, pp.y + uy * t - 0.5, 1, 1);
        for (let n = 0; n < Math.min(3, s.sled); n++) {
          const cx = pp.x + ux * (8.5 + n * 3.5), cy = pp.y + uy * (8.5 + n * 3.5);
          ctx.fillStyle = '#10121e'; ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
          ctx.fillStyle = '#b07a44'; ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);
        }
      }
    }
    // Not snapped to whole pixels: close up the marker glides as the party walks (t395u).
    ctx.fillStyle = '#10121e'; ctx.fillRect(pp.x - 3.5, pp.y - 3.5, 7, 7);
    ctx.fillStyle = '#ff5a5a'; ctx.fillRect(pp.x - 2.5, pp.y - 2.5, 5, 5);
  }
  s.route?.over(ctx);
}

/** Region names are written between these zooms (too small to read below, too big to matter above). */
export const REGION_LABEL_ZOOM = [4, 48] as const;
/** Clock (performance.now) of the next map layout step (renderGlobe). */
let footNext = 0;
/** Glyphs that stand for a town or castle (drawn as plans, map-structs.ts). */
const FOOT_GLYPH = new Set(['hamlet', 'town', 'port', 'city', 'castle', 'ruins']);
/** Glyphs that stand for a settlement, with the size tier of its surroundings. */
const SETTLE: Record<string, number> = { hamlet: 0, town: 1, port: 1, city: 2, castle: 2 };
/** Close up, the region the view is centred on is named across the top (only a region the party knows). */
function regionBanner(ctx: CanvasRenderingContext2D, v: GlobeView, s: GlobeScene) {
  const id = regionAt(s.terrain.seed, v.c), name = planet(s.terrain.seed).regions[id]?.name;
  if (!name || !s.regions?.some(r => r.name === name)) return;
  const text = name.toUpperCase();
  ctx.font = '8px ' + PIXEL_FONT; ctx.textAlign = 'center';
  const w = Math.ceil(ctx.measureText(text).width) + 8, x = Math.round(viewW(v) / 2), y = 11;
  ctx.globalAlpha = 0.7; ctx.fillStyle = '#10121e'; ctx.fillRect(x - Math.round(w / 2), y - 8, w, 11); ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff2cc'; ctx.fillText(text, x, y);
}
function regionLabels(ctx: CanvasRenderingContext2D, v: GlobeView, regions: { p: V3; name: string; sea: boolean }[], taken: number[][]) {
  ctx.font = `8px ${PIXEL_FONT}`;
  ctx.textAlign = 'center';
  for (const r of regions) {
    const sp = projectGlobe(v, r.p);
    if (!sp || sp.z < 0.25) continue;
    const text = r.name.toUpperCase();
    const w = Math.ceil(ctx.measureText(text).width), x = Math.round(sp.x);
    // At the region's heart, or just above or below it when a place or the party is in the way.
    let y = 0, box: number[] | null = null;
    for (const dy of [0, -14, 14]) {
      const yy = Math.round(sp.y) + dy, b = [x - w / 2 - 2, yy - 8, x + w / 2 + 2, yy + 3];
      if (b[0] < 1 || b[2] > viewW(v) - 1 || b[1] < 1 || b[3] > viewH(v) - 1 || taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
      y = yy; box = b; break;
    }
    if (!box) continue;
    taken.push(box);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#10121e';
    ctx.fillText(text, x + 1, y + 1);
    ctx.fillStyle = r.sea ? '#bfe4ff' : '#fff2cc';
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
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
