// Round-based battles with real enemy turns: who acts when, and the INTERIM damage numbers.
//
// NOTE FOR THE BIG-WORLD LEAD (design §4.5, stage g): the enemy-damage, hero-HP, regen and
// wipe numbers in this file are a stand-in so Todd can see monsters fight back and wipes
// happen on fix-gold-hud today. They are deliberately isolated here. When §4.5's party HP /
// toughness math lands, replace foeHit(), heroMaxHp(), regen() and the wipe constants with
// it and keep the round scheduler (turnOrder, roundSim, battleHp) plus world.ts's
// per-action loop and party.ts's presentation hooks (queueTurn / queueFoeTurn).
// Offline and timeskip math (economy.rates / idleRewards) is untouched and stays fast.
//
// How a battle runs (world.ts fight()): every round, all living actors (four heroes and the
// 1-6 foes of the encounter, see foe-group.ts) act once, fastest first. world.ts resolves one action, hands it to party.ts, and waits
// for the animation (~0.8 s at 1x) before resolving the next, with a short pause between
// rounds. One round stands for ROUND_SIM seconds of the old continuous fight, so a hero's
// per-action damage is its old DPS share over that time and the economy's balance holds.
import { attack, BOSS_TIME, combatLevel, eff, homeHp, normalPain, fightRounds, livePain, interval, monsterHp, monsterXp, partyDps, perk, XP_MINUTES, xpGap, xpMinutes, type Game } from './economy';
import { ARMOR_CLASS_DAMAGE, jobOf } from './jobs/data';

/** Nominal sim seconds per round (used for the no-one-shot HP floor). */
export const ROUND_SIM = 1.15;
/** Reference normal-fight length (sim seconds), for foeHit's strain (the standalone jobs path). */
const BASE_FIGHT = 3.47;
/** Guardians: the old 40 s limit becomes this many rounds (each round = BOSS_TIME / BOSS_ROUNDS sim seconds). */
export const BOSS_ROUNDS = 10;
/**
 * HP floor in rounds of the party's damage (normal, great, guardian). A normal foe may fall in one
 * round (all four heroes act) when the party outclasses it: the old 2-round floor inflated weak
 * foes' HP without their attack (Todd's "immune, but 4-5 rounds each" dungeon bug).
 */
const MIN_ROUNDS = [0, 1, 2, 3];
/**
 * A guardian's / boss's HP in normal foes of its level (most of the boss factor): with its longer
 * rounds (BOSS_TIME / BOSS_ROUNDS) a boss lasts ~3.6x a normal foe, ~8 of its 10 rounds at even.
 */
export const BOSS_HP = 8;

/** Foe HP for a new battle: the economy's monsterHp (bosses BOSS_HP), with the small floor above. */
export function battleHp(g: Game, region: number, size: number) {
  const base = size === 3 ? Math.ceil(28 * 3.4 ** eff(region) * BOSS_HP) : monsterHp(region, size);
  const sim = size === 3 ? BOSS_TIME / BOSS_ROUNDS : ROUND_SIM;
  const floor = MIN_ROUNDS[size] ? Math.ceil(MIN_ROUNDS[size] * partyDps(g) * sim) : 0;
  return Math.max(base, floor);
}

/**
 * Sim seconds one round of this battle stands for. Guardians: BOSS_TIME / BOSS_ROUNDS, so
 * the old 40 s damage check is unchanged. Others: the old continuous fight length (hp / dps)
 * spread over ~3 rounds at par, growing with its square root (a great foe or a party
 * behind its region takes longer).
 */
export function roundSim(g: Game, hp: number, boss: boolean, bossTime: number, members = 1) {
  if (boss) return bossTime / BOSS_ROUNDS;
  const fight = hp / partyDps(g);
  // economy.fightRounds: 2.5 rounds at an even match. A group fight runs a few more rounds (each
  // foe needs its own finishing blows), not n times as many.
  const rounds = fightRounds(fight) * (1 + GROUP_ROUNDS * (members - 1));
  return fight / rounds;
}

// ---- enemy groups (INTERIM numbers, like the rest of this file) ------------------------------
// A group of n monsters is worth n^0.65 single monsters: every member has n^-0.35 of its usual
// HP, XP and gold, so reward per HP (and the economy's balance) is unchanged while the group's
// total grows sub-linearly. Each member also hits a little softer (n^-0.55), so a full round of
// six foes deals ~2.2x one foe's damage, and that falls off as heroes knock members out.
/** Extra rounds per extra group member. */
const GROUP_ROUNDS = 0.08;
/** Per-member share of HP, XP and gold in a group of n. */
export const groupShare = (n: number) => n <= 1 ? 1 : n ** -0.35;
/** Per-member multiplier on foe hits in a group of n. */
export const groupHitScale = (n: number) => n <= 1 ? 1 : n ** -0.55;
/** A guardian's escort: each takes this share of the guardian's HP budget (the total, and so the 10-round check, is unchanged). */
export const ADD_SHARE = 0.07;
/** Escorts hit softer than ordinary monsters and are worth a fraction of one. */
export const ADD_HIT = 0.6, ADD_REWARD = 0.5;

/** Max HP of each member (sizes[0] leads; size 3 = a guardian with size-1 escorts). */
export function groupHp(g: Game, region: number, sizes: readonly number[]): number[] {
  const n = sizes.length;
  if (n <= 1) return [battleHp(g, region, sizes[0] ?? 1)];
  if (sizes[0] === 3) {
    const total = battleHp(g, region, 3), add = Math.max(1, Math.ceil(total * ADD_SHARE));
    return sizes.map((_, j) => j === 0 ? total - add * (n - 1) : add);
  }
  const share = groupShare(n);
  const base = sizes.map(s => monsterHp(region, s) * share);
  const sum = base.reduce((a, b) => a + b, 0);
  // No one-shots: the group's total is at least the single-foe floor times n^0.65.
  const big = Math.max(...sizes);
  const floor = MIN_ROUNDS[big] ? MIN_ROUNDS[big] * partyDps(g) * ROUND_SIM * n * share : 0;
  const k = Math.max(1, floor / sum);
  return base.map(h => Math.max(1, Math.ceil(h * k)));
}

/** XP for beating the whole group (t423u: kills pay no gold; the loot roll is in world.ts). */
export function groupReward(g: Game, region: number, sizes: readonly number[]) {
  const n = sizes.length;
  let xp = 0;
  if (sizes[0] === 3) {
    xp = monsterXp(g, region, 3) + (n - 1) * monsterXp(g, region, 1) * ADD_REWARD;
  } else {
    const share = groupShare(n);
    for (const s of sizes) xp += monsterXp(g, region, s) * share;
  }
  // (Unrounded: t423u kill XP is small; world.ts rounds what it pays, at least 1.)
  return { xp };
}

/**
 * XP for a won live fight (2026-12-10): XP_MINUTES.fight minutes of the current idle rate for one
 * ordinary foe at the party's level, weighted by the group's kill XP (bigger groups and tougher
 * foes pay more), at most fightMax minutes, then x `boost` (Haste) and x the level gap (economy.xpGap).
 */
export function fightXp(g: Game, region: number, sizes: readonly number[], boost = 1) {
  return Math.max(0, Math.round(fightXpExact(g, region, sizes, boost)));
}
/** fightXp unrounded (world.ts pays it through economy.earnXpFrac, so a trickle adds up instead of rounding to 0). */
export function fightXpExact(g: Game, region: number, sizes: readonly number[], boost = 1) {
  const one = monsterXp(g, g.level, 1);
  // Bigger groups and tougher foes pay more (up to fightMax); weaker foes pay less only through the
  // level gap below (Todd 2026-12-11), so there is no minimum: a far weaker foe pays nothing.
  const w = one > 0 ? groupReward(g, Math.max(region, g.level), sizes).xp / one : 1;
  const m = Math.min(XP_MINUTES.fightMax, XP_MINUTES.fight * w);
  return Math.max(0, xpMinutes(g, m) * boost * xpGap(g, region));
}

/** Damage of one hero action: its old DPS share over one round (spells and crits as before). */
export function heroActionDamage(g: Game, i: number, sim: number, spellPower: number, crit: boolean, jitter: number) {
  return Math.max(1, Math.round(attack(g, i) * spellPower * (crit ? 2 : 1) * jitter * sim / interval(g, i)));
}

// ---- turn order ---------------------------------------------------------------------------
// Foe speed by archetype (ARCHETYPES in art.ts), scaled up by region so later foes keep pace
// with heroes whose armor makes them faster. Heroes' speed is 1 / interval (armor + Knights).
export const FOE_SPEED = [0.75, 0.9, 1.25, 1.35, 0.7, 1.45, 1.1, 0.85, 1.2, 0.6, 0.65, 0.95, 1.15, 1.05, 1.0, 1.1];
export function foeSpeed(archetype: number, region: number, boss: boolean) {
  return (boss ? 1 : FOE_SPEED[archetype] ?? 1) * (1 + 0.2 * region);
}

const speedScratch = new Float64Array(10);
/**
 * Fill `order` with actors 0..3 (heroes) and 4 + j (foe j of the group), fastest first.
 * `archetypes` is one archetype (a lone foe) or each member's; with `boss`, member 0 is the
 * guardian and the rest its escorts. Members of the same kind act a hair apart (j order).
 */
export function turnOrder(g: Game, archetypes: number | readonly number[], region: number, boss: boolean, order: number[]) {
  const list = typeof archetypes === 'number' ? [archetypes] : archetypes;
  for (let i = 0; i < 4; i++) speedScratch[i] = 1 / interval(g, i);
  order.length = 0;
  order.push(0, 1, 2, 3);
  for (let j = 0; j < list.length && j < 6; j++) {
    speedScratch[4 + j] = foeSpeed(list[j], region, boss && j === 0) * (1 - 0.01 * j);
    order.push(4 + j);
  }
  order.sort((a, b) => speedScratch[b] - speedScratch[a] || a - b);
  return order;
}

// ---- foe attack styles -------------------------------------------------------------------------
/** 0 lunge/bite, 1 charge, 2 spit/projectile, 3 spell-cast, 4 guardian multi-hit. */
export const FOE_STYLE = [0, 1, 3, 0, 2, 0, 2, 0, 3, 1, 1, 3, 3, 2, 1, 2];
const ATTACK_NAMES = ['Bite', 'Ram', 'Gust', 'Bite', 'Spores', 'Bite', 'Venom', 'Pinch', 'Hex', 'Slam', 'Root lash', 'Shard', 'Dust', 'Sting', 'Gore', 'Fire'];
export function foeStyle(archetype: number, boss: boolean) { return boss ? 4 : FOE_STYLE[archetype] ?? 0; }
export function attackName(archetype: number, boss: boolean) { return boss ? 'Fury' : ATTACK_NAMES[archetype] ?? 'Strike'; }

// ---- hero HP (INTERIM) ----------------------------------------------------------------------------
/** Each hero's HP as a fraction of max. Not saved: a reload starts the party fresh. */
export const partyHp = new Float32Array([1, 1, 1, 1]);
const STURDY = [1.25, 1.35, 0.85, 0.8];   // Warrior, Knight, Rogue, Arcanist
/** Max HP shown in numbers (hits are fractions of it). Grows with level and the armor row. */
export function heroMaxHp(g: Game, i: number) {
  const h = g.heroes[i], armor = g.gear[i * 3 + 1];
  return Math.round((40 + 11 * (h.level - 1)) * STURDY[h.job] * (1 + 0.04 * (armor.level - 1)) * 1.3 ** (armor.tier - 1));
}

/** Fraction of the struck hero's max HP one foe hit takes. */
const HIT = 0.13;
const SIZE_HIT = [0, 1, 1.3, 0.5];   // a guardian's 2-3 blows each hit softer
export function foeHit(g: Game, region: number, size: number, target: number, jitter: number, scale = 1) {
  // How far the party is behind its region: 1 at par, 2 means fights take twice as long.
  // Hits grow with its square root, like the round count, so HP lost per fight ~ pressure.
  const strain = Math.sqrt(Math.min(16, monsterHp(region, 1) / partyDps(g) / BASE_FIGHT));
  const h = g.heroes[target], armor = g.gear[target * 3 + 1];
  const guard = 1 / (1 + 0.1 * perk(g, 1));                     // Knights shield the party
  const defence = STURDY[h.job] * 1.12 ** (armor.tier - 1);       // armor tier hardens the hero
  return Math.min(size === 3 ? 0.6 : 0.75, HIT * SIZE_HIT[size] * strain * guard * jitter * scale / defence);
}

export const alive = (i: number) => partyHp[i] > 0;
export const partyDown = () => partyHp[0] <= 0 && partyHp[1] <= 0 && partyHp[2] <= 0 && partyHp[3] <= 0;
export function partyAverage() { return (partyHp[0] + partyHp[1] + partyHp[2] + partyHp[3]) / 4; }

/** After a won fight, knocked-out heroes get back up on a sliver of HP. */
export const KO_REVIVE = 0.15;
/** After a wipe the party regroups at this much HP. */
export const WIPE_REVIVE = 0.6;
/** Walking heals 3%/s; below REST_BELOW average the party stops and rests at 8%/s until REST_UNTIL. */
export const REST_BELOW = 0.35, REST_UNTIL = 0.95;
export function regen(dt: number, resting: boolean) {
  const r = (resting ? 0.08 : 0.03) * dt;
  for (let i = 0; i < 4; i++) if (partyHp[i] > 0) partyHp[i] = Math.min(1, partyHp[i] + r);
}
export function revive(to: number) {
  for (let i = 0; i < 4; i++) partyHp[i] = Math.max(partyHp[i], to);
}

/**
 * What a lone foe of `level` does against this party in the live battle (world.ts fight /
 * foeAction, jobs land()): rounds for the party to kill it, and one of its turns as a fraction
 * of the struck hero's max HP (averaged over the four heroes; no Protect / Cover). Used by
 * tools/combat-dump.ts and the combat balance tests.
 */
/**
 * A boss's move on its n-th turn (0-based). Every fourth turn it winds up (telegraphed: no damage,
 * a warning shown a turn ahead), then lands a big single hit (economy.BOSS_BIG); the turn after a
 * plain hit is an area attack, weaker per hero (BOSS_AOE). Below half HP it is enraged (phase 2,
 * BOSS_ENRAGE), and its cycle tightens from four turns to three.
 */
export type BossMove = 'hit' | 'aoe' | 'windup' | 'big';
export function bossMove(turn: number, last: BossMove | null, enraged: boolean): BossMove {
  if (last === 'windup') return 'big';
  const k = enraged ? turn % 3 : turn % 4;
  if (enraged) return k === 0 ? 'aoe' : k === 1 ? 'windup' : 'hit';
  return k === 1 ? 'aoe' : k === 2 ? 'windup' : 'hit';
}

export function expectedFight(g: Game, level: number, kind: 'normal' | 'mini' | 'boss') {
  const size = kind === 'normal' ? 1 : kind === 'mini' ? 2 : 3, boss = kind === 'boss';
  // As the live battle (world.ts startBattle / foeAction): ordinary home foes fight at combatLevel with homeHp x the HP and hit normalPain x harder; bosses as before.
  const raw = level;
  if (!boss) level = combatLevel(raw);
  const hp = groupHp(g, level, [size])[0] * (boss ? 1 : homeHp(raw));
  const rs = roundSim(g, hp, boss, BOSS_TIME, 1);
  const rounds = hp / (partyDps(g) * rs);
  const pool = livePain(g, level, size) * (boss ? 1 : normalPain(raw));
  const hit = g.heroes.reduce((t, h) => { const j = jobOf(h.job); return t + pool * 4 * ARMOR_CLASS_DAMAGE[j.armorClass] / j.hp; }, 0) / 4;
  return { rounds, hit, roundSim: rs, hp };
}
