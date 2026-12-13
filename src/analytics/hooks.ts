// One-line analytics hooks for world.ts / main.ts. Each reads what it needs from the save / world
// (probe.ts), logs through the typed API, and swallows any error: analytics never breaks the game.
import { gearLevel, jobs, type Game } from '../economy';
import { rarityOf } from '../treasure';
import { analytics } from './index';
import * as M from './metrics';
import { fightEnd, fightFacts, gearRowLevels, zoneOf, type WorldView } from './probe';

const safe = (fn: () => void) => { try { fn(); } catch { /* never into the game */ } };
const jobOfRow = (g: Game, row: number) => jobs[g.heroes[Math.floor(row / 3)]?.job ?? 0]?.name ?? 'unknown';
const score = (g: Game) => M.gearScore(gearRowLevels(g));
const rarity = (tier: number) => M.slugify(rarityOf(tier).name);

/** Where a found item came from, by its reveal text (world.ts dropLoot `source`). */
export function lootSource(text: string): string {
  return /^Dropped by/.test(text) ? 'battle' : /^Treasure of/.test(text) ? 'rare' : /^Guarded by/.test(text) ? 'guardian'
    : /^From a treasure chest/.test(text) ? 'chest' : /^Chest on/.test(text) ? 'dungeon_chest' : /^Hidden in/.test(text) ? 'castle' : 'other';
}

type Foe = Parameters<typeof fightFacts>[2];
type BattleLike = { elapsed: number; sim: number; dealt: number };

export const tele = {
  battleStart(g: Game, w: WorldView, foe: Foe, danger: number, ambush: boolean) {
    safe(() => analytics.battleStart(fightFacts(g, w, foe, danger, ambush)));
  },
  /** Call BEFORE jobs.end(): it reads who is still standing. */
  battleEnd(w: WorldView, b: BattleLike, won: boolean, why?: 'fled' | 'wiped') {
    safe(() => analytics.battleEnd(won ? 'win' : why === 'fled' ? 'flee' : 'lose', why === 'fled' ? 'thief_escape' : why ?? 'out_of_rounds', fightEnd(w, b, won)));
  },
  /** Every hero fell (b = the fight, if any). */
  wipe(w: WorldView, b: BattleLike | null) {
    safe(() => {
      analytics.partyWipe(b ? 'battle' : 'other');
      if (b) analytics.battleEnd('lose', 'wiped', fightEnd(w, b, false));
    });
  },
  revive(source: 'camp' | 'rally_gems', cause = 'wiped') { safe(() => analytics.partyRevive(source, cause)); },
  itemFound(g: Game, row: number, tier: number, r: { equipped: boolean; stashed: boolean; gold: number }, sourceText: string) {
    safe(() => analytics.itemFound({ row, tier, rarity: rarityOf(tier).name, source: lootSource(sourceText), outcome: r.stashed ? 'stashed' : r.equipped ? 'equipped' : 'salvaged', gold: r.gold, job: jobOfRow(g, row), gearScore: score(g) }));
  },
  chest(g: Game, reward: 'gold' | 'item' | 'gold_gem', amount: number, source: 'overworld' | 'dungeon', tier?: number) {
    safe(() => { const w = analytics.where(); analytics.log('chest_open', { reward_type: reward, amount: Math.round(amount), item_rarity: tier ? rarity(tier) : undefined, source, zone: w.zone, level: w.level, party_level: w.party_level }); });
  },
  tapToFight(g: Game, w: WorldView, foe: Foe, danger: number, rare: boolean) {
    safe(() => { const f = fightFacts(g, w, foe, danger, false); analytics.log('tap_to_fight', { enemy_id: f.enemy_id, zone: f.zone, threat_band: f.threat_band, enemy_level: f.enemy_level, party_level: f.party_level, source: rare ? 'rare' : 'wild' }); });
  },
  armoryVisit(g: Game, tier: number, outcome: string) {
    safe(() => { const w = analytics.where(); analytics.log('armory_visit', { armory_id: `armory_t${tier}`, zone: w.zone, gold_balance: Math.floor(g.gold), outcome, level: w.level, gear_score: score(g) }); });
  },
  /** A tier bought (call after the purchase; `before` = gear score before it). */
  armoryBuy(g: Game, row: number, tier: number, price: number, source: 'manual' | 'auto' | 'offer', before: number) {
    safe(() => analytics.log('armory_purchase', {
      armory_id: `armory_t${tier}`, price: Math.round(price), gear_id: M.gearId(row, tier), item_rarity: rarity(tier), item_slot: M.itemSlot(row),
      job: M.jobKey(jobOfRow(g, row)), balance_after: Math.floor(g.gold), gear_score: score(g), gear_score_before: before, source, level: analytics.where().level,
    }));
  },
  gearScore: (g: Game) => { try { return score(g); } catch { return 0; } },
  equip(g: Game, row: number, before: number, outcome: 'manual' | 'auto') {
    safe(() => analytics.equip({ row, tier: g.gear[row].tier, rarity: rarityOf(g.gear[row].tier).name, job: jobOfRow(g, row), before, after: score(g), outcome }));
  },
  gearUpgrade(g: Game, row: number | null, price: number, count: number, source: 'single' | 'best') {
    safe(() => analytics.log('gear_upgrade', {
      price: Math.round(price), gear_id: row === null ? undefined : M.gearId(row, g.gear[row].tier), item_slot: row === null ? 'multiple' : M.itemSlot(row),
      job: row === null ? undefined : M.jobKey(jobOfRow(g, row)), level: row === null ? undefined : gearLevel(g.gear[row]), amount: count, source,
      gear_score: score(g), balance_after: Math.floor(g.gold),
    }));
  },
  zone: (w: WorldView) => { try { return zoneOf(w).zone; } catch { return 'unknown'; } },
};
