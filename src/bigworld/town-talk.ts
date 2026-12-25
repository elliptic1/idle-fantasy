// Villager chatter for town visits (design §2.11): rumours, lore, hints and jokes, seeded per town,
// villager and day. Pure: the World passes in what is nearby.
import { ihash } from './noise';

export interface TalkContext {
  region: string;
  /** Nearby places worth a rumour, with a compass direction from the town. */
  places: { id?: string; name: string; kind: 'dungeon' | 'castle' | 'wreck' | 'lair' | 'wonder'; dir: string }[];
  /** Direction to a Star Shard in view, if any. */
  shard?: string;
  port: boolean;
  /** [t416u] Port towns: the secret isle's direction and days of sailing, until it is found. */
  isle?: { dir: string; days: number };
}

const LORE = [
  'My gran says {region} was a sea once. Still finds shells in the turnips.',
  'The old road east was laid by giants. Or very tall builders.',
  'When the bells ring at dusk, the whole of {region} goes quiet. Lovely, really.',
  'Folk here have walked {region} for nine generations. None of us have reached the far side.',
  'The stars over {region} shift a little every year. The sage says it means nothing. The sage says that a lot.',
  'There was a war here long ago. Now there is mostly cabbage.',
];
const JOKES = [
  'Why did the slime cross the road? It didn\'t. It just sort of... spread.',
  'My knees predict rain better than any wizard.',
  'I tried adventuring once. Got as far as the well. Lovely well.',
  'The innkeeper waters the ale. Then the ale waters the plants. Circle of life.',
  'A knight asked me for directions. I said "forward". He thanked me. Brave lad.',
  'Mind the chickens. They\'ve unionised.',
  'If you see my goat, no you didn\'t.',
];
const RUMOUR = [
  'They say {name} lies {dir} of here. Folk who go in come out richer, or not at all.',
  'A peddler swore he saw lights moving in {name}, out {dir}.',
  'Head {dir} and you\'ll find {name}. Bring a lantern. Bring two.',
  'My cousin went to {name}, {dir} of town. Came back with a gold tooth. Wasn\'t his.',
];
const CASTLE = [
  '{name} is {dir} of here. The court is generous to travellers, they say.',
  'If you pass {name} out {dir}, the armory there keeps a fine blade or two.',
];
const WONDER = [
  'On a clear day you can see {name} from the hill, off to the {dir}. Tap it and walk there, my gran says.',
  '{name} stands {dir} of here. Folk climb it for the view. Some come back.',
];
const LAIR = ['Something big sleeps {dir} of here. Even the wolves walk around it.'];
const WRECK = ['A ship went down {dir} of the harbour. The tide still brings up coins some mornings.'];
const SHARD = [
  'Last week a star fell, out {dir}. Nobody has gone to look. Nobody brave, anyway.',
  'There\'s a glow at night, {dir} of town. My uncle says it\'s a Star Shard. My uncle says many things.',
];
const QUEST = [
  'Check the board by the crossroads. Someone always needs a hand.',
  'The quest board is new. Well, the nails are new.',
];
/** [t416u] The secret isle (monsters/isle.ts): a sailors' tale with a heading. */
const ISLE = [
  'Sailors whisper of an isle hidden in mist, {far} out to the {dir}. Monsters there you won\'t see anywhere else.',
  'My old captain swore there\'s an island off the charts, {dir} of here, {far}. Strange beasts, he said. He never went back.',
  'Head {dir} by boat, {far}, and look for the mist. Fishermen say it hides an island no map shows.',
];
const SEA = ['The fish are biting. The fish are also biting back.', 'Sailors say the open sea has guardians of its own.'];
const BLESSINGS = ['May your road be kind and your boots dry.', 'Walk in the light, travellers.', 'The stars watch over those who wander.'];
const INN = ['A warm bed and hot stew. Rest well!', 'Rooms are free for heroes. Mostly.', 'Sleep tight. The snoring is complimentary.'];
const SHOP = ['Have a look! Everything is genuine. Mostly.', 'Fresh stock from the coast!', 'Buy something nice for the long road.'];
const BOARD = ['Lost cat. Answers to "Biscuit". Reward: gratitude.', 'Wanted: brave souls. Also a baker.', 'Notices about wolves, a fair, and a missing spoon.'];

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/** A villager's line. */
export function villagerLine(seed: number, town: number, npc: number, day: number, ctx: TalkContext): string {
  const h = ihash(seed ^ 0x7a1c, town + npc * 977, day);
  const pick = <T>(a: T[], k = 0) => a[(h >>> (4 + k)) % a.length];
  const roll = h % 100;
  const place = ctx.places.length ? ctx.places[(h >>> 12) % ctx.places.length] : null;
  if (ctx.shard && roll < 15) return fill(pick(SHARD), { dir: ctx.shard });
  if (ctx.isle && roll >= 15 && roll < 30) return fill(pick(ISLE, 2), { dir: ctx.isle.dir, far: farWords(ctx.isle.days) });
  if (place && roll < 55) {
    const pool = place.kind === 'castle' ? CASTLE : place.kind === 'lair' ? LAIR : place.kind === 'wreck' ? WRECK : place.kind === 'wonder' ? WONDER : RUMOUR;
    return fill(pick(pool), { name: place.name, dir: place.dir });
  }
  if (roll < 65) return pick(QUEST);
  if (ctx.port && roll < 72) return pick(SEA);
  if (roll < 85) return fill(pick(LORE), { region: ctx.region });
  return pick(JOKES);
}

export const placeLine = (kind: 'inn' | 'shop' | 'church' | 'board', seed: number, town: number, day: number) => {
  const h = ihash(seed ^ 0x5e11, town, day);
  const pool = kind === 'inn' ? INN : kind === 'shop' ? SHOP : kind === 'church' ? BLESSINGS : BOARD;
  return pool[h % pool.length];
};

/** Eight-way compass word for a bearing in radians (0 = north, clockwise). */
export function compass(rad: number) {
  const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return dirs[((Math.round(rad / (Math.PI / 4)) % 8) + 8) % 8];
}

/** Wrap a line to at most `width` characters per row, `rows` rows (ellipsis if cut). */
export function wrap(text: string, width = 24, rows = 4) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > width) { out.push(line); line = word; } else line = (line + ' ' + word).trim();
  }
  if (line) out.push(line);
  if (out.length > rows) { out.length = rows; out[rows - 1] = out[rows - 1].replace(/.{0,3}$/, '...'); }
  return out;
}

/** A place's kind in words ("a tower"). */
export const KIND_WORD: Record<string, string> = {
  landmark: 'a landmark',
  town: 'a town', port: 'a harbour town', castle: 'a castle', dungeon: 'an old dungeon', cave: 'a cave', tower: 'a tower',
  shrine: 'a shrine', ruins: 'some ruins', volcano: 'a fire mountain',
};
const RUMOUR_NEW = [
  'There\'s {what} past the {dir}ern {land}, {far}. {name}, they call it.',
  'A trader came through from {name}. That\'s {what}, {dir} of here, {far}.',
  'If you keep heading {dir}, {far}, you\'ll reach {name}. {What}, so they say.',
  'My cousin swears by {name}. {What}, out {dir}, {far}. Never been myself.',
  'Head {dir} past the {land} and ask for {name}. {far}, give or take.',
];
const LAND = ['woods', 'hills', 'fields', 'river', 'moors', 'dunes', 'marshes', 'snowfields', 'cinders', 'cliffs', 'jungle', 'red rocks', 'canyons', 'high peaks', 'grey shores'];
/** How far a place sounds, in days of walking. */
export function farWords(days: number) {
  return days < 0.6 ? 'not half a day off' : days < 1.5 ? 'about a day\'s walk' : days < 4 ? `a few days\' walk` : days < 10 ? 'a good week away' : 'weeks and weeks away';
}
/** A villager telling of a place the party has not heard of (it is added to the Map). */
export function rumourLine(seed: number, h: number, place: { name: string; kind: string }, dir: string, days: number, palette: number) {
  const k = ihash(seed ^ 0x7e11, h, 1);
  const what = KIND_WORD[place.kind] ?? 'a place';
  return fill(RUMOUR_NEW[k % RUMOUR_NEW.length], {
    what, What: what[0].toUpperCase() + what.slice(1), dir: dir.replace(/-/g, ' ').split(' ').pop()!, name: place.name,
    far: farWords(days), land: LAND[palette] ?? 'woods',
  }).replace(/^(\w)/, c => c.toUpperCase());
}
