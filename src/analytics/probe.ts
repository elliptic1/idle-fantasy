// Reads the live save and world into the analytics shapes (Probe, FightFacts). The only analytics
// file that knows the game's internals; call sites stay one line. Pure maths lives in metrics.ts.
import { gearLevel, jobs, partyPower, type Game } from '../economy';
import { BIOME, displayLevel, levelOf } from '../bigworld/gen';
import { gemCount } from '../gems';
import { foeName } from '../art';
import * as M from './metrics';
import type { FightEnd, FightFacts, Probe } from './game';

const BIOME_NAMES: Record<number, string> = Object.fromEntries(Object.entries(BIOME).map(([k, v]) => [v, k.toLowerCase()]));

/** What World exposes for analytics (World.analyticsWhere + jobs + fighting). */
export interface WorldView {
  readonly analyticsWhere: { palette: number; danger: number; home: boolean; sea: boolean; inside: string | null };
  readonly fighting: boolean;
  readonly jobs: { readonly hp: readonly number[]; readonly down: readonly boolean[]; partyHp(): number; readonly uses?: Record<string, number> };
}

export function zoneOf(w: WorldView): { zone: string; band: number } {
  const a = w.analyticsWhere;
  // GA4 zone keys stay in steps of 5 (Lv 1-4 as is) so the monster levels' 60 rings do not blow up the key space.
  const lv = displayLevel(a.danger), band = lv < 5 ? lv : 5 * Math.round(lv / 5);
  return { zone: M.zoneKey({ biome: BIOME_NAMES[a.palette] ?? 'unknown', bandLevel: band, home: a.home, sea: a.sea, inside: a.inside }), band };
}

export const jobNames = (g: Game) => g.heroes.map(h => jobs[h.job]?.name ?? 'unknown');
export const gearRowLevels = (g: Game) => g.gear.map(r => gearLevel(r));
/** The party's own level for threat labels (glyphs.dangerTier uses levelOf(power)). */
export const powerLevel = (g: Game) => levelOf(partyPower(g));

/** Build the Probe main.ts installs. `ui()` names the open sheet ('' = the world). */
export function makeProbe(g: () => Game, w: () => WorldView, ui: () => string): () => Probe {
  return () => {
    const game = g(), world = w();
    const { zone, band } = zoneOf(world);
    const panel = ui();
    const inside = world.analyticsWhere.inside;
    return {
      heroLevels: game.heroes.map(h => h.level),
      jobNames: jobNames(game),
      gearRowLevels: gearRowLevels(game),
      gold: game.gold,
      gems: gemCount(game),
      zone, zoneBand: band,
      threat: M.threatBand(band, powerLevel(game)),
      partyAlive: world.jobs.down.filter(d => !d).length,
      state: panel ? `sheet_${panel}` : world.fighting ? 'battle' : inside ? inside : 'walking',
      payer: (game.iap?.granted.length ?? 0) > 0,
    };
  };
}

/** Battle facts at the start of a fight (world.ts startBattle). `dangerLevel` is the foe's danger value (foe.level ?? g.level). */
export function fightFacts(g: Game, w: WorldView, foe: {
  name: string; boss: boolean; guardian?: string; interior?: string; rare?: boolean; tapped?: boolean; look: { species?: string; archetype: number };
}, dangerLevel: number, ambush: boolean): FightFacts {
  const heroLv = g.heroes.map(h => h.level);
  const enemy = levelOf(dangerLevel);
  return {
    zone: zoneOf(w).zone,
    threat_band: M.threatBand(displayLevel(dangerLevel), powerLevel(g)),
    // Species id, else the archetype kind: never foe.name (bosses are named after per-save places/rulers).
    enemy_id: M.slugify(foe.look.species || `${foe.interior ? `${foe.interior}_` : foe.guardian ? 'guardian_' : ''}${foeName(foe.look.archetype)}`, 60) || 'unknown',
    enemy_level: enemy,
    party_level: M.partyLevel(heroLv),
    gear_score: M.gearScore(gearRowLevels(g)),
    level: M.playerLevel(heroLv),
    source: foe.guardian ? 'guardian' : foe.interior ? (foe.interior === 'fight' ? 'dungeon' : `dungeon_${foe.interior}`) : foe.rare ? 'rare' : foe.boss ? 'boss' : 'wild',
    outcome: ambush ? 'ambush' : foe.tapped ? 'tapped' : 'normal',
    hp: w.jobs.partyHp(),
    party_alive: w.jobs.down.filter(d => !d).length,
    job: M.jobMix(jobNames(g)),
  };
}

/** Battle facts at the end (call BEFORE jobs.end() revives downed heroes). */
export function fightEnd(w: WorldView, b: { elapsed: number; sim: number; dealt: number }, won: boolean): FightEnd {
  return {
    hp: w.jobs.down.every(d => d) ? 0 : w.jobs.partyHp(),
    party_alive: w.jobs.down.filter(d => !d).length,
    duration_s: b.elapsed,
    ttk_s: won ? b.sim : undefined,
    damage_dealt: b.dealt,
    abilities: w.jobs.uses ? { ...w.jobs.uses } : undefined,
  };
}
