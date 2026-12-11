// Hero level cap, explained (Todd 2026-12-10: "Is level 18 the maximum level?"). The cap is
// economy.levelCap: 12 + 6 per step of the toughest fight won live, at most 65. With no Renown
// counter on the HUD (GB-122) the UI says what raises it in words the map uses: the level of the lands.
import { levelCap, MAX_HERO_LEVEL, type Game } from './economy';
import { displayLevel } from './bigworld/gen';

export interface LevelCapInfo {
  cap: number;
  /** Shown level of the lands whose fights raise the cap (null at the hard maximum). */
  lands: number | null;
  /** Short label: "Max Lv 18" (or "Max level" at 65). */
  short: string;
  /** One line: what the cap is and how to raise it. */
  hint: string;
}

export function levelCapInfo(g: Game): LevelCapInfo {
  const cap = levelCap(g);
  if (cap >= MAX_HERO_LEVEL) return { cap, lands: null, short: 'Max level', hint: `Lv ${cap} is the highest hero level.` };
  // recordKill rounds the fight's level: a win at renown + 0.5 or tougher raises the cap by 6.
  const lands = displayLevel(g.renown + 0.5);
  return { cap, lands, short: `Max Lv ${cap}`, hint: `Heroes can reach Lv ${cap} for now. Win a fight in Lv ${lands}+ lands to raise it.` };
}
