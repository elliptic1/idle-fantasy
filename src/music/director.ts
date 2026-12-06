// Music director: turns game state (MusicContext) into a theme choice, an
// energy level and a transition style, with hysteresis so the music never
// flip-flops at region borders or during the game's frequent short fights.
// Pure (time is passed in), so it is unit-tested.

import type { ThemeId } from './types';
import type { TransitionKind } from './engine';

export type BattleKind = 'normal' | 'elite' | 'sea' | 'guardian' | 'seaGuardian';

export interface MusicContext {
  /** Which screen is up. 'world' = exploring. */
  scene: 'title' | 'prologue' | 'camp' | 'world';
  /** Region index (1.0 regions 0..9) or a biome/area name ('meadow', 'forest', 'ocean', ...). */
  area: number | string;
  /** Biome palette index/name if different from area (big-world regions carry a palette). */
  biome?: number | string;
  /** 0..1 danger near the party (e.g. clamp((encounterLevel - partyPower + 1) / 3)). */
  danger: number;
  atSea: boolean;
  inTown: boolean;
  /** Town is a port (only meaningful with inTown). */
  port: boolean;
  inDungeon: boolean;
  /** Inside a Dread zone (Maelstrom waters when atSea). */
  dread: boolean;
  inBattle: boolean;
  battleKind: BattleKind;
  /** Guardian / boss fight (legacy flag; same as battleKind 'guardian'). */
  boss: boolean;
}

export const DEFAULT_CONTEXT: MusicContext = {
  scene: 'title', area: 0, danger: 0, atSea: false, inTown: false, port: false,
  inDungeon: false, dread: false, inBattle: false, battleKind: 'normal', boss: false,
};

/** 1.0 region / big-world biome palette order. */
export const BIOME_THEMES: ThemeId[] = [
  'meadow', 'forest', 'desert', 'swamp', 'snow', 'volcanic', 'shoals', 'steppe', 'crater', 'veil',
];

const ALIASES: Record<string, ThemeId> = {
  meadow: 'meadow', grassland: 'meadow', plains: 'meadow', downs: 'meadow', sunpetal: 'meadow',
  forest: 'forest', woods: 'forest', briarwood: 'forest',
  desert: 'desert', dunes: 'desert', sand: 'desert', amber: 'desert',
  swamp: 'swamp', fen: 'swamp', marsh: 'swamp', moonfen: 'swamp',
  snow: 'snow', ice: 'snow', tundra: 'snow', rimecrest: 'snow',
  volcanic: 'volcanic', ember: 'volcanic', ash: 'volcanic', ashlands: 'volcanic', lava: 'volcanic',
  shoals: 'shoals', coast: 'shoals', beach: 'shoals', coral: 'shoals', glasscoral: 'shoals',
  steppe: 'steppe', skyspire: 'steppe', highlands: 'steppe',
  crater: 'crater', starfall: 'crater', star: 'crater',
  veil: 'veil', veilward: 'veil', rim: 'veil', mist: 'veil',
  ocean: 'ocean', sea: 'ocean', dread: 'dread', maelstrom: 'maelstrom',
  town: 'town', port: 'port', dungeon: 'dungeon',
};

export function areaTheme(area: number | string | undefined): ThemeId {
  if (typeof area === 'number' && Number.isFinite(area)) {
    const n = BIOME_THEMES.length;
    return BIOME_THEMES[((Math.floor(area) % n) + n) % n];
  }
  if (typeof area === 'string') {
    const k = area.toLowerCase().replace(/[^a-z]/g, ' ').trim().split(/\s+/);
    for (const w of k) if (ALIASES[w]) return ALIASES[w];
  }
  return 'meadow';
}

/** Theme for the world when not fighting. */
export function exploreTheme(c: MusicContext): ThemeId {
  if (c.inDungeon) return 'dungeon';
  if (c.inTown) return c.port ? 'port' : 'town';
  if (c.dread) return c.atSea ? 'maelstrom' : 'dread';
  if (c.atSea) return 'ocean';
  return areaTheme(c.biome ?? c.area);
}

export function battleTheme(c: MusicContext): ThemeId {
  const guardian = c.boss || c.battleKind === 'guardian' || c.battleKind === 'seaGuardian';
  const sea = c.atSea || c.battleKind === 'sea' || c.battleKind === 'seaGuardian';
  if (guardian) return sea ? 'seaGuardian' : 'guardian';
  return sea ? 'seaBattle' : 'battle';
}

export interface Decision { theme: ThemeId; energy: number; transition: TransitionKind }

/** Fights shorter than this keep the area theme (with a combat layer). */
export const BATTLE_THEME_AFTER = 9;
/** A new area must persist this long before the theme changes. */
export const AREA_SETTLE = 2.5;

export class Director {
  private current: ThemeId | null = null;
  private battleSince: number | null = null;
  private pending: { theme: ThemeId; since: number } | null = null;
  private inBattleTheme = false;

  update(c: MusicContext, now: number): Decision {
    const battling = c.scene === 'world' && c.inBattle;
    if (battling && this.battleSince === null) this.battleSince = now;
    if (!battling) this.battleSince = null;
    const guardian = battling && (c.boss || c.battleKind === 'guardian' || c.battleKind === 'seaGuardian');
    const longFight = battling && this.battleSince !== null && (now - this.battleSince >= BATTLE_THEME_AFTER || c.battleKind === 'elite');
    let energy = Math.max(0, Math.min(1, c.danger || 0));
    if (battling) energy = Math.max(energy, 0.55);

    let want: ThemeId;
    let kind: TransitionKind = 'bar';
    if (c.scene !== 'world') {
      want = c.scene;
    } else if (guardian || longFight) {
      want = battleTheme(c);
      kind = 'stinger';
    } else {
      want = exploreTheme(c);
      if (this.inBattleTheme) kind = 'resume';
    }

    if (want === this.current) {
      this.pending = null;
      return { theme: want, energy, transition: kind };
    }
    // Area changes settle before switching; scene changes, battles and
    // returns from battle are immediate.
    const immediate = c.scene !== 'world' || kind !== 'bar' || this.current === null || !BIOME_OR_PLACE.has(this.current);
    if (!immediate) {
      if (!this.pending || this.pending.theme !== want) this.pending = { theme: want, since: now };
      if (now - this.pending.since < AREA_SETTLE) {
        return { theme: this.current!, energy, transition: 'bar' };
      }
    }
    this.pending = null;
    this.current = want;
    this.inBattleTheme = BATTLE_THEMES.has(want);
    return { theme: want, energy, transition: kind };
  }
}

const BATTLE_THEMES = new Set<ThemeId>(['battle', 'seaBattle', 'guardian', 'seaGuardian']);
const BIOME_OR_PLACE = new Set<ThemeId>([...BIOME_THEMES, 'ocean', 'dread', 'maelstrom', 'town', 'port', 'dungeon']);
