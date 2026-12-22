// Town and castle interiors (big-world §2.10–2.11): quest lines for the town quest board and the
// people inside. World.interiorHooks.talk calls this when the party reaches an NPC; a non-null
// result replaces the flavour line. Nothing here accepts or claims a quest: the board points the
// player at the Quests tab, where they choose.
import { planet } from '../bigworld/gen';
import { bearingBetween } from '../bigworld/north';
import type { V3 } from '../bigworld/sphere';
import type { QuestSystem } from './engine';
import type { QuestCall } from '../bigworld/quest-visit';
import { MAIN } from './story';
import { current, type Quest } from './types';

export type TalkRole = 'ruler' | 'guard' | 'smith' | 'merchant' | 'sage' | 'villager' | 'innkeeper' | 'shopkeeper' | 'priest' | 'board' | 'quest' | 'local' | 'healer';
export interface TalkPlace { id: string; kind: 'castle' | 'town'; name: string; regionId: number; ruler: string; npc: string }
export type TalkResult = { line: string; action?: () => void } | null;
export type TalkHook = (role: TalkRole, place: TalkPlace) => TalkResult | undefined;
export interface TalkNotice { title: string; detail: string; tone: 'region' }

const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Compass word from `from` toward `to` (north = toward home, north.ts), or null if they coincide. */
export function compassTo(from: V3, to: V3, home: V3): string | null {
  const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  if (Math.hypot(...d) < 1e-6) return null;
  return DIRS[((Math.round(bearingBetween(from, to, home) / (Math.PI / 4)) % 8) + 8) % 8];
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const PROOF = MAIN.find(c => c.title === 'Proof of Courage');

export function questTalk(sys: QuestSystem, notify: (n: TalkNotice) => void = () => {}): TalkHook {
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  /** Where the tracked quest's current step points, as a hint, if it points anywhere. */
  const hint = (): { q: Quest; label: string; dir: string } | null => {
    const q = sys.tracked;
    const p = q ? sys.target(q) : null;
    const o = q ? current(q) : undefined;
    if (!q || !p || !o) return null;
    const dir = compassTo(sys.world.pos(), p, planet(sys.game.seed).spawn);
    return dir ? { q, label: o.label, dir } : null;
  };
  const storyQuest = () => sys.st.quests.find(q => q.source === 'story') ?? null;

  return (role, place) => {
    switch (role) {
      case 'board': {
        if (place.kind !== 'town') return null;
        const ready = sys.readyCount;
        const b = sys.board();
        const here = b && b.town.townId === place.id ? b : null;
        const offers = here?.offers.length ?? 0;
        let line: string;
        if (ready > 0) line = `${ready === 1 ? 'One of your quests is' : `${ready} of your quests are`} done! Claim the reward in Quests.`;
        else if (here?.full && offers) line = `${offers} notices posted, but you already carry all the work you can.`;
        else if (offers && here) line = `${offers} notices posted. Top one: ${here.offers[0].title}.`;
        else line = 'Every notice is taken today. New ones go up at midnight.';
        const detail = [offers ? `${offers} posted` : 'Nothing new', ready ? `${ready} ready to claim` : ''].filter(Boolean).join(' · ');
        return { line, action: () => notify({ title: `${place.name} quest board`, detail: `${detail}. Open Quests to choose.`, tone: 'region' }) };
      }
      case 'villager': {
        // About half the villagers have heard something useful; the rest keep their own gossip.
        if (hash(place.npc + place.id) % 2) return null;
        const h = hint();
        return h ? { line: `On a quest? "${h.label}". I'd try ${h.dir}.` } : null;
      }
      case 'innkeeper': {
        const left = sys.activeOf('daily').filter(q => q.state === 'active').length;
        const streak = sys.st.streak.count;
        if (!left) return null;
        return { line: streak > 1
          ? `${streak} days running! Finish today's ${left === 1 ? 'errand' : `${left} errands`} and the guild keeps paying more.`
          : `Still ${left === 1 ? 'one errand' : `${left} errands`} on today's list. A good day for it.` };
      }
      case 'priest': {
        const q = storyQuest();
        const o = q && current(q);
        return o && q.state === 'active' ? { line: `May the forge-light find you again. Next for you: ${lower(o.label)}.` } : null;
      }
      case 'sage': {
        // The castle trial hall's sage is silent unless a module speaks for them.
        if (place.kind !== 'castle' || !PROOF) return null;
        const q = storyQuest();
        if (q?.id === `main:${PROOF.n}` && q.state === 'active') {
          const h = compassTo(sys.world.pos(), sys.target(q) ?? sys.world.pos(), planet(sys.game.seed).spawn);
          return { line: `So you would face the wardens' test. Walk ${h ? `${h}, ` : ''}to their keep, and do not turn back.` };
        }
        return null;
      }
      default:
        return null;
    }
  };
}

/** Install on a world's interior hooks, keeping any hook already there as the fallback. */
export function installQuestTalk(hooks: { talk?: TalkHook }, sys: QuestSystem, notify?: (n: TalkNotice) => void) {
  const prev = hooks.talk;
  const mine = questTalk(sys, notify);
  hooks.talk = (role, place) => {
    let r: TalkResult | undefined = null;
    try { r = mine(role, place); } catch (err) { console.error('quest talk failed', err); }
    return r ?? prev?.(role, place) ?? null;
  };
}

/** Quest interiors (bigworld/quest-visit.ts): the world asks which steps a place answers, completes them inside, and finds the doors. */
export function installQuestVisits(hooks: { questCalls?: (id: string) => QuestCall[]; questArrive?: (id: string) => QuestCall[]; questTargets?: () => { id: string; p: V3 }[] }, sys: QuestSystem) {
  hooks.questCalls = id => sys.callsAt(id);
  hooks.questArrive = id => sys.completeInside(id);
  hooks.questTargets = () => sys.insideTargets();
}
