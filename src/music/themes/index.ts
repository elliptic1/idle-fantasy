// Theme registry: one module per theme (see docs/music-design.md).
import type { BaseThemeId, ThemeDef, ThemeId } from '../types';
import { battleOf, nightOf, REGION_IDS, variantId } from '../variants';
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
import homeland from './homeland';
import wildmarch from './wildmarch';
import oldkingdoms from './oldkingdoms';
import fallen from './fallen';
import strange from './strange';
import lastdark from './lastdark';
import isles from './isles';

const BASE: Record<BaseThemeId, ThemeDef> = {
  title, prologue, camp, meadow, forest, desert, swamp, snow, volcanic, shoals, steppe, crater, veil, dread, maelstrom, ocean, town, port, dungeon, battle, seaBattle, guardian, seaGuardian, rain, airship,
  homeland, wildmarch, oldkingdoms, fallen, strange, lastdark, isles,
};
/** The hand-written themes. */
export const BASE_THEME_IDS = Object.keys(BASE) as BaseThemeId[];
/** Every theme, including each region's night and battle versions. A version's def is derived on
 *  first access (then cached in place) and its score compiles on first play, so startup pays nothing. */
export const THEMES = { ...BASE } as Record<ThemeId, ThemeDef>;
for (const r of REGION_IDS) {
  for (const kind of ['night', 'battle'] as const) {
    const id = variantId(r, kind);
    Object.defineProperty(THEMES, id, {
      enumerable: true,
      configurable: true,
      get() {
        const def = (kind === 'night' ? nightOf : battleOf)(BASE[r]);
        Object.defineProperty(THEMES, id, { value: def, enumerable: true, writable: false, configurable: false });
        return def;
      },
    });
  }
}
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
