// Enemy groups: how many monsters an encounter has, and where each one stands on screen.
//
// An encounter is 1-6 monsters. Size grows with the region and with progress through it
// (the guardian gate), so the first fights of the game are single monsters and region 0
// stays at 1-3 while the far regions field 3-6. A Great (size 2) monster or a guardian
// leads its group and takes the front-centre spot.
//
// Layout: a lone foe keeps the classic arc (heroes in a half-circle around it). A group of
// two or more stands in up to two rows on the enemy side, and the heroes drop back into a
// low line at the bottom of the battle stage, so their heads and gear sit below every foe.
// Each slot is chosen in SCREEN space (canvas px) from the measured sprite extents plus the
// HP bar, so no two foes ever overlap or hide each other, then mapped back to the ground
// (projection.groundAt). Foes in a group draw at a fixed 1x scale, like heroes draw at
// HERO_SCALE, so the back row stays as readable as the front.
//
// Big World: these are canvas px on world.ts's flat battle stage (projection.ts STAGE, a
// linear map, floor band y 120-262), not fix-gold-hud's little-planet camera. Re-derived:
// - EXTENT: the same art.monster() sprites at 1x (sea monsters with their own art never join
//   a group, see world.ts rollGroup), so fix-gold-hud's measured extents hold;
// - ROW_Y: front feet 182, back feet 152 (back-row tops at ~118, just under the stage rim);
// - HERO_LINE_PX: feet 242-246, 4 px lower than fix-gold-hud's, because a class-changed hero
//   is ADULT_LIFT (3) px taller: 37 local px x HERO_SCALE 1.5 = 56 px, so every hero's head,
//   headgear and resting weapon stays below the front row's feet (tests/groups.test.ts).
//
// Pure (no DOM): tests import it to check every composition is overlap-free.
import { groundAt } from './projection';

export const MAX_GROUP = 6;

/**
 * Monsters in a normal encounter. `progress` is the guardian gate (kills / KILLS_FOR_BOSS),
 * `early` is true for the very first fights of a new game (always a single monster).
 */
export function groupSize(region: number, progress: number, roll: number, early: boolean) {
  if (early) return 1;
  const lo = 1 + (region >= 4 ? 1 : 0) + (region >= 8 ? 1 : 0);
  const hi = Math.min(MAX_GROUP, 2 + Math.ceil(region / 2) + (progress >= 0.5 ? 1 : 0));
  // Triangular: middling groups most often, the biggest and smallest less so.
  const u = ((roll % 997) / 997 + ((roll >>> 11) % 991) / 991) / 2;
  return Math.min(hi, lo + Math.floor(u * (hi - lo + 1)));
}

/** Escorts a guardian brings: none early on, one from region 3, two from region 6. */
export function guardianAdds(region: number) {
  return region >= 6 ? 2 : region >= 3 ? 1 : 0;
}

/**
 * Monsters in an ordinary dungeon fight (Todd 2027-01-02: "I only always fight one monster at a time"): a mix of
 * loners and groups. Groups come oftener and bigger with the dungeon's `level` and with every floor down (`depth`,
 * 0 at the entrance). A new party's dungeons (under level 1) keep to loners: those are close fights already.
 * tools/dungeon-sim.ts measures whole runs with and without them.
 */
export const dungeonGroupChance = (level: number, depth: number) => level < 1 ? 0 : Math.min(0.8, 0.1 + 0.15 * (level - 1) + 0.1 * depth);
export const dungeonGroupMax = (level: number, depth: number) => level < 2 ? 2 : Math.min(MAX_GROUP, 2 + Math.floor(level / 2.5) + Math.floor(depth / 2));
export function dungeonGroupSize(level: number, depth: number, roll: number, early: boolean) {
  if (early || (roll >>> 3) % 1000 >= dungeonGroupChance(level, depth) * 1000) return 1;
  const hi = dungeonGroupMax(level, depth);
  // Triangular, as groupSize: middling groups most often.
  const u = ((roll % 997) / 997 + ((roll >>> 11) % 991) / 991) / 2;
  return Math.min(hi, 2 + Math.floor(u * (hi - 1)));
}

/** Monsters at a dungeon captain's side: none in the first lands, then one, two in the far lands. */
export const captainAdds = (level: number) => level >= 5 ? 2 : level >= 2 ? 1 : 0;

/**
 * Who is in a fight, by kind, in order of first appearance: "Rattlebones ×2 · Star Jelly ×2".
 * Four kinds or more: the first two, then "N more", so the label stays short.
 */
export function countByKind(names: readonly string[]) {
  const by = new Map<string, number>();
  for (const n of names) by.set(n, (by.get(n) ?? 0) + 1);
  const kinds = [...by], shown = kinds.length > 3 ? 2 : 3;
  const more = kinds.slice(shown).reduce((a, [, n]) => a + n, 0);
  return [...kinds.slice(0, shown).map(([k, n]) => n > 1 ? `${k} ×${n}` : k), ...(more ? [`${more} more`] : [])].join(' · ');
}

// ---- layout -------------------------------------------------------------------------------
/** Sprite extents (canvas px at 1x, from the feet) per monster size, measured over every archetype and frame, plus the HP bar. */
export const EXTENT: Record<number, { half: number; top: number }> = {
  1: { half: 16, top: 26 },
  2: { half: 21, top: 37 },
  3: { half: 30, top: 52 },
};
/**
 * Treants are trees, so they tower over other monsters of their size (Todd 2026-12-23): how much
 * bigger than its size class a look is drawn, about its feet. Everything that measures a foe (HP bar,
 * shadow, tap box, map body, group layout) multiplies by this.
 */
const TREANT = 10, TREE_BULK: Record<number, number> = { 1: 1.7, 2: 1.55, 3: 1.25 };
export interface Bulky { archetype?: number; size: number; body?: string; special?: string; sapling?: boolean }
export function bulkOf(l: Bulky) {
  return l.archetype === TREANT && !l.body && !l.special && !l.sapling ? TREE_BULK[l.size] ?? 1 : 1;
}
/** HP bar height over a group member (it sits right above the sprite). */
export const BAR = 4;
/** Feet line (canvas y) of the front and back rows, and the heroes' feet in a group fight. */
export const ROW_Y = [182, 152] as const;
const LINE_PX: [number, number][] = [[36, 242], [70, 246], [110, 246], [144, 242]];
const GAP = 2;

export interface Slot { side: number; fwd: number; row: number; sx: number; sy: number }
export interface Box { x0: number; x1: number; y0: number; y1: number }

/** Screen box of a monster of `size` whose feet are at (sx, sy), HP bar included. */
export function boxOf(size: number, sx: number, sy: number, bulk = 1): Box {
  const e = EXTENT[size] ?? EXTENT[1];
  return { x0: sx - e.half * bulk, x1: sx + e.half * bulk, y0: sy - (e.top + BAR) * bulk, y1: sy };
}
const hit = (a: Box, b: Box) => a.x0 < b.x1 + GAP && b.x0 < a.x1 + GAP && a.y0 < b.y1 && b.y0 < a.y1;

// Candidate spots (canvas x) per row, in order of preference.
const FRONT = [90, 48, 132, 40, 140];
const FRONT_TWO = [68, 114];
/** Back-row spots by group size: one centred, two either side of centre, three across. */
const BACK: Record<number, number[]> = {
  4: [90, 50, 130, 30, 150],
  5: [70, 110, 50, 130, 90, 30, 150],
  6: [50, 90, 130, 30, 150, 70, 110],
};
const BACK_ANY = [90, 70, 110, 50, 130, 30, 150];

const memo = new Map<string, Slot[]>();
/**
 * Party-relative ground spots for a group whose members have these sizes (the first is the
 * leader). Greedy: each member takes the first candidate spot (front row first) whose screen
 * box clears every box already placed. Null if the group can't be laid out (never happens
 * for the compositions the game rolls; tests check them all).
 */
export function groupSlots(sizes: readonly number[]): Slot[] | null {
  const key = sizes.join(',');
  const known = memo.get(key);
  if (known) return known;
  const placed: Box[] = [];
  const out: Slot[] = [];
  const front = sizes.length === 2 && sizes[0] !== 3 ? FRONT_TWO : FRONT;
  const back = BACK[sizes.length] ?? BACK_ANY;
  for (const size of sizes) {
    let done = false;
    for (let row = 0; row < 2 && !done; row++) {
      for (const sx of row ? back : front) {
        const b = boxOf(size, sx, ROW_Y[row]);
        if (placed.some(p => hit(p, b))) continue;
        placed.push(b);
        const gp = groundAt(sx, ROW_Y[row]);
        out.push({ side: gp.side, fwd: gp.fwd, row, sx, sy: ROW_Y[row] });
        done = true;
        break;
      }
    }
    if (!done) return null;
  }
  memo.set(key, out);
  return out;
}

/** Right edge (canvas x) for back-row treants: their crowns reach up beside the HUD's tool rail. */
export const RAIL_X = 156;
/** Centres of full-grown treants standing side by side: spread out, out at the edges, or packed to the left. */
function treeRows(halves: number[], width: number): number[][] {
  const free = width - 2 * halves.reduce((a, h) => a + h, 0), n = halves.length;
  const row = (x: number, gap: number) => halves.map(h => { const c = x + h; x = c + h + gap; return c; });
  return [row(free / (n + 1), free / (n + 1)), ...(n > 1 ? [row(0, free / (n - 1))] : []), row(0, GAP)];
}

/**
 * groupSlots for a group with full-grown treants (bulk > 1): they stand side by side in the back row,
 * where their crowns rise behind nobody, and the others fill the spots left as usual (all in front
 * when everyone is a treant). Null if that many don't fit.
 */
export function treeSlots(sizes: readonly number[], bulks: readonly number[]): Slot[] | null {
  const trees = sizes.map((_, i) => i).filter(i => bulks[i] > 1), rest = sizes.map((_, i) => i).filter(i => bulks[i] === 1);
  const halves = trees.map(i => EXTENT[sizes[i]].half * bulks[i]), treeRow = rest.length ? 1 : 0, width = treeRow ? RAIL_X : 180;
  if (2 * halves.reduce((a, h) => a + h, 0) + GAP * (trees.length - 1) > width) return null;
  layout: for (const xs of treeRows(halves, width)) {
    const out: Slot[] = [], placed: Box[] = [];
    const put = (i: number, sx: number, row: number) => {
      const b = boxOf(sizes[i], sx, ROW_Y[row], bulks[i]);
      if (bulks[i] === 1 && placed.some(p => hit(p, b))) return false;
      placed.push(b);
      out[i] = { ...groundAt(sx, ROW_Y[row]), row, sx, sy: ROW_Y[row] };
      return true;
    };
    trees.forEach((i, n) => put(i, xs[n], treeRow));
    for (const i of rest) if (!FRONT.some(x => put(i, x, 0)) && !BACK_ANY.some(x => put(i, x, 1))) continue layout;
    return out;
  }
  return null;
}

/** Spots for a group's members; treants there is no room for (from the last) stay saplings, at the ordinary size. */
export function layoutGroup(members: { look: Bulky }[]): Slot[] | null {
  const sizes = members.map(m => m.look.size);
  for (;;) {
    const bulks = members.map(m => bulkOf(m.look)), last = bulks.map(b => b > 1).lastIndexOf(true);
    if (last < 0) return groupSlots(sizes);
    const slots = treeSlots(sizes, bulks);
    if (slots) return slots;
    members[last].look = { ...members[last].look, sapling: true };
  }
}

/** Hero spots (party-relative side, fwd) in a group fight: a low line below the foes. */
export const HERO_LINE = LINE_PX.map(([x, y]) => groundAt(x, y));
/** Hero screen feet in a group fight (for tests). */
/** Tallest hero on screen (px): a class-changed hero, 37 local px at HERO_SCALE 1.5. */
export const HERO_PX = 56;
export const HERO_LINE_PX = LINE_PX;
