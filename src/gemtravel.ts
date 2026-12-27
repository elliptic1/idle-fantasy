// Gem travel (Todd, 2026-12-11): on the World Map's place card, a second button right next to "Walk there"
// takes the party there at once for Purple Gems (pixel bolt, "12", gem icon: "⚡ 12 💎"). It is a jump, not a walk: no
// fights, no loot, no XP on the way (Hurry is the one that pays the skipped time, gems.ts hurryGems).
//
// Rules (the same ones the airship keeps, airship.ts, so gems never buy what the airship may not do):
//   landing    the party lands about 30 s of walking outside the place (offline.ts approachTiles), so you
//              see it as you walk up (Todd 2026-12-27), and walks in, so arriving is exactly what walking would do (town / dungeon arrival,
//              quest steps, healers).
//   walk-only  a dungeon, cave, tower, ruin, volcano or lair approach (WALK_IN), the Starforge's last
//              stretch (STORY_WALK) and storm no-fly zones: the party lands at the nearest allowed point
//              on the way there (outside the zone, on the side it comes from) and walks the rest. Only
//              the distance actually skipped is charged.
//   rough      never lands on water, mountain or wall tiles: it backs off along the way to firm ground.
//   the sea    no crossing the open sea before the party has a ship (or the airship): the main quest
//              gates the sea, gems do not skip it.
//   lava       never onto the Starforge's isle from outside the Molten Sea (ember-isle.ts): it lands
//              outside the lava (only the airship crosses).
// Pure: no DOM. World.gemTravel does the jump; main.ts the card, the gem check and the save.
import { stormAt, walkOnlyZones, type Keepout } from './bigworld/airship';
import { crossesWater } from './bigworld/atlas';
import { onForgeIsle, isleCentre, MOAT_NAME, MOAT_OUT } from './bigworld/ember-isle';
import { BLOCKED, terrain, WATER } from './bigworld/gen';
import { angle, RADIUS, tangent, turn, walk, type V3 } from './bigworld/sphere';
import { APPROACH_TILES } from './bigworld/offline';
import { etaSeconds } from './bigworld/travel';
import { crossesOcean, type Vehicles } from './bigworld/water';
import { gemCount, spendGems } from './gems';

/**
 * Price: gems = clamp(round(base + k * sqrt(walk hours skipped)), min, max).
 * Next to the existing prices: a warp to a visited town is 3/6/10/15 by days saved (gems.ts WARP_TIERS);
 * gem travel also reaches places not yet visited, so it costs more than a warp of the same length, and
 * far less than Hurry (12 gems an hour .. 300, which also pays the skipped time's XP and gold).
 *   10 min 3 · 1 h 5 · 6 h 8 · 1 day 14 · 3 days 23 · 8 days 37 · 2+ weeks 50 (cap).
 */
export const GEM_TRAVEL = {
  min: 3, base: 2, k: 2.5, max: 50,
  /** Closer than this (tiles) there is nothing worth skipping: just walk. */
  minTiles: 20,
  /** Give up looking for firm ground (backing off along the way) after this many tiles. */
  roughMax: 600,
} as const;

/** Gems to skip `secs` of walking (monotonic, GEM_TRAVEL.min..max). */
export function gemTravelGems(secs: number) {
  const h = Number.isFinite(secs) ? Math.max(0, secs) / 3600 : 0;
  return Math.max(GEM_TRAVEL.min, Math.min(GEM_TRAVEL.max, Math.round(GEM_TRAVEL.base + GEM_TRAVEL.k * Math.sqrt(h))));
}

/** Tiles past the usual landing that are searched all round the place. */
const ROUND = 45;

export interface GemTravelPlan {
  ok: true;
  /** Where the party lands, and how far it then walks to the place (tiles). */
  land: V3; walkIn: number;
  /** Tiles and walking seconds skipped (from the party to the landing), and the price for them. */
  skipped: number; secs: number; gems: number;
  /** Why the landing is further out than usual (a walk-only approach, a storm), for the card. */
  note?: string;
}
export type GemTravelCheck = GemTravelPlan | { ok: false; reason: string; /** Right ahead: nothing to offer. */ near?: true };

export interface GemTravelOpts {
  /** Land this many tiles short of the place's centre, facing it (default: APPROACH_TILES, a place without walls). */
  arrive?: number;
  vehicles?: Vehicles;
  /** Walk-only zones (default: airship.ts walkOnlyZones). */
  zones?: Keepout[];
  /** Firm ground to land on (default: the full terrain, not water and not blocked). */
  firm?: (p: V3) => boolean;
  /** Storm over p (default: airship.ts stormAt). */
  storm?: (p: V3) => { c: V3; r: number; name: string } | null;
  /** Skip the open-sea check (tests). */
  sea?: boolean;
}

/**
 * Where gem travel from `from` to the place `to` lands, what it skips and what it costs; or why it
 * cannot go. Searches back along the way in from the place: just outside it, then past any walk-only
 * zone or storm the point falls in, then on to firm ground.
 */
export function planGemTravel(seed: number, from: V3, to: V3, name: string, o: GemTravelOpts = {}): GemTravelCheck {
  const total = angle(from, to) * RADIUS;
  const arrive = o.arrive ?? APPROACH_TILES;
  if (!(total >= arrive + GEM_TRAVEL.minTiles)) return { ok: false, near: true, reason: `${name} is just ahead: walk there.` };
  if (o.sea !== false && !(o.vehicles?.ship || o.vehicles?.airship) && crossesWater(seed, from, to)) {
    return { ok: false, reason: `${name} lies across the sea: the party needs a ship first (main quest).` };
  }
  const zones = (o.zones ?? walkOnlyZones(seed)).filter(z => angle(z.p, to) * RADIUS < total + z.r + 10);
  // The Molten Sea (ember-isle.ts): gems never carry the party onto the Starforge's isle from outside
  // it (only the airship crosses); it lands outside the lava and walks (or flies) on from there.
  const isle = isleCentre(seed);
  if (isle && !onForgeIsle(seed, from) && angle(isle, to) * RADIUS < total + MOAT_OUT + 10) zones.push({ p: isle, r: MOAT_OUT + 8, why: `${MOAT_NAME} rings the Starforge's isle: only the airship crosses it` });
  const firm = o.firm ?? ((p: V3) => { const t = terrain(seed, p); return !BLOCKED[t] && !WATER[t]; });
  const storm = o.storm ?? ((p: V3) => stormAt(seed, p));
  const back = tangent(to, [from[0] - to[0], from[1] - to[1], from[2] - to[2]]);
  const clear = (p: V3) => firm(p) && !zones.some(k => angle(k.p, p) * RADIUS < k.r) && !storm(p);
  /** Water or rock there: the same way out from the place on another side, with no sea between. */
  const round = (r: number): V3 | null => {
    for (let k = 1; k < 24; k++) {
      const p = walk(to, turn(to, back, Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI / 12), r).p;
      if (clear(p) && !(o.sea !== false && crossesOcean(seed, p, to, 4))) return p;
    }
    return null;
  };
  const plan = (p: V3): GemTravelPlan => {
    const skipped = angle(from, p) * RADIUS, secs = etaSeconds(seed, from, p, 12);
    return { ok: true, land: p, walkIn: angle(p, to) * RADIUS, skipped, secs, gems: gemTravelGems(secs), ...(note ? { note } : {}) };
  };
  // Firm ground at the usual landing first (this side, then round the place), right by the place, then outward.
  let s = arrive, note: string | undefined, rough = 0, zoned = false;
  for (let guard = 0; guard < 400; guard++) {
    if (s > total - GEM_TRAVEL.minTiles) {
      return { ok: false, reason: note ? `Not by gems from here: ${note}. Walk there.` : `No firm ground to land on near ${name}. Walk there.` };
    }
    const p = walk(to, back, s).p;
    const z = zones.find(k => angle(k.p, p) * RADIUS < k.r);
    if (z) { note = z.why; s += Math.max(4, z.r - angle(z.p, p) * RADIUS + 4); zoned = true; continue; }
    const st = storm(p);
    if (st) { note = `${st.name} rages there`; s += Math.max(4, st.r - angle(st.c, p) * RADIUS + 4); zoned = true; continue; }
    const near = !zoned && s <= arrive + ROUND;
    if (!firm(p) || (near && o.sea !== false && crossesOcean(seed, p, to, 4))) {
      const q = near ? round(s) : null;
      if (q) return plan(q);
      if (!zoned && s <= arrive + ROUND && s + 4 > arrive + ROUND) for (const r of [6, 3, 0]) { const c = walk(to, back, r).p; if (clear(c)) return plan(c); }
      rough += 4; s += 4;
      if (rough > GEM_TRAVEL.roughMax) return { ok: false, reason: `No firm ground to land on near ${name}. Walk there.` };
      continue;
    }
    return plan(p);
  }
  return { ok: false, reason: `No firm ground to land on near ${name}. Walk there.` };
}

/** What the party is doing that stops gem travel (null: free to go). Mirrors World.warpBlocker. */
export interface GemTravelState { battle: boolean; defeat: boolean; travel: boolean; inside?: string | null; vscene?: boolean }
export function gemTravelBlocker(s: GemTravelState): string | null {
  if (s.battle) return 'Not during a battle. Finish the fight first.';
  if (s.defeat) return 'The party has fallen: let it regroup first.';
  if (s.travel) return 'Already travelling. Hold on a moment.';
  if (s.inside) return `Leave ${s.inside} first: gem travel starts from the overworld.`;
  if (s.vscene) return 'Not now: the party is busy. Try again in a moment.';
  return null;
}

/** Purple Gems still needed (0: affordable). */
export const gemTravelShort = (have: number, gems: number) => Math.max(0, gems - Math.max(0, have));

export type GemTravelPay = { ok: true; gems: number; left: number } | { ok: false; reason: string; short: number };
/** Take exactly the plan's gems, or nothing (never below zero). */
export function payGemTravel(g: { gems?: { n: number } }, plan: Pick<GemTravelPlan, 'gems'>): GemTravelPay {
  const cost = Math.max(0, Math.floor(plan.gems));
  const short = gemTravelShort(gemCount(g), cost);
  if (short || !spendGems(g, cost, 'gem_travel')) return { ok: false, reason: `It costs ${cost} Purple Gems. You have ${gemCount(g)}.`, short: short || cost };
  return { ok: true, gems: cost, left: gemCount(g) };
}

/** The button's text: the price ("12"); the button draws the pixel bolt before it and the gem after it (⚡ 12 💎). */
export const gemTravelLabel = (gems: number) => `${gems}`;
/** The button's aria-label / hint. */
export const gemTravelHint = (name: string, gems: number) => `Travel to ${name} at once for ${gems} Purple Gems`;
