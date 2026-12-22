// Scenery all the way to the horizon (Todd, 2026-12-11: "the trees don't draw far enough away so that
// I can see the clear horizon, and then I see the trees pop in as I'm walking ... make those
// farther-away things bigger ... so far things are bigger, and we can still have the trees").
//
// Three levels of detail, cross-faded by the distance from the party (not by the chart's edge, which
// jumps when the chart recentres, so nothing pops as the party walks):
//   near:    tree sprites (world.ts drawProps), full strength out to PROP_FULL tiles;
//   middle:  from PROP_FULL to PROP_END the sprites fade out while canopy impostors rise in the ground
//            ray-march in their place (ground3d.ts: a crown dome per laid-out tree, same spot, height
//            and palette), so distant groves are cheap ground pixels, not hundreds of drawImage calls;
//   far:     past the tile chart, the low-res heightfield carries a canopy roof wherever groves grow
//            (skyline.ts SkyCell.grove), out to the horizon.
// Every level stands on all sides of the party, between it and the camera too (Todd 2026-12-13: "no
// trees are ever drawn that are behind me, and after a certain distance, all the colorful trees stop"):
// only a small clearing right round the party is kept free of impostor crowns, and impostors and the
// far canopy wear the trees' own species colours (ground3d.ts), not one olive average per biome.
// A sprite budget (nextReach) pulls the sprite range in over a dense forest so a phone keeps its frame rate.
// Far landmarks (castles, towers, towns on the horizon) get a gentle size boost with distance, a
// fish-eye feel that keeps the destination readable while still shrinking as it gets farther.
// Pure functions shared by the renderer and tests.

const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Party distance (tiles) where tree sprites start to fade into canopy impostors, and where they are gone. */
export const PROP_FULL = 42, PROP_END = 56;
/** Sprite scale (screen px per tile) below which sprites hand over to impostors (too small to read). */
export const PX_FADE_HI = 2.4, PX_FADE_LO = 1.6;

/**
 * How much of a prop sprite is drawn (1 full .. 0 impostor only) at `dist` tiles from the party, where
 * the ground shows `pxPerTile` screen pixels per tile. `reach` (0..1, world.ts sprite budget) pulls the
 * hand-over in when a dense forest would draw too many sprites; the impostors take over the same trees.
 */
export function propFade(dist: number, pxPerTile: number, reach = 1) {
  return Math.min(1 - sstep(PROP_FULL * reach, PROP_END * reach, dist), sstep(PX_FADE_LO, PX_FADE_HI, pxPerTile));
}

/**
 * How calm the land is drawn (0 full detail .. 1), by the camera's screen px per tile at the party. From up high a
 * tree, a rock or a tuft is a pixel or two, and each with its own colour read as confetti (Todd 2026-12-22: "make
 * the terrain easier to look at and cleaner at this altitude"). The walking views (9 px and up) are never calmed;
 * the hilltop (4.5) is partly, bird's-eye (1.7) and higher fully.
 */
export const CALM_HI = 7, CALM_LO = 2;
export const calmAt = (pxPerTile: number) => 1 - sstep(CALM_LO, CALM_HI, pxPerTile);

/** How tall a canopy impostor stands (0 none .. 1 full): the other side of the cross-fade. */
export const canopyWeight = (dist: number, pxPerTile: number, reach = 1) => 1 - propFade(dist, pxPerTile, reach);

/**
 * Party distance (tiles) of the clearing kept free of impostor crowns round the party: a crown dome
 * there would bury the party under a high scout camera. Past it impostors stand on every side,
 * behind the party (between it and the camera) as well as ahead (Todd 2026-12-13: "It looks like no
 * trees are ever drawn that are behind me"; they were cut off at the party's depth).
 */
export const CLEAR_IN = 4, CLEAR_OUT = 12;
/** Impostor strength at a ground point `dist` tiles from the party. */
export const canopyAt = (dist: number, pxPerTile: number, reach = 1) =>
  canopyWeight(dist, pxPerTile, reach) * sstep(CLEAR_IN, CLEAR_OUT, dist);

/**
 * Sprite budget (world.ts drawProps): at most this many prop sprites a frame. Over it the sprite
 * reach shrinks a little each frame (impostors take the far ones), under PROP_BUDGET_LO it grows back.
 */
export const PROP_BUDGET = 650, PROP_BUDGET_LO = 520, REACH_MIN = 0.45;
/** Next frame's sprite reach after drawing `n` sprites at `reach`. */
export function nextReach(reach: number, n: number) {
  if (n > PROP_BUDGET) return Math.max(REACH_MIN, reach * 0.92);
  if (n < PROP_BUDGET_LO) return Math.min(1, reach * 1.03);
  return reach;
}

/** Tree heights per size class (trees.ts TREE_H, art px) in tiles: a hero is ~19 art px, 18 px per tile x1.25. */
const ART_PER_TILE = 18 / 1.25;
const TREE_ART = [30, 36, 66, 100];
/** Crown top height (tiles) of a laid-out tree of size class `size` (0 shrub .. 3 old growth). */
export const crownTop = (size: number) => TREE_ART[Math.max(0, Math.min(3, size))] / ART_PER_TILE;
/**
 * Crown radius (tiles) of a tree of size class `size`: crowns overlap into one roof in a grove. At most
 * CROWN_REACH, so a crown never spills past the 3x3 cells the impostor reads round a point (a crown
 * cut off there would show a straight wall).
 */
export const CROWN_REACH = 1.25;
export const crownRadius = (size: number) => Math.min(CROWN_REACH, 0.55 + 0.32 * crownTop(size));

/**
 * Height (tiles) of a crown dome of top `top` and radius `r` at squared distance `r2` from its trunk:
 * a rounded crown on its trunk, so a grove reads as a lumpy roof of round treetops. It falls to
 * CROWN_FOOT of the top at its rim (then the ground: the crown's side, drawn as a wall of leaves),
 * not to a point: the old needle (top x u^0.6, 4.6 tiles tall on a 1.25-tile radius) drew every
 * distant tree as a thin vertical streak of colour. 0 outside.
 */
export const CROWN_FOOT = 0.45;
export function domeAt(top: number, r: number, r2: number) {
  const u = 1 - r2 / (r * r);
  return u <= 0 ? 0 : top * (CROWN_FOOT + (1 - CROWN_FOOT) * Math.sqrt(u));
}

/** Average canopy height (tiles) of a full grove far away, and how much single crowns stand out of it. */
export const FAR_CANOPY = 3.6, FAR_BUMP = 1.6;
/**
 * Far-field canopy height (tiles) for grove cover `cov` (0..1) and a world-anchored crown value
 * `bump` (0..1): nothing in a clearing, a lumpy treeline in a forest.
 */
export function farCanopy(cov: number, bump: number) {
  const c = sstep(0.08, 0.6, cov);
  return c <= 0 ? 0 : c * (FAR_CANOPY + FAR_BUMP * (bump - 0.5));
}

/**
 * Where the detailed ground ends (camera depth `edge`) the far canopy stands only FAR_RISE_FROM of its
 * height, like the near crowns it takes over from, and grows to full by 3 x `edge`. At full height there
 * it was a wall of leaves that moved back as the party came on (Todd 2026-12-22).
 */
export const FAR_RISE_FROM = 0.3;
export const farRise = (d: number, edge: number) => FAR_RISE_FROM + (1 - FAR_RISE_FROM) * sstep(edge, edge * 3, d);

/** Landmark boost: off up to d0 (where the near-field sprite takes over), up to MAX_BOOST far out. */
export const BOOST_EXP = 0.6, MAX_BOOST = 2.6;
/**
 * Size multiplier for a far landmark at camera depth `d` when its map sprite takes over at depth `d0`.
 * Grows slower than distance (d^0.6), so a landmark still grows on every step toward it.
 */
export function landmarkBoost(d: number, d0: number) {
  if (d <= d0 || d0 <= 0) return 1;
  return Math.min(MAX_BOOST, Math.pow(d / d0, BOOST_EXP));
}

/**
 * Towns and castles (huge landmarks, Todd 2026-12-12: "I want to see them on the horizon. I want them to
 * get bigger and bigger as I approach them"). Real blocks up to the near field's end (`d0`, camera
 * depth); past it the same structure is drawn grown about its centre by this factor, 1 at d0 so the
 * hand-over has no jump, then (d/d0)^0.6 up to STRUCT_MAX_BOOST: its apparent size (boost / d) still
 * grows on every step toward it, and a castle reads on the horizon.
 */
export const STRUCT_MAX_BOOST = 3.2;
export function structBoost(d: number, d0: number) {
  if (d <= d0 || d0 <= 0) return 1;
  return Math.min(STRUCT_MAX_BOOST, Math.pow(d / d0, BOOST_EXP));
}

/**
 * Castles (Todd 2026-12-12: "The castle far away is bigger than the castle up close", "I want the castle
 * to be big, really big, and huge up close"). One world size for a castle: the skyline silhouette
 * (WONDER_HEIGHT.castle 30 x 0.62) and the map sprite up close are drawn at the same height in tiles,
 * so perspective alone sets the size and a near castle towers over the trees and the party.
 */
export const CASTLE_TILES = 30 * 0.62;
/** Height of the castle map sprite (sprites.ts poiSprite: banner top at -52). */
export const CASTLE_ART_H = 52;
/** Extra scale of the near castle sprite over the usual place scale (1.24 x PROP_K, 18 px per tile). */
export const CASTLE_NEAR_K = CASTLE_TILES * 18 / (CASTLE_ART_H * 1.24 * 1.25);
