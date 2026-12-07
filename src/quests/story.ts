// Main storyline: "The Sideways Star" (docs/quests-design.md §2.4). Original characters and text.
// The party (Mira, Alden, Tavi, Iona), Pell the elderly cartographer, and Glim, the talkative
// shard. Jobs can be changed in game, so lines never assume a hero's job.
import type { Objective, Reward } from './types';

export type Speaker = 'mira' | 'alden' | 'tavi' | 'iona' | 'pell' | 'glim' | 'narrator';
export interface Line { who: Speaker; text: string }
export interface Beat { id: string; lines: Line[] }
export type StepDef = Omit<Objective, 'p'> & { beat?: Line[] };
export interface Chapter {
  n: number;
  title: string;
  /** Biome family the chapter leads to (region palette), or -1 for the ocean chapter. */
  family: number;
  blurb: string;
  intro: Line[];
  steps: StepDef[];
  outro: Line[];
  reward: Reward;
  /** The chapter is not issued until the party's Renown reaches this (the story waits, it never locks). */
  renown?: number;
}

export const SPEAKER_NAME: Record<Speaker, string> = {
  mira: 'Mira', alden: 'Alden', tavi: 'Tavi', iona: 'Iona', pell: 'Pell', glim: 'Glim', narrator: '',
};
/** Party speakers map to hero slots (portrait = that hero's current job sprite). */
export const HERO_SLOT: Partial<Record<Speaker, number>> = { mira: 0, alden: 1, tavi: 2, iona: 3 };

const L = (who: Speaker, text: string): Line => ({ who, text });

export const CHAPTERS: Chapter[] = [
  {
    n: 1, title: 'A Star Falls Sideways', family: 0,
    blurb: 'Something bright came down over the meadows last night. Find out where it went.',
    intro: [
      L('narrator', 'Last night a star fell over the meadows. It did not fall down. It fell sideways, which is worse.'),
      L('mira', 'Did everyone see that, or was it the cheese?'),
      L('iona', 'Everyone saw it. It broke apart and went in every direction at once.'),
      L('tavi', 'Pieces of a star. Shiny. Valuable. Shiny.'),
      L('alden', 'Then we should find them before someone less nice does.'),
    ],
    steps: [
      { kind: 'kill', count: 5, label: 'Clear the meadow road: defeat 5 foes' },
      {
        kind: 'town', count: 1, label: 'Find a town and ask around',
        beat: [
          L('pell', 'Star pieces? Ah. I\'m Pell. I\'ve mapped this world for sixty years and it has never once held still.'),
          L('pell', 'That glow went east, west, and slightly up. Try the nearest old stone. Stars like old stones.'),
          L('tavi', 'Do they?'),
          L('pell', 'No idea. It sounded wise.'),
        ],
      },
      { kind: 'landmark', count: 1, label: 'Follow the glow to a landmark' },
    ],
    outro: [
      L('narrator', 'Something small and bright is wedged in a crack of the stone, humming to itself.'),
      L('glim', 'Oh, thank goodness. Hello! I\'m a bit of a star. The bit that talks, apparently.'),
      L('glim', 'The rest of me went everywhere. Absolutely everywhere. Would you mind terribly?'),
      L('mira', 'Walking everywhere is sort of our thing.'),
      L('glim', 'Wonderful. Call me Glim. I\'ll ride in someone\'s pocket. Not the cheese pocket.'),
    ],
    reward: { xpMin: 10, goldMin: 10, gearTier: 0 },
  },
  {
    n: 2, title: 'The Briar Remembers', family: 1,
    blurb: 'Glim can feel a piece of itself somewhere in the old woods.',
    intro: [
      L('glim', 'I can feel a piece of me in the woods. It feels... leafy.'),
      L('alden', 'The old forests are older than the roads.'),
      L('iona', 'They say the trees whisper. Mostly complaints.'),
    ],
    steps: [
      {
        kind: 'region', count: 1, family: 1, label: 'Reach the forest lands',
        beat: [
          L('tavi', 'That tree just moved.'),
          L('mira', 'Trees don\'t move.'),
          L('tavi', 'That one is moving faster than you.'),
        ],
      },
      { kind: 'kill', count: 12, family: 1, label: 'Defeat 12 foes in the forest lands' },
    ],
    outro: [
      L('glim', 'The forest says a shard rolled through here and headed for the hot sand. It also says you stepped on its roots.'),
      L('alden', 'We apologise to the forest.'),
      L('glim', 'It accepts. Grudgingly. Trees hold a grudge for about four hundred years.'),
    ],
    reward: { xpMin: 12, goldMin: 12 },
  },
  {
    n: 3, title: 'What the Sand Keeps', family: 2,
    blurb: 'Heat, dunes, and something glittering in a vault below.',
    intro: [
      L('narrator', 'Heat shimmers over the dunes. Somewhere beneath them, something glitters.'),
      L('glim', 'Down. A piece of me fell down a hole. Classic me.'),
      L('iona', 'There are ruins under the sand. Someone built vaults here, long ago.'),
    ],
    steps: [
      {
        kind: 'region', count: 1, family: 2, label: 'Reach the dunes',
        beat: [
          L('mira', 'Sand in my boots. Sand in my sleeves. Sand in places I didn\'t know I had.'),
          L('tavi', 'Treasure under sand, though. Worth it.'),
        ],
      },
      { kind: 'dungeon', count: 1, label: 'Delve a dungeon and clear its treasure room' },
    ],
    outro: [
      L('narrator', 'The treasure room is empty except for star-shaped scorch marks and one very surprised beetle.'),
      L('glim', 'It was here. It left. It\'s out at sea now. I can feel it bobbing.'),
      L('alden', 'Then we\'ll need a boat.'),
      L('tavi', 'We have a boat. We\'ve always had a boat. Nobody ever asks where the boat comes from.'),
    ],
    reward: { xpMin: 16, goldMin: 16, gearTier: 0 },
  },
  {
    n: 4, title: 'Over the Edge of the Map', family: -1,
    blurb: 'A port, a boat, and a very long stretch of open water.',
    intro: [
      L('pell', 'You\'re going to sea? Wonderful. Terrible. Take this map. It\'s mostly blank, which is honest.'),
      L('glim', 'The shard is bobbing somewhere past the horizon. I get seasick. Is that a thing for stars?'),
      L('iona', 'It is now.'),
    ],
    steps: [
      { kind: 'town', count: 1, port: true, label: 'Reach a port' },
      {
        kind: 'ocean', count: 1, minDistance: 150, label: 'Cross an ocean (150+ tiles of open sea)',
        beat: [
          L('narrator', 'Land at last. The sand here is a different colour, and so is the sky.'),
          L('mira', 'We crossed an ocean. An entire ocean. I would like that written down.'),
          L('glim', 'Pell will write it down. Pell writes everything down. Pell once wrote down a sneeze.'),
        ],
      },
      { kind: 'sea_kill', count: 3, label: 'Defeat 3 sea monsters' },
    ],
    outro: [
      L('glim', 'Those sea monsters weren\'t guarding anything. They were just grumpy. But I can hear my shard now: in the fens, glowing like a lantern.'),
      L('alden', 'I think we\'ve earned a title. We smell entirely of salt.'),
    ],
    reward: { xpMin: 18, goldMin: 18, title: 'Salt-Stained' },
  },
  {
    n: 5, title: 'Lanterns in the Fen', family: 3,
    blurb: 'Lights drift over black water. One of them might be Glim\'s.',
    intro: [
      L('narrator', 'Lanterns drift over black water. Nobody is holding them.'),
      L('tavi', 'I would like it noted that I don\'t like this.'),
      L('glim', 'One of those lights is me! Probably! Look for the one that\'s showing off.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 3, label: 'Reach the fens' },
      { kind: 'shard', count: 1, near: 3, label: 'Find a Star Shard' },
    ],
    outro: [
      L('narrator', 'The shard rises out of the reeds and settles beside Glim, who glows twice as bright and twice as pleased.'),
      L('glim', 'Oh, that\'s better. I remember the colour blue now. Did you know I\'d forgotten blue?'),
      L('iona', 'One shard back. How many are there?'),
      L('glim', 'Twenty-five-ish. Stars are bad at counting. We\'re more of a vibes situation.'),
    ],
    reward: { xpMin: 20, goldMin: 20, gearTier: 0 },
  },
  {
    n: 6, title: 'Cold Songs', family: 4,
    blurb: 'Something big in the snowfields is using a shard as a nightlight.',
    intro: [
      L('glim', 'Something big up in the snow swallowed a shard. It\'s using it as a nightlight.'),
      L('mira', 'Big how?'),
      L('glim', 'Guardian big.'),
      L('alden', 'Then we fight fair and we fight warm. Scarves, everyone.'),
    ],
    steps: [
      {
        kind: 'region', count: 1, family: 4, label: 'Reach the snowfields',
        beat: [
          L('narrator', 'The snow sings underfoot. Every step is a note, and the party walks a song nobody wrote.'),
          L('iona', 'If we walk in a circle, does it play the chorus?'),
        ],
      },
      { kind: 'boss', count: 1, label: 'Defeat a guardian' },
    ],
    outro: [
      L('narrator', 'The guardian falls with a sound like a dropped bell, and the cold lets go a little.'),
      L('glim', 'It wasn\'t a shard. It was a very shiny tooth. But it saw where the shard went: past the dragon king\'s mountain.'),
      L('tavi', 'So we fought a giant for directions.'),
      L('glim', 'Good directions, though.'),
    ],
    reward: { xpMin: 22, goldMin: 22 },
  },
  {
    n: 7, title: 'Proof of Courage', family: 5, renown: 5,
    blurb: 'Emberjaw, the old dragon king, will not say where the next shard went until the party proves its courage.',
    intro: [
      L('glim', 'The next shard flew past a mountain with a dragon on it. A large one. With opinions.'),
      L('pell', 'Emberjaw! The dragon king. He\'s guarded the ember passes since before maps. He corrected one of mine once. With fire.'),
      L('pell', 'He tests everyone who asks him anything. Mostly, they come back. Mostly, they come back taller.'),
      L('tavi', 'Taller is good. I\'d like to be taller.'),
      L('alden', 'Then we go and ask politely, and we pass his test.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 5, label: 'Climb into the ember lands' },
      {
        kind: 'kill', count: 25, family: 5, label: 'Prove your strength: defeat 25 foes in the ember lands',
        beat: [
          L('narrator', 'A shadow crosses the sun. Far above, something very large is watching, and taking notes.'),
          L('iona', 'Is he judging our footwork?'),
          L('glim', 'He\'s a dragon. He\'s judging everything.'),
        ],
      },
      {
        kind: 'boss', count: 1, family: 5, label: 'Face Emberjaw\'s champion: defeat an ember guardian',
        beat: [
          L('narrator', 'The guardian bows low and steps aside. Behind it, a stair of cooled lava climbs to the dragon\'s perch.'),
          L('narrator', 'EMBERJAW: "You did not run. Good. Most run. Come up, small walkers."'),
        ],
      },
      { kind: 'landmark', count: 1, family: 5, label: 'Climb to the dragon king\'s perch' },
    ],
    outro: [
      L('narrator', 'EMBERJAW: "Courage is not having no fear. It is walking with it in your pocket, like that chatty star."'),
      L('glim', 'Rude. Accurate, but rude.'),
      L('narrator', 'EMBERJAW: "Take my mark. When you have grown strong enough to carry it, you will grow up to meet it."'),
      L('mira', 'Grow up? We\'re grown. Mostly.'),
      L('narrator', 'EMBERJAW: "Mostly. Your shard went to the city that never stopped burning. Go. And mind my passes."'),
    ],
    reward: { xpMin: 24, goldMin: 24, title: 'Dragon-Proven', unlocks: [{ type: 'flag', flag: 'quest:proof_of_courage' }] },
  },
  {
    n: 8, title: 'The City That Kept Burning', family: 5,
    blurb: 'A fallen city, still warm. A shard is getting comfortable in its vaults.',
    intro: [
      L('narrator', 'A fallen city, still warm from its last fire. The streets glow like coals.'),
      L('alden', 'People lived here once. Let\'s be respectful.'),
      L('glim', 'And quick. My shard is in the old vaults, and it\'s getting comfortable.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 5, label: 'Reach the ember lands' },
      { kind: 'dungeon', count: 1, family: 5, label: 'Clear a dungeon in the ember lands' },
    ],
    outro: [
      L('glim', 'Got it! Oh. Oh no. It\'s been listening to the fire for a hundred years. It only speaks in crackles now.'),
      L('iona', 'It\'ll come round.'),
      L('glim', 'Crackle. That means thank you. I think.'),
    ],
    reward: { xpMin: 24, goldMin: 24, gearTier: 0 },
  },
  {
    n: 9, title: 'Glass Tides', family: 6,
    blurb: 'A ship took a shard and sank on the reef. Ships are bad at holding stars.',
    intro: [
      L('pell', 'The coral shores! I mapped them once. Then the tide moved them. I stopped mapping coral.'),
      L('glim', 'A ship took a shard and sank on a reef. Ships are bad at holding stars.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 6, label: 'Reach the coral shores' },
      { kind: 'wreck', count: 1, label: 'Salvage a wreck' },
      { kind: 'sea_kill', count: 5, label: 'Defeat 5 sea monsters' },
    ],
    outro: [
      L('narrator', 'Among the strongbox coins: a shard, wrapped in an old sailor\'s sock.'),
      L('tavi', 'Why a sock?'),
      L('glim', 'Sailors are superstitious. Also cold-footed.'),
      L('mira', 'Where next?'),
      L('glim', 'Up. Somewhere the wind stands up straight.'),
    ],
    reward: { xpMin: 26, goldMin: 26 },
  },
  {
    n: 10, title: 'Where the Wind Stands Up', family: 7,
    blurb: 'A shard is riding the wind over the steppe.',
    intro: [
      L('narrator', 'Wind-carved pillars under a violet sky. All the grass leans one way, as if it\'s listening.'),
      L('glim', 'Somewhere out here a shard is riding the wind. It always was the adventurous one.'),
      L('alden', 'Then we keep walking until the wind gets tired.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 7, label: 'Reach the steppe' },
      { kind: 'shard', count: 1, near: 7, label: 'Find a Star Shard' },
    ],
    outro: [
      L('glim', 'Caught it! It says it saw the whole world from up there. It says the world is round.'),
      L('tavi', 'We know. We\'ve been walking on it.'),
      L('glim', 'It\'s very proud of the discovery. Let it have this.'),
    ],
    reward: { xpMin: 28, goldMin: 28, gearTier: 0 },
  },
  {
    n: 11, title: 'The Crater\'s Heart', family: 8,
    blurb: 'Where the star first touched the world, the ground still glows.',
    intro: [
      L('narrator', 'Where the star first touched the world, a crater still glows.'),
      L('glim', 'This is where I hit. I remember now. I wasn\'t falling. I was thrown.'),
      L('iona', 'Thrown by what?'),
      L('glim', 'Let\'s find the heart of the crater and ask it.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 8, label: 'Reach the crater lands' },
      {
        kind: 'boss', count: 1, family: 8, label: 'Defeat the guardian of a crater region',
        beat: [
          L('narrator', 'The guardian kneels, then settles into the ground as if it had only been waiting to rest.'),
          L('glim', 'It was guarding the way. Not from us. For us.'),
        ],
      },
      { kind: 'shard', count: 1, near: 8, label: 'Find a Star Shard' },
    ],
    outro: [
      L('glim', 'The heart remembers. I was thrown so I\'d break, and broken so I\'d be carried, all the way round. By walkers.'),
      L('mira', 'By us?'),
      L('glim', 'By anyone who\'d keep walking. You happened to be the ones.'),
      L('alden', 'Then let\'s finish it. Where does the walk end?'),
      L('glim', 'At the rim of the world. Where the mist used to be.'),
    ],
    reward: { xpMin: 32, goldMin: 32, gearTier: 1 },
  },
  {
    n: 12, title: 'The Veilward Rim', family: 9,
    blurb: 'The far side of the world. Everything hums.',
    intro: [
      L('pell', 'The Veilward Rim! I never got that far. My knees reached the coast and filed a complaint.'),
      L('pell', 'Write to me. Draw me a picture. Even a bad one.'),
      L('glim', 'Nearly there. Can you feel it? Everything hums.'),
    ],
    steps: [
      { kind: 'region', count: 1, family: 9, label: 'Reach the Veilward Rim' },
      { kind: 'landmark', count: 1, family: 9, label: 'Visit a landmark on the Rim' },
    ],
    outro: [
      L('narrator', 'At the edge of the Rim, the party stops walking for the first time in a very long while.'),
      L('glim', 'Here\'s the secret. There is no edge. The world just goes round and keeps going.'),
      L('glim', 'I\'m not a whole star again. I don\'t think I want to be. I\'d rather be a star that walked everywhere.'),
      L('iona', 'So... what now?'),
      L('mira', 'Same as always. We keep walking.'),
      L('narrator', 'And so they did. The End, which on a round world is also the beginning.'),
    ],
    reward: { xpMin: 40, goldMin: 40, gearTier: 1, title: 'Starbound', cosmetic: 'banner:star' },
  },
];

export const beatId = (n: number, part: 'intro' | 'outro' | number) => `ch${n}:${typeof part === 'number' ? `s${part}` : part}`;

export function beat(id: string): Beat | null {
  const m = /^ch(\d+):(intro|outro|s(\d+))$/.exec(id);
  if (!m) return null;
  const ch = CHAPTERS.find(c => c.n === Number(m[1]));
  if (!ch) return null;
  const lines = m[2] === 'intro' ? ch.intro : m[2] === 'outro' ? ch.outro : ch.steps[Number(m[3])]?.beat;
  return lines?.length ? { id, lines } : null;
}
