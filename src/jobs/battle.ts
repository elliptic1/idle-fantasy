// Per-fight job layer (docs/jobs-design.md §5): hero HP, statuses, cooldowns, foe turns and the
// effect of each AI choice. world.ts still decides when heroes act, the fight timer and rewards;
// it asks act() what a hero does and foeStep() when the foe strikes.
import { armorGuard, eff, partyPower, type Game } from '../economy';
import type { Element, Spell } from '../content';
import { ARMOR_CLASS_DAMAGE, isSpell, jobOf, rankedName, type Ability } from './data';
import { isMagic } from '../content';
import { chooseAction, PRIMARY_HEALERS, type BattleSnapshot, type Choice } from './ai';
import { learnedAbilities, skillIndex } from './progression';
import { isPromoted, jobRank } from './state';
import { hash32, vfxForAbility, vfxForSkill, type SpellPlan } from './vfx/gen';
import { vfxReduced } from './vfx/settings';
import { ownElementOf, terrainElement, weaknessOf } from './weakness';
import { STEAL_RATE, STEAL_SKIP_HP, stealable, stealChance } from './steal';
import { syncPool, vitalsOf } from '../vitals';

export interface FoeInfo { boss: boolean; guardian: boolean; size: number; family: string; level: number; seed: number; biome: number; atSea: boolean }
export interface ActInput {
  /** attack(g, i) */
  atk: number;
  crit: boolean;
  /** 0.9..1.1 damage roll */
  roll: number;
  /** Hero-level skill due this action (every 4th), or null. */
  special: Spell | null;
  /** Base gold of one steal from the target foe (steal.ts stealGold); x the ability's power. */
  foeGold: number;
  /** [steal] Which group member the hero faces (default 0), its level and its own HP fraction. */
  foeIndex?: number;
  foeLevel?: number;
  foeMemberHpFrac?: number;
  /** HP left on the foe this hero would hit (finishing-blow scoring); omit if unknown. */
  foeHp?: number;
}
export interface ActOut {
  /** Hero is down (or the fight is over): no action. */
  skip: boolean;
  /** Damage dealt to the foe (already summed over hits). */
  dmg: number;
  hits: number;
  /** Name to show (ability / skill), or null for a plain hit. */
  name: string | null;
  element: Element | null;
  /** True for turns that do not hit the foe (heals, buffs, steal, leap take-off). */
  support: boolean;
  heals: { target: number; amount: number }[];
  raised: number[];
  gold: number;
  flee: boolean;
  /** HP fraction the hero paid (Dark Knight). */
  selfCost: number;
  weak: boolean;
  choice: Choice['rule'];
  /** A spell (cast pose, magic burst); false for weapon skills, ki, songs, dances, dark sword. */
  spell: boolean;
  /** Procedural cast effect for spells (docs §14); absent for everything else. */
  vfx?: SpellPlan;
  /** [ai] Cover: the ally this hero now guards (for the shield effect). */
  coverTarget?: number;
  /** [steal] A steal attempt: 'hit' (out.gold paid) or 'miss'. */
  steal?: 'hit' | 'miss';
}
export interface FoeHit { target: number; frac: number; covered: boolean; ko: boolean; blocked: boolean }

export const FOE_EVERY = 2.6;
/** Attack-spell kinds a variety spell (data.ts Ability.alt) may stand in for. */
const SWAP_KINDS: ReadonlySet<string> = new Set(['magic', 'summon', 'lore', 'terrain']);
const SIZE_THREAT = [1, 1, 1.6, 1.3];

const hash = (a: number, b: number, c: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
};

/** Expected HP fraction a foe hit takes from an average hero (docs §5). */
export function foeThreat(level: number, power: number, size: number, guardian: boolean) {
  const s = guardian ? SIZE_THREAT[3] : SIZE_THREAT[Math.max(1, Math.min(2, size))];
  return Math.min(1.5, 0.12 * 3.4 ** (eff(level) - eff(power)) * s);
}

export class JobBattle {
  /** HP fraction per hero (kept between fights). */
  readonly hp = [1, 1, 1, 1];
  readonly down = [false, false, false, false];
  readonly airborne = [false, false, false, false];
  private readonly jumpPower = [0, 0, 0, 0];
  private readonly cds: Record<string, number>[] = [{}, {}, {}, {}];
  /** The attack spell each hero cast last (kept between fights, so a new fight opens with a different one). */
  private readonly lastCast: (string | undefined)[] = [undefined, undefined, undefined, undefined];
  foe: FoeInfo | null = null;
  threat = 0;
  protectTurns = 0; protectK = 0.6;
  hasteT = 0; hasteK = 1.25;
  slowT = 0; slowK = 1.35;
  songT = 0; songK = 1.2;
  coverBy = -1; coverTurns = 0; coverK = 0.7;
  /** Some foe was robbed this fight. */
  stolen = false;
  /** [steal] Per group member: robbed already, attempts so far (a miss leaves it stealable). */
  readonly robbed = [false, false, false, false, false, false, false, false];
  readonly stealTries = [0, 0, 0, 0, 0, 0, 0, 0];
  private foeTimer = 0;
  /** Pool damage (fraction of party HP) since the last foe turn, when world.ts drives g.hp. */
  private acc = 0;
  private foeTurns = 0;
  private turns = 0;
  /** [ai] This round: heroes who already acted, allies already healed (intent reservation). */
  private readonly acted = [false, false, false, false];
  private reserved: number[] = [];
  /** [ai] The boss is winding up a telegraphed blow (world.ts sets it on the wind-up turn). */
  telegraph = false;

  /** [ai] A new round starts: everyone may act again, heal reservations clear. */
  newRound() { this.acted.fill(false); this.reserved = []; }
  /** [analytics] Ability uses this fight, by ability id (battle_win / ability_use rollups). */
  uses: Record<string, number> = {};

  begin(g: Game, foe: FoeInfo) {
    this.foe = foe;
    this.acc = 0;
    this.uses = {};
    // Start from each hero's own HP (vitals.ts, FF rules): the KO'd stay down until raised.
    this.load(g);
    this.threat = foeThreat(foe.level, partyPower(g), foe.size, foe.guardian);
    this.protectTurns = this.hasteT = this.slowT = this.songT = this.coverTurns = 0;
    this.coverBy = -1;
    this.stolen = false;
    this.robbed.fill(false);
    this.stealTries.fill(0);
    this.foeTimer = 0;
    this.foeTurns = 0;
    this.turns = 0;
    this.telegraph = false;
    this.newRound();
    this.airborne.fill(false);
    this.jumpPower.fill(0);
    for (const c of this.cds) for (const k of Object.keys(c)) delete c[k];
  }

  /** Copy each hero's HP and KO from the save (vitals.ts): before a fight, and for the bars outside one. */
  load(g: Game) {
    const v = vitalsOf(g);
    for (let i = 0; i < 4; i++) { this.down[i] = v.ko[i]; this.hp[i] = v.ko[i] ? 0 : Math.max(0.01, v.hp[i]); }
  }

  /**
   * After the fight (2026-12-11, FF rules): nobody gets up by themselves. With the game given, each
   * hero's HP and KO go back to the save (vitals.ts); the KO'd stay down until raised or revived.
   */
  end(g?: Game) {
    const was = this.foe;
    this.foe = null;
    this.airborne.fill(false);
    if (g && was) this.store(g);
  }
  /** Write each hero's HP and KO to the save (vitals.ts) and mirror the pool g.hp. */
  store(g: Game) {
    const v = vitalsOf(g);
    for (let i = 0; i < 4; i++) { v.ko[i] = this.down[i]; v.hp[i] = this.down[i] ? 0 : Math.max(0.01, Math.min(1, this.hp[i])); }
    syncPool(g);
  }

  wiped() { return this.down.every(Boolean); }
  /** Average party HP 0..1 (for §4.5's pool / the HUD). */
  partyHp() { return this.hp.reduce((t, h, i) => t + (this.down[i] ? 0 : h), 0) / 4; }
  /** Multiplier on the pool's damage rate: Ward/Shield Wall (protect) and Drag (slow). */
  painScale() { return (this.protectTurns > 0 ? this.protectK : 1) / (this.slowT > 0 ? this.slowK : 1); }
  /** Party speed multiplier from haste (divide intervals by this). */
  speed() { return this.hasteT > 0 ? this.hasteK : 1; }

  /** Seconds tick inside a fight (statuses that last by time). */
  step(dt: number) {
    this.hasteT = Math.max(0, this.hasteT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    this.songT = Math.max(0, this.songT - dt);
  }

  snapshot(g: Game, i: number, learned = learnedAbilities(g, i)): BattleSnapshot {
    const f = this.foe!;
    return {
      self: i,
      allies: this.hp.map((hp, k) => ({ hp, down: this.down[k], airborne: this.airborne[k] })),
      learned,
      cooldowns: this.cds[i],
      foe: { hpFrac: 1, boss: f.boss || f.guardian, weak: weaknessOf(f.family), own: ownElementOf(f.family), terrain: terrainElement(f.biome, f.atSea) },
      status: { protect: this.protectTurns > 0, haste: this.hasteT > 0, slow: this.slowT > 0, song: this.songT > 0, cover: this.coverTurns > 0 && this.coverBy >= 0, stolen: this.stolen },
      threat: this.threat,
      telegraph: this.telegraph,
      reserved: this.reserved.slice(),
      healerReady: this.healerReady(g, i),
      mag: jobOf(g.heroes[i].job).mag,
      seed: hash(f.seed, this.turns, i),
    };
  }

  /** [ai] Another primary healer (White Mage / Sage) is up, has a heal ready and has not acted this round. */
  private healerReady(g: Game, self: number) {
    for (let k = 0; k < 4; k++) {
      if (k === self || this.down[k] || this.airborne[k] || this.acted[k]) continue;
      if (!PRIMARY_HEALERS.includes(jobOf(g.heroes[k].job).id)) continue;
      if (learnedAbilities(g, k).some(a => (a.kind === 'heal' || a.kind === 'healAll') && (this.cds[k][a.id] ?? 0) <= 1)) return true;
    }
    return false;
  }

  /** Hero i acts. foeHpFrac is the foe's HP before this action. */
  act(g: Game, i: number, input: ActInput, foeHpFrac: number): ActOut {
    const out: ActOut = { skip: false, dmg: 0, hits: 1, name: null, element: null, support: false, heals: [], raised: [], gold: 0, flee: false, selfCost: 0, weak: false, choice: 'attack', spell: false };
    if (!this.foe || this.down[i]) { out.skip = true; return out; }
    this.turns++;
    this.acted[i] = true;
    const job = jobOf(g.heroes[i].job);
    const c = this.cds[i];
    for (const k of Object.keys(c)) c[k] = Math.max(0, c[k] - 1);
    if (this.songT > 0) { const add = Math.min(1 - this.hp[i], 0.03); this.hp[i] += add; if (add > 0) out.heals.push({ target: i, amount: add }); }

    const base = input.atk * input.roll * (input.crit ? 2 : 1) * (this.songT > 0 ? this.songK : 1) * (job.berserk ? 1.5 : 1);
    const weak = weaknessOf(this.foe.family);
    const hit = (power: number, el: Element | null | undefined, hits = 1, mag = 1) => {
      out.element = el ?? null;
      out.hits = hits;
      out.weak = !!el && weak.includes(el);
      out.dmg = Math.max(1, Math.round(base * power * hits * mag * (out.weak ? 1.5 : 1)));
    };

    // A Dragoon in the air lands this turn.
    if (this.airborne[i]) {
      this.airborne[i] = false;
      out.name = 'Dive';
      out.choice = 'jump';
      hit(this.jumpPower[i], null);
      return out;
    }

    const snap = this.snapshot(g, i);
    snap.foe.hpFrac = foeHpFrac;
    // [steal] Something to steal from the foe in front, it is not nearly dead, and this is one of
    // the ~30% of turns a steal is considered (so the thief still fights most turns).
    const fi = Math.max(0, Math.min(this.robbed.length - 1, input.foeIndex ?? 0));
    const memberHp = input.foeMemberHpFrac ?? foeHpFrac;
    const gate = hash(this.foe.seed, this.turns, i + 97) % 1000 < STEAL_RATE * 1000;
    snap.status.stolen = !(stealable(this.robbed[fi], this.stealTries[fi]) && gate && memberHp > STEAL_SKIP_HP);
    if (input.foeHp && input.foeHp > 0) snap.hitFrac = base / input.foeHp;
    const choice = chooseAction(job, snap);
    out.choice = choice.rule;
    let ab: Ability | undefined = choice.ability;
    // Variety: a spell the hero knows that hits no harder may be cast in its place (not the one it cast last),
    // on the chosen spell's cooldown. Same turns, same or less damage, a different spell to watch.
    if (ab && SWAP_KINDS.has(ab.kind)) {
      const force = (a: Ability, el: Element | null | undefined) => a.power * (a.hits ?? 1) * (el && weak.includes(el) ? 1.5 : 1);
      const top = force(ab, choice.element ?? ab.element), first = ab;
      const pool = [first, ...snap.learned.filter(a => a.alt && force(a, a.element) <= top && (c[a.id] ?? 0) <= 0)];
      const fresh = pool.filter(a => a.id !== this.lastCast[i]);
      const pick = (fresh.length ? fresh : pool)[hash(this.foe.seed, this.turns, i + 53) % (fresh.length || pool.length)];
      if (pick !== first) { c[first.id] = first.cd; ab = pick; choice.element = pick.element; out.choice = pick.kind; }
      this.lastCast[i] = ab.id;
    }
    if (ab) this.uses[ab.id] = (this.uses[ab.id] ?? 0) + 1;   // [analytics]
    if (!ab) {
      // Plain attack, or the hero-level skill every 4th action (as in 1.0).
      if (input.special) {
        out.name = input.special.name;
        out.spell = job.magic.base.length > 0 && isMagic(input.special.element);   // only mages cast their hero-level skill
        hit(input.special.power, input.special.element);
        if (out.spell) out.vfx = vfxForSkill(input.special, skillIndex(g, i, input.special), { rank: jobRank(g, i), promoted: isPromoted(g, i), seed: hash32(this.foe.seed, this.turns, i), reduced: vfxReduced() });
      }
      else hit(1, null);
      return out;
    }
    c[ab.id] = ab.cd;
    out.name = rankedName(ab, g.heroes[i].level);
    out.spell = isSpell(ab);
    const mag = job.mag;
    switch (ab.kind) {
      case 'strike': hit(ab.power, ab.element, ab.hits ?? 1); break;
      case 'magic': case 'summon': hit(ab.power, ab.element, ab.hits ?? 1, mag); break;
      case 'lore': case 'terrain': hit(ab.power, choice.element, 1, mag); break;
      case 'drain': {
        hit(ab.power, ab.element);
        const heal = Math.min(1 - this.hp[i], 0.08 + 0.06 * ab.power);
        this.hp[i] += heal;
        out.heals.push({ target: i, amount: heal });
        break;
      }
      case 'sacrifice': {
        const cost = Math.min(0.12, Math.max(0, this.hp[i] - 0.05));
        this.hp[i] -= cost;
        out.selfCost = cost;
        hit(ab.power, ab.element);
        break;
      }
      case 'jump':
        this.airborne[i] = true;
        this.jumpPower[i] = ab.power;
        out.support = true;
        break;
      case 'dance': {
        const r = hash(this.foe.seed, this.turns, i) % 3;
        if (r === 0) { out.support = true; out.name = `${ab.name}: Mending`; this.healAll(0.2 * mag, out); }
        else if (r === 1) { out.support = true; out.name = `${ab.name}: Rousing`; this.songT = 8; this.songK = 1.2; }
        else hit(ab.power, 'slash');
        break;
      }
      case 'heal': {
        out.support = true;
        const t = choice.target ?? i;
        const amount = Math.min(1 - this.hp[t], ab.power * mag);
        this.hp[t] += amount;
        out.heals.push({ target: t, amount });
        this.reserved.push(t);
        break;
      }
      case 'chakra': {
        out.support = true;
        const amount = Math.min(1 - this.hp[i], ab.power + 0.05);
        this.hp[i] += amount;
        out.heals.push({ target: i, amount });
        break;
      }
      case 'healAll': out.support = true; this.healAll(ab.power * mag, out); this.reserved.push(0, 1, 2, 3); break;
      case 'raise': {
        out.support = true;
        const t = choice.target!;
        this.down[t] = false;
        this.hp[t] = Math.min(1, ab.power * Math.max(1, mag * 0.8));
        out.raised.push(t);
        out.heals.push({ target: t, amount: this.hp[t] });
        break;
      }
      case 'protect': out.support = true; this.protectTurns = 4; this.protectK = ab.power; break;
      case 'haste': out.support = true; this.hasteT = 6; this.hasteK = ab.power; break;
      case 'slow': out.support = true; this.slowT = 6; this.slowK = ab.power; break;
      case 'song': out.support = true; this.songT = 8; this.songK = ab.power; break;
      case 'steal': {
        out.support = true;
        this.stealTries[fi]++;
        const h = g.heroes[i];
        const p = stealChance(h.level, input.foeLevel ?? this.foe.level, job.spd);
        if (hash(this.foe.seed, this.turns, i + 211) % 1000 < p * 1000) {
          this.robbed[fi] = true;
          this.stolen = true;
          out.steal = 'hit';
          out.gold = Math.max(1, Math.round(input.foeGold * ab.power));
        } else out.steal = 'miss';
        break;
      }
      case 'flee': out.support = true; out.flee = true; break;
      case 'cover': out.support = true; this.coverBy = i; this.coverTurns = 3; this.coverK = ab.power; out.coverTarget = choice.target; break;
    }
    if (out.spell) out.vfx = vfxForAbility(ab, { rank: jobRank(g, i), heroLevel: g.heroes[i].level, promoted: isPromoted(g, i), seed: hash32(this.foe.seed, this.turns, i), element: out.element, reduced: vfxReduced() }) ?? undefined;
    return out;
  }

  private healAll(amount: number, out: ActOut) {
    for (let t = 0; t < 4; t++) {
      if (this.down[t]) continue;
      const a = Math.min(1 - this.hp[t], amount);
      this.hp[t] += a;
      out.heals.push({ target: t, amount: a });
    }
  }

  /** Advance the foe's clock; returns a hit when the foe takes its turn. */
  foeStep(g: Game, dt: number, pain?: number): FoeHit | null {
    if (!this.foe) return null;
    if (pain !== undefined) this.acc += pain;
    this.foeTimer += dt / (this.slowT > 0 ? this.slowK : 1);
    if (this.foeTimer < FOE_EVERY) return null;
    this.foeTimer -= FOE_EVERY;
    return this.land(g, pain !== undefined);
  }

  /**
   * [groups] A foe's turn in world.ts's FF-style rounds: `pain` (fraction of the party HP pool,
   * already scaled by painScale()) lands on one hero right away, with Cover and Ward as in foeStep.
   */
  foeTurn(g: Game, pain: number, cap = 1): FoeHit | null {
    if (!this.foe) return null;
    this.acc += pain;
    return this.land(g, true, -1, cap);
  }

  /**
   * A boss's area attack: `painEach` (pool fraction per hero share) lands on every standing hero
   * (no Cover: it hits everyone). Returns one hit per hero struck.
   */
  foeTurnAll(g: Game, painEach: number, cap = 1): FoeHit[] {
    if (!this.foe) return [];
    const out: FoeHit[] = [];
    for (const t of [0, 1, 2, 3].filter(k => !this.down[k] && !this.airborne[k])) {
      this.acc = painEach;
      const hit = this.land(g, true, t, cap);
      if (hit) out.push(hit);
    }
    return out;
  }

  private land(g: Game, pool: boolean, forced = -1, cap = 1): FoeHit | null {
    if (!this.foe) return null;
    const targets = [0, 1, 2, 3].filter(k => !this.down[k] && !this.airborne[k]);
    if (!targets.length) return null;
    let target = forced >= 0 ? forced : targets[hash(this.foe.seed, this.foeTurns++, 7) % targets.length];
    let covered = false;
    if (forced < 0 && this.coverTurns > 0 && this.coverBy >= 0 && this.coverBy !== target && !this.down[this.coverBy] && !this.airborne[this.coverBy] && this.hp[target] < 0.5) {
      target = this.coverBy;
      covered = true;
      this.coverTurns--;
    }
    const job = jobOf(g.heroes[target].job);
    const blocked = this.protectTurns > 0;
    // Pool mode: the pool damage since the last turn lands on one hero (x4: one of four shares);
    // protect already scaled the pool via painScale(). Standalone mode uses the threat estimate.
    let frac = (pool ? this.acc * 4 : this.threat) * ARMOR_CLASS_DAMAGE[job.armorClass] / job.hp * armorGuard(g, target, this.foe.level);
    this.acc = 0;
    if (covered) frac *= this.coverK;
    if (blocked) { if (!pool) frac *= this.protectK; this.protectTurns--; }
    frac = Math.min(frac, cap);   // economy.ONE_SHOT_CAP: no one-shot from full HP at a fair match
    this.hp[target] = Math.max(0, this.hp[target] - frac);
    const ko = this.hp[target] <= 1e-6;
    if (ko) { this.hp[target] = 0; this.down[target] = true; if (this.coverBy === target) this.coverTurns = 0; }
    return { target, frac, covered, ko, blocked };
  }
}

/** Display HP of hero i (numbers for the floating text; the sim works in fractions). */
export function heroMaxHp(g: Game, i: number) {
  const h = g.heroes[i];
  return Math.round((60 + 14 * (h.level - 1)) * jobOf(h.job).hp);
}
