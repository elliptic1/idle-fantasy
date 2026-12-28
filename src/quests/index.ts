// Quests module entry point (docs/quests-design.md §5.4). main.ts calls installQuests() once after
// the World exists, then quests.refresh() from refreshHud(), quests.syncOffline() after
// settleAbsence(), and quests.drawGlobe() after renderGlobe().
import type { Game } from '../economy';
import type { GlobeView } from '../bigworld/mapview';
import { worldAdapter, type WorldLike } from './adapter';
import { QuestSystem } from './engine';
import { installQuestTalk, installQuestVisits } from './talk';
import { mountQuestUi, type QuestHost } from './ui';

export { setQuestAnalyticsSink } from './analytics';
export { setQuestJobsBridge } from './jobs-bridge';
export { questFlags, hasQuestFlag, hasCompletedQuest } from './flags';
export type { QuestHost } from './ui';

export function installQuests(opts: { game: Game; world: WorldLike; host: QuestHost }) {
  const system = new QuestSystem(opts.game, worldAdapter(opts.world), { notify: n => opts.host.worldToast(n) });
  system.start();
  const ui = mountQuestUi(system, opts.host);
  // The town quest board and townsfolk speak for the quest log (no main.ts change needed).
  if (opts.world.interiorHooks) {
    installQuestTalk(opts.world.interiorHooks, system, n => opts.host.worldToast(n));
    installQuestVisits(opts.world.interiorHooks, system);
  }
  let last = 0;
  let reported = false;
  // A quest bug must never stop the game loop or its autosave: log once and carry on.
  const report = (err: unknown) => { if (!reported) { reported = true; console.error('quests failed', err); } };
  return {
    system,
    open: ui.open,
    /** Tick (rollover, travel, presence, bias) and update the tab badge, tracker and open sheet. */
    refresh() {
      const now = performance.now();
      try {
        if (now - last >= 100) { last = now; system.tick(); }
        ui.refresh();
      } catch (err) { report(err); }
    },
    /** After settleAbsence(): credit the time away. */
    syncOffline() { try { system.syncOffline(); ui.refresh(); } catch (err) { report(err); } },
    drawGlobe(ctx: CanvasRenderingContext2D, view: GlobeView) { ui.drawGlobe(ctx, view); },
  };
}
