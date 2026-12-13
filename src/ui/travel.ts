// Map / quest-board travel wording (Todd could not tell "Travel" from "Head there"): one place for
// the button labels, icons and the one-line hints, so the Map list and the quest board match.
// Warp = world.fastTravel (an instant jump to a visited town / port / castle / unlocked camp) for Purple Gems (gems.ts warpGems);
// Walk there = world.headToward (the party sets its heading and walks).
import type { IconName } from './icons';

export type TravelKind = 'warp' | 'walk';
export const TRAVEL: Record<TravelKind, { label: string; icon: IconName; hint: string }> = {
  warp: { label: 'Warp', icon: 'crystal', hint: 'Warp: instantly return to a town or camp you’ve visited, for Purple Gems' },
  walk: { label: 'Walk there', icon: 'boot', hint: 'Walk there: the party sets off toward it' },
};
/** Places you can warp to (the rest you walk to). */
export const warpable = (kind: string) => kind === 'town' || kind === 'port' || kind === 'castle' || kind === 'camp';
/** Button label; a warp shows its gem price ("Warp · 6", with the gem icon after it). */
export const travelLabel = (kind: TravelKind, gems?: number) => kind === 'warp' && gems ? `${TRAVEL.warp.label} · ${gems}` : TRAVEL[kind].label;
