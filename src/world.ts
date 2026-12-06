import { avatar, box, chest, ink, item, monster, tree } from './art';
import { bounty, earn, gearLevel, income, perk, region, type Game } from './economy';

const W = 180;
const H = 320;
const R = 36;
const ALT = 3.7;
const F = 152;
const PITCH = 0.81;
const CENTER_Y = 202;
const SIN = Math.sin(PITCH);
const COS = Math.cos(PITCH);
const PARTY_Z = 2.9;
const SPEED = 2.25;
const terrain = [
  { turf: [93, 130, 78], sky: ['#485c85', '#d7aca6', '#f8cc9e'], ridge: ['#8a8296', '#597481'] },
  { turf: [59, 99, 73], sky: ['#3b5a6c', '#95aba0', '#ead6a6'], ridge: ['#788a83', '#4f746e'] },
  { turf: [183, 125, 76], sky: ['#675375', '#eea583', '#ffe5a5'], ridge: ['#b28081', '#a76f71'] },
  { turf: [73, 104, 100], sky: ['#40365f', '#8c83a1', '#d9acc0'], ridge: ['#706783', '#535d77'] },
  { turf: [158, 185, 187], sky: ['#4e6189', '#a3bed0', '#f0dfc6'], ridge: ['#8695af', '#728ca5'] },
  { turf: [120, 91, 103], sky: ['#4f4166', '#aa7790', '#ffc099'], ridge: ['#856281', '#6e526f'] },
];
const names = ['Thornling', 'Brambleback', 'Dune Snapper', 'Fen Glimmer', 'Rimehorn', 'Ash Golem'];
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
type Context = CanvasRenderingContext2D;

export function hash(seed: number, x: number, z: number) {
  let value = (seed ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d)) >>> 0;
  value = Math.imul(value ^ value >>> 16, 0x7feb352d);
  value = Math.imul(value ^ value >>> 15, 0x846ca68b);
  return (value ^ value >>> 16) >>> 0;
}

// At this fixed resolution the ray-sphere intersection is invariant. Bake its inverse
// mapping once, then sample the infinite plane using the unwrapped arc coordinates.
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
  return { x: R * Math.atan(t * dx / y), z: R * Math.atan(t * dz / y), fog: clamp((t - 8) / 13, 0, 1) * 0.65 };
});

function project(side: number, fwd: number) {
  const x = Math.tan(side / R);
  const z = Math.tan(fwd / R);
  const y = R / Math.hypot(x, 1, z);
  const v = y - R - ALT;
  const depth = y * z * COS - v * SIN;
  if (depth <= 1 || z < 0 || (R + ALT) * y < R * R) return null;
  const sx = Math.round(W / 2 + F * x * y / depth);
  if (sx < -34 || sx >= W + 34) return null;
  const sy = Math.round(CENTER_Y - F * (v * COS + y * z * SIN) / depth);
  return { x: sx, y: sy, depth, scale: clamp(Math.round(6 / depth * 4) / 4, 0.25, 1.5) };
}

function pathX(z: number) {
  return Math.sin(z * 0.045) * 1.45 + Math.sin(z * 0.011) * 1.8;
}

function drawSky(ctx: Context, biome: number, shift: number) {
  const t = terrain[biome];
  const grad = ctx.createLinearGradient(0, 0, 0, 157);
  t.sky.forEach((color, i) => grad.addColorStop(i / 2, color));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const sun = 126;
  const rise = 86;
  for (let i = -15; i <= 15; i++) {
    const radius = Math.floor(Math.sqrt(225 - i * i));
    box(ctx, i < 8 ? '#ffdeaa' : '#f5be91', sun - radius, rise + i, radius * 2 + 1, 1);
  }
  for (const [x, y, width] of [[16, 90, 44], [111, 112, 49], [65, 73, 28], [139, 61, 24], [-6, 119, 48]]) {
    const moved = x - shift % 13;
    box(ctx, '#ead0be', moved, y, width, 2);
    box(ctx, '#f7dbbf', moved + 7, y - 3, width - 14, 3);
    box(ctx, '#d5b6b8', moved + 3, y + 2, width - 11, 1);
  }
  for (let layer = 0; layer < 2; layer++) {
    for (let x = 0; x < W; x += 2) {
      const n = x + layer * 18 + shift * (layer + 1) * 0.17;
      const y = (layer ? 133 : 122) + Math.sin(n * 0.05) * 7 - Math.abs(Math.sin(n * 0.11)) * 6;
      box(ctx, t.ridge[layer], x, y, 2, 45);
    }
  }
}

interface Target { x: number; z: number; big: boolean }
interface Battle { time: number; hit: number; elapsed: number; hp: number; big: boolean; next: number; damage: number }
interface Notice { title: string; detail: string; gear?: number }
interface Signals {
  toast: (notice: Notice) => void;
  sound: (type: 'hit' | 'magic' | 'coin') => void;
  save: () => void;
}

export class World {
  readonly ctx: Context;
  private readonly ground: ImageData;
  private readonly buffer: HTMLCanvasElement;
  private readonly sky: HTMLCanvasElement;
  private skyBiome = -1;
  private skyShift = NaN;
  private clock = 0;
  private velocity = 0;
  private nextEnemy = 0;
  private nextChest = 9;
  private enemy: Target | null = null;
  private treasure: Target | null = null;
  private battle: Battle | null = null;
  private coinFlash = 0;
  private rateAccumulator = 0;
  private biome = 0;

  constructor(canvas: HTMLCanvasElement, readonly game: Game, private readonly signals: Signals) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;
    this.ground = this.ctx.createImageData(W, H);
    this.buffer = document.createElement('canvas');
    this.sky = document.createElement('canvas');
    this.buffer.width = this.sky.width = W;
    this.buffer.height = this.sky.height = H;
  }

  get status() {
    if (this.battle) return { label: names[this.biome], battle: true };
    if (this.treasure) {
      const dx = this.treasure.x - this.game.x;
      return { label: dx < -0.65 ? 'Chest  ←' : dx > 0.65 ? 'Chest  →' : 'Chest ahead', battle: false };
    }
    return { label: '', battle: false };
  }

  get area() {
    return this.biome;
  }

  update(dt: number, steer: number) {
    const g = this.game;
    this.clock += dt;
    this.coinFlash = Math.max(0, this.coinFlash - dt);
    this.rateAccumulator += dt;
    if (this.rateAccumulator >= 0.2) {
      earn(g, income(g) * this.rateAccumulator);
      this.rateAccumulator = 0;
    }
    this.biome = (((Math.floor(g.z / 260) + region(g)) % terrain.length) + terrain.length) % terrain.length;
    this.velocity += (steer * 2.8 - this.velocity) * Math.min(1, dt * 9);
    const speed = this.battle ? SPEED * 0.23 : SPEED;
    g.x += this.velocity * dt * (this.battle ? 0.45 : 1);
    g.z += speed * dt;
    g.distance += speed * dt * 4;

    if (this.battle) {
      const b = this.battle;
      b.elapsed += dt;
      if (b.hit < b.next && b.elapsed >= 0.32 + b.hit * b.time / b.next) {
        b.hit++;
        const weapon = g.gear[((b.hit - 1) % 4) * 3];
        b.damage = Math.round(b.hp / b.next) + Math.floor(Math.log2(1 + weapon.level) * 2);
        this.signals.sound(g.jobs[(b.hit - 1) % 4] === 3 ? 'magic' : 'hit');
      }
      if (b.elapsed >= b.time + 0.3) {
        const coins = Math.ceil(bounty(g) * (b.big ? 17 : 8));
        earn(g, coins);
        g.battles++;
        this.coinFlash = 1.1;
        this.battle = null;
        this.nextEnemy = this.clock + (b.big ? 8 : 3);
        this.signals.toast({ title: `+${coins.toLocaleString('en-US')} coins`, detail: `${names[this.biome]} defeated` });
        this.signals.sound('coin');
        this.signals.save();
      }
    } else {
      if (!this.enemy && this.clock >= this.nextEnemy) {
        const roll = hash(g.seed, g.battles, Math.floor(g.z / 8));
        this.enemy = { x: g.x, z: g.z + (g.battles === 0 ? 10 : 9), big: g.battles > 1 && roll % 4 === 0 };
      }
      if (this.enemy && g.z + 0.9 >= this.enemy.z) {
        if (Math.abs(g.x - this.enemy.x) < 1.45) {
          const big = this.enemy.big;
          this.battle = { time: (big ? 4.6 : 2.95) / (1 + 0.22 * perk(g, 1)), hit: 0, elapsed: 0, hp: big ? 160 : 56, big, next: big ? 8 : 4, damage: 0 };
        } else {
          this.nextEnemy = this.clock + 0.7;
        }
        this.enemy = null;
      }
    }

    if (!this.treasure && this.clock >= this.nextChest) {
      const direction = g.chests === 0 ? 1 : hash(g.seed, g.chests, Math.floor(g.z)) % 2 ? -1 : 1;
      this.treasure = { x: g.x + direction * 1.9, z: g.z + 10, big: false };
    }
    if (this.treasure && g.z + 0.4 >= this.treasure.z) {
      const aligned = Math.abs(g.x - this.treasure.x) <= 0.94;
      if (aligned) this.openChest();
      this.treasure = null;
      this.nextChest = this.clock + (g.chests ? 108 / (1 + 0.3 * perk(g, 2)) : 17);
    }
  }

  private openChest() {
    const g = this.game;
    const first = g.chests === 0;
    const roll = hash(g.seed, g.chests, Math.floor(g.z / 6));
    const tier = Math.min(8, Math.max(2, region(g) + 1));
    const eligible = g.gear.map((row, i) => row.tier < tier ? i : -1).filter(i => i >= 0);
    g.chests++;
    if (eligible.length && (first || roll % 4 === 0)) {
      const i = first ? 0 : eligible[roll % eligible.length];
      g.gear[i].tier = tier;
      g.gear[i].level = Math.max(1, g.gear[i].level);
      this.signals.toast({ title: 'Gear found!', detail: 'New forge tier · gear income doubled', gear: i });
    } else {
      const reward = Math.ceil(90 * (bounty(g) + income(g)));
      earn(g, reward);
      this.signals.toast({ title: 'Treasure cache', detail: `+${reward.toLocaleString('en-US')} coins` });
    }
    this.signals.sound('coin');
    this.signals.save();
  }

  draw() {
    const g = this.game;
    const ctx = this.ctx;
    const cameraZ = g.z - PARTY_Z;
    const cameraX = g.x;
    const b = this.biome;
    const shift = Math.floor(cameraX);
    if (b !== this.skyBiome || shift !== this.skyShift) {
      drawSky(this.sky.getContext('2d')!, b, shift);
      this.skyBiome = b;
      this.skyShift = shift;
    }
    ctx.drawImage(this.sky, 0, 0);
    this.drawGround(cameraX, cameraZ);
    ctx.drawImage(this.buffer, 0, 0);

    const objects: { depth: number; draw: () => void }[] = [];
    const at = (x: number, z: number, render: (scale: number) => void) => {
      const p = project(x - cameraX, z - cameraZ);
      if (!p) return;
      objects.push({ depth: p.depth, draw: () => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(p.scale, p.scale);
        render(p.scale);
        ctx.restore();
      } });
    };

    for (let z = Math.floor(cameraZ / 2) * 2; z < cameraZ + 22; z += 2) {
      for (let x = Math.floor(cameraX / 2) * 2 - 10; x <= cameraX + 11; x += 2) {
        const roll = hash(g.seed ^ 619, x, z);
        const tx = x + (roll >>> 9 & 7) / 7;
        const tz = z + (roll >>> 12 & 7) / 7;
        if (Math.abs(pathX(tz) - tx) < 1.8 || Math.abs(tx - g.x) < 1.5) continue;
        if (roll % 10 < 4) {
          at(tx, tz, () => {
            box(ctx, '#374f52', -7, -1, 14, 2);
            tree(ctx, 0, 0, 0.75 + (roll >>> 16 & 3) / 10, b, roll);
          });
        } else if (roll % 10 === 4) {
          at(tx, tz, () => {
            box(ctx, '#536052', -3, -3, 7, 3);
            box(ctx, '#a5a488', -2, -4, 4, 2);
          });
        }
      }
    }

    if (this.enemy) {
      at(this.enemy.x, this.enemy.z, () => monster(ctx, b, this.clock, false));
      if (this.enemy.big) at(this.enemy.x + 0.55, this.enemy.z + 0.2, () => monster(ctx, b, this.clock, false));
    }
    if (this.treasure) {
      at(this.treasure.x, this.treasure.z, () => {
        chest(ctx);
        const height = 22 + Math.floor(Math.sin(this.clock * 6) * 3);
        box(ctx, '#ffeb9f', -1, -height - 3, 2, 7);
        box(ctx, '#fff6c2', -3, -height - 1, 6, 2);
      });
    }

    const battle = this.battle;
    const since = battle && battle.hit ? battle.elapsed - (0.32 + (battle.hit - 1) * battle.time / battle.next) : 10;
    if (battle) {
      const fightX = g.x + 0.06;
      const fightZ = g.z + 1.24;
      at(fightX, fightZ, () => {
        box(ctx, '#2f424a', -13, 0, 26, 3);
        monster(ctx, b, this.clock, since < 0.09);
        box(ctx, ink, -15, -32, 30, 4);
        const hp = Math.ceil(28 * (1 - battle.hit / battle.next));
        box(ctx, '#9b455c', -14, -31, 28, 2);
        if (hp) box(ctx, '#b6d375', -14, -31, hp, 2);
        if (since < 0.55) {
          const spell = g.jobs[(battle.hit - 1) % 4] === 3;
          const t = since * 14;
          ctx.globalAlpha = 1 - since * 1.5;
          box(ctx, spell ? '#bdaeef' : '#ffde92', -17 - t, -16 - t, 5, 2);
          box(ctx, spell ? '#e3c8ff' : '#fff1b8', 12 + t, -10 - t, 3, 4);
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.strokeStyle = ink;
          ctx.lineWidth = 2;
          ctx.strokeText(String(battle.damage), 6, -38 - t);
          ctx.fillStyle = spell ? '#ead1ff' : '#fff1af';
          ctx.fillText(String(battle.damage), 6, -38 - t);
        }
      });
    }

    for (let i = 0; i < 4; i++) {
      const lunge = battle && (battle.hit - 1) % 4 === i ? Math.max(0, 1 - since * 4.4) : 0;
      at(g.x + (i - 1.5) * 0.55, g.z - (i % 2) * 0.17 + lunge * 0.7, () => {
        box(ctx, '#405747', -7, -1, 14, 3);
        const lift = battle ? lunge * 2 : Math.floor((this.clock * 8 + i * 0.5) % 2);
        ctx.translate(0, -lift);
        avatar(ctx, g.jobs[i], this.clock + i / 11, item(g, i * 3, g.gear[i * 3], false), lunge);
      });
    }

    objects.sort((a, b) => b.depth - a.depth).forEach(object => object.draw());
    if (this.coinFlash > 0) {
      for (let i = 0; i < 7; i++) {
        const t = 1.1 - this.coinFlash;
        const x = 90 + (i - 3) * (3 + 8 * t);
        const y = 213 - Math.sin(Math.min(1, t) * Math.PI) * (22 + i * 2) - t * 12;
        box(ctx, '#8c563b', x, y, 4, 5);
        box(ctx, '#f9cd74', x, y, 3, 4);
      }
    }
  }

  private drawGround(cameraX: number, cameraZ: number) {
    const [r, g, b] = terrain[this.biome].turf;
    const data = this.ground.data;
    const seed = this.game.seed;
    const roads = new Map<number, number>();
    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i];
      if (!ray) continue;
      const wx = ray.x + cameraX;
      const wz = ray.z + cameraZ;
      const z = Math.floor(wz * 6);
      let path = roads.get(z);
      if (path === undefined) {
        path = pathX(z / 6);
        roads.set(z, path);
      }
      const noise = hash(seed, Math.floor(wx * 6), z);
      const patch = hash(seed, Math.floor(wx * 0.67), Math.floor(wz * 0.67));
      const edge = Math.abs(wx - path);
      const water = Math.abs(wx - path - 5.6) < 0.62;
      const road = edge < 1.02 || edge < 1.24 && noise % 6 < 2;
      const flower = !road && !water && ray.fog < 0.1 && noise % 115 < 2;
      const v = (patch % 19 - 9) + (noise % 13 - 6);
      const shade = ray.fog;
      const a = i * 4;
      const rr = water ? 70 + v : road ? 166 + v : flower ? 221 : r + v;
      const gg = water ? 124 + v : road ? 142 + v : flower ? 181 : g + v;
      const bb = water ? 126 + v : road ? 96 + v : flower ? 113 : b + v;
      data[a] = rr + (137 - rr) * shade;
      data[a + 1] = gg + (154 - gg) * shade;
      data[a + 2] = bb + (126 - bb) * shade;
      data[a + 3] = 255;
    }
    this.buffer.getContext('2d')!.putImageData(this.ground, 0, 0);
  }
}
