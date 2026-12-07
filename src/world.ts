import { avatar, box, camp, chest, ink, item, monster, rock, spellFx, tree, ARCHETYPES, type MonsterLook } from './art';
import { BIOMES } from './palettes';
import { ADJECTIVES, REGIONS, type Element } from './content';
import { BLOCKED, castleOf, wonderOf, danger, dread, planet, regionAt, regionBlend, Tile, TILE_KINDS, TILE_SPEED, ALT_MAX, WATER, type Planet, type PoiKind } from './bigworld/gen';
import { generateFloor, hashId, passable, pathTo, planInterior, THEMES, type Cell, type Floor, type InteriorPlan, type NpcRole, type Stop } from './bigworld/interior';
import { drawLive, renderFloor, TILE } from './bigworld/interior-draw';
import { compass, placeLine, villagerLine, wrap, type TalkContext } from './bigworld/town-talk';
import { track } from './bigworld/track';
import { Chart, WIN } from './bigworld/stream';
import { pickFauna, type FaunaPick } from './bigworld/fauna';
import { placeForRegion } from './bigworld/place';
import { boatBack, boatFront, drawLandmark, peak, poiSprite, reeds, seaMonster } from './bigworld/sprites';
import { HORIZON, Heightfield, landmarkBox, marchColumn, occlusionAt, visibleLandmarks, type Column, type SkyLandmark } from './bigworld/skyline';
import { angle, bearingTo, cross, dot, norm, RADIUS, rightOf, tangent, turn, walk, type V3 } from './bigworld/sphere';
import { astar, lineClear } from './bigworld/path';
import { Explorer, interiorProgress, SHARD_CAP } from './bigworld/explore';
import { EventBus } from './bigworld/events';
import type { ChartPoi } from './bigworld/stream';
import {
  attack, BIG_CHANCE, BOSS_TIME, damageRate, earnGold, earnXp, encounterLevel, interval, loot,
  format, gearCap, heroHp, levelCap, lootTier, monsterGold, monsterHp, monsterXp, partyHp, partyPower, perk, rates, recordKill, spells, tierCap,
  REGEN, REST_AT, REST_RATE, REST_UNTIL, RESPAWN_HP, TOWN_RATE, slots, type Game,
  partyDps,
} from './economy';
import { dangerLimit, FARM_RADIUS, farming, recordWipe, respawnPoint } from './bigworld/offline';
import type { Sfx, Track } from './audio';
// [jobs] turn-based presentation (from fix-gold-hud) driven by the job battle layer
import {
  boatPose, drawHero, drawShots, foeDistance, foeHits, foePose, partyFrame, partyFwd, partySide, queueFoeTurn,
  queueTurn, setHeroStates, setNumberFormat, shownHp, stepTurns, turnsBusy,
  spellOver, spellUnder, spellZoom,
} from './party';
import { JobBattle } from './jobs/battle';
import { clampHit, painScaleClamped, topUp } from './jobs/balance';

setNumberFormat(format);

const W = 180;
const H = 320;
/** Overworld view: pixels per tile and the party's screen position. */
const PX = 10, VIEW_X = 90, VIEW_Y = 206;
const SPEED = 2.25;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
type Context = CanvasRenderingContext2D;

export function hash(seed: number, x: number, z: number) {
  let v = (seed ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d)) >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return (v ^ v >>> 16) >>> 0;
}

// The ray-sphere intersection is invariant at this resolution: bake the inverse map once,
// then sample the endless seeded plane in unwrapped arc coordinates (curved little planet).
const TURN_RATE = 2.4;
/** Fast travel: a short walk-out before the dissolve, and a grace period after arriving. */
const TRAVEL_OUT = 0.5, TRAVEL_IN = 0.8;
/** Defeat sequence (design §4.5): heroes fall and fade, the screen dims, they reappear at camp. */
const FALL = 1.4, DIM = 0.6, RISE = 0.8;
const VICTORY_BEAT = 1.5;
/** Interiors (design §2.10): walk speed in tiles/s, entry/stairs pauses, boss-door patience, counter wait. */
const IN_SPEED = 4, IN_FADE = 0.6, STAIRS = 0.5, BOSS_WAIT = 60, OFFER_WAIT = 6;
/** Every change of view dissolves the last frame into the next (design §2.8 rule 7: no cuts, no black). */
const DISSOLVE = 0.7;
/** Skyline columns across the screen (2 px each; design §3.2). */
const SKY_COLS = 90;
const LEAVE_BTN = { x: 4, y: 92, w: 36, h: 13 }, STAY_BTN = { x: 44, y: 92, w: 44, h: 13 }, OFFER_BTN = { x: 16, y: 112, w: 148, h: 18 };
const NPC_JOB: Record<NpcRole, number> = { ruler: 2, guard: 1, smith: 0, merchant: 3, sage: 2, villager: 0, innkeeper: 0, shopkeeper: 3, priest: 2, board: 0 };
/** Town visit pacing (design §2.11): seconds between visits (safe regions sooner), and the idle visit cap. */
const TOWN_GAP = 150, TOWN_GAP_SAFE = 90, TOWN_VISIT_MAX = 95;
const DAY = () => Math.floor(Date.now() / 86_400_000);
const RULER_LINES = [
  'Welcome, travellers. The roads grow dark beyond our borders.',
  'Our scouts speak of shards falling from the sky. Keep your eyes open.',
  'Rest here as long as you need. The armory is at your service.',
  'Old ruins wake in the wild lands. Bring back their treasure, and their tale.',
  'You walk far for so small a band. The kingdom thanks you.',
  'Beyond the sea lie lands no map has finished.',
];
/** Seconds without input before autopilot detours and danger avoidance resume. */
const IDLE_AUTOPILOT = 6;
const FIGHT_LIMIT = 30;
/** Draw a foe: hand-made sea monsters, otherwise the monster forge. */
function foe(ctx: CanvasRenderingContext2D, look: MonsterLook, clock: number, flash: boolean) {
  if (look.special) seaMonster(ctx, look.special, look.size, clock, flash);
  else monster(ctx, look, clock, flash);
}

const SEA_ROSTER: { archetype: number; name: string; hue: number; special?: 'kraken' | 'ghost' }[] = [
  { archetype: 6, name: 'Kraken', hue: 280, special: 'kraken' }, { archetype: 9, name: 'Ghost Ship', hue: 150, special: 'ghost' },
  { archetype: 6, name: 'Sea Serpent', hue: 175 }, { archetype: 7, name: 'Giant Crab', hue: 8 },
  { archetype: 0, name: 'Drift Jelly', hue: 300 }, { archetype: 5, name: 'Storm Ray', hue: 205 },
  { archetype: 9, name: 'Reef Golem', hue: 165 }, { archetype: 15, name: 'Brine Drake', hue: 190 },
];

// Ground colours per (palette, tile type).
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v * (1 - k) + b[i] * k));
const COLORS: number[][] = [];
BIOMES.forEach(b => {
  const grey = [118, 116, 128];
  COLORS.push(
    b.turf,                                   // Ground
    b.path,                                   // Road
    mix(b.water, [236, 226, 180], 0.32),      // Shallows
    mix(b.water, [10, 20, 60], 0.28),         // Sea
    mix(b.path, grey, 0.62).map(v => v - 18), // Mountain
    b.turf.map(v => Math.round(v * 0.72)),    // Forest
    b.turf,                                   // Flowers
    mix(b.path, [250, 240, 200], 0.4),        // Sand
    mix(b.path, grey, 0.5).map(v => v - 34),  // Cliff
    mix([226, 236, 246], b.water, 0.08),      // Snow
    mix(b.turf, b.water, 0.42).map(v => Math.round(v * 0.82)), // Marsh
    mix(b.water, [40, 110, 170], 0.25),       // River
    mix(b.water, [236, 226, 180], 0.5),       // Ford
    [150, 104, 62],                           // Bridge
  );
});
const COLOR_FLAT = Int16Array.from(COLORS.flat());
/** Relative tree density per palette (Sunpetal … Veilward). */
const FLORA_DENSITY = [1, 1.25, 0.45, 0.8, 0.9, 0.5, 0.7, 0.55, 0.6, 0.75];

const hexRgb = (h: string) => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mixHex = (a: string, b: string, k: number) => { const x = hexRgb(a), y = hexRgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`; };
const NIGHT = (pal: number) => pal === 3 || pal === 8 || pal === 9;

/** Sky for a blend of two palettes (design §2.8): every colour lerps, sun and moon crossfade. */
const WEATHER: { color: string; fall: number; drift: number; size: number; twinkle?: boolean }[] = [
  { color: '#ffc8dc', fall: 9, drift: 6, size: 1 },          // Sunpetal: petals
  { color: '#9cc872', fall: 7, drift: 9, size: 1 },          // Briarwood: leaves
  { color: '#f4dca0', fall: 1, drift: 22, size: 1 },         // Amber Dunes: blown sand
  { color: '#d8ff8a', fall: -3, drift: 3, size: 1, twinkle: true }, // Moonfen: fireflies
  { color: '#ffffff', fall: 12, drift: 4, size: 1 },         // Rimecrest: snow
  { color: '#b8a8a0', fall: 5, drift: 5, size: 1 },          // Ember Ruins: ash
  { color: '#d8fff4', fall: -6, drift: 2, size: 1 },         // Glasscoral: bubbles/spray
  { color: '#ffe0c0', fall: 2, drift: 14, size: 1 },         // Skyspire: seeds on the wind
  { color: '#c0f0ff', fall: -2, drift: 2, size: 1, twinkle: true }, // Starfall: sparkles
  { color: '#c8a8ff', fall: -4, drift: 3, size: 1, twinkle: true }, // Veilward: motes
];
const WEATHER_COUNT = 22;
/** Per-biome light (multiply tint) and edge fog (design §2.8 rev 4); blended by the ambient weights. */
const LIGHT: { tint: number[]; fog: number[]; fogA: number }[] = [
  { tint: [255, 252, 244], fog: [226, 240, 228], fogA: 0.10 }, // Sunpetal: clear morning
  { tint: [222, 238, 218], fog: [122, 164, 132], fogA: 0.24 }, // Briarwood: green shade
  { tint: [255, 238, 204], fog: [246, 222, 170], fogA: 0.20 }, // Amber Dunes: heat haze
  { tint: [196, 194, 228], fog: [120, 110, 140], fogA: 0.36 }, // Moonfen: dusk mist
  { tint: [228, 238, 255], fog: [236, 242, 252], fogA: 0.30 }, // Rimecrest: cold glare
  { tint: [255, 212, 192], fog: [128, 80, 70], fogA: 0.30 },   // Ember Ruins: ember glow
  { tint: [224, 246, 250], fog: [204, 240, 240], fogA: 0.16 }, // Glasscoral: sea light
  { tint: [252, 246, 236], fog: [232, 226, 214], fogA: 0.14 }, // Skyspire: high, thin air
  { tint: [204, 208, 242], fog: [64, 64, 116], fogA: 0.30 },   // Starfall: starlit
  { tint: [218, 198, 242], fog: [94, 72, 124], fogA: 0.34 },   // Veilward: violet gloom
];

export interface Ambience {
  region: number; neighbor: number;
  /** Held ambient biome and the strongest other one; `mix` 0..1 is the other's share (hands over at 0.6). */
  biome: number; neighborBiome: number;
  mix: number;
  /** 0..1 toward the neighbour region (0.5 on the border). */
  regionMix: number;
  danger: number; power: number; atSea: boolean; inTown: boolean; port: boolean; inDungeon: boolean; dread: boolean;
  inBattle: boolean; battleKind: 'none' | 'normal' | 'dungeon' | 'guardian'; boss: boolean;
  /** Inside a castle, and the interior's theme, floor (0-based), depth and whether the boss is near (design §2.10). */
  inCastle: boolean; interior: { theme: string; floor: number; depth: number; boss: boolean } | null;
  /** Foe size (1 normal, 2 great, 3 guardian) when in battle. */
  foeSize: number;
}

export interface Notice { title: string; detail: string; gear?: number; tone?: 'loot' | 'level' | 'region' | 'boss' }
export interface Signals {
  toast: (n: Notice) => void;
  sound: (s: Sfx) => void;
  music: (t: Track) => void;
  save: () => void;
  region: () => void;
  /** Place context changed (region, biome, sea, town, battle): for the music layer (design §2.8). */
  place?: (a: Ambience) => void;
}

interface Target { p: V3; look: MonsterLook; name: string; boss: boolean; level?: number; guardian?: string; interior?: 'fight' | 'mini' | 'boss'; /** A rare elder of the high peaks: guaranteed better drop. */ rare?: boolean }
type Goal = { kind: 'chest' | 'mini' | 'down' | 'boss' | 'portal' | 'stop' | 'exit'; at: Cell; index?: number };
interface Offer { slot: number; tier: number; price: number; label: string; bit: number }
interface PoiRef { id: string; kind: PoiKind; name: string; region: number; p: V3 }
interface Inside {
  plan: InteriorPlan; floor: number; map: Floor; art: HTMLCanvasElement;
  /** Lead hero position in tiles, the cell it last entered, the route ahead and the cells behind (followers). */
  x: number; y: number; cell: Cell; route: Cell[]; trail: Cell[];
  goal: Goal | null; stepIn: number;
  fade: { kind: 'in' | 'stairs' | 'out'; t: number; done?: boolean; why?: Notice } | null;
  atBoss: boolean; bossWait: number; bossSeen: boolean;
  stop: number; wait: number; offer: Offer | null;
  poi: PoiRef; entry: { p: V3; f: V3 };
  /** Towns: the stop being visited counts toward the route; linger; a tapped NPC to talk to next; speech bubble; time inside. */
  advance: boolean; linger: boolean; talkTo: number | null; bubble: { at: Cell; lines: string[]; t: number } | null; time: number;
  cam: { ox: number; oy: number };
}
/** Optional module hook for castle NPCs (quests, jobs): replace a line, run an action on meeting. */
export interface InteriorHooks {
  talk?: (role: NpcRole, place: { id: string; kind: 'castle' | 'town'; name: string; regionId: number; ruler: string; npc: string }) => { line: string; action?: () => void } | null | undefined;
}
interface Float { text: string; color: string; age: number; x: number; y: number }
interface Fx { element: Element; age: number }
interface Battle {
  foe: Target; hp: number; max: number; elapsed: number;
  next: number[]; actions: number[]; swing: number[]; cast: number[];
  floats: Float[]; fx: Fx[]; flash: number; done: number;
  /** Damage taken since the last hit float, time to the next foe hit, and the hero last struck. */
  hurt: number; hitIn: number; struck: number; struckAt: number;
  /** [jobs] damage dealt this fight (balance clamp, jobs/balance.ts). */
  dealt: number;
}

export class World {
  readonly ctx: Context;
  readonly planet: Planet;
  readonly chart: Chart;
  private readonly ground: ImageData;
  private readonly buffer: HTMLCanvasElement;
  private clock = 0;
  private turned = 0;
  private nextEnemy = 1.5;
  private nextChest = 14;
  private enemy: Target | null = null;
  private treasure: { p: V3; tier: number } | null = null;
  private battle: Battle | null = null;
  private rewardFloats: Float[] = [];
  private heroFloats: Float[] = [];
  private manualUntil = 0;
  private spawnCount = 0;
  private nextRegionCheck = 0;
  private moving = false;
  /** Boat state: target (at sea or not) and embark progress 0..1. */
  private boat = false;
  private boatT = 0;
  private nextWave = 0;
  /** Pole of the intended great circle (pole x p = intended heading). */
  private pole: V3 = [0, 0, 1];
  private path: V3[] = [];
  private pathTarget: V3 | null = null;
  private pathAt = -99;
  private nextDangerCheck = 0;
  private warnedRegion = -1;
  explorer: Explorer;
  private nextReveal = 0;
  /** Inside a castle or dungeon (design §2.10). */
  private inside: Inside | null = null;
  /** Camera up vector (parallel-transported) and the party's recent positions (followers walk on them). */
  private camUp: V3 | null = null;
  private camClock = 0;
  /** Real horizon (design §3.2): heightfield cache, the cached terrain layer and what was drawn last. */
  private sky: { hf: Heightfield; layer: HTMLCanvasElement; p: V3 | null; up: V3 | null; at: number; pending: boolean; queue: number[]; cols: Column[]; marks: { s: SkyLandmark; box: { x: number; y: number; w: number; h: number; yb: number } }[] } | null = null;
  private trail: V3[] = [];
  /** Wandering (design §3, rev 3): the current waypoint, recent ones (not revisited), a short pause on arrival. */
  private wander: { p: V3; label: string; feature: boolean; until: number } | null = null;
  private recentWander: V3[] = [];
  private wanderCount = 0;
  private pauseUntil = 0;
  private lastTownVisit = -1e9;
  /** Optional hooks for castle NPCs (quests and jobs modules). */
  interiorHooks: InteriorHooks = {};
  private lairBlock = new Map<string, number>();
  power = 0;
  region = -1;
  placeName = '';
  placeLevel = 0;
  palette = 0;
  /** World events for optional modules (quests); see bigworld/events.ts. */
  readonly events = new EventBus();
  /** [jobs] Hero HP, statuses and job AI for fights (docs/jobs-design.md §5). */
  readonly jobs = new JobBattle();
  private seaTiles = 0;
  /** Resting at a campfire to recover HP, and the defeat/respawn sequence. */
  private resting = false;
  private defeat: { t: number; respawned: boolean; name: string } | null = null;
  private farmShown = false;
  private arrived = new Map<string, number>();
  /** Optional heading bias from a module: a target point the autopilot drifts toward (drag overrides). */
  bias: V3 | null = null;
  /** Smoothed palette weights at the party (sky, fog, weather). */
  private amb = new Float32Array(BIOMES.length);
  private ambSnap = true;
  /** Held biome for the music blend: hands over at mix 0.6, back below 0.4 (design §2.8). */
  private musicBiome = -1;
  private musicOther = 0;
  private musicMix = 0;
  /** Frozen last frame dissolving into the current view (design §2.8 rule 7). */
  private dissolve: { img: HTMLCanvasElement; t: number } | null = null;
  /** A place whose name a discovery toast just showed (so entering it doesn't repeat it). */
  private namedPlace = '';
  private blend = { a: 0, b: 0, t: 0 };
  private inTown = false;
  private inPort = false;
  private inDread = false;
  private placeKey = '';
  /** Fast travel walk-out / arrival (design §2.8). */
  private travel: { id: string; port: boolean; region: number; name: string; p: V3; phase: 'out' | 'in'; t: number; palette: number } | null = null;

  constructor(canvas: HTMLCanvasElement, readonly game: Game, private readonly signals: Signals) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;
    this.ground = this.ctx.createImageData(W, H);
    this.buffer = document.createElement('canvas');
    this.buffer.width = W;
    this.buffer.height = H;
    this.planet = planet(game.seed);
    this.chart = new Chart(game.seed);
    const w = game.world;
    const valid = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n)) && Math.hypot(...(v as number[])) > 0.5;
    if (!w || !valid(w.p) || !valid(w.f)) {
      const at = placeForRegion(game.seed, Math.round(game.legacy?.region ?? 0));
      game.world = { p: at.p, f: at.f };
    } else {
      w.p = norm(w.p);
      w.f = tangent(w.p, w.f);
    }
    this.explorer = new Explorer(game.seed, game.world!);
    const pole = game.world!.pole;
    this.pole = valid(pole) ? norm(pole!) : norm(cross(this.pos, this.heading));
    game.world!.pole = this.pole;
    this.chart.rebuild(this.pos);
    this.boat = this.chart.water(this.pos);
    this.boatT = this.boat ? 1 : 0;
    this.checkRegion(true);
    // Closed the app inside an interior: resume at the start of that floor.
    const inside = game.world!.inside;
    if (inside) {
      game.world!.inside = undefined;
      try {
        game.world!.p = norm(inside.entry.p); game.world!.f = tangent(game.world!.p, inside.entry.f);
        this.enterInterior(inside, inside.floor, true);
      } catch (err) { console.error('could not resume interior', err); this.inside = null; }
    }
  }

  get pos(): V3 { return this.game.world!.p; }
  get heading(): V3 { return this.game.world!.f; }
  get atSea() { return this.boat; }
  get intendedPole(): V3 { return this.pole; }

  get status() {
    const b = this.battle;
    if (this.defeat) return { label: 'The party has fallen…', battle: false, boss: false, timer: 0 };
    if (this.resting) return { label: 'Resting at a campfire', battle: false, boss: false, timer: 0 };
    if (b) return { label: b.foe.name, battle: true, boss: b.foe.boss, timer: b.foe.boss ? Math.max(0, BOSS_TIME - b.elapsed) : 0 };
    const s = this.inside;
    if (s) {
      if (s.atBoss) return { label: `Tap to face ${this.bossName()}`, battle: false, boss: true, timer: 0 };
      // Towns and castles show their name on the canvas title card; the HUD label stays clear of speech bubbles.
      return { label: s.plan.kind === 'dungeon' ? `${s.plan.name} · ${this.floorLabel()}` : '', battle: false, boss: false, timer: 0 };
    }
    if (this.enemy?.boss) return { label: `${this.enemy.name} approaches`, battle: false, boss: true, timer: 0 };
    if (this.treasure) return { label: this.boat ? 'Floating crate spotted' : 'Treasure spotted', battle: false, boss: false, timer: 0 };
    return { label: '', battle: false, boss: false, timer: 0 };
  }

  get fighting() { return !!this.battle; }

  /** Clear encounters (after travel or a region unlock). */
  reset() {
    this.enemy = null;
    this.treasure = null;
    this.battle = null;
    this.jobs.end(); // [jobs]
    this.nextEnemy = this.clock + 2;
  }

  /** After the save moved the party (offline walk, time skip): rebuild around the new spot. */
  resync() {
    const w = this.game.world!;
    if (this.chart.toChart(w.p) && angle(w.p, this.chart.anchor) * RADIUS < 8 && this.pole === w.pole) return;
    // The offline walk wrote fog/journal into the save: reload them before revealing more.
    this.explorer = new Explorer(this.game.seed, w);
    this.jump(w.p, w.f);
  }

  /** Teleport (fast travel / v1 map). Keeps fog, journal and found places. */
  jump(p: V3, f: V3) {
    const w = this.game.world!;
    w.p = p; w.f = tangent(p, f);
    this.pole = norm(cross(w.p, w.f));
    w.pole = this.pole;
    this.path = [];
    this.trail = []; this.wander = null;
    if (this.inside) { this.inside = null; this.game.world!.inside = undefined; }
    this.chart.rebuild(p);
    this.boat = this.chart.water(p); this.boatT = this.boat ? 1 : 0;
    this.reset();
    this.checkRegion(true);
    this.ambSnap = true;
    this.explorer.reveal(p, this.tileSource);
  }

  /** Free fast travel to a discovered town or port: walk out, fade, arrive walking in (design §2.8). */
  fastTravel(id: string) {
    const e = this.explorer.journal.find(x => x.id === id);
    if (!e || (e.kind !== 'town' && e.kind !== 'port' && e.kind !== 'castle') || this.travel || this.inside) return false;
    // Arriving in town does not re-trigger its rest bonus.
    this.explorer.mark(id, Date.now());
    this.enemy = null; this.treasure = null;
    this.travel = { id: e.id, port: e.kind === 'port', region: e.region, name: e.name, p: e.p, phase: 'out', t: 0, palette: this.planet.regions[e.region]?.palette ?? this.palette };
    this.signals.sound('region');
    return true;
  }


  /** Point the intended heading along the great circle toward a place ("Head there"). */
  headToward(target: V3, name: string) {
    const p = this.pos;
    const f = tangent(p, [target[0] - p[0], target[1] - p[1], target[2] - p[2]]);
    this.pole = norm(cross(p, f));
    this.game.world!.pole = this.pole;
    this.path = [];
    this.manualUntil = 0;
    this.signals.toast({ title: `Heading for ${name}`, detail: 'The party will walk there on its own. Drag to change course.' });
  }

  get tileSource() {
    return { tileAt: (q: V3) => this.chart.tileAt(q), paletteAt: (q: V3) => this.chart.paletteAt(q) };
  }

  /** Local (side, forward) offset in tiles from the party to a surface point. */
  local(q: V3) {
    const p = this.pos, f = this.heading, r = rightOf(p, f);
    const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    return { side: dot(d, r) * RADIUS, fwd: dot(d, f) * RADIUS };
  }

  /** Surface point at a local (side, forward) offset from the party. */
  ahead(fwd: number, side = 0): V3 {
    const p = this.pos, f = this.heading, r = rightOf(p, f);
    return norm([
      p[0] + (f[0] * fwd + r[0] * side) / RADIUS,
      p[1] + (f[1] * fwd + r[1] * side) / RADIUS,
      p[2] + (f[2] * fwd + r[2] * side) / RADIUS,
    ]);
  }

  private checkRegion(quiet = false) {
    const bl = regionBlend(this.game.seed, this.pos);
    this.blend = bl;
    // Hysteresis: leave the current region only once it is clearly behind (mix toward it < 0.4).
    const id = quiet || this.region < 0 || bl.b !== this.region || bl.t < 0.4 ? bl.a : this.region;
    const town = this.chart.pois.find(q => (q.kind === 'town' || q.kind === 'port' || (q.kind === 'castle' && !castleOf(this.game.seed, q.region)?.ruined)) && angle(q.p, this.pos) * RADIUS < 7);
    this.inTown = !!town;
    this.inPort = town?.kind === 'port';
    this.inDread = dread(this.game.seed, this.pos) > 0.3;
    this.placeLevel = danger(this.game.seed, this.pos, this.planet.spawn);
    this.power = partyPower(this.game);
    this.game.level = encounterLevel(this.placeLevel, this.power);
    if (this.farmShown && !farming(this.game.world!, this.power)) {
      this.farmShown = false;
      this.signals.toast({ title: 'Stronger!', detail: 'The party heads for the frontier again.', tone: 'level' });
    }
    if (id === this.region) return;
    this.region = id;
    const reg = this.planet.regions[id];
    this.placeName = reg.name;
    this.palette = reg.palette;
    if (!quiet) this.events.emit('region_entered', { regionId: id, name: reg.name, biome: reg.palette, sea: reg.sea, level: reg.level });
    if (!quiet) {
      this.signals.toast({ title: reg.name, detail: `${reg.sea ? 'Open sea' : 'New lands'} · Lv ${Math.round(reg.level)}`, tone: 'region' });
      this.signals.region();
    }
  }

  update(dt: number, steer: number) {
    const g = this.game;
    const w = g.world!;
    this.clock += dt;
    if (this.dissolve && (this.dissolve.t += dt) >= DISSOLVE) this.dissolve = null;
    this.chart.update(w.p);
    if (this.defeat) { this.updateDefeat(dt); return; }
    if (this.inside) { this.updateInside(dt); return; }
    if (this.clock >= this.nextRegionCheck) { this.nextRegionCheck = this.clock + 0.5; this.checkRegion(); }
    this.updateAmbient(dt);
    this.updateTravel(dt);

    let turnBy = 0;
    if (steer) {
      // Drag steers the heading; the intended great circle follows it.
      this.manualUntil = this.clock + IDLE_AUTOPILOT;
      turnBy = steer * TURN_RATE * dt;
      this.path = [];
    } else if (!this.battle) {
      turnBy = clamp(this.autopilot(this.clock >= this.manualUntil), -1, 1) * TURN_RATE * dt;
    }
    if (turnBy) { w.f = turn(w.p, w.f, turnBy); this.turned += turnBy; }
    if (steer) { this.pole = norm(cross(w.p, w.f)); w.pole = this.pole; }

    this.moving = false;
    if (!this.battle && !this.resting && this.clock >= this.pauseUntil) {
      // Terrain and slope slow the walk (design §2.5.2): snow, marsh and fords are heavy going; climbing costs.
      const a0 = this.chart.altAt(w.p), a1 = this.chart.altAt(walk(w.p, w.f, 1).p);
      const grade = a0 >= 0 && a1 >= 0 ? Math.max(0, a1 - a0) : 0;
      const step = SPEED * dt * TILE_SPEED[this.chart.tileAt(w.p)] * Math.max(0.6, 1 / (1 + 0.06 * grade));
      let next = walk(w.p, w.f, step);
      // Standing on a blocked tile (an old save or a fast-travel arrival now inside a river): walk out freely.
      if (this.chart.blocked(next.p) && !this.chart.blocked(w.p)) {
        // Slide along the obstacle: try small deflections, else turn in place.
        let moved = false;
        for (const a of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) {
          const f2 = turn(w.p, w.f, a);
          const n2 = walk(w.p, f2, step);
          if (!this.chart.blocked(n2.p)) {
            next = { p: n2.p, f: turn(n2.p, n2.f, -a * 0.85) };
            moved = true;
            break;
          }
        }
        if (!moved) { w.f = turn(w.p, w.f, TURN_RATE * dt); this.turned += TURN_RATE * dt; next = { p: w.p, f: w.f }; }
      }
      if (next.p !== w.p) {
        w.p = next.p; w.f = next.f;
        g.distance += step * 4;
        this.moving = true;
        if (!this.trail.length || angle(this.trail[0], w.p) * RADIUS > 0.45) { this.trail.unshift(w.p); this.trail.length = Math.min(this.trail.length, 8); }
      }
    }
    this.updateBoat(dt);
    this.recover(dt);
    if (this.clock >= this.nextReveal) {
      this.nextReveal = this.clock + 0.5;
      this.explorer.reveal(w.p, this.tileSource);
      if (!this.battle && !this.travel) this.checkPlaces();
    }
    this.ageFloats(dt);

    if (this.battle) this.fight(dt);
    else if (!this.travel && !this.resting) this.explore();
    this.emitPlace();

    if (!this.treasure && !this.battle && !this.travel && this.clock >= this.nextChest) {
      const dir = hash(g.seed, g.chests, Math.floor(this.clock)) % 2 ? -1 : 1;
      const p = this.ahead(11, dir * 1.7);
      if (!this.chart.blocked(p)) this.treasure = { p, tier: lootTier(g.level, hash(g.seed, g.chests, 9)) };
      else this.nextChest = this.clock + 2;
    }
    if (this.treasure) {
      const t = this.treasure;
      const l = this.local(t.p);
      if (Math.hypot(l.side, l.fwd) <= 1.0) {
        this.treasure = null;
        this.nextChest = this.clock + 55 / (1 + 0.35 * perk(g, 2));
        this.openChest(t.tier);
      } else if (Math.hypot(l.side, l.fwd) > 26) {
        this.treasure = null;
        this.nextChest = this.clock + 20;
      }
    }
  }

  /** HP recovery out of battle: walking, resting at a campfire when low, faster in towns. */
  private recover(dt: number) {
    const g = this.game;
    if (this.battle) return;
    const hp = g.hp ?? 1;
    if (!this.resting && hp < REST_AT) this.resting = true;
    const rate = this.resting ? REST_RATE : this.inTown ? TOWN_RATE : REGEN;
    g.hp = Math.min(1, hp + rate * dt);
    if (this.resting && g.hp >= REST_UNTIL) this.resting = false;
  }

  /** HP reached 0: the heroes fall, then regroup at a camp (design §4.5). */
  private wipe() {
    const s = this.inside;
    if (s) {
      // Beaten inside: regroup outside like anywhere else; floor progress and chests are kept.
      this.inside = null;
      const w = this.game.world!;
      w.inside = undefined;
      w.p = s.entry.p; w.f = s.entry.f;
      this.explorer.mark(s.poi.id, Date.now());
    }
    this.battle = null; this.enemy = null; this.treasure = null;
    this.resting = false; this.path = [];
    this.game.hp = 0;
    this.heroFloats = [];
    this.jobs.end(); // [jobs]
    this.defeat = { t: 0, respawned: false, name: '' };
    this.signals.music('overworld');
  }

  private updateDefeat(dt: number) {
    const d = this.defeat!, g = this.game, w = g.world!;
    d.t += dt;
    if (!d.respawned && d.t >= FALL + DIM) {
      const power = partyPower(g);
      const camp = respawnPoint(g.seed, w, power, this.pos);
      recordWipe(w, power, Date.now());
      this.snapshot();
      this.jump(camp.p, camp.f);
      w.camp = camp.p;
      g.hp = RESPAWN_HP;
      d.respawned = true; d.name = camp.name;
      const farm = farming(w, power);
      this.farmShown = farm;
      this.signals.toast(farm
        ? { title: 'Your heroes need upgrades', detail: `Beaten again. The party regroups at ${camp.name} and trains nearby until you level heroes or upgrade gear.`, tone: 'boss' }
        : { title: 'The party was defeated', detail: `They regroup at ${camp.name}. Spend XP and gold to grow stronger.`, tone: 'boss' });
      this.signals.save();
    }
    if (d.t >= FALL + DIM + RISE) this.defeat = null;
  }

  /** Farm mode after repeated wipes: the HUD shows an upgrade nudge until power rises. */
  get needsUpgrades() { return farming(this.game.world!, this.power); }

  get resting_() { return this.resting; }

  /** Smooth the palette weights toward what is under, around and ahead of the party (≈2 s time constant). */
  private updateAmbient(dt: number) {
    const target = new Float32Array(BIOMES.length);
    const probes = [this.pos, this.ahead(20), this.ahead(10, 12), this.ahead(10, -12), this.ahead(-10, 12), this.ahead(-10, -12)];
    for (const q of probes) {
      const bl = this.chart.blendAt(q);
      const w = 1 / probes.length;
      if (bl) { target[bl.a] += w * (1 - bl.t); target[bl.b] += w * bl.t; } else target[this.palette] += w;
    }
    const k = this.ambSnap ? 1 : Math.min(1, dt / 2);
    this.ambSnap = false;
    for (let i = 0; i < target.length; i++) this.amb[i] += (target[i] - this.amb[i]) * k;
    // Held music biome with the director's dead band: hand over at 0.6, back below 0.4.
    let top = 0;
    this.amb.forEach((w, i) => { if (w > this.amb[top]) top = i; });
    if (this.musicBiome < 0 || this.amb[this.musicBiome] < 0.02) this.musicBiome = top;
    let other = -1;
    this.amb.forEach((w, i) => { if (i !== this.musicBiome && (other < 0 || w > this.amb[other])) other = i; });
    const held = this.amb[this.musicBiome], oth = other >= 0 ? this.amb[other] : 0;
    let mix = held + oth > 0 ? oth / (held + oth) : 0;
    if (mix >= 0.6) { const t = this.musicBiome; this.musicBiome = other; other = t; mix = 1 - mix; }
    this.musicOther = other >= 0 && oth > 0.004 ? other : this.musicBiome;
    this.musicMix = this.musicOther === this.musicBiome ? 0 : mix;
  }

  /** The two strongest ambient palettes and the mix toward the second. */
  get ambient() {
    let a = this.palette, wa = -1, b = this.palette, wb = -1;
    this.amb.forEach((w, i) => { if (w > wa) { b = a; wb = wa; a = i; wa = w; } else if (w > wb) { b = i; wb = w; } });
    if (wb <= 0.004) return { a, b: a, k: 0 };
    return { a, b, k: wb / (wa + wb) };
  }

  /** Continuous place context for the music layer (design §2.8). */
  get ambience(): Ambience {
    const bl = this.blend, reg = this.planet.regions;
    const other = bl.a === this.region ? bl.b : bl.a;
    const mix = bl.a === this.region ? bl.t : 1 - bl.t;
    const b = this.battle;
    return {
      region: this.region, neighbor: other, biome: this.musicBiome < 0 ? this.palette : this.musicBiome, neighborBiome: this.musicBiome < 0 ? this.palette : this.musicOther,
      mix: Math.round(this.musicMix * 1000) / 1000, regionMix: Math.round(mix * 1000) / 1000, danger: this.placeLevel, power: this.power, atSea: this.boat && !this.inside, inTown: this.inTown || this.inside?.plan.kind === 'town',
      port: this.inside ? this.inside.plan.theme === 'port' : this.inPort, inDungeon: this.inside?.plan.kind === 'dungeon', dread: this.inDread,
      inBattle: !!b, battleKind: !b ? 'none' : b.foe.guardian ? 'guardian' : b.foe.interior ? 'dungeon' : 'normal', boss: !!b?.foe.boss,
      foeSize: b?.foe.look.size ?? 0,
      inCastle: this.inside?.plan.kind === 'castle',
      interior: this.inside ? { theme: this.inside.plan.theme, floor: this.inside.floor, depth: this.inside.plan.floors, boss: this.inside.atBoss || b?.foe.interior === 'boss' } : null,
    };
  }

  private emitPlace() {
    if (!this.signals.place) return;
    const a = this.ambience;
    const key = `${a.region}|${a.biome}|${a.atSea}|${a.inTown}|${a.inDungeon}|${a.dread}|${a.battleKind}|${a.inCastle}|${a.interior?.theme}|${a.interior?.floor}|${a.interior?.boss}`;
    if (key === this.placeKey) return;
    this.placeKey = key;
    this.signals.place(a);
  }

  private updateTravel(dt: number) {
    const tr = this.travel;
    if (!tr) return;
    tr.t += dt;
    if (tr.phase === 'out' && tr.t >= TRAVEL_OUT) {
      // Arrive 6 tiles before the town, facing it, already walking in.
      const back = walk(tr.p, this.heading, -6).p;
      this.snapshot();
      this.jump(back, bearingTo(back, tr.p));
      this.manualUntil = this.clock + 4;
      this.namedPlace = tr.id;
      this.signals.toast({ title: `Arrived at ${tr.name}`, detail: 'Fast travel between discovered towns is free.', tone: 'region' });
      this.arrived.set(tr.id, this.clock);
      if (!tr.id.startsWith('castle:')) this.events.emit(tr.port ? 'port_arrived' : 'town_arrived', { id: tr.id, name: tr.name, regionId: tr.region, first: false, fastTravel: true });
      tr.phase = 'in'; tr.t = 0;
    } else if (tr.phase === 'in' && tr.t >= TRAVEL_IN) this.travel = null;
  }

  /** Point on the intended great circle `ahead` tiles beyond the party's projection onto it. */
  private intendedPoint(ahead: number): V3 {
    const p = this.pos, n = this.pole;
    const pc = norm([p[0] - n[0] * dot(p, n), p[1] - n[1] * dot(p, n), p[2] - n[2] * dot(p, n)]);
    return walk(pc, norm(cross(n, pc)), ahead).p;
  }

  /** Bend the intended circle away from zones well above party power (design §3, §4). */
  private avoidDanger(force = false) {
    const seed = this.game.seed, spawn = this.planet.spawn;
    const p = this.pos;
    const fi = norm(cross(this.pole, p));
    const at = (a: number) => {
      const f = turn(p, fi, a);
      return { a, d: danger(seed, walk(p, f, 40).p, spawn), f };
    };
    const w = this.game.world!;
    const farm = farming(w, this.power);
    if (farm && w.camp && angle(p, w.camp) * RADIUS > FARM_RADIUS) {
      // Farm mode: stay near the camp, where the fights are winnable.
      this.pole = norm(cross(p, bearingTo(p, w.camp)));
      w.pole = this.pole;
      this.path = [];
      return;
    }
    const ahead = at(0);
    if (!force && ahead.d <= dangerLimit(this.power, farm)) return;
    const options = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map(at);
    const best = options.reduce((m, o) => o.d < m.d ? o : m, options[0]);
    if (!force && best.d >= ahead.d) return;
    this.pole = norm(cross(p, best.f));
    this.game.world!.pole = this.pole;
    this.path = [];
    const reg = regionAt(seed, walk(p, fi, 40).p);
    if (reg !== this.warnedRegion) {
      this.warnedRegion = reg;
      this.signals.toast({ title: 'Turning aside', detail: `${this.planet.regions[reg].name} looks too dangerous (Lv ${Math.round(ahead.d)}).`, tone: 'boss' });
    }
  }

  /**
   * Turn request in [-1, 1]. Always: steer around mountains and cliffs (A* on the chart when the
   * straight line is blocked). When idle: short detours to foes, chests and places, and bend the
   * intended heading away from zones that are too dangerous.
   */
  private autopilot(idle: boolean) {
    if (this.clock >= this.nextDangerCheck) {
      this.nextDangerCheck = this.clock + 1;
      this.power = partyPower(this.game);
      if (idle) this.avoidDanger();
      if (idle && this.bias && angle(this.pos, this.bias) * RADIUS > 3) {
        // A module's heading bias drifts the intended circle a little each second; drag overrides.
        const want = norm(cross(this.pos, bearingTo(this.pos, this.bias)));
        this.pole = norm([0, 1, 2].map(i => this.pole[i] * 0.94 + want[i] * 0.06) as V3);
        this.game.world!.pole = this.pole;
      }
    }
    let target: V3 = this.intendedPoint(40);
    let meander = 0;
    if (idle) {
      const goal = this.enemy ?? this.treasure;
      if (goal && angle(goal.p, this.pos) * RADIUS < 16) target = goal.p;
      else {
        const w = this.wander;
        const reached = w && angle(this.pos, w.p) * RADIUS < 1.6;
        if (reached) this.reachWander(w!);
        if (!w || reached || this.clock > w.until) this.wander = this.pickWander();
        if (this.wander) target = this.wander.p;
        // Gentle curves instead of ruler-straight lines.
        meander = 0.2 * Math.sin(this.clock * 0.55 + (this.game.seed % 7)) + 0.1 * Math.sin(this.clock * 1.37);
      }
    }
    return this.steerToward(target) + meander;
  }

  /**
   * Next wandering waypoint (design §3, rev 3): unvisited places and natural features (groves,
   * lakeshores, beaches, hilltops, meadows, sometimes the trail between towns) within ~40 tiles,
   * mostly within 80 degrees of the intended heading so travel still trends the chosen way.
   */
  private pickWander() {
    const p = this.pos, seed = this.game.seed, chart = this.chart;
    const fi = norm(cross(this.pole, p)), ri = rightOf(p, fi);
    const limit = dangerLimit(this.power, farming(this.game.world!, this.power));
    const n = ++this.wanderCount;
    const roads = hash(seed, n, 41) % 4 === 0;
    const rel = (q: V3) => { const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; return Math.atan2(dot(d, ri), dot(d, fi)); };
    const recent = (q: V3) => this.recentWander.some(r => angle(r, q) * RADIUS < 8);
    let best: { p: V3; label: string; feature: boolean; score: number } | null = null;
    const offer = (q: V3, label: string, feature: boolean, score: number) => { if (!best || score > best.score) best = { p: q, label, feature, score }; };
    for (const q of chart.pois) {
      if (q.kind === 'lair' || q.kind === 'shard' && this.explorer.found[q.id]) continue;
      const d = angle(q.p, p) * RADIUS, a = Math.abs(rel(q.p));
      if (d < 3 || d > 45 || a > 1.9 || recent(q.p)) continue;
      const known = this.explorer.known(q.id);
      if (danger(seed, q.p, this.planet.spawn) > limit) continue;
      offer(q.p, q.name, false, (known ? 1.5 : 8) - a * 1.5 - d * 0.04 + (hash(seed, n, d | 0) % 100) / 60);
    }
    for (let k = 0; k < 28; k++) {
      const h = hash(seed, n * 64 + k, 43);
      const wide = h % 7 === 0;
      const a = ((h >>> 3) % 1000 / 1000 - 0.5) * 2 * (wide ? 2.6 : 1.4);
      const dist = 10 + (h >>> 13) % 27;
      const q = walk(p, turn(p, fi, a), dist).p;
      const c = chart.toChart(q);
      if (!c || c.x < 2 || c.y < 2 || c.x >= WIN - 2 || c.y >= WIN - 2) continue;
      const cx = Math.floor(c.x), cy = Math.floor(c.y), t = chart.tiles[cy * WIN + cx];
      if (BLOCKED[t] || (WATER[t] && !this.boat) || recent(q)) continue;
      let water = 0, mount = 0, forest = 0, road = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const u = chart.tiles[(cy + j) * WIN + cx + i];
        if (WATER[u]) water++; else if (u === Tile.Mountain || u === Tile.Cliff) mount++; else if (u === Tile.Forest) forest++; else if (u === Tile.Road) road++;
      }
      let label = 'open country', score = 1;
      if (!WATER[t] && water > 2) { label = t === Tile.Sand ? 'a quiet beach' : 'a lakeshore'; score = 4; }
      else if (mount > 3) { label = 'a hilltop'; score = 4; }
      else if (forest > 5 && t !== Tile.Forest) { label = 'a grove'; score = 3.5; }
      else if (t === Tile.Flowers) { label = 'a meadow'; score = 3; }
      else if (roads && (t === Tile.Road || road > 3)) { label = 'the trail'; score = 3.5; }
      if (danger(seed, q, this.planet.spawn) > limit) score -= 10;
      offer(q, label, true, score - Math.abs(a) * 1.2 + (h >>> 24) % 100 / 50);
    }
    if (!best) return null;
    const b = best as { p: V3; label: string; feature: boolean; score: number };
    this.recentWander.unshift(b.p);
    this.recentWander.length = Math.min(this.recentWander.length, 6);
    return { p: b.p, label: b.label, feature: b.feature, until: this.clock + angle(b.p, p) * RADIUS / SPEED * 2 + 6 };
  }

  /** Arrived at a wandering waypoint: a short look around, and now and then a find (design §3, rev 3). */
  private reachWander(w: { p: V3; label: string; feature: boolean }) {
    if (!w.feature) return;
    const g = this.game;
    this.pauseUntil = this.clock + 1;
    const roll = hash(g.seed, this.wanderCount, 47) % 100;
    if (roll < 8 && !this.treasure) {
      const q = walk(this.pos, rightOf(this.pos, this.heading), 1.5).p;
      if (!this.chart.blocked(q) && !this.chart.water(q)) this.treasure = { p: q, tier: lootTier(g.level, hash(g.seed, g.chests, 9)) };
    } else if (roll < 14) {
      const r = rates(g);
      const xp = Math.ceil(r.xp * 20);
      earnXp(g, xp);
      this.rewardFloats.push({ text: `+${format(xp)} XP`, color: '#9ff0c8', age: 0, x: 0, y: 0 });
      const lines: Record<string, string> = {
        'a lakeshore': 'The party skims stones and watches the light on the water.', 'a quiet beach': 'Footprints in the sand, and a gull that will not share.',
        'a hilltop': 'From the top, the land rolls away in every direction.', 'a grove': 'An old shrine stands among the trees, still tended by someone.',
        'a meadow': 'The heroes rest among the flowers for a moment.', 'the trail': 'A traveller on the trail shares news from the road.',
      };
      this.signals.toast({ title: `Stopped at ${w.label}`, detail: `${lines[w.label] ?? 'A quiet moment on the road.'} +${format(xp)} XP` });
    } else {
      this.heroFloats.push({ text: w.label, color: '#fff6c2', age: 0.1, x: 0, y: -10 });
    }
  }

  private steerToward(target: V3) {
    const chart = this.chart;
    const pc = chart.toChart(this.pos);
    let aim = target;
    if (pc) {
      const tc = chart.toChart(target);
      // Look at most 14 tiles along the line for obstacles.
      const lt = this.local(target);
      const dist = Math.hypot(lt.side, lt.fwd);
      const k = Math.min(1, 14 / Math.max(dist, 0.001));
      const probe = tc ? { x: pc.x + (tc.x - pc.x) * k, y: pc.y + (tc.y - pc.y) * k } : null;
      const clear = probe && lineClear(chart.tiles, WIN, pc.x, pc.y, probe.x, probe.y);
      if (!clear && tc) {
        const stale = this.clock - this.pathAt > 3 || !this.path.length || !this.pathTarget || dot(this.pathTarget, target) < Math.cos(4 / RADIUS);
        if (stale) this.plan(pc, tc, target);
        // Aim at the farthest path node in clear line of sight.
        let pick: V3 | null = null;
        for (let i = this.path.length - 1; i >= 0; i--) {
          const c = chart.toChart(this.path[i]);
          if (c && lineClear(chart.tiles, WIN, pc.x, pc.y, c.x, c.y)) { pick = this.path[i]; break; }
        }
        if (pick) aim = pick;
      } else if (clear) {
        this.path = [];
      }
    }
    const l = this.local(aim);
    if (Math.hypot(l.side, l.fwd) < 0.3) return 0;
    return clamp(Math.atan2(l.side, l.fwd) * 2, -1, 1);
  }

  private plan(pc: { x: number; y: number }, tc: { x: number; y: number }, target: V3) {
    const chart = this.chart;
    const clampC = (v: number) => Math.max(1, Math.min(WIN - 2, Math.floor(v)));
    const start = { x: clampC(pc.x), y: clampC(pc.y) };
    // Goal: the target cell, or where the line to it leaves the chart.
    let gx = tc.x, gy = tc.y;
    const m = Math.max(Math.abs(gx - pc.x), Math.abs(gy - pc.y));
    const lim = WIN / 2 - 3;
    if (m > lim) { gx = pc.x + (gx - pc.x) * lim / m; gy = pc.y + (gy - pc.y) * lim / m; }
    const goal = { x: clampC(gx), y: clampC(gy) };
    const cells = astar(chart.tiles, WIN, start, goal, 6000);
    this.path = cells.map(c => chart.fromChart(c.x + 0.5, c.y + 0.5));
    this.pathTarget = target;
    this.pathAt = this.clock;
  }

  /** Resolve places the party is standing at (design §2.7). */
  private checkPlaces() {
    const now = Date.now();
    for (const q of this.chart.pois) {
      const l = this.local(q.p);
      if (Math.hypot(l.side, l.fwd) > 1.6) continue;
      if (!this.explorer.known(q.id)) this.pauseUntil = this.clock + 1.2;
      this.discover(q, now);
    }
  }

  private discover(q: ChartPoi, now: number) {
    const g = this.game, ex = this.explorer;
    const last = ex.found[q.id] ?? 0;
    const isNew = !ex.known(q.id);
    const entry = { id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now };
    const r = rates(g);
    const burst = (sec: number, gold: boolean) => {
      const xp = Math.ceil(r.xp * sec), gd = gold ? Math.ceil(r.gold * sec) : 0;
      earnXp(g, xp); if (gd) earnGold(g, gd);
      this.rewardFloats.push({ text: `+${xp} XP`, color: '#9ff0c8', age: 0, x: 0, y: 0 });
      if (gd) this.rewardFloats.push({ text: `+${gd} G`, color: '#ffd76a', age: -0.15, x: 0, y: 9 });
      return { xp, gd };
    };
    switch (q.kind) {
      case 'town':
      case 'port': {
        if ((this.arrived.get(q.id) ?? -1e9) < this.clock - 60) {
          this.arrived.set(q.id, this.clock);
          this.events.emit(q.kind === 'port' ? 'port_arrived' : 'town_arrived', { id: q.id, name: q.name, regionId: q.region, first: isNew, fastTravel: false });
        }
        // Peaceful visit (design §2.11): every few minutes of travel, sooner in safe lands; not the same town twice in 10 min.
        const gap = this.placeLevel <= this.power - 1 ? TOWN_GAP_SAFE : TOWN_GAP;
        const visit = this.clock - this.lastTownVisit >= gap && now - (g.world!.interiors?.[q.id]?.at ?? 0) >= 10 * 60_000 && !this.battle;
        if (now - last >= 30 * 60_000) {
          ex.record(entry); ex.mark(q.id, now);
          const b = burst(90, true);
          this.signals.sound('chest');
          this.namedPlace = q.id;
          this.signals.toast({ title: isNew ? `Discovered ${q.name}` : `Rested at ${q.name}`, detail: `${q.kind === 'port' ? 'Port' : 'Town'} · +${format(b.xp)} XP, +${format(b.gd)} gold${isNew ? ' · fast travel unlocked' : ''}`, tone: 'region' });
        } else if (isNew) ex.record(entry);
        if (visit) { this.lastTownVisit = this.clock; this.enterInterior(q); }
        this.namedPlace = '';
        break;
      }
      case 'landmark': case 'island': case 'marvel': {
        if (!isNew) return;
        ex.record(entry); ex.mark(q.id, now);
        this.events.emit('landmark_reached', { id: q.id, kind: q.kind, name: q.name, regionId: q.region });
        // Now and then a discovery hides a chest.
        if (hash(g.seed, hashId(q.id), 53) % 100 < 15 && !this.treasure) {
          const c = walk(q.p, rightOf(this.pos, this.heading), 1.5).p;
          if (!this.chart.blocked(c)) this.treasure = { p: c, tier: Math.max(1, lootTier(g.level, hash(g.seed, hashId(q.id), 9))) };
        }
        const b = burst(30, false);
        this.signals.sound('region');
        this.signals.toast({ title: `Discovered ${q.name}`, detail: `${q.kind === 'island' ? 'Island' : q.kind === 'marvel' ? 'Sea marvel' : 'Landmark'} · +${format(b.xp)} XP`, tone: 'region' });
        break;
      }
      case 'shard': {
        if (!isNew) return;
        ex.record(entry); ex.mark(q.id, now);
        const got = ex.addShard();
        this.events.emit('shard_found', { id: q.id, name: q.name, counted: got, total: ex.shards });
        this.signals.sound('loot');
        this.signals.toast({ title: q.name, detail: got ? `Permanent +1% XP and gold (${ex.shards}/${SHARD_CAP})` : `All ${SHARD_CAP} shards already shine for you.`, tone: 'loot' });
        break;
      }
      case 'wreck': case 'dungeon': case 'castle': case 'wonder': {
        // Castles and dungeons are entered (design §2.10). Ruined castles are journaled as dungeons.
        const castle = q.kind === 'castle' ? castleOf(g.seed, q.region) : null;
        ex.record(castle?.ruined ? { ...entry, kind: 'dungeon' } : entry);
        if (g.world!.interiors?.[q.id]?.b || now - last < 10 * 60_000) return;
        if (castle && !castle.ruined && now - last >= 30 * 60_000) {
          const b = burst(90, true);
          this.namedPlace = q.id;
          this.signals.toast({ title: isNew ? `Discovered ${q.name}` : `Rested at ${q.name}`, detail: `Castle · +${format(b.xp)} XP, +${format(b.gd)} gold${isNew ? ' · fast travel unlocked' : ''}`, tone: 'region' });
        }
        ex.mark(q.id, now);
        this.enterInterior(q);
        break;
      }
      case 'lair': {
        ex.record(entry);
        if (now - last < 24 * 3600_000 || (this.lairBlock.get(q.id) ?? 0) > this.clock || this.battle) return;
        const reg = this.planet.regions[q.region];
        const info = REGIONS[reg.palette];
        const sea = reg.sea;
        const look: MonsterLook = sea
          ? { archetype: 6, hue: 190, size: 3, seed: q.region, special: q.region % 2 ? 'kraken' : 'ghost' }
          : { archetype: info.boss, hue: (info.hue[0] + 180) % 360, size: 3, seed: q.region };
        this.enemy = null;
        this.startBattle({ p: q.p, look, name: reg.guardian, boss: true, guardian: q.id, level: Math.max(reg.level, g.level) + 1 });
        this.signals.toast({ title: `${reg.guardian} awakens!`, detail: 'An optional guardian. Win within 40 s for a great reward.', tone: 'boss' });
        break;
      }
    }
    this.signals.save();
  }

  private updateBoat(dt: number) {
    const under = this.chart.water(this.pos);
    const a1 = this.chart.water(this.ahead(1.5)), a2 = this.chart.water(this.ahead(2.5));
    if (!this.boat && (under || (a1 && a2))) {
      this.boat = true;
      this.signals.sound('embark');
    } else if (this.boat && !under && !a1 && !a2) {
      this.boat = false;
      this.signals.sound('land');
      if (this.seaTiles >= 1) this.events.emit('ocean_crossed', { distance: Math.round(this.seaTiles) });
      this.seaTiles = 0;
    }
    if (this.boat && this.clock >= this.nextWave) {
      this.nextWave = this.clock + 3.2 + (hash(this.game.seed, Math.floor(this.clock), 5) % 100) / 40;
      this.signals.sound('wave');
    }
    this.boatT = clamp(this.boatT + (this.boat ? dt : -dt) / 0.6, 0, 1);
    if (this.boat && this.moving) this.seaTiles += SPEED * dt;
  }

  private explore() {
    const g = this.game;
    if (!this.enemy && this.clock >= this.nextEnemy) {
      const roll = hash(g.seed, ++this.spawnCount, this.region);
      const side = ((roll >>> 16) % 3 - 1) * 0.6;
      const p = this.ahead(10, side);
      if (this.chart.blocked(p)) { this.nextEnemy = this.clock + 1; return; }
      // The roster follows the biome blend under the spawn: palette B with probability mix (design §2.8).
      const bl = this.chart.blendAt(p);
      const pal = bl ? ((roll >>> 24) / 256 < bl.t ? bl.b : bl.a) : this.palette;
      const info = REGIONS[pal];
      const boss = false;
      const sea = this.chart.water(p);
      const size = boss ? 3 : (roll >>> 8) % 100 < BIG_CHANCE * 100 ? 2 : 1;
      let archetype: number, hue: number, name: string, special: MonsterLook['special'];
      let fauna: FaunaPick = { kind: 'biome' };
      if (boss) {
        archetype = info.boss; hue = (info.hue[0] + 180) % 360; name = info.bossName;
      } else if (sea) {
        const m = SEA_ROSTER[roll % SEA_ROSTER.length];
        archetype = m.archetype; hue = (m.hue + (roll >>> 20) % 30) % 360; name = `${size === 2 ? 'Great ' : ''}${m.name}`;
        special = m.special;
      } else if ((fauna = this.faunaAt(p, roll)).kind !== 'biome') {
        // Altitude and water species (design §2.5.2), blending in with height and wetness.
        const sp = fauna.species;
        archetype = sp.archetype; hue = (sp.hue + (roll >>> 20) % 20) % 360;
        name = fauna.kind === 'elder' ? sp.name : `${size === 2 ? 'Great ' : ''}${sp.name}`;
      } else {
        const pick = roll % info.roster.length;
        archetype = info.roster[pick]; hue = info.hue[pick];
        const adj = ADJECTIVES[pal][(roll >>> 12) % 4];
        name = `${size === 2 ? 'Great ' : ''}${adj} ${ARCHETYPES[archetype] ?? 'Beast'}`;
      }
      const rare = fauna.kind === 'elder';
      this.enemy = { p, look: { archetype, hue, size: (rare ? 2 : size) as 1 | 2 | 3, seed: roll, special }, name, boss, level: g.level, rare };
    }
    if (this.enemy) {
      const l = this.local(this.enemy.p);
      const near = Math.hypot(l.side, l.fwd) < (this.enemy.boss ? 3 : 1.5);
      if (near) {
        this.startBattle(this.enemy);
        this.enemy = null;
      } else if (Math.hypot(l.side, l.fwd) > 26) {
        this.enemy = null;
        this.nextEnemy = this.clock + 0.8;
      }
    }
  }

  /** Altitude/water species for a spawn at p, or { kind: 'biome' } for the regional roster. */
  private faunaAt(p: V3, roll: number): FaunaPick {
    const alt = this.chart.altAt(p);
    if (alt < 0) return { kind: 'biome' };
    const w = this.chart.wetness(p);
    const r = (k: number) => hash(this.game.seed, roll, k) % 10000 / 10000;
    return pickFauna({ a: alt / ALT_MAX, snow: w.snow > 0.2, wet: w.wet, marsh: w.marsh }, r(41), r(42), r(43));
  }

  private startBattle(foe: Target) {
    const max = monsterHp(foe.level ?? this.game.level, foe.look.size);
    this.battle = {
      foe, hp: max, max, elapsed: 0,
      next: this.game.heroes.map((_, i) => 0.25 + i * 0.22), actions: [0, 0, 0, 0], swing: [9, 9, 9, 9], cast: [9, 9, 9, 9],
      floats: [], fx: [], flash: 0, done: 0, hurt: 0, hitIn: 0.9, struck: -1, struckAt: -9, dealt: 0,
    };
    // [jobs]
    this.jobs.begin(this.game, {
      boss: !!foe.boss, guardian: !!foe.guardian, size: foe.look.size, level: foe.level ?? this.game.level, seed: foe.look.seed,
      family: foe.look.special ?? ARCHETYPES[foe.look.archetype] ?? 'Beast', biome: this.palette, atSea: this.boat,
    });
    setHeroStates(this.jobs.down, this.jobs.airborne);
    if (foe.boss) this.signals.music('battle');
  }

  private fight(dt: number) {
    const g = this.game;
    const b = this.battle!;
    const jb = this.jobs;
    b.elapsed += dt;
    stepTurns(b, dt, this.signals.sound);
    jb.step(dt);
    b.flash = 0;   // no white flash on hits: knockback and sparks instead (party.ts)
    for (let i = 0; i < 4; i++) { b.swing[i] += dt; b.cast[i] += dt; }
    if (b.done) {
      if (turnsBusy(b)) return;  // let the last queued turns play out before the payout
      b.done -= dt;
      if (b.done <= 0) this.finish(true);
      return;
    }
    // The foe hits back (design §4.5): the party HP pool g.hp drains continuously and stays the
    // balance authority. [jobs] Ward/Drag scale the drain, and job foe turns spread it over the
    // heroes (per-hero HP, KOs, cover) instead of the old cosmetic hit floats.
    const pain = damageRate(g, b.foe.level ?? g.level, b.foe.look.size) * dt * painScaleClamped(jb.painScale());
    g.hp = (g.hp ?? 1) - pain;
    const hit = jb.foeStep(g, dt, pain);
    if (hit) queueFoeTurn(b, hit.target, { amount: Math.max(1, Math.round(hit.frac * heroHp(g, hit.target))), ko: hit.ko, blocked: hit.blocked, covered: hit.covered });
    if (g.hp <= 0 || jb.wiped()) { this.wipe(); return; }
    const lvl = b.foe.level ?? g.level;
    let fled = false;
    const dps = partyDps(g);   // [jobs] balance bounds: dealt stays within 0.85x-1.25x of dps x elapsed
    for (let i = 0; i < 4 && b.hp > 0 && !fled; i++) {
      if (b.elapsed < b.next[i]) continue;
      b.next[i] += interval(g, i) / jb.speed();
      b.actions[i]++;
      const h = g.heroes[i];
      const known = spells(h);
      const special = known.length && b.actions[i] % 4 === 0 ? known[known.length - 1] : null;
      const crit = hash(g.seed, b.actions[i] * 7 + i, Math.floor(b.elapsed * 10)) % 10 === 0;
      const roll = 0.9 + (hash(i, b.actions[i], 5) % 21) / 100;
      const r = jb.act(g, i, { atk: attack(g, i), crit, roll, special, foeGold: monsterGold(g, lvl, b.foe.look.size) }, b.hp / b.max);
      if (r.skip) continue;
      if (r.gold) earnGold(g, r.gold);
      // [jobs] heals and life costs move the shared pool (a full single-hero heal = 1/4 of it)
      const healed = r.heals.reduce((t, x) => t + x.amount, 0) - r.selfCost;
      if (healed) g.hp = Math.max(0.01, Math.min(1, (g.hp ?? 1) + healed / 4));
      r.dmg = clampHit(r.dmg, b.dealt, dps, b.elapsed);
      b.dealt += r.dmg;
      b.hp = Math.max(0, b.hp - r.dmg);
      if (r.spell) b.cast[i] = 0;
      else b.swing[i] = 0;
      const physical = !r.spell;   // [jobs] only spells are cast; weapon skills, songs and stances swing
      const vfx = r.vfx;
      queueTurn(b, i, r.dmg, crit && !r.support, r.name, r.element, {
        support: r.support, weak: r.weak, gold: r.gold, physical, vfx,
        heals: r.heals.map(x => ({ target: x.target, amount: Math.round(x.amount * heroHp(g, x.target)) })),
      });
      if (r.flee) fled = true;
    }
    if (fled) { this.finish(false, 'fled'); return; }
    // [jobs] support-heavy parties still kill on 1.0 pace: chip damage up to the floor
    const lag = Math.max(...g.heroes.map((_, i) => interval(g, i)));
    const chip = Math.min(b.hp, topUp(b.dealt, dps, b.elapsed, lag));
    if (chip > 0) { b.hp -= chip; b.dealt += chip; }
    if (b.hp <= 0) {
      b.done = b.foe.boss ? VICTORY_BEAT : 0.45;
      if (b.foe.boss) this.signals.sound('victory');
      return;
    }
    if (b.foe.boss && b.elapsed >= BOSS_TIME) this.finish(false);
    else if (!b.foe.boss && b.elapsed >= FIGHT_LIMIT) this.finish(false);
  }

  private finish(won: boolean, why?: 'fled' | 'wiped') {
    const g = this.game;
    const b = this.battle!;
    this.battle = null;
    this.jobs.end(); // [jobs] downed heroes regroup at camp
    const size = b.foe.look.size;
    const lvl = b.foe.level ?? g.level;
    if (b.foe.guardian) { this.finishGuardian(b, won); return; }
    if (!won && b.foe.interior && this.inside) {
      const s = this.inside;
      if (b.foe.interior === 'boss') {
        s.atBoss = true; s.bossWait = 0;
        this.signals.music('overworld');
        this.signals.toast({ title: `${b.foe.name} holds its ground`, detail: 'Grow stronger, then tap to face it again.', tone: 'boss' });
      } else {
        this.leaveInterior({ title: 'The party retreats', detail: `The ${b.foe.name} is too strong. Level up and come back; progress is kept.`, tone: 'boss' });
      }
      this.signals.save();
      return;
    }
    if (!won && !b.foe.boss) {
      this.nextEnemy = this.clock + 4;
      this.signals.toast(why === 'fled'
        ? { title: 'The party slips away', detail: `Your thief led everyone clear of the ${b.foe.name}. Level up or steer for safer lands.`, tone: 'boss' }
        : why === 'wiped'
          ? { title: 'The party falls back', detail: `The ${b.foe.name} knocked out every hero. They regroup at camp; heal, level up, or steer for safer lands.`, tone: 'boss' }
          : { title: 'The party retreats', detail: `The ${b.foe.name} is too strong here. Steer for safer lands, or level up.`, tone: 'boss' });
      this.avoidDanger(true);
      return;
    }
    if (!won) return;
    const type = b.foe.look.special ?? ARCHETYPES[b.foe.look.archetype] ?? 'Beast';
    const tier = Math.floor(lvl);
    this.events.emit('kill', { monsterType: type, regionId: this.region, dangerTier: tier, atSea: this.boat, size });
    if (this.boat) this.events.emit('sea_monster_killed', { monsterType: type, regionId: this.region, dangerTier: tier });
    const xp = monsterXp(g, lvl, size);
    const gold = monsterGold(g, lvl, size);
    earnXp(g, xp);
    earnGold(g, gold);
    if (recordKill(g, lvl)) {
      this.signals.toast({ title: `Renown ${g.renown}!`, detail: `Hero and gear level caps rise to ${levelCap(g)} / ${gearCap(g)}.`, tone: 'level' });
    }
    this.rewardFloats.push({ text: `+${xp} XP`, color: '#9ff0c8', age: 0, x: 0, y: 0 }, { text: `+${gold} G`, color: '#ffd76a', age: -0.15, x: 0, y: 9 });
    this.signals.sound('xp');
    this.nextEnemy = this.clock + (size > 1 ? 4 : 2.4);
    if (b.foe.interior && this.inside) {
      this.interiorWon(b, lvl);
    } else if (b.foe.rare) {
      this.dropLoot(Math.max(1, tierCap(lvl)), 'Treasure of the ' + b.foe.name);
    } else if (hash(g.seed, g.totalKills, 77) % 100 < 3 + 2 * perk(g, 2)) {
      this.dropLoot(lootTier(lvl, hash(g.seed, g.totalKills, 3)), 'Dropped by the ' + b.foe.name);
    }
    this.signals.save();
  }

  private finishGuardian(b: Battle, won: boolean) {
    const g = this.game;
    const id = b.foe.guardian!;
    this.signals.music('overworld');
    if (!won) {
      this.lairBlock.set(id, this.clock + 60);
      this.signals.toast({ title: `${b.foe.name} holds its ground`, detail: 'Guardians are optional. Grow stronger and come back.', tone: 'boss' });
      this.signals.save();
      return;
    }
    const r = rates(g);
    const xp = Math.ceil(r.xp * 600), gold = Math.ceil(r.gold * 600);
    earnXp(g, xp); earnGold(g, gold);
    this.explorer.mark(id, Date.now());
    this.rewardFloats.push({ text: `+${format(xp)} XP`, color: '#9ff0c8', age: 0, x: 0, y: 0 }, { text: `+${format(gold)} G`, color: '#ffd76a', age: -0.15, x: 0, y: 9 });
    this.signals.toast({ title: `${b.foe.name} defeated!`, detail: `Guardian reward: +${format(xp)} XP, +${format(gold)} gold`, tone: 'region' });
    this.dropLoot(Math.max(1, tierCap((b.foe.level ?? g.level))), `Guarded by the ${b.foe.name}`);
    recordKill(g, b.foe.level ?? g.level);
    const lair = this.chart.pois.find(q => q.id === id);
    const regionId = lair?.region ?? this.region;
    this.events.emit('boss_defeated', { id, name: b.foe.name, regionId, sea: !!this.planet.regions[regionId]?.sea, level: b.foe.level ?? g.level });
    this.signals.save();
  }

  private dropLoot(tier: number, source: string) {
    const g = this.game;
    const slot = hash(g.seed, g.chests * 13 + g.totalKills, 11) % 12;
    const r = loot(g, slot, tier);
    if (r.stashed) {
      this.signals.sound('loot');
      this.signals.toast({ title: `Found a Tier ${tier} ${slots[slot % 3].toLowerCase()}!`, detail: `${source} · Equip it in Gear`, gear: slot, tone: 'loot' });
    } else if (r.equipped) {
      this.signals.sound('loot');
      this.signals.toast({ title: 'New gear equipped!', detail: `${source} · Tier ${tier}`, gear: slot, tone: 'loot' });
    } else {
      this.signals.sound('coin');
      this.signals.toast({ title: 'Loot salvaged', detail: `Tier ${tier} spare sold for ${r.gold.toLocaleString('en-US')} gold` });
    }
  }

  private openChest(tier: number) {
    const g = this.game;
    g.chests++;
    this.signals.sound('chest');
    if (g.chests === 1 || hash(g.seed, g.chests, 5) % 3 === 0) {
      this.dropLoot(Math.max(tier, g.chests === 1 ? 2 : 1), 'From a treasure chest');
    } else {
      const gold = monsterGold(g, g.level, 2) * 3;
      earnGold(g, gold);
      this.rewardFloats.push({ text: `+${gold} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      this.signals.toast({ title: 'Treasure chest', detail: `+${gold.toLocaleString('en-US')} gold` });
    }
    this.signals.save();
  }

  /**
   * Overworld view (design §8, rev 3): top-down 3/4 like classic JRPG overworlds. The ground is an
   * orthographic map of the chart around the party; trees, peaks, places, foes and heroes stand up
   * as sprites sorted by screen row. The camera's "up" is parallel-transported with the party, so
   * the map never spins when the party turns.
   */
  draw() {
    if (this.inside) this.drawInside(); else this.drawWorld();
    const d = this.dissolve;
    if (d) {
      const k = clamp(1 - d.t / DISSOLVE, 0, 1);
      this.ctx.globalAlpha = k * k * (3 - 2 * k);
      this.ctx.drawImage(d.img, 0, 0);
      this.ctx.globalAlpha = 1;
    }
  }

  /** Freeze the current frame so the next view dissolves out of it. */
  private snapshot() {
    const src = this.ctx.canvas;
    const img = this.dissolve?.img ?? document.createElement('canvas');
    img.width = src.width; img.height = src.height;
    img.getContext('2d')!.drawImage(src, 0, 0);
    this.dissolve = { img, t: 0 };
  }

  /** Per-biome light and fog from the smoothed ambient weights (all ten, so three-way corners stay smooth). */
  private drawLight() {
    const ctx = this.ctx;
    let sum = 0, fa = 0;
    const t = [0, 0, 0], f = [0, 0, 0];
    this.amb.forEach((w, i) => {
      if (w <= 0) return;
      sum += w; fa += LIGHT[i].fogA * w;
      for (let k = 0; k < 3; k++) { t[k] += LIGHT[i].tint[k] * w; f[k] += LIGHT[i].fog[k] * w; }
    });
    if (sum <= 0) return;
    const tr = t.map(v => Math.round(v / sum)), fr = f.map(v => Math.round(v / sum));
    fa /= sum;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${tr.join(',')})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createRadialGradient(VIEW_X, VIEW_Y - 40, 70, VIEW_X, VIEW_Y - 40, 210);
    g.addColorStop(0, `rgba(${fr.join(',')},0)`);
    g.addColorStop(1, `rgba(${fr.join(',')},${fa.toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  /**
   * The real horizon (design §3.2): sky, then the skyline ray-marched from the heightfield (cached,
   * rebuilt as the party moves), then landmarks clipped by nearer terrain, then a ground mist.
   */
  private drawSkyline(p: V3, up: V3, screen: (q: V3) => { x: number; y: number }) {
    const ctx = this.ctx, g = this.game;
    const sky = this.sky ??= { hf: new Heightfield(g.seed), layer: Object.assign(document.createElement('canvas'), { width: W, height: HORIZON + 24 }), p: null, up: null, at: -9, pending: true, cols: [], marks: [], queue: [] };
    const amb = this.ambient, ba = BIOMES[amb.a], bb = BIOMES[amb.b];
    const skyRgb = (i: number) => mix(hexRgb(ba.sky[i]), hexRgb(bb.sky[i]), amb.k);
    const horizonRgb = skyRgb(2);
    const haze = mix(horizonRgb, [190, 210, 240], 0.5);
    const bottom = HORIZON + 10;
    // Rebuild after ¾ tile of travel or ½° of camera turn; columns are re-marched over two frames
    // (interleaved), so a rebuild never costs one frame the whole fan (design §3.2).
    const moved = !sky.p || angle(sky.p, p) * RADIUS > 0.75 || !sky.up || angle(sky.up, up) > 0.5 * Math.PI / 180;
    if (moved || (sky.pending && !sky.queue.length && this.clock - sky.at > 0.15)) {
      sky.p = p; sky.up = up; sky.at = this.clock; sky.pending = false;
      // Columns still waiting from the last rebuild go first, so none stays stale while the camera turns.
      const order: number[] = [];
      for (let k = 0; k < SKY_COLS; k += 2) order.push(k);
      for (let k = 1; k < SKY_COLS; k += 2) order.push(k);
      const waiting = new Set(sky.queue);
      sky.queue = [...sky.queue, ...order.filter(k => !waiting.has(k))];
      sky.hf.budget = 60;
      sky.marks = [];
      for (const s of visibleLandmarks(g.seed, p, up)) {
        // Close enough to stand on the visible map: the map sprite shows it instead (one version only).
        const m = screen(s.lm.p);
        if (m.y >= HORIZON + 4 && m.y < H && m.x > -10 && m.x < W + 10) continue;
        const gh = sky.hf.sample(s.lm.p)?.h ?? 0;
        sky.marks.push({ s, box: landmarkBox(s, gh) });
      }
    }
    if (sky.queue.length) {
      sky.hf.budget = Math.max(sky.hf.budget, 30);
      const lc = sky.layer.getContext('2d')!;
      const cw = W / SKY_COLS;
      for (const idx of sky.queue.splice(0, SKY_COLS / 2)) {
        const x0 = idx * cw, x = x0 + cw / 2;
        const col = marchColumn(sky.hf, sky.p!, sky.up!, x, bottom);
        sky.cols[idx] = col;
        lc.clearRect(x0, 0, cw, sky.layer.height);
        lc.fillStyle = `rgb(${haze.join(',')})`;
        lc.fillRect(x0, HORIZON - 2, cw, bottom - HORIZON + 2);
        for (const sg of col.segs) {
          const c = sg.c;
          // Same heights and snow line as the map (design §2.5.2).
          const t = c.water ? Tile.Sea : c.snow ? Tile.Snow : c.mountain ? Tile.Mountain : c.forest ? Tile.Forest : Tile.Ground;
          const ia = (c.palA * TILE_KINDS + t) * 3, ib = (c.palB * TILE_KINDS + t) * 3;
          let rgb = [0, 1, 2].map(k => COLOR_FLAT[ia + k] + (COLOR_FLAT[ib + k] - COLOR_FLAT[ia + k]) * c.mix);
          rgb = mix(rgb, haze, 1 - Math.exp(-sg.d / 260));
          lc.fillStyle = `rgb(${rgb.join(',')})`;
          const y0 = Math.floor(sg.y0), y1 = Math.ceil(sg.y1);
          lc.fillRect(x0, y0, cw, y1 - y0);
        }
        if (sky.hf.budget <= 0) sky.pending = true;
      }
    }
    // Sky gradient from the ambient biome blend.
    const top = skyRgb(0), midc = skyRgb(1);
    const grad = ctx.createLinearGradient(0, 0, 0, HORIZON);
    grad.addColorStop(0, `rgb(${top.join(',')})`);
    grad.addColorStop(0.6, `rgb(${midc.join(',')})`);
    grad.addColorStop(1, `rgb(${horizonRgb.join(',')})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, HORIZON);
    ctx.drawImage(sky.layer, 0, 0);
    // Landmarks, far to near, each clipped by the terrain in front of it.
    for (const { s, box } of sky.marks) {
      const col = sky.cols[clamp(Math.floor(s.x / (W / SKY_COLS)), 0, SKY_COLS - 1)];
      const occ = col ? occlusionAt(col, s.d, bottom) : bottom;
      const k = 1 - Math.exp(-s.d / 260);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, Math.ceil(occ)); ctx.clip();
      drawLandmark(ctx, s.lm.kind, s.x, box.yb, box.h, this.planet.regions[s.lm.region]?.palette ?? 0,
        (c, shade) => `rgb(${mix(c.map(v => clamp(v + shade, 0, 255)), haze, k).join(',')})`, this.clock);
      ctx.restore();
    }
    // Ground mist where the skyline meets the map.
    const mist = ctx.createLinearGradient(0, HORIZON - 4, 0, bottom + 12);
    mist.addColorStop(0, `rgba(${haze.join(',')},0)`);
    mist.addColorStop(0.55, `rgba(${haze.join(',')},0.55)`);
    mist.addColorStop(1, `rgba(${haze.join(',')},0)`);
    ctx.fillStyle = mist;
    ctx.fillRect(0, HORIZON - 4, W, bottom - HORIZON + 16);
  }

  /** A tap on the skyline steers toward what is there (design §3.2). */
  private tapSky(x: number, y: number): boolean {
    const sky = this.sky;
    if (!sky || this.defeat || this.battle || this.travel || y > HORIZON + 14) return false;
    const hits = sky.marks.filter(({ box }) => x >= box.x - 3 && x <= box.x + box.w + 3 && y >= box.y - 3 && y <= box.yb + 3);
    if (hits.length) {
      const m = hits.sort((a, b) => a.s.d - b.s.d)[0].s;
      this.headToward(m.lm.p, m.lm.name);
      return true;
    }
    const col = sky.cols[clamp(Math.floor(x / (W / SKY_COLS)), 0, SKY_COLS - 1)];
    const seg = col?.segs.find(sg => y >= sg.y0 - 1 && y < sg.y1 + 1);
    if (!seg) return false;
    const c = seg.c;
    this.headToward(seg.p, c.water ? 'the coast' : c.mountain || seg.h > 30 ? 'the peaks' : c.forest ? 'the forest' : seg.h > 10 ? 'the hills' : 'the far lands');
    return true;
  }

  private drawWorld() {
    const g = this.game;
    const ctx = this.ctx;
    const p = this.pos;
    const up = this.cameraUp();
    const right = norm(cross(up, p));
    this.drawGround(p, up, right);
    ctx.drawImage(this.buffer, 0, 0);

    const objs: { y: number; draw: () => void }[] = [];
    /** Screen position of a surface point. */
    const screen = (q: V3) => {
      const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      return { x: VIEW_X + dot(d, right) * RADIUS * PX, y: VIEW_Y - dot(d, up) * RADIUS * PX };
    };
    const at = (q: V3, k: number, render: () => void, bias = 0) => {
      const s = screen(q);
      if (s.x < -30 || s.x > W + 30 || s.y < HORIZON + 4 || s.y > H + 50) return;
      objs.push({ y: s.y + bias, draw: () => {
        ctx.save();
        ctx.translate(Math.round(s.x), Math.round(s.y));
        ctx.scale(k, k);
        render();
        ctx.restore();
      } });
    };

    this.drawProps(objs, p, up, right);

    for (const poi of this.chart.pois) {
      const q = this.chart.fromChart(poi.cx, poi.cy);
      const pal = this.planet.regions[poi.region]?.palette ?? this.palette;
      at(q, poi.kind === 'wonder' ? 1 : 0.62, () => poiSprite(ctx, poi.kind as PoiKind, pal, this.clock, this.explorer.known(poi.id)));
    }
    if (this.enemy) { const e = this.enemy; at(e.p, e.look.size === 1 ? 0.5 : 0.6, () => foe(ctx, e.look, this.clock, false)); }
    if (this.treasure) {
      const t = this.treasure;
      at(t.p, 0.5, () => {
        chest(ctx, false, t.tier);
        const hgt = 24 + Math.floor(Math.sin(this.clock * 6) * 3);
        box(ctx, '#ffeb9f', -1, -hgt - 3, 2, 7);
        box(ctx, '#fff6c2', -3, -hgt - 1, 6, 2);
      });
    }

    // The party: the leader at the centre, the others following its trail. In the boat they sit in it.
    const t = this.boatT;
    const d = this.defeat;
    const b = this.battle;
    const trail = this.trail;
    if (t > 0.5) {
      at(p, 0.62, () => {
        boatBack(ctx, this.clock);
        for (let i = 0; i < 4; i++) {
          ctx.save();
          ctx.translate((i - 1.5) * 11, -5 + Math.round(Math.sin(this.clock * 3 + i) * 0.6));
          avatar(ctx, g.heroes[i].job, this.clock + i / 11, item(g, i * 3, g.gear[i * 3], false));
          ctx.restore();
        }
        boatFront(ctx, this.clock, this.moving);
      });
    } else {
      for (let i = 3; i >= 0; i--) {
        const q = i === 0 ? p : trail[Math.min(trail.length - 1, i * 2 - 1)] ?? p;
        const fall = d && !d.respawned ? clamp((d.t - i * 0.15) / (FALL - 0.45), 0, 1) : 0;
        const rise = d && d.respawned ? clamp((d.t - FALL - DIM) / RISE, 0, 1) : 1;
        at(q, 0.62, () => {
          box(ctx, '#00000038', -6, -1, 12, 3);
          ctx.globalAlpha = (1 - fall * 0.85) * rise;
          if (fall) ctx.rotate(fall * (i % 2 ? 1.45 : -1.45));
          avatar(ctx, g.heroes[i].job, b || d || this.resting || !this.moving ? 0 : this.clock + i / 11, item(g, i * 3, g.gear[i * 3], false));
          ctx.globalAlpha = 1;
        }, 0.01 * (4 - i));
      }
      if (this.resting) at(walk(p, right, 1.2).p, 0.6, () => camp(ctx));
    }
    this.drawSkyline(p, up, screen);
    objs.sort((a, c) => a.y - c.y).forEach(o => o.draw());

    // Intended heading: a soft chevron while the player steers (and briefly after).
    if (this.clock < this.manualUntil - IDLE_AUTOPILOT + 2.5 && !b) {
      const fi = norm(cross(this.pole, p));
      const ax = dot(fi, right), ay = -dot(fi, up), l = Math.hypot(ax, ay) || 1;
      const cx = VIEW_X + ax / l * 30, cy = VIEW_Y - 8 + ay / l * 30;
      ctx.globalAlpha = 0.8;
      for (let k = 0; k < 3; k++) box(ctx, '#fff6c2', Math.round(cx + ax / l * k * 3) - 1, Math.round(cy + ay / l * k * 3) - 1, 3, 3);
      ctx.globalAlpha = 1;
    }
    this.drawWeather();
    this.drawLight();
    if (b) {
      const amb = this.ambient, pa = BIOMES[amb.a], pb = BIOMES[amb.b];
      this.drawBattleStage(b, `rgb(${mix(pa.turf, pb.turf, amb.k).join(',')})`, `rgb(${mix(pa.path, pb.path, amb.k).join(',')})`);
    }
    this.drawHp();
    this.drawFloats();
  }

  /** Screen "up" on the sphere: parallel-transported from the last frame (north at first). */
  private cameraUp(): V3 {
    const p = this.pos;
    let u = this.camUp ? tangent(p, this.camUp) : tangent(p, [0, 0, 1]);
    if (!u.every(Number.isFinite) || Math.hypot(...u) < 0.5) u = this.heading;
    // Ease toward the intended heading (never the meander), so what the party travels toward stands on
    // the horizon (design §3.2): at most 12°/s, slower when nearly aligned.
    const dt = clamp(this.clock - this.camClock, 0, 0.1);
    this.camClock = this.clock;
    const fi = tangent(p, cross(this.pole, p));
    if (!this.battle && !this.defeat && fi.every(Number.isFinite)) {
      const r = norm(cross(u, p));
      const a = Math.atan2(dot(fi, r), dot(fi, u));
      const step = Math.sign(a) * Math.min(Math.abs(a), Math.min(12 * Math.PI / 180, Math.abs(a) * 0.9) * dt);
      u = tangent(p, [u[0] * Math.cos(step) + r[0] * Math.sin(step), u[1] * Math.cos(step) + r[1] * Math.sin(step), u[2] * Math.cos(step) + r[2] * Math.sin(step)]);
    }
    this.camUp = u;
    return u;
  }

  /** A battle plays out on a stage in front of the dimmed map (overworld and interiors alike). */
  private drawBattleStage(b: Battle, floor: string, edge: string) {
    const ctx = this.ctx, g = this.game;
    ctx.globalAlpha = 0.62;
    box(ctx, '#05040a', 0, 0, W, H);
    ctx.globalAlpha = 1;
    box(ctx, floor, 0, 136, W, 70);
    box(ctx, '#00000040', 0, 136, W, 70);
    box(ctx, edge, 0, 132, W, 4);
    // [jobs] FF3 presentation on the stage (party.ts): half-circle formation, turn queue, step-outs,
    // fanned numbers, and the procedural spell casts (rune, dim, effect, zoom; docs §14).
    partyFrame(this.clock, g, b);
    spellUnder(ctx, W, H);
    ctx.save();
    ctx.translate(90, 156);
    box(ctx, '#00000040', -14, -1, 28, 3);
    const top = b.foe.look.size === 3 ? -52 : b.foe.look.size === 2 ? -38 : -30;
    ctx.save();
    foePose(ctx, b);   // lunge, knockback and death fade
    const beat = b.foe.boss && b.done > 0 ? b.done / VICTORY_BEAT : 1;
    ctx.globalAlpha *= beat;
    foe(ctx, b.foe.look, this.clock, false);
    foeHits(ctx, b);
    ctx.restore();
    box(ctx, ink, -16, top, 32, 5);
    box(ctx, '#7a2f45', -15, top + 1, 30, 3);
    const w = Math.ceil(30 * shownHp(b) / b.max);
    if (w) box(ctx, b.foe.boss ? '#ff9a52' : '#9fe070', -15, top + 1, w, 3);
    ctx.globalAlpha = 1;
    ctx.restore();
    // Heroes on the arc: party.ts formation units mapped onto the flat stage (far heroes drawn first).
    const cheer = b.foe.boss && b.done > 0 ? VICTORY_BEAT - b.done : -1;
    const pos = [0, 1, 2, 3].map(i => ({ i, x: 90 + partySide(i) * 30, y: 156 + (foeDistance(b) - partyFwd(i, b)) * 36 }));
    pos.sort((a, c) => a.y - c.y);
    for (const { i, x, y } of pos) {
      const hop = cheer >= 0 ? Math.round(Math.abs(Math.sin(cheer * 7 - i * 0.6)) * 7) : 0;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y) - hop);
      box(ctx, '#00000038', -6, -1, 12, 3);
      drawHero(ctx, g, i, b, this.clock);
      ctx.restore();
    }
    spellOver(ctx, W, H);
    drawShots(ctx);
    spellZoom(ctx, W, H);
  }

  // ---- castles and dungeons (design §2.10) ------------------------------------------------

  /** What the party is inside, for the HUD and modules (null on the overworld). */
  get interior() {
    const s = this.inside;
    return s ? { id: s.plan.id, kind: s.plan.kind, theme: s.plan.theme, name: s.plan.name, floor: s.floor, floors: s.plan.floors, atBoss: s.atBoss, offer: s.offer?.label ?? null } : null;
  }

  private ageFloats(dt: number) {
    for (const f of this.rewardFloats) f.age += dt;
    this.rewardFloats = this.rewardFloats.filter(f => f.age < 1.4);
    for (const f of this.heroFloats) f.age += dt;
    this.heroFloats = this.heroFloats.filter(f => f.age < 0.9);
  }

  private progress() { return interiorProgress(this.game.world!, this.inside!.plan.id); }

  private floorLabel(n = this.inside?.floor ?? 0) {
    return this.inside?.plan.theme === 'tower' ? `F${n + 1}` : `B${n + 1}`;
  }

  private bossName() {
    const s = this.inside!, c = s.plan.castle;
    if (s.plan.theme === 'haunted' && c) return `The Fallen ${c.title} ${c.ruler}`;
    const info = REGIONS[this.planet.regions[s.plan.region]?.palette ?? 0];
    return `${ARCHETYPES[info.boss]} of ${s.plan.name.replace(/^The /, 'the ')}`;
  }

  private bossLook(kind: 'mini' | 'boss'): MonsterLook {
    const s = this.inside!, info = REGIONS[this.planet.regions[s.plan.region]?.palette ?? 0];
    const h = hashId(s.plan.id);
    if (kind === 'boss') return { archetype: info.boss, hue: (info.hue[0] + 180) % 360, size: 3, seed: h };
    const pick = h % info.roster.length;
    return { archetype: info.roster[pick], hue: info.hue[pick], size: 2, seed: h ^ s.floor };
  }

  /** Encounter level inside: the entrance danger plus 0.35 per floor, never below the party floor. */
  private interiorLevel(extra = 0) {
    const s = this.inside!;
    return encounterLevel(s.plan.level + 0.35 * s.floor, partyPower(this.game)) + extra;
  }

  /** Walk into a castle or dungeon. Returns false when there is nothing to enter (or it is cleared). */
  private enterInterior(q: PoiRef, floor?: number, resume = false): boolean {
    const g = this.game, w = g.world!;
    const castle = q.kind === 'castle' ? castleOf(g.seed, q.region) : null;
    const plan = planInterior(g.seed, q, danger(g.seed, q.p, this.planet.spawn), this.planet.regions[q.region]?.palette ?? this.palette, castle);
    if (!plan) return false;
    const first = !w.interiors?.[q.id];
    const prog = interiorProgress(w, q.id);
    if (plan.kind === 'dungeon' && prog.b) return false;
    void prog;
    const entry = { p: w.p, f: w.f };
    if (!resume) this.snapshot();
    this.enemy = null; this.treasure = null; this.path = []; this.resting = false; this.battle = null;
    const at = { x: 0, y: 0 };
    this.inside = {
      plan, floor: 0, map: null as unknown as Floor, art: null as unknown as HTMLCanvasElement,
      x: 0, y: 0, cell: at, route: [], trail: [], goal: null, stepIn: 0, fade: { kind: 'in', t: 0 },
      atBoss: false, bossWait: 0, bossSeen: false, stop: 0, wait: 0, offer: null,
      advance: true, linger: false, talkTo: null, bubble: null, time: 0, cam: { ox: 0, oy: 0 },
      poi: { id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p }, entry,
    };
    w.inside = { ...this.inside.poi, floor: 0, entry };
    this.loadFloor(Math.min(plan.floors - 1, floor ?? prog.f ?? 0));
    if (!resume) {
      if (plan.kind === 'town') {
        this.events.emit('town_visited', { id: q.id, name: q.name, regionId: q.region, port: plan.theme === 'port' });
        if (this.namedPlace !== q.id) this.signals.toast({ title: q.name, detail: `${THEMES[plan.theme].label} · ${this.planet.regions[q.region]?.name ?? ''}`, tone: 'region' });
        track('town_visit', { port: plan.theme === 'port', first, region: q.region });
      } else if (plan.kind === 'castle') {
        this.events.emit('castle_visited', { id: q.id, name: q.name, regionId: q.region, ruler: `${castle!.title} ${castle!.ruler}`, first });
        if (this.namedPlace !== q.id) this.signals.toast({ title: q.name, detail: `${castle!.title} ${castle!.ruler}'s court`, tone: 'region' });
        for (const n of this.inside.map.npcs.filter(n => n.role === 'guard').slice(0, 2)) this.events.emit('npc_met', { castleId: q.id, role: 'guard', name: n.name });
        track('castle_visit', { first, region: q.region });
      } else {
        this.events.emit('dungeon_entered', { id: q.id, name: q.name, regionId: q.region, theme: plan.theme, floors: plan.floors, floor: this.inside.floor });
        track('dungeon_enter', { theme: plan.theme, floors: plan.floors, floor: this.inside.floor });
        this.signals.toast({ title: `Entering ${q.name}`, detail: `${THEMES[plan.theme].label} · ${plan.floors} floors · Lv ${Math.round(this.interiorLevel())}`, tone: 'boss' });
      }
    }
    this.namedPlace = '';
    this.signals.sound('region');
    this.signals.save();
    return true;
  }

  private loadFloor(n: number) {
    const s = this.inside!, g = this.game;
    s.floor = n;
    s.map = generateFloor(s.plan, n, DAY());
    s.art = renderFloor(s.map, s.plan.theme, hash(g.seed, hashId(s.plan.id), n));
    const st = s.map.start;
    s.x = st.x; s.y = st.y; s.cell = { ...st };
    s.route = []; s.trail = [st, st, st, st]; s.goal = null;
    s.stepIn = 14 + hash(g.seed, hashId(s.plan.id), n * 7) % 9;
    s.atBoss = false; s.bossWait = 0; s.stop = 0; s.wait = 0; s.offer = null; s.bubble = null;
    const prog = this.progress();
    prog.f = Math.max(prog.f, n);
    g.world!.inside!.floor = n;
  }

  /** Leave with the iris-out transition (progress is kept); an optional notice after arriving outside. */
  private leaveInterior(why?: Notice) {
    const s = this.inside;
    if (!s || s.fade?.kind === 'out') return;
    s.fade = { kind: 'out', t: 0, why };
    s.offer = null; s.atBoss = false;
  }

  /** Back on the overworld, a couple of tiles past the entrance, facing on. */
  private exitInterior() {
    const s = this.inside!, w = this.game.world!;
    this.inside = null;
    w.inside = undefined;
    this.explorer.mark(s.poi.id, Date.now());
    const out = walk(s.entry.p, s.entry.f, 2.5);
    this.jump(this.chart.blocked(out.p) ? s.entry.p : out.p, s.entry.f);
    this.nextEnemy = this.clock + 3;
    this.manualUntil = 0;
    this.signals.save();
  }

  private updateInside(dt: number) {
    const s = this.inside!;
    this.ageFloats(dt);
    this.emitPlace();
    s.time += dt;
    if (s.bubble && (s.bubble.t -= dt) <= 0) s.bubble = null;
    if (s.fade) {
      const fd = s.fade;
      fd.t += dt;
      if (fd.kind === 'in' && fd.t >= IN_FADE) s.fade = null;
      else if (fd.kind === 'stairs') {
        if (!fd.done) {
          fd.done = true;
          this.snapshot();
          this.loadFloor(s.floor + 1);
          this.events.emit('dungeon_floor', { id: s.plan.id, floor: s.floor, floors: s.plan.floors });
          this.signals.save();
        }
        if (fd.t >= STAIRS) s.fade = null;
      } else if (fd.kind === 'out') {
        this.snapshot();
        this.exitInterior();
        if (fd.why) this.signals.toast(fd.why);
        return;
      }
      if (s.fade) return;
    }
    if (this.battle) { this.fight(dt); return; }
    this.recover(dt);
    this.moving = false;
    if (this.resting) return;
    if (s.wait > 0) {
      s.wait -= dt;
      if (s.wait <= 0) { s.offer = null; s.goal = null; if (s.advance) s.stop++; }
      return;
    }
    if (s.atBoss) {
      s.bossWait += dt;
      if (s.bossWait >= BOSS_WAIT) this.leaveInterior({ title: 'The party climbs back out', detail: `${this.bossName()} still waits below. Come back and tap to face it; progress is kept.`, tone: 'boss' });
      return;
    }
    if (!s.goal) {
      s.goal = this.nextGoal();
      if (!s.goal) { this.leaveInterior(); return; }
      s.route = this.routeTo(s.goal);
    }
    let step = IN_SPEED * dt;
    while (step > 0 && s.route.length) {
      const n = s.route[0];
      const dx = n.x - s.x, dy = n.y - s.y, d = Math.hypot(dx, dy);
      if (d <= step) {
        s.x = n.x; s.y = n.y; step -= d;
        s.route.shift();
        this.enterCell(n);
        if (this.battle || s.fade) return;
      } else { s.x += dx / d * step; s.y += dy / d * step; step = 0; }
      this.moving = true;
    }
    if (!s.route.length) this.arrive(s.goal);
  }

  private enterCell(c: Cell) {
    const s = this.inside!;
    s.cell = c;
    s.trail.unshift(c);
    s.trail.length = 4;
    this.game.distance += 1;
    if (s.plan.kind !== 'dungeon' || s.goal?.kind === 'boss' && s.route.length < 3) return;
    if (--s.stepIn <= 0) {
      s.stepIn = 14 + hash(this.game.seed, this.spawnCount, 17) % 9;
      this.interiorFight('fight');
    }
  }

  private nextGoal(): Goal | null {
    const s = this.inside!, m = s.map;
    if (s.plan.kind !== 'dungeon') {
      if (s.talkTo !== null) {
        const i = s.talkTo;
        s.talkTo = null;
        return { kind: 'stop', at: m.npcs[i].at, index: -1 - i };
      }
      let st: Stop | undefined = m.stops[s.stop];
      // An idle town visit wraps up after about a minute and a half (unless the player chose Stay).
      if (s.plan.kind === 'town' && !s.linger && s.time > TOWN_VISIT_MAX) st = m.stops[s.stop = m.stops.length - 1];
      if (st?.kind === 'exit' && s.linger) {
        const vill = m.npcs.map((n, i) => ({ n, i })).filter(o => o.n.role === 'villager' || s.plan.kind === 'castle');
        if (vill.length) {
          const o = vill[hash(this.game.seed, Math.floor(s.time), 23) % vill.length];
          return { kind: 'stop', at: o.n.at, index: -1 - o.i };
        }
      }
      return st ? { kind: st.kind === 'exit' ? 'exit' : 'stop', at: st.at, index: s.stop } : { kind: 'exit', at: m.up };
    }
    const prog = this.progress(), bits = prog.c[s.floor] ?? 0;
    let best: Goal | null = null, bd = Infinity;
    m.chests.forEach((c, i) => {
      if (bits & (1 << i)) return;
      const d = pathTo(m, s.cell, c).length;
      if (d && d < bd) { bd = d; best = { kind: 'chest', at: c, index: i }; }
    });
    if (best) return best;
    if (m.miniBoss && !prog.m) return { kind: 'mini', at: m.miniBoss };
    if (m.down) return { kind: 'down', at: m.down };
    if (m.boss && !prog.b) return { kind: 'boss', at: m.boss };
    if (m.portal) return { kind: 'portal', at: m.portal };
    return null;
  }

  private routeTo(goal: Goal): Cell[] {
    const s = this.inside!, m = s.map;
    const target = goal.kind === 'exit' ? m.up : goal.at;
    if (target.x === s.cell.x && target.y === s.cell.y) return [];
    const path = pathTo(m, s.cell, target);
    // Stop beside chests (solid) and in front of the boss.
    if (goal.kind === 'chest' || goal.kind === 'boss' || (goal.kind === 'stop' && !passable(m, target.x, target.y))) path.pop();
    return path;
  }

  private arrive(goal: Goal) {
    const s = this.inside!, g = this.game;
    switch (goal.kind) {
      case 'chest': {
        const prog = this.progress();
        prog.c[s.floor] = (prog.c[s.floor] ?? 0) | 1 << goal.index!;
        s.goal = null;
        this.interiorChest();
        break;
      }
      case 'mini': s.goal = null; this.interiorFight('mini'); break;
      case 'down': s.goal = null; s.fade = { kind: 'stairs', t: 0 }; this.signals.sound('land'); break;
      case 'boss':
        s.goal = null; s.atBoss = true; s.bossWait = 0;
        if (!s.bossSeen) {
          s.bossSeen = true;
          this.signals.toast({ title: `${this.bossName()} waits beyond the door`, detail: 'Tap the screen to face it. Bosses need you here.', tone: 'boss' });
        }
        break;
      case 'portal': this.leaveInterior(); break;
      case 'exit': this.leaveInterior(); break;
      case 'stop': {
        const i = goal.index!;
        s.advance = i >= 0;
        this.castleStop(i >= 0 ? s.map.stops[i] : { at: goal.at, kind: 'talk', npc: -1 - i });
        break;
      }
    }
    void g;
  }

  private castleStop(stop: Stop) {
    const s = this.inside!, g = this.game, c = s.plan.castle;
    const talk = (role: NpcRole, fallback: string, who?: { name: string; at: Cell }) => {
      const n = who ?? s.map.npcs.find(x => x.role === role) ?? { name: role === 'board' ? 'the quest board' : role, at: stop.at };
      this.events.emit('npc_met', { castleId: s.plan.id, role, name: n.name });
      track('npc_talk', { role, kind: s.plan.kind });
      let line = fallback;
      try {
        const r = this.interiorHooks.talk?.(role, { id: s.plan.id, kind: s.plan.kind === 'town' ? 'town' : 'castle', name: s.plan.name, regionId: s.plan.region, ruler: c ? `${c.title} ${c.ruler}` : '', npc: n.name });
        if (r) { line = r.line; r.action?.(); }
      } catch (err) { console.error('interior hook failed', err); }
      return { n, line };
    };
    const say = (at: Cell, line: string, t = 3.2) => { if (line) s.bubble = { at, lines: wrap(line, 27, 5), t }; };
    const day = DAY(), town = hashId(s.plan.id);
    switch (stop.kind) {
      case 'ruler': {
        const { n, line } = talk('ruler', RULER_LINES[hash(g.seed, hashId(s.plan.id), Math.floor(Date.now() / 86_400_000)) % RULER_LINES.length]);
        this.signals.toast({ title: n.name, detail: line, tone: 'region' });
        s.wait = 2.5;
        break;
      }
      case 'smith': case 'merchant': {
        talk(stop.kind, '');
        s.offer = this.makeOffer(stop.kind);
        s.wait = s.offer ? OFFER_WAIT : 0.8;
        break;
      }
      case 'chapel': {
        if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
        g.hp = 1;
        this.resting = false;
        this.signals.sound('xp');
        s.wait = 1.5;
        break;
      }
      case 'sage': {
        const { n, line } = talk('sage', '');
        if (line) this.signals.toast({ title: n.name, detail: line, tone: 'region' });
        s.wait = line ? 2.5 : 0.8;
        break;
      }
      case 'talk': {
        const npc = s.map.npcs[stop.npc!];
        if (!npc) { s.wait = 0.1; break; }
        const { line } = talk(npc.role, villagerLine(g.seed, town, stop.npc!, day, this.talkContext()), npc);
        say(npc.at, line);
        s.wait = 3.2;
        break;
      }
      case 'inn': {
        const { n, line } = talk('innkeeper', placeLine('inn', g.seed, town, day));
        say(n.at, line, 2.6);
        if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
        g.hp = 1; this.resting = false;
        this.signals.sound('xp');
        s.wait = 2.6;
        break;
      }
      case 'shop': {
        const { n, line } = talk('shopkeeper', placeLine('shop', g.seed, town, day));
        say(n.at, line, 4.5);
        s.offer = this.makeOffer('merchant');
        s.wait = s.offer ? 4.5 : 2;
        break;
      }
      case 'church': {
        const { n, line } = talk('priest', placeLine('church', g.seed, town, day));
        say(n.at, line, 2.4);
        s.wait = 2.4;
        break;
      }
      case 'board': {
        const { line } = talk('board', placeLine('board', g.seed, town, day));
        say(stop.at, line, 3);
        s.wait = 3;
        break;
      }
      case 'hidden': {
        const prog = this.progress();
        s.wait = 0.6;
        if (prog.h === day) break;
        prog.h = day;
        this.signals.sound('chest');
        const lvl = encounterLevel(this.placeLevel, partyPower(g));
        if (hash(g.seed, town, day) % 4 === 0) this.dropLoot(Math.max(1, lootTier(lvl, hash(g.seed, town, day + 1))), `Hidden in ${s.plan.name}`);
        else {
          const gold = Math.ceil(monsterGold(g, lvl, 1) * 2);
          earnGold(g, gold);
          this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
          this.signals.toast({ title: 'Something shiny!', detail: `Found ${format(gold)} gold tucked away in ${s.plan.name}.` });
        }
        this.signals.save();
        break;
      }
      case 'exit': this.leaveInterior(); break;
    }
  }

  /** What villagers can gossip about: places in view with a compass direction, a shard if one is near. */
  private talkContext() {
    const s = this.inside!, p = s.poi.p;
    const north = tangent(p, [0, 0, 1]), east = cross(north, p);
    const dirTo = (q: V3) => { const t = tangent(p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]); return compass(Math.atan2(dot(t, east), dot(t, north))); };
    const places: { name: string; kind: TalkContext['places'][number]['kind']; dir: string }[] = [];
    let shard: string | undefined;
    for (const q of this.chart.pois) {
      if (q.id === s.poi.id || angle(q.p, p) * RADIUS < 3) continue;
      if (q.kind === 'shard' && !this.explorer.found[q.id]) shard = dirTo(q.p);
      else if ((q.kind === 'dungeon' || q.kind === 'castle' || q.kind === 'wreck' || q.kind === 'lair') && !this.game.world!.interiors?.[q.id]?.b) places.push({ name: q.name, kind: q.kind, dir: dirTo(q.p) });
    }
    // Wonders are seen from far away (design §3.2): the nearest one within 700 tiles is worth a rumour.
    let wonder: { name: string; p: V3; d: number } | null = null;
    for (const g of this.planet.regions) {
      if (angle(g.p, p) * RADIUS > 1300) continue;
      const wd = wonderOf(this.game.seed, g.id);
      const d = wd ? angle(wd.p, p) * RADIUS : 1e9;
      if (wd && d > 30 && d < 700 && (!wonder || d < wonder.d)) wonder = { name: wd.name, p: wd.p, d };
    }
    if (wonder) places.push({ name: wonder.name, kind: 'wonder', dir: dirTo(wonder.p) });
    return { region: this.planet.regions[s.plan.region]?.name ?? this.placeName, places: places.slice(0, 6), shard, port: s.plan.theme === 'port' };
  }

  /** Armory (weapon or armor) and shop (trinket) offers: one item each per castle per day (design §2.10). */
  private makeOffer(kind: 'smith' | 'merchant'): Offer | null {
    const g = this.game, prog = this.progress();
    const day = Math.floor(Date.now() / 86_400_000);
    if (prog.o !== day) { prog.o = day; prog.bought = 0; }
    const bit = kind === 'smith' ? 1 : 2;
    if ((prog.bought ?? 0) & bit) return null;
    const tier = Math.max(1, tierCap(this.interiorLevel()));
    let slot = -1;
    for (let i = 0; i < 4; i++) for (const k of kind === 'smith' ? [0, 1] : [2]) {
      const sl = i * 3 + k;
      if (g.gear[sl].tier < tier && (slot < 0 || g.gear[sl].tier < g.gear[slot].tier)) slot = sl;
    }
    if (slot < 0) return null;
    const price = Math.max(50, Math.ceil(rates(g).gold * 300));
    return { slot, tier, price, bit, label: `Buy Tier ${tier} ${slots[slot % 3]} · ${format(price)} G` };
  }

  private buyOffer() {
    const s = this.inside!, g = this.game, o = s.offer!;
    if (g.gold < o.price) {
      this.signals.toast({ title: 'Not enough gold', detail: `${o.label.replace(/^Buy /, '').replace(/ · .*/, '')} costs ${format(o.price)} gold.` });
      return;
    }
    g.gold -= o.price;
    loot(g, o.slot, o.tier, true);
    const prog = this.progress();
    prog.bought = (prog.bought ?? 0) | o.bit;
    s.offer = null;
    s.wait = Math.min(s.wait, 0.8);
    this.signals.sound('loot');
    this.signals.toast({ title: 'New gear equipped!', detail: `Bought at ${s.plan.name} · Tier ${o.tier}`, gear: o.slot, tone: 'loot' });
    this.signals.save();
  }

  private interiorChest() {
    const s = this.inside!, g = this.game;
    g.chests++;
    this.signals.sound('chest');
    const lvl = this.interiorLevel();
    if (hash(g.seed, g.chests, 19) % 2 === 0) this.dropLoot(Math.max(1, lootTier(lvl, hash(g.seed, g.chests, 3))), `Chest on ${this.floorLabel()} of ${s.plan.name}`);
    else {
      const gold = Math.ceil(monsterGold(g, lvl, 2) * 3 * (1 + 0.5 * s.floor));
      earnGold(g, gold);
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      this.signals.toast({ title: 'Treasure chest', detail: `+${format(gold)} gold · ${this.floorLabel()}` });
    }
    this.signals.save();
  }

  private interiorFight(kind: 'fight' | 'mini' | 'boss') {
    const s = this.inside!, g = this.game;
    const pal = this.planet.regions[s.plan.region]?.palette ?? 0, info = REGIONS[pal];
    if (kind === 'fight') {
      const roll = hash(g.seed, this.spawnCount++, 71);
      const pick = roll % info.roster.length, archetype = info.roster[pick];
      this.startBattle({
        p: this.pos, look: { archetype, hue: info.hue[pick], size: 1, seed: roll },
        name: `${ADJECTIVES[pal][roll % 4]} ${ARCHETYPES[archetype]}`, boss: false, level: this.interiorLevel(), interior: 'fight',
      });
    } else if (kind === 'mini') {
      const look = this.bossLook('mini');
      this.startBattle({ p: this.pos, look, name: `${ARCHETYPES[look.archetype]} Captain`, boss: false, level: this.interiorLevel(0.5), interior: 'mini' });
      this.signals.toast({ title: 'A mini-boss blocks the stairs', detail: `${ARCHETYPES[look.archetype]} Captain · ${this.floorLabel()}`, tone: 'boss' });
    } else {
      this.startBattle({ p: this.pos, look: this.bossLook('boss'), name: this.bossName(), boss: true, level: this.interiorLevel(1), interior: 'boss' });
    }
  }

  private interiorWon(b: Battle, lvl: number) {
    const s = this.inside!, g = this.game, prog = this.progress();
    if (b.foe.interior === 'mini') {
      prog.m = 1;
      const gold = Math.ceil(monsterGold(g, lvl, 2) * 4);
      earnGold(g, gold);
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0.3, x: 0, y: 18 });
    } else if (b.foe.interior === 'boss') {
      prog.b = Date.now();
      s.atBoss = false; s.goal = null;
      this.signals.music('overworld');
      const r = rates(g);
      const gold = Math.ceil(r.gold * 300);
      earnGold(g, gold);
      g.chests++;
      this.signals.sound('chest');
      this.dropLoot(Math.max(1, tierCap(lvl)), `Treasure of ${s.plan.name}`);
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0.3, x: 0, y: 18 });
      this.events.emit('boss_defeated', { id: s.plan.id, name: b.foe.name, regionId: s.plan.region, sea: false, level: lvl, dungeon: s.plan.id });
      this.events.emit('dungeon_cleared', { id: s.plan.id, name: s.plan.name, regionId: s.plan.region, theme: s.plan.theme, floors: s.plan.floors });
      if (s.poi.kind === 'wreck') this.events.emit('wreck_cleared', { id: s.plan.id, name: s.plan.name, regionId: s.plan.region });
      track('dungeon_clear', { theme: s.plan.theme, floors: s.plan.floors });
      this.signals.toast({ title: `${s.plan.name} cleared!`, detail: `+${format(gold)} gold and the boss's treasure. The portal leads out.`, tone: 'region' });
    }
  }

  /** A tap on the world canvas (logical 180x320 coordinates). Returns true when it was used. */
  tap(x: number, y: number): boolean {
    const s = this.inside;
    if (!s) return this.tapSky(x, y);
    if (s.fade || this.defeat) return false;
    const hit = (r: { x: number; y: number; w: number; h: number }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    if (hit(LEAVE_BTN)) {
      if (!this.battle) this.leaveInterior({ title: `Left ${s.plan.name}`, detail: s.plan.kind === 'dungeon' ? 'Progress and opened chests are kept.' : 'Come back any time.' });
      return true;
    }
    if (s.offer && hit(OFFER_BTN)) { this.buyOffer(); return true; }
    if (s.plan.kind === 'town' && hit(STAY_BTN)) {
      s.linger = !s.linger;
      this.signals.toast({ title: s.linger ? `Staying in ${s.plan.name}` : 'Moving on soon', detail: s.linger ? 'The party wanders and chats until you tap Leave or Stay again.' : 'The party finishes its visit and walks out of the gate.' });
      return true;
    }
    if (s.plan.kind !== 'dungeon' && !this.battle) {
      // Tap an NPC (its sprite stands on its tile and the one above).
      const tx = Math.floor((x - s.cam.ox) / TILE), ty = Math.floor((y - s.cam.oy) / TILE);
      const i = s.map.npcs.findIndex(n => n.at.x === tx && (n.at.y === ty || n.at.y === ty + 1));
      if (i >= 0) {
        s.talkTo = i; s.goal = null; s.route = []; s.wait = 0; s.offer = null; s.advance = false;
        return true;
      }
    }
    if (s.atBoss && !this.battle) {
      s.atBoss = false;
      this.interiorFight('boss');
      return true;
    }
    return false;
  }

  private drawInside() {
    const ctx = this.ctx, s = this.inside!, g = this.game, m = s.map, th = THEMES[s.plan.theme];
    box(ctx, '#07060c', 0, 0, W, H);
    const ox = Math.round(90 - (s.x + 0.5) * TILE), oy = Math.round(212 - (s.y + 0.5) * TILE);
    s.cam = { ox, oy };
    ctx.drawImage(s.art, ox, oy);
    const x0 = Math.floor(-ox / TILE) - 1, y0 = Math.floor(-oy / TILE) - 1;
    drawLive(ctx, m, s.plan.theme, ox, oy, this.clock, x0, y0, x0 + W / TILE + 2, y0 + H / TILE + 2);
    const prog = this.progress(), bits = prog.c[s.floor] ?? 0;
    const objs: { y: number; draw: () => void }[] = [];
    const at = (cx: number, cy: number, k: number, fn: () => void) => objs.push({ y: cy, draw: () => {
      ctx.save();
      ctx.translate(ox + Math.round((cx + 0.5) * TILE), oy + Math.round((cy + 1) * TILE) - 1);
      ctx.scale(k, k);
      fn();
      ctx.restore();
    } });
    m.chests.forEach((c, i) => at(c.x, c.y, 0.45, () => chest(ctx, !!(bits & 1 << i), 1 + s.floor)));
    for (const n of m.npcs) {
      at(n.at.x, n.at.y, 0.5, () => {
        avatar(ctx, NPC_JOB[n.role], 0);
        if (n.role === 'ruler') { box(ctx, ink, -5, -27, 10, 5); box(ctx, '#ffe066', -4, -26, 8, 3); box(ctx, '#ffe066', -4, -28, 2, 2); box(ctx, '#ffe066', 2, -28, 2, 2); }
        if (n.role === 'sage') { box(ctx, '#6a4aa8', -6, -25, 12, 4); box(ctx, '#c8b8ff', -1, -29, 2, 4); }
        if (n.role === 'innkeeper') { box(ctx, '#f4f0e8', -5, -12, 10, 8); }
        if (n.role === 'shopkeeper') { box(ctx, '#3c8a4c', -6, -25, 12, 4); }
        if (n.role === 'priest') { box(ctx, '#f4f0ff', -6, -26, 12, 5); box(ctx, '#ffe066', -1, -12, 2, 5); }
        if (n.role === 'villager') { const c = ['#b8483c', '#3c6cb8', '#c8a03c', '#6a4aa8'][n.name.length % 4]; box(ctx, c, -6, -25, 12, 4); box(ctx, c, -4, -27, 8, 2); }
      });
    }
    if (m.miniBoss && !prog.m && !this.battle) { const c = m.miniBoss, look = this.bossLook('mini'); at(c.x, c.y, 0.38, () => foe(ctx, look, this.clock, false)); }
    if (m.boss && !prog.b && !this.battle) { const c = m.boss, look = this.bossLook('boss'); at(c.x, c.y, 0.3, () => foe(ctx, look, this.clock, false)); }
    if (m.hidden && prog.h !== DAY()) {
      const c = m.hidden, tw = Math.floor(this.clock * 4) % 4;
      objs.push({ y: c.y - 0.5, draw: () => {
        const px = ox + c.x * TILE + 6, py = oy + c.y * TILE + 6;
        box(ctx, '#fff6c2', px - (tw === 0 ? 3 : 1), py, tw === 0 ? 6 : 2, 1);
        box(ctx, '#fff6c2', px, py - (tw === 2 ? 3 : 1), 1, tw === 2 ? 6 : 2);
      } });
    }
    const lead = { x: s.x, y: s.y };
    for (let i = 3; i >= 0; i--) {
      const c = i === 0 ? lead : s.trail[i] ?? lead;
      at(c.x, c.y + i * 0.001, 0.55, () => {
        box(ctx, '#00000038', -6, -1, 12, 3);
        avatar(ctx, g.heroes[i].job, this.moving ? this.clock + i / 11 : 0, item(g, i * 3, g.gear[i * 3], false));
      });
    }
    if (this.resting) at(s.x + 1, s.y, 0.5, () => camp(ctx));
    objs.sort((a, c) => a.y - c.y).forEach(o => o.draw());

    // Battle: the map dims and the fight plays out in front of it.
    const b = this.battle;
    if (b) this.drawBattleStage(b, th.floor2, th.wall);
    this.drawHp();

    const text = (str: string, x: number, y: number, color: string, size = 9) => {
      ctx.font = `bold ${size}px monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = ink;
      ctx.strokeText(str, x, y);
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    };
    if (!b && !s.fade) {
      // Leave button.
      const L = LEAVE_BTN;
      box(ctx, ink, L.x, L.y, L.w, L.h);
      box(ctx, '#2c2840', L.x + 1, L.y + 1, L.w - 2, L.h - 2);
      text('Leave', L.x + L.w / 2, L.y + 9.5, '#e8e4f4', 8);
      if (s.plan.kind === 'town') {
        const S = STAY_BTN;
        box(ctx, ink, S.x, S.y, S.w, S.h);
        box(ctx, s.linger ? '#3c6a3c' : '#2c2840', S.x + 1, S.y + 1, S.w - 2, S.h - 2);
        text(s.linger ? 'Staying' : 'Stay', S.x + S.w / 2, S.y + 9.5, s.linger ? '#fff6c2' : '#e8e4f4', 8);
      }
      if (s.bubble) {
        // Pixel speech bubble above the speaker, kept on screen.
        const bl = s.bubble, lines = bl.lines;
        ctx.font = 'bold 7px monospace';
        const bw = Math.min(W - 8, Math.max(...lines.map(l => Math.ceil(ctx.measureText(l).width))) + 8), bh = lines.length * 8 + 6;
        const ax = ox + Math.round((bl.at.x + 0.5) * TILE), ay = oy + bl.at.y * TILE - 12;
        const bx = clamp(ax - Math.round(bw / 2), 4, W - 4 - bw), by = Math.max(110, ay - bh - 4);
        box(ctx, ink, bx - 1, by - 1, bw + 2, bh + 2);
        box(ctx, '#fbf8ef', bx, by, bw, bh);
        box(ctx, ink, ax - 2, by + bh + 1, 4, 1); box(ctx, ink, ax - 1, by + bh + 2, 2, 2);
        box(ctx, '#fbf8ef', ax - 1, by + bh, 2, 2);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#2a2438';
        lines.forEach((l, k) => ctx.fillText(l, bx + 4, by + 9 + k * 8));
      }
      if (s.atBoss) {
        const pulse = 0.65 + Math.sin(this.clock * 5) * 0.35;
        box(ctx, '#05040acc', 0, 108, W, 26);
        ctx.globalAlpha = pulse;
        text(`Tap to face ${this.bossName()}`, 90, 125, '#ff9a52', this.bossName().length > 22 ? 7 : 8);
        ctx.globalAlpha = 1;
      } else if (s.offer) {
        const O = OFFER_BTN, afford = g.gold >= s.offer.price;
        box(ctx, ink, O.x, O.y, O.w, O.h);
        box(ctx, afford ? '#3c6a3c' : '#4a3c3c', O.x + 1, O.y + 1, O.w - 2, O.h - 2);
        box(ctx, '#ffffff30', O.x + 1, O.y + 1, Math.round((O.w - 2) * clamp(s.wait / OFFER_WAIT, 0, 1)), 2);
        text(s.offer.label, 90, O.y + 12.5, afford ? '#fff6c2' : '#c8b8b8', 7);
      }
    }
    this.drawFloats();
  }

  /** The foe in battle with its HP bar, spell effects and damage floats, drawn at the current origin. */
  private drawBattleFoe(b: Battle) {
    const ctx = this.ctx;
    box(ctx, '#00000040', -14, -1, 28, 3);
    const beat = b.foe.boss && b.done > 0 ? b.done / VICTORY_BEAT : 1;
    ctx.globalAlpha = beat;
    foe(ctx, b.foe.look, this.clock, b.flash > 0);
    ctx.globalAlpha = 1;
    const top = b.foe.look.size === 3 ? -52 : b.foe.look.size === 2 ? -38 : -30;
    box(ctx, ink, -16, top, 32, 5);
    box(ctx, '#7a2f45', -15, top + 1, 30, 3);
    const w = Math.ceil(30 * b.hp / b.max);
    if (w) box(ctx, b.foe.boss ? '#ff9a52' : '#9fe070', -15, top + 1, w, 3);
    for (const fx of b.fx) spellFx(ctx, fx.element, fx.age / 0.55);
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    for (const fl of b.floats) {
      ctx.globalAlpha = clamp(1.4 - fl.age * 1.6, 0, 1);
      const y = top + fl.y + 28 - fl.age * 22;
      ctx.strokeText(fl.text, fl.x, y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, y);
    }
    ctx.globalAlpha = 1;
  }

  /** Hero damage floats and reward floats (screen space). */
  private drawFloats() {
    const ctx = this.ctx;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    for (const fl of this.heroFloats) {
      ctx.globalAlpha = clamp(1.2 - fl.age * 1.3, 0, 1);
      const y = 176 - fl.age * 18;
      ctx.strokeText(fl.text, 90 + fl.x, y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, 90 + fl.x, y);
    }
    for (const fl of this.rewardFloats) {
      if (fl.age < 0) continue;
      ctx.globalAlpha = clamp(1.5 - fl.age, 0, 1);
      const y = 196 + fl.y - fl.age * 26;
      ctx.strokeText(fl.text, 90, y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, 90, y);
    }
    ctx.globalAlpha = 1;
  }

  /** Party HP bar under the heroes (shown when hurt or fighting), and the defeat dimming. */
  private drawHp() {
    const ctx = this.ctx, g = this.game;
    const hp = clamp(g.hp ?? 1, 0, 1);
    const d = this.defeat;
    if (hp < 0.995 || this.battle || d) {
      const x = 68, y = 222, w = 44;
      box(ctx, ink, x - 1, y - 1, w + 2, 5);
      box(ctx, '#3a2030', x, y, w, 3);
      const fill = Math.round(w * hp);
      if (fill) box(ctx, hp > 0.6 ? '#7ee07a' : hp > REST_AT ? '#f0d060' : '#ff6a5a', x, y, fill, 3);
      box(ctx, '#ffffff55', x, y, fill, 1);
    }
    if (d) {
      // Dims to at most 45%, never black; the respawn dissolves in (design §2.8 rule 7).
      const k = d.t < FALL ? d.t / FALL * 0.3 : d.t < FALL + DIM ? 0.3 + (d.t - FALL) / DIM * 0.15 : 0.45 * (1 - (d.t - FALL - DIM) / RISE);
      ctx.globalAlpha = clamp(k, 0, 0.45);
      box(ctx, '#0a0612', 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  /** Weather particles; each palette's count and alpha follow its share of the ambient blend. */
  private drawWeather() {
    const ctx = this.ctx;
    const amb = this.ambient;
    const parts: [number, number][] = [[amb.a, 1 - amb.k], [amb.b, amb.k]];
    for (const [pal, w] of parts) {
      if (w < 0.03) continue;
      const wx = WEATHER[pal];
      const n = Math.round(WEATHER_COUNT * w);
      for (let i = 0; i < n; i++) {
        const h = hash(pal * 131, i, 9);
        const speed = 0.6 + (h % 50) / 100;
        const x = (((h % W) + this.clock * wx.drift * speed + this.turned * 60) % W + W) % W;
        const y = ((((h >>> 8) % 260) + this.clock * wx.fall * speed * 2) % 260 + 260) % 260 + 20;
        let a = 0.55 + 0.45 * Math.min(1, w * 1.6);
        if (wx.twinkle) a *= 0.4 + 0.6 * Math.abs(Math.sin(this.clock * 2 + i));
        ctx.globalAlpha = a;
        box(ctx, wx.color, Math.floor(x), Math.floor(y), wx.size + (i % 4 === 0 ? 1 : 0), wx.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Trees, peaks, rocks and reefs from the chart cells in view (nearest 90). */
  /** Trees, peaks, rocks and palms on the tiles in view, as standing sprites (3/4 view). */
  private drawProps(objs: { y: number; draw: () => void }[], p: V3, up: V3, right: V3) {
    const ctx = this.ctx, chart = this.chart;
    const pc = chart.toChart(p);
    if (!pc) return;
    // Chart cell -> screen: x along `right`, y along -`up`.
    const rx = dot(chart.ex, right) * PX, ry = -dot(chart.ex, up) * PX, sx_ = dot(chart.ey, right) * PX, sy_ = -dot(chart.ey, up) * PX;
    const reach = Math.ceil(Math.hypot(W, H) / PX / 2) + 2;
    const here = chart.alt[Math.min(WIN - 1, Math.max(0, Math.floor(pc.y))) * WIN + Math.min(WIN - 1, Math.max(0, Math.floor(pc.x)))];
    for (let cy = Math.max(0, Math.floor(pc.y - reach)); cy <= Math.min(WIN - 1, Math.floor(pc.y + reach)); cy++) {
      for (let cx = Math.max(0, Math.floor(pc.x - reach)); cx <= Math.min(WIN - 1, Math.floor(pc.x + reach)); cx++) {
        const idx = cy * WIN + cx;
        const t = chart.tiles[idx];
        const h = chart.tid[idx];
        const dens = FLORA_DENSITY[chart.palA[idx]] + (FLORA_DENSITY[chart.palB[idx]] - FLORA_DENSITY[chart.palA[idx]]) * chart.mix[idx] / 255;
        const want = t === Tile.Forest ? (h % 1000) < 760 * Math.min(1.3, dens)
          : t === Tile.Mountain ? true
          : t === Tile.Cliff ? h % 5 === 0
          : t === Tile.Ground ? (h % 23 === 0 && (h >>> 20) % 100 < 100 * dens) || h % 37 === 1
          : t === Tile.Sand ? h % 29 === 0
          : t === Tile.Shallows ? h % 41 === 0
          : t === Tile.Marsh ? h % 3 === 0
          : t === Tile.Snow ? h % 31 === 0
          : false;
        if (!want) continue;
        const dx = cx + 0.25 + ((h >>> 9) & 7) / 7 * 0.5 - pc.x, dy = cy + 0.35 + ((h >>> 12) & 7) / 7 * 0.5 - pc.y;
        // Higher ground stands a little taller on screen than the party's, lower ground sinks (design §2.5.2).
        const lift = Math.max(-8, Math.min(8, (chart.alt[idx] - here) / 8));
        const x = VIEW_X + dx * rx + dy * sx_, y = VIEW_Y + dx * ry + dy * sy_ - lift;
        if (x < -20 || x > W + 20 || y < HORIZON + 4 || y > H + 40) continue;
        const pal = chart.biome[idx];
        const k = t === Tile.Mountain ? 0.55 : 0.5;
        objs.push({ y, draw: () => {
          ctx.save();
          ctx.translate(Math.round(x), Math.round(y));
          ctx.scale(k, k);
          if (t === Tile.Marsh) reeds(ctx, h);
          else if (t === Tile.Snow) { rock(ctx, pal, h); box(ctx, '#eef4fb', -3, -7, 6, 2); }
          else if (t === Tile.Mountain) peak(ctx, pal, h);
          else if (t === Tile.Cliff) rock(ctx, pal, h);
          else if (t === Tile.Forest || (t === Tile.Ground && h % 23 === 0)) tree(ctx, 0, 0, 0.8 + ((h >>> 16) & 3) / 10, pal, h);
          else if (t === Tile.Sand) tree(ctx, 0, 0, 0.8, 6, h);
          else rock(ctx, pal, h);
          ctx.restore();
        } });
      }
    }
  }

  /** Orthographic ground: each pixel maps to a chart cell; colour blends palettes; water ripples. */
  private drawGround(p: V3, up: V3, right: V3) {
    const chart = this.chart;
    const pc = chart.toChart(p) ?? { x: WIN / 2, y: WIN / 2 };
    const rc = chart.dir(right), dc = chart.dir([-up[0], -up[1], -up[2]]);
    const amb = this.ambient;
    const fa = BIOMES[amb.a].fog, fbb = BIOMES[amb.b].fog;
    const fr = fa[0] + (fbb[0] - fa[0]) * amb.k, fg = fa[1] + (fbb[1] - fa[1]) * amb.k, fb = fa[2] + (fbb[2] - fa[2]) * amb.k;
    const data = this.ground.data;
    const tiles = chart.tiles, palA = chart.palA, palB = chart.palB, mixc = chart.mix, tid = chart.tid, alt = chart.alt, shade = chart.shade;
    const ripple = Math.floor(this.clock * 3);
    // Pixel (sx, sy) -> chart (x, y) is affine: start + sx * step.
    const ix = rc.x / PX, iy = rc.y / PX, jx = dc.x / PX, jy = dc.y / PX;
    let a = HORIZON * W * 4;
    for (let sy = HORIZON; sy < H; sy++) {
      let x = pc.x + (0.5 - VIEW_X) * ix + (sy + 0.5 - VIEW_Y) * jx;
      let y = pc.y + (0.5 - VIEW_X) * iy + (sy + 0.5 - VIEW_Y) * jy;
      for (let sx = 0; sx < W; sx++, x += ix, y += iy, a += 4) {
        const cx = Math.floor(x), cy = Math.floor(y);
        let rr: number, gg: number, bb: number;
        if (cx < 0 || cy < 0 || cx >= WIN || cy >= WIN) {
          rr = fr; gg = fg; bb = fb;
        } else {
          const idx = cy * WIN + cx;
          const t = tiles[idx];
          const ia = (palA[idx] * TILE_KINDS + t) * 3, ib = (palB[idx] * TILE_KINDS + t) * 3, m = mixc[idx];
          const c0 = COLOR_FLAT[ia] + (((COLOR_FLAT[ib] - COLOR_FLAT[ia]) * m) >> 8);
          const c1 = COLOR_FLAT[ia + 1] + (((COLOR_FLAT[ib + 1] - COLOR_FLAT[ia + 1]) * m) >> 8);
          const c2 = COLOR_FLAT[ia + 2] + (((COLOR_FLAT[ib + 2] - COLOR_FLAT[ia + 2]) * m) >> 8);
          const fx = x - cx, fy = y - cy;
          const ssx = Math.floor(fx * 5), ssy = Math.floor(fy * 5);
          const noise = hash(tid[idx], ssx, ssy);
          let v = ((tid[idx] % 5) - 2) * 2 + (noise % 7 - 3);
          // Hillshade, bilinear between cell centres, and contour lines every 6 altitude units (design §2.5.2).
          const hx = Math.min(WIN - 2, Math.max(0, Math.floor(x - 0.5))), hy = Math.min(WIN - 2, Math.max(0, Math.floor(y - 0.5)));
          const ux = Math.min(1, Math.max(0, x - 0.5 - hx)), uy = Math.min(1, Math.max(0, y - 0.5 - hy)), hk = hy * WIN + hx;
          const hs = (shade[hk] * (1 - ux) + shade[hk + 1] * ux) * (1 - uy) + (shade[hk + WIN] * (1 - ux) + shade[hk + WIN + 1] * ux) * uy;
          // Contours: where the bilinear altitude crosses a multiple of 6 tiles (24 in quarter tiles), about 1 px wide.
          const av = (alt[hk] * (1 - ux) + alt[hk + 1] * ux) * (1 - uy) + (alt[hk + WIN] * (1 - ux) + alt[hk + WIN + 1] * ux) * uy;
          const grad = Math.abs(alt[hk + 1] - alt[hk]) + Math.abs(alt[hk + WIN] - alt[hk]);
          const contour = av >= 24 && grad > 1 && av % 24 < grad / PX;
          if (WATER[t] || t === Tile.River || t === Tile.Ford) {
            v = (noise % 5) - 2;
            const glint = hash(tid[idx] ^ ripple, ssx, ssy) % 23 === 0 ? 40 : 0;
            rr = c0 + v + glint; gg = c1 + v + glint; bb = c2 + v + glint;
            // Foam where water meets land.
            if (t === Tile.Shallows && ((fx < 0.2 && cx > 0 && !WATER[tiles[idx - 1]]) || (fx > 0.8 && cx < WIN - 1 && !WATER[tiles[idx + 1]])
              || (fy < 0.2 && cy > 0 && !WATER[tiles[idx - WIN]]) || (fy > 0.8 && cy < WIN - 1 && !WATER[tiles[idx + WIN]]))) { rr += 34; gg += 34; bb += 30; }
            // Ford: stepping stones and riffles across the stream.
            if (t === Tile.Ford && noise % 6 === 0) { rr += 46; gg += 42; bb += 30; }
          } else if (t === Tile.Bridge) {
            // Planks across, rails along the edges.
            const rail = fx < 0.14 || fx > 0.86;
            v = rail ? -34 : (ssy & 1 ? -10 : 4) + (noise % 3);
            rr = c0 + v; gg = c1 + v; bb = c2 + v;
          } else if (t === Tile.Marsh && noise % 5 === 0) {
            // Standing pools among the reeds.
            const iw = (palA[idx] * TILE_KINDS + Tile.River) * 3;
            rr = COLOR_FLAT[iw] + 8; gg = COLOR_FLAT[iw + 1] + 8; bb = COLOR_FLAT[iw + 2] + 8;
          } else if (t === Tile.Flowers && noise % 7 === 0) {
            const k = noise % 3; rr = [250, 255, 240][k]; gg = [230, 150, 240][k]; bb = [120, 190, 255][k];
          } else {
            if (BLOCKED[t]) v *= 2;
            if (t === Tile.Road) {
              const edge = (fx < 0.18 && cx > 0 && tiles[idx - 1] !== t) || (fx > 0.82 && cx < WIN - 1 && tiles[idx + 1] !== t)
                || (fy < 0.18 && cy > 0 && tiles[idx - WIN] !== t) || (fy > 0.82 && cy < WIN - 1 && tiles[idx + WIN] !== t);
              if (edge) v -= 14;
            } else if (t === Tile.Forest) v -= 10;
            else if (t === Tile.Snow && noise % 29 === 0) v += 24;
            v += hs | 0;
            if (contour) v -= 16;
            rr = c0 + v; gg = c1 + v; bb = c2 + v;
          }
        }
        data[a] = rr; data[a + 1] = gg; data[a + 2] = bb; data[a + 3] = 255;
      }
    }
    this.buffer.getContext('2d')!.putImageData(this.ground, 0, 0);
  }
}
