// Level-gap travel (Todd 2026-12-12: "I'm at level 16-18 but still around the top of the world, still
// in the level one zone, because it takes so long to walk places. Even if monsters run up to me and
// we make contact, I shouldn't have to stop to fight them if they're so far below my level. That way
// travel would happen faster. I like that the world is so huge and I don't want to change that.")
//
// The world stays the size it is. Instead, where the party has far outgrown the lands:
//  1. pass-through: wild monsters far below the party do not stop it. Touching one swats it in
//     passing (it dies at once through the normal kill path: XP at the level-gap falloff, drops,
//     kill counters, quest progress); they do not give chase either. Bosses, guardians, dungeon and
//     castle-interior fights, rares and monsters a kill quest wants are fought as before;
//  2. a faster walk: on foot, out in the open, the walk speeds up with the gap (1x up to
//     SPEED_GAP_START, up to SPEED_MAX at SPEED_GAP_FULL). Vehicles, towns and interiors keep theirs;
//  3. a light nudge: far over the zone's level, now and then, a non-blocking toast says which way
//     the lands that fit the party lie.
//
// Every "gap" here is on the hero-level scale the XP falloff uses (economy.xpGap): the party's
// average hero level minus the foe's level as a hero level (economy.foeLevel), with the encounter
// lift taken off (economy.xpFoeLevel), so a Lv 17 party in the home lands has a gap of ~14.
// Pure and small, so tests/level-gap.test.ts can pin every rule.
import { encounterLevel, foeLevel, partyLevel, partyPower, xpFoeLevel, type Game } from '../economy';
import { dangerForLevel, LEVEL_MAX, planet, regionAt } from './gen';
import { angle, bearingTo, cross, dot, RADIUS, tangent, walk, type V3 } from './sphere';

// ---- 1. pass-through -----------------------------------------------------------------------
/** A wild foe at least this many levels below the party is swatted in passing, never fought. */
export const SWAT_GAP = 5;

export interface SwatFoe {
  /** Party level minus the foe's level (hero scale: levelGapOf). */
  gap: number;
  boss?: boolean;
  /** A lair guardian, or a guarded quest target. */
  guardian?: boolean;
  /** A dungeon / castle-interior fight (or the party is inside one). */
  interior?: boolean;
  /** An active kill quest wants this monster. */
  quest?: boolean;
  /** A rare (its own chase-and-tap moment and bounty). */
  rare?: boolean;
}

/** Whether contact with this foe is a swat in passing (true) or a fight that stops the party (false). */
export function passThrough(f: SwatFoe) {
  if (f.boss || f.guardian || f.interior || f.quest || f.rare) return false;
  return f.gap >= SWAT_GAP;
}

/** The gap between the party and a foe met at encounter level `level` (lift off, hero scale). */
export const levelGapOf = (g: Game, level: number) => partyLevel(g) - foeLevel(xpFoeLevel(g, level));

/** The gap between the party and the lands at danger `land` (the monsters' own level there). */
export const landGapOf = (g: Game, land: number) => partyLevel(g) - foeLevel(Math.max(0, land));

/** Seconds the party waits before the next spawn after a swat (a normal small win waits 2.4 s). */
export const SWAT_NEXT = 1.6;
/**
 * Todd 2026-12-13: "If they're not going to get any experience and it's too easy, then just don't do a fight
 * at all... If they become a nuisance, we got to take care of them." A foe far below the party is walked
 * past ("too easy"); only one that stays on the party this many seconds (it sits in the way, or the party
 * has stopped beside it) is swatted to clear it.
 */
export const NUISANCE_S = 3;

// ---- 2. faster walk ------------------------------------------------------------------------
/** At or under this gap the walk is its normal pace (1x). */
export const SPEED_GAP_START = 6;
/** At or over this gap the walk is at its cap. */
export const SPEED_GAP_FULL = 13;
/** The cap on the walk speed multiplier (the land walk only; vehicles keep their own speeds). */
export const SPEED_MAX = 2.25;
/** Share of the extra speed that goes into the walk cycle's cadence (the rest is longer strides). */
export const STRIDE_CADENCE = 0.5;
/** Response time (seconds) of the live multiplier's easing, so ring borders never jolt the pace. */
export const SPEED_EASE = 1.5;

/** Walk speed multiplier for a party `gap` levels over the lands: 1 to SPEED_MAX, linear, smooth at the ends. */
export function travelSpeed(gap: number) {
  if (!(gap > SPEED_GAP_START)) return 1;
  const t = Math.min(1, (gap - SPEED_GAP_START) / (SPEED_GAP_FULL - SPEED_GAP_START));
  return 1 + (SPEED_MAX - 1) * t;
}

/** Walk-cycle rate for a speed multiplier: some faster steps, some longer strides. */
export const strideRate = (mul: number) => 1 + (Math.max(1, mul) - 1) * STRIDE_CADENCE;

/** One frame of easing the live multiplier `cur` toward `target` (frame-rate independent). */
export function easeSpeed(cur: number, target: number, dt: number) {
  if (!(dt > 0)) return cur;
  const k = 1 - Math.exp(-dt / SPEED_EASE);
  const v = cur + (target - cur) * k;
  return Math.abs(v - target) < 1e-3 ? target : v;
}

/** The walk multiplier for this party in lands of danger `land`. */
export const travelSpeedAt = (g: Game, land: number) => travelSpeed(landGapOf(g, land));

// ---- 3. the nudge onward ------------------------------------------------------------------
/** The hint shows only when the party is at least this far over the lands' level. */
export const HINT_GAP = 8;
/** ...at most once per this long (ms, wall clock, persisted in the save)... */
export const HINT_COOLDOWN_MS = 10 * 60_000;
/** ...and once per zone (region) entry. The lands that "fit" are where the gap is at most this. */
export const FIT_GAP = 3;

export interface HintState { gapHintAt?: number; gapHintZone?: number }

/** Whether the nudge may show now: far enough over, a zone not hinted in yet, and off cooldown. */
export function hintDue(gap: number, zone: number, now: number, s: HintState) {
  if (!(gap >= HINT_GAP)) return false;
  if (s.gapHintZone === zone) return false;
  return s.gapHintAt === undefined || now - s.gapHintAt >= HINT_COOLDOWN_MS || now < s.gapHintAt;
}

/** The nearest ring level (map "Lv N") whose monsters fit a party at hero level `lv`, or null if none outward of `fromRing`. */
export function fitRing(lv: number, fromRing: number) {
  for (let r = Math.max(1, Math.ceil(fromRing)); r <= LEVEL_MAX; r++) {
    if (lv - foeLevel(dangerForLevel(r)) <= FIT_GAP) return r;
  }
  return null;
}

const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Eight-way compass word for the tangent direction `t` at p (north = the planet's +z pole). */
export function compassOf(p: V3, t: V3) {
  const north = tangent(p, [0, 0, 1]), east = cross(north, p);
  const a = Math.atan2(dot(t, east), dot(t, north));
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}

export interface ZoneHint { title: string; detail: string; dir: string; zone: string; level: number; tiles: number }

/**
 * Where to head: monster level climbs with the distance from home (gen.ringLevel), so the nearest
 * lands that fit lie straight outward, away from home. The zone named is the region at the first
 * point of that ring along the way. Null when no ring fits (or the party is already at the right one).
 */
export function zoneHint(seed: number, p: V3, heading: V3, lv: number): ZoneHint | null {
  const pl = planet(seed);
  const theta = angle(p, pl.spawn), here = 1 + (LEVEL_MAX - 1) * theta / Math.PI;
  const ring = fitRing(lv, Math.floor(here) + 1);
  if (ring === null) return null;
  const to = (ring - 1) / (LEVEL_MAX - 1) * Math.PI;
  const tiles = Math.max(0, (to - theta) * RADIUS);
  if (tiles < 1) return null;
  // Outward: away from home (at home itself any way is outward: keep the heading).
  const out = theta < 1e-6 ? tangent(p, heading) : bearingTo(p, pl.spawn).map(x => -x) as V3;
  // The first land region along the way inside that ring (a sea region only if the ring is all sea there).
  const width = Math.PI / (LEVEL_MAX - 1) * RADIUS;
  let zone: string | undefined;
  for (let k = 0; k < 6; k++) {
    const r = pl.regions[regionAt(seed, walk(p, out, tiles + width * (0.05 + 0.18 * k)).p)];
    if (!r) continue;
    zone ??= r.name;
    if (!r.sea) { zone = r.name; break; }
  }
  if (!zone) return null;
  const dir = compassOf(p, out);
  return {
    title: 'Your party has outgrown this area',
    detail: `Head ${dir} to ${zone} (Lv ${ring}).`,
    dir, zone, level: ring, tiles,
  };
}

/** The hint for this party at p, or null (convenience for world.ts). */
export function zoneHintFor(g: Game, p: V3, heading: V3) {
  return zoneHint(g.seed, p, heading, partyLevel(g));
}

/** The encounter level a party meets in lands of danger `land` (re-exported for tests). */
export const encounterAt = (g: Game, land: number) => encounterLevel(land, partyPower(g));
