// The main story (design §12, Todd's story pacing): "The Quiet Forge". The Starforge at the heart
// of Orrin (the prologue's forge-light, intro.ts) has gone quiet, and its last working heart lies
// at the far side of the world: the antipode of the party's home. Nine main quests in seven
// chapters walk there in about a month of real time (pacing.ts LEGS); afterward the world stays
// open for free roaming, side quests and exploring. Original characters and text: the party (Mira,
// Alden, Tavi, Iona), Pell the elderly cartographer, and Glim, a talking spark of the forge.
// Jobs can be changed in game, so lines never assume a hero's job.
//
// Step roles are fixed here; the places they point at come from the per-seed route (route.ts),
// and labels use {site} / {giver} for the place names.
import type { Reward } from './types';

export type Speaker = 'mira' | 'alden' | 'tavi' | 'iona' | 'pell' | 'glim' | 'narrator';
export interface Line { who: Speaker; text: string }
export interface Beat { id: string; lines: Line[] }

/**
 * What a step asks for:
 * - giver: walk to the leg's quest-giver town and hear the news;
 * - site: walk to the leg's place (a tutorial town or castle, or a dungeon door);
 * - boss: defeat the dungeon's boss, in person (never offline);
 * - return: walk back to the giver and report (the reward is claimed in person).
 */
export type StepRole = 'giver' | 'site' | 'boss' | 'return';
export interface MainStep { role: StepRole; label: string; beat?: Line[] }

export interface MainQuest {
  /** Main quest number, 1-based (matches pacing.ts LEGS[n - 1]). */
  n: number;
  chapter: number;
  chapterTitle: string;
  title: string;
  blurb: string;
  intro: Line[];
  steps: MainStep[];
  outro: Line[];
  reward: Reward;
}

export const SPEAKER_NAME: Record<Speaker, string> = {
  mira: 'Mira', alden: 'Alden', tavi: 'Tavi', iona: 'Iona', pell: 'Pell', glim: 'Glim', narrator: '',
};
/** Party speakers map to hero slots (portrait = that hero's current job sprite). */
export const HERO_SLOT: Partial<Record<Speaker, number>> = { mira: 0, alden: 1, tavi: 2, iona: 3 };

const L = (who: Speaker, text: string): Line => ({ who, text });
export const STORY_TITLE = 'The Quiet Forge';

export const MAIN: MainQuest[] = [
  {
    n: 1, chapter: 1, chapterTitle: 'The Forge Gone Quiet', title: 'Word from Brookmere',
    blurb: 'The forge-light under the world has dimmed. Something bright fell near Brookmere last night.',
    intro: [
      L('narrator', 'For an age, the Starforge at the world\'s heart lit every road and warmed every blade. Last night, for the first time anyone can remember, it went quiet.'),
      L('pell', 'Ah, you four. I\'m Pell. I\'ve mapped this world for sixty years and it has never once been this dark at the edges.'),
      L('pell', 'Something fell near Brookmere at midnight. Small, bright, and very rude to the hens. Go and look, would you?'),
      L('mira', 'A short walk and a mystery. My favourite kind of morning.'),
    ],
    steps: [{ role: 'site', label: 'Walk to {site}' }],
    outro: [
      L('narrator', 'In Brookmere, the hens are still upset. In the hen house, something small and bright is humming to itself.'),
      L('glim', 'Oh! Hello! Sorry about the hens. I\'m a spark. From the Starforge. The bit that talks, apparently.'),
      L('glim', 'The forge didn\'t just dim. It went cold, all at once, and it threw me out like a sneeze. Something is wrong down there.'),
      L('iona', 'Down where? The forge is under the whole world.'),
      L('glim', 'Its heart is on the far side. As far from here as you can walk. I can feel it, the way you feel a cold draught.'),
    ],
    reward: { xpMin: 8, goldMin: 8 },
  },
  {
    n: 2, chapter: 1, chapterTitle: 'The Forge Gone Quiet', title: 'The Queen at Dawnhold',
    blurb: 'A long road needs a blessing and a better map. The queen at Castle Dawnhold keeps both.',
    intro: [
      L('glim', 'If we\'re walking to the far side of the world, we\'ll want someone important to say it\'s a good idea.'),
      L('alden', 'The queen at Dawnhold is just over the hill. She knows every road out of the downs.'),
      L('tavi', 'Queens have treasuries. I\'m only mentioning it.'),
    ],
    steps: [{ role: 'site', label: 'Visit {site}' }],
    outro: [
      L('narrator', 'The queen listens to Glim for a long while, then unrolls a map so old its edges are mostly guesses.'),
      L('narrator', 'QUEEN: "The farther you walk, the fiercer the lands. Grow as you go. Rest when you must. Do not stop."'),
      L('pell', 'She means the monsters get bigger. They always do, out past the downs. Spend what you earn on the four of you.'),
    ],
    reward: { xpMin: 10, goldMin: 10, gearTier: 0 },
  },
  {
    n: 3, chapter: 1, chapterTitle: 'The Forge Gone Quiet', title: 'Hushwater Hollow',
    blurb: 'Cold things have crawled up into the hollow since the forge went quiet. Clear it, then tell Pell.',
    intro: [
      L('glim', 'There\'s a cave nearby that feels cold in a way caves shouldn\'t. The forge used to keep that cold down.'),
      L('iona', 'Then it\'s a good place to practise.'),
      L('narrator', 'At the bottom of every dungeon waits its master. The party will go as deep as it can; the last fight waits until you are there to see it.'),
    ],
    steps: [
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [
          L('narrator', 'The hollow\'s master falls, and a breath of warm air rises from somewhere far, far below.'),
          L('glim', 'Did you feel that? The forge isn\'t dead. It\'s just very far away and very tired.'),
        ],
      },
      { role: 'return', label: 'Report back to Pell at {giver}' },
    ],
    outro: [
      L('pell', 'Warm air from the deep? Then the heart still beats. Faintly.'),
      L('pell', 'Here: my best map. It goes blank about a day\'s walk out, which is where you come in.'),
      L('mira', 'We\'ll fill it in.'),
      L('pell', 'Write to me. Draw me a picture. Even a bad one.'),
    ],
    reward: { xpMin: 14, goldMin: 14, gearTier: 0 },
  },
  {
    n: 4, chapter: 2, chapterTitle: 'Past the Edge of the Map', title: 'The First Long Road',
    blurb: 'A day\'s walk out, past the last road Pell ever mapped, the cold has made a nest.',
    intro: [
      L('narrator', 'Past the downs the roads thin out, and so does the light.'),
      L('glim', 'This is a proper walk now. A whole day of it. The party will keep going while you rest.'),
      L('tavi', 'And if something out there is bigger than us?'),
      L('alden', 'Then we come back a little, train a little, and go again. That\'s how roads work.'),
    ],
    steps: [
      { role: 'giver', label: 'Walk to {giver} and hear the news' },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [
          L('narrator', 'Under the stone, a seam of old forge-iron glows for a moment, then dims again.'),
          L('glim', 'The forge\'s roots run all the way out here. We\'re following them home.'),
        ],
      },
    ],
    outro: [
      L('glim', 'I can feel the heart better now. It\'s a long way. Days and days. Weeks, maybe.'),
      L('iona', 'Then we pace ourselves.'),
      L('mira', 'And we write to Pell.'),
    ],
    reward: { xpMin: 18, goldMin: 18 },
  },
  {
    n: 5, chapter: 3, chapterTitle: 'Proof of Courage', title: 'Proof of Courage',
    blurb: 'The old wardens of the forge-roads test everyone who walks them. Prove the party can carry on.',
    intro: [
      L('pell', '(by letter) The roads you walk now were built by the forge-wardens. They test walkers. Kindly, mostly.'),
      L('pell', '(by letter) They don\'t run straight, either. They wind right round the world, top to bottom. Walk them to the end and you will have seen all of it.'),
      L('glim', 'The wardens kept the forge-roads safe. Now the roads keep the wardens. Something has made them fierce.'),
      L('alden', 'Then we pass their test, and we set them right.'),
    ],
    steps: [
      { role: 'site', label: 'Walk to {site}, where the wardens keep the road' },
      {
        role: 'boss', label: 'Face the warden of {site} (you must be there)',
        beat: [
          L('narrator', 'The warden lowers its blade, and the cold leaves its eyes. "You did not turn back. Good. Go on, walkers."'),
          L('tavi', 'Did a dungeon boss just compliment us?'),
        ],
      },
      { role: 'return', label: 'Carry the news to {giver}: the road is open' },
    ],
    outro: [
      L('narrator', 'The people of the town ring every bell they have. The road east of the wardens is open again.'),
      L('glim', 'A fifth of the way. Maybe. Stars are bad at counting.'),
      L('iona', 'We\'ve grown. All of us. I can feel it in my staff.'),
    ],
    reward: { xpMin: 22, goldMin: 22, gearTier: 0, unlocks: [{ type: 'flag', flag: 'quest:proof_of_courage' }] },
  },
  {
    n: 6, chapter: 4, chapterTitle: 'The Cold Mile', title: 'The Cold Mile',
    blurb: 'The lands are fierce now. Grow strong enough to walk them, and find what has grown in the cold.',
    intro: [
      L('glim', 'The cold is thicker here. The monsters are bigger. I would like to go in someone\'s pocket.'),
      L('mira', 'If we stall, we\'ll know: the party will fall back and train. Spend what we earn and push on.'),
    ],
    steps: [
      { role: 'giver', label: 'Walk to {giver}' },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [L('narrator', 'Something in the dark had been drinking the forge\'s warmth. It won\'t again.')],
      },
    ],
    outro: [
      L('glim', 'Two-fifths of the way. The heart is louder. It sounds... hungry? No. Lonely.'),
      L('alden', 'Then let\'s not keep it waiting.'),
    ],
    reward: { xpMin: 26, goldMin: 26, gearTier: 0 },
  },
  {
    n: 7, chapter: 5, chapterTitle: 'The Halfway Lantern', title: 'The Halfway Lantern',
    blurb: 'Halfway round the world, the forge-wardens kept a lantern lit. It has gone out.',
    intro: [
      L('pell', '(by letter) Halfway! I have pinned your last letter over my desk. My knees are very jealous.'),
      L('glim', 'The wardens lit a lantern here, halfway, so walkers could see both ways. It\'s dark now.'),
    ],
    steps: [
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [L('narrator', 'With its master gone, the old lantern flickers, catches, and burns.')],
      },
      { role: 'return', label: 'Carry the lantern-light to {giver}' },
    ],
    outro: [
      L('narrator', 'From the town wall you can see the lantern for miles, both ways round the world.'),
      L('iona', 'Home is behind us. The heart is ahead. Same distance either way, now.'),
      L('tavi', 'That\'s the kind of maths I like. Simple, and slightly terrifying.'),
    ],
    reward: { xpMin: 28, goldMin: 28, gearTier: 1 },
  },
  {
    n: 8, chapter: 6, chapterTitle: 'Where the Roads Hum', title: 'Where the Roads Hum',
    blurb: 'Close to the far side, the ground hums. The last warden before the heart waits here.',
    intro: [
      L('narrator', 'The ground hums underfoot here, low and steady, like a forge-bellows breathing in its sleep.'),
      L('glim', 'Nearly there. Can you feel it? Everything hums.'),
    ],
    steps: [
      { role: 'giver', label: 'Walk to {giver}' },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the last warden at {site} (you must be there)',
        beat: [
          L('narrator', 'The last warden kneels. "The heart is close. What has grown in it is not the forge. Mind it."'),
          L('glim', 'What has grown in it? What does that mean? Nobody answers me properly.'),
        ],
      },
    ],
    outro: [
      L('glim', 'The heart is just over the curve of the world. One more road.'),
      L('mira', 'Everyone ready?'),
      L('alden', 'Ready as we\'ll be.'),
    ],
    reward: { xpMin: 32, goldMin: 32, gearTier: 1 },
  },
  {
    n: 9, chapter: 7, chapterTitle: 'The Starforge', title: 'The Starforge',
    blurb: 'At the far side of the world, the Starforge\'s heart has gone cold, and something has grown in it.',
    intro: [
      L('narrator', 'At the antipode of home, the ground opens into a great dark forge, cold as a winter well.'),
      L('glim', 'This is it. The heart. And something is sitting in it, like a cuckoo in a nest.'),
      L('iona', 'Then we ask it to leave.'),
      L('tavi', 'Politely?'),
      L('iona', 'Firmly.'),
    ],
    steps: [
      { role: 'giver', label: 'Walk to {giver}, the last town before the forge' },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat The Hollow Heart (you must be there)',
        beat: [
          L('narrator', 'The Hollow Heart breaks apart like ice in spring, and underneath it, very small, a single coal still glows.'),
          L('glim', 'There you are. Hello. Let\'s get you warm.'),
        ],
      },
    ],
    outro: [
      L('narrator', 'Glim settles onto the coal. For a moment, nothing. Then the Starforge breathes in, and lights.'),
      L('narrator', 'All round the world, every road warms a little. In the downs, the hens settle. Pell, at his desk, looks up.'),
      L('glim', 'I think I\'ll stay here. Someone has to keep it company. You lot have walking to do.'),
      L('mira', 'We do?'),
      L('glim', 'The whole world is still out there. And it\'s round. Walk far enough and you come home from the other side.'),
      L('narrator', 'The End, which on a round world is also the beginning. The roads, the towns and the dungeons all remain. Keep walking.'),
    ],
    reward: { xpMin: 45, goldMin: 45, gearTier: 1, cosmetic: 'banner:star' },
  },
];

export const mainQuest = (n: number) => MAIN.find(m => m.n === n);

/** Story beat ids: `m<n>:intro`, `m<n>:outro`, `m<n>:s<step>`. */
export const beatId = (n: number, part: 'intro' | 'outro' | number) => `m${n}:${typeof part === 'number' ? `s${part}` : part}`;

export function beat(id: string): Beat | null {
  const m = /^m(\d+):(intro|outro|s(\d+))$/.exec(id);
  if (!m) return null;
  const q = mainQuest(Number(m[1]));
  if (!q) return null;
  const lines = m[2] === 'intro' ? q.intro : m[2] === 'outro' ? q.outro : q.steps[Number(m[3])]?.beat;
  return lines?.length ? { id, lines } : null;
}

/** The main quest a story beat belongs to (the reader's title and chapter), or undefined. */
export function beatQuest(id: string): MainQuest | undefined {
  const m = /^m(\d+):/.exec(id);
  return m ? mainQuest(Number(m[1])) : undefined;
}
