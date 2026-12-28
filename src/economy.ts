import type { GearType } from './sprite-forge.js';
import { sanitizeOpenChests, type OpenChest } from './bigworld/openChests';
import { sanitizeSiteChests } from './bigworld/chestSites';
import { ledger } from './analytics/ledger';
import { HASTE, hasteShare, sanitizeGems, STARTER_GEMS, type GemState } from './gems';
import { REGIONS, SPELLS, type Spell } from './content';
import type { WorldSave } from './bigworld/explore';
import { JOURNAL_CAP, offlineWalk, type TravelNote } from './bigworld/offline';
import { STALL_RATE } from './bigworld/pacing';
import { migrateWorld, rescueParty } from './bigworld/migrate';
import { ensureCamps } from './bigworld/camps';
import { danger, displayLevel, levelAt, levelOf, planet } from './bigworld/gen';
import { exploreDest } from './bigworld/exploremode';
// [jobs] job table, per-hero job milestones and the v3 -> v4 save migration (docs/jobs-design.md)
import { CLASS_CHANGE, JOB_INDEX, JOBS, jobOf, NEW_PARTY } from './jobs/data';
import { isPromoted, jobRank, sanitizeJobsState } from './jobs/state';
import { migrateV3toV4 } from './jobs/migrate';
import { sanitizeBag, sanitizeVitals, STARTER_FEATHERS, STARTER_POTIONS, type Bag, type Vitals } from './vitals';

// ---------------------------------------------------------------------------
// Idle Fantasy economy (design/05-idle-first-16bit.md, design/01-core-loop-economy.md)
//  - Experience (XP) is shared out as it is earned and heroes level up by themselves (Todd 2026-12-27):
//    a fight's XP goes to everyone still standing at its end, any other XP to all four (earnXp).
//  - Gold is the item pool: tap to upgrade weapon / armor / trinket.
//  - Gold is never auto-spent: found loot waits in a stash until the
//    player equips it (design §4.5). Paid grants equip directly.
//  - Offline: full rate 8 h, 60% for the next 16 h, 30% for the next 24 h, nothing
//    after 48 h away -> hard cap of 24.8 equivalent hours.
//  - Big World (1.1, design docs/big-world-design.md §4): monsters scale with a continuous
//    encounter level L = max(danger where the party stands, party power - 1.5). Renown (the
//    highest level beaten while watched) sets the hero/gear caps, so offline time and
//    purchases can never skip the adventure.
// ---------------------------------------------------------------------------

/** [jobs] View of the job table used by gear, art and UI (index = hero.job; see jobs/data.ts). */
export const jobs = JOBS.map(j => ({ name: j.name, weapon: j.weapon, armor: j.armor, color: j.color, perk: j.perk }));
export const heroNames = ['Mira', 'Alden', 'Tavi', 'Iona'];
export const slots = ['Weapon', 'Armor', 'Trinket'] as const;
export const SAVE_KEY = 'idle-fantasy.v2';
export const KILLS_FOR_BOSS = 24;
export const BOSS_TIME = 40;
export const FULL_HOURS = 8;
export const MAX_AWAY_HOURS = 48;
const TIER_FLOORS = [1, 5, 10, 25, 50, 100, 200, 500];

export interface Row { level: number; tier: number }
/** `xp`: earned toward the next level (missing = 0). */
export interface Hero { job: number; level: number; xp?: number }
export interface Away {
  seconds: number; effective: number; xp: number; gold: number; kills: number;
  loot: { slot: number; tier: number }[]; level: number; capped: boolean;
  /** Offline walk: tiles walked and names of places found on the way. */
  walked?: number; found?: string[];
  /** Party wipes while away (the party regrouped at a camp). */
  wipes?: number;
  /** "Walk there" (world rev 7): the destination reached while away, or why the party stopped short. */
  arrived?: string; halted?: string;
  /** The vehicle the offline walk was stopped for (bigworld/offline.ts): quests/engine.ts issues its quest. */
  blocked?: 'ship' | 'airship';
  /** Main story (design §12): stops passed on a chained walk, where the party got stuck, and the travel journal. */
  passed?: string[]; stuck?: string; journal?: TravelNote[];
  /** Seconds of the absence spent stalled (paid at STALL_RATE). */
  stalled?: number;
  /** t423u: chests paid out this absence (at most OFFLINE_CHESTS). */
  chests?: number;
}
/** 1.0 fields kept for the record after migration (unused by 1.1). */
export interface Legacy { region: number; unlocked: number; kills: number[]; x: number; z: number; distance: number }
export interface Game {
  version: 4;
  seed: number;
  /** Unspent XP of a save from before 2026-12-27, when XP was a pool to spend: shareOldPool hands it out. 0 since. */
  xp: number; gold: number; xpTotal: number; goldTotal: number;
  distance: number;
  heroes: Hero[];
  gear: Row[];
  /** Current encounter level L (continuous; design §4.2). */
  level: number;
  /**
   * Danger of the lands the party stands in, before encounters are lifted to its power
   * (encounterLevel: max(danger, power - 1.5)). XP is measured against it (xpFoeLevel), so lands the
   * party has outgrown stop paying even though their foes grow a little with it. Unset on old saves
   * until the party moves (then the encounter level is used as is).
   */
  land?: number;
  /** Fractional XP carried between fights (earnXpFrac), 0..1. */
  xpFrac?: number;
  /** Highest floor(L) defeated while watched. Sets the gear cap (hero level has no cap: Todd 2026-12-11). */
  renown: number;
  totalKills: number;
  chests: number;
  muted: boolean; music: boolean; introSeen: boolean;
  stamp: number;
  pending: Away | null;
  /**
   * IAP ledger: purchase tokens already granted (prevents double grants), one-time ownership, and
   * the pack amounts frozen when a purchase was started (iap/packs.ts), applied exactly on grant.
   */
  iap: { granted: string[]; owned: string[]; quotes?: Record<string, IapQuote> };
  /** Big World: party position (unit vector) and heading on the planet. */
  world?: WorldSave;
  legacy?: Legacy;
  /** Saved state of optional modules (quests…), keyed by module name; see moduleState(). */
  modules?: Record<string, unknown>;
  /** Party HP as a fraction of max (design §4.5). Missing = full. A mirror of `vitals` (vitals.ts syncPool). */
  hp?: number;
  /** Each hero's HP / MP / KO between fights (vitals.ts, 2026-12-11 FF rules). Missing = everyone full. */
  vitals?: Vitals;
  /** Potions and Phoenix Feathers (vitals.ts). */
  bag?: Bag;
  /** Found gear waiting to be equipped: best pending tier per gear row (0 = none). */
  stash?: number[];
  /** Purple Gems (gems.ts, t378u): the premium currency and what it bought (Haste, dyes). */
  gems?: GemState;
  /** Overworld chests already opened: they stay there, open and empty (bigworld/openChests.ts). */
  openChests?: OpenChest[];
  /** The player has dragged to steer at least once: the drag hint is gone for good (t392u). */
  dragged?: boolean;
  /** Settings "Keep screen on" (Todd, 2026-12-11: an idle game left running): default on. */
  keepAwake?: boolean;
  /** Settings → Battle music (undefined = on): off keeps the area's music playing through fights. */
  battleMusic?: boolean;
  /** Volumes from the audio button (audio.ts cleanMix; missing = everything at its normal level). */
  mix?: { rain: number; music: number; battle: number };
  /** Keep the chosen outdoor view through encounters. */
  peacefulView?: boolean;
  /** Economy scale (t423u): ECON_SCALE once gold and XP are on the small-numbers curve. */
  econ?: number;
  /**
   * Hometown opening (2026-12-11, hometown/plan.ts): false on a new game until the heroes have left
   * town with their first weapons; saves from before it load as true (already done, never shown).
   */
  hometown?: boolean;
}

/** t423u: saves from before the small-numbers economy are rescaled once on load (rescaleEconomy). */
export const ECON_SCALE = 2;

export function newGame(now: number, seed = Math.floor(Math.random() * 2 ** 32)): Game {
  return {
    version: 4, seed, xp: 0, gold: 0, xpTotal: 0, goldTotal: 0, distance: 0,
    heroes: NEW_PARTY.map(id => ({ job: JOB_INDEX[id], level: 1 })),
    gear: Array.from({ length: 12 }, () => ({ level: 1, tier: 1 })),
    level: 0, renown: 0, totalKills: 0, chests: 0,
    muted: false, music: true, introSeen: false, stamp: now, pending: null,
    iap: { granted: [], owned: [] },
    // t423u (Todd): a new party starts with a few Purple Gems (enough for a first warp).
    gems: { n: STARTER_GEMS, starter: true }, econ: ECON_SCALE, dragged: false, keepAwake: true, hometown: false,
    vitals: { hp: [1, 1, 1, 1], mp: [1, 1, 1, 1], ko: [false, false, false, false] },
    bag: { potions: STARTER_POTIONS, feathers: STARTER_FEATHERS },
    modules: { armories: { ...ARMORY_DEFAULTS, version: 1 } },
  };
}

// ---- caps ---------------------------------------------------------------------
// FF pacing (Todd): about 1 classic-FF play hour per idle day; renown 10 (end of the main story) ~ day 27.
/**
 * No hero level cap (Todd 2026-12-11: "I don't like the level caps ... I want to remove the actual
 * level cap"). Before, it was 12 + 6 x renown, at most 65 (18 in the first lands). Now the XP
 * level-gap falloff (gapShare) is the only brake: lands the party has outgrown stop teaching it, so
 * a party that stays put plateaus on its own (~Lv 18 in the home lands, tools/plateau.ts) and
 * moving on always pays. MAX_HERO_LEVEL is only an engine bound for number safety, never reached.
 */
export const MAX_HERO_LEVEL = 999;
/** The engine bound on hero level (kept as a function for its callers): no progression cap. */
export const levelCap = (_g?: Game) => MAX_HERO_LEVEL;
export const gearCap = (g: Game) => 10 + 12 * g.renown;
/** Effective level for the exponential formulas: linear to 9, then 0.6x (numbers stay readable). */
export const eff = (level: number) => { const l = Math.max(0, level); return l <= 9 ? l : 9 + (l - 9) * 0.6; };
export const tierCap = (level: number) => Math.min(8, 1 + Math.floor(eff(level) * 0.8));
/** Inverse of eff(). */
export const uneff = (e: number) => e <= 9 ? Math.max(0, e) : 9 + (e - 9) / 0.6;
/** Encounter level from the local danger and party power (design §4.2). */
export const encounterLevel = (danger: number, power: number) => Math.max(0, danger, power - 1.5);
/** Dungeon threat per floor: x1.05, so a 5-floor dungeon's last floor is ~x1.22, one zone (gradual). */
export const FLOOR_THREAT = 1.05;
/**
 * Encounter level inside a dungeon / castle (world.ts interiorLevel): the entrance's level with
 * threat x1.05 per floor. The mini-boss and the boss fight at their own floor's threat (the boss
 * at the final floor's); their step up is their size class (SIZE_ATK, BOSS_HP), not their level.
 */
export function dungeonLevel(entrance: number, power: number, floor: number, _kind: 'normal' | 'mini' | 'boss' = 'normal') {
  return uneff(eff(encounterLevel(entrance, power)) + floor * Math.log(FLOOR_THREAT) / Math.log(3.4));
}

// ---- walls and retreat (design-research 01: spend, push to even fights, wipe, fall back a little) --
// A "zone" is one step of enemy threat x1.22. Monster HP and damage scale 3.4^eff(L), so one zone
// is ln 1.22 / ln 3.4 ≈ 0.163 levels of eff(L) and the threat-per-zone target holds by construction;
// XP (2.6^) and gold (2.5^) then grow ≈ x1.17 per zone, the research's ≈ x1.18 drop curve.
export const ZONE_THREAT = 1.22;
export const ZONE = Math.log(ZONE_THREAT) / Math.log(3.4);
/** Party power over the threat of encounter level L: 1 = an even fight, < 1 the foes outclass the party. */
export const powerRatio = (power: number, level: number) => 3.4 ** (eff(power) - eff(level));
/** Below this ratio a fight is a wall: a wipe there is a retreat, not bad luck. */
export const WALL_RATIO = 0.8;
/** How far a retreat falls back, in zones (threat / 1.22^2 ≈ 0.67x). */
export const RETREAT_ZONES = 2;
/**
 * The danger a wiped party regroups at: RETREAT_ZONES below the weaker of the level it fell at
 * and its own power, so it farms just behind the wall. Nothing is lost (levels, gear, gold, XP).
 */
export const retreatLevel = (power: number, level: number) => uneff(eff(Math.max(0, Math.min(power, level))) - RETREAT_ZONES * ZONE);

// ---- heroes -----------------------------------------------------------------
/**
 * XP for hero level `level` -> level + 1 (t423u, Todd: "if it were in the hundreds and I needed a
 * thousand to do something, then that's something I could understand"): a gentle curve, 120 at
 * Lv 1, ~1,150 at Lv 30, ~3,500 at Lv 65. Kill XP is scaled to it (xpScale), so the time a level
 * takes is what the old exponential curve gave.
 */
export function levelCost(level: number) {
  const l = Math.max(1, level);
  return Math.round((100 + 20 * l + 0.5 * l * l) / 10) * 10;
}
/** The pre-t423u (exponential) level cost: the yardstick kill XP is scaled against, and old saves convert from. */
export function legacyLevelCost(level: number) {
  return Math.ceil(360 * level ** 1.5 * 1.13 ** level * Math.min(1, (level + 2) / 14));
}
/** Casual pacing (two short sessions a day) is kept although offline XP now stops at 8 h of credit. */
export const XP_PACE = 1.9;
/** The level XP rewards are sized by: the lowest hero still under the cap (or the lowest). */
export function xpRefLevel(g: Game) {
  const cap = levelCap(g);
  let lo = Infinity;
  for (const h of g.heroes) if (h.level < cap) lo = Math.min(lo, h.level);
  return Number.isFinite(lo) ? lo : Math.min(...g.heroes.map(h => h.level));
}
/** New XP per old XP at the party's stage (kills per level stay what they were). */
export function xpScale(g: Game) {
  const ref = xpRefLevel(g);
  // The pace boost ramps in with level: early on a session is mostly live play (no offline cap to make up for).
  return (1 + (XP_PACE - 1) * Math.min(1, Math.max(0, ref - 8) / 20)) * levelCost(ref) / legacyLevelCost(ref) * earlyXp(ref) * luckPace(ref);
}
/**
 * XP that trinkets' runaway luck used to pay (+50% at Lv 28, +465% at Lv 60) and hero levels pay now that luck
 * stops short of +60%: x1 to Lv 4, x1.8 at Lv 28, x3.7 at Lv 60. Without it the last third of the road would crawl.
 */
export const luckPace = (ref: number) => Math.exp(0.0235 * Math.max(0, Math.min(80, ref) - 4));
/**
 * Early-level XP damp (Todd 2026-12-10: "a brand new game, two or three minutes in I could level
 * everybody to five and six"). The old curve's first levels were nearly free (legacyLevelCost ramps in
 * by (level + 2) / 14), which was fine at one kill's XP a fight but not once fights and finds pay
 * minutes of the idle rate: at Lv 1 one fight was worth more than a level. Below EARLY_XP_LEVEL the
 * idle rate (and every reward sized by it) is scaled down so a fresh party reaches Lv 2 in ~2-3 min,
 * Lv 3 in ~5-8, Lv 5 in ~30 and Lv 10 in ~2-3 h of active play (tools/early-xp.ts, tests/early-xp).
 */
export const EARLY_XP_LEVEL = 12, EARLY_XP_FLOOR = 0.2, EARLY_XP_EXP = 1.5;
export function earlyXp(ref: number) {
  const t = Math.min(1, Math.max(0, (ref - 1) / (EARLY_XP_LEVEL - 1)));
  return EARLY_XP_FLOOR + (1 - EARLY_XP_FLOOR) * t ** EARLY_XP_EXP;
}

/** Heroes whose job has economy perk `kind` (0 gold, 1 speed, 2 loot, 3 XP; jobs 0-3 are those perks). */
export function count(g: Game, kind: number) {
  return g.heroes.filter(h => jobOf(h.job).perkKind === kind).length;
}

/** Diminishing perk for stacking the same perk: 1, 1.5, 1.75, 1.875. */
export function perk(g: Game, kind: number) {
  return 2 * (1 - 0.5 ** count(g, kind));
}

/** Hero-level skills of a job (1.0 lists for jobs 0-3, the job table's for the rest). */
export function skillList(job: number): Spell[] {
  return SPELLS[job] ?? jobOf(job).strikes ?? [];
}

export function spells(h: Hero): Spell[] {
  return skillList(h.job).filter(s => h.level >= s.level);
}

export function nextSpell(h: Hero): Spell | undefined {
  return skillList(h.job).find(s => h.level < s.level);
}

// ---- gear bonuses (Todd 2026-12-27: near the Starforge gear gave "+500% luck"; top out around +50-60%) --------
/**
 * What one piece of gear adds, for every slot alike: a weapon this share of attack, armor of defense and HP, a
 * trinket of luck. The sheets show this very number (ui/gearDetails.ts). +5% a tier, plus a level part that
 * starts at about +1.2% a level and flattens toward +25%: +0% for a plain item, ~+5% in the first lands, ~+21% halfway,
 * ~+45% on reaching the Starforge, +50% at Tier 8 / Lv 31, +56% at the end-game gear cap, never +60%.
 *
 * Before, each slot compounded (x1.5 / x1.6 / x1.3 a tier times a line in level): x120 attack and +800% luck at
 * the end of the game. The heroes grow into that strength themselves now (heroGrowth, heroSpeed, luckPace), at
 * the pace a party that spends its gold used to get it (tools/story-sim.ts, tools/progress.ts), so
 * foes, lands and saves keep their footing.
 */
export const TIER_BONUS = 0.05, LEVEL_BONUS = 0.25, LEVEL_BONUS_HALF = 20;
export function gearBonus(row: Row) {
  const n = Math.max(0, row.level - 1);
  return TIER_BONUS * (Math.min(MAX_TIER, Math.max(1, row.tier)) - 1) + LEVEL_BONUS * n / (n + LEVEL_BONUS_HALF);
}
/** Attack multiplier of a weapon row. */
export const weaponMult = (row: Row) => 1 + gearBonus(row);

/** Past this level the compounding part of a hero's growth stops (number safety; play ends near Lv 70). */
const GROWTH_TOP = 120;
/** The compounding part of a hero's strength by level: x1 at Lv 1, x1.8 at Lv 12, x6 at Lv 28, x87 at Lv 60. Set so a party
 * in ordinary gear is as strong as the lands of its own level from Lv 25 to the Starforge, and so the story sim still ends in
 * about a month (tools/story-sim.ts: day 30, as before). */
export function heroGrowth(level: number) {
  const n = Math.max(0, Math.min(GROWTH_TOP, level) - 1);
  return Math.exp(0.155 * n ** 1.875 / (n + 13.5));
}
/** Hero quickness by level: x1 at Lv 1, x1.7 at Lv 20, x2.8 from Lv 36 (it came from armor before). */
export const heroSpeed = (level: number) => 1 + 1.8 * Math.min(1, Math.max(0, level - 1) / 35) ** 1.5;
/** Max HP grows a little faster than attack, as it did with armor. */
const HP_GROWTH = 1.13;

export function attack(g: Game, i: number) {
  const h = g.heroes[i];
  const [b0, grow] = jobOf(h.job).atk;
  // [jobs] each job milestone tier reached above the first adds +3% attack in that job
  return (b0 + grow * (h.level - 1)) * heroGrowth(h.level) * weaponMult(g.gear[i * 3]) * (1 + 0.03 * (jobRank(g, i) - 1)) * (isPromoted(g, i) ? CLASS_CHANGE.atk : 1);
}

/** Seconds between a hero's actions. Levels speed the hero up; Knights speed up the party. */
export function interval(g: Game, i: number) {
  const speed = heroSpeed(g.heroes[i].level) * (1 + 0.1 * perk(g, 1)) * jobOf(g.heroes[i].job).spd * (isPromoted(g, i) ? CLASS_CHANGE.spd : 1);
  return Math.max(0.35, 1.1 / Math.min(speed, 3.2));
}

/** Trinket bonus to rewards for this hero (applied as a party average: partyLuck). */
export const luck = (g: Game, i: number) => gearBonus(g.gear[i * 3 + 2]);
/** The party's luck: its four trinkets' average, and exactly how much more XP and gold it earns (rewardBonus). */
export const partyLuck = (g: Game) => g.heroes.reduce((sum, _, i) => sum + luck(g, i), 0) / g.heroes.length;

export function rewardBonus(g: Game) {
  const shards = Math.min(25, Math.max(0, g.world?.shards ?? 0));
  return (1 + partyLuck(g)) * (1 + 0.01 * shards);
}

/** Average damage multiplier from spells: every 4th action casts the best known spell. */
export function spellMult(h: Hero) {
  const best = spells(h).at(-1);
  return best ? 1 + (best.power - 1) / 4 : 1;
}

export function partyDps(g: Game) {
  return g.heroes.reduce((sum, h, i) => sum + attack(g, i) * spellMult(h) * 1.1 / interval(g, i), 0);
}

/** Party power P: the level at which a normal foe falls in about 4 s (design §4.2). */
export function partyPower(g: Game) {
  const e = Math.log(Math.max(1e-9, partyDps(g) * 4 / 28)) / Math.log(3.4);
  return e <= 9 ? e : 9 + (e - 9) / 0.6; // invert eff()
}

// ---- party HP and damage (design §4.5) ------------------------------------------
export const HP_REF = 48;
/**
 * Old pool regeneration per second while walking. 2026-12-11 (Todd: "Final Fantasy rules"): no HP
 * comes back by walking any more (vitals.ts); kept only for old tools that model the pre-KO game.
 */
export const REGEN = 0.03;
export const REST_RATE = 0.08;
export const TOWN_RATE = 0.15;
/** The party stops to rest below this HP fraction and walks on above REST_UNTIL. */
export const REST_AT = 0.3;
export const REST_UNTIL = 0.95;
export const RESPAWN_HP = 0.6;
/**
 * Foe attack threat by size: normal, Great / mini-boss x1.5, guardian / boss only x1.45: most of a
 * boss's threat is HP (combat.BOSS_HP) and move variety (combat.bossMove), not raw damage, so a
 * boss hit at an even match takes ~20-35% of a hero's max HP.
 */
export const SIZE_ATK = [0, 1, 1.5, 1.45];
/** Share of a full hit each turn lands (a guardian's 2-3 blows split this between them). */
export const SIZE_HIT = [0, 1, 1, 1];
/** Boss moves (combat.bossMove): the telegraphed big hit (~45% of a hero at even), the per-target area hit, the phase-2 boost to plain and area hits. */
export const BOSS_BIG = 1.85, BOSS_AOE = 0.45, BOSS_ENRAGE = 1.2;
/** No single hit takes more than this of a hero's max HP unless power/threat < ONE_SHOT_RATIO. */
export const ONE_SHOT_CAP = 0.9, ONE_SHOT_RATIO = 0.6;

export function heroHp(g: Game, i: number) {
  const h = g.heroes[i];
  const armor = g.gear[i * 3 + 1];
  // [jobs] 0-3 keep their stage (g) bases; other jobs scale from the job table's HP multiplier
  const base = ([44, 52, 34, 30][h.job] ?? Math.round(38 * jobOf(h.job).hp)) * (1 + 0.55 * (h.level - 1));
  return base * heroGrowth(h.level) ** HP_GROWTH * (1 + gearBonus(armor)) * (isPromoted(g, i) ? CLASS_CHANGE.hp : 1); // [jobs] class change
}

export const partyHp = (g: Game) => g.heroes.reduce((sum, _, i) => sum + heroHp(g, i), 0);

/** Toughness T: like party power, the log-3.4 level of max HP (a new party has T ≈ P ≈ 1). */
export function partyToughness(g: Game) {
  const e = Math.log(Math.max(1e-9, partyHp(g) / HP_REF)) / Math.log(3.4);
  return e <= 9 ? e : 9 + (e - 9) / 0.6;
}

// ---- symmetric combat (Todd's dungeon bug: foes hit for ~0 yet took 4-5 rounds each) ----------
// One threat number per encounter (its level) sets BOTH the foe's HP (monsterHp) and its attack
// (foeAttack), x3.4 per level / x1.22 per zone. The party answers with one number too: its power
// P (offence) sets kill speed, and its defence is the same P scaled by a bounded armor edge
// (armor invested vs weapon), so neither side can run away from the other: at an even match a
// normal foe dies in ~2.5 rounds and a fresh hero takes ~8 of its hits to fall.
/** Foe attack: the same threat curve as its HP (x1.22 per zone). */
export const foeAttack = (level: number) => 3.4 ** eff(level);
/**
 * One hero's armor edge: its armor's bonus against its weapon's. 1 when armor keeps pace with the
 * weapon; lagging armor takes harder hits, extra armor softer ones (0.63..1.6 at the very most).
 */
export function armorEdge(g: Game, i: number) {
  const a = g.gear[i * 3 + 1], w = g.gear[i * 3];
  return (1 + gearBonus(a)) / (1 + gearBonus(w));
}
export const partyEdge = (g: Game) => g.heroes.reduce((t, _, i) => t + armorEdge(g, i), 0) / g.heroes.length;
/** Party defence on the foeAttack scale: power, times the armor edge. */
export const partyDefense = (g: Game) => 3.4 ** eff(partyPower(g)) * partyEdge(g);
/** Below this share of raw attack a hit never drops (ratio damage never rounds to nothing). */
export const HIT_MIN_RAW = 0.08;
/** Damage from attack vs defence: atk^2 / (atk + def), at least HIT_MIN_RAW x atk; 1 at atk = def. */
export function hitCurve(atk: number, def: number) {
  const d = Math.max(1e-9, def);
  return 2 * Math.max(HIT_MIN_RAW * atk, atk * atk / (atk + d)) / d;
}
/** A fresh hero's share of max HP one even-match foe turn takes (~8 hits to fall). */
export const HIT_EVEN = 0.125;
/**
 * Share of the party HP pool one foe turn takes (the jobs layer lands it on one hero as x4,
 * by armor class and job HP). Knights guard the party. Armor counts here once, as defence (armorEdge): its HP bonus
 * (armorGuard) is for live fights only, so the walk while away keeps its pacing.
 */
export function foePain(g: Game, level: number, size: number) {
  const guard = 1 - 0.08 * perk(g, 1);
  return HIT_EVEN / 4 * hitCurve(foeAttack(level) * SIZE_ATK[size], partyDefense(g)) * SIZE_HIT[size] * guard;
}
// ---- live threat (Todd 2026-12-14: "I'm fighting monsters that are on my level ... they're not doing
// any damage to me at all") ------------------------------------------------------------------------
// tools/econ-sim.ts measured why. foePain's defence is the party's power, which came mostly from its
// WEAPONS (partyDps; since 2026-12-27 mostly from hero levels), and hitCurve falls with the square of the attack/defence ratio: one level of power
// over a foe cut its hits ~12x. Gear bought with chest gold runs power a level or more ahead of the hero
// levels, and outgrown lands lift foes to power - 1.5 (encounterLevel), so the fights the party actually
// has took 0-2% of its HP (the casual day-3 and day-7 saves; 130-195 fights an hour, none with a KO).
// Live fights now use livePain:
//  - defence comes from ARMOR: the party's power with each hero's armor row in place of its weapon
//    (defensePower). Weapons kill faster, armor takes the hits; a party whose armor keeps pace with its
//    weapons defends exactly as before, so even and harder fights (walls, bosses) are as they were;
//  - below an even match, diminishing returns: each level of defence over the foe takes off less than the
//    last, and never more than 1 - THREAT_FLOOR (threatCurve), so full gear helps a lot but a foe of the
//    party's level is never free. Far weaker foes are swatted in passing anyway (level-gap.ts).
// The offline walk, the fight-or-flee risk and the pacing sims keep foePain (their gentler numbers are
// what tools/progress.ts and tools/story-sim.ts are calibrated on).
/** The least share of an even match's hit a weaker foe still lands, however much stronger the party's armor. */
export const THREAT_FLOOR = 0.35;
/** How fast hits fall below an even match: x(ratio^THREAT_EXP) toward the floor (1 = in step with the ratio). */
export const THREAT_EXP = 0.6;
/** Hit size against defence: hitCurve at or above an even match, a gentler curve with a floor below it. */
export function threatCurve(atk: number, def: number) {
  const r = atk / Math.max(1e-9, def);
  return r >= 1 ? hitCurve(atk, def) : THREAT_FLOOR + (1 - THREAT_FLOOR) * r ** THREAT_EXP;
}
/** The party's power with every hero's armor row standing in for its weapon row: its defence on the power scale. */
export function defensePower(g: Game) {
  const rows = g.gear.slice();
  try {
    for (let i = 0; i < g.heroes.length; i++) if (g.gear[i * 3 + 1]) g.gear[i * 3] = g.gear[i * 3 + 1];
    return partyPower(g);
  } finally { rows.forEach((r, k) => { g.gear[k] = r; }); }
}
/**
 * The armor bonus foes of encounter level `level` allow for: +2% halfway out, about +22% in the Lv 45 lands, +50% by the
 * Starforge. Early and midway that is less than a party wears, so the armor it buys there shows as softer hits.
 */
export const parArmor = (level: number) => 0.5 * Math.min(1, Math.max(0, level) / 9) ** 5;
/**
 * What hero i's own max HP does to a hit from a foe of `level`, against the armor expected there: hits are shares
 * of max HP, so a hero with +50% HP from armor loses a third less of it than one with plain armor.
 */
export const armorGuard = (g: Game, i: number, level: number) => (1 + parArmor(level)) / (1 + gearBonus(g.gear[i * 3 + 1]));
/** Live share of the party HP pool one foe turn takes (world.ts foeAction, combat.expectedFight): foePain on armor. */
export function livePain(g: Game, level: number, size: number) {
  const guard = 1 - 0.08 * perk(g, 1);
  return HIT_EVEN / 4 * threatCurve(foeAttack(level) * SIZE_ATK[size], 3.4 ** eff(defensePower(g))) * SIZE_HIT[size] * guard;
}
/** Rounds a fight of `fight` sim seconds takes: 2.2 at an even match (4 s; live kills land in round 2-3), x0.75 power of length. */
export const PAR_ROUNDS = 2.2, EVEN_FIGHT = 4, ROUND_EXP = 0.75;
export const fightRounds = (fight: number) => Math.max(1, PAR_ROUNDS * (Math.max(0, fight) / EVEN_FIGHT) ** ROUND_EXP);
/**
 * Live fights with ordinary foes (Todd 2026-12-10: "I've never leveled them up or upgraded their
 * weapons, and the enemies are doing no damage to them"). Two fixes, measured with tools/fight-sim.ts:
 *  - The home lands' threat was off the hero-level scale: a fresh, never-upgraded Lv 1 party has
 *    power ~0.87 (gen.levelOf: the power of a Lv 3 party) while the Lv 1-2 lands are danger 0-0.7, so
 *    every home foe was 2-3x weaker than the party. combatLevel() lifts a foe's fighting level by
 *    HOME_LIFT in the Lv 1 lands (to danger HOME_FLAT), fading out by HOME_FADE (Lv 8 lands): a fresh
 *    party is slightly outmatched in the Lv 1 lands (close fights) and clearly in the Lv 2 lands.
 *  - One foe turn took ~3% of the party pool at an even match (12.5% of one hero), so a fight cost
 *    ~5-10% and the walk healed it before the next. Ordinary foes hit FOE_PAIN x harder (bosses keep
 *    their own calibration). Home foes also have HOME_HP x the HP (fading with the lift), so fights
 *    there last ~3-5 rounds of hits worth a quarter to a half of a hero, not one near-knockout blow.
 * Rewards and renown keep the raw level; the offline sim (damageRate) keeps the gentler numbers.
 */
export const HOME_LIFT = 1.05, HOME_FLAT = 0.1, HOME_FADE = 2.4, FOE_PAIN = 2.5, HOME_HP = 2;
export const homeShare = (level: number) => Math.min(1, Math.max(0, (HOME_FADE - level) / (HOME_FADE - HOME_FLAT)));
/** The level a foe fights at (HP and attack): its level, lifted in the home lands. */
export const combatLevel = (level: number) => level + HOME_LIFT * homeShare(level);
/** Damage multiplier for an ordinary (non-boss) foe's turn. */
export const normalPain = (_level: number) => FOE_PAIN;
/** HP multiplier for foes at `level` (raw): home fights last longer (more, smaller hits than one big one). */
export const homeHp = (level: number) => 1 + (HOME_HP - 1) * homeShare(level);
/** Fraction of max HP the party loses per second of fighting (offline sim): foePain per round. */
export function damageRate(g: Game, level: number, size: number) {
  const f = fightSeconds(g, level, size);
  return foePain(g, level, size) * fightRounds(f) / Math.max(1e-9, f);
}

export const fightSeconds = (g: Game, level: number, size: number) => monsterHp(level, size) / Math.max(1e-9, partyDps(g));

/** HP fraction one whole fight costs. */
export const fightDamage = (g: Game, level: number, size: number) => damageRate(g, level, size) * fightSeconds(g, level, size);

// ---- monsters & rewards -----------------------------------------------------
export const SIZE_HP = [0, 1, 2.6, 14];
export function monsterHp(level: number, size: number) {
  return Math.ceil(28 * 3.4 ** eff(level) * SIZE_HP[size]);
}
/** XP for one monster (t423u: small numbers, a few XP a kill; fractional, the pool shows whole XP). */
export function monsterXp(g: Game, level: number, size: number) {
  const old = 5 * 2.6 ** eff(level) * SIZE_HP[size] * (1 + 0.15 * perk(g, 3)) * rewardBonus(g);
  return Math.round(old * xpScale(g) * 100) / 100;
}
/**
 * Gold a monster is "worth" (t423u: kills pay no gold; this only sizes job skills such as a
 * Thief's steal): a sliver of an upgrade.
 */
export function monsterGold(g: Game, _level: number, size: number) {
  return Math.max(1, Math.round(goldUnit(g) * 0.01 * SIZE_HP[size] * chestBonus(g)));
}

// ---- gold (t423u): chests, not kills ------------------------------------------------------------
/**
 * The gold yardstick: the cheapest thing the party can buy next (an upgrade or Armory tier). A
 * chest holds a share of it, so chests mean the same thing all game ("about a third of an upgrade").
 */
export function goldUnit(g: Game) {
  let best = Infinity;
  g.gear.forEach((row, i) => {
    if (row.level < rowCap(g, i)) best = Math.min(best, upgradeCost(i, row));
    if (armoryHas(g, i)) best = Math.min(best, tierPrice(i, row));
  });
  return Number.isFinite(best) ? best : Math.max(...g.gear.map((row, i) => upgradeCost(i, row)));
}
/** Share of the yardstick an overworld chest holds (calibrated with tools/progress.ts). */
export const CHEST_SHARE = 0.35;
/** Seconds of live walking per overworld chest (world.ts spawns one ~55 s after the last). */
export const CHEST_SECONDS = 60;
/**
 * The share of rates().gold a party really earns while it plays. rates().gold is the old pace of a
 * chest a minute; since chests moved to ruins, dungeons and lairs (2026-12-14) gold comes from those,
 * rares, guardians, steals and salvage instead. Measured 2026-12-25 (tools/econ-sim.ts gold, the headless
 * World for an hour on the day-3 and day-7 saves): 0.29 and 0.18 in the party's own lands, 0.25 and 0.36
 * back home, 0.27 on average; quest and story-boss gold, which that walk does not claim, add a little.
 * Free play and the pacing sims (tools/progress.ts) do not use this. It is the yardstick for gold that is
 * SOLD by the hour (gems.ts GOLD_OFFERS, iap/packs.ts GOLD_HOURS), so "an hour of gold" is an hour of play.
 */
export const PLAY_GOLD = 0.3;
/**
 * Chests hold no experience (Todd, 2026-12-10: "This shouldn't be finding experience points in
 * treasure chests"). A gold chest opened in the world pays this much more gold instead (the 5 / 3
 * idle minutes of XP it used to hold went to fights: XP_MINUTES.fight). Applied where a chest is
 * opened (world.ts), not in chestGold, so the calibrated live/offline gold rates stay as they were.
 */
export const CHEST_GOLD_BONUS = 1.25;
/** At most this many chests pay out per absence (Todd: offline gold is the chests the walk passes). */
export const OFFLINE_CHESTS = 2;
/** Gold in a chest (`mult` x an overworld chest; Gold-perk heroes and reward bonuses count). */
export function chestGold(g: Game, mult = 1) {
  return Math.max(1, Math.round(goldUnit(g) * CHEST_SHARE * mult * chestBonus(g)));
}
/** Gold-perk heroes and lucky trinkets fill chests fuller: by exactly the luck the trinkets show (2026-12-27; it was damped while luck ran to +800%). */
export const chestBonus = (g: Game) => (1 + 0.2 * perk(g, 0)) * rewardBonus(g);
/**
 * Chance a chest also holds a Purple Gem (t423u). It was 0.01 when the party opened a chest a minute:
 * a gem every hour or two of play. Since chests moved to ruins, dungeons and lairs (2026-12-14) it opens
 * about five an hour, and 0.01 was a gem every twenty hours: the headless World found none in six hours
 * (2026-12-25). One chest in eight is the old gem every hour or two.
 */
export const GEM_CHEST_CHANCE = 0.12;

export const TRAVEL = 3.2;      // seconds of walking between encounters
export const BIG_CHANCE = 0.18;

/** Expected kill rate, XP/s and gold/s at an encounter level (used for offline and packs). */
export function rates(g: Game, region = g.level) {
  const dps = partyDps(g);
  const avgSize = 1 + BIG_CHANCE * (SIZE_HP[2] - 1);
  const fight = monsterHp(region, 1) * avgSize / dps;
  const perKill = TRAVEL + fight + 0.6;
  const kps = 1 / perKill;
  const xpRaw = IDLE_XP * kps * monsterXp(g, region, 1) * avgSize;
  return {
    kps,
    /** Idle XP per second here: the area's foes against the party's level (xpGap, measured against the lands). */
    xp: xpRaw * xpGap(g, region),
    /** The same before the level gap: the yardstick one-off rewards and purchases are sized by. */
    xpRaw,
    // t423u: kills pay no gold; live gold is the chests found while walking (11 in 12 hold gold).
    gold: chestGold(g) * (11 / 12) * (1 + 0.35 * perk(g, 2)) / CHEST_SECONDS,
  };
}

// ---- XP economy (Todd, 2026-12-10: "a landmark gave 16 XP next to +30 XP/min idle") ----------
/**
 * Raw idle XP (offline time, purchased hours; never paid during live play) relative to the old curve. Live
 * rewards below are now worth many minutes of it, so the idle rate is lowered to keep the FF pacing
 * table (tools/progress.ts) on target. Idle stays meaningful: about a third of a casual day's XP
 * (two 30-min sessions), and all of it for days the game is not opened.
 */
export const IDLE_XP = 0.5;
/**
 * One-off XP rewards, in minutes of the CURRENT idle rate (so they grow with level). Measured live
 * (headless World, tests/xp-economy.test.ts) the party meets ~3-5 fights and ~1 chest a minute;
 * exploring pays ~10-15x the idle rate. Chests pay gold or gear only, never XP.
 * (2026-12-27: about one wild fight a minute or less, each paying fight-pace.ts WILD_XP times this, so the hour pays the same.)
 */
export const XP_MINUTES = {
  /**
   * A normal fight (one ordinary foe); groups and tougher foes pay more, at most fightMax. Weaker foes
   * pay less only by the level gap (xpGap; Todd 2026-12-11), down to nothing: no minimum.
   * 3 min since chests stopped paying XP (2026-12-10): fights carry the live XP chests used to, so
   * exploring still pays ~10-15x idling (tests/xp-economy).
   */
  fight: 3, fightMax: 6,
  /** A sight on a wander stop ("Stopped at a hilltop"). */
  wander: 2,
  /** Discovering a place (shrine, dungeon, cave, tower, ruins...). */
  discover: 15,
  /** First time at a landmark, island, sea marvel, town, port or castle: 2x a discovery. */
  first: 30,
  /**
   * Finds close together pay less: a discovery made `findGap` minutes or more after the last one
   * pays in full, one sooner pays that share of it (at least `findFloor`), so a field of landmarks
   * cannot out-earn a day of idling.
   */
  findGap: 10, findFloor: 0.25,
  /** Resting at a known town or castle, praying at a known shrine (each at most every 30 min). */
  rest: 3,
  /** Rare creatures; the Golden Jelly. */
  rare: 30, jelly: 45,
  /** A dungeon's mini boss and boss, an optional area guardian. */
  miniBoss: 5, dungeonBoss: 30, guardian: 45,
} as const;
/**
 * Live XP per minute of play, in minutes of the idle rate: fights (~3 a minute at 1-2 min each),
 * chests (1-1.5 a minute at 5 min), discoveries (15-30 min, fresh ones), rares and bosses. The
 * headless World measures 17-21x while the party walks (tests/xp-economy.test.ts prints it); the
 * pacing sim (tools/progress.ts) and the IAP day of income use 16, a little under, for stalls,
 * menus and the sea.
 */
export const LIVE_XP_MULT = 16;
/** XP per minute of idle play right now (what the HUD shows). */
export const idleXpPerMin = (g: Game) => rates(g).xp * 60;
/** The idle rate before the level gap (one-off rewards are minutes of it). */
export const baseXpPerMin = (g: Game) => rates(g).xpRaw * 60;

// ---- level gap (Todd 2026-12-11: "if I'm so good now, then if I fight an easy monster, that wouldn't
// really give me any more experience ... if I'm much more advanced, then I'm not going to get any
// experience at all") ---------------------------------------------------------------------------
/**
 * Share of fight / idle XP by `gap` = party level - foe level (Todd 2026-12-11, with the level cap
 * gone this is what makes outgrown lands stop paying):
 *
 *   gapShare(gap) = 1                                  gap <= 0 (foe at or above the party)
 *                 = (1 - gap / XP_GAP_ZERO) ^ XP_GAP_EXP  0 < gap < XP_GAP_ZERO
 *                 = 0                                  gap >= XP_GAP_ZERO
 *
 * Smooth and steep: ~50% 3 levels up, ~10% 7 up, ~2% 10 up, a trickle to 12 and nothing from 14.
 * Tuned with tools/plateau.ts so a party parked in the home lands plateaus near Lv 18 (the old cap
 * there) while the next lands still pay in full.
 */
export const XP_GAP_ZERO = 14, XP_GAP_EXP = 3.5;
export function gapShare(gap: number) {
  if (!(gap > 0)) return 1;
  if (gap >= XP_GAP_ZERO) return 0;
  return (1 - gap / XP_GAP_ZERO) ** XP_GAP_EXP;
}
/** The gap at which gapShare falls to `share` (its inverse on 0 < share <= 1). */
export const gapAt = (share: number) => XP_GAP_ZERO * (1 - Math.max(0, Math.min(1, share)) ** (1 / XP_GAP_EXP));
/** The party's level for XP: its heroes' average level. */
export const partyLevel = (g: Game) => g.heroes.reduce((t, h) => t + h.level, 0) / Math.max(1, g.heroes.length);
/** A foe's level on the hero scale: the level it fights at (combatLevel) as the hero level of a party that strong (gen.levelAt). */
export const foeLevel = (level: number) => levelAt(combatLevel(level));
/** Every hero is at the engine bound (MAX_HERO_LEVEL, never reached in play): no XP is earned. */
export const atLevelCap = (g: Game) => g.heroes.every(h => h.level >= levelCap(g));
/**
 * The encounter level XP is measured against. Where the party has outgrown its lands, foes are
 * lifted to its power (encounterLevel: power - 1.5) so fights stay lively, but they are still the
 * lands' monsters: the lift is taken off again, so outgrown lands pay by their own level (g.land) and
 * a party cannot out-level its foes there by growing. Tougher foes (guardians, deep floors) keep what
 * they have above the lift. Without g.land (old saves, bare test games) the level is used as is.
 */
export function xpFoeLevel(g: Game, level: number) {
  const land = g.land;
  if (land === undefined || !Number.isFinite(land)) return level;
  const base = Math.max(0, land), lift = Math.max(0, encounterLevel(base, partyPower(g)) - base);
  return lift > 0 ? Math.max(Math.min(level, base), level - lift) : level;
}
/** Share of XP a foe (or an area) at encounter `level` pays this party: by the level gap (0 at the engine bound). */
export const xpGap = (g: Game, level: number) => atLevelCap(g) ? 0 : gapShare(partyLevel(g) - foeLevel(xpFoeLevel(g, level)));
/** Share of XP the lands here pay (xpGap at the current encounter level): repeatable non-fight XP (wander, rest, town games, errands) follows it too. */
export const landShare = (g: Game) => xpGap(g, g.level);
/** Below this share the lands are outgrown: the hint to head onward may show, and gem-paid Hurry XP stops there (plateauLevel). */
export const PLATEAU_SHARE = 0.05;
/**
 * The level at which the lands here have nothing much left to teach (their XP share falls under
 * PLATEAU_SHARE): where a party that stays put levels to. Hurry (gems, a time skip) is bounded by it;
 * XP packs are not (a sold product grants its full stated XP, iap/packs.ts).
 */
export const plateauLevel = (g: Game) => Math.max(1, Math.ceil(foeLevel(xpFoeLevel(g, g.level)) + gapAt(PLATEAU_SHARE)));
/** XP to bring every hero up to the plateau here, less what they have toward it (0 when the party is there already). */
export function xpToPlateau(g: Game) {
  const top = Math.min(MAX_HERO_LEVEL, plateauLevel(g));
  let xp = 0;
  for (const h of g.heroes) if (h.level < top) { xp -= h.xp ?? 0; for (let l = h.level; l < top; l++) xp += levelCost(l); }
  return Math.max(0, xp);
}
/** XP for one level of every hero still under the cap (one round of levels). */
export function partyLevelCost(g: Game) {
  const cap = levelCap(g), open = g.heroes.filter(h => h.level < cap);
  return (open.length ? open : g.heroes).reduce((t, h) => t + levelCost(h.level), 0);
}
/**
 * No single reward (a fight, find, landmark, boss or quest) is worth more than this share of a party
 * level (Todd 2026-12-10: a new party's first landmark was worth several levels). Binds only on the
 * first few levels; later one-offs are a small slice of a level anyway.
 */
export const ONE_OFF_CAP = 0.5;
export const capOneOff = (g: Game, xp: number) => atLevelCap(g) ? 0 : Math.max(0, Math.min(xp, Math.ceil(ONE_OFF_CAP * partyLevelCost(g))));
/** `minutes` of the current idle rate as a whole XP reward (at least 1, at most ONE_OFF_CAP of a party level). */
// (Minutes of the rate before the level gap: callers apply it (xpMinutesHere for finds, xpGap in combat.fightXp); story quests pay it whole.)
export const xpMinutes = (g: Game, minutes: number) => capOneOff(g, Math.max(1, Math.ceil(baseXpPerMin(g) * minutes)));
/**
 * A repeatable reward (a wander find, resting at a known town or shrine, town games, errands) in
 * minutes of the idle rate, times the lands' level gap (landShare): unlike first visits these never
 * run out, so in lands the party has outgrown they fade like fights do (0 when the lands pay nothing).
 */
export const xpMinutesHere = (g: Game, minutes: number) => {
  const share = landShare(g);
  return share > 0 ? Math.max(0, Math.round(xpMinutes(g, minutes) * share)) : 0;
};
/**
 * Gold fades with the level gap as XP does (Todd 2026-12-14: "when I'm in an easy part of the map and I'm not
 * getting experience anymore, I'm still getting gold"). Chest gold is sized by the next upgrade's price
 * (goldUnit), so it never shrank in outgrown lands: back home, a day-7 party picked up ~150 upgrades' worth
 * of gold an hour from chests and rares (tools/econ-sim.ts) while earning almost no XP. Every live gold
 * source here (chests, dungeons, castles, rares, steals, the chests an absence passes) is scaled by the
 * lands' XP share, down to GOLD_GAP_FLOOR: a chest far below the party still holds a few coins.
 */
export const GOLD_GAP_FLOOR = 0.1;
export const landGoldShare = (g: Game) => Math.max(GOLD_GAP_FLOOR, landShare(g));
/**
 * Quest XP in idle minutes (target 30-60 for a quest, up to 90 for the big story chapters). Quest
 * data keeps its old `xpMin` weights (2..45); this maps them onto the new range.
 */
export const questXpMinutes = (xpMin: number) => Math.min(90, 25 + 2.5 * Math.max(0, xpMin));

/** Gold for beating a dungeon boss: five minutes of the live chest rate (world.ts interiorWon). */
export const BOSS_GOLD_SECONDS = 300;
export const bossGold = (g: Game) => Math.ceil(rates(g).gold * BOSS_GOLD_SECONDS);

// ---- earning & spending ------------------------------------------------------
// [analytics] `source` tags the income for the economy rollups (src/analytics/ledger.ts).
/** Everyone: XP that is not from a fight (finds, quests, time away, packs) goes to all four heroes. */
const PARTY: readonly number[] = [0, 1, 2, 3];
/**
 * Divide `n` XP evenly among heroes `who`; each levels up as soon as they have enough (Todd 2026-12-27:
 * "the characters just get the experience automatically, and then they just level up automatically too").
 * main.ts noteLevelUps shows the "Level up!" toast.
 */
export function shareXp(g: Pick<Game, 'heroes'>, n: number, who = PARTY) {
  if (!(n > 0) || !who.length) return;
  for (const i of who) {
    const h = g.heroes[i];
    h.xp = (h.xp ?? 0) + n / who.length;
    while (h.level < MAX_HERO_LEVEL && h.xp >= levelCost(h.level)) h.xp -= levelCost(h.level++);
  }
}
/** Earn `n` XP, divided among heroes `who`: a won fight passes the ones still standing (vitals.livingOf). */
export function earnXp(g: Game, n: number, source = 'other', who = PARTY) {
  shareXp(g, n, who);
  g.xpTotal += n;
  ledger('xp', n, source, g.xpTotal);
}
/** Hand out the unspent pool of a save from before XP was shared out by itself (once: it is 0 after). */
export function shareOldPool(g: Game) {
  const n = g.xp;
  g.xp = 0;
  shareXp(g, n);
}
/**
 * Earn a possibly fractional amount (a fight's share in nearly outgrown lands, e.g. 0.4 XP): the
 * whole part now, the rest kept in g.xpFrac for the next one, so a trickle is not rounded to 0.
 * Returns the whole XP earned.
 */
export function earnXpFrac(g: Game, n: number, source = 'other', who = PARTY) {
  const t = Math.max(0, n) + (Number.isFinite(g.xpFrac) ? g.xpFrac! : 0), whole = Math.floor(t + 1e-9);
  g.xpFrac = Math.max(0, t - whole);
  if (whole > 0) earnXp(g, whole, source, who);
  return whole;
}
export function earnGold(g: Game, n: number, source = 'other') { g.gold += n; g.goldTotal += n; ledger('gold', n, source, g.gold); }

// ---- reward API for optional modules (quests) --------------------------------------------
export const grantXp = (g: Game, n: number, source = 'quest') => earnXp(g, Math.max(0, Math.floor(n)), source);
export const grantGold = (g: Game, n: number, source = 'quest') => earnGold(g, Math.max(0, Math.floor(n)), source);
/** Grant one item of `tier` (clamped to 1..8) into `slot` (0..11, default: weakest row); equips if better. */
export function grantGear(g: Game, tier: number, slot?: number) {
  const s = slot ?? g.gear.reduce((m, r, i) => gearLevel(r) < gearLevel(g.gear[m]) ? i : m, 0);
  return loot(g, Math.max(0, Math.min(11, Math.floor(s))), Math.max(1, Math.min(8, Math.floor(tier))));
}

/**
 * Versioned, defaulted state for an optional module. Missing or older state is merged over
 * `defaults` (new fields get their defaults), `version` is bumped, and the object is stored in the save.
 */
export function moduleState<T extends object>(g: Game, key: string, version: number, defaults: T, migrate?: (old: any, from: number) => Partial<T>): T & { version: number } {
  g.modules ??= {};
  const old = g.modules[key] as (Partial<T> & { version?: number }) | undefined;
  let st: T & { version: number };
  if (!old || typeof old !== 'object') st = { ...structuredClone(defaults), version };
  else if ((old.version ?? 0) < version) st = { ...structuredClone(defaults), ...old, ...(migrate?.(old, old.version ?? 0) ?? {}), version };
  else {
    // Current version: fill missing fields in place, so every caller shares one live object.
    st = old as T & { version: number };
    for (const [k, v] of Object.entries(structuredClone(defaults))) if (!(k in st)) (st as Record<string, unknown>)[k] = v;
  }
  g.modules[key] = st;
  return st;
}

/**
 * Gold for the next level of gear row i (t423u): a gentle curve, 50 / 85 / 115 / 140 ... at tier 1,
 * about 2-2.5K for top gear at the end of the game. Weapons 1x, armor 0.85x, trinkets 1.15x.
 */
export function upgradeCost(i: number, row: Row) {
  const base = [50, 45, 55][i % 3];
  return Math.round(base * Math.max(1, row.level) ** 0.75 * (1 + 0.05 * (row.tier - 1)) / 5) * 5;
}
/** The pre-t423u upgrade cost (old saves convert their gold by it). */
export function legacyUpgradeCost(i: number, row: Row) {
  const base = [12, 9, 15][i % 3];
  return Math.ceil(base * UPGRADE_SCALE * row.level ** 1.25 * 1.05 ** row.level * 1.6 ** (row.tier - 1) * Math.min(1, (row.level + 1) / 8));
}
/** Gold scale of gear upgrades (the FF spec's 600, re-fit with tools/progress.ts: Lv 65 / renown 10 ~ day 22-25). */
export const UPGRADE_SCALE = 300;

// ---- Town Armory: buy the next tier of a row (keeps its level) -------------------------------
export const MAX_TIER = 8;
/** Gold for the next tier of row i: x3 per tier, trinkets and armor cheaper than weapons. */
export function tierPrice(i: number, row: Row) {
  // t423u: 200 for tier 2 up to about 2K for tier 8 (was 24K x3 per tier).
  return Math.round(200 * row.tier ** 1.2 * [1, 0.8, 0.6][i % 3] / 10) * 10;
}
/** The pre-t423u Armory price (old saves convert by it). */
export function legacyTierPrice(i: number, row: Row) {
  return Math.ceil(24000 * 3 ** (row.tier - 1) * [1, 0.8, 0.6][i % 3]);
}
/**
 * t381u: armories are real town shops (bigworld/armories.ts). Armory N (in a town of the tier-N
 * lands) sells Tier N gear; the party must have walked there. `known` = highest armory heard of,
 * `visited` = highest walked into, `seen` = highest whose shop was opened (the NEW sparkle),
 * `auto` = buy affordable stock on a visit (an optional idle setting, off by default).
 */
export interface ArmoryState { known: number; visited: number; seen: number; auto: boolean }
export const ARMORY_DEFAULTS: ArmoryState = { known: 1, visited: 0, seen: 0, auto: false };
export const armoryState = (g: Game) => moduleState<ArmoryState>(g, 'armories', 1, ARMORY_DEFAULTS);
/** Highest armory tier the party has visited (0 = none yet). */
export const armoryVisited = (g: Game) => (g.modules?.armories as Partial<ArmoryState> | undefined)?.visited ?? 0;
/** Gold to raise row i to `tier` at an armory (every tier step, the level is kept). */
export function tierCost(i: number, row: Row, tier: number) {
  let price = 0;
  for (let t = row.tier; t < tier; t++) price += tierPrice(i, { level: row.level, tier: t });
  return price;
}
/** Buy Tier `tier` for row i at its armory (the level is kept). False if not affordable or not better. */
export function buyAt(g: Game, i: number, tier: number, discount = 0) {
  const row = g.gear[i];
  if (!row || tier <= row.tier || tier > MAX_TIER) return false;
  // Town reputation (bigworld/town-life.ts): up to 12 % off at a friendly armory.
  const price = Math.max(1, Math.ceil(tierCost(i, row, tier) * (1 - Math.max(0, Math.min(0.12, discount)))));
  if (g.gold < price) return false;
  g.gold -= price;
  ledger('gold', -price, 'armory', g.gold);
  row.tier = tier;
  if (g.stash && g.stash[i] <= row.tier) g.stash[i] = 0;
  return true;
}
/** Some armory the party has walked into stocks the next tier of row i (any of them: the sims and price yardsticks). */
export const armoryHas = (g: Game, i: number) => !!g.gear[i] && g.gear[i].tier < MAX_TIER && g.gear[i].tier + 1 <= armoryVisited(g);
export const canBuyTier = (g: Game, i: number) => armoryHas(g, i) && g.gold >= tierPrice(i, g.gear[i]);
export function buyTier(g: Game, i: number, report = ledger) {
  if (!canBuyTier(g, i)) return false;
  const row = g.gear[i];
  const price = tierPrice(i, row);
  g.gold -= price;
  report('gold', -price, 'armory', g.gold);
  row.tier++;
  if (g.stash && g.stash[i] <= row.tier) g.stash[i] = 0;
  return true;
}
/** Buy every affordable Armory tier, cheapest first. Returns tiers bought. */
export function buyTiers(g: Game, report = ledger) {
  let n = 0;
  for (;;) {
    let best = -1;
    g.gear.forEach((r, i) => { if (canBuyTier(g, i) && (best < 0 || tierPrice(i, r) < tierPrice(best, g.gear[best]))) best = i; });
    if (best < 0 || !buyTier(g, best, report)) return n;
    n++;
  }
}

/** [jobs] Upgrade cap of gear row i: grown-up heroes (class change) get better gear access. */
export const rowCap = (g: Game, i: number) => gearCap(g) + (isPromoted(g, Math.floor(i / 3)) ? CLASS_CHANGE.gearCap : 0);

export function canUpgrade(g: Game, i: number) {
  const row = g.gear[i];
  return !!row && row.level < rowCap(g, i) && g.gold >= upgradeCost(i, row);
}

export function upgrade(g: Game, i: number, report = ledger) {
  if (!canUpgrade(g, i)) return false;
  const cost = upgradeCost(i, g.gear[i]);
  g.gold -= cost;
  report('gold', -cost, 'gear_upgrade', g.gold);
  g.gear[i].level++;
  return true;
}

/**
 * What "Upgrade best" raises: offence and rewards (partyDps x rewardBonus) times defence (the armor rows
 * on the power scale, defensePower), so armor keeps pace with the weapons.
 *
 * 2026-12-25: until now it was offence and rewards only. Armor counted through the speed it adds, and
 * speed stops at 3.2x, which tier 6 armor reaches on its own. From then on an armor upgrade was worth
 * nothing to the button, although armor is what takes the hits since 2026-12-14 (livePain). On the casual
 * day-21 save the weapons stood at Lv 49-73 and the armor at Lv 20-50: defence 0.6 power levels behind
 * offence, so a boss at the party's power hit about five times as hard as an even match should. The
 * frozen armor rows were also the cheapest thing to buy, and chest gold is a share of the cheapest
 * purchase (goldUnit), so chests stopped growing while the upgrades the button wanted cost three times
 * as much. With defence counted it stays within 0.1 of offence on days 7, 14 and 21, and the same casual
 * player is 0.3 to 0.4 power levels stronger from day 14 on (0.1 to 0.2 behind in the first week, when
 * the gold goes to armor too).
 */
const upgradeScore = (g: Game) => Math.log(partyDps(g) * rewardBonus(g)) + Math.log(3.4) * eff(defensePower(g));
/** Relative gain per gold of upgrading slot i (used by Upgrade best). */
export function upgradeValue(g: Game, i: number) {
  const before = upgradeScore(g);
  g.gear[i].level++;
  const after = upgradeScore(g);
  g.gear[i].level--;
  return Math.expm1(after - before) / upgradeCost(i, g.gear[i]);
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
export function upgradeBest(g: Game, report = ledger) {
  let bought = 0;
  for (let best = bestUpgrade(g); best >= 0 && upgrade(g, best, report); best = bestUpgrade(g)) bought++;
  return bought;
}

// ---- Upgrade best, one hero at a time (Todd, 2026-12-12: "it will push the button on one character
// screen and then go to the next character screen so that I can just see it happen") -------------
/** What "Upgrade best" does for one hero: found items to equip, and rows to level up to a level. */
export interface BestStep {
  hero: number;
  /** Gear rows whose found item gets equipped (before any levelling). */
  equips: number[];
  /** Gear rows to level up to `to`. */
  levels: { slot: number; to: number }[];
}
/**
 * The whole "Upgrade best" run as one step per hero, starting at hero `first` and wrapping round.
 * It is the old all-party result: equip every found item, then spend gold on the best-value upgrades
 * (same loop as upgradeBest), worked out on a copy so nothing changes (and no ledger line is written)
 * until each step is applied.
 */
export function planBestParty(g: Game, first = 0): BestStep[] {
  const sim = structuredClone(g) as Game;
  const n = g.heroes.length;
  const equips: number[] = stashed(sim);
  for (const i of equips) equipFound(sim, i);
  for (let b = bestUpgrade(sim); b >= 0 && canUpgrade(sim, b); b = bestUpgrade(sim)) {
    sim.gold -= upgradeCost(b, sim.gear[b]);
    sim.gear[b].level++;
  }
  return Array.from({ length: n }, (_, k) => {
    const hero = (first + k) % n;
    const rows = [0, 1, 2].map(j => hero * 3 + j);
    return {
      hero,
      equips: equips.filter(i => rows.includes(i)),
      levels: rows.filter(i => sim.gear[i].level > g.gear[i].level).map(slot => ({ slot, to: sim.gear[slot].level })),
    };
  });
}
/** A hero's step split into one step per item that changes, in row order (weapon, armor, trinket); found and levelled is one item. */
export function bestItems(step: BestStep): BestStep[] {
  return [0, 1, 2].map(j => step.hero * 3 + j)
    .map(i => ({ hero: step.hero, equips: step.equips.filter(e => e === i), levels: step.levels.filter(l => l.slot === i) }))
    .filter(s => s.equips.length || s.levels.length);
}
/** Do one hero's step for real. Safe to repeat: a second call finds nothing left to equip or buy. */
export function applyBestStep(g: Game, step: BestStep) {
  const equipped: number[] = [];
  let upgrades = 0;
  const gold0 = g.gold;
  for (const slot of step.equips) if (equipFound(g, slot)) equipped.push(slot);
  for (const { slot, to } of step.levels) while (g.gear[slot].level < to && upgrade(g, slot)) upgrades++;
  return { equipped, upgrades, spent: gold0 - g.gold };
}

// ---- loot -------------------------------------------------------------------
export function gearType(g: Game, i: number): GearType {
  const ji = g.heroes[Math.floor(i / 3)].job;
  const job = jobs[ji];
  if (i % 3 === 0) return job.weapon;
  if (i % 3 === 1) return job.armor;
  // Trinket: the Warrior and the Thief (the 1.0 Rogue; art.ts cloakHem draws jobs 0 and 2) wear a
  // cloak drawn on the hero, everyone else a ring.
  return ji === 0 || ji === 2 ? 'cloak' : 'ring';
}

export function gearLevel(row: Row) {
  return Math.max(1, row.level, TIER_FLOORS[row.tier - 1]);
}

/** Equip a dropped item if it is a higher tier; otherwise salvage it for gold. */
/**
 * A found item. Better than the equipped row: it waits in the stash (or equips at once when
 * `equip`, used for paid grants). Otherwise it is salvaged for gold.
 */
export function loot(g: Game, slot: number, tier: number, equip = false) {
  const result = storeLoot(g, slot, tier, equip);
  if (result.gold) earnGold(g, result.gold, 'salvage');
  return result;
}

/** Resolve a find without crediting salvage during an upgrade projection. */
function storeLoot(g: Game, slot: number, tier: number, equip = false) {
  const row = g.gear[slot];
  if (tier > row.tier) {
    if (equip) {
      row.tier = tier;
      if (g.stash && g.stash[slot] <= tier) g.stash[slot] = 0;
      return { equipped: true, stashed: false, gold: 0 };
    }
    g.stash ??= Array(12).fill(0);
    if (tier > g.stash[slot]) { g.stash[slot] = tier; return { equipped: false, stashed: true, gold: 0 }; }
  }
  const gold = Math.ceil(monsterGold(g, g.level, 1) * 4 * tier);
  return { equipped: false, stashed: false, gold };
}

/** Rows with a better found item waiting. */
export const stashed = (g: Game) => (g.stash ?? []).map((t, i) => t > g.gear[i].tier ? i : -1).filter(i => i >= 0);

/** Equip the found item waiting for row `slot` (the player's tap). */
export function equipFound(g: Game, slot: number) {
  const t = g.stash?.[slot] ?? 0;
  if (t <= g.gear[slot].tier) return false;
  g.gear[slot].tier = t;
  g.stash![slot] = 0;
  return true;
}

/** Found-gear tier: mostly a tier or two under the shop (3% cap+1, 10% cap, 32% cap-1, 55% cap-2). */
export function lootTier(region: number, roll: number) {
  const cap = tierCap(region), r = (roll >>> 0) % 100;
  const t = r < 3 ? cap + 1 : r < 13 ? cap : r < 45 ? cap - 1 : cap - 2;
  return Math.max(1, Math.min(MAX_TIER, t));
}

// ---- kills & renown -------------------------------------------------------------
/**
 * A watched win at encounter level `level` (live play only; offline never calls this). `count` is
 * the number of monsters in the battle (enemy groups): each counts toward the lifetime total, the
 * battle counts once toward renown.
 */
export function recordKill(g: Game, level: number, count = 1) {
  g.totalKills += Math.max(1, Math.floor(count));
  // Rounded, not floored: with fights that hurt, the frontier sits a little under party power, so a
  // floor would deadlock the caps (design §4.5).
  const r = Math.floor(Math.max(0, level) + 0.5);
  if (r > g.renown) { g.renown = r; return true; }
  return false;
}

// ---- offline ------------------------------------------------------------------
/**
 * Real seconds away -> equivalent full-rate seconds (t423u): full for 2 h, AWAY_TAPER rate from
 * 2 h to 8 h, then nothing (Todd: a few days away must not pay a fortune). At most 4.4 full-rate
 * hours (2026-12-10: tapered from 0.5 / 5 h so exploring clearly beats banking idle time).
 */
export const FULL_AWAY_HOURS = 2;
export const AWAY_TAPER = 0.4;
export function effectiveSeconds(seconds: number) {
  const h = Math.max(0, seconds) / 3600;
  const eq = Math.min(h, FULL_AWAY_HOURS) + AWAY_TAPER * Math.max(0, Math.min(h, FULL_HOURS) - FULL_AWAY_HOURS);
  return eq * 3600;
}
export const MAX_EFFECTIVE_HOURS = effectiveSeconds(MAX_AWAY_HOURS * 3600) / 3600; // 4.4
/** Early game (renown < 3) an absence pays at most this many full-rate hours, so the opening is played. */
export const EARLY_RENOWN = 3, EARLY_MAX_HOURS = 4;
export const awayCap = (g: Game) => g.renown < EARLY_RENOWN ? EARLY_MAX_HOURS * 3600 : Infinity;

/**
 * Time away pays for the lands the party has reached, not for how long each fight there takes it: XP as if a fight
 * took AWAY_FIGHT seconds. Until 2026-12-27 gear bought with gold ran parties well ahead of their lands, so fights while away
 * were about that short; a party level with its lands takes ~5 s and would earn half as much overnight as it used to.
 */
export const AWAY_FIGHT = 1.6;
/** At most this much more: lands a party can hardly win in (flown to, say) pay no more for being far too strong. */
export const AWAY_PACE_MAX = 3;
export const awayPace = (kps: number) => Math.min(AWAY_PACE_MAX, Math.max(1, 1 / kps / (TRAVEL + AWAY_FIGHT + 0.6)));
/** XP per second of time away at `level` before the level gap: idleRewards pays by it, and so do Hurry (hurry.ts) and packs (iap/packs.ts). */
export function awayXp(g: Game, level = g.level) {
  const r = rates(g, level);
  return r.xpRaw * awayPace(r.kps);
}

/**
 * Rewards for `eff` seconds of full-rate idle play at the current encounter level. Renown (and so
 * the gear cap) never moves, XP follows the level gap (xpGap) like live play, and loot tiers are capped by level, so no amount of idle time
 * (offline or purchased) skips content.
 */
export function idleRewards(g: Game, eff: number, level = g.level) {
  const r = rates(g, level);
  const kills = Math.floor(eff * r.kps);
  g.totalKills += kills;
  const found: { slot: number; tier: number }[] = [];
  const finds = Math.min(3, Math.floor(eff / 5400));
  for (let k = 0; k < finds; k++) {
    const roll = (g.seed ^ Math.imul(g.totalKills + k, 2654435761)) >>> 0;
    found.push({ slot: roll % 12, tier: lootTier(level, roll >>> 4) });
  }
  // t423u: idle time pays experience only; gold is the chests the walk passes (settleAbsence).
  return { xp: Math.floor(eff * r.xp * awayPace(r.kps)), gold: 0, kills, loot: found };
}

// ---- purchases ----------------------------------------------------------------------
/** A frozen pack offer (iap/packs.ts PackQuote). */
export interface IapQuote { id: string; xp: number; gold: number; gear?: { slot: number; tier: number }; at: number }
function sanitizeQuotes(v: unknown): Record<string, IapQuote> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, IapQuote> = {};
  const ok = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  for (const [k, q] of Object.entries(v as Record<string, any>)) {
    if (!q || typeof q !== 'object' || q.id !== k || !ok(q.xp) || !ok(q.gold) || !ok(q.at)) continue;
    const gear = q.gear && Number.isInteger(q.gear.slot) && q.gear.slot >= 0 && q.gear.slot < 12 && Number.isInteger(q.gear.tier) && q.gear.tier >= 1 && q.gear.tier <= 8
      ? { slot: q.gear.slot, tier: q.gear.tier } : undefined;
    out[k] = { id: k, xp: q.xp, gold: q.gold, at: q.at, ...(gear ? { gear } : {}) };
  }
  return out;
}

export interface PurchaseGrant { xp: number; gold: number; kills: number; loot: { slot: number; tier: number; equipped: boolean; gold: number }[]; walked?: number; found?: string[]; wipes?: number }

/**
 * Apply a paid grant (hours of the current-region idle rate). XP is shared among the heroes, gold goes
 * into the pool. A time skip is extra idle progress through idleRewards(), so it obeys the
 * same region gates and loot-tier caps as offline time. Not subject to the offline taper.
 */
export function applyGrant(g: Game, grant: { xpHours?: number; goldHours?: number; skipHours?: number }): PurchaseGrant {
  const r = rates(g);
  const out: PurchaseGrant = { xp: 0, gold: 0, kills: 0, loot: [] };
  out.xp += Math.floor((grant.xpHours ?? 0) * 3600 * r.xp);
  out.gold += Math.floor((grant.goldHours ?? 0) * 3600 * r.gold);
  if (grant.skipHours) {
    // The skip runs the same frontier simulation as time away (walk cap, fights, wipes), then pays
    // the idle rate at the level the party ended up fighting at.
    if (g.world) {
      const w = offlineWalk(g, grant.skipHours * 3600, Date.now());
      out.walked = w.walked; out.found = w.found; out.wipes = w.wipes;
    }
    const s = idleRewards(g, grant.skipHours * 3600);
    out.xp += s.xp;
    out.gold += s.gold;
    out.kills = s.kills;
    const tier = Math.max(1, tierCap(g.level) - 1);
    const slot = g.gear.findIndex(row => row.tier < tier);
    if (slot >= 0) out.loot.push({ slot, tier, ...loot(g, slot, tier, true) });
  }
  earnXp(g, out.xp, 'time_skip');
  earnGold(g, out.gold, 'time_skip');
  return out;
}

/** Record a purchase token as granted. Returns false if it was already granted. */
export function markGranted(g: Game, token: string) {
  if (g.iap.granted.includes(token)) return false;
  g.iap.granted.push(token);

  return true;
}

interface TravelBudget { power: number; heroes: number }
// A quote must never emit analytics for hypothetical purchases.
const silent = () => {};
/** The XP shared out and Upgrade best on a private copy, with and without buying available tiers first.
 * The map rates 1..4 levels behind as Fair. Also check hero levels independently, since those
 * decide whether a wild encounter is walked past even when the party has poor equipment. */
function fitsTravelBudget(g: Game, target: TravelBudget, xp: number, gold: number) {
  const sim = { ...g, heroes: g.heroes.map(h => ({ ...h })), gear: g.gear.map(r => ({ ...r })),
    stash: g.stash?.slice(), gold: g.gold + gold };
  for (const i of stashed(sim)) equipFound(sim, i);
  if (levelOf(partyPower(sim)) > target.power) return false;
  shareXp(sim, xp);
  if (partyLevel(sim) > target.heroes || levelOf(partyPower(sim)) > target.power) return false;
  const shop = { ...sim, gear: sim.gear.map(r => ({ ...r })) };
  if (buyTiers(shop, silent)) {
    upgradeBest(shop, silent);
    if (levelOf(partyPower(shop)) > target.power) return false;
  }
  upgradeBest(sim, silent);
  return levelOf(partyPower(sim)) <= target.power;
}

/** Use whole chests for Hurry and individual coins for offline rewards. Never
 * increase the earned amount. Only the new payout is scaled, never savings. */
export function travelRewards(g: Game, land: number | undefined, xp: number, units: number, unitGold: number) {
  if (land === undefined) return { xp, units };
  return fitRewards(g, travelBudget(land), xp, units, unitGold);
}

/**
 * XP the party would get for simply being away `secs` on a walk that gets to lands of danger `land` on its way to a place
 * of danger `goal`: settleAbsence's taper, level gap and limit (balanceAway: nothing past the destination's rating, or past
 * the party's own when it is there already; no limit without a `goal`: on trips to explore), with no time lost. The least a
 * paid skip of that time is worth (hurry.ts).
 */
export function waitXp(g: Game, secs: number, land: number, goal?: number) {
  // At the better of the lands it leaves and the lands it gets to: the road between them is not all easy.
  const at = { ...g, land, level: encounterLevel(land, partyPower(g)) };
  const pay = Math.max(awayXp(g) * xpGap(g, g.level), awayXp(at) * xpGap(at, at.level));
  const xp = Math.floor(Math.min(effectiveSeconds(secs), awayCap(g)) * pay);
  if (goal === undefined) return xp;
  const target = travelBudget(goal);
  target.power = Math.max(target.power, levelOf(partyPower(g)));
  target.heroes = Math.max(target.heroes, partyLevel(g));
  return fitRewards(g, target, xp, 0, 0).xp;
}

function travelBudget(land: number): TravelBudget {
  return { power: displayLevel(land) - 3, heroes: foeLevel(land) - 1 };
}

function fitRewards(g: Game, target: TravelBudget, xp: number, units: number, unitGold: number) {
  const fits = (x: number, gold: number) => fitsTravelBudget(g, target, x, gold);
  const quote = (share: number) => {
    const n = Math.floor(units * share);
    return { xp: Math.floor(xp * share), units: n };
  };
  if (fits(xp, units * unitGold)) return quote(1);
  if (!fits(0, 0)) return quote(0);
  let lo = 0, hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2, q = quote(mid);
    if (fits(q.xp, q.units * unitGold)) lo = mid;
    else hi = mid;
  }
  // Hero levels can hit their limit while equipment is still weak. Keep any
  // remaining whole units that fit, so low gear can catch up independently.
  const reward = quote(lo);
  let max = units;
  while (reward.units < max) {
    const n = Math.ceil((reward.units + max) / 2);
    if (fits(reward.xp, n * unitGold)) reward.units = n;
    else max = n - 1;
  }
  return reward;
}

/** Include existing pending rewards and the proceeds of salvaging duplicate drops.
 * A newly found item counts at its equipped strength. Never retract a prior find. */
function balanceAway(g: Game, a: Away, prior: Away | null, land: number) {
  // If already closer than three levels (including the level-one tutorial),
  // allow progress within the current rating without widening the lead.
  const target = travelBudget(land);
  target.power = Math.max(target.power, levelOf(partyPower(g)));
  target.heroes = Math.max(target.heroes, partyLevel(g));
  const sim = { ...g, heroes: g.heroes.map(h => ({ ...h })), gold: g.gold + (prior?.gold ?? 0), stash: g.stash?.slice() };
  shareXp(sim, g.xp + (prior?.xp ?? 0));
  const kept: Away['loot'] = [];
  for (const item of a.loot) {
    const next = { ...sim, stash: sim.stash?.slice() };
    next.gold += storeLoot(next, item.slot, item.tier).gold;
    if (kept.length >= (prior?.loot.length ?? 0) && !fitsTravelBudget(next, target, 0, 0)) continue;
    sim.stash = next.stash;
    sim.gold = next.gold;
    kept.push(item);
  }
  const xp = prior?.xp ?? 0, gold = prior?.gold ?? 0;
  const reward = fitRewards(sim, target, a.xp - xp, a.gold - gold, 1);
  a.xp = xp + reward.xp;
  a.gold = gold + reward.units;
  a.loot = kept;
}

export function settleAbsence(g: Game, now: number) {
  const elapsed = (now - g.stamp) / 1000;
  // t378u: the part of this absence covered by Haste pays HASTE.mult x.
  const haste = 1 + (HASTE.mult - 1) * hasteShare(g, g.stamp, now);
  g.stamp = Math.max(g.stamp, now);
  if (elapsed < 90) return;
  const prior = g.pending;
  const totalAway = (prior?.seconds ?? 0) + elapsed;
  // Effective time is computed on the whole absence so repeated short peeks can't reset the taper.
  const eff = Math.min(effectiveSeconds(totalAway), awayCap(g)) - (prior?.effective ?? 0);
  // Same simulation as live play: walk, fight, rest, wipe and regroup. Travel takes real time
  // (world rev 7, design §11.6: the party keeps walking however long you are away); only the
  // rewards are tapered and capped.
  const walkedBefore = prior?.walked ?? 0;
  // t423u: the gold of an absence is the chests the walk passed (about one per half hour of walking,
  // plus any found on the way), at most OFFLINE_CHESTS however long the party was gone.
  const payChests = (a: Away) => {
    const passed = Math.floor(elapsed / 1800) + (trip?.chests ?? 0);
    const n = Math.max(0, Math.min(OFFLINE_CHESTS - (a.chests ?? 0), passed));
    a.chests = (a.chests ?? 0) + n;
    a.gold += Math.round(n * chestGold(g) * haste * landGoldShare(g));   // Haste doubles the chests of its share too; outgrown lands' chests hold little
  };
  const start = g.world?.inside ? undefined : g.world?.dest;
  const trip = g.world ? offlineWalk(g, elapsed, now, Infinity, { approach: true }) : null;
  // Keep the current stop for live play, including intermediate story visits.
  const stop = g.world?.dest ?? start;
  const finish = (a: Away) => {
    const previous = prior && { ...prior };
    payChests(a);
    // Let a party stuck at a power wall farm its way through, even if the
    // destination is easier than the obstacle. Free roaming is unchanged.
    if (start && stop && !exploreDest(start.id) && !exploreDest(stop.id) && !trip?.stuck) {
      balanceAway(g, a, previous, danger(g.seed, stop.p, planet(g.seed).spawn));
    }
    a.walked = walkedBefore + (trip?.walked ?? 0);
    a.found = [...(prior?.found ?? []), ...(trip?.found ?? [])].slice(0, 40);
    a.wipes = (prior?.wipes ?? 0) + (trip?.wipes ?? 0);
    if (trip?.arrived) a.arrived = trip.arrived;
    if (trip?.halted && !trip.arrived) a.halted = trip.halted;
    if (trip?.blocked && !trip.arrived) a.blocked = trip.blocked;
    const passed = [...(prior?.passed ?? []), ...(trip?.passed ?? [])];
    if (passed.length) a.passed = passed.slice(-12);
    if (trip?.stuck) a.stuck = trip.stuck;
    else if (trip?.walked && !trip.stalled) delete a.stuck;
    const journal = [...(prior?.journal ?? []), ...(trip?.journal ?? [])];
    if (journal.length) a.journal = journal.slice(-JOURNAL_CAP);
    a.stalled = (prior?.stalled ?? 0) + (trip?.stalled ?? 0);
  };
  if (eff <= 0) {
    if (prior) { prior.seconds = totalAway; prior.capped = true; finish(prior); }
    return;
  }
  // Stalled time (beaten back, farming the last safe zone, held at a wall) pays at STALL_RATE;
  // lost fights pay nothing at all (design §12.3), so idling cannot brute-force a wall.
  const stallShare = trip && elapsed > 0 ? Math.min(1, (trip.stalled ?? 0) / elapsed) : 0;
  // 2026-12-11: KO'd heroes earn no XP: the share of the absence the party spent with heroes down pays less.
  const koShare = trip?.koShare ?? 0;
  const { xp: idleXp, gold: idleGold, kills, loot: found } = idleRewards(g, eff * (1 - stallShare * (1 - STALL_RATE)) * (1 - koShare));
  const xp = Math.floor(idleXp * haste);
  void idleGold;   // t423u: idle time pays no gold; the chests the walk passes do (below)
  // (An absence in an area the party has outgrown pays 0 XP but still gets its summary: the walk and the chests.)
  if (xp < 1 && !prior && !trip) return;
  const lootFound = [...(prior?.loot ?? []), ...found];
  g.pending = {
    seconds: totalAway, effective: (prior?.effective ?? 0) + eff,
    xp: (prior?.xp ?? 0) + xp, gold: prior?.gold ?? 0, kills: (prior?.kills ?? 0) + kills,
    loot: lootFound, level: g.level, capped: totalAway >= MAX_AWAY_HOURS * 3600 || (prior?.effective ?? 0) + eff >= awayCap(g),
    chests: prior?.chests ?? 0,
  };
  finish(g.pending);
}

/** Pay the away rewards (XP to all four heroes, gold to the pool) and equip any upgrades found. */
export function collect(g: Game) {
  const p = g.pending;
  if (!p) return null;
  earnXp(g, p.xp, 'offline');
  earnGold(g, p.gold, 'offline');
  const results = p.loot.map(l => ({ ...l, ...loot(g, l.slot, l.tier) }));
  g.pending = null;
  return results;
}

// ---- save -----------------------------------------------------------------------
export const BACKUP_KEY = 'idle-fantasy.v2.bak';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER;
const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const vec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(num) && Math.hypot(...(v as number[])) > 0.5;

/** Fields shared by v2, v3 and v4 saves (v4 allows the full job table). */
function commonOk(g: any, maxJob = 3) {
  return [g.xp, g.gold, g.xpTotal, g.goldTotal, g.distance, g.stamp].every(v => num(v) && v >= 0) &&
    int(g.seed, 0, 2 ** 32 - 1) &&
    int(g.totalKills, 0, Number.MAX_SAFE_INTEGER) && int(g.chests, 0, Number.MAX_SAFE_INTEGER) &&
    Array.isArray(g.heroes) && g.heroes.length === 4 && g.heroes.every((h: Hero) => int(h.job, 0, maxJob) && int(h.level, 1, 1000)) &&
    Array.isArray(g.gear) && g.gear.length === 12 && g.gear.every((r: Row) => int(r.level, 1, 1000) && int(r.tier, 1, 8)) &&
    g.iap && Array.isArray(g.iap.granted) && g.iap.granted.every((t: unknown) => typeof t === 'string') &&
    Array.isArray(g.iap.owned) && g.iap.owned.every((t: unknown) => typeof t === 'string') &&
    typeof g.muted === 'boolean' && typeof g.music === 'boolean' && typeof g.introSeen === 'boolean' &&
    (g.pending === null || (typeof g.pending === 'object' && num(g.pending.xp) && num(g.pending.gold) && num(g.pending.seconds) && Array.isArray(g.pending.loot)));
}

function v2Ok(g: any) {
  return g && g.version === 2 && commonOk(g) && num(g.x) && num(g.z) &&
    int(g.unlocked, 0, REGIONS.length - 1) && int(g.region, 0, g.unlocked) &&
    Array.isArray(g.kills) && g.kills.length === REGIONS.length && g.kills.every((k: unknown) => int(k, 0, KILLS_FOR_BOSS));
}

function v3Ok(g: any, version = 3) {
  const w = g?.world;
  return g && g.version === version && commonOk(g, version >= 4 ? JOBS.length - 1 : 3) && num(g.level) && g.level >= 0 && int(g.renown, 0, 100_000) &&
    (w === undefined || (w && typeof w === 'object' && vec(w.p) && vec(w.f)));
}

/**
 * v2 (1.0) -> v3 (1.1). Every 1.0 field that still means something is kept as-is (heroes, pools,
 * totals, gear, chests, kills total, IAP ledger, settings, intro flag, stamp, pending away summary).
 * Renown = unlocked, so the caps are unchanged. The party is placed by `place` (the world module
 * picks a region of matching level/biome); the old region/kills/x/z are kept under `legacy`.
 */
export function migrateV2toV3(v2: any, place?: (region: number, seed: number) => WorldSave): Game {
  const { region, unlocked, kills, x, z, ...rest } = v2;
  const g = { ...rest, version: 3, level: region, renown: unlocked } as Game;
  g.legacy = { region, unlocked, kills: [...kills], x, z, distance: v2.distance };
  if (g.pending) {
    const p = g.pending as Away & { region?: number };
    p.level = p.region ?? region;
    delete p.region;
  }
  if (place) g.world = place(region, v2.seed);
  return g;
}

export function readSave(raw: string | null, now: number, place?: (region: number, seed: number) => WorldSave): Game {
  if (!raw) return newGame(now);
  try {
    let g = JSON.parse(raw);
    if (g && typeof g === 'object' && !g.iap) g.iap = { granted: [], owned: [] };
    if (v2Ok(g)) g = migrateV2toV3(g, place);
    if (v3Ok(g)) g = migrateV3toV4(g); // [jobs]
    if (!v3Ok(g, 4)) return newGame(now);
    // [jobs] repair a damaged jobs block once per load (never trust stored module state)
    if (!g.modules || typeof g.modules !== 'object' || Array.isArray(g.modules)) g.modules = {};
    g.modules.jobs = sanitizeJobsState(g.modules.jobs, g);
    const quotes = sanitizeQuotes(g.iap.quotes);
    if (quotes) g.iap.quotes = quotes; else delete g.iap.quotes;
    // t378u: gems are additive (still version 4); repair or create the block.
    g.gems = sanitizeGems(g.gems);
    // Opened chests stay (2026-12-10, additive): older saves never tracked overworld chests, so none.
    g.openChests = sanitizeOpenChests(g.openChests);
    // t392u: the drag hint flag (older saves have none: the hint shows until the first drag).
    g.dragged = g.dragged === true;
    // Keep screen on (additive: still version 4): on unless the player turned it off.
    g.keepAwake = g.keepAwake !== false;
    // KO and healing (2026-12-11, additive): per-hero vitals and the potion bag; older saves start full.
    const vit = sanitizeVitals(g.vitals);
    if (vit) g.vitals = vit; else delete g.vitals;
    const bag = sanitizeBag(g.bag);
    g.bag = bag ?? { potions: STARTER_POTIONS, feathers: STARTER_FEATHERS };
    // Hometown opening (additive: still version 4): a save from before it has already left home.
    if (typeof g.hometown !== 'boolean') g.hometown = true;
    // t381u: a save from before real armories knows and has visited every tier it could already buy.
    if (!g.modules.armories) {
      const top = Math.min(MAX_TIER, Math.max(1, tierCap(g.level), ...g.gear.map((r: Row) => r.tier)));
      g.modules.armories = { known: Math.min(MAX_TIER, top + 1), visited: top, seen: top, auto: false, version: 1 };
    }
    // t423u: move gold and XP from the old exponential curve onto the small-numbers one.
    if (g.econ !== ECON_SCALE) rescaleEconomy(g);
    // World rev 7: re-lay an older world before the time away is walked on it.
    if (g.world) migrateWorld(g);
    // Chest sites (2026-12-13, additive: still version 4): which places' chests were opened and when. A save
    // from before has none (every site full). Overworld chests out in the open were never saved unopened, so
    // there is nothing else to cull: the few opened ones fade as before (sanitizeOpenChests).
    if (g.world) { const sc = sanitizeSiteChests(g.world.siteChests); if (Object.keys(sc).length) g.world.siteChests = sc; else delete g.world.siteChests; }
    // Castle camps (2026-12-10, additive: still version 4): saves from before camps start with Hearth Camp unlocked.
    if (g.world) ensureCamps(g.seed, g.world);
    // Mountains pass 3: never left standing on ground that has since become cliff.
    if (g.world) rescueParty(g.seed, g.world);
    // A new game still at home (first story / hometown opening): time away earns and walks nothing.
    if (g.hometown === false) g.stamp = Math.max(g.stamp, now);
    else settleAbsence(g, now);
    return g as Game;
  } catch {
    return newGame(now);
  }
}

/**
 * t423u: rescale a save from the old exponential economy. Hero levels, gear and tiers are kept; gold
 * (pool, total, pending, frozen quotes) is scaled by what the next purchase costs now vs. before, and
 * XP by what the next hero level costs now vs. before, so a save keeps the same buying power.
 */
export function rescaleEconomy(g: Game) {
  let was = Infinity;
  g.gear.forEach((row, i) => {
    if (row.level < rowCap(g, i)) was = Math.min(was, legacyUpgradeCost(i, row));
    if (armoryHas(g, i)) was = Math.min(was, legacyTierPrice(i, row));
  });
  if (!Number.isFinite(was)) was = Math.max(...g.gear.map((row, i) => legacyUpgradeCost(i, row)));
  const gf = goldUnit(g) / Math.max(1, was);
  const ref = xpRefLevel(g), xf = levelCost(ref) / legacyLevelCost(ref);
  const sg = (n: number) => Math.max(0, Math.floor(n * gf)), sx = (n: number) => Math.max(0, Math.floor(n * xf));
  g.gold = sg(g.gold); g.goldTotal = sg(g.goldTotal);
  g.xp = sx(g.xp); g.xpTotal = sx(g.xpTotal);
  if (g.pending) { g.pending.gold = sg(g.pending.gold); g.pending.xp = sx(g.pending.xp); }
  for (const q of Object.values(g.iap.quotes ?? {})) { q.gold = sg(q.gold); q.xp = sx(q.xp); }
  g.econ = ECON_SCALE;
}

/** Read the save from storage, backing up a 1.0 (v2) save once before it is ever rewritten. */
export function loadSave(storage: { getItem(k: string): string | null; setItem(k: string, v: string): void }, now: number, place?: (region: number, seed: number) => WorldSave) {
  let raw: string | null = null;
  try { raw = storage.getItem(SAVE_KEY); } catch { /* unavailable storage: new game */ }
  try {
    if (raw && JSON.parse(raw)?.version === 2 && !storage.getItem(BACKUP_KEY)) storage.setItem(BACKUP_KEY, raw);
  } catch { /* backup is best effort; the original stays in place until the next save */ }
  return readSave(raw, now, place);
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

/** Live play (app in the foreground) pays this much more XP and gold per battle than idle time. */
export const ACTIVE_BONUS = 1.5;
