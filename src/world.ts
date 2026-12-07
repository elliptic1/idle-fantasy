import { box, chest, ink, item, monster, rock, tree, ARCHETYPES, type MonsterLook } from './art';
import { generate } from './sprite-forge.js';
import { TreasureReveal, rarityOf, type TreasureReward } from './treasure';
import { BIOMES } from './palettes';
import { BiomeBlend, BLEND_WALK_SECONDS, type BlendedBiome } from './biome-blend';
import { ADJECTIVES, REGIONS, type Element } from './content';
import {
  BIG_CHANCE, BOSS_TIME, bossReady, bossRetreat, defeatBoss, earnGold, earnXp, format, loot,
  gearLevel, gearType, heroNames, lootTier, monsterGold, monsterXp, perk, recordKill, spells, type Game,
} from './economy';
import {
  BOSS_ROUNDS, KO_REVIVE, REST_BELOW, REST_UNTIL, WIPE_REVIVE, alive, attackName, battleHp, foeHit, foeStyle,
  heroActionDamage, heroMaxHp, partyAverage, partyDown, partyHp, regen, revive, roundSim, turnOrder,
} from './combat';
import type { Sfx, Track } from './audio';
import {
  drawHero, drawShots, foeDistance, foeHits, foePose, nearestHero, partyFrame, partyFwd, partySide, queueFoeTurn, queueTurn,
  setReach, HERO_SCALE,
  roundPause, setNumberFormat, shownHp, stepTurns, turnsBusy,
} from './party';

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
const PARTY_Z = 2.3;   // camera distance behind the party: lower on screen than 1.0's 2.9
const SPEED = 2.25;
const BIOMES_TURF = BIOMES.map(b => b.turf);
/** Visible world extent from the camera: the curved horizon is ~14 units ahead, ±8 sideways at most. */
const VIEW_AHEAD = 16, VIEW_SIDE = 10;
const CELL = 1.1;   // ground clumps per world unit
const cellKey = (cx: number, cz: number) => cz * 4096 + ((cx + 2048) & 4095);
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

export function project(side: number, fwd: number) {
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

export function pathX(z: number) {
  return Math.sin(z * 0.045) * 1.45 + Math.sin(z * 0.011) * 1.8;
}

/**
 * Sky, sun/moon, stars, clouds and far ridges from (possibly blended) biome colours. `night`
 * (0..1) fades the moon, stars and night clouds in, so a day-to-night region blend is gradual.
 */
function drawSky(ctx: Context, t: BlendedBiome, shift: number) {
  // Dithered banded gradient for a 16-bit sky.
  const bands = 14;
  const lerp = (a: string, b: string, k: number) => {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  };
  const colorAt = (k: number) => k < 0.5 ? lerp(t.sky[0], t.sky[1], k * 2) : lerp(t.sky[1], t.sky[2], (k - 0.5) * 2);
  const top = 160;
  for (let i = 0; i < bands; i++) {
    const y0 = Math.floor(i * top / bands), y1 = Math.floor((i + 1) * top / bands);
    box(ctx, colorAt(i / (bands - 1)), 0, y0, W, y1 - y0);
    if (i < bands - 1) {
      ctx.fillStyle = colorAt((i + 1) / (bands - 1));
      for (let x = (i % 2); x < W; x += 2) ctx.fillRect(x, y1 - 1, 1, 1);
    }
  }
  box(ctx, t.sky[2], 0, top, W, H - top);
  // Sun / moon: the disc's colours slide from sun to moon with the night factor.
  const n = t.night;
  const sx = 128, sy = 70;
  for (let i = -12; i <= 12; i++) {
    const r = Math.floor(Math.sqrt(144 - i * i));
    box(ctx, i < 4 ? lerp('#fff4c4', '#f4f1ff', n) : lerp('#ffd890', '#cfc8ef', n), sx - r, sy + i, r * 2 + 1, 1);
  }
  if (n > 0) {
    ctx.globalAlpha = n;
    for (let k = 0; k < 40; k++) {
      const h = hash(3 * 77, k, 3);
      box(ctx, k % 5 ? '#c9c6f0' : '#ffffff', h % W, (h >>> 8) % 110, 1, 1);
    }
    ctx.globalAlpha = 1;
  }
  for (const [x, y, w] of [[16, 92, 44], [104, 108, 50], [60, 74, 28], [146, 52, 24], [-10, 118, 48]]) {
    const m = ((x - shift * 0.6) % 220 + 220) % 220 - 30;
    // Day clouds are translucent white, night clouds dusky violet: crossfade them with the night factor.
    if (n < 1) { ctx.globalAlpha = 1 - n; box(ctx, '#ffffffcc', m, y, w, 2); box(ctx, '#ffffffee', m + 7, y - 3, w - 14, 3); }
    if (n > 0) { ctx.globalAlpha = n; box(ctx, '#5a5a88', m, y, w, 2); box(ctx, '#6a6a98', m + 7, y - 3, w - 14, 3); }
    ctx.globalAlpha = 1;
  }
  for (let layer = 0; layer < 2; layer++) {
    for (let x = 0; x < W; x += 2) {
      const nn = x + layer * 18 + shift * (layer + 1) * 0.17;
      const y = (layer ? 136 : 126) + Math.sin(nn * 0.05) * 7 - Math.abs(Math.sin(nn * 0.11)) * 6;
      box(ctx, t.ridge[layer], x, y, 2, 50);
      if (layer === 0) box(ctx, t.sky[2], x, y, 1, 1);
    }
  }
}

export interface Notice { title: string; detail: string; gear?: number; tone?: 'loot' | 'level' | 'region' | 'boss' }
export interface Signals {
  toast: (n: Notice) => void;
  sound: (s: Sfx) => void;
  music: (t: Track) => void;
  save: () => void;
  region: () => void;
  /** Canvas-px position of the HUD element a chest prize flies to ('gear' tab or 'gold' counter). */
  anchor?: (kind: 'gear' | 'gold') => { x: number; y: number } | null;
  /** The prize landed there (e.g. pulse the tab). */
  collected?: (kind: 'gear' | 'gold') => void;
}

interface Target { x: number; z: number; look: MonsterLook; name: string; boss: boolean }
interface Float { text: string; color: string; age: number; x: number; y: number }
interface Fx { element: Element; age: number }
interface Battle {
  foe: Target; hp: number; max: number; elapsed: number;
  next: number[]; actions: number[]; swing: number[]; cast: number[];
  floats: Float[]; fx: Fx[]; flash: number; done: number;
  /** Rounds: actors in speed order (0..3 heroes, 4 foe), next index, pause between rounds. */
  round: number; order: number[]; pos: number; pause: number;
  /** Sim seconds elapsed (rounds x sim seconds per round); the guardian limit counts this. */
  sim: number; roundSim: number;
  /** Seconds left of the wipe (all heroes down) before the party regroups. */
  wipe: number;
}

export class World {
  readonly ctx: Context;
  private readonly ground: ImageData;
  private readonly buffer: HTMLCanvasElement;
  private readonly sky: HTMLCanvasElement;
  private skyKey = '';
  private clock = 0;
  private velocity = 0;
  private nextEnemy = 1.5;
  private nextChest = 14;
  private enemy: Target | null = null;
  private treasure: { x: number; z: number; tier: number } | null = null;
  /** Chests the party walked past (manual steering): still drawn until they leave the screen behind the camera. */
  private passed: { x: number; z: number; tier: number }[] = [];
  /**
   * Ground clump cells -> the blend they show, frozen when the cell is first seen in a band
   * beyond the visible area (past the horizon and the screen sides). A region change therefore
   * never repaints ground or props that are already on screen; only newly arriving land blends.
   */
  private readonly cells = new Map<number, { a: number; b: number; k: number }>();
  private battle: Battle | null = null;
  private rewardFloats: Float[] = [];
  private manualUntil = 0;
  private spawnCount = 0;
  private resting = false;
  /** The chest being opened on screen (the reward is already granted; see openChest). */
  private opening: { x: number; z: number; tier: number; hero: number } | null = null;
  private readonly reveal = new TreasureReveal();
  /** The landscape's walking-distance blend toward the current region (see biome-blend.ts). */
  readonly blend: BiomeBlend;

  constructor(canvas: HTMLCanvasElement, readonly game: Game, private readonly signals: Signals) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;
    this.ground = this.ctx.createImageData(W, H);
    this.buffer = document.createElement('canvas');
    this.sky = document.createElement('canvas');
    this.buffer.width = this.sky.width = W;
    this.buffer.height = this.sky.height = H;
    this.blend = new BiomeBlend(game.region);
  }

  get status() {
    const b = this.battle;
    if (b) return { label: b.wipe > 0 ? 'The party has fallen…' : b.foe.name, battle: true, boss: b.foe.boss, timer: b.foe.boss ? Math.max(1, BOSS_ROUNDS - b.round + 1) : 0 };
    if (this.resting) return { label: 'Resting…', battle: false, boss: false, timer: 0 };
    if (this.enemy?.boss) return { label: `${this.enemy.name} approaches`, battle: false, boss: true, timer: 0 };
    if (this.opening) return { label: '', battle: false, boss: false, timer: 0 };   // the banner says it
    if (this.treasure) return { label: 'Treasure spotted', battle: false, boss: false, timer: 0 };
    return { label: '', battle: false, boss: false, timer: 0 };
  }

  get fighting() { return !!this.battle; }
  /** True while a chest is being opened on screen (a tap calls skipReveal()). */
  get revealing() { return this.reveal.busy; }
  skipReveal() { this.reveal.skip(); }

  /** Called when the region changes (travel or unlock): clear encounters. */
  reset() {
    this.enemy = null;
    this.treasure = null;
    this.battle = null;
    this.reveal.cancel();
    this.opening = null;
    setReach(-1, 0, 0, 0);
    this.nextEnemy = this.clock + 2;
    this.skyKey = '';
  }

  update(dt: number, steer: number) {
    const g = this.game;
    this.clock += dt;
    if (steer) this.manualUntil = this.clock + 2.5;
    let want = steer;
    if (!steer && this.clock >= this.manualUntil) {
      // Autopilot: head for treasure, then the next foe, else drift back to the road.
      const goal = this.treasure && this.treasure.z > g.z ? this.treasure.x
        : this.enemy && this.enemy.z > g.z ? this.enemy.x
        : pathX(g.z + 2);
      want = clamp((goal - g.x) * 1.6, -1, 1);
      if (Math.abs(goal - g.x) < 0.08) want = 0;
    }
    this.velocity += (want * 2.8 - this.velocity) * Math.min(1, dt * 9);
    // Interim party HP (combat.ts): heal while walking; stop and rest when the party is low.
    if (!this.battle) {
      if (!this.resting && partyAverage() < REST_BELOW) this.resting = true;
      regen(dt, this.resting);
      if (this.resting && Math.min(partyHp[0], partyHp[1], partyHp[2], partyHp[3]) >= REST_UNTIL) this.resting = false;
    }
    if (this.opening) {
      const o = this.opening;
      this.reveal.update(dt);
      // Kneel beside the chest (on the party's side of it) so the chest stays in view.
      const dx = o.x - g.x;
      if (this.opening) setReach(o.hero, dx - (dx >= 0 ? 0.55 : -0.55), o.z - g.z - 0.05, this.reveal.reach());
    }
    const still = !!this.battle || this.resting || !!this.opening || this.closing;
    const speed = still ? 0 : SPEED;
    g.x += this.velocity * dt * (still ? 0 : 1);
    g.z += speed * dt;
    g.distance += speed * dt * 4;
    // The landscape becomes the new region over BLEND_WALK_SECONDS of walking (paused while still).
    this.blend.update(g.region, speed * dt / (SPEED * BLEND_WALK_SECONDS));
    for (const f of this.rewardFloats) f.age += dt;
    this.rewardFloats = this.rewardFloats.filter(f => f.age < 1.4);

    if (this.battle) this.fight(dt);
    else if (!this.resting && !this.opening) this.explore(dt);
    this.passed = this.passed.filter(t => t.z > g.z - PARTY_Z - 1.5);   // gone once behind the camera

    if (!this.treasure && !this.battle && this.clock >= this.nextChest) {
      const dir = hash(g.seed, g.chests, Math.floor(g.z)) % 2 ? -1 : 1;
      this.treasure = { x: g.x + dir * 1.7, z: g.z + 11, tier: lootTier(g.region, hash(g.seed, g.chests, 9)) };
    }
    // Reaching a chest: stop just short of it; the nearest hero steps up and opens it.
    if (this.treasure && !this.battle && g.z + 0.9 >= this.treasure.z) {
      const t = this.treasure;
      this.treasure = null;
      this.nextChest = this.clock + 55 / (1 + 0.35 * perk(g, 2));
      if (Math.abs(g.x - t.x) <= 1.3) this.openChest(t);
      else this.passed.push(t);   // walked past it: it stays put and scrolls off screen, never vanishes
    }
  }

  /** The foe is lined up with the party and stepping into its battle spot (the party waits). */
  private closing = false;

  private explore(dt: number) {
    const g = this.game;
    if (!this.enemy && this.clock >= this.nextEnemy) {
      const roll = hash(g.seed, ++this.spawnCount, g.region);
      const boss = bossReady(g);
      // Across a biome blend the roster (looks and names) comes from the new region with the
      // blend's probability; stats always use g.region, so rewards and offline math are unchanged.
      const shown = boss ? g.region : this.blend.regionFor(((roll >>> 20) % 1000) / 1000);
      const info = REGIONS[shown];
      const pick = roll % info.roster.length;
      const size = boss ? 3 : (roll >>> 8) % 100 < BIG_CHANCE * 100 ? 2 : 1;
      const archetype = boss ? info.boss : info.roster[pick];
      const hue = boss ? (info.hue[0] + 180) % 360 : info.hue[pick];
      const adj = ADJECTIVES[shown][(roll >>> 12) % 4];
      const name = boss ? info.bossName : `${size === 2 ? 'Great ' : ''}${adj} ${ARCHETYPES[archetype] ?? 'Beast'}`;
      this.enemy = { x: g.x + ((roll >>> 16) % 3 - 1) * 0.6, z: g.z + 10, look: { archetype, hue, size: size as 1 | 2 | 3, seed: roll }, name, boss };
      if (boss) this.signals.toast({ title: `${info.bossName} blocks the way!`, detail: 'Defeat it to relight the Waystone.', tone: 'boss' });
    }
    // A visible foe is never dropped. As the party nears it, it comes toward the party's lane
    // (even if the party is detouring to a chest); when the party reaches its battle spot the
    // party waits while it finishes lining up, then the fight starts exactly where it stands.
    // During a chest reveal explore() isn't called, so the foe simply waits and engages after.
    const e = this.enemy;
    this.closing = false;
    if (!e) return;
    const ahead = e.z - g.z;
    if (ahead < 7) e.x += clamp(g.x + 0.04 - e.x, -1, 1) * Math.min(1, dt * 2.6);
    if (ahead <= foeDistance({ foe: { look: e.look } }) + 0.02) {
      if (Math.abs(g.x + 0.04 - e.x) > 0.06) { this.closing = true; return; }
      this.startBattle(e);
      this.enemy = null;
    }
  }

  private startBattle(foe: Target) {
    const max = battleHp(this.game, this.game.region, foe.look.size);
    const sim = roundSim(this.game, max, foe.boss, BOSS_TIME);
    this.battle = {
      foe, hp: max, max, elapsed: 0,
      next: [0, 0, 0, 0], actions: [0, 0, 0, 0], swing: [9, 9, 9, 9], cast: [9, 9, 9, 9],
      floats: [], fx: [], flash: 0, done: 0,
      round: 0, order: [], pos: 0, pause: 0.35, sim: 0, roundSim: sim, wipe: 0,
    };
    if (foe.boss) this.signals.music('battle');
  }

  private fight(dt: number) {
    const g = this.game;
    const b = this.battle!;
    b.elapsed += dt;
    stepTurns(b, dt, this.signals.sound);
    b.flash = Math.max(0, b.flash - dt);
    for (const f of b.floats) f.age += dt;
    for (const f of b.fx) f.age += dt;
    b.floats = b.floats.filter(f => f.age < 0.9);
    b.fx = b.fx.filter(f => f.age < 0.55);
    for (let i = 0; i < 4; i++) { b.swing[i] += dt; b.cast[i] += dt; }
    if (b.wipe > 0) {
      if (turnsBusy(b)) return;  // let the knockout blow land first
      b.wipe -= dt;
      if (b.wipe <= 0) this.finish(false, true);
      return;
    }
    if (b.done) {
      if (turnsBusy(b)) return;  // let the last turn play out before the payout
      b.done -= dt;
      if (b.done <= 0) this.finish(true);
      return;
    }
    // One action at a time: wait for party.ts to finish animating the last one.
    if (turnsBusy(b)) return;
    if (b.pause > 0) { b.pause -= dt; return; }
    if (b.pos >= b.order.length) {
      if (b.round > 0) {
        b.sim += b.roundSim;
        if (b.foe.boss && b.round >= BOSS_ROUNDS) { this.finish(false); return; }
      }
      b.round++;
      turnOrder(g, b.foe.look.archetype, g.region, b.foe.boss, b.order);
      b.pos = 0;
      if (b.round > 1) { b.pause = roundPause(); return; }
    }
    const actor = b.order[b.pos++];
    if (actor < 4) this.heroAction(actor);
    else this.foeAction();
    if (b.hp <= 0) b.done = 0.45;
    else if (partyDown()) b.wipe = 1.6;
  }

  private heroAction(i: number) {
    const g = this.game;
    const b = this.battle!;
    if (!alive(i)) return;
    b.actions[i]++;
    const known = spells(g.heroes[i]);
    const spell = known.length && b.actions[i] % 4 === 0 ? known[known.length - 1] : null;
    const crit = hash(g.seed, b.actions[i] * 7 + i, b.round * 5 + this.spawnCount) % 10 === 0;
    const jitter = 0.9 + (hash(i, b.actions[i], 5) % 21) / 100;
    const dmg = heroActionDamage(g, i, b.roundSim, spell ? spell.power : 1, crit, jitter);
    b.hp = Math.max(0, b.hp - dmg);
    if (spell) b.cast[i] = 0;
    else b.swing[i] = 0;
    // Presentation (step out, swing, number, step back) is sequenced by party.ts.
    queueTurn(b, i, dmg, crit, spell ? spell.name : null, spell ? spell.element : null);
  }

  /** INTERIM real enemy damage (combat.ts); the big-world lead's §4.5 math replaces foeHit(). */
  private foeAction() {
    const g = this.game;
    const b = this.battle!;
    const look = b.foe.look;
    const roll = hash(g.seed, b.round * 31 + this.spawnCount, look.seed);
    let living = 0;
    for (let i = 0; i < 4; i++) if (alive(i)) living++;
    if (!living) return;
    let pick = roll % living, target = 0;
    for (let i = 0; i < 4; i++) if (alive(i) && pick-- === 0) { target = i; break; }
    const hits = b.foe.boss ? 2 + (roll >>> 8) % 2 : 1;
    const per = foeHit(g, g.region, look.size, target, 0.85 + ((roll >>> 4) % 31) / 100);
    const max = heroMaxHp(g, target);
    let landed = 0;
    for (let k = 0; k < hits && partyHp[target] > 0; k++) { partyHp[target] = Math.max(0, partyHp[target] - per); landed++; }
    queueFoeTurn(b, target, Math.max(1, Math.round(per * max)), per, landed, foeStyle(look.archetype, b.foe.boss), attackName(look.archetype, b.foe.boss), look.hue);
  }

  private finish(won: boolean, wiped = false) {
    const g = this.game;
    const b = this.battle!;
    this.battle = null;
    const size = b.foe.look.size;
    if (wiped) {
      // INTERIM wipe (combat.ts): no reward, the foe is gone, the party regroups and rests.
      // §4.5's camp respawn (walk back to the nearest safe town) replaces this in big-world.
      revive(WIPE_REVIVE);
      this.resting = true;
      if (b.foe.boss) bossRetreat(g);
      this.nextEnemy = this.clock + 4;
      this.signals.music('overworld');
      this.signals.toast({ title: 'The party has fallen', detail: `${b.foe.name} was too strong. They regroup; level up and upgrade gear to push on.`, tone: 'boss' });
      this.signals.save();
      return;
    }
    revive(KO_REVIVE);
    if (!won) {
      bossRetreat(g);
      this.nextEnemy = this.clock + 3;
      this.signals.music('overworld');
      this.signals.toast({ title: `${b.foe.name} retreats`, detail: 'Level up your heroes and upgrade gear, then try again.', tone: 'boss' });
      this.signals.save();
      return;
    }
    const xp = monsterXp(g, g.region, size);
    const gold = monsterGold(g, g.region, size);
    earnXp(g, xp);
    earnGold(g, gold);
    recordKill(g, size);
    this.rewardFloats.push({ text: `+${format(xp)} XP`, color: '#9ff0c8', age: 0, x: 0, y: 0 }, { text: `+${format(gold)} G`, color: '#ffd76a', age: -0.15, x: 0, y: 9 });
    this.signals.sound('xp');
    this.nextEnemy = this.clock + (size > 1 ? 4 : 2.4);
    if (size === 3) {
      const from = REGIONS[g.region].name;
      if (defeatBoss(g)) {
        this.signals.sound('region');
        this.signals.toast({ title: 'Waystone relit!', detail: `${from} is clear. The mist lifts over ${REGIONS[g.region].name}.`, tone: 'region' });
        this.signals.region();
        this.reset();
      }
      this.signals.music('overworld');
    } else if (hash(g.seed, g.totalKills, 77) % 100 < 3 + 2 * perk(g, 2)) {
      this.dropLoot(lootTier(g.region, hash(g.seed, g.totalKills, 3)), 'Dropped by the ' + b.foe.name);
    }
    this.signals.save();
  }

  private dropLoot(tier: number, source: string) {
    const g = this.game;
    const slot = hash(g.seed, g.chests * 13 + g.totalKills, 11) % 12;
    const r = loot(g, slot, tier);
    if (r.equipped) {
      this.signals.sound('loot');
      this.signals.toast({ title: 'New gear equipped!', detail: `${source} · Tier ${tier}`, gear: slot, tone: 'loot' });
    } else {
      this.signals.sound('coin');
      this.signals.toast({ title: 'Loot salvaged', detail: `Tier ${tier} spare sold for ${format(r.gold)} gold` });
    }
  }

  /**
   * Grant the chest's reward right away (same rolls as before), save, then play the reveal.
   * The reveal is presentation only: skipping or cancelling it changes nothing.
   */
  private openChest(t: { x: number; z: number; tier: number }) {
    const g = this.game;
    g.chests++;
    let reward: TreasureReward, tier = t.tier, to: 'gear' | 'gold' = 'gold';
    if (g.chests === 1 || hash(g.seed, g.chests, 5) % 3 === 0) {
      tier = Math.max(t.tier, g.chests === 1 ? 2 : 1);
      const slot = hash(g.seed, g.chests * 13 + g.totalKills, 11) % 12;
      const before = { ...g.gear[slot] };
      const r = loot(g, slot, tier);
      const row = r.equipped ? g.gear[slot] : { ...before, tier };
      const name = generate(`${g.seed}:${slot}`, gearType(g, slot), gearLevel(row), row.tier).name;
      const rarity = rarityOf(tier).name;
      reward = {
        kind: 'item', icon: item(g, slot, row, false), name,
        note: r.equipped ? `${rarity} · equipped on ${heroNames[Math.floor(slot / 3)]}` : `${rarity} spare · sold for ${format(r.gold)} gold`,
      };
      to = r.equipped ? 'gear' : 'gold';
    } else {
      const gold = monsterGold(g, g.region, 2) * 3;
      earnGold(g, gold);
      reward = { kind: 'gold', text: `+${format(gold)} gold` };
    }
    this.signals.save();
    this.opening = { ...t, hero: nearestHero(t.x - g.x, t.z - g.z) };
    this.reveal.start({
      tier, chestTier: t.tier, reward, sound: this.signals.sound,
      target: () => this.signals.anchor?.(to) ?? null,
      onDone: () => { this.opening = null; setReach(-1, 0, 0, 0); this.signals.collected?.(to); },
    });
  }

  draw() {
    const g = this.game;
    const ctx = this.ctx;
    const cameraZ = g.z - PARTY_Z;
    const cameraX = g.x;
    const bl = this.blend;
    const shift = Math.floor(cameraX * 3);
    const key = `${bl.from}>${bl.to}:${Math.round(bl.k * 96)}:${shift}`;   // ~96 sky steps over a blend
    if (key !== this.skyKey) {
      drawSky(this.sky.getContext('2d')!, bl.colours(), shift);
      this.skyKey = key;
    }
    ctx.drawImage(this.sky, 0, 0);
    this.freezeCells(cameraX, cameraZ);
    this.drawGround(cameraX, cameraZ);
    ctx.drawImage(this.buffer, 0, 0);

    const objects: { depth: number; draw: () => void }[] = [];
    const at = (x: number, z: number, render: () => void, fixedScale = 0) => {
      const p = project(x - cameraX, z - cameraZ);
      if (!p) return;
      const k = fixedScale || p.scale;
      objects.push({ depth: p.depth, draw: () => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(k, k);
        render();
        ctx.restore();
      } });
    };

    for (const pr of this.props(cameraX, cameraZ)) {
      const { x: tx, z: tz, roll, region, alpha } = pr;
      const draw = pr.kind === 0 ? () => tree(ctx, 0, 0, 0.8 + (roll >>> 16 & 3) / 10, region, roll) : () => rock(ctx, region, roll);
      at(tx, tz, alpha < 1 ? () => { ctx.globalAlpha = alpha; draw(); ctx.globalAlpha = 1; } : draw);
    }
    for (const t of this.passed) at(t.x, t.z, () => chest(ctx, false, t.tier));

    if (this.enemy) {
      const e = this.enemy;
      at(e.x, e.z, () => monster(ctx, e.look, this.clock, false));
    }
    if (this.treasure) {
      const t = this.treasure;
      at(t.x, t.z, () => {
        chest(ctx, false, t.tier);
        const hgt = 24 + Math.floor(Math.sin(this.clock * 6) * 3);
        box(ctx, '#ffeb9f', -1, -hgt - 3, 2, 7);
        box(ctx, '#fff6c2', -3, -hgt - 1, 6, 2);
      });
    }

    const b = this.battle;
    if (b) {
      at(g.x + 0.04, g.z + foeDistance(b), () => {
        box(ctx, '#00000040', -14, -1, 28, 3);
        foePose(ctx, b);
        monster(ctx, b.foe.look, this.clock, false);  // no white flash: knockback + sparks instead
        foeHits(ctx, b);
        const top = b.foe.look.size === 3 ? -52 : b.foe.look.size === 2 ? -38 : -30;
        box(ctx, ink, -16, top, 32, 5);
        box(ctx, '#7a2f45', -15, top + 1, 30, 3);
        const w = Math.ceil(30 * shownHp(b) / b.max);
        if (w) box(ctx, b.foe.boss ? '#ff9a52' : '#9fe070', -15, top + 1, w, 3);
        ctx.globalAlpha = 1;
      });
    }

    partyFrame(this.clock, g, b);
    for (let i = 0; i < 4; i++) at(g.x + partySide(i), g.z + partyFwd(i, b), () => drawHero(ctx, g, i, b, this.clock), HERO_SCALE);

    if (this.opening) {
      const o = this.opening;
      at(o.x, o.z, () => this.reveal.drawChest(ctx, o.tier));
    }

    objects.sort((a, c) => c.depth - a.depth).forEach(o => o.draw());
    drawShots(ctx);
    this.reveal.drawOverlay(ctx);

    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    for (const f of this.rewardFloats) {
      if (f.age < 0) continue;
      ctx.globalAlpha = clamp(1.5 - f.age, 0, 1);
      const y = 196 + f.y - f.age * 26;
      ctx.strokeText(f.text, 90, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 90, y);
    }
    ctx.globalAlpha = 1;
  }

  /** Cells still showing a mix (or a region other than the current one); 0 = plain fast path. */
  private mixedCells = 0;

  /**
   * Freeze the blend for every ground cell in a band larger than the visible area (the horizon
   * sits ~14 units ahead and the screen spans at most ±8 sideways there): cells get their blend
   * before they can be seen, and forget it once they are behind the camera.
   */
  private freezeCells(cameraX: number, cameraZ: number) {
    const bl = this.blend, g = this.game;
    const dist = SPEED * BLEND_WALK_SECONDS;
    // Strictly larger than the props() window (z from cameraZ-3, x ±(VIEW_SIDE+5) with jitter).
    const z0 = Math.floor((cameraZ - 5) * CELL), z1 = Math.floor((cameraZ + VIEW_AHEAD + 5) * CELL);
    const x0 = Math.floor((cameraX - VIEW_SIDE - 7) * CELL), x1 = Math.floor((cameraX + VIEW_SIDE + 7) * CELL);
    for (let cz = z0; cz <= z1; cz++) {
      const k = bl.from === bl.to ? 1 : clamp(bl.k + (cz / CELL - g.z) / dist, 0, 1);
      for (let cx = x0; cx <= x1; cx++) {
        const key = cellKey(cx, cz);
        if (!this.cells.has(key)) this.cells.set(key, { a: bl.from, b: bl.to, k });
      }
    }
    let mixed = 0;
    for (const [key, c] of this.cells) {
      const cz = Math.floor(key / 4096);
      if (cz < z0 - 2) { this.cells.delete(key); continue; }
      if ((c.a !== c.b && c.k > 0 && c.k < 1) || (c.k >= 1 ? c.b : c.a) !== bl.to) mixed++;
    }
    this.mixedCells = mixed;
  }

  /** The region a prop at (x, z) shows: from its cell's frozen blend (so it never changes on screen). */
  private propRegion(x: number, z: number, noise: number) {
    const c = this.cells.get(cellKey(Math.floor(x * CELL), Math.floor(z * CELL)));
    if (!c) return this.blend.to;
    return c.a === c.b ? c.b : noise < c.k ? c.b : c.a;
  }

  /**
   * Trees and rocks: one world-anchored candidate per 2x2 cell, so a prop exists or not by its
   * position alone (never by where the party stands). Props near the party's lane ahead fade
   * down smoothly instead of being removed, so the heroes and the foe stay readable.
   */
  props(cameraX: number, cameraZ: number) {
    const g = this.game, out: { x: number; z: number; roll: number; kind: number; region: number; alpha: number; key: string }[] = [];
    for (let z = Math.floor((cameraZ - 1) / 2) * 2; z < cameraZ + VIEW_AHEAD + 2; z += 2) {
      for (let x = Math.floor((cameraX - VIEW_SIDE - 3) / 2) * 2; x <= cameraX + VIEW_SIDE + 3; x += 2) {
        const roll = hash(g.seed ^ 619, x, z);
        const kind = roll % 10 < 4 ? 0 : roll % 10 === 4 ? 1 : -1;
        if (kind < 0) continue;
        const tx = x + (roll >>> 9 & 7) / 7;
        const tz = z + (roll >>> 12 & 7) / 7;
        if (Math.abs(pathX(tz) - tx) < 1.8) continue;
        const dz = tz - g.z, dx = Math.abs(tx - g.x);
        const near = clamp(1 - Math.max(0, dz - 3) / 2, 0, 1) * clamp(1 - Math.max(0, -1 - dz), 0, 1);
        const side = clamp((dx - 0.6) / 1.0, 0, 1);
        const alpha = 1 - near * (1 - side) * 0.75;
        out.push({ x: tx, z: tz, roll, kind, region: this.propRegion(tx, tz, (hash(roll, 7, 11) % 1000) / 1000), alpha, key: `${x},${z}` });
      }
    }
    return out;
  }

  private drawGround(cameraX: number, cameraZ: number) {
    const bl = this.blend, mixed = bl.colours();
    const mixing = this.mixedCells > 0 || bl.blending;
    // Path, water and fog interpolate continuously; turf tiles scatter-mix (see below).
    let [r, g, b] = mixed.turf;
    const [pr, pg, pb] = mixed.path;
    const [wr, wg, wb] = mixed.water;
    const [fr, fg, fb] = mixed.fog;
    const [mr, mg, mb] = mixed.turf;
    const data = this.ground.data;
    const seed = this.game.seed;
    const roads = new Map<number, number>();
    const ripple = Math.floor(this.clock * 3);
    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i];
      if (!ray) continue;
      const wx = ray.x + cameraX;
      const wz = ray.z + cameraZ;
      const z = Math.floor(wz * 6);
      let path = roads.get(z);
      if (path === undefined) { path = pathX(z / 6); roads.set(z, path); }
      const cx = Math.floor(wx * 6);
      const noise = hash(seed, cx, z);
      const patch = hash(seed, Math.floor(wx * 0.67), Math.floor(wz * 0.67));
      const edge = Math.abs(wx - path);
      const water = Math.abs(wx - path - 5.6) < 0.62;
      const shore = !water && Math.abs(wx - path - 5.6) < 0.74;
      const road = edge < 1.02 || (edge < 1.24 && noise % 6 < 2);
      const flower = !road && !water && ray.fog < 0.1 && noise % 97 < 2;
      // 16-bit style: quantize turf shading into a few bands plus checker dithering.
      const band = ((patch % 5) - 2) * 7 + (((cx + z) & 1) && noise % 3 === 0 ? 5 : 0);
      if (mixing) {
        // Scatter mix: clumps of ground (with dithered edges) belong to the old or new region by a
        // world-anchored noise threshold against the blend frozen for that cell when it arrived
        // (see freezeCells); each tile keeps a quarter of the blended colour so neighbours never clash.
        const ccx = Math.floor(wx * CELL), ccz = Math.floor(wz * CELL);
        const cell = this.cells.get(cellKey(ccx, ccz));
        if (cell && cell.a !== cell.b) {
          const t = ((hash(seed ^ 0x5bd1, ccx, ccz) % 1000) * 0.8 + (noise % 1000) * 0.2) / 1000;
          const src = BIOMES_TURF[t < cell.k ? cell.b : cell.a];
          r = src[0] + (mr - src[0]) * 0.25; g = src[1] + (mg - src[1]) * 0.25; b = src[2] + (mb - src[2]) * 0.25;
        } else if (cell) {
          const src = BIOMES_TURF[cell.b];
          r = src[0] + (mr - src[0]) * 0.25; g = src[1] + (mg - src[1]) * 0.25; b = src[2] + (mb - src[2]) * 0.25;
        } else { r = mr; g = mg; b = mb; }
      }
      const v = band + (noise % 7 - 3);
      let rr: number, gg: number, bb: number;
      if (water) {
        const glint = (hash(seed, cx, z + ripple) % 23) === 0 ? 50 : 0;
        rr = wr + v + glint; gg = wg + v + glint; bb = wb + v + glint;
      } else if (shore) { rr = pr + 20; gg = pg + 18; bb = pb + 10; }
      else if (road) { rr = pr + v; gg = pg + v; bb = pb + v; if (edge > 0.9) { rr -= 18; gg -= 18; bb -= 14; } }
      else if (flower) { const c = noise % 3; rr = [250, 255, 240][c]; gg = [230, 150, 240][c]; bb = [120, 190, 255][c]; }
      else { rr = r + v; gg = g + v; bb = b + v; }
      const s = ray.fog;
      const a = i * 4;
      data[a] = rr + (fr - rr) * s;
      data[a + 1] = gg + (fg - gg) * s;
      data[a + 2] = bb + (fb - bb) * s;
      data[a + 3] = 255;
    }
    this.buffer.getContext('2d')!.putImageData(this.ground, 0, 0);
  }
}
