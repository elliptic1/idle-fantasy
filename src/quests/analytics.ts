// Quest analytics (docs/quests-design.md §8). A no-op by default: Idle Fantasy 1.1 makes no network
// calls. The `analytics` branch wires its real module in with ONE call:
//
//   import { setQuestAnalyticsSink } from './quests/analytics';
//   setQuestAnalyticsSink((name, params) => analytics.logEvent(name, params));
//
import type { Quest, QuestSource } from './types';

export type QuestEventName = 'quest_accept' | 'quest_progress' | 'quest_complete' | 'quest_claim' | 'quest_abandon' | 'daily_streak';
export interface QuestEventParams {
  quest_id: string;
  quest_type: string;
  danger_tier: number;
  source: QuestSource;
  [extra: string]: string | number | boolean;
}
export type QuestAnalyticsSink = (name: QuestEventName, params: QuestEventParams) => void;

let sink: QuestAnalyticsSink = () => {};

/** Single wiring point for the real analytics module. Pass null to go back to the no-op. */
export function setQuestAnalyticsSink(fn: QuestAnalyticsSink | null) { sink = fn ?? (() => {}); }

export const questAnalytics = {
  track(name: QuestEventName, params: QuestEventParams) {
    try { sink(name, params); } catch (err) { console.error('quest analytics sink failed', err); }
  },
  quest(name: QuestEventName, q: Quest, extra: Record<string, string | number | boolean> = {}) {
    // [analytics] steps / objective kinds name the objectives (objective_id) in quest funnels.
    const at = typeof extra.step === 'number' ? extra.step : q.step;
    this.track(name, { quest_id: q.id, quest_type: q.type, danger_tier: q.tier, source: q.source, steps: q.steps.length, objective: q.steps[at]?.kind ?? '', next: q.steps[at + 1]?.kind ?? '', ...extra });
  },
};
