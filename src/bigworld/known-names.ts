// Names are found, not given (Todd 2026-12-24: "Landmark names shouldn't be known until I discover them
// in the game"). A place the party has neither reached nor heard of is called by what it plainly is
// ("Unknown landmark") on labels, toasts, the Map and quest boards. The name is known once the party
// has been there, someone told of it (a rumour, the next armory), a map names it (area-map.ts), or an accepted quest sends the party
// there by name. Quests to see a landmark, island or sea marvel do not name it: finding it does.
import { armoryVisited, MAX_TIER, type Game } from '../economy';
import { armoryOf } from './armories';
import { placeById } from './places';

const NOUN: Record<string, string> = {
  town: 'town', port: 'port', dungeon: 'dungeon', landmark: 'landmark', shard: 'star shard', lair: 'lair', island: 'island',
  wreck: 'shipwreck', marvel: 'sea marvel', castle: 'castle', wonder: 'wonder', cave: 'cave', tower: 'tower', shrine: 'shrine',
  ruins: 'ruins', volcano: 'volcano', spring: 'spring',
};
/** The objective kind whose target is a sight to find (quests/types.ts): it never gives the name away. */
const SIGHT_STEP = 'landmark';
const PREFIX = 'Unknown ';

/** "Unknown landmark": what an undiscovered place is called on its own (labels, headings). */
export const unknownName = (kind: string) => PREFIX + (NOUN[kind] ?? 'place');
/** "an unknown landmark" / "unknown ruins": the same inside a sentence. */
export const unknownPhrase = (kind: string) => `${kind === 'ruins' ? '' : 'an '}unknown ${NOUN[kind] ?? 'place'}`;
/** Was this name given by unknownName? (A destination set before its place was found.) */
export const isUnknownName = (name: string) => name.startsWith(PREFIX);

/** Has the party been to this place? */
const reached = (g: Game, id: string) => !!g.world?.journal?.some(j => j.id === id) || g.world?.found?.[id] !== undefined;

/** Does an accepted quest's current step send the party to this place by name? */
function questNames(g: Game, id: string) {
  const quests = (g.modules?.quests as { quests?: { state: string; step: number; steps: { kind: string; targetId?: string }[] }[] } | undefined)?.quests;
  return Array.isArray(quests) && quests.some(q => {
    const o = q.state === 'active' ? q.steps?.[q.step] : undefined;
    return !!o && o.targetId === id && o.kind !== SIGHT_STEP;
  });
}

/** Does the party know this place's name? */
export function nameKnown(g: Game, id: string): boolean {
  if (reached(g, id) || g.world?.rumored?.includes(id) || g.world?.mapped?.some(q => q.id === id) || questNames(g, id)) return true;
  const visited = armoryVisited(g);
  return visited < MAX_TIER && armoryOf(g.seed, Math.max(visited + 1, 1))?.place.id === id;
}

/** The name to show for a place: its own once known, else what it is. Camps are signposted, never hidden. */
export function shownName(g: Game, q: { id: string; kind: string; name: string }): string {
  if (q.kind === 'camp' || nameKnown(g, q.id)) return q.name;
  return unknownName(placeById(g.seed, q.id)?.kind ?? q.kind);
}
