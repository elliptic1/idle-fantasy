// Read-only quest completion data for other modules (e.g. jobs unlock rules). Pure: reads the save,
// never imports the quest engine.
import type { Game } from '../economy';

interface Saved { flags?: unknown; completedQuests?: unknown; typeCounts?: unknown; story?: { chapter?: unknown; done?: unknown }; titles?: unknown }
const strs = (v: unknown) => new Set(Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

export function questFlags(game: Game) {
  const st = (game.modules?.quests ?? {}) as Saved;
  return {
    /** Quest flags earned, e.g. 'quest:lost_verse'. */
    flags: strs(st.flags),
    /** Claimed story/side quest ids, e.g. 'story:4', 'side:2', 'side:job:pact_of_stone'. */
    completedQuests: strs(st.completedQuests),
    /** Story chapters claimed (0..11). */
    chapter: typeof st.story?.chapter === 'number' ? st.story.chapter : 0,
    storyDone: st.story?.done === true,
    titles: strs(st.titles),
    typeCounts: (st.typeCounts && typeof st.typeCounts === 'object' ? st.typeCounts : {}) as Record<string, number>,
  };
}

export const hasQuestFlag = (game: Game, flag: string) => questFlags(game).flags.has(flag);
export const hasCompletedQuest = (game: Game, id: string) => questFlags(game).completedQuests.has(id);
