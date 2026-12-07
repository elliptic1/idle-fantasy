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
// foe) act once, fastest first. world.ts resolves one action, hands it to party.ts, and waits
// for the animation (~0.8 s at 1x) before resolving the next, with a short pause between
// rounds. One round stands for ROUND_SIM seconds of the old continuous fight, so a hero's
// per-action damage is its old DPS share over that time and the economy's balance holds.
import { attack, BOSS_TIME, interval, monsterHp, partyDps, perk, type Game } from './economy';

/** Nominal sim seconds per round (used for the no-one-shot HP floor). */
export const ROUND_SIM = 1.15;
/** Reference normal-fight length (sim seconds): the 1.1 balance sim's median normal fight. */
const BASE_FIGHT = 3.47;
/**
 * Rounds a fight of BASE_FIGHT takes; longer fights grow with the square root (at least 2).
 * Deliberately uncapped: a party far below its region needs many rounds, takes many hits
 * and wipes, so it can't farm a region it doesn't belong in.
 */
const PAR_ROUNDS = 3;
/** Guardians: the old 40 s limit becomes this many rounds (each round = BOSS_TIME / BOSS_ROUNDS sim seconds). */
export const BOSS_ROUNDS = 10;
/** No one-shots: a fight lasts at least this many rounds of the party's expected damage (normal, great, guardian). */
const MIN_ROUNDS = [0, 2, 3, 3];

/** Foe HP for a new battle: the economy's monsterHp, raised so an overpowered party can't one-shot. */
export function battleHp(g: Game, region: number, size: number) {
  const base = monsterHp(region, size);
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
export function roundSim(g: Game, hp: number, boss: boolean, bossTime: number) {
  if (boss) return bossTime / BOSS_ROUNDS;
  const fight = hp / partyDps(g);
  const rounds = Math.max(2, PAR_ROUNDS * Math.sqrt(fight / BASE_FIGHT));
  return fight / rounds;
}

/** Damage of one hero action: its old DPS share over one round (spells and crits as before). */
export function heroActionDamage(g: Game, i: number, sim: number, spellPower: number, crit: boolean, jitter: number) {
  return Math.max(1, Math.round(attack(g, i) * spellPower * (crit ? 2 : 1) * jitter * sim / interval(g, i)));
}

// ---- turn order ---------------------------------------------------------------------------
// Foe speed by archetype (ARCHETYPES in art.ts), scaled up by region so later foes keep pace
// with heroes whose armor makes them faster. Heroes' speed is 1 / interval (armor + Knights).
const FOE_SPEED = [0.75, 0.9, 1.25, 1.35, 0.7, 1.45, 1.1, 0.85, 1.2, 0.6, 0.65, 0.95, 1.15, 1.05, 1.0, 1.1];
export function foeSpeed(archetype: number, region: number, boss: boolean) {
  return (boss ? 1 : FOE_SPEED[archetype] ?? 1) * (1 + 0.2 * region);
}

const speedScratch = new Float64Array(5);
/** Fill `order` with actors 0..3 (heroes) and 4 (the foe), fastest first. */
export function turnOrder(g: Game, archetype: number, region: number, boss: boolean, order: number[]) {
  for (let i = 0; i < 4; i++) speedScratch[i] = 1 / interval(g, i);
  speedScratch[4] = foeSpeed(archetype, region, boss);
  order.length = 0;
  order.push(0, 1, 2, 3, 4);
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
export function foeHit(g: Game, region: number, size: number, target: number, jitter: number) {
  // How far the party is behind its region: 1 at par, 2 means fights take twice as long.
  // Hits grow with its square root, like the round count, so HP lost per fight ~ pressure.
  const strain = Math.sqrt(Math.min(16, monsterHp(region, 1) / partyDps(g) / BASE_FIGHT));
  const h = g.heroes[target], armor = g.gear[target * 3 + 1];
  const guard = 1 / (1 + 0.1 * perk(g, 1));                     // Knights shield the party
  const defence = STURDY[h.job] * 1.12 ** (armor.tier - 1);       // armor tier hardens the hero
  return Math.min(size === 3 ? 0.6 : 0.75, HIT * SIZE_HIT[size] * strain * guard * jitter / defence);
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
