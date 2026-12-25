// What sort of creature each species is, for the index (docs/monsters.md): its body plan's file in
// monsters/bodies/, else its classic family's category. Pure: no DOM.
import { BODY_GROUPS, type Category } from './bodies';
import { HOME } from './homes';
import type { Species } from './species';

export const CATEGORIES: Record<Category, string> = {
  beasts: 'Beasts', birds: 'Birds and bats', bugs: 'Bugs, worms and snails', reptiles: 'Reptiles, toads and drakes',
  sea: 'Sea creatures', undead: 'Ghosts and undead', giants: 'Giants and living stone', magic: 'Plants and magical things',
};
/** Classic families (art.ts ARCHETYPES order). */
const FAMILY: Category[] = ['magic', 'bugs', 'magic', 'beasts', 'magic', 'birds', 'reptiles', 'sea', 'magic', 'giants', 'magic', 'magic', 'bugs', 'bugs', 'beasts', 'reptiles'];
/** Species whose family says one thing and whose name another. */
const ODD: Record<string, Category> = {
  'giant-frog': 'reptiles', 'lizardfolk': 'reptiles', 'jade-frog': 'reptiles', 'bog-wraith': 'undead', 'griffon': 'birds', 'storm-griffon': 'birds', 'fen-eel': 'sea', 'reef-eel': 'sea', 'tide-jelly': 'sea',
};
const groups = Object.entries(BODY_GROUPS) as [Category, object][];
export const categoryOf = (s: Species): Category =>
  s.home === HOME.Sea ? 'sea' : ODD[s.id] ?? (s.body ? groups.find(([, g]) => s.body! in g)?.[0] : undefined) ?? FAMILY[s.family];
