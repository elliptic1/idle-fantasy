// Theme registry: one module per theme (see docs/music-design.md).
import type { ThemeDef, ThemeId } from '../types';
import title from './title';
import prologue from './prologue';
import camp from './camp';
import meadow from './meadow';
import forest from './forest';
import desert from './desert';
import swamp from './swamp';
import snow from './snow';
import volcanic from './volcanic';
import shoals from './shoals';
import steppe from './steppe';
import crater from './crater';
import veil from './veil';
import dread from './dread';
import maelstrom from './maelstrom';
import ocean from './ocean';
import town from './town';
import port from './port';
import dungeon from './dungeon';
import battle from './battle';
import seaBattle from './seaBattle';
import guardian from './guardian';
import seaGuardian from './seaGuardian';
import rain from './rain';
import airship from './airship';

export const THEMES: Record<ThemeId, ThemeDef> = {
  title, prologue, camp, meadow, forest, desert, swamp, snow, volcanic, shoals, steppe, crater, veil, dread, maelstrom, ocean, town, port, dungeon, battle, seaBattle, guardian, seaGuardian, rain, airship,
};
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
