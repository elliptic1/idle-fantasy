// Map / quest-board travel wording (Todd could not tell "Travel" from "Head there"): one place for
// the button labels, icons and the one-line hints, so the Map list and the quest board match.
// Warp = world.fastTravel (an instant, free jump to a visited town / port / castle);
// Walk there = world.headToward (the party sets its heading and walks).
import type { IconName } from './icons';

export type TravelKind = 'warp' | 'walk';
export const TRAVEL: Record<TravelKind, { label: string; icon: IconName; hint: string }> = {
  warp: { label: 'Warp', icon: 'crystal', hint: 'Warp: instantly return to a town you’ve visited' },
  walk: { label: 'Walk there', icon: 'boot', hint: 'Walk there: the party sets off toward it' },
};
/** Places you can warp to (the rest you walk to). */
export const warpable = (kind: string) => kind === 'town' || kind === 'port' || kind === 'castle';
/** Warp has no cost or cooldown today; if one is added, put it here and it shows on the button ("Warp · 50g"). */
export const warpCost = (): string | null => null;
export const travelLabel = (kind: TravelKind) => kind === 'warp' && warpCost() ? `${TRAVEL.warp.label} · ${warpCost()}` : TRAVEL[kind].label;
