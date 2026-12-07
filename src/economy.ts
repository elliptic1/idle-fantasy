import type { GearType } from './sprite-forge.js';
import { REGIONS, SPELLS, type Spell } from './content';

// ---------------------------------------------------------------------------
// Idle Fantasy economy (design/05-idle-first-16bit.md, design/01-core-loop-economy.md)
//  - Experience (XP) is the hero pool: tap to level heroes (stats, skills, spells).
//  - Gold is the item pool: tap to upgrade weapon / armor / trinket.
//  - Nothing is auto-spent. Found loot auto-equips if it is a higher tier.
//  - Offline: full rate 8 h, 60% for the next 16 h, 30% for the next 24 h, nothing
//    after 48 h away -> hard cap of 24.8 equivalent hours. Offline kills never pass a
//    region's boss gate, and hero/gear levels are capped by the unlocked region.
// ---------------------------------------------------------------------------

export const jobs = [
  { name: 'Warrior', weapon: 'sword', armor: 'armor', color: '#e0604a', perk: '+20% battle gold' },
  { name: 'Knight', weapon: 'spear', armor: 'shield', color: '#5f9de0', perk: 'Party attacks 10% faster' },
  { name: 'Rogue', weapon: 'dagger', armor: 'helmet', color: '#7cc65a', perk: 'Finds more chests and loot' },
  { name: 'Arcanist', weapon: 'staff', armor: 'armor', color: '#b07ef0', perk: '+15% experience' },
] as const;
export const heroNames = ['Mira', 'Alden', 'Tavi', 'Iona'];
export const slots = ['Weapon', 'Armor', 'Trinket'] as const;
export const SAVE_KEY = 'idle-fantasy.v2';
export const KILLS_FOR_BOSS = 24;
export const BOSS_TIME = 40;
export const FULL_HOURS = 8;
export const MAX_AWAY_HOURS = 48;
const TIER_FLOORS = [1, 5, 10, 25, 50, 100, 200, 500];

export interface Row { level: number; tier: number }
export interface Hero { job: number; level: number }
export interface Away {
  seconds: number; effective: number; xp: number; gold: number; kills: number;
  loot: { slot: number; tier: number }[]; region: number; capped: boolean;
}
export interface Game {
  version: 2;
  seed: number;
  xp: number; gold: number; xpTotal: number; goldTotal: number;
  distance: number; x: number; z: number;
  heroes: Hero[];
  gear: Row[];
  region: number;      // region the party is exploring
  unlocked: number;    // highest region unlocked
  kills: number[];     // kills per region (boss gate progress)
  totalKills: number;
  chests: number;
  muted: boolean; music: boolean; introSeen: boolean;
  stamp: number;
  pending: Away | null;
  /** IAP ledger: purchase tokens already granted (prevents double grants) and one-time ownership. */
  iap: { granted: string[]; owned: string[] };
}

export function newGame(now: number, seed = Math.floor(Math.random() * 2 ** 32)): Game {
  return {
    version: 2, seed, xp: 0, gold: 0, xpTotal: 0, goldTotal: 0, distance: 0, x: 0, z: 0,
    heroes: [0, 1, 2, 3].map(job => ({ job, level: 1 })),
    gear: Array.from({ length: 12 }, () => ({ level: 1, tier: 1 })),
    region: 0, unlocked: 0, kills: Array(REGIONS.length).fill(0), totalKills: 0, chests: 0,
    muted: false, music: true, introSeen: false, stamp: now, pending: null,
    iap: { granted: [], owned: [] },
  };
}

// ---- caps & gates ---------------------------------------------------------
export const levelCap = (g: Game) => 12 + 10 * g.unlocked;
export const gearCap = (g: Game) => 15 + 12 * g.unlocked;
export const tierCap = (region: number) => Math.min(8, 1 + Math.floor(region * 0.8));

// ---- heroes -----------------------------------------------------------------
export function levelCost(level: number) {
  return Math.ceil(8 * level ** 1.5 * 1.14 ** level);
}

export function count(g: Game, job: number) {
  return g.heroes.filter(h => h.job === job).length;
}

/** Diminishing perk for stacking the same job: 1, 1.5, 1.75, 1.875. */
export function perk(g: Game, job: number) {
  return 2 * (1 - 0.5 ** count(g, job));
}

export function spells(h: Hero): Spell[] {
  return SPELLS[h.job].filter(s => h.level >= s.level);
}

export function nextSpell(h: Hero): Spell | undefined {
  return SPELLS[h.job].find(s => h.level < s.level);
}

export function weaponMult(row: Row) {
  return (1 + 0.14 * (row.level - 1)) * 1.5 ** (row.tier - 1);
}

export function attack(g: Game, i: number) {
  const h = g.heroes[i];
  const base = [6, 5, 4.5, 5.5][h.job] + [2.4, 2.1, 2.0, 2.3][h.job] * (h.level - 1);
  return base * weaponMult(g.gear[i * 3]);
}

/** Seconds between a hero's actions. Armor speeds the hero up; Knights speed up the party. */
export function interval(g: Game, i: number) {
  const armor = g.gear[i * 3 + 1];
  const speed = (1 + 0.035 * (armor.level - 1)) * 1.25 ** (armor.tier - 1) * (1 + 0.1 * perk(g, 1));
  return Math.max(0.35, 1.1 / Math.min(speed, 3.2));
}

/** Trinket bonus to rewards for this hero (applied as a party average). */
export function luck(g: Game, i: number) {
  const t = g.gear[i * 3 + 2];
  return (0.03 * (t.level - 1)) * 1.3 ** (t.tier - 1) + 0.1 * (t.tier - 1);
}

export function rewardBonus(g: Game) {
  return 1 + g.heroes.reduce((sum, _, i) => sum + luck(g, i), 0) / 4;
}

/** Average damage multiplier from spells: every 4th action casts the best known spell. */
export function spellMult(h: Hero) {
  const best = spells(h).at(-1);
  return best ? 1 + (best.power - 1) / 4 : 1;
}

export function partyDps(g: Game) {
  return g.heroes.reduce((sum, h, i) => sum + attack(g, i) * spellMult(h) * 1.1 / interval(g, i), 0);
}

// ---- monsters & rewards -----------------------------------------------------
export const SIZE_HP = [0, 1, 2.6, 14];
export function monsterHp(region: number, size: number) {
  return Math.ceil(28 * 3.4 ** region * SIZE_HP[size]);
}
export function monsterXp(g: Game, region: number, size: number) {
  return Math.ceil(5 * 2.6 ** region * SIZE_HP[size] * (1 + 0.15 * perk(g, 3)) * rewardBonus(g));
}
export function monsterGold(g: Game, region: number, size: number) {
  return Math.ceil(3 * 2.5 ** region * SIZE_HP[size] * (1 + 0.2 * perk(g, 0)) * rewardBonus(g));
}

export const TRAVEL = 3.2;      // seconds of walking between encounters
export const BIG_CHANCE = 0.18;

/** Expected kill rate, XP/s and gold/s while exploring a region (used for offline). */
export function rates(g: Game, region = g.region) {
  const dps = partyDps(g);
  const avgSize = 1 + BIG_CHANCE * (SIZE_HP[2] - 1);
  const fight = monsterHp(region, 1) * avgSize / dps;
  const perKill = TRAVEL + fight + 0.6;
  const kps = 1 / perKill;
  return {
    kps,
    xp: kps * monsterXp(g, region, 1) * avgSize,
    gold: kps * monsterGold(g, region, 1) * avgSize * 1.25, // includes chest coin
  };
}

// ---- earning & spending ------------------------------------------------------
export function earnXp(g: Game, n: number) { g.xp += n; g.xpTotal += n; }
export function earnGold(g: Game, n: number) { g.gold += n; g.goldTotal += n; }

export function canLevel(g: Game, i: number) {
  const h = g.heroes[i];
  return !!h && h.level < levelCap(g) && g.xp >= levelCost(h.level);
}

export function levelUp(g: Game, i: number) {
  if (!canLevel(g, i)) return false;
  const h = g.heroes[i];
  g.xp -= levelCost(h.level);
  h.level++;
  return true;
}

/** Spend the XP pool, always buying the cheapest available level. Returns levels bought. */
export function levelAll(g: Game) {
  let bought = 0;
  for (;;) {
    let best = -1;
    g.heroes.forEach((h, i) => {
      if (canLevel(g, i) && (best < 0 || h.level < g.heroes[best].level)) best = i;
    });
    if (best < 0 || !levelUp(g, best)) return bought;
    bought++;
  }
}

export function upgradeCost(i: number, row: Row) {
  const base = [12, 9, 15][i % 3];
  return Math.ceil(base * row.level ** 1.25 * 1.15 ** row.level * 1.6 ** (row.tier - 1));
}

export function canUpgrade(g: Game, i: number) {
  const row = g.gear[i];
  return !!row && row.level < gearCap(g) && g.gold >= upgradeCost(i, row);
}

export function upgrade(g: Game, i: number) {
  if (!canUpgrade(g, i)) return false;
  g.gold -= upgradeCost(i, g.gear[i]);
  g.gear[i].level++;
  return true;
}

/** Relative power gain per gold of upgrading slot i (used by Upgrade best). */
export function upgradeValue(g: Game, i: number) {
  const before = partyDps(g) * rewardBonus(g);
  g.gear[i].level++;
  const after = partyDps(g) * rewardBonus(g);
  g.gear[i].level--;
  return (after / before - 1) / upgradeCost(i, g.gear[i]);
}

export function bestUpgrade(g: Game) {
  let best = -1;
  let value = -1;
  g.gear.forEach((_, i) => {
    if (!canUpgrade(g, i)) return;
    const v = upgradeValue(g, i);
    if (v > value) { value = v; best = i; }
  });
  return best;
}

/** Spend the gold pool on the best-value upgrades. Returns upgrades bought. */
export function upgradeBest(g: Game) {
  let bought = 0;
  for (let best = bestUpgrade(g); best >= 0 && upgrade(g, best); best = bestUpgrade(g)) bought++;
  return bought;
}

// ---- loot -------------------------------------------------------------------
export function gearType(g: Game, i: number): GearType {
  const job = jobs[g.heroes[Math.floor(i / 3)].job];
  if (i % 3 === 0) return job.weapon;
  if (i % 3 === 1) return job.armor;
  // Trinket: Warriors and Rogues wear a cloak (drawn on the hero), the others a ring.
  return job.name === 'Warrior' || job.name === 'Rogue' ? 'cloak' : 'ring';
}

export function gearLevel(row: Row) {
  return Math.max(1, row.level, TIER_FLOORS[row.tier - 1]);
}

/** Equip a dropped item if it is a higher tier; otherwise salvage it for gold. */
export function loot(g: Game, slot: number, tier: number) {
  const row = g.gear[slot];
  if (tier > row.tier) {
    row.tier = tier;
    return { equipped: true, gold: 0 };
  }
  const gold = Math.ceil(monsterGold(g, g.region, 1) * 4 * tier);
  earnGold(g, gold);
  return { equipped: false, gold };
}

export function lootTier(region: number, roll: number) {
  const cap = tierCap(region);
  return Math.max(1, cap - (roll % 3 === 0 ? 1 : 0) - (roll % 7 === 0 ? 1 : 0));
}

// ---- regions ----------------------------------------------------------------
export function bossReady(g: Game) {
  return g.region === g.unlocked && g.unlocked < REGIONS.length - 1 && g.kills[g.region] >= KILLS_FOR_BOSS;
}

/** One won battle: `count` monsters toward the lifetime total, one step toward the guardian gate. */
export function recordKill(g: Game, size: number, count = 1) {
  g.totalKills += Math.max(1, count);
  if (size < 3) g.kills[g.region] = Math.min(KILLS_FOR_BOSS, g.kills[g.region] + 1);
}

export function defeatBoss(g: Game) {
  if (g.region !== g.unlocked || g.unlocked >= REGIONS.length - 1) return false;
  g.unlocked++;
  g.region = g.unlocked;
  return true;
}

export function bossRetreat(g: Game) {
  g.kills[g.region] = Math.max(0, KILLS_FOR_BOSS - 6);
}

export function travel(g: Game, region: number) {
  if (region < 0 || region > g.unlocked) return false;
  g.region = region;
  return true;
}

// ---- offline ------------------------------------------------------------------
/** Real seconds away -> equivalent full-rate seconds (8h full, 60% to 24h, 30% to 48h, then 0). */
export function effectiveSeconds(seconds: number) {
  const h = Math.max(0, seconds) / 3600;
  const eq = Math.min(h, FULL_HOURS) + 0.6 * Math.max(0, Math.min(h, 24) - FULL_HOURS) + 0.3 * Math.max(0, Math.min(h, MAX_AWAY_HOURS) - 24);
  return eq * 3600;
}
export const MAX_EFFECTIVE_HOURS = effectiveSeconds(MAX_AWAY_HOURS * 3600) / 3600; // 24.8

/**
 * Rewards for `eff` seconds of full-rate idle play in the current region. Kills only fill the
 * current region's guardian gate (guardians need the party to be watched), and loot tiers are
 * capped by region, so no amount of idle time (offline or purchased) skips content.
 */
export function idleRewards(g: Game, eff: number) {
  const r = rates(g);
  const kills = Math.floor(eff * r.kps);
  g.kills[g.region] = Math.min(KILLS_FOR_BOSS, g.kills[g.region] + kills);
  g.totalKills += kills;
  const found: { slot: number; tier: number }[] = [];
  const finds = Math.min(3, Math.floor(eff / 5400));
  for (let k = 0; k < finds; k++) {
    const roll = (g.seed ^ Math.imul(g.totalKills + k, 2654435761)) >>> 0;
    found.push({ slot: roll % 12, tier: lootTier(g.region, roll >>> 4) });
  }
  return { xp: Math.floor(eff * r.xp), gold: Math.floor(eff * r.gold), kills, loot: found };
}

// ---- purchases ----------------------------------------------------------------------
export interface PurchaseGrant { xp: number; gold: number; kills: number; loot: { slot: number; tier: number; equipped: boolean; gold: number }[] }

/**
 * Apply a paid grant (hours of the current-region idle rate). XP and gold go into the pools;
 * nothing is spent. A time skip is extra idle progress through idleRewards(), so it obeys the
 * same region gates and loot-tier caps as offline time. Not subject to the offline taper.
 */
export function applyGrant(g: Game, grant: { xpHours?: number; goldHours?: number; skipHours?: number }): PurchaseGrant {
  const r = rates(g);
  const out: PurchaseGrant = { xp: 0, gold: 0, kills: 0, loot: [] };
  out.xp += Math.floor((grant.xpHours ?? 0) * 3600 * r.xp);
  out.gold += Math.floor((grant.goldHours ?? 0) * 3600 * r.gold);
  if (grant.skipHours) {
    const s = idleRewards(g, grant.skipHours * 3600);
    out.xp += s.xp;
    out.gold += s.gold;
    out.kills = s.kills;
    const tier = Math.max(1, tierCap(g.region) - 1);
    const slot = g.gear.findIndex(row => row.tier < tier);
    if (slot >= 0) out.loot.push({ slot, tier, ...loot(g, slot, tier) });
  }
  earnXp(g, out.xp);
  earnGold(g, out.gold);
  return out;
}

/** Record a purchase token as granted. Returns false if it was already granted. */
export function markGranted(g: Game, token: string) {
  if (g.iap.granted.includes(token)) return false;
  g.iap.granted.push(token);

  return true;
}

export function settleAbsence(g: Game, now: number) {
  const elapsed = (now - g.stamp) / 1000;
  g.stamp = Math.max(g.stamp, now);
  if (elapsed < 90) return;
  const prior = g.pending;
  const totalAway = (prior?.seconds ?? 0) + elapsed;
  // Effective time is computed on the whole absence so repeated short peeks can't reset the taper.
  const eff = effectiveSeconds(totalAway) - (prior?.effective ?? 0);
  if (eff <= 0) {
    if (prior) { prior.seconds = totalAway; prior.capped = true; }
    return;
  }
  const { xp, gold, kills, loot: found } = idleRewards(g, eff);
  if (xp < 1 && !prior) return;
  const lootFound = [...(prior?.loot ?? []), ...found];
  g.pending = {
    seconds: totalAway, effective: (prior?.effective ?? 0) + eff,
    xp: (prior?.xp ?? 0) + xp, gold: (prior?.gold ?? 0) + gold, kills: (prior?.kills ?? 0) + kills,
    loot: lootFound, region: g.region, capped: totalAway >= MAX_AWAY_HOURS * 3600,
  };
}

/** Add the away rewards to the pools (nothing is spent) and equip any upgrades found. */
export function collect(g: Game) {
  const p = g.pending;
  if (!p) return null;
  earnXp(g, p.xp);
  earnGold(g, p.gold);
  const results = p.loot.map(l => ({ ...l, ...loot(g, l.slot, l.tier) }));
  g.pending = null;
  return results;
}

// ---- save -----------------------------------------------------------------------
export function readSave(raw: string | null, now: number): Game {
  if (!raw) return newGame(now);
  try {
    const g = JSON.parse(raw) as Game;
    if (g && typeof g === 'object' && !g.iap) g.iap = { granted: [], owned: [] };
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER;
    const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
    const ok = g && g.version === 2 &&
      [g.xp, g.gold, g.xpTotal, g.goldTotal, g.distance, g.stamp].every(v => num(v) && v >= 0) &&
      num(g.x) && num(g.z) && int(g.seed, 0, 2 ** 32 - 1) &&
      int(g.unlocked, 0, REGIONS.length - 1) && int(g.region, 0, g.unlocked) &&
      Array.isArray(g.kills) && g.kills.length === REGIONS.length && g.kills.every(k => int(k, 0, KILLS_FOR_BOSS)) &&
      int(g.totalKills, 0, Number.MAX_SAFE_INTEGER) && int(g.chests, 0, Number.MAX_SAFE_INTEGER) &&
      Array.isArray(g.heroes) && g.heroes.length === 4 && g.heroes.every(h => int(h.job, 0, 3) && int(h.level, 1, 1000)) &&
      Array.isArray(g.gear) && g.gear.length === 12 && g.gear.every(r => int(r.level, 1, 1000) && int(r.tier, 1, 8)) &&
      Array.isArray(g.iap.granted) && g.iap.granted.every(t => typeof t === 'string') &&
      Array.isArray(g.iap.owned) && g.iap.owned.every(t => typeof t === 'string') &&
      typeof g.muted === 'boolean' && typeof g.music === 'boolean' && typeof g.introSeen === 'boolean' &&
      (g.pending === null || (typeof g.pending === 'object' && num(g.pending.xp) && num(g.pending.gold) && num(g.pending.seconds) && Array.isArray(g.pending.loot)));
    if (!ok) return newGame(now);
    settleAbsence(g, now);
    return g;
  } catch {
    return newGame(now);
  }
}

// ---- formatting -----------------------------------------------------------------
const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
/**
 * Short, fixed-width numbers for the HUD, buttons and floats: up to 9,999 in full,
 * then three significant digits with a suffix (12.3K, 456K, 4.56M, 1.2B, 7T, 3.1Qa...).
 * Always rounds down so a price never looks affordable when it is not.
 */
export function format(n: number) {
  if (Number.isNaN(n)) return '0';
  const sign = n < 0 ? '-' : '';
  n = Math.abs(n);
  if (n < 10_000) return sign + Math.floor(n).toLocaleString('en-US');
  if (!Number.isFinite(n)) return sign + '∞';
  let e = Math.floor(Math.log10(n) / 3);
  if (e >= SUFFIXES.length) return sign + n.toExponential(2).replace('+', '');
  let v = n / 1000 ** e;
  if (v >= 1000 && e + 1 < SUFFIXES.length) { e++; v /= 1000; }
  if (v < 1) { e--; v *= 1000; }
  const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
  const f = 10 ** digits;
  let text = (Math.floor(v * f * (1 + 1e-12)) / f).toFixed(digits);
  if (digits) text = text.replace(/\.?0+$/, '');
  return sign + text + SUFFIXES[e];
}

export function duration(seconds: number) {
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}
