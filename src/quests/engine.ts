// The quest engine (docs/quests-design.md). Pure game logic: no DOM. The UI and main.ts talk to it
// through QuestSystem; it talks to the world through QuestWorld and to the economy through QuestEconomy.
import { exploreDest } from '../bigworld/exploremode';
import { familyOf } from '../palettes';
import { PLATEAU_SHARE, armoryVisited, capOneOff, foeLevel, gapShare, moduleState, partyLevel, partyPower, questXpMinutes, type Game } from '../economy';
import { armoryOf, armoryStepLabel, storyArmories } from '../bigworld/armories';
import { baseTerrain, danger, elevation, pinLandmarks, planet } from '../bigworld/gen';
import { waterKindAt } from '../bigworld/water';
import { placeById, STARFORGE_ID, STARFORGE_NAME } from '../bigworld/places';
import { legStops, storyRoute, wayRound, type RouteLeg } from '../bigworld/story-route';
import { ERRANDS, errandId, errandTown, MAKERS, migrateVehicles, vehicleQuests, vehicleStepLabel } from '../bigworld/vehicle-quests';
import { angle, dot, RADIUS, type V3 } from '../bigworld/sphere';
import type { QuestCall } from '../bigworld/quest-visit';
import type { WorldEvents } from '../bigworld/events';
import { economyAdapter, type QuestEconomy, type QuestWorld } from './adapter';
import { questAnalytics } from './analytics';
import { dayKey, localCalendar, weekKey, type Calendar } from './calendar';
import { generateBoard, generateDailies, generateWeeklies, makeQuest } from './generate';
import { beat, beatId, MAIN, mainQuest, type Beat, type MainStep } from './story';
import { ALL_CHAINS, chainByKey, chainKey } from './side';
import { placeFromLabel } from './cards';
import { nameKnown, unknownPhrase } from '../bigworld/known-names';
import { earnGems } from '../gems';
import { onQuestJobsBridge, questJobsBridge } from './jobs-bridge';
import {
  ACTIVE_ONLY, BOARD_RANGE, COUNTED_CAP, current, defaultSave, FAMILY_LANDS, FAMILY_NAMES, KINDS, MAX_BOARD_ACTIVE, MAX_SIDE_ACTIVE,
  OFFLINE_KILL_CAP, OFFLINE_KILL_SHARE, OFFLINE_PLACES_CAP, OFFLINE_TRAVEL_CAP, percent, QUEST_SAVE_VERSION, REACH_RADIUS, SOURCES, STORY_ROAD, STORY_SPINE,
  STREAK_MAX, STREAK_MILESTONES, STREAK_STEP, TAKEN_CAP,
  type BoardTown, type Objective, type ObjectiveKind, type Quest, type QuestSave, type RewardUnlock,
} from './types';

export interface QuestNotice { title: string; detail: string; tone?: 'loot' | 'level' | 'region' }
export interface ClaimResult { quest: Quest; xp: number; gold: number; gear?: { tier: number; equipped: boolean; gold: number }; gems: number; unlocks: RewardUnlock[] }

/** A progress signal from a world event (or offline credit). */
interface Signal {
  kind: ObjectiveKind;
  id?: string;
  regionId?: number;
  monsterType?: string;
  distance?: number;
  port?: boolean;
  amount?: number;
  offline?: boolean;
  /** Arrived by free fast travel: never completes deliveries or other targeted town steps. */
  fastTravel?: boolean;
  /** Quest interiors: reached the contact inside the place (or the grace below ran out). */
  inside?: boolean;
}

/**
 * Quest interiors (bigworld/quest-visit.ts): live, a step that names a place with an interior is
 * done inside it (talking to the contact), not on walking near it. Offline credit, the time-away walk
 * and fast travel complete it the old way. If the party lingers near the place this long (seconds,
 * live) without getting in, the step completes anyway: a quest can never stick at a door.
 */
const INSIDE_KINDS: ReadonlySet<ObjectiveKind> = new Set(['reach', 'landmark', 'town']);
export const INSIDE_GRACE = 120;
/** The grace counts only this close (tiles) to the place: lingering at its door, not passing in the region. */
const DOOR_NEAR = 10;

/** Main quest number of a story quest ('main:5' -> 5). */
export const mainN = (q: Quest) => Number(q.id.split(':')[1]) || 0;
/** A main quest step the road adds (a stop on the way, an armory, a vehicle's maker): not one of story.ts's own. */
const added = (o: Objective) => !!o.via || o.kind === 'armory' || o.kind === 'vehicle';
/** Which of story.ts's steps the quest is at (the added ones left out). */
const storyStep = (q: Quest) => q.steps.slice(0, q.step).filter(o => !added(o)).length;
/** An old save this close to its straight-road site (tiles, about a day's walk) finishes that quest where it was laid. */
const NEARLY_THERE = 80_000;
/** A vehicle quest from a block (vehicleBlocked): "Find a boat", "Find the airship". */
export const isErrand = (q: Quest) => q.source === 'side' && q.id.startsWith('side:vehicle:');

const PASSIVE_PLACES = new Set(['town', 'port', 'landmark', 'island', 'marvel']);
const POINT_RADIUS = 3;
const AREA_RADIUS = 150;
const TRAVEL_JUMP = 40;

export interface QuestOptions {
  economy?: QuestEconomy;
  now?: () => number;
  calendar?: Calendar;
  notify?: (n: QuestNotice) => void;
}

/** Load (and defensively clean) the quest save from the game, through the module-state mechanism. */
export function loadQuestSave(game: Game, now: number): QuestSave {
  const fresh = !game.modules?.quests;
  const st = moduleState<QuestSave>(game, 'quests', QUEST_SAVE_VERSION, defaultSave(now), migrateQuestSave);
  // First install: an away summary from before quests existed is never credited.
  if (fresh && game.pending) st.off = { kills: Math.floor(game.pending.kills) || 0, walked: Math.floor(game.pending.walked ?? 0) || 0 };
  const out = sanitize(st, now);
  hideSights(game, out.quests);
  inPaces(out.quests);
  // Landmarks were thinned (gen.ts landmarkKept): one an unfinished quest points at stays in the world.
  pinLandmarks(out.quests.filter(q => q.state !== 'claimed').flatMap(q => q.steps).flatMap(o => o.kind === 'landmark' && o.targetId ? [o.targetId] : []));
  return out;
}

/** Quests taken before 2026-12-24 name the landmark they send the party to: unname those not found yet. */
function hideSights(game: Game, quests: Quest[]) {
  for (const q of quests) {
    if (q.source !== 'board') continue;
    const o = q.steps.find(s => s.kind === 'landmark' && s.targetId);
    const name = o && /^(?:Reach|Escort the pilgrim to) (?!an unknown )(.+)$/.exec(o.label)?.[1];
    if (!o || !name || nameKnown(game, o.targetId!)) continue;
    // The save keeps no kind: the sea's sights read well enough as landmarks.
    const hide = (s: string) => s.replaceAll(name, unknownPhrase('landmark')).replaceAll(name.replace(/^The /, 'the '), unknownPhrase('landmark'));
    q.title = hide(q.title); q.blurb = hide(q.blurb);
    for (const s of q.steps) s.label = hide(s.label);
  }
}

/** Quests taken before 2026-12-26 give their distances in "tiles"; players read "paces". */
function inPaces(quests: Quest[]) {
  for (const q of quests) {
    if (!q.steps.some(s => s.kind === 'travel' || s.kind === 'ocean')) continue;
    for (const s of q.steps) s.label = s.label.replace(/^(Travel \d+|Cross \d+\+) tiles\b/, '$1 paces');
    q.blurb = q.blurb.replace(/\b(at least \d+) tiles of open sea/, '$1 paces of open sea');
  }
}

/** Migrations from older quest-save versions (v1 is the first; future versions add cases here). */
export function migrateQuestSave(old: Partial<QuestSave> & { version?: number }, from: number): Partial<QuestSave> {
  void old; void from;
  return {};
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const strs = (v: unknown, cap: number) => Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').slice(-cap) : [];
const isV3 = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every(isNum);

function cleanObjective(o: unknown): Objective | null {
  if (!o || typeof o !== 'object') return null;
  const x = o as Objective;
  if (!KINDS.includes(x.kind) || !isNum(x.count) || x.count <= 0) return null;
  if (x.p !== undefined && !isV3(x.p)) delete x.p;
  for (const k of ['monsterType', 'targetId', 'notId'] as const) if (x[k] !== undefined && typeof x[k] !== 'string') return null;
  for (const k of ['family', 'regionId', 'minDistance', 'near', 'tier'] as const) if (x[k] !== undefined && !isNum(x[k])) return null;
  if (x.kind === 'armory' && (!isNum(x.tier) || x.tier < 1)) return null;
  for (const k of ['port', 'distinct'] as const) if (x[k] !== undefined && typeof x[k] !== 'boolean') delete x[k];
  if (x.kind === 'vehicle' && x.vehicle !== 'canoe' && x.vehicle !== 'ship' && x.vehicle !== 'airship') return null;
  x.label = typeof x.label === 'string' ? x.label : x.kind;
  return x;
}

function cleanUnlocks(v: unknown): RewardUnlock[] {
  if (!Array.isArray(v)) return [];
  return v.filter((u): u is RewardUnlock => !!u && typeof u === 'object' &&
    ((u.type === 'unlockJob' && typeof u.jobId === 'string') || (u.type === 'flag' && typeof u.flag === 'string'))).slice(0, 20);
}

function cleanQuest(q: unknown): Quest | null {
  if (!q || typeof q !== 'object') return null;
  const x = q as Quest;
  if (typeof x.id !== 'string' || !SOURCES.includes(x.source) || !Array.isArray(x.steps)) return null;
  const steps = x.steps.map(cleanObjective);
  if (!steps.length || steps.some(s => !s)) return null;
  x.steps = steps as Objective[];
  x.step = isNum(x.step) ? Math.max(0, Math.min(x.steps.length, Math.floor(x.step))) : 0;
  x.have = isNum(x.have) ? Math.max(0, x.have) : 0;
  if (x.state !== 'active' && x.state !== 'ready') return null;
  if (x.step >= x.steps.length) x.state = 'ready';
  x.tier = isNum(x.tier) ? x.tier : 0;
  x.type = typeof x.type === 'string' ? x.type : x.source;
  x.title = typeof x.title === 'string' ? x.title : 'Quest';
  x.blurb = typeof x.blurb === 'string' ? x.blurb : '';
  // Refresh the route guidance for saves that already started the final quest.
  if (x.source === 'story' && x.id === 'main:9') {
    const story = mainQuest(9)!;
    x.blurb = story.blurb;
    const approach = x.steps.find(o => o.kind === 'reach' && o.targetId === STARFORGE_ID);
    if (approach) approach.label = story.steps.find(o => o.role === 'site')!.label.replace('{site}', STARFORGE_NAME);
  }
  x.reward = x.reward && typeof x.reward === 'object' ? x.reward : { xpMin: 1, goldMin: 1 };
  x.reward.xpMin = isNum(x.reward.xpMin) ? x.reward.xpMin : 1;
  x.reward.goldMin = isNum(x.reward.goldMin) ? x.reward.goldMin : 1;
  if (x.ids !== undefined) x.ids = strs(x.ids, 50);
  if (x.reward.unlocks !== undefined) x.reward.unlocks = cleanUnlocks(x.reward.unlocks);
  return x;
}

function sanitize(st: QuestSave, now: number): QuestSave {
  const d = defaultSave(now);
  const seen = new Set<string>();
  st.quests = (Array.isArray(st.quests) ? st.quests : []).map(cleanQuest).filter((q): q is Quest => !!q && !seen.has(q.id) && !!seen.add(q.id)).slice(0, 40);
  for (const k of ['dayKey', 'weekKey', 'journalMark', 'completed', 'claimed'] as const) if (!isNum(st[k])) st[k] = d[k];
  st.dailyIds = strs(st.dailyIds, 10); st.weeklyIds = strs(st.weeklyIds, 10);
  st.taken = strs(st.taken, TAKEN_CAP); st.counted = strs(st.counted, COUNTED_CAP);
  st.flags = strs(st.flags, 200); st.completedQuests = strs(st.completedQuests, 500); st.jobGrants = cleanUnlocks(st.jobGrants);
  st.typeCounts = st.typeCounts && typeof st.typeCounts === 'object' ? Object.fromEntries(Object.entries(st.typeCounts).filter(([, n]) => isNum(n))) : {};
  st.titles = strs(st.titles, 50); st.cosmetics = strs(st.cosmetics, 50); st.pendingBeats = strs(st.pendingBeats, 30);
  if (st.title !== null && typeof st.title !== 'string') st.title = null;
  if (st.tracked !== null && typeof st.tracked !== 'string') st.tracked = null;
  st.autopilot = st.autopilot === true;
  if (st.storyHold !== true) delete st.storyHold;
  const s = st.streak;
  st.streak = s && isNum(s.count) && isNum(s.lastDay) ? { count: Math.max(0, s.count), lastDay: s.lastDay, best: isNum(s.best) ? s.best : s.count } : d.streak;
  const sy = st.story;
  st.story = sy && isNum(sy.chapter) ? {
    // Old spines (v1, "The Sideways Star", 12 chapters) keep their number until start() places the
    // party on the current story (placeOnStory); the clamp only guards garbage.
    chapter: Math.max(0, Math.min(sy.v === STORY_SPINE ? MAIN.length : 12, Math.floor(sy.chapter))), done: sy.done === true, beats: strs(sy.beats, 100),
    ...(isNum(sy.v) ? { v: sy.v } : {}), ...(isNum(sy.road) ? { road: sy.road } : {}), ...(isV3(sy.from) ? { from: sy.from } : {}), ...(isNum(sy.placed) ? { placed: sy.placed } : {}), ...(sy.heart ? { heart: 1 as const } : {}),
  } : d.story;
  st.side = st.side && typeof st.side === 'object' ? st.side : {};
  for (const [k, v] of Object.entries(st.side)) if (v !== 'offered' && v !== 'active' && v !== 'done') delete st.side[k];
  // The side map must agree with the quest list (no stuck chains, no duplicate side quests).
  for (const [k, v] of Object.entries(st.side)) if (v === 'active' && !st.quests.some(q => q.id === `side:${k}`)) st.side[k] = 'offered';
  for (const q of st.quests) if (q.source === 'side') st.side[q.id.slice(5)] = 'active';
  if (st.quests.filter(q => q.source === 'story').length > 1) st.quests = st.quests.filter((q, i, a) => q.source !== 'story' || a.findIndex(x => x.source === 'story') === i);
  const o = st.off;
  st.off = o && isNum(o.kills) && isNum(o.walked) ? o : d.off;
  const b = st.board;
  st.board = b && typeof b.townId === 'string' && isV3(b.p) && isNum(b.regionId) ? b : null;
  return st;
}

/** What a quest asks for (type and each step's target), so the same errand from two boards matches. */
export const questKey = (q: Quest) =>
  q.type + '|' + q.steps.map(o => [o.kind, o.targetId ?? '', o.regionId ?? '', o.monsterType ?? '', o.minDistance ?? ''].join(':')).join('/');

/** How many danger levels the party's lands may pass a board quest's tier before it drops (dropOutgrown). */
export const STALE_GAP = 3;

export class QuestSystem {
  readonly st: QuestSave;
  private readonly eco: QuestEconomy;
  private readonly clock: () => number;
  private readonly cal: Calendar;
  private notify: (n: QuestNotice) => void;
  private offs: (() => void)[] = [];
  /** Optional host hook after a claim (world rev 7: a finished board, story or side quest tells of a place). */
  onClaimed: ((q: Quest) => void) | null = null;
  private lastPos: V3 | null = null;
  /** Quest interiors: live seconds each quest's gated step has spent near its place (INSIDE_GRACE). */
  private nearDoor = new Map<string, number>();
  private lastProx = 0;
  private ourBias: V3 | null = null;
  private boardCache: { key: string; offers: Quest[] } | null = null;
  /** Bumped on every state change (lets the UI skip redundant re-renders). */
  version = 0;

  constructor(readonly game: Game, readonly world: QuestWorld, opts: QuestOptions = {}) {
    this.eco = opts.economy ?? economyAdapter;
    this.clock = opts.now ?? Date.now;
    this.cal = opts.calendar ?? localCalendar;
    this.notify = opts.notify ?? (() => {});
    this.st = loadQuestSave(game, this.clock());
  }

  setNotify(fn: (n: QuestNotice) => void) { this.notify = fn; }

  /** Subscribe to world events, issue story/daily/weekly quests and credit any time away. */
  start() {
    const on = <K extends keyof WorldEvents>(k: K, fn: (e: WorldEvents[K]) => void) => this.offs.push(this.world.events.on(k, fn));
    on('kill', e => this.signal({ kind: 'kill', regionId: e.regionId, monsterType: e.monsterType }));
    on('sea_monster_killed', e => this.signal({ kind: 'sea_kill', regionId: e.regionId, monsterType: e.monsterType }));
    on('region_entered', e => { this.offerSide(e.regionId); this.presence(e.regionId); });
    on('landmark_reached', e => this.place('landmark', e.id, e.regionId, false, true));
    on('town_arrived', e => this.arrive(e, false));
    on('port_arrived', e => this.arrive(e, true));
    on('dungeon_cleared', e => { this.signal({ kind: 'dungeon', id: e.id, regionId: e.regionId }); this.signal({ kind: 'clear', id: e.id, regionId: e.regionId }); });
    on('wreck_cleared', e => { this.signal({ kind: 'wreck', id: e.id, regionId: e.regionId }); this.signal({ kind: 'clear', id: e.id, regionId: e.regionId }); });
    on('boss_defeated', e => this.signal({ kind: 'boss', id: `lair:${e.regionId}`, regionId: e.regionId }));
    on('ocean_crossed', e => this.signal({ kind: 'ocean', distance: e.distance }));
    on('shard_found', e => this.signal({ kind: 'shard', id: e.id }));
    on('vehicle_unlocked', e => this.syncVehicles(e.id));
    on('vehicle_blocked', e => { const r = this.vehicleBlocked(e.id, e.p); if (r) Object.assign(e, r); });
    this.offs.push(onQuestJobsBridge(() => this.flushJobGrants()));
    this.flushJobGrants();
    this.rollover();
    this.placeOnStory();
    this.migrateVehicles();
    this.reopenEnding();
    this.ensureStory();
    this.layRoad();
    if (this.mainQuest) this.dropMovedArmories(this.mainQuest);
    if (this.mainQuest && this.st.story.road === STORY_ROAD) { this.forgeTownSteps(this.mainQuest); this.armorySteps(this.mainQuest); this.vehicleSteps(this.mainQuest); }
    this.syncArmory();
    this.syncVehicles();
    if (!this.st.side['0']) this.st.side['0'] = 'offered';
    this.offerSide(this.world.region());
    this.syncOffline();
    this.dropOutgrown();
    this.lastPos = this.world.pos();
    this.presence();
    this.retrack();
    this.version++;
  }

  stop() {
    for (const off of this.offs) off();
    this.offs = [];
    this.applyBias(null);
  }

  // ---- queries ----------------------------------------------------------------------------
  get quests() { return this.st.quests; }
  byId(id: string) { return this.st.quests.find(q => q.id === id); }
  get tracked() { return this.st.tracked ? this.byId(this.st.tracked) ?? null : null; }
  get readyCount() { return this.st.quests.filter(q => q.state === 'ready').length; }
  get unreadBeats() { return this.st.pendingBeats.length; }
  /** Badge on the Quests tab: something to claim or a story beat to read. */
  get badge() { return this.readyCount > 0 || this.unreadBeats > 0; }
  activeOf(source: Quest['source']) { return this.st.quests.filter(q => q.source === source); }
  palette(regionId: number | undefined) { const p = regionId === undefined ? undefined : this.world.regions[regionId]?.palette; return p === undefined ? -1 : familyOf(p); }
  get today() { return dayKey(this.clock(), this.cal); }

  /** Streak that still counts today (a missed day shows 0). */
  get streak() {
    const s = this.st.streak;
    return s.lastDay >= this.today - 1 ? s.count : 0;
  }
  get streakBonus() { return Math.min(STREAK_MAX, STREAK_STEP * this.streak); }

  // ---- story beats ------------------------------------------------------------------------
  nextBeat(): Beat | null {
    while (this.st.pendingBeats.length) {
      const b = beat(this.st.pendingBeats[0]);
      if (b) return b;
      this.st.pendingBeats.shift();
    }
    return null;
  }
  readBeat(id: string) {
    this.st.pendingBeats = this.st.pendingBeats.filter(b => b !== id);
    if (!this.st.story.beats.includes(id)) this.st.story.beats.push(id);
    this.version++;
  }
  private queueBeat(id: string) {
    if (beat(id) && !this.st.story.beats.includes(id) && !this.st.pendingBeats.includes(id)) this.st.pendingBeats.push(id);
  }

  /**
   * The party has outlevelled quests of danger level `tier` (Todd 2026-12-22: old quests that are easy
   * and pay next to nothing should disappear): foes there pay under PLATEAU_SHARE of their XP. A tier is
   * a floored level, so its top end (tier + 1) is what counts; quests of the party's own lands stay.
   */
  private outlevelled(tier: number) { return gapShare(partyLevel(this.game) - foeLevel(tier + 1)) < PLATEAU_SHARE; }
  /** A board quest's level: its own, or that of the lands its next stop is in when those are harder. */
  private questTier(q: Quest) {
    const at = current(q)?.p;
    return Math.max(q.tier, at ? Math.floor(this.world.levelAt(at)) : 0);
  }
  /** Side chains on offer; none while the party stands in lands it has outlevelled (they pay by where it stands), all back in harder ones. */
  sideOffers() { return this.outlevelled(this.tierHere()) ? [] : ALL_CHAINS.filter(c => this.st.side[chainKey(c)] === 'offered'); }

  // ---- issuing ----------------------------------------------------------------------------
  private tierHere() { return Math.max(0, Math.floor(this.world.levelAt(this.world.pos()))); }

  private issue(q: Quest, track = false) {
    q.acceptedAt = this.clock();
    this.st.quests.push(q);
    this.resolveStep(q);
    questAnalytics.quest('quest_accept', q);
    if (track || !this.tracked) this.st.tracked = q.id;
    this.presence();
    this.version++;
  }

  /** Daily/weekly refresh at local midnight / local Monday midnight. Rolls forward only. */
  rollover() {
    const now = this.clock();
    const d = dayKey(now, this.cal), w = weekKey(now, this.cal);
    let changed = false;
    if (d > this.st.dayKey) {
      this.st.quests = this.st.quests.filter(q => q.source !== 'daily' || q.state === 'ready');
      this.st.dayKey = d;
      const fresh = generateDailies(this.world.seed, d);
      this.st.dailyIds = fresh.map(q => q.id);
      for (const q of fresh) { q.tier = this.tierHere(); this.issue(q); }
      changed = true;
    }
    if (w > this.st.weekKey) {
      this.st.quests = this.st.quests.filter(q => q.source !== 'weekly' || q.state === 'ready');
      this.st.weekKey = w;
      const fresh = generateWeeklies(this.world.seed, w);
      this.st.weeklyIds = fresh.map(q => q.id);
      for (const q of fresh) { q.tier = this.tierHere(); this.issue(q); }
      changed = true;
    }
    if (changed) { this.retrack(); this.version++; }
    return changed;
  }

  /** The main story's route for this world (design §12). */
  get route(): RouteLeg[] { return storyRoute(this.world.seed); }

  private mainStep(st: MainStep, leg: RouteLeg): Omit<Objective, never> {
    const place = st.role === 'giver' || st.role === 'return' ? leg.giver : leg.site;
    const label = st.label.replace('{site}', leg.site.name).replace('{giver}', leg.giver.name);
    // The boss fight is a dungeon clear (active only: never from offline credit); the rest are walks.
    return st.role === 'boss'
      ? { kind: 'dungeon', count: 1, targetId: place.id, p: place.p, label }
      : { kind: 'reach', count: 1, targetId: place.id, p: place.p, label };
  }

  /** The leg's stops on the road round the globe (story-route.ts via), before its own places. */
  private viaSteps(leg: RouteLeg): Objective[] {
    return leg.via.map(q => ({ kind: 'reach', count: 1, targetId: q.id, p: q.p, label: `Follow the forge-road to ${q.name}`, via: true }));
  }

  /**
   * The big towns round the Starforge (Todd 2026-12-26: "visiting all the big towns around the Star forge
   * before we go to it"): stops of the last quest, before its last town, or before the forge itself for a
   * save already past that town. Idempotent: an active quest from an older save gets the ones it lacks on
   * load, unless it is past the last town and nearly at the forge.
   */
  private forgeTownSteps(q: Quest) {
    const leg = this.route[mainN(q) - 1];
    if (q.source !== 'story' || q.state !== 'active' || !leg?.ring) return;
    const missing = leg.ring.filter(t => !q.steps.some(o => o.targetId === t.id));
    if (!missing.length) return;
    let at = q.steps.findIndex((o, k) => k >= q.step && o.targetId === leg.giver.id);
    if (at < 0) {
      at = q.steps.findIndex((o, k) => k >= q.step && o.kind === 'reach' && o.targetId === leg.site.id);
      if (at < 0 || angle(this.world.pos(), leg.site.p) * RADIUS < NEARLY_THERE) return;
    }
    q.steps.splice(at, 0, ...missing.map((t): Objective => ({ kind: 'reach', count: 1, targetId: t.id, p: t.p, label: `Visit ${t.name}, near the Starforge`, via: true })));
    if (at === q.step) { q.have = 0; q.milestone = 0; }
  }

  /**
   * Saves from when the story ran straight to the antipode (before 2026-12-22): the main quest under way
   * is laid again on the road round the globe, keeping the steps already done and leaving out stops nearer
   * home than the party is. One at its site, on the way back, or nearly there is finished where it was;
   * the next quest joins the new road (ensureStory).
   */
  private layRoad() {
    const s = this.st.story, q = this.mainQuest;
    if (s.road === STORY_ROAD || !q) return;
    const m = mainQuest(mainN(q)), leg = this.route[mainN(q) - 1];
    if (!m || !leg || q.state !== 'active') return;
    if (leg.spec.tiles === undefined) {
      const at = storyStep(q), pos = this.world.pos(), here = wayRound(this.world.seed, pos);
      if (at > m.steps.findIndex(x => x.role === 'site')) return;
      const site = q.steps.find(o => o.kind === 'dungeon')?.p;
      if (site && angle(pos, site) * RADIUS < NEARLY_THERE) return;
      const via = this.viaSteps(leg).filter(o => wayRound(this.world.seed, o.p!) > here);
      q.steps.splice(q.step, q.steps.length, ...via, ...m.steps.slice(at).map(x => this.mainStep(x, leg)));
      q.have = 0; q.milestone = 0;
    }
    s.road = STORY_ROAD;
  }

  private ensureStory() {
    const s = this.st.story;
    if (s.done || this.st.quests.some(q => q.source === 'story')) return;
    const m = MAIN[s.chapter];
    if (!m) { s.done = true; return; }
    const leg = this.route[m.n - 1];
    const tier = Math.max(0, Math.floor(this.world.levelAt(leg.site.p)));
    const q = makeQuest(`main:${m.n}`, 'story', 'story', m.title, m.blurb, tier, [...this.viaSteps(leg), ...m.steps.map(st => this.mainStep(st, leg))], { ...m.reward });
    s.road = STORY_ROAD;
    this.forgeTownSteps(q);
    this.armorySteps(q);
    this.vehicleSteps(q);
    s.from = this.world.pos();
    this.queueBeat(beatId(m.n, 'intro'));
    this.issue(q, !this.tracked || this.tracked.source !== 'board');
    this.steerStory();
  }

  /**
   * Armories on the main quest (Todd, 2026-12-11): "your next quest objective will be to visit the
   * next level armory". Every armory this quest's stretch of road passes (storyArmories), and any an
   * earlier quest led past that the party still has not walked into, become 'armory' steps, in tier
   * order, each at its own town's stop or before the first step that lies farther out than it. Idempotent: an active quest
   * from an older save gets its missing armory steps on load; tiers already visited are skipped.
   */
  private armorySteps(q: Quest) {
    if (q.source !== 'story' || q.state !== 'active') return;
    const n = mainN(q), seed = this.world.seed, visited = armoryVisited(this.game);
    const owned = storyArmories(seed, this.route.map(l => legStops(l).map(p => p.p))).slice(0, n).flat();
    const has = new Set(q.steps.filter(o => o.kind === 'armory').map(o => o.tier));
    let from = q.step;
    for (const tier of owned) {
      if (tier <= visited) continue;
      if (has.has(tier)) { from = Math.max(from, q.steps.findIndex(o => o.kind === 'armory' && o.tier === tier) + 1); continue; }
      const a = armoryOf(seed, tier);
      if (!a) continue;
      const way = wayRound(seed, a.place.p);
      // In a town the road stops at anyway: right before that stop. Else before the first one farther out.
      let at = q.steps.findIndex((o, k) => k >= from && o.targetId === a.place.id);
      if (at < 0) at = q.steps.findIndex((o, k) => k >= from && o.kind !== 'armory' && !!o.p && wayRound(seed, o.p) > way);
      if (at < 0) at = q.steps.length;
      q.steps.splice(at, 0, { kind: 'armory', count: 1, tier, targetId: a.place.id, p: a.place.p, label: armoryStepLabel(tier, a.place.name) });
      if (at === q.step) { q.have = 0; q.milestone = 0; }
      from = at + 1;
    }
  }

  /**
   * Armories are picked from the road, so a new layout moves them (2026-12-22). A saved step for a town that is no
   * longer that tier's armory can never be done: the party walked in and out of it for ever (Todd 2026-12-23,
   * Hearthstead). It is dropped; armorySteps adds the real one to the quest whose road passes it.
   */
  private dropMovedArmories(q: Quest) {
    if (q.state !== 'active') return;
    for (let k = q.steps.length - 1; k >= q.step; k--) {
      const o = q.steps[k], a = o.kind === 'armory' && armoryOf(this.world.seed, o.tier!);
      if (!a || a.place.id === o.targetId) continue;
      // The quest's last step: there is nothing after it to go on to, so it leads to the real armory.
      if (q.steps.length === q.step + 1) { Object.assign(o, { targetId: a.place.id, p: a.place.p, label: armoryStepLabel(a.tier, a.place.name) }); continue; }
      q.steps.splice(k, 1);
      if (k === q.step) { q.have = 0; q.milestone = 0; }
    }
  }

  /** An armory step is done once the party has walked into that armory (now or before). */
  private syncArmory() {
    const visited = armoryVisited(this.game);
    for (let guard = 0; guard < 16; guard++) {
      const q = this.st.quests.find(x => x.state === 'active' && current(x)?.kind === 'armory' && (current(x)!.tier ?? 99) <= visited);
      if (!q) return;
      this.bump(q, 1, false);
    }
  }

  /**
   * Saves from before the distance-ring story (spine v1) are placed on it once, by where the party
   * is and how strong it is (design §12.6): tutorial done for anyone who has left home, and every
   * leg whose site is no farther out than the party and no more dangerous than it can handle is
   * counted as done. Nothing is paid for skipped quests; the old story's titles and flags stay.
   */
  private placeOnStory() {
    const s = this.st.story;
    if (s.v === STORY_SPINE) return;
    const seed = this.world.seed, pos = this.world.pos(), here = wayRound(seed, pos);
    const P = partyPower(this.game), spawn = planet(seed).spawn;
    let ch = s.chapter > 0 || s.done || here > 0.003 ? 3 : 0;
    const route = this.route;
    for (let k = ch; k < route.length - 1; k++) {
      const site = route[k].site;
      if (wayRound(seed, site.p) <= here + 0.01 && danger(seed, site.p, spawn) <= P + 0.3) ch = k + 1;
      else break;
    }
    this.st.quests = this.st.quests.filter(q => q.source !== 'story');
    this.st.pendingBeats = this.st.pendingBeats.filter(b => beat(b));
    this.st.story = { chapter: ch, done: false, beats: s.beats, v: STORY_SPINE, road: STORY_ROAD, placed: this.clock() };
    // The class-change trial is main quest 5 now; a party placed past it has earned its flag.
    if (ch >= 5) this.grantUnlock({ type: 'flag', flag: 'quest:proof_of_courage' });
    if (this.st.tracked && !this.byId(this.st.tracked)) this.st.tracked = null;
    this.version++;
  }

  /**
   * Vehicles on the main quest (bigworld/vehicle-quests.ts): the quest that brings the canoe, ship or
   * airship starts with a walk to its maker's town and a talk there. Idempotent: an active quest from
   * an older save gets its missing step on load; a vehicle the party already has adds none.
   */
  private vehicleSteps(q: Quest) {
    if (q.source !== 'story' || q.state !== 'active') return;
    const have = this.game.world?.vehicles ?? {};
    const n = mainN(q);
    let at = q.step;
    for (const v of vehicleQuests(this.world.seed)) {
      if (v.leg > n || have[v.id] || q.steps.some(o => o.kind === 'vehicle' && o.vehicle === v.id)) continue;
      q.steps.splice(at, 0, { kind: 'vehicle', count: 1, vehicle: v.id, targetId: v.town.id, p: v.town.p, label: vehicleStepLabel(v.id, v.town.name) });
      if (at === q.step) { q.have = 0; q.milestone = 0; }
      at++;
    }
  }

  /**
   * Saves from before vehicles (vehicle-quests.ts migrateVehicles), once, after the story is placed:
   * grant what the save is already past, so no step is issued for it. The ground under the party is
   * read from the base terrain (sea and coast; cheap: no hydrology at load).
   */
  private migrateVehicles() {
    const w = this.game.world;
    if (!w || w.vehicles?.m || !Array.isArray(w.p)) return;
    const seed = this.world.seed, pos = this.world.pos();
    const under = waterKindAt(seed, pos, q => baseTerrain(seed, q), q => elevation(seed, q));
    w.vehicles = migrateVehicles(seed, w.vehicles, { chapter: this.st.story.chapter, done: this.st.story.done, pos, under });
  }

  /** Side quests that take a slot of MAX_SIDE_ACTIVE (a vehicle quest from a block does not). */
  sideSlots() { return this.activeOf('side').filter(q => !isErrand(q)).length; }

  /**
   * Stopped for want of a vehicle (world.ts: the open sea without a ship, the Molten Sea without the
   * airship; offline.ts the same on the walk away). The first time, that vehicle's quest is issued
   * (vehicle-quests.ts ERRANDS: "Find a boat", "Find the airship") with one step, talk to the maker,
   * at errandTown; it is tracked and the party heads there (Go), whatever lands lie on the way. Never
   * when the party has the vehicle; never twice (an open one is headed for again; one done is done,
   * saved in QuestSave.side as 'vehicle:<id>'); and when the main quest is already on its way to that
   * maker (its vehicle step), that quest is the one headed for. Returns what the message should say.
   */
  vehicleBlocked(id: 'ship' | 'airship', at?: V3): { quest: string; town: string; fresh: boolean; tracked: boolean } | null {
    const w = this.game.world;
    if (!w || w.vehicles?.[id] || (id === 'ship' && w.vehicles?.airship)) return null;
    const seed = this.world.seed, here = at ?? this.world.pos();
    const townOf = (o: Objective) => (o.targetId ? placeById(seed, o.targetId)?.name : undefined) ?? MAKERS[id].npc;
    const main = this.mainQuest, mo = main?.state === 'active' ? current(main) : undefined;
    if (main && mo?.kind === 'vehicle' && mo.vehicle === id) return { quest: main.title, town: townOf(mo), fresh: false, tracked: this.heading(main) };
    // Already issued: said again, never re-imposed (the player may have stopped it on purpose).
    const key = `vehicle:${id}`, qid = errandId(id), open = this.byId(qid);
    if (open) {
      const o = current(open);
      if (open.state !== 'active' || !o) return null;
      return { quest: open.title, town: townOf(o), fresh: false, tracked: this.heading(open) };
    }
    if (this.st.side[key] === 'done') return null;
    const town = errandTown(seed, id, here), m = MAKERS[id], e = ERRANDS[id];
    const tier = Math.max(0, Math.floor(this.world.levelAt(town.p)));
    const step: Objective = { kind: 'vehicle', count: 1, vehicle: id, targetId: town.id, p: town.p, label: vehicleStepLabel(id, town.name) };
    const q = makeQuest(qid, 'side', 'vehicle', e.title, e.blurb(m.npc, m.trade, town.name), tier, [step], { xpMin: 10, goldMin: 10 });
    this.st.side[key] = 'active';
    this.issue(q, true);
    // "The quest takes you there": Go, unless the party is exploring an area (the player's own choice).
    const dest = this.world.destination?.(), exploring = exploreDest(dest?.id);
    let tracked = false;
    if (!exploring) {
      this.st.autopilot = true;
      delete this.st.storyHold;
      if (dest) this.world.setDestination?.(null);
      this.steerStory();
      const farm = (w as { farm?: boolean }).farm === true;
      if (!farm) this.applyBias(this.target());
      tracked = this.heading(q);
    }
    this.version++;
    return { quest: q.title, town: town.name, fresh: true, tracked };
  }

  /**
   * The walk to a block's vehicle quest (vehicleBlocked): while it is tracked with Go on, the party
   * walks to the maker's town and holds there for the talk (world.ts startVehicleScene), as the main
   * quest's own vehicle step does. A walk the player chose since is left alone. True while it steers.
   */
  private steerErrand(): boolean {
    const w = this.world, t = this.tracked;
    if (!this.st.autopilot || this.st.storyHold || !t || t.state !== 'active' || !isErrand(t)) return false;
    const o = current(t);
    if (!o || o.kind !== 'vehicle' || !o.p || !o.targetId) return false;
    const cur = w.destination!();
    if (cur && !cur.story) return true;
    if (cur?.id === o.targetId && cur.vehicle === o.vehicle && !cur.then?.length) return true;
    const name = placeById(this.world.seed, o.targetId)?.name ?? o.label;
    w.setDestination!({ id: o.targetId, name, p: o.p, story: true, hold: true, vehicle: o.vehicle });
    return true;
  }

  /** A vehicle step is done once the party has that vehicle (given live, or granted to an older save). */
  syncVehicles(got?: 'canoe' | 'ship' | 'airship') {
    const have: Record<string, unknown> = { ...(this.game.world?.vehicles ?? {}) };
    if (got) have[got] = 1;
    for (let guard = 0; guard < 8; guard++) {
      const q = this.st.quests.find(x => x.state === 'active' && current(x)?.kind === 'vehicle' && !!have[current(x)!.vehicle!]);
      if (!q) return;
      this.bump(q, 1, false);
    }
  }

  /**
   * A dungeon step whose dungeon the party has already cleared (beaten live before the step came up,
   * or a credit lost to an older build) is done: the party is never sent to a finished place, where
   * nothing could complete it and it walked into the door again and again (Todd 2026-12-13).
   * Not the Starforge: it opens again, and the story ends only with the Heart beaten for it (Todd 2026-12-28:
   * "immediately my quest ended ... I hadn't finished the actual game yet"). An earlier win there is taken back.
   */
  syncCleared() {
    const ints = this.game.world?.interiors;
    if (!ints) return;
    for (let guard = 0; guard < 8; guard++) {
      const q = this.st.quests.find(x => { const o = x.state === 'active' ? current(x) : undefined; return o?.kind === 'dungeon' && !!o.targetId && !!ints[o.targetId]?.b; });
      if (!q) return;
      if (q.source === 'story' && current(q)!.targetId === STARFORGE_ID) { this.wakeHeart(); continue; }
      this.bump(q, 1, false);
    }
  }

  /** The Hollow Heart itself waits in the Starforge again (no echo of it); a round already finished starts over, captains and all. */
  private wakeHeart() {
    const r = this.game.world?.interiors?.[STARFORGE_ID];
    if (!r) return;
    if (r.rb) { r.f = 0; delete r.mf; delete r.lk; }
    delete r.b; delete r.rb; delete r.rd;
  }

  /**
   * Once per save: a story that ended on an old win, the party only just inside the nine halls and the Heart in them
   * not beaten, gets its last step back. (Those halls are layout `lv` 2, starforge-interior.ts FORGE_REV. Only such
   * saves have them on record here: the builds before this one that had them went to internal testing alone. `rd`: walked in again since; a save closed in
   * the old forge right after a true win gets `lv` on load, but no `rd`.)
   */
  private reopenEnding() {
    const s = this.st.story, r = this.game.world?.interiors?.[STARFORGE_ID], m = MAIN[MAIN.length - 1], id = `main:${m.n}`;
    if (s.heart) return;
    s.heart = 1;
    const open = this.byId(id);
    if (!r || (r.lv ?? 1) < 2 || r.rd === undefined || r.rb || !(open ? open.state === 'ready' : s.done)) return;
    this.wakeHeart();
    const leg = this.route[m.n - 1], steps = m.steps.map(x => this.mainStep(x, leg));
    const q = open ?? makeQuest(id, 'story', 'story', m.title, m.blurb, Math.max(0, Math.floor(this.world.levelAt(leg.site.p))), steps, { ...m.reward });
    q.state = 'active'; q.step = q.steps.length - 1; q.have = 0;
    s.done = false; s.chapter = m.n - 1; s.road = STORY_ROAD;
    this.st.completedQuests = this.st.completedQuests.filter(x => x !== id);
    const again = [beatId(m.n, m.steps.length - 1), beatId(m.n, 'outro')];
    s.beats = s.beats.filter(b => !again.includes(b));
    this.st.pendingBeats = this.st.pendingBeats.filter(b => !again.includes(b));
    if (!open) this.issue(q, true);
  }

  /** Main quests are never gated on Renown any more (the distance rings gate them); kept for the UI. */
  storyGate(): { n: number; title: string; renown: number } | null {
    return null;
  }

  /** The active main quest, if any. */
  get mainQuest() { return this.st.quests.find(q => q.source === 'story') ?? null; }

  /**
   * Story "Walk there" (design §12.2): the party heads for the main quest's next place on its own,
   * live and offline, unless the player has sent it somewhere else. The walk chains through the
   * remaining walking steps up to the boss door (the fight itself waits for the player).
   */
  steerStory() {
    const w = this.world;
    if (!w.setDestination || !w.destination) return;
    if (this.steerErrand()) return;
    const q = this.mainQuest, o = q && q.state === 'active' ? current(q) : undefined;
    const cur = w.destination();
    if (!q || !o?.p || !o.targetId) { if (cur?.story) w.setDestination(null); return; }
    if (cur && !cur.story) return;
    // Heading to another quest (its Go button): the story's walk steps aside until that is done.
    const t = this.tracked;
    if (this.st.storyHold || (this.st.autopilot && t && t !== q && this.target(t))) { if (cur?.story) w.setDestination(null); return; }
    // Standing at a walking step's place: nothing to steer (the step completes). A boss door is
    // held instead: the party parks there and waits for the player.
    if (o.kind !== 'dungeon' && o.kind !== 'armory' && o.kind !== 'vehicle' && !this.gated(o) && angle(w.pos(), o.p) * RADIUS <= REACH_RADIUS / 2) { if (cur?.story) w.setDestination(null); return; }
    const chain: { id: string; name: string; p: V3; hold?: boolean; armory?: number; vehicle?: 'canoe' | 'ship' | 'airship' }[] = [];
    for (let k = q.step; k < q.steps.length; k++) {
      const x = q.steps[k];
      if (!x.p || !x.targetId) break;
      // An armory stop is held too: the party walks into the town and its armory (world.ts), live;
      // away, it waits there for you to shop (offline.ts). So is a maker's town (vehicle step): the
      // party walks in and the talk plays (world.ts).
      const arm = x.kind === 'armory' ? x.tier : undefined;
      const veh = x.kind === 'vehicle' ? x.vehicle : undefined;
      const town = placeById(w.seed, x.targetId)?.name;
      const name = arm ? `${town ?? 'The'} armory` : town ?? x.label;
      const hold = x.kind === 'dungeon' || !!arm || !!veh;
      const last = chain[chain.length - 1];
      if (last?.id === x.targetId) { if (hold) last.hold = true; if (arm) { last.armory = arm; last.name = name; } if (veh) last.vehicle = veh; }
      else chain.push({ id: x.targetId, name, p: x.p, ...(hold ? { hold } : {}), ...(arm ? { armory: arm } : {}), ...(veh ? { vehicle: veh } : {}) });
      if (hold) break;
    }
    if (!chain.length) return;
    if (cur?.id === chain[0].id && !!cur.hold === !!chain[0].hold && cur.armory === chain[0].armory && cur.vehicle === chain[0].vehicle && (cur.then?.length ?? 0) === chain.length - 1) return;
    const [first, ...then] = chain;
    w.setDestination({ ...first, story: true, ...(then.length ? { then } : {}) });
  }

  /** Offer a family's side chain the first time the party enters those lands. */
  private offerSide(regionId: number) {
    const f = this.palette(regionId);
    if (f < 0) return;
    for (const chain of ALL_CHAINS) {
      const key = chainKey(chain);
      if (chain.family !== f || this.st.side[key]) continue;
      this.st.side[key] = 'offered';
      if (!this.outlevelled(this.tierHere())) this.notify({ title: `Side quest: ${chain.title}`, detail: `New in the ${FAMILY_NAMES[f]} lands. See Quests.`, tone: 'region' });
      this.version++;
    }
  }

  /** Start a side questline by key (biome chains use their family number). */
  startSide(key: string | number) {
    const k = String(key);
    const chain = chainByKey(k);
    if (!chain || this.st.side[k] !== 'offered' || this.byId(`side:${k}`)) return false;
    if (this.sideSlots() >= MAX_SIDE_ACTIVE) return false;
    this.st.side[k] = 'active';
    const type = k.startsWith('job:') ? 'job_trial' : 'side';
    this.issue(makeQuest(`side:${k}`, 'side', type, chain.title, chain.blurb, this.tierHere(), chain.steps.map(o => ({ ...o })), structuredClone(chain.reward)), true);
    return true;
  }

  /**
   * What an offered side chain would pay if started here and now: the same numbers `claim` grants
   * for the quest `startSide` issues (tier = where the party stands). Null for an unknown chain.
   */
  sideRewardPreview(key: string | number) {
    const k = String(key);
    const chain = chainByKey(k);
    if (!chain) return null;
    const type = k.startsWith('job:') ? 'job_trial' : 'side';
    return this.rewardFor(makeQuest(`side:${k}`, 'side', type, chain.title, chain.blurb, this.tierHere(), chain.steps.map(o => ({ ...o })), structuredClone(chain.reward)));
  }

  // ---- boards -----------------------------------------------------------------------------
  /** The current board: its town, today's offers not yet taken, and whether the party is close enough. */
  board() {
    const b = this.st.board;
    if (!b) return null;
    // Never earlier than the last rolled day: a clock set back can't conjure a fresh board.
    const day = Math.max(this.today, this.st.dayKey);
    const key = `${b.townId}:${day}`;
    if (this.boardCache?.key !== key) this.boardCache = { key, offers: generateBoard(this.world, b, day) };
    const taken = new Set(this.st.taken);
    // Another day's board (or another town's) can roll the same errand again: hide offers that
    // match a quest already active (same type and the same targets), so it can't be taken twice.
    const active = new Set(this.st.quests.filter(q => q.state === 'active').map(questKey));
    const offers = this.boardCache.offers.filter(o => !taken.has(o.id) && !this.byId(o.id) && !active.has(questKey(o)) && !this.outlevelled(this.questTier(o)));
    const distance = Math.round(angle(this.world.pos(), b.p) * RADIUS);
    return { town: b, offers, distance, inRange: distance <= BOARD_RANGE, full: this.activeOf('board').length >= MAX_BOARD_ACTIVE };
  }

  /** The party reads the notices on the board (the Quests panel shows them): places they name are known by name. */
  readNotices(): boolean {
    const b = this.board();
    let news = false;
    if (!b?.inRange) return news;
    for (const o of b.offers.flatMap(q => q.steps)) if (o.targetId && o.kind !== 'landmark' && this.world.heardOf?.(o.targetId)) news = true;
    return news;
  }

  accept(offerId: string) {
    const b = this.board();
    const offer = b?.offers.find(o => o.id === offerId);
    if (!b || !offer || !b.inRange || b.full) return false;
    const q: Quest = structuredClone(offer);
    this.st.taken.push(q.id);
    if (this.st.taken.length > TAKEN_CAP) this.st.taken.splice(0, this.st.taken.length - TAKEN_CAP);
    this.issue(q, true);
    return true;
  }

  abandon(id: string) {
    const q = this.byId(id);
    if (!q || (q.source !== 'board' && q.source !== 'side') || q.state !== 'active') return false;
    questAnalytics.quest('quest_abandon', q, { step: q.step, percent: percent(q) });
    this.st.quests = this.st.quests.filter(x => x !== q);
    if (q.source === 'side') this.st.side[id.slice(5)] = 'offered';
    this.retrack();
    this.version++;
    return true;
  }

  /**
   * Board quests the party has far outgrown drop on their own (Todd 2026-12-16: an old "escort the
   * pilgrim" errand from the starting lands sat in the tracker for days). A quest drops once the lands
   * the party stands in are STALE_GAP danger levels past the quest's own (~10+ hero levels), so one
   * whose next stop lies in the party's own lands is kept. It also drops once the party itself has
   * outlevelled it, wherever it stands (outlevelled). Story, side, daily and weekly quests never drop.
   */
  dropOutgrown() {
    const board = this.st.quests.filter(q => q.source === 'board' && q.state === 'active');
    if (!board.length) return 0;
    const here = this.tierHere();
    let n = 0;
    for (const q of board) {
      const tier = this.questTier(q);
      if ((here - tier < STALE_GAP && !this.outlevelled(tier)) || !this.abandon(q.id)) continue;
      n++;
      this.notify({ title: 'Quest dropped', detail: `${q.title} · your party has outgrown it` });
    }
    return n;
  }

  // ---- progress ---------------------------------------------------------------------------
  private matches(o: Objective, s: Signal) {
    if (o.kind !== s.kind) return false;
    if (s.offline && ACTIVE_ONLY.has(o.kind)) return false;
    if (o.targetId !== undefined && o.targetId !== s.id) return false;
    if (!s.offline && !s.inside && !s.fastTravel && this.gated(o)) return false;
    if (o.notId !== undefined && o.notId === s.id) return false;
    if (o.monsterType !== undefined && o.monsterType.toLowerCase() !== (s.monsterType ?? '').toLowerCase()) return false;
    if (o.regionId !== undefined && o.regionId !== s.regionId) return false;
    if (o.family !== undefined && this.palette(s.regionId) !== o.family) return false;
    if (o.port && !s.port) return false;
    if (s.fastTravel && o.kind === 'town' && (o.targetId !== undefined || o.notId !== undefined)) return false;
    if (o.minDistance !== undefined && (s.distance ?? 0) < o.minDistance) return false;
    return true;
  }

  private signal(s: Signal) {
    for (const q of [...this.st.quests]) {
      if (q.state !== 'active') continue;
      const o = current(q);
      if (!o || !this.matches(o, s)) continue;
      if (o.distinct && s.id) {
        q.ids ??= [];
        if (q.ids.includes(s.id)) continue;
        q.ids.push(s.id);
      }
      this.bump(q, s.amount ?? 1, !!s.offline);
    }
  }

  private bump(q: Quest, n: number, offline: boolean) {
    const o = current(q);
    if (!o || n <= 0) return;
    q.have = Math.min(o.count, q.have + n);
    if (offline) q.offline = true;
    const pct = percent(q);
    if (pct >= 50 && (q.milestone ?? 0) < 50 && o.count > 1) {
      q.milestone = 50;
      questAnalytics.quest('quest_progress', q, { step: q.step, percent: 50 });
    }
    if (q.have >= o.count) this.advance(q);
    this.version++;
  }

  private advance(q: Quest) {
    questAnalytics.quest('quest_progress', q, { step: q.step, percent: 100 });
    if (q.source === 'story' && !added(q.steps[q.step])) this.queueBeat(beatId(mainN(q), storyStep(q)));
    q.step++;
    q.have = 0;
    q.milestone = 0;
    delete q.ids;
    if (q.step >= q.steps.length) {
      q.state = 'ready';
      this.st.completed++;
      questAnalytics.quest('quest_complete', q, { offline: !!q.offline });
      if (q.source === 'daily') this.dailyDone();
      this.notify({ title: 'Quest complete!', detail: `${q.title} · ready to claim in Quests`, tone: 'level' });
      // A vehicle quest done (the ship on the way to the airship): on with the other one still open.
      if (isErrand(q) && this.st.tracked === q.id) { const next = this.st.quests.find(x => x.state === 'active' && isErrand(x)); if (next) { this.st.tracked = next.id; this.steerStory(); } }
    } else {
      this.resolveStep(q);
      this.notify({ title: q.title, detail: `Next: ${q.steps[q.step].label}` });
      this.presence();
      if (q.source === 'story') this.steerStory();
    }
  }

  /** Streak: a completed daily on consecutive local days (docs §2.2). */
  private dailyDone() {
    const s = this.st.streak, day = this.today;
    if (day <= s.lastDay) return; // same day, or the clock went backwards
    s.count = s.lastDay === day - 1 ? s.count + 1 : 1;
    s.lastDay = day;
    s.best = Math.max(s.best, s.count);
    const q = this.st.quests.find(x => x.source === 'daily' && x.state === 'ready');
    questAnalytics.track('daily_streak', { quest_id: q?.id ?? `d:${day}`, quest_type: q?.type ?? 'daily', danger_tier: q?.tier ?? 0, source: 'daily', streak: s.count, best: s.best });
    if (STREAK_MILESTONES.includes(s.count)) this.notify({ title: `${s.count}-day streak!`, detail: `Daily and weekly rewards +${Math.round(this.streakBonus * 100)}%`, tone: 'loot' });
  }

  /** Fill in a heading target for the current step if it has none (nearest region of the family). */
  private resolveStep(q: Quest) {
    const o = current(q);
    if (!o || o.p) return;
    const fam = o.family ?? o.near;
    const here = this.world.pos();
    let best: { p: V3; d: number } | null = null;
    for (const g of this.world.regions) {
      const ok = fam !== undefined ? familyOf(g.palette) === fam && !g.sea : o.kind === 'ocean' || o.kind === 'sea_kill' ? g.sea : false;
      if (!ok && !(o.regionId !== undefined && g.id === o.regionId)) continue;
      const d = dot(g.p, here);
      if (!best || d > best.d) best = { p: g.p, d };
    }
    if (best) o.p = best.p;
  }

  /** Region objectives are satisfied by being there (on accept, on load, after offline, every tick). */
  presence(regionId = this.world.region(), offline = false) {
    if (regionId < 0) return;
    this.signal({ kind: 'region', regionId, offline });
  }

  private place(kind: 'landmark' | 'town', id: string, regionId: number, port: boolean, first: boolean, offline = false, fastTravel = false) {
    this.signal({ kind, id, regionId, port, offline, fastTravel });
    if (first && !this.st.counted.includes(id)) {
      this.st.counted.push(id);
      if (this.st.counted.length > COUNTED_CAP) this.st.counted.splice(0, this.st.counted.length - COUNTED_CAP);
      this.signal({ kind: 'discover', id, regionId, offline });
    }
  }

  private arrive(e: WorldEvents['town_arrived'], port: boolean) {
    const entry = this.world.journal().find(j => j.id === e.id);
    const town: BoardTown = { townId: e.id, name: e.name, regionId: e.regionId, p: entry?.p ?? this.world.pos(), port };
    this.st.board = town;
    this.place('town', e.id, e.regionId, port, e.first, false, e.fastTravel);
    this.version++;
  }

  // ---- claiming ---------------------------------------------------------------------------
  /** What claiming would pay right now (minutes of income at the quest's level, streak bonus included). */
  rewardFor(q: Quest) {
    // Side quests pay what their chain pays now (a quest started before a reward change, e.g. the
    // 2026-12-13 titles-to-gems swap, is not stuck with the old reward).
    if (q.source === 'side') { const c = chainByKey(q.id.slice(5)); if (c) q = { ...q, reward: c.reward }; }
    const level = Math.max(q.tier, this.game.level - 1);
    const mult = q.source === 'daily' || q.source === 'weekly' ? 1 + this.streakBonus : 1;
    const pm = this.eco.perMinute(this.game, level);
    return {
      // 2026-12-10: a quest is worth 30-60 minutes of idle XP (big story chapters up to 90).
      // Todd 2026-12-10: never more than half a party level (binds only on the first levels).
      xp: capOneOff(this.game, Math.max(1, Math.floor(pm.xp * questXpMinutes(q.reward.xpMin) * mult))),
      gold: Math.max(1, Math.floor(pm.gold * q.reward.goldMin * mult)),
      gearTier: q.reward.gearTier === undefined ? 0 : Math.max(1, Math.min(8, this.eco.tierCap(level) + q.reward.gearTier)),
      gems: Math.max(0, Math.floor(q.reward.gems ?? 0)),
      unlocks: q.reward.unlocks ?? [],
    };
  }

  /**
   * Pay a ready quest. `paid` runs once the rewards are granted and before the host's claim hook,
   * so the reward popup is the first message the player sees (the hook may tell of a new place).
   */
  claim(id: string, paid?: (r: ClaimResult) => void): ClaimResult | null {
    const q = this.byId(id);
    if (!q || q.state !== 'ready') return null;
    const { xp, gold, gearTier, gems, unlocks } = this.rewardFor(q);
    this.eco.grantXp(this.game, xp);
    this.eco.grantGold(this.game, gold);
    if (gems) earnGems(this.game, gems, 'quest');
    const out: ClaimResult = { quest: q, xp, gold, gems, unlocks: [] };
    if (gearTier) out.gear = { tier: gearTier, ...this.eco.grantGear(this.game, gearTier) };
    if (q.reward.cosmetic && !this.st.cosmetics.includes(q.reward.cosmetic)) this.st.cosmetics.push(q.reward.cosmetic);
    out.unlocks = unlocks;
    for (const u of out.unlocks) this.grantUnlock(u);
    if ((q.source === 'story' || q.source === 'side') && !this.st.completedQuests.includes(q.id)) this.st.completedQuests.push(q.id);
    const tk = `${q.source}:${q.type}`;
    this.st.typeCounts[tk] = (this.st.typeCounts[tk] ?? 0) + 1;
    q.state = 'claimed';
    this.st.quests = this.st.quests.filter(x => x !== q);
    this.st.claimed++;
    questAnalytics.quest('quest_claim', q, { xp, gold, gear_tier: out.gear?.tier ?? 0, gems });
    if (q.source === 'story') {
      const n = mainN(q);
      this.queueBeat(beatId(n, 'outro'));
      this.st.story.chapter = Math.max(this.st.story.chapter, n);
      this.ensureStory();
    }
    if (q.source === 'side') this.st.side[q.id.slice(5)] = 'done';
    this.retrack();
    this.version++;
    try { paid?.(out); } catch (err) { console.error('quest claim popup', err); }
    try { this.onClaimed?.(q); } catch (err) { console.error('quest claim hook', err); }
    return out;
  }

  // ---- job unlocks (jobs-bridge.ts) ---------------------------------------------------------
  private grantUnlock(u: RewardUnlock) {
    if (u.type === 'flag' && !this.st.flags.includes(u.flag)) this.st.flags.push(u.flag);
    this.st.jobGrants.push(u);
    this.flushJobGrants();
  }

  /** Deliver queued unlocks to the jobs module if it is wired; otherwise keep them queued. */
  flushJobGrants() {
    const b = questJobsBridge();
    if (!b || !this.st.jobGrants.length) return 0;
    const queue = this.st.jobGrants;
    this.st.jobGrants = [];
    let sent = 0;
    for (const u of queue) {
      try {
        if (u.type === 'unlockJob') b.unlockJob(this.game, u.jobId);
        else if (b.setFlag) b.setFlag(this.game, u.flag);
        sent++;
      } catch (err) {
        console.error('quest job unlock failed', err);
        this.st.jobGrants.push(u);
      }
    }
    this.version++;
    return sent;
  }

  // ---- tracking and heading bias ----------------------------------------------------------
  track(id: string | null) {
    this.st.tracked = id && this.byId(id) ? id : null;
    this.version++;
  }

  setAutopilot(on: boolean) {
    this.st.autopilot = on;
    if (!on) this.applyBias(null);
    this.version++;
  }

  /** A quest's Go button: it has a place the party can walk toward (and is not there already). */
  canGo(q: Quest | null): boolean {
    return !!q && q.state === 'active' && this.target(q) !== null;
  }

  /** The quest the party is walking toward: the tracked one with head to quest on, else the story's own walk. */
  headingQuest(): Quest | null {
    if (this.st.autopilot) return this.canGo(this.tracked) ? this.tracked : null;
    const q = this.mainQuest;
    return q && q.state === 'active' && this.world.destination?.()?.story ? q : null;
  }

  /** True while the party is walking toward this quest (its card shows Stop instead of Go). */
  heading(q: Quest | null): boolean {
    return !!q && this.headingQuest()?.id === q.id;
  }

  /**
   * The Go button: track this quest and turn "head to quest" on. An explicit Go wins over an
   * earlier "Walk there" (as Walk there wins over head to quest); the story's own walk steps
   * aside for another quest (steerStory). Returns false if there is nowhere to walk.
   */
  go(id: string): boolean {
    const q = this.byId(id);
    if (!q || !this.canGo(q)) return false;
    this.track(id);
    this.st.autopilot = true;
    delete this.st.storyHold;
    const w = this.world, cur = w.destination?.();
    if (cur && (!cur.story || q.source !== 'story')) w.setDestination?.(null);
    this.steerStory();
    const farm = (this.game.world as { farm?: boolean } | undefined)?.farm === true;
    if (!farm) this.applyBias(this.target());
    this.version++;
    return true;
  }

  /** The Stop button: head to quest off; stopping the story quest also pauses its walk until the next Go. */
  stopGoing() {
    const q = this.tracked;
    this.setAutopilot(false);
    if (q?.source === 'story') {
      this.st.storyHold = true;
      if (this.world.destination?.()?.story) this.world.setDestination?.(null);
    }
  }

  /** Where the tracked step leads, in words ("Brookmere"), or null when it names no place. */
  goName(q: Quest | null = this.tracked): string | null {
    const o = q ? current(q) : undefined;
    if (!o) return null;
    if (o.targetId) { const p = placeById(this.world.seed, o.targetId); if (p?.name) return p.name; }
    if (o.regionId !== undefined) { const r = this.world.regions.find(x => x.id === o.regionId); if (r?.name) return r.name; }
    const named = placeFromLabel(o.label);
    if (named) return named;
    const fam = o.family ?? o.near;
    return fam !== undefined ? FAMILY_LANDS[fam] ?? null : null;
  }

  /** Keep a tracked quest: prefer the current one, else story, else the newest active quest. */
  private retrack() {
    if (this.tracked && this.tracked.state === 'active') return;
    const active = this.st.quests.filter(q => q.state === 'active');
    const pick = active.find(isErrand) ?? active.find(q => q.source === 'story') ?? active.find(q => q.source === 'board') ?? active.at(-1) ?? this.st.quests[0];
    this.st.tracked = pick?.id ?? null;
  }

  /** Where "Head toward quest" should steer for a quest, or null (no target, or already there). */
  target(q: Quest | null = this.tracked): V3 | null {
    if (!q || q.state !== 'active') return null;
    const o = current(q);
    if (!o?.p) return null;
    const here = this.world.region();
    if (o.family !== undefined && this.palette(here) === o.family) return null;
    if (o.near !== undefined && this.palette(here) === o.near) return null;
    if (o.regionId !== undefined && here === o.regionId) return null;
    const d = angle(this.world.pos(), o.p) * RADIUS;
    const area = o.targetId === undefined && o.family === undefined && o.regionId === undefined && o.near === undefined;
    if (d < (area ? AREA_RADIUS : POINT_RADIUS)) return null;
    return o.p;
  }

  private applyBias(p: V3 | null) {
    const cur = this.world.getBias();
    if (p) {
      if (cur !== p) this.world.setBias(p);
      this.ourBias = p;
    } else if (this.ourBias) {
      if (cur === this.ourBias) this.world.setBias(null);
      this.ourBias = null;
    }
  }

  // ---- ticking ----------------------------------------------------------------------------
  /** Called a few times a second while playing: rollover, travel, presence and bias. */
  tick() {
    this.rollover();
    this.dropOutgrown();
    // The away summary was collected: the next absence starts from zero.
    if (!this.game.pending && (this.st.off.kills || this.st.off.walked)) this.st.off = { kills: 0, walked: 0 };
    const pos = this.world.pos();
    if (this.lastPos) {
      const d = angle(this.lastPos, pos) * RADIUS;
      if (d > 0 && d < TRAVEL_JUMP) this.signal({ kind: 'travel', amount: d });
    }
    this.lastPos = pos;
    this.presence();
    this.proximity(pos);
    this.syncArmory();
    this.syncVehicles();
    this.syncCleared();
    if (!this.st.story.done && !this.st.quests.some(q => q.source === 'story')) this.ensureStory();
    this.steerStory();
    // Farm mode (big-world §4.5) wins: no quest pull while the party regroups and upgrades.
    const farm = (this.game.world as { farm?: boolean } | undefined)?.farm === true;
    // On the way to a place the player tapped (world.ts tapWalk) the quest waits its turn.
    const dest = this.world.destination?.(), aside = !!dest && !dest.story && !dest.stop && !exploreDest(dest.id);
    this.applyBias(this.st.autopilot && !farm && !aside ? this.target() : null);
  }

  // ---- quest interiors (bigworld/quest-visit.ts) --------------------------------------------
  /** A live step at a place with an interior: it completes inside (completeInside), not on walking near. */
  gated(o: Objective): boolean {
    if (!o.targetId || !INSIDE_KINDS.has(o.kind)) return false;
    try { return !!this.world.questGate?.(o.targetId); } catch { return false; }
  }

  private isPort(id: string) { return placeById(this.world.seed, id)?.kind === 'port'; }

  /** Live steps this place answers: who the party is here to see, and why. */
  callsAt(placeId: string): QuestCall[] {
    const out: QuestCall[] = [];
    for (const q of this.st.quests) {
      const o = current(q);
      if (q.state !== 'active' || !o || o.targetId !== placeId || !INSIDE_KINDS.has(o.kind)) continue;
      const kind = placeById(this.world.seed, placeId)?.kind;
      const role: QuestCall['role'] = o.kind === 'town' ? 'deliver' : o.kind === 'landmark' || kind === 'shrine' ? 'sight'
        : kind === 'town' || kind === 'port' || kind === 'castle' ? 'giver' : 'site';
      out.push({ questId: q.id, title: q.title, label: o.label, role, ...(q.source === 'story' ? { story: true } : {}) });
    }
    return out;
  }

  /** The party reached the contact inside the place: those steps complete (live). Returns the calls answered. */
  completeInside(placeId: string): QuestCall[] {
    const calls = this.callsAt(placeId);
    const kinds = new Set(calls.map(c => current(this.byId(c.questId)!)?.kind).filter((k): k is ObjectiveKind => !!k));
    for (const kind of kinds) this.signal({ kind, id: placeId, regionId: this.world.region(), port: this.isPort(placeId), inside: true });
    this.nearDoor.clear();
    if (calls.length) this.steerStory();
    return calls;
  }

  /** Places live gated steps point at (the world walks in at their doors). */
  insideTargets(): { id: string; p: V3 }[] {
    const out: { id: string; p: V3 }[] = [];
    for (const q of this.st.quests) {
      const o = current(q);
      if (q.state === 'active' && o?.targetId && o.p && INSIDE_KINDS.has(o.kind)) out.push({ id: o.targetId, p: o.p });
    }
    return out;
  }

  /** A named landmark step also completes on arrival, even if the place was discovered before (landmark_reached fires once). */
  private proximity(pos: V3, offline = false) {
    const now = this.clock(), dt = Math.max(0, Math.min(1, (now - this.lastProx) / 1000));
    this.lastProx = now;
    if (this.game.world?.flight) return;   // over it in the airship is not at it (as world.ts checkPlaces)
    for (const q of [...this.st.quests]) {
      const o = current(q);
      if (q.state !== 'active' || !o?.targetId || !o.p) continue;
      const d = angle(pos, o.p) * RADIUS;
      // Quest interiors: live, a gated step waits for the visit inside; near the place for too long, it completes anyway.
      if (!offline && INSIDE_KINDS.has(o.kind) && d <= (o.kind === 'reach' ? REACH_RADIUS : POINT_RADIUS + 1) && this.gated(o)) {
        const key = `${q.id}:${q.step}`;
        if (d > DOOR_NEAR) continue;
        const t = (this.nearDoor.get(key) ?? 0) + dt;
        this.nearDoor.set(key, t);
        if (t >= INSIDE_GRACE) { this.nearDoor.delete(key); this.signal({ kind: o.kind, id: o.targetId, regionId: this.world.region(), port: this.isPort(o.targetId), inside: true }); }
        continue;
      }
      if (o.kind === 'landmark' && d <= POINT_RADIUS + 1) this.signal({ kind: 'landmark', id: o.targetId, regionId: this.world.region(), offline });
      // Walking steps (main story): standing at the place, live or after time away, is enough.
      if (o.kind === 'reach' && d <= REACH_RADIUS) this.signal({ kind: 'reach', id: o.targetId, offline });
    }
  }

  /**
   * Credit time away (docs §7): a capped share of offline kills, offline walking, places recorded
   * on the offline walk, and the region the party ended in. Never claims; active-only kinds never move.
   */
  syncOffline() {
    this.rollover(); // credit goes to today's dailies after an overnight absence
    const st = this.st;
    const p = this.game.pending;
    if (!p) st.off = { kills: 0, walked: 0 };
    else {
      // A summary smaller than what we credited is a new absence (the old one was collected unseen).
      if (Math.floor(p.kills) < st.off.kills || Math.floor(p.walked ?? 0) < st.off.walked) st.off = { kills: 0, walked: 0 };
      const dk = Math.max(0, Math.floor(p.kills) - st.off.kills);
      const dw = Math.max(0, Math.floor(p.walked ?? 0) - st.off.walked);
      st.off = { kills: Math.floor(p.kills), walked: Math.floor(p.walked ?? 0) };
      const credit = Math.min(OFFLINE_KILL_CAP, Math.floor(dk * OFFLINE_KILL_SHARE));
      if (credit > 0) {
        const here = this.world.region();
        for (const q of [...st.quests]) {
          const o = current(q);
          if (q.state !== 'active' || !o || o.kind !== 'kill') continue;
          if (o.family !== undefined && this.palette(here) !== o.family) continue;
          if (o.regionId !== undefined && here !== o.regionId) continue;
          this.bump(q, o.monsterType ? Math.floor(credit / 4) : credit, true);
        }
      }
      const tiles = Math.min(OFFLINE_TRAVEL_CAP, dw);
      if (tiles > 0) this.signal({ kind: 'travel', amount: tiles, offline: true });
    }
    const counted = new Set(st.counted);
    const fresh = this.world.journal()
      .filter(j => j.at > st.journalMark && (PASSIVE_PLACES.has(j.kind) || j.id.startsWith('form:')) && !counted.has(j.id))   // (form: a natural cave)
      .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
      .slice(0, OFFLINE_PLACES_CAP);
    for (const j of fresh) {
      const town = j.kind === 'town' || j.kind === 'port';
      this.place(town ? 'town' : 'landmark', j.id, j.region, j.kind === 'port', true, true);
    }
    st.journalMark = Math.max(st.journalMark, this.clock());
    this.presence(this.world.region(), true);
    // Stops a chained story walk passed while away (offline.ts), in order, then where it stands now.
    const w = this.game.world;
    for (const id of w?.reached ?? []) this.signal({ kind: 'reach', id, offline: true });
    if (w) w.reached = [];
    this.proximity(this.world.pos(), true);
    this.syncArmory();
    this.syncVehicles();
    // The offline walk was stopped for want of a vehicle (the sea, the Molten Sea): its quest now.
    const blocked = (p as { blocked?: 'ship' | 'airship' } | undefined)?.blocked;
    if (blocked) this.vehicleBlocked(blocked);
    this.lastPos = this.world.pos(); // the offline walk is not live travel
    this.version++;
  }
}
