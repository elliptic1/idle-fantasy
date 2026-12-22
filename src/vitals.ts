// KO and healing between fights (Todd, 2026-12-11: "Final Fantasy rules"). Pure rules, shared by
// live play (world.ts), the offline walk (bigworld/offline.ts) and the sims; no DOM.
//
//  - No HP comes back by walking. Each hero keeps its own HP fraction between fights (g.vitals);
//    the old party pool g.hp is only a mirror of it (living heroes' HP / 4, KO'd count 0).
//  - A hero knocked out in a fight stays KO'd after it, at 0 HP, earning no XP, until revived:
//    Raise from a White Mage (field Raise needs Lv RAISE_LV and RAISE_MP of MP), a Phoenix Feather
//    (rare, pricey), a town church (a gold fee by level), a fairy spring / oasis, or a castle camp.
//  - Between fights healers cast Cure on the wounded with MP (MP_WALK regenerates slowly while
//    walking); potions are drunk by a hero in trouble when no Cure is coming; inns heal the living.
//  - Survivors drag the KO'd on a sled (sled.ts); the party walks DRAG_STEP slower per KO'd hero.
//  - A full wipe: the party wakes at the nearest camp (offline.ts respawnPoint), everyone back up, WIPE_GOLD of carried gold lost.
import { REST_AT, REST_RATE, REST_UNTIL, type Game } from './economy';   // (used inside functions only: economy imports this module)
import { ledger } from './analytics/ledger';
import { learnedAbilities } from './jobs/progression';
import { jobOf, type Ability } from './jobs/data';

export interface Vitals {
  /** HP fraction of each hero's max (0 when KO'd). */
  hp: number[];
  /** MP fraction (only healers spend it). */
  mp: number[];
  /** Knocked out: stays down after the fight until revived. */
  ko: boolean[];
}
export interface Bag { potions: number; feathers: number }

export const STARTER_POTIONS = 5;
export const STARTER_FEATHERS = 2;
/** Potions the party keeps stocked when it can afford them (bought in towns). */
export const POTION_STOCK = 5;
/** MP regenerated per second (fraction of max) while out of battle: five minutes from empty to full. */
export const MP_WALK = 1 / 300;
/** Field Cure: who counts as wounded, what it costs, the pause between one healer's casts. */
export const CURE_AT = 0.7, CURE_MP = 0.12, CURE_ALL_MP = 0.22, CAST_GAP = 2.5;
/** Field Raise: hero level, MP and the HP the raised hero gets up with. */
export const RAISE_LV = 8, RAISE_MP = 0.6, RAISE_HP = 0.3;
/** Potions: drunk below POTION_AT (no Cure coming), heal POTION_HEAL of max HP. */
export const POTION_AT = 0.35, POTION_HEAL = 0.5;
/** Phoenix Feather: revives at FEATHER_HP. */
export const FEATHER_HP = 0.5;
/** Living heroes' average HP below which the party turns for a healing spot (when it cannot heal itself). */
export const SEEK_HP = 0.45;
/** Badly hurt: no new fights by choice (living average HP, or this many KO'd). */
export const BAD_HP = 0.35, BAD_KO = 2;
/** Share of carried gold lost to a full wipe. */
export const WIPE_GOLD = 0.1;
/** Walking speed lost per KO'd hero on the sled (and a little more when the haulers are outnumbered). */
export const DRAG_STEP = 0.07, DRAG_OUTNUMBERED = 0.05;
/** Fairy spring / oasis cooldown (a spring used recently has not refilled yet). */
export const SPRING_COOLDOWN = 10 * 60_000;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The pool value syncPool last wrote, per vitals block (so a direct write to g.hp can be told apart). */
const mirrored = new WeakMap<Vitals, number>();

/**
 * The save's vitals, created on first use from the old pool (everyone at g.hp, nobody KO'd). Code
 * that still sets the pool g.hp directly (old paths, tools, tests) is honoured: the living heroes
 * are set to match it (KO'd heroes stay down; a pool of 0 is everyone down).
 */
export function vitalsOf(g: Game): Vitals {
  if (!g.vitals) {
    const h = clamp01(g.hp ?? 1);
    g.vitals = { hp: [h, h, h, h], mp: [1, 1, 1, 1], ko: [false, false, false, false] };
    if (h <= 0) { g.vitals.ko.fill(true); g.vitals.hp.fill(0); }
    mirrored.set(g.vitals, g.hp ?? 1);
    return g.vitals;
  }
  const v = g.vitals;
  // Only a write to g.hp since our last mirror counts (vitals edited directly are the truth).
  const last = mirrored.get(v);
  if (typeof g.hp === 'number' && Number.isFinite(g.hp) && last !== undefined && Math.abs(g.hp - last) > 1e-9) {
    const up = v.ko.filter(k => !k).length;
    if (g.hp <= 0) { v.ko.fill(true); v.hp.fill(0); }
    else if (up) {
      const each = clamp01(g.hp * 4 / up);
      for (let i = 0; i < 4; i++) if (!v.ko[i]) v.hp[i] = Math.max(0.01, each);
    } else { v.ko.fill(false); v.hp.fill(clamp01(g.hp)); }
    syncPool(g);
  } else if (last === undefined) mirrored.set(v, g.hp ?? 1);
  return v;
}
export function bagOf(g: Game): Bag {
  return g.bag ??= { potions: STARTER_POTIONS, feathers: STARTER_FEATHERS };
}

/** A stored vitals block, repaired (bad or missing fields -> full health). */
export function sanitizeVitals(v: unknown): Vitals | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const arr = (a: unknown, def: number) => Array.from({ length: 4 }, (_, i) => {
    const x = Array.isArray(a) ? a[i] : undefined;
    return typeof x === 'number' && Number.isFinite(x) ? clamp01(x) : def;
  });
  const ko = Array.from({ length: 4 }, (_, i) => Array.isArray(o.ko) && o.ko[i] === true);
  const hp = arr(o.hp, 1).map((h, i) => ko[i] ? 0 : h);
  // A "living" hero at 0 HP is KO'd; never all four (a wipe always ends at a camp).
  hp.forEach((h, i) => { if (h <= 0) ko[i] = true; });
  if (ko.every(Boolean)) { ko.fill(false); hp.fill(1); }
  return { hp, mp: arr(o.mp, 1), ko };
}
export function sanitizeBag(v: unknown): Bag | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(99, Math.floor(x))) : 0;
  return { potions: n(o.potions), feathers: n(o.feathers) };
}

/** Mirror the heroes into the old pool g.hp (KO'd count 0). */
export function syncPool(g: Game) {
  const v = g.vitals ?? vitalsOf(g);
  g.hp = v.ko.every(Boolean) ? 0 : v.hp.reduce((t, h, i) => t + (v.ko[i] ? 0 : h), 0) / 4;
  mirrored.set(v, g.hp);
  return g.hp;
}

export const koCount = (g: Game) => vitalsOf(g).ko.filter(Boolean).length;
export const livingOf = (g: Game) => [0, 1, 2, 3].filter(i => !vitalsOf(g).ko[i]);
/** Average HP of the living heroes (0 when none stands). */
export function livingHp(g: Game) {
  const v = vitalsOf(g), up = livingOf(g);
  return up.length ? up.reduce((t, i) => t + v.hp[i], 0) / up.length : 0;
}
/**
 * The campfire rest (FF's Tent; GB-137 draws it up close): a party worn below REST_AT stops and makes
 * camp until its standing heroes are back over REST_UNTIL. A rest is a stop, not walking regen, and
 * it raises nobody: the KO'd stay on the sled. Heals the living (HP and MP) by REST_RATE x dt each;
 * nobody casts or drinks at the fire. True when done.
 */
export function campRest(g: Game, dt: number): boolean {
  const v = vitalsOf(g);
  for (const i of livingOf(g)) { v.hp[i] = Math.min(1, v.hp[i] + REST_RATE * dt); v.mp[i] = Math.min(1, v.mp[i] + REST_RATE * dt); }
  syncPool(g);
  return livingHp(g) >= REST_UNTIL;
}
/** Worn enough to make camp (and someone is standing to make it). */
export const needsRest = (g: Game) => livingOf(g).length > 0 && livingHp(g) < REST_AT;

/** Share of a fight's XP the party earns: KO'd heroes earn none. */
export const xpShare = (g: Game) => livingOf(g).length / 4;

/** Walking speed with `ko` heroes on the sled behind `living` haulers (1 = no sled). */
export function dragSpeed(ko: number, living = 4 - ko) {
  if (ko <= 0) return 1;
  if (living <= 0) return 0;
  return Math.max(0.6, 1 - DRAG_STEP * ko - (ko > living ? DRAG_OUTNUMBERED : 0));
}

// ---- revive and heal ---------------------------------------------------------------------------

export function revive(g: Game, i: number, hp: number) {
  const v = vitalsOf(g);
  if (!v.ko[i]) return false;
  v.ko[i] = false;
  v.hp[i] = clamp01(Math.max(0.01, hp));
  syncPool(g);
  return true;
}

/**
 * Heal the party. `revive`: KO'd heroes get up too (church, spring, camp); otherwise only the living
 * are healed (inn, banquet). `mp`: MP refilled as well. Returns the heroes revived.
 */
export function restoreParty(g: Game, opts: { revive: boolean; mp?: boolean; hp?: number } = { revive: true }) {
  const v = vitalsOf(g), to = opts.hp ?? 1, revived: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (v.ko[i]) { if (!opts.revive) continue; v.ko[i] = false; revived.push(i); v.hp[i] = to; continue; }
    v.hp[i] = Math.max(v.hp[i], to);
  }
  if (opts.mp !== false) v.mp.fill(1);
  syncPool(g);
  return revived;
}

/** Fully healthy: nobody KO'd and every hero (nearly) full. */
export function allWell(g: Game) {
  const v = vitalsOf(g);
  return !v.ko.some(Boolean) && v.hp.every(h => h >= 0.995);
}

// ---- prices (gold, by average hero level) -------------------------------------------------------

const avgLevel = (g: Game) => g.heroes.reduce((t, h) => t + h.level, 0) / Math.max(1, g.heroes.length);
export const potionPrice = (g: Game) => Math.round(8 + 2 * avgLevel(g));
export const featherPrice = (g: Game) => Math.round(150 + 40 * avgLevel(g));
/** Church: raising one fallen hero (Lv 1: 16 G, Lv 5: 40 G, Lv 20: 130 G). */
export const churchFee = (g: Game, kos = koCount(g)) => kos * Math.round(10 + 6 * avgLevel(g));

function spend(g: Game, n: number, tag: string) {
  const paid = Math.max(0, Math.min(Math.floor(g.gold), Math.round(n)));
  if (!paid) return 0;
  g.gold -= paid;
  ledger('gold', -paid, tag, g.gold);
  return paid;
}

/**
 * The town church: the fallen are raised and everyone healed. A party that cannot pay the whole fee
 * pays what it has (the priest never turns the fallen away: no death spiral).
 */
export function church(g: Game) {
  const fee = churchFee(g);
  const paid = fee ? spend(g, fee, 'church') : 0;
  const revived = restoreParty(g, { revive: true });
  return { fee, paid, revived };
}

/** Restock potions (and one feather when gold is plentiful) in a town shop. */
export function restock(g: Game) {
  const b = bagOf(g), price = potionPrice(g);
  let potions = 0, feathers = 0, cost = 0;
  // The first two are bought with any gold on hand (a party should never walk out empty-handed);
  // the rest only while the purse stays twice the price.
  while (b.potions < POTION_STOCK && g.gold >= price * (b.potions < 2 ? 1 : 2)) { cost += spend(g, price, 'potion'); b.potions++; potions++; }
  const fp = featherPrice(g);
  if (b.feathers < 1 && g.gold >= fp * 4) { cost += spend(g, fp, 'feather'); b.feathers++; feathers++; }
  return { potions, feathers, cost };
}

/** HP the castle camp brings the fallen back with (below REST_AT: they rest at its fire, GB-137). */
export const WIPE_HP = 0.25;
/** A full wipe: WIPE_GOLD of the carried gold is lost; the castle camp brings everyone back, weak (WIPE_HP), MP full. */
export function wipePenalty(g: Game) {
  const lost = Math.floor(Math.max(0, g.gold) * WIPE_GOLD);
  if (lost) spend(g, lost, 'wipe');
  restoreParty(g, { revive: true, hp: WIPE_HP });
  return lost;
}

// ---- field care: Cure, Raise, potions and feathers between fights -------------------------------

export interface CareEvent { kind: 'cure' | 'cureAll' | 'raise' | 'potion' | 'feather'; by: number; target: number; amount: number }
/** Per-hero time until it may cast again (owned by the caller: World, offline walk). */
export interface CareClock { cd: number[] }
export const newCareClock = (): CareClock => ({ cd: [0, 0, 0, 0] });

const abilityOf = (g: Game, i: number, kind: Ability['kind']) =>
  learnedAbilities(g, i).filter(a => a.kind === kind).sort((a, b) => b.power - a.power)[0];
/** The hero can cast a heal out of battle (White Mage, Sage, Red Mage, Paladin...: a white heal learned). */
export const isHealer = (g: Game, i: number) => !!abilityOf(g, i, 'heal') || !!abilityOf(g, i, 'healAll');
/** The hero can Raise out of battle: a raise learned and Lv RAISE_LV. */
export const canRaise = (g: Game, i: number) => g.heroes[i].level >= RAISE_LV && !!abilityOf(g, i, 'raise');

/** A living healer will be able to fix this soon (MP for a Cure / Raise now or after a short walk). */
function raiserComing(g: Game) {
  const v = vitalsOf(g);
  return [0, 1, 2, 3].some(i => !v.ko[i] && canRaise(g, i));
}

/**
 * `dt` seconds out of battle (walking, or standing): MP trickles back, healers Cure the wounded and
 * Raise the fallen, and potions / feathers are used when nothing better is coming. No HP regenerates.
 */
export function fieldCare(g: Game, dt: number, clock: CareClock): CareEvent[] {
  const v = vitalsOf(g), out: CareEvent[] = [], bag = bagOf(g);
  for (let i = 0; i < 4; i++) {
    clock.cd[i] = Math.max(0, clock.cd[i] - dt);
    if (!v.ko[i]) v.mp[i] = Math.min(1, v.mp[i] + MP_WALK * dt);
  }
  const living = () => [0, 1, 2, 3].filter(i => !v.ko[i]);
  if (!living().length) return out;
  for (const h of living()) {
    if (clock.cd[h] > 0) continue;
    const mag = Math.max(0.5, jobOf(g.heroes[h].job).mag);
    // Raise first: a fallen ally (another healer before anyone else).
    const raise = abilityOf(g, h, 'raise');
    const down = [0, 1, 2, 3].filter(i => v.ko[i]).sort((a, b) => Number(isHealer(g, b)) - Number(isHealer(g, a)));
    if (down.length && raise && canRaise(g, h) && v.mp[h] >= RAISE_MP) {
      const t = down[0];
      v.mp[h] -= RAISE_MP;
      v.ko[t] = false; v.hp[t] = clamp01(Math.max(RAISE_HP, raise.power * 0.5));
      out.push({ kind: 'raise', by: h, target: t, amount: v.hp[t] });
      clock.cd[h] = CAST_GAP;
      continue;
    }
    const hurt = living().filter(i => v.hp[i] < CURE_AT).sort((a, b) => v.hp[a] - v.hp[b]);
    if (!hurt.length) continue;
    const all = abilityOf(g, h, 'healAll'), one = abilityOf(g, h, 'heal');
    if (all && hurt.length >= 2 && v.mp[h] >= CURE_ALL_MP) {
      v.mp[h] -= CURE_ALL_MP;
      const amt = Math.max(0.2, all.power * mag);
      for (const i of living()) { const a = Math.min(1 - v.hp[i], amt); v.hp[i] += a; if (a > 0) out.push({ kind: 'cureAll', by: h, target: i, amount: a }); }
      clock.cd[h] = CAST_GAP;
    } else if (one && v.mp[h] >= CURE_MP) {
      const t = hurt[0], a = Math.min(1 - v.hp[t], Math.max(0.25, one.power * mag));
      v.mp[h] -= CURE_MP; v.hp[t] += a;
      out.push({ kind: 'cure', by: h, target: t, amount: a });
      clock.cd[h] = CAST_GAP;
    }
  }
  // Potions: a hero in trouble drinks one when no Cure is coming (no healer up with the MP for one).
  const cureReady = living().some(h => isHealer(g, h) && v.mp[h] >= CURE_MP);
  for (const i of living()) {
    if (bag.potions <= 0 || v.hp[i] >= POTION_AT || (cureReady && v.hp[i] > 0.15)) continue;
    const a = Math.min(1 - v.hp[i], POTION_HEAL);
    v.hp[i] += a; bag.potions--;
    out.push({ kind: 'potion', by: i, target: i, amount: a });
  }
  // Phoenix Feather, when no living hero can Raise: for a real need (the healer is the one down, or two
  // or more are down), or for anyone while a spare is left (the last one is kept for a real need).
  const down = [0, 1, 2, 3].filter(i => v.ko[i]);
  if (bag.feathers > 0 && down.length && !raiserComing(g)) {
    const healerDown = down.find(i => isHealer(g, i));
    const t = healerDown ?? (down.length >= BAD_KO || bag.feathers >= 2 ? down[0] : -1);
    if (t >= 0) {
      bag.feathers--;
      v.ko[t] = false; v.hp[t] = FEATHER_HP;
      out.push({ kind: 'feather', by: living()[0] ?? t, target: t, amount: FEATHER_HP });
    }
  }
  syncPool(g);
  return out;
}

/**
 * Does the party need a healing spot (church, inn, spring, camp)? 'ko': a hero is down and no living
 * hero can Raise; 'hurt': the living are low and nothing left to heal them with (no MP for a Cure, no potions).
 */
export function needsCare(g: Game): 'ko' | 'hurt' | null {
  const v = vitalsOf(g);
  if (v.ko.some(Boolean) && !raiserComing(g)) return 'ko';
  if (livingHp(g) < SEEK_HP) {
    const cure = livingOf(g).some(h => isHealer(g, h) && v.mp[h] >= CURE_MP);
    if (!cure && bagOf(g).potions <= 0) return 'hurt';
  }
  return null;
}

/** Badly hurt: the party starts no fight by choice (it still fights when caught). */
export const badlyHurt = (g: Game) => koCount(g) >= BAD_KO || livingHp(g) < BAD_HP;

/**
 * Spread `pool` (a fraction of the whole party's HP, as economy.fightDamage gives it) over the living
 * heroes the way foes hit: blow by blow on one hero at a time (KOs happen before a wipe). For the
 * offline walk and the sims; live fights use jobs/battle.ts. `rnd` gives 0..1.
 */
export function takeHits(g: Game, pool: number, rnd: () => number, blow = 0.35) {
  const v = vitalsOf(g);
  let left = Math.max(0, pool) * 4;   // in hero-HP units
  while (left > 1e-9) {
    const up = [0, 1, 2, 3].filter(i => !v.ko[i]);
    if (!up.length) break;
    const t = up[Math.min(up.length - 1, Math.floor(rnd() * up.length))];
    const hit = Math.min(left, blow * (0.6 + 0.8 * rnd()));
    left -= hit;
    v.hp[t] -= hit;
    if (v.hp[t] <= 1e-6) { v.hp[t] = 0; v.ko[t] = true; }
  }
  syncPool(g);
  return v.ko.every(Boolean);
}
