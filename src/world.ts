import { avatar, box, camp, chest, ink, item, monster, rock, spellFx, tree, ARCHETYPES, type MonsterLook } from './art';
import { BIOMES } from './palettes';
import { ADJECTIVES, REGIONS, type Element } from './content';
import { BLOCKED, danger, dread, planet, regionAt, regionBlend, Tile, WATER, type Planet, type PoiKind } from './bigworld/gen';
import { Chart, WIN } from './bigworld/stream';
import { placeForRegion } from './bigworld/place';
import { boatBack, boatFront, peak, poiSprite, seaMonster } from './bigworld/sprites';
import { angle, bearingTo, cross, dot, norm, RADIUS, rightOf, tangent, turn, walk, type V3 } from './bigworld/sphere';
import { astar, lineClear } from './bigworld/path';
import { Explorer, SHARD_CAP } from './bigworld/explore';
import { EventBus } from './bigworld/events';
import type { ChartPoi } from './bigworld/stream';
import {
  attack, BIG_CHANCE, BOSS_TIME, damageRate, earnGold, earnXp, encounterLevel, interval, loot,
  format, gearCap, heroHp, levelCap, lootTier, monsterGold, monsterHp, monsterXp, partyHp, partyPower, perk, rates, recordKill, spells, tierCap,
  REGEN, REST_AT, REST_RATE, REST_UNTIL, RESPAWN_HP, TOWN_RATE, slots, type Game,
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

setNumberFormat(format);

const W = 180;
const H = 320;
const R = 34;
const ALT = 3.7;
const F = 152;
const PITCH = 0.81;
const CENTER_Y = 202;
const SIN = Math.sin(PITCH);
const COS = Math.cos(PITCH);
const PARTY_Z = 2.9;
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
const rays = Array.from({ length: W * H }, (_, i) => {
  const px = i % W - W / 2;
  const py = CENTER_Y - Math.floor(i / W);
  const length = Math.hypot(px, py, F);
  const dx = px / length;
  const dy = (py * COS - F * SIN) / length;
  const dz = (py * SIN + F * COS) / length;
  const b = (R + ALT) * dy;
  const disc = b * b - (2 * R * ALT + ALT * ALT);
  if (b > 0 || disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  const y = R + ALT + t * dy;
  return { x: R * Math.atan(t * dx / y), z: R * Math.atan(t * dz / y), fog: clamp((t - 8) / 13, 0, 1) * 0.7 };
});
// Flat copies of the ray table for the per-pixel ground loop.
const RAY_IDX = Int32Array.from(rays.flatMap((r, i) => r ? [i] : []));
const RAY_X = Float32Array.from(RAY_IDX, i => rays[i]!.x);
const RAY_Z = Float32Array.from(RAY_IDX, i => rays[i]!.z);
const RAY_FOG = Float32Array.from(RAY_IDX, i => rays[i]!.fog);

function project(side: number, fwd: number) {
  const x = Math.tan(side / R);
  const z = Math.tan(fwd / R);
  const y = R / Math.hypot(x, 1, z);
  const v = y - R - ALT;
  const depth = y * z * COS - v * SIN;
  if (depth <= 1 || z < 0 || (R + ALT) * y < R * R) return null;
  const sx = Math.round(W / 2 + F * x * y / depth);
  if (sx < -40 || sx >= W + 40) return null;
  const sy = Math.round(CENTER_Y - F * (v * COS + y * z * SIN) / depth);
  return { x: sx, y: sy, depth, scale: clamp(Math.round(6 / depth * 4) / 4, 0.25, 1.5) };
}

const TURN_RATE = 2.4;
const TRAVEL_FADE = 1.2;
/** Defeat sequence (design §4.5): heroes fall and fade, the screen dims, they reappear at camp. */
const FALL = 1.4, DIM = 0.6, RISE = 0.8;
const VICTORY_BEAT = 1.5;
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
  );
});
const COLOR_FLAT = Int16Array.from(COLORS.flat());
/** Relative tree density per palette (Sunpetal … Veilward). */
const FLORA_DENSITY = [1, 1.25, 0.45, 0.8, 0.9, 0.5, 0.7, 0.55, 0.6, 0.75];

const hexRgb = (h: string) => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mixHex = (a: string, b: string, k: number) => { const x = hexRgb(a), y = hexRgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`; };
const NIGHT = (pal: number) => pal === 3 || pal === 8 || pal === 9;

/** Sky for a blend of two palettes (design §2.8): every colour lerps, sun and moon crossfade. */
function drawSky(ctx: Context, pa: number, pb: number, k: number, shift: number) {
  const A = BIOMES[pa], B = BIOMES[pb];
  const sky = [0, 1, 2].map(i => mixHex(A.sky[i], B.sky[i], k));
  const ridge = [0, 1].map(i => mixHex(A.ridge[i], B.ridge[i], k));
  // Dithered banded gradient for a 16-bit sky.
  const bands = 14;
  const lerp = (a: string, b: string, t: number) => {
    const x = a.match(/\d+/g)!.map(Number), y = b.match(/\d+/g)!.map(Number);
    return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
  };
  const colorAt = (t: number) => t < 0.5 ? lerp(sky[0], sky[1], t * 2) : lerp(sky[1], sky[2], (t - 0.5) * 2);
  const top = 160;
  for (let i = 0; i < bands; i++) {
    const y0 = Math.floor(i * top / bands), y1 = Math.floor((i + 1) * top / bands);
    box(ctx, colorAt(i / (bands - 1)), 0, y0, W, y1 - y0);
    if (i < bands - 1) {
      ctx.fillStyle = colorAt((i + 1) / (bands - 1));
      for (let x = (i % 2); x < W; x += 2) ctx.fillRect(x, y1 - 1, 1, 1);
    }
  }
  box(ctx, sky[2], 0, top, W, H - top);
  const night = (NIGHT(pa) ? 1 - k : 0) + (NIGHT(pb) ? k : 0);
  // Sun and moon crossfade.
  const sx = 128, sy = 70;
  for (const [alpha, moon] of [[1 - night, false], [night, true]] as const) {
    if (alpha < 0.03) continue;
    ctx.globalAlpha = alpha;
    for (let i = -12; i <= 12; i++) {
      const r = Math.floor(Math.sqrt(144 - i * i));
      box(ctx, moon ? (i < 4 ? '#f4f1ff' : '#cfc8ef') : (i < 5 ? '#fff4c4' : '#ffd890'), sx - r, sy + i, r * 2 + 1, 1);
    }
  }
  if (night > 0.03) {
    ctx.globalAlpha = night;
    for (let s = 0; s < 40; s++) {
      const h = hash(77, s, 3);
      box(ctx, s % 5 ? '#c9c6f0' : '#ffffff', h % W, (h >>> 8) % 110, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
  const cloud = night > 0.5;
  for (const [x, y, w] of [[16, 92, 44], [104, 108, 50], [60, 74, 28], [146, 52, 24], [-10, 118, 48]]) {
    const m = ((x - shift * 0.6) % 220 + 220) % 220 - 30;
    box(ctx, cloud ? '#5a5a88' : '#ffffffcc', m, y, w, 2);
    box(ctx, cloud ? '#6a6a98' : '#ffffffee', m + 7, y - 3, w - 14, 3);
  }
  for (let layer = 0; layer < 2; layer++) {
    for (let x = 0; x < W; x += 2) {
      const n = x + layer * 18 + shift * (layer + 1) * 0.17;
      const y = (layer ? 136 : 126) + Math.sin(n * 0.05) * 7 - Math.abs(Math.sin(n * 0.11)) * 6;
      box(ctx, ridge[layer], x, y, 2, 50);
      if (layer === 0) box(ctx, sky[2], x, y, 1, 1);
    }
  }
}

/** Ambient weather per palette: particles whose count follows that palette's share of the blend. */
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

export interface Ambience {
  region: number; neighbor: number; biome: number; neighborBiome: number;
  /** 0..1 toward the neighbour region (0.5 on the border). */
  mix: number;
  danger: number; power: number; atSea: boolean; inTown: boolean; port: boolean; inDungeon: boolean; dread: boolean;
  inBattle: boolean; battleKind: 'none' | 'normal' | 'delve' | 'guardian'; boss: boolean;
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

interface Target { p: V3; look: MonsterLook; name: string; boss: boolean; level?: number; delve?: string; guardian?: string }
interface Float { text: string; color: string; age: number; x: number; y: number }
interface Fx { element: Element; age: number }
interface Battle {
  foe: Target; hp: number; max: number; elapsed: number;
  next: number[]; actions: number[]; swing: number[]; cast: number[];
  floats: Float[]; fx: Fx[]; flash: number; done: number;
  /** Damage taken since the last hit float, time to the next foe hit, and the hero last struck. */
  hurt: number; hitIn: number; struck: number; struckAt: number;
}

export class World {
  readonly ctx: Context;
  readonly planet: Planet;
  readonly chart: Chart;
  private readonly ground: ImageData;
  private readonly buffer: HTMLCanvasElement;
  private readonly sky: HTMLCanvasElement;
  private skyKey = '';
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
  private delve: { poi: ChartPoi; left: number; next: number } | null = null;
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
    this.sky = document.createElement('canvas');
    this.buffer.width = this.sky.width = W;
    this.buffer.height = this.sky.height = H;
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
    this.skyKey = '';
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
    this.delve = null;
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
    if (!e || (e.kind !== 'town' && e.kind !== 'port') || this.travel) return false;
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
    const town = this.chart.pois.find(q => (q.kind === 'town' || q.kind === 'port') && angle(q.p, this.pos) * RADIUS < 7);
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
    this.chart.update(w.p);
    if (this.defeat) { this.updateDefeat(dt); return; }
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
    if (!this.battle && !this.resting) {
      const step = SPEED * dt;
      let next = walk(w.p, w.f, step);
      if (this.chart.blocked(next.p)) {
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
      }
    }
    this.updateBoat(dt);
    this.recover(dt);
    if (this.clock >= this.nextReveal) {
      this.nextReveal = this.clock + 0.5;
      this.explorer.reveal(w.p, this.tileSource);
      if (!this.battle && !this.travel) this.checkPlaces();
    }
    if (this.delve && !this.battle && !this.travel && this.clock >= this.delve.next) this.delveFight();
    for (const f of this.rewardFloats) f.age += dt;
    this.rewardFloats = this.rewardFloats.filter(f => f.age < 1.4);
    for (const f of this.heroFloats) f.age += dt;
    this.heroFloats = this.heroFloats.filter(f => f.age < 0.9);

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
      if (l.fwd < 0.4 && Math.abs(l.side) <= 1.0) {
        this.treasure = null;
        this.nextChest = this.clock + 55 / (1 + 0.35 * perk(g, 2));
        this.openChest(t.tier);
      } else if (l.fwd < -1 || Math.hypot(l.side, l.fwd) > 26) {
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
    this.battle = null; this.enemy = null; this.treasure = null; this.delve = null;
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

  /** Smooth the palette weights toward what is under and ahead of the party (≈2 s time constant). */
  private updateAmbient(dt: number) {
    const target = new Float32Array(BIOMES.length);
    for (const q of [this.pos, this.ahead(20)]) {
      const bl = this.chart.blendAt(q);
      if (bl) { target[bl.a] += 0.5 * (1 - bl.t); target[bl.b] += 0.5 * bl.t; } else target[this.palette] += 0.5;
    }
    const k = this.ambSnap ? 1 : Math.min(1, dt / 2);
    this.ambSnap = false;
    for (let i = 0; i < target.length; i++) this.amb[i] += (target[i] - this.amb[i]) * k;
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
      region: this.region, neighbor: other, biome: this.palette, neighborBiome: reg[other]?.palette ?? this.palette,
      mix: Math.round(mix * 1000) / 1000, danger: this.placeLevel, power: this.power, atSea: this.boat, inTown: this.inTown,
      port: this.inPort, inDungeon: !!this.delve, dread: this.inDread,
      inBattle: !!b, battleKind: !b ? 'none' : b.foe.guardian ? 'guardian' : b.foe.delve ? 'delve' : 'normal', boss: !!b?.foe.boss,
      foeSize: b?.foe.look.size ?? 0,
    };
  }

  private emitPlace() {
    if (!this.signals.place) return;
    const a = this.ambience;
    const key = `${a.region}|${a.biome}|${a.atSea}|${a.inTown}|${a.inDungeon}|${a.dread}|${a.battleKind}`;
    if (key === this.placeKey) return;
    this.placeKey = key;
    this.signals.place(a);
  }

  private updateTravel(dt: number) {
    const tr = this.travel;
    if (!tr) return;
    tr.t += dt;
    if (tr.phase === 'out' && tr.t >= TRAVEL_FADE) {
      // Arrive 6 tiles before the town, facing it, already walking in.
      const back = walk(tr.p, this.heading, -6).p;
      this.jump(back, bearingTo(back, tr.p));
      this.manualUntil = this.clock + 4;
      this.signals.toast({ title: `Arrived at ${tr.name}`, detail: 'Fast travel between discovered towns is free.', tone: 'region' });
      this.arrived.set(tr.id, this.clock);
      this.events.emit(tr.port ? 'port_arrived' : 'town_arrived', { id: tr.id, name: tr.name, regionId: tr.region, first: false, fastTravel: true });
      tr.phase = 'in'; tr.t = 0;
    } else if (tr.phase === 'in' && tr.t >= TRAVEL_FADE) this.travel = null;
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

  /** Nearest unvisited place within 14 tiles that lies roughly ahead. */
  private nearbyPoi() {
    let best: { id: string; p: V3 } | null = null, bd = 14;
    for (const q of this.chart.pois) {
      if (this.explorer.known(q.id) || q.kind === 'lair') continue;
      const l = this.local(q.p);
      const d = Math.hypot(l.side, l.fwd);
      if (l.fwd > -2 && d < bd) { bd = d; best = q; }
    }
    return best;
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
    if (idle) {
      const goal = this.enemy ?? this.treasure ?? this.nearbyPoi();
      if (goal && this.local(goal.p).fwd > -2) target = goal.p;
    }
    return this.steerToward(target);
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
        if (now - last < 30 * 60_000) { if (isNew) ex.record(entry); return; }
        ex.record(entry); ex.mark(q.id, now);
        const b = burst(90, true);
        this.signals.sound('chest');
        this.signals.toast({ title: isNew ? `Discovered ${q.name}` : `Rested at ${q.name}`, detail: `${q.kind === 'port' ? 'Port' : 'Town'} · +${format(b.xp)} XP, +${format(b.gd)} gold${isNew ? ' · fast travel unlocked' : ''}`, tone: 'region' });
        break;
      }
      case 'landmark': case 'island': case 'marvel': {
        if (!isNew) return;
        ex.record(entry); ex.mark(q.id, now);
        this.events.emit('landmark_reached', { id: q.id, kind: q.kind, name: q.name, regionId: q.region });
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
      case 'wreck': {
        if (last) { if (isNew) ex.record(entry); return; }
        ex.record(entry); ex.mark(q.id, now);
        this.signals.sound('chest');
        g.chests++;
        this.dropLoot(Math.max(1, tierCap(g.level)), `From the ${q.name.replace(/^Wreck of the /, '')} wreck`);
        this.events.emit('wreck_cleared', { id: q.id, name: q.name, regionId: q.region });
        break;
      }
      case 'dungeon': {
        ex.record(entry);
        if (this.delve || now - last < 10 * 60_000) return;
        this.delve = { poi: q, left: 3, next: this.clock + 0.6 };
        this.signals.toast({ title: `Delving into ${q.name}`, detail: 'Three fights, then the treasure room.', tone: 'boss' });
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

  private delveFight() {
    const d = this.delve!;
    const g = this.game;
    const reg = this.planet.regions[d.poi.region];
    const info = REGIONS[reg.palette];
    const roll = hash(g.seed, d.left * 31 + this.spawnCount++, 7);
    const pick = roll % info.roster.length;
    const archetype = info.roster[pick];
    this.startBattle({
      p: d.poi.p, look: { archetype, hue: info.hue[pick], size: 2, seed: roll },
      name: `Delve ${4 - d.left}/3 · ${ADJECTIVES[reg.palette][roll % 4]} ${ARCHETYPES[archetype]}`, boss: false,
      delve: d.poi.id, level: g.level + 0.5,
    });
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
      const info = REGIONS[this.palette];
      const boss = false;
      const sea = this.chart.water(p);
      const size = boss ? 3 : (roll >>> 8) % 100 < BIG_CHANCE * 100 ? 2 : 1;
      let archetype: number, hue: number, name: string, special: MonsterLook['special'];
      if (boss) {
        archetype = info.boss; hue = (info.hue[0] + 180) % 360; name = info.bossName;
      } else if (sea) {
        const m = SEA_ROSTER[roll % SEA_ROSTER.length];
        archetype = m.archetype; hue = (m.hue + (roll >>> 20) % 30) % 360; name = `${size === 2 ? 'Great ' : ''}${m.name}`;
        special = m.special;
      } else {
        const pick = roll % info.roster.length;
        archetype = info.roster[pick]; hue = info.hue[pick];
        const adj = ADJECTIVES[this.palette][(roll >>> 12) % 4];
        name = `${size === 2 ? 'Great ' : ''}${adj} ${ARCHETYPES[archetype] ?? 'Beast'}`;
      }
      this.enemy = { p, look: { archetype, hue, size: size as 1 | 2 | 3, seed: roll, special }, name, boss, level: g.level };
    }
    if (this.enemy) {
      const l = this.local(this.enemy.p);
      const near = l.fwd < 1.3 && (Math.abs(l.side) < 1.6 || (this.enemy.boss && Math.abs(l.side) < 3));
      if (near && l.fwd > -1) {
        this.startBattle(this.enemy);
        this.enemy = null;
      } else if (l.fwd < -1 || Math.hypot(l.side, l.fwd) > 26) {
        this.enemy = null;
        this.nextEnemy = this.clock + 0.8;
      }
    }
  }

  private startBattle(foe: Target) {
    const max = monsterHp(foe.level ?? this.game.level, foe.look.size);
    this.battle = {
      foe, hp: max, max, elapsed: 0,
      next: this.game.heroes.map((_, i) => 0.25 + i * 0.22), actions: [0, 0, 0, 0], swing: [9, 9, 9, 9], cast: [9, 9, 9, 9],
      floats: [], fx: [], flash: 0, done: 0, hurt: 0, hitIn: 0.9, struck: -1, struckAt: -9,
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
    const pain = damageRate(g, b.foe.level ?? g.level, b.foe.look.size) * dt * jb.painScale();
    g.hp = (g.hp ?? 1) - pain;
    const hit = jb.foeStep(g, dt, pain);
    if (hit) queueFoeTurn(b, hit.target, { amount: Math.max(1, Math.round(hit.frac * heroHp(g, hit.target))), ko: hit.ko, blocked: hit.blocked, covered: hit.covered });
    if (g.hp <= 0 || jb.wiped()) { this.wipe(); return; }
    const lvl = b.foe.level ?? g.level;
    let fled = false;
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
    if (!won && b.foe.delve) {
      this.delve = null;
      this.nextEnemy = this.clock + 4;
      this.signals.toast({ title: 'The delve is too deep', detail: 'The party climbs back out. Level up and return in a while.', tone: 'boss' });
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
    if (b.foe.delve && this.delve) {
      const d = this.delve;
      d.left--;
      if (d.left > 0) d.next = this.clock + 0.8;
      else {
        this.delve = null;
        this.explorer.mark(d.poi.id, Date.now());
        g.chests++;
        this.signals.sound('chest');
        this.dropLoot(Math.max(1, tierCap(lvl)), `Treasure room of ${d.poi.name}`);
        this.events.emit('dungeon_cleared', { id: d.poi.id, name: d.poi.name, regionId: d.poi.region });
      }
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

  draw() {
    const g = this.game;
    const ctx = this.ctx;
    const p = this.pos, f = this.heading, r = rightOf(p, f);
    const palette = this.palette;
    const shift = Math.floor(this.turned * 35);
    const amb = this.ambient;
    const kq = Math.round(amb.k * 32) / 32;
    const key = `${amb.a}:${amb.b}:${kq}:${shift}`;
    if (key !== this.skyKey) {
      drawSky(this.sky.getContext('2d')!, amb.a, amb.b, kq, shift);
      this.skyKey = key;
    }
    ctx.drawImage(this.sky, 0, 0);
    this.drawGround(p, f, r);
    ctx.drawImage(this.buffer, 0, 0);

    const objects: { depth: number; draw: () => void }[] = [];
    const place = (side: number, fwd: number, render: () => void, bias = 0) => {
      const q = project(side, fwd + PARTY_Z);
      if (!q) return;
      objects.push({ depth: q.depth + bias, draw: () => {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.scale(q.scale, q.scale);
        render();
        ctx.restore();
      } });
    };
    const at = (q: V3, render: () => void) => { const l = this.local(q); place(l.side, l.fwd, render); };

    this.drawProps(place, p, f, r);

    for (const poi of this.chart.pois) {
      const l = this.local(this.chart.fromChart(poi.cx, poi.cy));
      if (l.fwd < -PARTY_Z || l.fwd > 24 || Math.abs(l.side) > 14) continue;
      const pal = this.planet.regions[poi.region]?.palette ?? palette;
      // Fade places the party is walking through so they never hide the heroes.
      const through = l.fwd < 1 && Math.abs(l.side) < 2.5;
      place(l.side, l.fwd, () => {
        if (through) ctx.globalAlpha = 0.35;
        poiSprite(ctx, poi.kind as PoiKind, pal, this.clock, false);
        ctx.globalAlpha = 1;
      });
    }

    if (this.enemy) {
      const e = this.enemy;
      at(e.p, () => foe(ctx, e.look, this.clock, false));
    }
    if (this.treasure) {
      const t = this.treasure;
      at(t.p, () => {
        chest(ctx, false, t.tier);
        const hgt = 24 + Math.floor(Math.sin(this.clock * 6) * 3);
        box(ctx, '#ffeb9f', -1, -hgt - 3, 2, 7);
        box(ctx, '#fff6c2', -3, -hgt - 1, 6, 2);
      });
    }

    const b = this.battle;
    if (b) {
      place(0.04, foeDistance(b), () => {
        box(ctx, '#00000040', -14, -1, 28, 3);
        const top = b.foe.look.size === 3 ? -52 : b.foe.look.size === 2 ? -38 : -30;
        ctx.save();
        foePose(ctx, b);   // lunge, knockback and death fade (party.ts)
        const beat = b.foe.boss && b.done > 0 ? b.done / VICTORY_BEAT : 1;
        ctx.globalAlpha *= beat;
        foe(ctx, b.foe.look, this.clock, false);  // no white flash: knockback + sparks instead
        foeHits(ctx, b);
        ctx.restore();
        box(ctx, ink, -16, top, 32, 5);
        box(ctx, '#7a2f45', -15, top + 1, 30, 3);
        const w = Math.ceil(30 * shownHp(b) / b.max);
        if (w) box(ctx, b.foe.boss ? '#ff9a52' : '#9fe070', -15, top + 1, w, 3);
        ctx.globalAlpha = 1;
      });
    }

    partyFrame(this.clock, g, b);
    const t = this.boatT;
    if (t > 0) {
      // In the boat: back (mast, deck), the four heroes seated, then the hull front.
      place(0, 0.05, () => {
        const rise = Math.round((1 - t) * 10);
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.translate(0, rise);
        boatBack(ctx, this.clock);
        ctx.globalAlpha = 1;
        if (t > 0.5) {
          const hop = Math.round(Math.sin(Math.min(1, (t - 0.5) * 2) * Math.PI) * 6);
          for (let i = 0; i < 4; i++) {
            ctx.save();
            const seat = boatPose(i);
            ctx.translate(Math.round(seat.x * 11 / 13), Math.round(seat.y) - hop + Math.round(Math.sin(this.clock * 3 + i) * 0.6));
            drawHero(ctx, g, i, b, this.clock);
            ctx.restore();
          }
        }
        ctx.globalAlpha = Math.min(1, t * 1.6);
        boatFront(ctx, this.clock, this.moving);
        ctx.globalAlpha = 1;
      });
    }
    // Victory beat after a guardian: the party hops in turn, then simply walks on.
    const cheer = b && b.foe.boss && b.done > 0 ? VICTORY_BEAT - b.done : -1;
    if (t <= 0.5) {
      for (let i = 0; i < 4; i++) {
        const hop = t > 0 ? Math.round(Math.sin(t * 2 * Math.PI / 2) * 8)
          : cheer >= 0 ? Math.round(Math.abs(Math.sin(cheer * 7 - i * 0.6)) * 7) : 0;
        // Defeat: each hero topples and fades in turn; after the camp respawn they fade back in.
        const d = this.defeat;
        const fall = d && !d.respawned ? clamp((d.t - i * 0.15) / (FALL - 0.45), 0, 1) : 0;
        const rise = d && d.respawned ? clamp((d.t - FALL - DIM) / RISE, 0, 1) : 1;
        // Half-circle around the foe in fights, spread zig-zag while walking (party.ts).
        place(partySide(i), partyFwd(i, b), () => {
          ctx.globalAlpha = (1 - fall * 0.85) * rise;
          ctx.translate(0, -hop);
          if (fall) ctx.rotate(fall * (i % 2 ? 1.45 : -1.45));
          drawHero(ctx, g, i, b, d || this.resting ? 0 : this.clock);
          ctx.globalAlpha = 1;
        });
      }
    }
    if (this.resting && t <= 0.5) place(0, 1.1, () => camp(ctx));

    spellUnder(ctx, W, H);   // [jobs] cast: dim, rune, aura, scorch (under the sprites)
    objects.sort((a, c) => c.depth - a.depth).forEach(o => o.draw());
    spellOver(ctx, W, H);    // [jobs] cast: the procedural effect
    drawShots(ctx);   // projectiles and fanned floating numbers (screen space)
    spellZoom(ctx, W, H);    // [jobs] subtle zoom on big casts
    this.drawWeather();
    this.drawHp();
    const tr = this.travel;
    if (tr) {
      const k = tr.phase === 'out' ? tr.t / TRAVEL_FADE : 1 - tr.t / TRAVEL_FADE;
      ctx.globalAlpha = clamp(k * k * (3 - 2 * k), 0, 1);
      ctx.fillStyle = BIOMES[tr.palette].sky[2];
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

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
      const k = d.t < FALL ? d.t / FALL * 0.35 : d.t < FALL + DIM ? 0.35 + (d.t - FALL) / DIM * 0.5 : 0.85 * (1 - (d.t - FALL - DIM) / RISE);
      ctx.globalAlpha = clamp(k, 0, 0.85);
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
  private drawProps(place: (side: number, fwd: number, render: () => void) => void, p: V3, f: V3, r: V3) {
    const ctx = this.ctx;
    const chart = this.chart;
    const pc = chart.toChart(p);
    if (!pc) return;
    const sxx = dot(chart.ex, r), sxy = dot(chart.ey, r), fxx = dot(chart.ex, f), fxy = dot(chart.ey, f);
    const rc = chart.dir(r), fc = chart.dir(f);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [s, w] of [[-13, -PARTY_Z - 1], [13, -PARTY_Z - 1], [-15, 23], [15, 23]]) {
      const x = pc.x + s * rc.x + w * fc.x, y = pc.y + s * rc.y + w * fc.y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const cand: { side: number; fwd: number; d: number; t: number; h: number; pal: number }[] = [];
    for (let cy = Math.max(0, Math.floor(y0)); cy <= Math.min(WIN - 1, Math.floor(y1)); cy++) {
      for (let cx = Math.max(0, Math.floor(x0)); cx <= Math.min(WIN - 1, Math.floor(x1)); cx++) {
        const idx = cy * WIN + cx;
        const t = chart.tiles[idx];
        const h = chart.tid[idx];
        // Tree density crossfades between the two palettes of the blend.
        const dens = FLORA_DENSITY[chart.palA[idx]] + (FLORA_DENSITY[chart.palB[idx]] - FLORA_DENSITY[chart.palA[idx]]) * chart.mix[idx] / 255;
        const want = t === Tile.Forest ? (h % 1000) < 667 * Math.min(1.3, dens)
          : t === Tile.Mountain ? true
          : t === Tile.Cliff ? h % 2 === 0
          : t === Tile.Ground ? (h % 23 === 0 && (h >>> 20) % 100 < 100 * dens) || h % 37 === 1
          : t === Tile.Sand ? h % 29 === 0
          : t === Tile.Shallows ? h % 41 === 0
          : false;
        if (!want) continue;
        const dx = cx + 0.2 + ((h >>> 9) & 7) / 7 * 0.6 - pc.x, dy = cy + 0.2 + ((h >>> 12) & 7) / 7 * 0.6 - pc.y;
        const side = dx * sxx + dy * sxy, fwd = dx * fxx + dy * fxy;
        if (fwd < -PARTY_Z + 0.3 || fwd > 22 || Math.abs(side) > 12 + fwd * 0.2) continue;
        if (Math.abs(side) < 1.6 && fwd > -PARTY_Z && fwd < 1.2) continue;
        cand.push({ side, fwd, d: Math.hypot(side, fwd), t, h, pal: chart.biome[idx] });
      }
    }
    cand.sort((a, c) => a.d - c.d);
    for (const c of cand.slice(0, 90)) {
      const { t, h, pal } = c;
      if (t === Tile.Mountain) place(c.side, c.fwd, () => peak(ctx, pal, h));
      else if (t === Tile.Cliff) place(c.side, c.fwd, () => { ctx.scale(1.4, 1.4); rock(ctx, pal, h); });
      else if (t === Tile.Forest || (t === Tile.Ground && h % 23 === 0)) place(c.side, c.fwd, () => tree(ctx, 0, 0, 0.8 + ((h >>> 16) & 3) / 10, pal, h));
      else if (t === Tile.Sand) place(c.side, c.fwd, () => tree(ctx, 0, 0, 0.8, 6, h));
      else place(c.side, c.fwd, () => rock(ctx, pal, h));
    }
  }

  private drawGround(p: V3, f: V3, r: V3) {
    const chart = this.chart;
    const pc = chart.toChart(p) ?? { x: WIN / 2, y: WIN / 2 };
    const rc = chart.dir(r), fc = chart.dir(f);
    const camX = pc.x - PARTY_Z * fc.x, camY = pc.y - PARTY_Z * fc.y;
    const amb = this.ambient;
    const fa = BIOMES[amb.a].fog, fbb = BIOMES[amb.b].fog;
    const fr = fa[0] + (fbb[0] - fa[0]) * amb.k, fg = fa[1] + (fbb[1] - fa[1]) * amb.k, fb = fa[2] + (fbb[2] - fa[2]) * amb.k;
    const data = this.ground.data;
    const tiles = chart.tiles, palA = chart.palA, palB = chart.palB, mixc = chart.mix, tid = chart.tid;
    const ripple = Math.floor(this.clock * 3);
    const rcx = rc.x, rcy = rc.y, fcx = fc.x, fcy = fc.y;
    for (let k = 0; k < RAY_IDX.length; k++) {
      const i = RAY_IDX[k];
      const rx = RAY_X[k], rz = RAY_Z[k];
      const x = camX + rx * rcx + rz * fcx;
      const y = camY + rx * rcy + rz * fcy;
      const cx = Math.floor(x), cy = Math.floor(y);
      let rr: number, gg: number, bb: number;
      if (cx < 0 || cy < 0 || cx >= WIN || cy >= WIN) {
        rr = fr; gg = fg; bb = fb;
      } else {
        const idx = cy * WIN + cx;
        const t = tiles[idx];
        // Ground colour lerps between the two palettes of the blend band (design §2.8).
        const ia = (palA[idx] * 9 + t) * 3, ib = (palB[idx] * 9 + t) * 3, m = mixc[idx];
        const c0 = COLOR_FLAT[ia] + (((COLOR_FLAT[ib] - COLOR_FLAT[ia]) * m) >> 8);
        const c1 = COLOR_FLAT[ia + 1] + (((COLOR_FLAT[ib + 1] - COLOR_FLAT[ia + 1]) * m) >> 8);
        const c2 = COLOR_FLAT[ia + 2] + (((COLOR_FLAT[ib + 2] - COLOR_FLAT[ia + 2]) * m) >> 8);
        const sx = Math.floor((x - cx) * 6), sy = Math.floor((y - cy) * 6);
        const noise = hash(tid[idx], sx, sy);
        const band = ((tid[idx] % 5) - 2) * 2 + (((sx + sy) & 1) && noise % 3 === 0 ? 4 : 0);
        let v = band + (noise % 7 - 3);
        if (WATER[t]) {
          v = (noise % 5) - 2;
          const glint = hash(tid[idx] ^ ripple, sx, sy) % 29 === 0 ? 46 : 0;
          rr = c0 + v + glint; gg = c1 + v + glint; bb = c2 + v + glint;
          if (t === Tile.Shallows && noise % 31 === 0) { rr += 30; gg += 26; bb += 10; }
        } else if (t === Tile.Flowers && noise % 9 === 0) {
          const k = noise % 3; rr = [250, 255, 240][k]; gg = [230, 150, 240][k]; bb = [120, 190, 255][k];
        } else {
          if (BLOCKED[t]) v *= 2;
          if (t === Tile.Road) {
            // Darken road edges against non-road neighbours.
            const fx = x - cx, fy = y - cy;
            const edge = (fx < 0.18 && cx > 0 && tiles[idx - 1] !== t) || (fx > 0.82 && cx < WIN - 1 && tiles[idx + 1] !== t)
              || (fy < 0.18 && cy > 0 && tiles[idx - WIN] !== t) || (fy > 0.82 && cy < WIN - 1 && tiles[idx + WIN] !== t);
            if (edge) v -= 16;
          }
          rr = c0 + v; gg = c1 + v; bb = c2 + v;
        }
      }
      const s = RAY_FOG[k];
      const a = i * 4;
      data[a] = rr + (fr - rr) * s;
      data[a + 1] = gg + (fg - gg) * s;
      data[a + 2] = bb + (fb - bb) * s;
      data[a + 3] = 255;
    }
    this.buffer.getContext('2d')!.putImageData(this.ground, 0, 0);
  }
}
