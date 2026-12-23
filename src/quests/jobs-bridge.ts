// Thin adapter between quest rewards and the jobs module (src/jobs): the quest code does not call it.
// main.ts wires it at startup: setQuestJobsBridge(jobsQuestBridge) (jobs/progression.ts).
//
// While unwired, unlocks are queued in the quest save (`jobGrants`) and delivered on registration.
// Quest flags are also kept in game.modules.quests.flags (see flags.ts).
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
