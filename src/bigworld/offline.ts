// The frontier simulation (design §4.5, §6): offline time and time skips run the same rules as live
// play. The party walks in encounter cycles (walk -> fight at the local encounter level -> regen,
// resting when low), crossing water by boat and bending around mountains. Fights hurt; a wipe sends
// the party back to a camp, and repeated wipes without new power switch on farm mode. Without
// spending, party power never rises, so idling stalls at the frontier.
import { biomeAt, BLOCKED, CHUNK, danger, dangerAt, elevation, mountainTrailAt, nearestLand, partyTile, planet, structureAt, structsOfChunk, terrain, Tile, WATER, type Poi, type PoiKind } from './gen';
import { hasStructure } from './structures';
import { FORGE_WALLS } from './starforge3d';
import { STARFORGE_ID } from './places';
import { LongRoute } from './route';
import { AIR_SPEED, allowed, crossesOcean, flyToward, has, oceanAt, waterKindAt, WaterKind } from './water';
import { crossesMoat, isleDistance, ISLE_R, MOAT_NAME, MOAT_OUT, MOAT_W, onForgeIsle } from './ember-isle';
import { AT_SHIP, bestLanding, flightPath, landingBy, parkNear, planTrip, type Trip } from './airship';
import { refloatVoyage } from './pilot';
import { heardOfPorts, AT_DOCK, berth, dockedAt, freeSail, harbourAt, harbourOf, nextSeaTry, planSea, routeTiles, sailOn, seaOpts, settleShip, voyageOf, type SeaPlan, type SeaTries } from './ports';
import { isUnknownName } from './known-names';
import { pickRumour, placeById, placesOf } from './places';
import { CAMP_DETOUR, campsBeside, campsOf, unlockCamp, wakeCamp } from './camps';
import { interiorProgress } from './explore';
import { ihash } from './noise';
import { IDLE_PACE, paceAt, roadPace, SEA_SPEED } from './travel';
import { RING_SLACK } from './pacing';
import { Explorer, type WorldSave } from './explore';
import { Chart } from './stream';
import { advanceExplore, EXPLORE_FINE_TILES, EXPLORE_GO, exploreDone, type ExploreEnv } from './exploremode';
import { nextDest } from './side-trip';
import { offlineEncounter } from './engage';
import { DUE_CAP } from './area-map';
import { caveOfChunk, doneText, HALL_SECS, hallFor } from './landmark-interior';
import { ARRIVAL_SECS, arrivalSeen, markArrival } from './arrival';
import { SPEED } from './seek';
import { angle, bearingTo, cross, dot, norm, RADIUS, tangent, tileOf, turn, walk, type V3 } from './sphere';
import {
  BIG_CHANCE, encounterLevel, fightDamage, fightSeconds, partyLevel, partyPower, rates, retreatLevel, TRAVEL, type Game,
} from '../economy';
import { landGapOf, SWAT_GAP, travelSpeed } from './level-gap';
// KO and healing (2026-12-11, FF rules): the same rules as live play (vitals.ts).
import { badlyHurt, campRest, church, fieldCare, isHealer, needsRest, koCount, livingHp, livingOf, needsCare, newCareClock, restoreParty, SPRING_COOLDOWN, syncPool, takeHits, vitalsOf, wipePenalty, type CareEvent } from '../vitals';
import { campById } from './camps';
import { castleOf } from './gen';
import { springDry, useSpring } from './springs';

/** Tiles walked tile by tile (fights, mountains, the autopilot's steering) before the coarse walk takes over. */
export const OFFLINE_MAX_TILES = 600;
/** Coarse walk (world rev 7, design §11.6): sim-time per step, and how far ahead it looks for danger. */
const COARSE_DT = 1800;
const LOOK = 3000;
/** Walking up to the Molten Sea (ember-isle.ts) toward a destination across it: it stops this close to the lava. */
const SHORE_LOOK = 60;
/** Trail points (drawn on the Map) every this many tiles, at most TRAIL_CAP kept. */
export const TRAIL_EVERY = 2000;
export const TRAIL_CAP = 400;
const FIGHT_LIMIT = 30;
/** A destination walk goes on only where a fight costs less than this share of the party's HP. */
const WIN_MARGIN = 0.85;

const PASSIVE = new Set(['town', 'port', 'landmark', 'island', 'marvel', 'spring']);
/** Interiors left as they are when the app closes (towns, castles, shrines: back outside on the next start). */
const INSIDE_PASSIVE = new Set(['town', 'port', 'castle', 'shrine', 'landmark']);
/** Places claimed by what the party does inside (world.ts CLAIM_INSIDE), about how long that takes, and what is said of it. */
const ENTERED = new Set(['castle', 'dungeon', 'ruins', 'tower', 'cave', 'volcano', 'wonder', 'wreck']), VISIT_SECS = 60;
const visited = (seed: number, q: { kind: string; name: string; region: number }) =>
  q.kind === 'castle' && !castleOf(seed, q.region)?.ruined ? `Went inside ${q.name}: an audience with its ruler.` : `Went inside ${q.name}: explored its first rooms.`;
export const FARM_WINDOW = 45 * 60_000;
export const FARM_RADIUS = 300;

// ---- wipes, camps and farm mode (shared with live play) ----------------------------------

/** Record a wipe at party power `power`; a second wipe within 45 min switches on farm mode. */
export function recordWipe(w: WorldSave, power: number, now: number) {
  const last = w.wipes?.at(-1);
  if (last !== undefined && now - last < FARM_WINDOW && now >= last) w.farm = true;
  w.wipes = [...(w.wipes ?? []), now].slice(-6);
  w.farmPower = power;
}

/** After this long without a wipe, farm mode lapses and the party tries the frontier again. */
export const FARM_RETRY = 3 * 3600_000;

/**
 * Farm mode lasts until spending lifts party power more than 0.1 above its level at the last wipe,
 * or until FARM_RETRY has passed since that wipe (so a capped party is never stuck farming forever).
 */
export function farming(w: WorldSave, power: number, now = Date.now()) {
  const last = w.wipes?.at(-1) ?? 0;
  if (w.farm && (power > (w.farmPower ?? 0) + 0.1 || now - last > FARM_RETRY)) w.farm = false;
  return !!w.farm;
}

/** Autopilot danger limit: push to the frontier normally, stay well inside it when farming. */
export const dangerLimit = (power: number, farm: boolean) => farm ? power - 0.2 : power + 0.6;

/**
 * Where a wiped party regroups (camps.ts wakeCamp), shared with live play: the nearest camp when it fell in
 * lands within its reach; beaten three times within FARM_WINDOW, the nearest one in lands it can farm (dangerLimit). Out of its depth
 * it falls back about two zones (economy.retreatLevel, design-research 01). `level` is the encounter level
 * the party fell at (defaults to its power). The party faces back the way it was going.
 */
export function respawnPoint(seed: number, w: WorldSave, power: number, from: V3, level = power, now = Date.now()): { p: V3; f: V3; name: string; id: string; shown: number } {
  // The third time within FARM_WINDOW (the second already keeps it training beside its camp: farm mode).
  const last = w.wipes?.at(-2), again = last !== undefined && now >= last && now - last < FARM_WINDOW;
  const land = danger(seed, from, planet(seed).spawn);
  const limit = land > dangerLimit(power, false) ? retreatLevel(power, level) : land > dangerLimit(power, again) ? dangerLimit(power, true) : Infinity;
  const c = wakeCamp(seed, w, from, limit);
  const f = angle(c.p, from) * RADIUS > 1 ? bearingTo(c.p, from) : tangent(c.p, w.f);
  return { p: c.p, f, name: c.name, id: c.id, shown: c.shown };
}

// ---- the simulation -------------------------------------------------------------------------

export interface WalkResult {
  walked: number; found: string[]; cells: number;
  /** Party wipes during the run, and the encounter level the party ended up fighting at. */
  wipes: number; level: number; farm: boolean;
  /** Danger of the lands where the walk ended (before the power lift): economy Game.land. */
  land?: number;
  /** "Walk there": the destination reached during the run, or why the party stopped short of it. */
  arrived?: string; halted?: string;
  /** Seconds elapsed before the party paused for the live approach. */
  approachAfter?: number;
  /** The vehicle the walk was stopped for (the sea without a ship, the Molten Sea): its quest comes on the next open. */
  blocked?: 'ship' | 'airship';
  /** Chained stops reached on the way (main story "walk on to …"). */
  passed?: string[];
  /** Where the party got stuck (a nearby known place), if it did. */
  stuck?: string;
  /** [t399u] Groups passed up as no test, groups kept clear of or outrun, and ambushes suffered. */
  skipped?: number; fled?: number; ambushes?: number;
  /** [level-gap] Wild groups far below the party, swatted in passing (no stop, no harm). */
  swatted?: number;
  /** t400u: landmark arrival moments played on the way (each costs ARRIVAL_SECS of game time). */
  arrivals?: number;
  /** Seconds the party spent stalled (beaten back, farming the last safe zone, or held at a wall). */
  stalled?: number;
  /** Gold from chests and small dungeons found on the way (paid with the away rewards). */
  /** Chests (and small dungeons cleared) on the way: t423u pays at most OFFLINE_CHESTS of them per absence. */
  chests?: number;
  /** Travel journal (design §12.4): notable things on the way, oldest first. */
  journal?: TravelNote[];
  /** The airship (airship.ts): tiles flown (also counted in `walked`), and flights taken. */
  flown?: number; flights?: number;
  /** The ship (ports.ts): tiles sailed (also counted in `walked`), and voyages set out on. */
  sailed?: number; voyages?: number;
  /** KO and healing (vitals.ts): heroes knocked out, revivals by source, potions drunk, gold paid and lost. */
  care?: CareStats;
  /** Share of the run's hero-time spent KO'd (KO'd heroes earn no XP). */
  koShare?: number;
}
export interface CareStats { kos: number; raise: number; feather: number; church: number; spring: number; camp: number; potions: number; cures: number; churchGold: number; wipeGold: number; detours: number }
export const newCareStats = (): CareStats => ({ kos: 0, raise: 0, feather: 0, church: 0, spring: 0, camp: 0, potions: 0, cures: 0, churchGold: 0, wipeGold: 0, detours: 0 });

export interface TravelNote { at: number; text: string }
/** Travel journal cap per absence. */
export const JOURNAL_CAP = 30;
const LANDS = ['the plains', 'the forests', 'the deserts', 'the swamps', 'the tundra', 'the lava fields', 'the coasts', 'the hills', 'the mountains', 'the Veil'];
/** Coarse steps bent off the way that bring the destination no closer by SIDEWAYS_GAIN tiles before the party stops at the wall. */
const SIDEWAYS_MAX = 8, SIDEWAYS_GAIN = 200;
/** Tile-by-tile walk: tiles with the destination no ROUND_GAIN tiles closer before the long route leads round; a route's end within ROUND_END tiles is reached. */
const ROUND_AFTER = 60, ROUND_GAIN = 10, ROUND_END = 8;
/** Tiles of coarse walking between chests found on the way, and how far off the path a small dungeon may be. */
const CHEST_EVERY = 25_000;
const SIDE_REACH = 2500;
/** Rumours heard in towns passed, at most this many per absence. */
const RUMOURS_AWAY = 3;
/**
 * Time away pauses before each stop of a walk (a town, a castle, a boss door).
 * The party waits about APPROACH_SECS of live walking (seek.ts SPEED) outside its walls, so after the
 * start tap you watch it come into view, walk up and go in. opts.approach: real absences, their notification forecasts and Hurry (hurry.ts).
 */
export const APPROACH_SECS = 30;
/** A tapped landmark on the way (side-trip.ts) is reached this close to its middle: its foot. */
const SIDE_NEAR = 8;
export const APPROACH_TILES = Math.round(APPROACH_SECS * SPEED);
/** The walls round a place (structures.ts), or null for one without. */
function wallsRound(seed: number, id: string): { p: V3; R: number } | null {
  const q = placeById(seed, id);
  const st = q && hasStructure(q) ? structureAt(seed, q) : null;
  return st ? { p: st.p, R: id === STARFORGE_ID ? FORGE_WALLS : st.R } : null;
}
/** Tiles from a place's centre where a party that skipped the trip starts its last walk: APPROACH_SECS outside its walls. */
export const approachTiles = (seed: number, id: string) => (wallsRound(seed, id)?.R ?? 0) + APPROACH_TILES;

/** Add p to the save's trail if it is far enough from the last point. */
export function addTrail(w: WorldSave, p: V3) {
  const tr = w.trail ??= [];
  const last = tr.at(-1);
  if (last && angle(last, p) * RADIUS < TRAIL_EVERY) return;
  tr.push(p);
  if (tr.length > TRAIL_CAP) tr.splice(0, tr.length - TRAIL_CAP);
}

/**
 * Simulate `seconds` of unattended play for `g` (mutates g.world, g.hp and g.level).
 * The first OFFLINE_MAX_TILES tiles are walked tile by tile; after that a coarse walk covers the
 * rest at the real idle pace (travel.ts), toward the "Walk there" destination if one is set. The
 * whole walk stops at `maxTiles`; after that the party keeps fighting where it stands.
 */
export function offlineWalk(g: Game, seconds: number, now: number, maxTiles = Infinity, opts: { seek?: boolean; coarse?: boolean; park?: boolean; approach?: boolean } = {}): WalkResult {
  const w = g.world!;
  const out: WalkResult = { walked: 0, found: [], cells: 0, wipes: 0, level: g.level, farm: false };
  if (!w || seconds <= 0) return out;
  // Inside a castle or dungeon the party camps there: no walking offline (design §2.10). A dungeon's
  // time is played live on the next start instead (world.ts catchUpInterior): the boss is fought.
  // Inside a landmark (landmark-interior.ts) there is no camping: time away finishes the visit, then walks on from its door.
  if (w.inside && hallFor(g.seed, w.inside)) {
    const { floor: _f, entry, ...q } = w.inside;
    w.p = entry.p; w.f = entry.f; w.inside = undefined;
    if (!w.journal?.some(j => j.id === q.id)) w.hall = q; else if (w.interiors) delete w.interiors[q.id];
  }
  // Away for less than that: still in there (world.ts hallAgain takes it up again).
  if (w.hall && !w.hall.due && seconds < HALL_SECS) return out;
  if (w.inside) {
    if (!INSIDE_PASSIVE.has(w.inside.kind)) w.insideAway = Math.min(86_400, (w.insideAway ?? 0) + seconds);
    return out;
  }
  const seed = g.seed;
  const pl = planet(seed);
  const chart = new Chart(seed);
  const ex = new Explorer(seed, w);
  const src = { tileAt: (q: V3) => chart.globalTile(q).tile, paletteAt: (q: V3) => chart.globalTile(q).palette };
  const power = partyPower(g);
  let p = norm(w.p), f = tangent(p, w.f);
  // Each hero's own HP and KO (vitals.ts); `hp()` is the old pool mirror (KO'd count 0).
  vitalsOf(g);
  const hp = () => syncPool(g);
  const care = out.care = newCareStats(), clock = newCareClock();
  let koTime = 0;
  const tally = (ev: CareEvent[]) => { for (const e of ev) { if (e.kind === 'raise') care.raise++; else if (e.kind === 'feather') care.feather++; else if (e.kind === 'potion') care.potions++; else care.cures++; } };
  /** Out of battle for `secs`: MP trickles back, healers Cure and Raise, potions and feathers (no HP regen). */
  const between = (secs: number) => { for (let s = 0; s < secs; s += 3) tally(fieldCare(g, Math.min(3, secs - s), clock)); };
  /**
   * The party cannot heal itself (vitals.ts needsCare): it walks to the nearest healing spot it knows
   * (a town's church or inn, a castle camp, a spring that is not refilling) and carries on from there.
   */
  const seekCare = () => {
    let need = needsCare(g);
    if (!need) return;
    // Hurt, not KO'd, with a healer standing: wait a few minutes for the MP to cast Cure (MP_WALK).
    if (need === 'hurt' && livingOf(g).some(h => isHealer(g, h))) {
      for (let k = 0; k < 10 && needsCare(g) === 'hurt'; k++) { between(30); t += 30; }
      need = needsCare(g);
      if (!need) return;
    }
    const now2 = at();
    let best: { p: V3; name: string; kind: string; id: string } | null = null, bd = Infinity;
    const offer = (id: string, name: string, q: V3, kind: string) => { const d = angle(p, q); if (d < bd) { bd = d; best = { id, name, p: q, kind }; } };
    for (const e of w.journal ?? []) {
      if (!Array.isArray(e.p)) continue;
      if (e.kind === 'town' || e.kind === 'port' || (e.kind === 'castle' && !castleOf(seed, e.region)?.ruined)) offer(e.id, e.name, e.p, 'town');
      else if (e.kind === 'spring' && !springDry(w, e.id, now2, SPRING_COOLDOWN)) offer(e.id, e.name, e.p, 'spring');
    }
    for (const id of w.camps ?? []) { const c = campById(seed, id); if (c) offer(c.id, c.name, c.p, 'camp'); }
    if (!best) return;
    const b = best as { p: V3; name: string; kind: string; id: string };
    // There and back (the sled slows the way there): the walk carries on where it left off, so an
    // explore area or a destination is not given up for a trip to the church.
    const tiles = angle(p, b.p) * RADIUS, secs = Math.min(3 * 3600, tiles / (CYCLE_TILES / TRAVEL) * 1.8);
    t += secs;
    koTime += secs / 2 * koCount(g) / 4;
    care.detours++;
    if (b.kind === 'town') { const kos = koCount(g), r = church(g); care.church += r.revived.length; care.churchGold += r.paid; if (kos) note(`Hauled the fallen to ${b.name}'s church (${r.paid} gold).`); }
    else { const r = restoreParty(g, { revive: true }); if (b.kind === 'spring') { care.spring += r.length; useSpring(w, b.id, at()); note(`Rested at the ${b.name}.`); } else { care.camp += r.length; w.lastCamp = b.id; } }
  };
  // Water traversal (water.ts): a vessel is required for open ocean. The airship flies far walks.
  // A save not yet looked at by the vehicle migration (vehicle-quests.ts, on the next open) keeps the
  // free boat of old for this walk, so an old voyage is never cut short at sea.
  // [ports] The ship sails only from where it is docked: on foot the open sea is a wall even with it.
  const veh = w.vehicles, gating = !!veh?.m;
  const blockedAt = (q: V3) => {
    const { tile, alt } = chart.globalTile(q);
    return BLOCKED[partyTile(tile, alt)];
  };
  const gatedAt = (q: V3) => {
    const t = chart.globalTile(q).tile;
    if (!gating || !WATER[t]) return false;
    return !allowed(waterKindAt(seed, q, x => chart.globalTile(x).tile, x => elevation(seed, x)), veh, !!w.voyage || free());
  };
  // Simulated wall-clock time of the current cycle (the run ends at `now`).
  const at = () => now - Math.max(0, seconds - t) * 1000;
  let farm = farming(w, power, now - seconds * 1000);
  let t = 0, cycle = 0, sinceWipe = 0, stuck = false, boxed = 0, parked = false;
  // [mountain-wide] The tile-by-tile walk steers straight at the destination and slides along rock; in a
  // bay of a big range it got no closer for hundreds of tiles. No closer for ROUND_AFTER tiles: the long
  // route (route.ts, as the live autopilot) leads round, waypoint by waypoint.
  let round: LongRoute | null = null, roundBest = Infinity, roundAt = 0;
  // The coarse walk's bends that bring the destination no closer (along the ring's wall, round and back): see below.
  let bestLeft = Infinity, sideways = 0;
  const roundAim = (to: V3, walked: number): V3 => {
    const left = angle(p, to) * RADIUS;
    if (left < roundBest - ROUND_GAIN) { roundBest = left; roundAt = walked; }
    if (round && (angle(p, round.path[round.path.length - 1]) * RADIUS < ROUND_END || walked - roundAt > ROUND_AFTER * 3)) { round = null; roundAt = walked; }
    if (!round && walked - roundAt > ROUND_AFTER) {
      const r = new LongRoute(seed);
      r.request(p, to, 0, true, [], gating ? { v: veh, sea: !!w.voyage || free() } : null);
      for (let k = 0; k < 2000 && !r.step(1e9, 300); k++);   // (the whole window is 480 x 480 tiles, some looked at twice)
      round = r.state === 'ready' && r.path.length > 1 ? r : null;
      roundAt = walked;
    }
    return round?.waypoint(p) ?? to;
  };
  const bigEvery = Math.round(1 / BIG_CHANCE);
  // Tiles walked per encounter cycle (TRAVEL seconds at walking speed). Computed here, not at module
  // load, because economy.ts and this module import each other.
  const CYCLE_TILES = Math.round(TRAVEL * 2.25);
  const limit = () => dangerLimit(power, farm);
  // opts.coarse (tools and long sims): skip the tile-by-tile walk.
  // Explore mode walks its (small) area tile by tile, so the fog lifts as it goes.
  const exploring = () => !!w.explore && !w.explore.done && !!w.dest?.id.startsWith('explore:') && w.dest.id !== 'explore:rest';
  let fine = opts.coarse ? 0 : Math.min(maxTiles, exploring() ? EXPLORE_FINE_TILES : OFFLINE_MAX_TILES);
  /** In the coarse walk (after the tile-by-tile one). */
  let coarse = false;
  const trailMemo = new Map<string, boolean>();
  const exploreEnv = (): ExploreEnv => ({
    seen: q => { const c = tileOf(q); return !!ex.cell(c.face, c.i, c.j); },
    // Not inside a town's or castle's walls (the walk below has no way to their gates; towns are visited, not charted).
    // [mountain-wide] A switchback up a range is a way over it, not ground to chart: the walk does not
    // pick waypoints up there (a tier above is a long climb round) and it does not count against the area.
    passable: q => { const tt = chart.globalTile(q).tile; if (blockedAt(q) || WATER[tt] || inWalls(q)) return false; if (tt !== Tile.Road) return true; const c = tileOf(q), k = `${c.face}|${c.i}|${c.j}`; let on = trailMemo.get(k); if (on === undefined) trailMemo.set(k, on = mountainTrailAt(seed, c.face, c.i, c.j).on); return !on; },
    rnd: () => (ihash(seed, cycle, out.walked) % 10007) / 10007,
  });
  const dest = () => w.dest && Array.isArray(w.dest.p) ? norm(w.dest.p) : null;
  /** Inside the walls of a town or castle (structures.ts). */
  const inWalls = (q: V3) => {
    const t = tileOf(q);
    if (isleDistance(seed, q) < FORGE_WALLS + 1.5) return true;
    return structsOfChunk(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK)).some(s => s.kind !== 'landmark' && angle(q, s.p) * RADIUS < s.R + 1.5);
  };
  /** Explore mode: tiles walked toward the current waypoint, and the most it may take (else it is given up). */
  let legWalked = 0, legKey = '', legBudget = 0;
  /** On the last stretch of a side trip (side-trip.ts), on foot. */
  const sideNear = () => !!w.dest?.back && !w.dest.stop && angle(p, w.dest.p) * RADIUS < 30;
  /** At the walls of the destination town or castle: arrived (this walk has no A* to its gate; live play walks in). */
  const wallsOf = new Map<string, { p: V3; R: number } | null>();
  const wallsFor = (id: string) => {
    let s = wallsOf.get(id);
    if (s === undefined) {
      s = wallsRound(seed, id);
      wallsOf.set(id, s);
    }
    return s;
  };
  const atWalls = (q: V3) => {
    const s = w.dest?.id ? wallsFor(w.dest.id) : null;
    return !!s && angle(q, s.p) * RADIUS < s.R + 3;
  };
  /** opts.approach: tiles from the current stop's centre where the walk waits (APPROACH_TILES outside its walls), else 0 (a side trip never waits: the walk goes on after it). */
  const shortBy = () => {
    const d = w.dest;
    if (!opts.approach || !d || d.stop || d.back || d.id === EXPLORE_GO || d.id.startsWith('explore:')) return 0;
    return (wallsFor(d.id)?.R ?? 0) + APPROACH_TILES;
  };
  /** Tiles from the stop where the walk ends: where the airship set down a little further out will do (no fights for the last few steps). */
  const waitWithin = () => { const s = shortBy(); return s && out.flown ? s + 60 : s; };
  /** Dry open ground `short` tiles from `to` (up to 45 more), on the side nearest `q`, with no sea between; null if none. */
  const standOff = (q: V3, to: V3, short: number): V3 | null => {
    const toward = bearingTo(to, q);
    for (let r = short; r <= short + 45; r += 15) for (let k = 0; k < 24; k++) {
      const s = walk(to, turn(to, toward, Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI / 12), r).p;
      if (!blockedAt(s) && !WATER[chart.globalTile(s).tile] && !inWalls(s) && !crossesOcean(seed, s, to, 4)) return s;
    }
    return null;
  };
  const stopShort = (q: V3, to: V3, elapsed = t) => {
    // Set down or docked right at the place (a port's own harbour): start the last walk from outside it all the same.
    if ((out.flown || out.sailed) && angle(q, to) * RADIUS < shortBy() * 0.8) q = standOff(q, to, shortBy()) ?? q;
    out.approachAfter = elapsed;
    p = q; f = bearingTo(q, to); parked = true;
    if (out.walked) note(`${w.dest!.name} is in sight. The party waits to walk the last stretch with you.`);
  };
  // The airship (airship.ts), planned as live play plans it: walk to where it is parked, board, fly
  // (no fights up there), set down on clear ground near the destination, park it and walk in.
  let tripKey = '', trip: Trip | null = null;
  const airTrip = (): Trip | null => {
    const to = dest();
    if (!to || !has(veh, 'airship') || w.flight) return null;
    if (!w.airship) w.airship = { p: parkNear(seed, p, veh) ?? p };
    // Parked across the Molten Sea from the party (a wipe's camp, a warp): her crew brings her round (as live).
    else if (onForgeIsle(seed, w.airship.p) !== onForgeIsle(seed, p)) w.airship = { p: parkNear(seed, p, veh) ?? p };
    const key = `${w.dest!.id}|${w.airship.p.join()}|${veh?.ship ?? 0}`;
    if (key !== tripKey) { tripKey = key; trip = planTrip(seed, p, to, w.airship.p, veh); }
    return trip!.fly ? trip : null;
  };
  const board = (tr: Trip) => {
    p = tr.ship!;
    w.flight = { to: dest()!, name: w.dest!.name, land: tr.land, route: tr.route?.slice() };
    w.airship = undefined;
    out.flights = (out.flights ?? 0) + 1;
    const walkIn = Math.round(angle(tr.land!, dest()!) * RADIUS);
    note(`Took the airship toward ${w.dest!.name}${walkIn > 8 ? `; no clear ground right by it, so it sets down ${walkIn} paces out` : ''}.`);
  };
  // [ports] The ship (ports.ts), planned as live play plans it: walk to where it is docked, board, sail
  // to the harbour by the destination (no fights at sea in this walk, as in the air), dock it there and
  // walk in. A ship the party cannot walk to is sent round; the sea met on the walk climbs the tries
  // (ports.ts seaOpts: sail anyway, the ship to the party, ashore by the destination, then free sailing).
  if (gating && has(veh, 'ship') && !w.ship && !w.voyage) {
    const got = settleShip(seed, p, waterKindAt(seed, p, x => chart.globalTile(x).tile, x => elevation(seed, x)) === WaterKind.Ocean, dest() ?? undefined);
    if (got && 'voyage' in got) w.voyage = got.voyage; else if (got) w.ship = got.ship;
  }
  let seaKey = '', seaPlan: SeaPlan | null = null, tries: SeaTries | null = null;
  /** The last resort for this destination (ports.ts SEA_TRIES): the old free boat, the ship left where the party steps ashore. */
  function free() { return !!tries && !!w.dest && tries.id === w.dest.id && freeSail(tries); }
  const seaTrip = (): { plan: Extract<SeaPlan, { sail: true }>; at: V3 } | null => {
    const to = dest();
    if (!to || !gating || !has(veh, 'ship') || !w.ship || w.voyage || w.flight || free()) return null;
    const t = tries?.id === w.dest!.id ? tries : null;
    const key = () => `${w.dest!.id}|${w.ship!.h}|${w.ship!.p.join()}|${t?.tries ?? 0}`;
    if (key() !== seaKey) {
      seaPlan = planSea(seed, p, to, harbourOf(seed, w.ship), seaOpts(seed, t, to));
      if (seaPlan.sail && seaPlan.moved) { w.ship = berth(seed, seaPlan.board); note(seaPlan.board.id === 'anchor' ? 'The ship came round to the party\'s shore.' : `The ship was sent round to ${seaPlan.board.name}.`); }
      seaKey = key();
    }
    return seaPlan!.sail ? { plan: seaPlan!, at: harbourAt(seed, seaPlan!.board).p } : null;
  };
  /** The sea in the way of the walk: the next try (ports.ts seaOpts); false once they have run out. */
  const seaInWay = (): boolean => {
    const to = dest();
    if (!to || !gating || !has(veh, 'ship')) return false;
    const t = tries?.id === w.dest!.id ? tries : (tries = { id: w.dest!.id, tries: 0, best: angle(p, to) * RADIUS });
    if (!nextSeaTry(seed, t, p, to)) return false;
    seaKey = '';
    return true;
  };
  const boardSea = (st: { plan: Extract<SeaPlan, { sail: true }>; at: V3 }) => {
    p = st.at;
    heardOfPorts(ex, st.plan);
    w.voyage = voyageOf(seed, st.plan);
    w.ship = undefined;
    out.voyages = (out.voyages ?? 0) + 1;
    note(`Boarded the ship at ${st.plan.board.name}, bound for ${st.plan.land.name} (about ${Math.round(routeTiles(p, st.plan.route))} paces of sea).`);
  };
  /** One stretch of sailing (no fights); true once docked (the ship stays at that harbour). */
  const sailOff = (tiles: number) => {
    const v = w.voyage!, left = routeTiles(p, v.route), r = sailOn(v, p, tiles);
    let d = r.docked ? left : tiles;
    p = r.p; if (r.f) f = r.f;
    if (!r.docked) {   // never left ashore on an island its straight course crosses
      const at = { p, f, voyage: v };
      d += refloatVoyage(seed, at);
      p = at.p; f = at.f;
    }
    out.sailed = (out.sailed ?? 0) + d; out.walked += d;
    if (!r.docked) return false;
    w.ship = { ...v.to }; w.voyage = undefined;
    const to = dest();
    if (to && tries?.id === w.dest!.id) dockedAt(tries, angle(p, to) * RADIUS);
    note(`The ship docked at ${v.name}.`);
    return true;
  };
  /** One stretch of flight (no fights); true once it has set down (parked where it landed). */
  const fly = (tiles: number) => {
    const fl = w.flight!, to = dest();
    if (to && angle(to, fl.to) > 1e-7) { fl.to = to; fl.name = w.dest!.name; fl.land = undefined; }
    if (!fl.land || !Array.isArray(fl.land)) {
      fl.land = bestLanding(seed, fl.to, veh)?.p ?? parkNear(seed, p, veh) ?? p;
      fl.route = flightPath(seed, p, fl.land);
    }
    // A flight already in progress may have picked a landing right at the gate.
    const minWalk = shortBy();
    if (minWalk && angle(fl.land, fl.to) * RADIUS < minWalk) {
      const outside = bestLanding(seed, fl.to, veh, { minWalk });
      if (outside) {
        fl.land = outside.p;
        fl.route = flightPath(seed, p, fl.land);
      }
    }
    const route = fl.route?.length ? fl.route : flightPath(seed, p, fl.land);
    let left = tiles;
    while (left > 1e-6 && route.length) {
      const q = route[0], d = angle(p, q) * RADIUS;
      if (d <= left) { left -= d; out.flown = (out.flown ?? 0) + d; out.walked += d; f = tangent(q, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]); p = q; route.shift(); }
      else { f = tangent(p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]); p = flyToward(p, q, left); out.flown = (out.flown ?? 0) + left; out.walked += left; left = 0; }
    }
    fl.route = route;
    if (route.length) return false;
    // Live play plans on a cheaper look at the ground and checks the landing as it comes in: so does this walk.
    fl.land = landingBy(seed, fl.land, veh) ?? fl.land;
    p = fl.land; w.airship = { p: fl.land }; w.flight = undefined;
    const walkIn = to ? Math.round(angle(p, to) * RADIUS) : 0;
    note(`The airship set down on clear ground${to ? ` near ${w.dest!.name}` : ''}${walkIn > 8 ? `; ${walkIn} paces on foot from there` : ''}.`);
    return true;
  };
  const arrive = (q: V3) => {
    const d = w.dest!;
    // Sent here before its name was known (known-names.ts): the party reads it on arrival.
    if (isUnknownName(d.name)) d.name = placeById(seed, d.id)?.name ?? w.journal?.find(j => j.id === d.id)?.name ?? d.name;
    w.flight = undefined;   // the airship sets down at the destination
    if (d.id === EXPLORE_GO && w.explore) {
      // Explore This Area: the trip there ends and the roaming starts, as it does live (the next waypoint).
      const st = w.explore;
      out.arrived = d.name; p = q;
      note(`Reached ${st.name}: the party starts exploring.`);
      const nx = st.done ? null : advanceExplore(st, q, f, exploreEnv(), now);
      if (nx) w.dest = { id: `explore:${st.n}`, name: st.name, p: nx };
      else { exploreDone(w); if (!w.dest) parked = true; return; }   // already charted: straight on
      // Hurry's Arrive now stops here; on the long (coarse) road the rest is explored when you come
      // back (explore mode never takes the coarse walk); on foot it explores tile by tile from here.
      if (opts.park || coarse) parked = true;
      else fine = Math.min(maxTiles, out.walked + EXPLORE_FINE_TILES);
      return;
    }
    if (d.id.startsWith('explore:') && w.explore) {
      // Explore mode: on to the next waypoint; once the area is mostly charted, on to the walk the
      // party was on before (the main story's next place: exploreDone). The reward is paid live.
      const st = w.explore;
      p = q;
      if (d.id !== 'explore:rest' && !st.done) {
        const nx = advanceExplore(st, q, f, exploreEnv(), now);
        if (nx) { w.dest = { id: `explore:${st.n}`, name: st.name, p: nx }; return; }
      }
      exploreDone(w);
      note(`Explored ${st.name}: ${st.pct ?? 85}% charted.${w.dest ? ` On toward ${w.dest.name}.` : ''}`);
      if (!w.dest) { out.arrived = st.name; parked = true; }
      return;
    }
    if (d.hold) {
      // A boss door (main story): the party waits there, safe; the fight is the player's.
      if (!parked) note(d.armory ? `Reached ${d.name}. Tier ${d.armory} gear waits for you to step inside and shop.` : d.vehicle ? `Reached ${d.name}. Someone there wants a word with you.` : `Reached ${d.name}. Its master waits for you.`);
      out.arrived = d.name; parked = true; p = q;
      return;
    }
    out.arrived = d.name;
    const place = placeById(seed, d.id);
    if (place && ex.record({ id: place.id, kind: place.kind, name: place.name, region: place.region, p: place.p, at: now })) {
      out.found.push(place.name);
      // A castle, dungeon, cave...: claimed by a visit inside (Todd 2026-12-27; live: world.ts claimInside), which takes its time.
      if (ENTERED.has(place.kind)) { t += VISIT_SECS; note(visited(seed, place)); }
    }
    // A tapped landmark is visited before the walk goes on (side-trip.ts), wherever the ground stopped the party.
    const sight = d.back && !place ? chart.globalTile(d.p).chunk.pois.find(x => x.id === d.id) : undefined;
    if (sight && hallFor(seed, sight)) goInside(sight); else if (sight && PASSIVE.has(sight.kind)) see(sight);
    // A chained walk (the main story, design §12.2) carries straight on to the next place.
    if (d.story) { (w.reached ??= []).push(d.id); if (w.reached.length > 20) w.reached.splice(0, w.reached.length - 20); }
    nextDest(w, d);
    if (w.dest) { out.passed = [...(out.passed ?? []), d.name]; delete out.arrived; p = q;
      if (d.back) { round = null; roundBest = bestLeft = Infinity; sideways = 0; }   // another way, measured afresh
      // Back to exploring an area: tile by tile from here, never on the coarse road (as above).
      if (exploring()) { if (coarse) parked = true; else fine = Math.min(maxTiles, out.walked + EXPLORE_FINE_TILES); }
      return;
    }
    // Arrived: the party stays and fights around the place for the rest of the absence (you come
    // back to where you sent it), facing on outward for when the autopilot takes over again.
    parked = true;
    p = q; f = angle(q, pl.spawn) * RADIUS > 1 ? tangent(q, [q[0] - pl.spawn[0], q[1] - pl.spawn[1], q[2] - pl.spawn[2]]) : f;
    note(`Reached ${d.name}.`);
  };
  // ---- the travel journal (design §12.4) ----
  const note = (text: string) => {
    const j = out.journal ??= [];
    if (j.length < JOURNAL_CAP && j.at(-1)?.text !== text) j.push({ at: at(), text });
  };
  /** The nearest place the party knows of, for "near …" (within ~2 days' walk), else null. */
  const nearName = (q: V3) => {
    let best: string | null = null, bd = 150_000 / RADIUS;
    for (const e of w.journal ?? []) { const a = angle(q, e.p); if (a < bd) { bd = a; best = e.name; } }
    return best;
  };
  let lastWipeNote = -Infinity, stallNoted = false, rumoursHeard = 0;
  /**
   * The gold a wipe costs (call before recordWipe): once per run of defeats (FARM_WINDOW). The party wakes close
   * by now (field camps), so it can fall again and again before it falls back, with nobody there to stop it.
   */
  const wipeToll = () => {
    const last = w.wipes?.at(-1), now2 = at();
    if (last === undefined || now2 < last || now2 - last >= FARM_WINDOW) care.wipeGold += wipePenalty(g);
  };
  const wiped = (q: V3, camp: string) => {
    if (t - lastWipeNote < 6 * 3600) return;
    lastWipeNote = t;
    const near = nearName(q);
    note(`Beaten back${near ? ` near ${near}` : ''}: the party regrouped at ${camp}. Nothing lost; no pay for a lost fight.`);
  };
  const stalledAt = (q: V3) => {
    if (stallNoted) return;
    stallNoted = true;
    const near = nearName(q);
    // Stopped for want of a vehicle (the vehicle's quest comes on the next open, quests/engine.ts), not by monsters.
    if (out.blocked === 'airship') { note(`Reached ${MOAT_NAME}${near ? ` near ${near}` : ''}: only an airship crosses the lava. The party waits on its shore.`); return; }
    if (out.blocked === 'ship') { note(`Reached the open sea${near ? ` near ${near}` : ''}: the party needs a ship to cross it.`); return; }
    out.stuck = near ?? 'the frontier';
    note(`Stuck${near ? ` near ${near}` : ''}: the lands ahead are too strong. The party farms the last safe ground until you upgrade.`);
  };

  // A stop at a tapped place (airshipStop) the party has yet to reach: it walks there, then takes up the trip again.
  if (w.dest?.stop?.walk !== undefined) {
    const { id, name, p: at, stop: { onward } } = w.dest, { then = [], story: _s, stop: _t, ...next } = onward;
    w.dest = { id, name, p: at, then: [next, ...then] };
  }
  // Spend only the remaining stop time ashore, then let the normal trip planner board.
  const finishStop = () => {
    const stop = w.dest?.stop;
    if (!stop || w.flight) return;
    const elapsed = Math.min(stop.seconds, seconds - t);
    t += elapsed;
    stop.seconds -= elapsed;
    if (stop.seconds <= 0) w.dest = stop.onward;
  };
  finishStop();
  /** A landmark (or natural cave) with an inside: the party goes in, does what claims it and comes out, as it does live. */
  const goInside = (q: { id: string; kind: string; name: string; region: number; p: V3 }): boolean => {
    const hall = hallFor(seed, q);
    // (Its arrival mark outlives the journal's oldest lines: a place claimed long ago is not visited again.)
    if (!hall || ex.known(q.id) || arrivalSeen(g, q.id)) return false;
    ex.record({ id: q.id, kind: q.kind as PoiKind, name: q.name, region: q.region, p: q.p, at: now });
    out.found.push(q.name);
    if (w.interiors) delete w.interiors[q.id];
    t += HALL_SECS;
    markArrival(g, q.id);
    if (q.kind === 'landmark') { t += ARRIVAL_SECS; out.arrivals = (out.arrivals ?? 0) + 1; }
    note(`Went inside ${q.name}: ${doneText(hall.aim)}.`);
    // Its places are looked up on return, a few at a time (world.ts readAhead).
    if (hall.aim === 'map') w.mapsDue = [...w.mapsDue ?? [], { id: q.id, name: q.name, region: q.region, p: q.p }].slice(-DUE_CAP);
    return true;
  };
  /** A place seen by standing at it: on the Map from now on. */
  const see = (q: Pick<Poi, 'id' | 'kind' | 'name' | 'region' | 'p'>) => {
    if (!ex.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now })) return;
    out.found.push(q.name);
    // t400u: a first landmark visit plays its arrival moment (marked seen, so it won't replay live).
    if (q.kind === 'landmark' && !arrivalSeen(g, q.id)) { markArrival(g, q.id); t += ARRIVAL_SECS; out.arrivals = (out.arrivals ?? 0) + 1; }
  };
  // A visit the app was closed on is finished first; it was the player's own find, so it pays in full on return (world.ts hallAgain).
  if (w.hall && !w.hall.due) { if (goInside(w.hall)) w.hall.due = 1; else w.hall = undefined; }
  while (t < seconds && cycle < 20000 && out.walked < fine && !w.flight && !w.voyage) {
    // Parked at the destination (a boss door, a town): the party camps there, safe, until you come.
    if (parked) break;
    cycle++; sinceWipe++;
    // Walk (until the tile cap), steering like the live autopilot.
    if (!stuck && !parked && out.walked < fine) {
      for (let s = 0; s < CYCLE_TILES && out.walked < fine && !parked && !w.flight && !w.voyage; s++) {
        if ((out.walked + s) % 10 === 0 || ((out.walked + s) % 2 === 0 && exploring())) {
          const camp = w.camp;
          if ((out.walked + s) % 200 === 0) farm = farming(w, power, at());
          const tr = airTrip(), st = tr ? null : seaTrip(), to = tr ? tr.ship! : st ? st.at : dest();
          if (farm && camp && angle(p, camp) * RADIUS > FARM_RADIUS) f = bearingTo(p, camp);
          else if (to && !farm) {
            if (tr && angle(p, to) * RADIUS <= AT_SHIP) { board(tr); break; }
            if (st && angle(p, to) * RADIUS <= AT_DOCK * 2) { boardSea(st); break; }
            // At the shore of the Molten Sea (ember-isle.ts) with the destination across it and no airship trip: the walk ends here.
            if (!tr && onForgeIsle(seed, p) !== onForgeIsle(seed, to) && Math.abs(isleDistance(seed, p) - (ISLE_R + MOAT_OUT) / 2) < MOAT_W / 2 + SHORE_LOOK) {
              out.halted = `${MOAT_NAME} lies between the party and ${w.dest!.name}: only the airship crosses it`;
              out.blocked = 'airship'; stuck = true; stalledAt(p); break;
            }
            if (!tr && !st && angle(p, to) * RADIUS < waitWithin()) { stopShort(p, to); break; }
            if (angle(p, to) * RADIUS < (w.dest!.id.startsWith('explore:') ? 6 : w.dest!.back ? SIDE_NEAR : 3) || atWalls(p)) { arrive(p); continue; }
            // Exploring, a waypoint it cannot get to straight (round a ravine, behind walls): after about twice the
            // straight way, give it up and take the next from here.
            if (exploring()) {
              if (legKey !== w.dest!.id) { legKey = w.dest!.id; legWalked = 0; legBudget = angle(p, to) * RADIUS * 1.6 + 20; }
              if (legWalked > legBudget) { arrive(p); continue; }
            }
            // A side trip's place it gets no nearer to (up on a rock): as close as this is there, as it is live (world.ts nearStalled).
            if (sideNear()) {
              if (legKey !== `side:${w.dest!.id}`) { legKey = `side:${w.dest!.id}`; legWalked = 0; legBudget = angle(p, to) * RADIUS * 1.6 + 20; }
              if (legWalked > legBudget) { arrive(p); continue; }
            }
            const aim = tr || st || exploring() ? to : roundAim(to, out.walked + s);
            const ahead = tangent(p, [aim[0] - p[0], aim[1] - p[1], aim[2] - p[2]]);
            if (danger(seed, walk(p, ahead, 30).p, pl.spawn) <= limit()) f = ahead;
            else if (!out.halted) out.halted = `the way to ${w.dest!.name} is too dangerous for now`;
          } else if (opts.seek && !farm && hp() > 0.6 && (out.walked + s) % 60 === 0) {
            // A player steering for the frontier (opt-in `seek`; no caller since tools/progress.ts replaced tools/balance.ts): the hardest way still under P + 0.2.
            const want = power + 0.2;
            const cand = [0, 0.5, -0.5, 1, -1, 1.6, -1.6].map(a => ({ a, d: danger(seed, walk(p, turn(p, f, a), 60).p, pl.spawn) }))
              .filter(o => o.d <= want);
            if (cand.length) f = turn(p, f, cand.reduce((m, o) => o.d > m.d ? o : m, cand[0]).a);
          } else if (danger(seed, walk(p, f, 30).p, pl.spawn) > limit()) {
            const opts = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map(a => ({ a, d: danger(seed, walk(p, turn(p, f, a), 30).p, pl.spawn) }));
            // Take the least dangerous way, even if it is still too hard (fights then decide).
            const best = opts.reduce((m, o) => o.d < m.d ? o : m, opts[0]);
            f = turn(p, f, best.a);
          }
        }
        let next = walk(p, f, 1);
        // Deep water the party has no vessel for is a wall, unless it is already out on it (an old save).
        if (blockedAt(next.p) || (gatedAt(next.p) && !gatedAt(p))) {
          let ok = false;
          for (const a of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2]) {
            const n2 = walk(p, turn(p, f, a), 1);
            if (!blockedAt(n2.p) && !gatedAt(n2.p)) { next = n2; ok = true; break; }
          }
          // Boxed in by mountains: turn around (live play has A* for this) and try again.
          if (!ok) {
            // Exploring, boxed in on the way to a waypoint: give it up and take the next from here.
            if (exploring() && boxed > 20) { boxed = 0; arrive(p); continue; }
            // [ports] Boxed in by the open sea with a ship to hand: sail instead.
            if (boxed > 20 && gatedAt(walk(p, f, 1).p) && seaInWay()) { boxed = 0; break; }
            if (boxed > 20 && sideNear()) { boxed = 0; arrive(p); continue; }   // a side trip's place shut in: near enough
            f = turn(p, f, Math.PI * 0.75 + (out.walked % 3) * 0.3); stuck = ++boxed > 40; if (stuck) break; continue;
          }
        }
        p = next.p; f = next.f;
        boxed = 0;
        out.walked++; legWalked++;
        if (out.walked % 6 === 0) {
          out.cells += ex.reveal(p, src);
          // Castle camps within a short detour: the party walks over (as it does live), makes it a checkpoint and rests.
          for (const c of campsBeside(seed, p)) {
            if (!unlockCamp(seed, w, c.id).fresh) continue;
            ex.record({ id: c.id, kind: 'camp', name: c.name, region: c.region, p: c.p, at: now });
            out.found.push(c.name);
            care.camp += restoreParty(g, { revive: true }).length;
            w.lastCamp = c.id;
          }
          const here = tileOf(p), cave = caveOfChunk(seed, here.face, Math.floor(here.i / CHUNK), Math.floor(here.j / CHUNK));
          if (cave && angle(p, cave.p) * RADIUS <= cave.R + 3) goInside(cave);   // at its foot, looked for every 6 tiles
          for (const q of chart.globalTile(p).chunk.pois) {
            if (!PASSIVE.has(q.kind) || angle(p, q.p) * RADIUS > 4) continue;
            if (hallFor(seed, q)) { goInside(q); continue; }
            // A spring on the way (springs.ts): revive and heal when needed.
            if (q.kind === 'spring' && (koCount(g) || livingHp(g) < 0.9) && !springDry(w, q.id, at(), SPRING_COOLDOWN)) { useSpring(w, q.id, at()); care.spring += restoreParty(g, { revive: true }).length; }
            see(q);
          }
        }
      }
    }
    // Once waiting, a fight or a detour for healing must not move the party away.
    if (out.approachAfter !== undefined) break;
    // [level-gap] In lands the party has far outgrown the walk is faster (level-gap.ts), as it is live.
    const D0 = danger(seed, p, pl.spawn), quick = travelSpeed(landGapOf(g, D0));
    t += TRAVEL / quick;
    koTime += TRAVEL / quick * koCount(g) / 4;
    // No HP comes back by walking (2026-12-11): healers, potions, and a walk to a healer when needed.
    between(TRAVEL);
    // Worn out: make camp until the standing heroes are well again (campRest; the KO'd stay down).
    if (needsRest(g)) { let s = 0; while (s < 3600 && !campRest(g, 10)) s += 10; t += s + 10; }
    seekCare();
    // Fight at the local encounter level.
    const D = danger(seed, p, pl.spawn), L = encounterLevel(D, power);
    out.level = L; out.land = D;
    const size = cycle % bigEvery === 0 ? 2 : 1;
    // [t399u] The party picks its battles offline too: groups it passes up (and outruns) cost nothing.
    const meet = offlineEncounter(g, { seed, cycle, hp: badlyHurt(g) ? 0 : hp(), power, level: L, size, urgent: !!dest() && !farm, behind: farm });
    if (!meet.fight) {
      if (meet.outcome === 'fled') out.fled = (out.fled ?? 0) + 1; else out.skipped = (out.skipped ?? 0) + 1;
      if ((stuck || parked || out.walked >= maxTiles) && sinceWipe > 300) break;
      continue;
    }
    // [level-gap] Far below the party: swatted in passing, no fight to stop for and no harm.
    if (landGapOf(g, D) >= SWAT_GAP) {
      out.swatted = (out.swatted ?? 0) + 1; t += 0.2;
      if ((stuck || parked || out.walked >= maxTiles) && sinceWipe > 300) break;
      continue;
    }
    if (meet.outcome === 'ambushed') out.ambushes = (out.ambushes ?? 0) + 1;
    const secs = Math.min(FIGHT_LIMIT, fightSeconds(g, L, size));
    const before = koCount(g);
    let n = 0;
    const wipedOut = takeHits(g, fightDamage(g, L, size) * secs / Math.max(1e-9, fightSeconds(g, L, size)), () => (ihash(seed, cycle * 31 + n++, 0x6b0) % 10007) / 10007);
    care.kos += Math.max(0, koCount(g) - before);
    t += secs + 0.6;
    if (wipedOut) {
      // Wipe: wake at a camp close by, everyone up, a tenth of the gold lost (once per run of defeats); repeated wipes switch on farm mode.
      const camp = respawnPoint(seed, w, power, p, L, at());
      unlockCamp(seed, w, camp.id);
      p = camp.p; f = camp.f; w.camp = camp.p; w.lastCamp = camp.id;
      wipeToll();
      recordWipe(w, power, at());
      farm = farming(w, power, at());
      out.wipes++; sinceWipe = 0; stuck = false;
      wiped(p, camp.name);
      continue;
    }
    // Settled: no more walking, and no wipe for a long while -> the rest of the time looks the same.
    if ((stuck || parked || out.walked >= maxTiles) && sinceWipe > 300) break;
  }

  // [t399u] One line for the battles the party picked (a line per skip would drown the journal).
  if (out.skipped || out.fled || out.ambushes || out.swatted) {
    const bits = [out.swatted && `swatted ${out.swatted} weak group${out.swatted > 1 ? 's' : ''} aside without stopping`, out.skipped && `walked past ${out.skipped} easy group${out.skipped > 1 ? 's' : ''}`, out.fled && `kept clear of ${out.fled}`, out.ambushes && `was ambushed ${out.ambushes} time${out.ambushes > 1 ? 's' : ''}`].filter(Boolean);
    note(`On the road the party ${bits.join(', ')}.`);
  }
  // Explore mode never takes the coarse walk (it would cross the area without lifting the fog):
  // whatever is left is explored when you come back.
  if (w.explore && w.dest?.id.startsWith('explore')) parked = true;
  coarse = true;
  // ---- the coarse walk: long absences cover real distance (design §11.6) ----
  // Each step is COARSE_DT of sim time at IDLE_PACE x the terrain's speed (fights and rests are in
  // the pace). The party heads for its destination, or keeps on outward, but never into country more
  // dangerous than the autopilot allows; a fight it cannot win from full health is a wipe.
  let lastTrail = 0, lastChest = 0, lastLand = biomeAt(seed, p, pl.spawn, pl.seaLevel);
  const lands = new Set<number>([lastLand]);
  let side = 1;
  /** Safe ground within 2.5 looks straight ahead, and every fight on the way survivable from full health. */
  const crossable = (dir: V3) => {
    const far = Math.min(LOOK * 2.5, angle(p, dest() ?? walk(p, dir, LOOK * 2.5).p) * RADIUS);
    let worst = 0;
    for (let k = 1; k <= 6; k++) worst = Math.max(worst, danger(seed, walk(p, dir, far * k / 6).p, pl.spawn));
    return danger(seed, walk(p, dir, far).p, pl.spawn) <= limit() && fightDamage(g, encounterLevel(worst, power), 1) < 1;
  };
  const stall = (dt: number) => { out.stalled = (out.stalled ?? 0) + dt; stalledAt(p); };
  while (t < seconds && out.walked < maxTiles && !stuck && !parked) {
    // A short descent must not consume a whole half-hour step before the stop starts.
    const pace = IDLE_PACE * roadPace(w.dest);
    const approach = w.dest?.stop && w.flight?.land && (w.flight.route?.length ?? 0) <= 1
      ? Math.max(1, angle(p, w.flight.land) * RADIUS / (pace * AIR_SPEED)) : Infinity;
    // On the faster road the steps are shorter in time, not longer in tiles: a long stride misses the way round things.
    const dt = Math.min(COARSE_DT / roadPace(w.dest), seconds - t, approach);
    t += dt;
    // In the air: no fights, AIR_SPEED, round the storms, then park on the landing.
    if (w.flight) { if (fly(Math.min(maxTiles - out.walked, pace * AIR_SPEED * dt))) finishStop(); continue; }   // no HP back in the air either (FF rules, vitals.ts)
    if (w.voyage) { sailOff(Math.min(maxTiles - out.walked, pace * SEA_SPEED * dt)); continue; }   // [ports] under sail
    const D = danger(seed, p, pl.spawn), L = encounterLevel(D, power);
    out.level = L; out.land = D;
    const hit = fightDamage(g, L, 1);
    if (hit >= 1) {
      // A fight it cannot win: beaten back to a camp (no pay for the loss), and stalled.
      const camp = respawnPoint(seed, w, power, p, L, at());
      unlockCamp(seed, w, camp.id);
      wiped(p, camp.name);
      p = camp.p; f = camp.f; w.camp = camp.p; w.lastCamp = camp.id;
      wipeToll();
      recordWipe(w, power, at());
      farm = farming(w, power, at());
      out.wipes++;
      stall(dt);
      continue;
    }
    // The long road passes towns: the fallen are raised at their churches (for the fee) on the way.
    if (koCount(g)) { const r = church(g); care.church += r.revived.length; care.churchGold += r.paid; }
    farm = farming(w, power, at());
    // Walking to the parked airship (airship.ts) when the trip flies from there.
    const tr = airTrip(), st = tr ? null : seaTrip(), camp = w.camp, to = tr ? tr.ship! : st ? st.at : dest();
    if (farm && camp) {
      // Farming: stay around the camp until power grows or the retry time passes.
      if (angle(p, camp) * RADIUS > FARM_RADIUS) { p = camp; f = tangent(p, f); }
      stall(dt);
      continue;
    }
    if (tr && angle(p, tr.ship!) * RADIUS <= Math.max(AT_SHIP, 60)) { board(tr); continue; }
    if (st && angle(p, st.at) * RADIUS <= 60) { boardSea(st); continue; }
    const dist = Math.min(maxTiles - out.walked, pace * paceAt(seed, p, partyLevel(g)) * dt);   // [level-gap] faster in outgrown lands
    // Without the ship the open sea is a wall (the main road keeps to land until the ship's quest).
    // The Molten Sea round the Starforge's isle (ember-isle.ts) is a wall to every walk (the airship flies it, above).
    // A destination across it (on the isle from outside, or out from it) is walked toward up to its shore,
    // and there the walk stops (no going round: there is no way round); one beyond it is walked round.
    const across = !!to && onForgeIsle(seed, p) !== onForgeIsle(seed, to);
    const unmolten = (dir: V3) => !crossesMoat(seed, p, walk(p, dir, across ? dist + SHORE_LOOK : dist).p);
    // (Looking the whole stride: a strong party's is longer than LOOK, and it stepped into the sea past it.
    // No farther than the goal: the ship's dock is at the water's edge.)
    const dry = (dir: V3) => unmolten(dir) && (!gating || free() || !crossesOcean(seed, p, walk(p, dir, Math.min(dist, to ? Math.max(1, angle(p, to) * RADIUS - 60) : Infinity)).p, 400));
    // Toward a destination (Walk there, the main story) the wall is the distance ring (design §12.3):
    // where the ring's threat passes the party's power it stops (power < threat). Local spikes on
    // top (Dread pockets) are walked through where every fight is still winnable. Free walking
    // keeps the autopilot's frontier limit (power + 0.6).
    const winnable = (d: number) => fightDamage(g, encounterLevel(d, power), 1) < WIN_MARGIN;
    const safe = (dir: V3) => {
      const q = walk(p, dir, Math.min(LOOK, dist)).p, d = danger(seed, q, pl.spawn);
      if (!dry(dir)) return false;
      return to ? dangerAt(angle(q, pl.spawn) / Math.PI) <= power + RING_SLACK && (d <= limit() || winnable(d)) : d <= limit();
    };
    let dir: V3 | null = null;
    if (to) {
      const short = tr || st ? 0 : shortBy();
      if (short && angle(p, to) * RADIUS < waitWithin()) { stopShort(p, to, t - dt); continue; }
      if (!short && angle(p, to) * RADIUS < 60) { if (tr) board(tr); else if (st) boardSea(st); else arrive(nearestLand(seed, to, 60, true)); continue; }
      const ahead = tangent(p, [to[0] - p[0], to[1] - p[1], to[2] - p[2]]);
      if (safe(ahead)) dir = ahead;
      else {
        // Bend around a dangerous patch (up to 60 degrees off course, or a sidestep to the same side as
        // last time, so a small Dread pocket on the road is walked round), else wait for more power.
        if (!across || unmolten(ahead)) for (const a of [0.5, -0.5, 1, -1, 1.57 * side, -1.57 * side]) { const d = turn(p, ahead, a); if (safe(d)) { dir = d; if (Math.abs(a) > 1.2) side = Math.sign(a); break; } }
        // A narrow pocket with safe ground beyond: cross it if the party survives its worst fights.
        if (!dir && crossable(ahead) && dry(ahead)) dir = ahead;
        // [ports] The sea in the way and the party has a ship: sail (or have the ship come here) instead.
        if (!dir && unmolten(ahead) && !dry(ahead) && seaInWay()) continue;
        if (!dir) {
          out.halted = dry(ahead) ? `the way to ${w.dest!.name} is too dangerous for now`
            : !unmolten(ahead) ? `${MOAT_NAME} lies between the party and ${w.dest!.name}: only the airship crosses it`
            : has(veh, 'ship') ? `the sea lies between the party and ${w.dest!.name}, and no ship's way round it`
            : `the sea lies between the party and ${w.dest!.name}: it needs a ship`;
          // The block the party met (world.ts issues the vehicle's quest from it on the next open).
          if (!dry(ahead) && (!unmolten(ahead) || !has(veh, 'ship'))) out.blocked = !unmolten(ahead) ? 'airship' : 'ship';
          stall(dt); continue;
        }
      }
      const left = angle(p, to) * RADIUS;
      // Walking along the wall of the distance ring (each bend sideways, the next one back as the ring
      // curves) brings the destination no closer: that is the wall too, so the party stops there.
      if (left < bestLeft - SIDEWAYS_GAIN) { bestLeft = left; sideways = 0; }
      else if (dir !== ahead && ++sideways > SIDEWAYS_MAX) {
        out.halted = `the way to ${w.dest!.name} is too dangerous for now`;
        stall(dt); continue;
      }
      if (short && left <= dist + short && dir === ahead) {
        out.walked += Math.round(left - short);
        stopShort(standOff(p, to, short) ?? nearestLand(seed, walk(to, bearingTo(to, p), short).p, 60, true), to, t - dt + dt * (left - short) / dist);
        addTrail(w, p);
        continue;
      }
      if (left <= dist && dir === ahead) {
        out.walked += Math.round(left);
        if (tr) board(tr); else if (st) boardSea(st); else arrive(nearestLand(seed, to, 60, true));
        addTrail(w, p);
        continue;
      }
    } else {
      // No destination: keep pushing outward (away from home), bending along the frontier where the
      // way ahead is too hard, but never turning back toward home (that is what a wipe does).
      const away = angle(p, pl.spawn) * RADIUS > 1 ? tangent(p, [p[0] - pl.spawn[0], p[1] - pl.spawn[1], p[2] - pl.spawn[2]]) : f;
      const base = dot(f, away) > 0.2 ? f : away;
      for (const a of [0, 0.5, -0.5, 1, -1, 1.45, -1.45]) { const d = turn(p, base, a); if (dot(d, away) > -0.1 && safe(d)) { dir = d; break; } }
      if (!dir) { stall(dt); continue; }   // the frontier all round: fight where it stands
    }
    const from = p;
    const n = walk(p, dir, dist);
    p = n.p; f = n.f;
    if (free() && oceanAt(seed, from) && !oceanAt(seed, p)) w.ship = { h: 'anchor', p };   // [ports] sailing free: the ship stays where it put in
    if (blockedAt(p)) { p = nearestLand(seed, p, 80); f = tangent(p, f); }
    out.walked += Math.round(dist);
    // On the way (design §12.4): towns, ports and castles passed close by are found (and tell of
    // places further on); small dungeons beside the path are cleared; chests turn up; the land changes.
    const axis = norm(cross(from, p));
    for (const q of placesOf(seed)) {
      if (angle(q.p, p) > dist / RADIUS + 0.006 || angle(q.p, from) > dist / RADIUS + 0.006) continue;
      const off = Math.abs(dot(q.p, axis)) * RADIUS;
      if ((q.kind === 'town' || q.kind === 'port' || q.kind === 'castle') && off < 40) {
        if (!ex.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now })) continue;
        out.found.push(q.name);
        if (q.kind === 'castle') { t += VISIT_SECS; note(visited(seed, q)); } else note(`Passed through ${q.name}.`);
        if (rumoursHeard < RUMOURS_AWAY && (q.kind !== 'castle')) {
          const r = pickRumour(seed, q.p, id => ex.knows(id), ihash(seed, q.n, Math.floor(now / 86_400_000)));
          if (r && ex.addRumour(r.id)) { rumoursHeard++; note(`In ${q.name}, heard of ${r.name}.`); }
        }
      } else if (q.kind === 'cave' && !q.story && off < SIDE_REACH && !w.interiors?.[q.id]?.b && danger(seed, q.p, pl.spawn) <= power - 0.3) {
        // A small dungeon just off the path, well within the party's strength: cleared on the way.
        const prog = interiorProgress(w, q.id, at());
        prog.b = at();
        ex.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now });
        out.chests = (out.chests ?? 0) + 1;
        note(`Cleared ${q.name} on the way.`);
      }
    }
    // Castle camps passed close by (the party walks up to them): checkpoints, with a rest.
    for (const c of campsOf(seed)) {
      if (c.ring === 0 || angle(c.p, p) > dist / RADIUS + 0.006 || angle(c.p, from) > dist / RADIUS + 0.006) continue;
      if (Math.abs(dot(c.p, axis)) * RADIUS >= CAMP_DETOUR || !unlockCamp(seed, w, c.id).fresh) continue;
      ex.record({ id: c.id, kind: 'camp', name: c.name, region: c.region, p: c.p, at: now });
      out.found.push(c.name);
      note(`Made camp at ${c.name}: a new checkpoint.`);
    }
    if (out.walked - lastChest >= CHEST_EVERY) {
      lastChest = out.walked;
      out.chests = (out.chests ?? 0) + 1;
      const near = nearName(p);
      // Chests are at places or by a stash's prop now (chestSites.ts), never just lying in the open.
      const STASHES = ['beside an abandoned cart', 'by a cold campfire', 'at an old grave', 'beside a fallen adventurer'];
      note(`Found a chest${near ? ` near ${near}` : ` ${STASHES[Math.floor(out.walked / CHEST_EVERY) % STASHES.length]}`}.`);
    }
    const land = biomeAt(seed, p, pl.spawn, pl.seaLevel);
    // The scenery: the first time this absence the party walks into each kind of land.
    if (land !== lastLand && !lands.has(land)) note(`Into ${LANDS[land] ?? 'new lands'}.`);
    lands.add(land); lastLand = land;
    // (No fog reveal here: the coarse walk does not generate chunks; the Map draws the trail instead.)
    if (out.walked - lastTrail >= TRAIL_EVERY) { addTrail(w, p); lastTrail = out.walked; }
  }
  if (out.walked) addTrail(w, p);
  w.p = p; w.f = f;
  w.pole = norm(cross(p, f));
  syncPool(g);
  out.koShare = seconds > 0 ? Math.min(1, koTime / seconds) : 0;
  g.level = out.level;
  if (out.land !== undefined) g.land = out.land;
  out.farm = farming(w, power, now);
  return out;
}
