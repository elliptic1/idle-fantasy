// Maps World.ambience to the music director's context shape (branch music-themes, MusicContext in
// src/music/director.ts). Structural only: no import from audio, so big-world builds without it.
// After the merge, main.ts calls: setMusicContext(musicContextOf(world.ambience)).
import type { Ambience } from '../world';

export type MusicBattleKind = 'normal' | 'elite' | 'sea' | 'guardian' | 'seaGuardian';

export interface WorldMusicContext {
  /** 'castle' and 'dungeon' inside interiors (design §2.10); `theme` names the dungeon tileset. */
  scene: 'world' | 'castle' | 'dungeon' | 'town';
  theme: string | null;
  floor: number;
  depth: number;
  area: number;
  biome: number;
  danger: number;
  atSea: boolean;
  inTown: boolean;
  port: boolean;
  inDungeon: boolean;
  dread: boolean;
  inBattle: boolean;
  /** Up in the airship: the flight theme (director.ts exploreTheme). */
  flying: boolean;
  battleKind: MusicBattleKind;
  boss: boolean;
  blend: { to: number; mix: number } | null;
  /** 0..1 darkness (director.ts picks the night version of region themes). */
  night: number;
}

export function musicContextOf(a: Ambience): WorldMusicContext {
  const guardian = a.battleKind === 'guardian' || a.battleKind === 'dungeon' && a.boss;
  const battleKind: MusicBattleKind = guardian ? (a.atSea ? 'seaGuardian' : 'guardian')
    : a.atSea ? 'sea'
    : a.foeSize >= 2 || a.battleKind === 'dungeon' && a.boss ? 'elite'
    : 'normal';
  // Danger 0..1 relative to the party: 0 when the land is at or below party power, 1 when 2+ levels above.
  const danger = Math.max(0, Math.min(1, (a.danger - a.power + 1) / 3));
  // The director's `mix` runs 0..1 across the whole band (0.5 at the border), like Ambience.mix.
  const blend = a.neighborBiome !== a.biome && a.mix > 0.02 ? { to: a.neighborBiome, mix: a.mix } : null;
  return {
    scene: a.inCastle ? 'castle' : a.interior?.theme === 'town' || a.interior?.theme === 'port' || a.interior?.theme === 'shrine' || a.interior?.theme === 'grove' ? 'town' : a.interior ? 'dungeon' : 'world', theme: a.interior?.theme ?? null,
    floor: a.interior?.floor ?? 0, depth: a.interior?.depth ?? 0, area: a.biome, biome: a.biome, danger: Math.round(danger * 100) / 100,
    atSea: a.atSea && !a.flying, inTown: a.inTown, port: a.port, inDungeon: a.inDungeon, dread: a.dread,
    inBattle: a.inBattle, flying: !!a.flying && !a.interior && !a.inCastle, battleKind, boss: a.boss, blend,
    night: a.night ?? 0,
  };
}
