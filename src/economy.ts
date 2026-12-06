import type { GearType } from './sprite-forge.js';

export const jobs = [
  { name: 'Warrior', weapon: 'sword', color: '#e67a5f', perk: '25% more battle coins' },
  { name: 'Knight', weapon: 'spear', color: '#76afd9', perk: 'Faster battles' },
  { name: 'Rogue', weapon: 'dagger', color: '#a8cd70', perk: 'Finds chests more often' },
  { name: 'Arcanist', weapon: 'staff', color: '#be93ec', perk: '60% of gear income at camp' },
] as const;
export const heroes = ['Mira', 'Alden', 'Tavi', 'Iona'];
export const slots = ['Weapon', 'Armor', 'Trinket'];
export const biomes = ['Sunpetal Downs', 'Briarwood', 'Amber Dunes', 'Moonfen', 'Rimecrest', 'Ember Ruins'];
export const MAX_LEVEL = 500;
export const SAVE_KEY = 'idle-fantasy.v1';
const bases = [10, 40, 160];
const outputs = [0.02, 0.05, 0.12];

export interface Row { level: number; tier: number }
export interface Award { seconds: number; coins: number }
export interface Game {
  version: 1;
  seed: number;
  coins: number;
  total: number;
  distance: number;
  x: number;
  z: number;
  chests: number;
  battles: number;
  jobs: number[];
  gear: Row[];
  muted: boolean;
  stamp: number;
  pending: Award | null;
}

export function newGame(now: number, seed = Math.floor(Math.random() * 2 ** 32)): Game {
  return {
    version: 1, seed, coins: 24, total: 0, distance: 0, x: 0, z: 0, chests: 0, battles: 0,
    jobs: [0, 1, 2, 3],
    gear: Array.from({ length: 12 }, (_, i) => ({ level: i === 0 ? 1 : 0, tier: 1 })),
    muted: false, stamp: now, pending: null,
  };
}

export function region(g: Game) {
  return g.total < 10_000 ? 0 : Math.min(12, Math.floor(Math.log(g.total / 10_000) / Math.log(40)) + 1);
}

export function regionProgress(g: Game) {
  const index = region(g);
  const start = index ? 10_000 * 40 ** (index - 1) : 0;
  const end = 10_000 * 40 ** index;
  return index === 12 ? 1 : Math.max(0, (g.total - start) / (end - start));
}

export function cost(i: number, level: number) {
  return Math.ceil(bases[i % 3] * 3 ** Math.floor(i / 3) * 1.12 ** level);
}

export function output(i: number, row: Row) {
  return outputs[i % 3] * 2 ** Math.floor(i / 3) * row.level * 1.5 ** Math.floor(row.level / 25) * 2 ** (row.tier - 1);
}

export function income(g: Game) {
  return g.gear.reduce((sum, row, i) => sum + output(i, row), 0);
}

export function perk(g: Game, job: number) {
  return 2 * (1 - 0.5 ** g.jobs.filter(value => value === job).length);
}

export function bounty(g: Game) {
  return 4 ** region(g) * (1 + 0.25 * perk(g, 0));
}

export function earn(g: Game, coins: number) {
  g.coins += coins;
  g.total += coins;
}

export function buy(g: Game, i: number) {
  const row = g.gear[i];
  if (!row || row.level >= MAX_LEVEL) return false;
  const price = cost(i, row.level);
  if (g.coins < price) return false;
  g.coins -= price;
  row.level++;
  return true;
}

export function gearType(g: Game, i: number): GearType {
  if (i % 3 === 0) return jobs[g.jobs[Math.floor(i / 3)]].weapon;
  if (i % 3 === 2) return 'ring';
  return (['armor', 'shield', 'helmet', 'armor'] as const)[g.jobs[Math.floor(i / 3)]];
}

export function gearLevel(row: Row) {
  return Math.max(1, row.level, [1, 5, 10, 25, 50, 100, 200, 500][row.tier - 1]);
}

export function settleAbsence(g: Game, now: number) {
  const elapsed = (now - g.stamp) / 1000;
  g.stamp = Math.max(g.stamp, now);
  if (elapsed < 120) return;
  const seconds = Math.min(elapsed, (2 + Math.min(6, region(g))) * 3600);
  const coins = Math.floor(seconds * income(g) * (0.5 + 0.1 * perk(g, 3)));
  if (coins < 1) return;
  const previous = g.pending ?? { seconds: 0, coins: 0 };
  g.pending = { coins: previous.coins + coins, seconds: previous.seconds + seconds };
}

export function collect(g: Game) {
  if (!g.pending) return false;
  earn(g, g.pending.coins);
  g.pending = null;
  return true;
}

export function readSave(raw: string | null, now: number): Game {
  if (!raw) return newGame(now);
  try {
    const g: Game = JSON.parse(raw);
    const number = (value: number) => Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER;
    const integer = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
    if (g.version !== 1 || ![g.x, g.z, g.total, g.coins, g.distance, g.stamp].every(number) ||
        ![g.total, g.coins, g.distance, g.stamp].every(n => n >= 0) ||
        !integer(g.seed, 0, 2 ** 32 - 1) || !integer(g.chests, 0, Number.MAX_SAFE_INTEGER) ||
        !integer(g.battles, 0, Number.MAX_SAFE_INTEGER) || typeof g.muted !== 'boolean' ||
        g.jobs.length !== 4 || !g.jobs.every(j => integer(j, 0, 3)) ||
        g.gear.length !== 12 || !g.gear.every(row => integer(row.level, 0, MAX_LEVEL) && integer(row.tier, 1, 8)) ||
        (g.pending !== null && (!number(g.pending.seconds) || !number(g.pending.coins) || g.pending.seconds < 0 || g.pending.coins < 1))) {
      return newGame(now);
    }
    settleAbsence(g, now);
    return g;
  } catch {
    return newGame(now);
  }
}

export function format(n: number) {
  const scales = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M']] as const;
  for (const [divisor, suffix] of scales) {
    if (n >= divisor) return (n / divisor).toPrecision(3).replace(/\.0+$/, '') + suffix;
  }
  return Math.floor(n).toLocaleString('en-US');
}

export function rate(n: number) {
  return n < 10 ? n.toFixed(2).replace(/0$/, '') : format(n);
}
