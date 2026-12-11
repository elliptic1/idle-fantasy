// Opened chests stay put (Todd, 2026-12-10: "I don't want treasure chests to disappear after you
// open them and take the stuff. They should just be sitting there open and empty."). An overworld
// chest is spawned on the fly and was never saved; once opened, its spot and tier are now kept in
// the save (g.openChests) and the world draws it open and empty there (no glint, no marker, no tap
// ring), forever after, across reloads. It is never a detour target and can't be opened again: it
// is not `World.treasure` any more, just scenery. Dungeon and town chests already kept their opened
// state per floor (progress bits) and are drawn open from those.
// Pure: no DOM, no World (world.ts draws and records).
import { angle, RADIUS, type V3 } from './sphere';

export interface OpenChest { p: V3; tier: number }

/** Kept chests (oldest dropped first): plenty for a trail behind the party, tiny in the save. */
export const OPEN_CHEST_MAX = 64;
/** A new chest never spawns on top of an opened one (a tile and a half, in radians). */
export const OPEN_CHEST_CLEAR = 1.5 / RADIUS;

type Holder = { openChests?: OpenChest[] };

/** Remember a chest opened at `p` (an empty, open chest stays there). */
export function recordOpenChest(g: Holder, p: V3, tier: number) {
  const list = (g.openChests ??= []);
  list.push({ p: [p[0], p[1], p[2]], tier: Math.max(1, Math.min(8, Math.floor(tier) || 1)) });
  if (list.length > OPEN_CHEST_MAX) list.splice(0, list.length - OPEN_CHEST_MAX);
}

/** True when an opened chest already sits within `r` of `p` (spawn a new one elsewhere). */
export function openChestNear(g: Holder, p: V3, r = OPEN_CHEST_CLEAR) {
  return (g.openChests ?? []).some(c => angle(c.p, p) < r);
}

/** The opened chests to draw open and empty (minus the one a reveal is drawing right now). */
export function openChestsShown(g: Holder, opening: V3 | null | undefined): OpenChest[] {
  const list = g.openChests ?? [];
  return opening ? list.filter(c => angle(c.p, opening) >= 1e-9) : list;
}

/**
 * Load repair. Saves from before this change have no list: they start with none. Overworld chests
 * were never tracked one by one (each was spawned ahead of the party and forgotten once opened),
 * so there is nothing to restore; dungeon chests were tracked and already show open.
 */
export function sanitizeOpenChests(v: unknown): OpenChest[] {
  if (!Array.isArray(v)) return [];
  const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  return v.filter(c => c && Array.isArray(c.p) && c.p.length === 3 && c.p.every(ok) && ok(c.tier))
    .slice(-OPEN_CHEST_MAX)
    .map(c => ({ p: [c.p[0], c.p[1], c.p[2]] as V3, tier: Math.max(1, Math.min(8, Math.floor(c.tier))) }));
}
