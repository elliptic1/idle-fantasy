// Vehicles on the main quest (Todd, 2026-12-11):
//   "Make it a quest pretty early on in the game where they talk to somebody and then they get a boat,
//    but before that they won't be able to cross deep water."                       -> the canoe
//   "One of the quests in the middle of the game. They visit a certain town and find a person in the
//    town that can make them a ship."                                                -> the ship
//   "A quest towards the end of the game, maybe three-fourths of the way into it, where they find
//    somebody in a town and that person gives them an airship."                      -> the airship
//
// Each vehicle belongs to one main quest (pacing.ts LEGS): its first step is to walk to a town on the
// way and talk to the maker there. Deep water stays shut until then, so the layout has to keep the
// main path walkable before each unlock:
//   - the ship comes with main quest SHIP_LEG, or earlier: before the first quest whose road (giver
//     and site, straight from the last stop) crosses the world ocean;
//   - the canoe comes with CANOE_LEG (never after the ship). Lakes are pockets of inland water with
//     land all round, so a walk always gets round them before;
//   - the airship comes with AIRSHIP_LEG (main quest 8 of 9, day 24 of 30: three quarters in).
// The maker's town lies on the way from the last stop, and (canoe, ship) is reached from it without
// crossing the ocean. Pure and cached per seed.
import { asLayout } from './gen';
import { homeOf, placesOf, type Place } from './places';
import { angle, RADIUS, type V3 } from './sphere';
import { legStops, storyRoute, wayRound } from './story-route';
import { crossesOcean, WaterKind, type VehicleId, type Vehicles } from './water';

export const CANOE_LEG = 4;
export const SHIP_LEG = 6;
export const AIRSHIP_LEG = 8;

export interface VehicleQuest {
  id: VehicleId;
  /** The main quest (1-based) whose first step is this vehicle. */
  leg: number;
  /** The maker's town. */
  town: Place;
  /** The maker: name and trade. */
  npc: string;
  trade: string;
}

export const MAKERS: Record<VehicleId, { npc: string; trade: string; thing: string }> = {
  canoe: { npc: 'Tamsin Reed', trade: 'the boatwright', thing: 'Canoe' },
  ship: { npc: 'Corwin Oakhull', trade: 'the shipwright', thing: 'Ship' },
  airship: { npc: 'Odessa Gale', trade: 'the sky captain', thing: 'Airship' },
};

/** The objective line of a vehicle step. */
export const vehicleStepLabel = (id: VehicleId, town: string) => `Talk to ${MAKERS[id].npc}, ${MAKERS[id].trade} of ${town}`;

const cache = new Map<number, VehicleQuest[]>();

/** Where the party stands before main quest k+1 (0-based k): home, or the last quest's last stop. */
function stopBefore(seed: number, k: number): V3 {
  const route = storyRoute(seed);
  if (k <= 0) return homeOf(seed).p;
  const prev = route[k - 1];
  return prev.spec.ret ? prev.giver.p : prev.site.p;
}

/** The straight stretches main quest k+1 walks: from the last stop through each of its own (story-route.ts legStops). */
export function legStretches(seed: number, k: number): [V3, V3][] {
  const out: [V3, V3][] = [];
  let from = stopBefore(seed, k);
  for (const q of legStops(storyRoute(seed)[k])) { if (angle(from, q.p) > 1e-9) out.push([from, q.p]); from = q.p; }
  return out;
}

/** 1-based number of the first main quest whose road crosses the ocean (Infinity if none does). */
export function firstOceanLeg(seed: number): number {
  const route = storyRoute(seed);
  for (let k = 0; k < route.length; k++) if (legStretches(seed, k).some(([a, b]) => crossesOcean(seed, a, b))) return k + 1;
  return Infinity;
}

/**
 * The maker's town for a vehicle on main quest `leg`: a town or port on the way from the last stop to
 * the quest's first (small detour, not past it), reached without the ocean (canoe, ship). The
 * ship prefers a port. (Sampling for lakes round each town would build the hydrology of every
 * candidate's land, ~0.5 s each: too slow at load; the boatwright talks of the lakes ahead instead.)
 * Fallback: the town at the last stop (or home).
 */
function makerTown(seed: number, id: VehicleId, leg: number, used: Set<string>): Place {
  const route = storyRoute(seed), k = leg - 1, from = stopBefore(seed, k), to = legStops(route[k])[0].p;
  const direct = angle(from, to), wayTo = wayRound(seed, to);
  const cands = placesOf(seed)
    .filter(q => (q.kind === 'town' || q.kind === 'port') && !q.story && !q.home && !used.has(q.id) && wayRound(seed, q.p) <= wayTo + 0.01)
    .map(q => {
      const detour = (angle(from, q.p) + angle(q.p, to) - direct) * RADIUS;
      const near = angle(from, q.p) * RADIUS;
      let s = detour + near * 0.15;
      if (id === 'ship' && q.kind !== 'port') s = s * 1.6 + 2000;
      return { q, s };
    })
    .sort((a, b) => a.s - b.s)
    .slice(0, 10)
    .filter(c => id === 'airship' || !crossesOcean(seed, from, c.q.p, 300));
  if (cands.length) return cands[0].q;
  // Nothing on the way: the place the party already stands at (home, or the last giver/site town).
  const prev = k > 0 ? route[k - 1] : null;
  const at = prev ? (prev.spec.ret ? prev.giver : prev.site) : homeOf(seed);
  return at.kind === 'town' || at.kind === 'port' ? at : (prev?.giver ?? homeOf(seed));
}

/** The three vehicle quests of a world, canoe, ship, airship. */
export function vehicleQuests(seed: number): VehicleQuest[] {
  return cache.get(seed) ?? asLayout(() => plan(seed));   // on the raw coasts (coast.ts): a save's quests keep their towns
}
function plan(seed: number): VehicleQuest[] {
  const n = storyRoute(seed).length;
  const ship = Math.max(1, Math.min(SHIP_LEG, firstOceanLeg(seed), n));
  const canoe = Math.min(CANOE_LEG, ship);
  const airship = Math.min(n, Math.max(AIRSHIP_LEG, ship + 1));
  const used = new Set<string>();
  const out: VehicleQuest[] = [];
  for (const [id, leg] of [['canoe', canoe], ['ship', ship], ['airship', airship]] as [VehicleId, number][]) {
    const town = makerTown(seed, id, leg, used);
    used.add(town.id);
    out.push({ id, leg, town, npc: MAKERS[id].npc, trade: MAKERS[id].trade });
  }
  cache.set(seed, out);
  return out;
}

export const vehicleQuest = (seed: number, id: VehicleId) => vehicleQuests(seed).find(v => v.id === id)!;
/** Vehicle steps that belong at the start of main quest n. */
export const vehiclesForLeg = (seed: number, n: number) => vehicleQuests(seed).filter(v => v.leg === n);

/**
 * Quests from a block (Todd, 2026-12-12): "The first time you try to cross the ocean and get the
 * 'can't cross the ocean' message, a 'get the boat' quest should pop up, even if you didn't run the
 * quests in normal order. Getting the boat may be in an area you're not strong enough for yet; the
 * quest takes you there and you have to deal with it. Same with the airship: the first time lava
 * blocks you, you get a quest to go get the airship." (quests/engine.ts vehicleBlocked issues them.)
 */
export const ERRANDS: Record<'ship' | 'airship', { title: string; blurb: (npc: string, trade: string, town: string) => string }> = {
  ship: {
    title: 'Find a boat',
    blurb: (npc, trade, town) => `The open sea stopped the party. ${npc}, ${trade} of ${town}, builds ships. The road there may be hard going: deal with it.`,
  },
  airship: {
    title: 'Find the airship',
    blurb: (npc, trade, town) => `A sea of lava rings the Starforge's isle, and nothing crosses it but an airship. ${npc}, ${trade} of ${town}, has one. The road there may be hard going: deal with it.`,
  },
};
/** Quest id of a block's vehicle quest (a side quest: its key in QuestSave.side is 'vehicle:<id>'). */
export const errandId = (id: 'ship' | 'airship') => `side:vehicle:${id}`;

/**
 * Where a block's quest sends the party: the maker's town of the main quest (vehicleQuests). The
 * shipwright's town lies on the home side of the ocean; a party already across it (an old voyage, a
 * warp) is sent instead to the nearest town or port it can walk to (a port first), where a shipwright
 * also builds. The airship's sky captain is always the main quest's: the way there may need the ship
 * (a block on the way issues that quest too).
 */
export function errandTown(seed: number, id: 'ship' | 'airship', from: V3): Place {
  const vq = vehicleQuest(seed, id);
  if (id !== 'ship' || !crossesOcean(seed, from, vq.town.p, 300)) return vq.town;
  const near = placesOf(seed)
    .filter(q => q.kind === 'town' || q.kind === 'port')
    .map(q => ({ q, d: angle(from, q.p) * (q.kind === 'port' ? 1 : 1.5) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 16)
    .find(c => !crossesOcean(seed, from, c.q.p, 300));
  return near?.q ?? vq.town;
}

/**
 * Unlock a vehicle (a ship brings the canoe's water with it: lakes too). Returns true if it was new.
 */
export function unlock(v: Vehicles, id: VehicleId): boolean {
  const was = !!v[id];
  v[id] = 1;
  if (id === 'ship' || id === 'airship') v.canoe = 1;
  if (id === 'airship') v.ship = 1;
  return !was;
}

/**
 * Saves from before vehicles (2026-12-11): every save is looked at once. A vehicle is granted only
 * if the save is already past the point where it is given: its main quest claimed (or the story
 * done), or the party standing on water it could not otherwise be on, or across the ocean from home
 * (it sailed there in the free boat of old). Nobody is stranded; nobody skips a quest still ahead.
 */
export function migrateVehicles(seed: number, v: Vehicles | undefined, at: { chapter: number; done: boolean; pos: V3; under: WaterKind }): Vehicles {
  const out: Vehicles = { ...(v ?? {}) };
  if (out.m) return out;
  out.m = 1;
  for (const q of vehicleQuests(seed)) if (at.done || at.chapter >= q.leg) unlock(out, q.id);
  if (at.under === WaterKind.Lake) unlock(out, 'canoe');
  if (at.under === WaterKind.Ocean) unlock(out, 'ship');
  if (!out.ship && crossesOcean(seed, homeOf(seed).p, at.pos)) unlock(out, 'ship');
  return out;
}

/** What the maker says (the talk scene), and the reveal line. */
export function makerLines(id: VehicleId, town: string): { lines: string[]; reveal: string; detail: string } {
  if (id === 'canoe') return {
    lines: [
      `Heroes, is it? Then you'll want the lakes past ${town}. The edges you can wade, but the middle is over your heads.`,
      'I build the best canoes on this shore. Bit of a squeeze for four, mind. So I made this one a bit bigger.',
      'Cedar ribs, birch skin, four paddles. Keep to the lakes: the open sea would eat it whole.',
    ],
    reveal: 'You got the Canoe!',
    detail: 'Lakes are open now: the party paddles across them. Shallows and marsh you still wade. The open sea needs a ship.',
  };
  if (id === 'ship') return {
    lines: [
      `Crossing the sea? Not in that little canoe you won't. Come down to the ${town} yards.`,
      'I\'ve a keel laid and no one to sail her. Give my crew the night and she\'s yours.',
      '...',
      'There she is. Oak hull, two masts, sails white as gulls. Mind her, and she\'ll mind you.',
    ],
    reveal: 'You got the Ship!',
    detail: 'The open ocean is yours: the party sails across it. Seas have monsters of their own.',
  };
  return {
    lines: [
      `You're the ones who walked all this way? Then you've earned better than boots. Come up the tower, ${town}'s finest view.`,
      'Balloon of oiled silk, twin propellers, a deck that fits four. She flies over mountains, seas, the lot.',
      'Land her in a clearing or by a town and she waits for you. No monster has ever caught her up there.',
    ],
    reveal: 'You got the Airship!',
    detail: 'Far walks fly now: over mountains and oceans, no fights on the way. She lands in clearings and by towns.',
  };
}
