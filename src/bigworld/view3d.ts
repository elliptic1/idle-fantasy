// The overworld chase camera (design §3.3): a tilted perspective view from behind and above the
// party. The ground is a heightfield seen through a pinhole camera with lens shift: screen rows map
// to ground depth, so ground pixels shrink toward the horizon. Verticals stay vertical, so pixel
// sprites stand upright. The planet's curvature bends the ground away (exaggerated near the camera
// so it reads, then flattening so distant peaks and landmarks still clear the horizon).
// Pure math, shared by the renderer, tap picking and tests.

/** Logical canvas size (the whole game draws at 180x320 and is scaled up). */
export const VW = 180, VH = 320;
/** Screen column of the camera's centre line. */
export const CX = VW / 2;

export interface Cam {
  /** Focal length in screen px. */
  f: number;
  /** Eye height above the party's ground (tiles). */
  h: number;
  /** Ground distance from the camera to the party (tiles). */
  dp: number;
  /** Screen row of the flat-ground vanishing line (the horizon without curvature). */
  hy: number;
  /** Visual planet radius for the near curve (tiles), and where the curve flattens out. */
  rv: number; d1: number;
  /** Vertical scale of terrain altitude on screen (1 = true scale). */
  vz: number;
  /** Party sprite scale (1 = sprite pixels are canvas pixels). */
  heroScale: number;
}

/** Screen row of the party's feet. */
export const PARTY_Y = 256;
/** Pixels per tile at the party in the close view. */
const PX_CLOSE = 18;
/** Camera pitch toward the party (degrees): 35-45 reads as "behind and above". */
export const PITCH = 40;

function make(pxPerTile: number, heroScale: number): Cam { return camOf(pxPerTile, heroScale); }

/**
 * A camera with the party's feet at PARTY_Y: `pxPerTile` there, looking down at `pitch` degrees, the
 * flat-ground vanishing line at row `hy`, altitude drawn at `vz`. The chase views use the defaults;
 * the scout camera (scoutcam.ts, t419u) climbs and tilts with the same model.
 */
export function camOf(pxPerTile: number, heroScale: number, pitch = PITCH, hy = 74, vz = 0.42, flat = 1): Cam {
  const h = (PARTY_Y - hy) / pxPerTile;
  const dp = h / Math.tan(pitch * Math.PI / 180);
  const f = (PARTY_Y - hy) * dp / h;
  // `flat` > 1 softens the exaggerated near curve (the low chase camera would otherwise see the
  // horizon sink to the heroes' knees).
  const rv = 520 * (h / 10.1) * flat;
  return { f, h, dp, hy, rv, d1: dp + Math.sqrt(2 * rv * h), vz, heroScale };
}

/** The default close chase view, and the widest view a pinch can pull out to. */
export const CLOSE = make(PX_CLOSE, 1);
export const WIDE = make(PX_CLOSE / 2, 0.5);

/**
 * 2026-12-11 (Todd: "get closer and more down on their level"): pinching in past the close view
 * (zoom below 0, down to ZOOM_CHASE) lowers the camera behind the party's backs and tilts it up
 * toward the horizon, all four heroes still in frame. The far end of that pull: pixels per tile at
 * the party, hero scale (1.5: the hi-res hero sprites' own scale), pitch (degrees), the flat-ground
 * vanishing row and the curvature softening (see camOf).
 */
export const ZOOM_CHASE = -1;
export const CHASE = { px: 27, hero: 1.5, pitch: 22, hy: 124, flat: 3 } as const;
const CLOSE_SPEC = { px: PX_CLOSE, hero: 1, pitch: PITCH, hy: 74, flat: 1 };

/**
 * The chase pull's parameters at `t` (0 the close view .. 1 the low chase camera): one eased curve
 * (smoothstep) drives everything, scale geometrically so the pinch feels even. Pure; continuous and
 * monotonic in `t` (closer, lower, flatter as t grows).
 */
export function chaseSpec(t: number) {
  const u = Math.max(0, Math.min(1, t)), s = u * u * (3 - 2 * u);
  const lerp = (a: number, b: number) => a + (b - a) * s;
  return {
    px: CLOSE_SPEC.px * Math.pow(CHASE.px / CLOSE_SPEC.px, s),
    hero: lerp(CLOSE_SPEC.hero, CHASE.hero),
    pitch: lerp(CLOSE_SPEC.pitch, CHASE.pitch),
    hy: lerp(CLOSE_SPEC.hy, CHASE.hy),
    flat: lerp(CLOSE_SPEC.flat, CHASE.flat),
  };
}

/**
 * Camera for a zoom between the low chase view (ZOOM_CHASE, -1), close (0) and wide (1). `closer` > 1
 * eases in past the view (a fight on the map: about 1.35x); map hero sprites keep their scale, the
 * battle staging scales them.
 */
export function camAt(zoom: number, closer = 1): Cam {
  const z = Math.max(ZOOM_CHASE, Math.min(1, zoom));
  if (z === 0 && closer === 1) return CLOSE;
  if (z < 0) {
    const c = chaseSpec(z / ZOOM_CHASE);
    return camOf(c.px * closer, c.hero, c.pitch, c.hy, 0.42, c.flat);
  }
  // Interpolate pixels-per-tile geometrically so the zoom feels even.
  const px = PX_CLOSE * Math.pow(0.5, z) * closer;
  return make(px, 1 - 0.5 * z);
}

/** Seconds for the camera to ease into a fight on the map and back out to exploring. */
export const STAGE_IN = 0.7, STAGE_OUT = 0.8;
/** How much closer the camera comes during a fight on the map. */
export const STAGE_CLOSER = 1.35;

/**
 * Curvature drop (tiles) of ground at camera depth d: a parabola from the party out to d1, then a
 * straight continuation, so the horizon is a soft curve and far things settle onto a line.
 */
export function drop(c: Cam, d: number) {
  const u = d - c.dp;
  if (u <= 0) return 0;
  const u1 = c.d1 - c.dp;
  if (u <= u1) return u * u / (2 * c.rv);
  return u1 * u1 / (2 * c.rv) + (u - u1) * u1 / c.rv;
}

/** Screen row of ground at camera depth d whose height is `rel` tiles above the party's ground. */
export function rowAt(c: Cam, d: number, rel = 0) {
  return c.hy + c.f * (c.h + drop(c, d) - rel * c.vz) / d;
}

/** Screen pixels per tile at camera depth d (lateral scale, also the sprite scale). */
export const pxAt = (c: Cam, d: number) => c.f / d;

/** Screen column of a point `lat` tiles right of the centre line at camera depth d. */
export const colAt = (c: Cam, d: number, lat: number) => CX + c.f * lat / d;

/** Camera depth of flat ground (rel 0) seen at screen row y (ignores curvature; for the near field). */
export function depthOfRow(c: Cam, y: number) {
  const k = y - c.hy;
  return k > 0 ? c.f * c.h / k : Infinity;
}

/** The screen row where flat ground meets the sky (the minimum of rowAt over depth). */
export function horizonRow(c: Cam) {
  let best = Infinity;
  for (let d = c.dp; d < 4000; d *= 1.02) best = Math.min(best, rowAt(c, d));
  return best;
}

/** Depth step that keeps flat ground under about one screen row per sample. */
export const stepAt = (c: Cam, d: number) => Math.max(0.015, d * d / (c.f * c.h) * 0.85);

// ---- the party on the map --------------------------------------------------------------------

export interface Spot { lat: number; fwd: number }

/**
 * Where the four heroes walk, relative to the party centre (tiles; fwd ahead, lat right).
 * Abreast in a shallow V (the middle pair a step ahead), never single file. `room` 0..1 is how much
 * free width there is (1 open ground, 0 a one-tile pass): the line squeezes in and folds into a
 * staggered 2x2. `turn` (radians, heading vs camera) swings the whole group to face the heading.
 * `t` makes the spacing breathe a little per hero.
 */
export function formation(t: number, room: number, turn: number, out: Spot[] = []): Spot[] {
  const r = Math.max(0, Math.min(1, room));
  const spread = 0.42 + 0.58 * r;                 // line width
  const fold = 1 - r;                             // 0 = abreast V, 1 = 2x2
  const c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i < 4; i++) {
    const side = i - 1.5;                         // -1.5, -0.5, 0.5, 1.5
    const outer = Math.abs(side) > 1;
    // Abreast: a shallow V, outer heroes half a step back.
    let lat = side * 1.3 * spread, fwd = outer ? -0.5 : 0.12;
    // Folded: two columns of two, the outer heroes tucked in behind the inner ones.
    const lat2 = (side < 0 ? -0.6 : 0.6), fwd2 = outer ? -1.0 : 0.4;
    lat = lat + (lat2 - lat) * fold;
    fwd = fwd + (fwd2 - fwd) * fold;
    // Breathing: a slow per-hero wander (stays well inside the gaps).
    lat += 0.1 * Math.sin(t * 0.73 + i * 1.71) * (0.4 + 0.6 * r);
    fwd += 0.09 * Math.sin(t * 0.91 + i * 2.37);
    const o = out[i] ?? (out[i] = { lat: 0, fwd: 0 });
    o.lat = lat * c + fwd * s;
    o.fwd = fwd * c - lat * s;
  }
  return out;
}

/** Climbing single file: each hero's place along the way (tiles; the first leads), small gaps. */
export const FILE = [0.2, -0.22, -0.64, -1.06];
/** A slight zigzag across the file (tiles), so a hero straight behind another isn't hidden from a camera
 *  looking up the line; about half a hero's width, so it still reads as one file. */
export const FILE_LAT = [0, 0.27, -0.27, 0.2];
/**
 * On a climb (k 0..1: how steep), pull the formation spots into a tight single file along the way the
 * party walks: no hero beside the others (a whole ledge lower on a slope) or straggling behind. k = 0
 * leaves the spots alone (flat ground keeps the loose group). In place; returns `spots`.
 */
export function climbFile(spots: Spot[], k: number): Spot[] {
  const b = Math.max(0, Math.min(1, k));
  if (b <= 0) return spots;
  spots.forEach((sp, i) => {
    sp.lat += (FILE_LAT[i] - sp.lat) * b;
    sp.fwd += (FILE[i] - sp.fwd) * b;
  });
  return spots;
}
