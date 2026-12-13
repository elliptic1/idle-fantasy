// Thin adapter between quest rewards and the jobs module (branch `jobs`, src/jobs). Neither branch
// imports the other, so either can merge first. Whoever merges second adds ONE line in main.ts:
//
//   import { grantJobUnlock, setJobFlag } from './jobs';
//   setQuestJobsBridge({ unlockJob: (g, id) => grantJobUnlock(g, id, 'quest'), setFlag: setJobFlag });
//
// Until then, unlocks are queued in the quest save (`jobGrants`) and delivered on registration.
// Quest flags are also kept in game.modules.quests.flags (see flags.ts), so the jobs rules can read
// them directly without the bridge.
import type { Game } from '../economy';

export interface QuestJobsBridge {
  unlockJob(game: Game, jobId: string): unknown;
  setFlag?(game: Game, flag: string): unknown;
}

let bridge: QuestJobsBridge | null = null;
const listeners = new Set<() => void>();

export function setQuestJobsBridge(b: QuestJobsBridge | null) {
  bridge = b;
  for (const fn of listeners) { try { fn(); } catch (err) { console.error('quest jobs bridge flush failed', err); } }
}
export const questJobsBridge = () => bridge;
export function onQuestJobsBridge(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
