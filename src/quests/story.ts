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
      L('narrator', 'At midnight the Starforge fell silent. Every road in Orrin went dark. Through the wall by Mira’s bed came two small knocks.'),
      L('mira', 'I taught my little brother Kit that. Two knocks for “Still there?” One back for “Here.” We did it till dawn.'),
      L('alden', 'Kit whistled me a whole tune through that gap in his teeth this morning. Says it’s to keep my spirits up.'),
      L('pell', 'I could use a tune. In sixty years of mapping Orrin I’ve never seen a star fall upwards. You four go look in Brookmere. Mind the hens.'),
    ],
    steps: [{ role: 'site', label: 'Walk to {site}' }],
    outro: [
      L('narrator', 'Under a very determined hen, a spark shivers in the straw. Mira knocks twice on the nesting box.'),
      L('narrator', 'One knock from inside.'),
      L('glim', 'I’m here.'),
      L('mira', 'How do you know that?'),
      L('glim', 'I… don’t know. I’m Glim. I was in the Starforge when it went cold. Then I was under a chicken.'),
      L('iona', 'Do you think you could find your way back?'),
      L('glim', 'I can feel the heart under my feet. Well, where feet would go. It’s on the far side of the world.'),
    ],
    reward: { xpMin: 8, goldMin: 8 },
  },
  {
    n: 2, chapter: 1, chapterTitle: 'The Forge Gone Quiet', title: 'The Queen at Dawnhold',
    blurb: 'A long road needs a blessing and a better map. The queen at Castle Dawnhold keeps both.',
    intro: [
      L('alden', 'The queen at Dawnhold knows every road out of the downs. I’ll ask her for a map.'),
      L('glim', 'Could you ask for a pocket? It’s windy up here.'),
      L('tavi', 'You’re in luck. I’m practically royalty with a needle.'),
      L('glim', 'Could it have a window? I’ve never seen a castle.'),
    ],
    steps: [{ role: 'site', label: 'Visit {site}' }],
    outro: [
      L('narrator', 'Through a little window stitched into Tavi’s coat, Glim watches the queen roll a map across the floor. It takes six guards to hold it flat.'),
      L('narrator', 'QUEEN: “These pins mark the towns that sent for help last night.”'),
      L('mira', 'There’s one in every town.'),
      L('narrator', 'QUEEN: “Yes. And I have four of you.”'),
      L('pell', 'The farther you go, the fiercer the monsters get. Spend what you earn on all four of you. Rest when you must.'),
    ],
    reward: { xpMin: 10, goldMin: 10, gearTier: 0 },
  },
  {
    n: 3, chapter: 1, chapterTitle: 'The Forge Gone Quiet', title: 'Hushwater Hollow',
    blurb: 'Cold things have crawled up into the hollow since the forge went quiet. Clear it, then tell Pell.',
    intro: [
      L('glim', 'There’s cold spilling out of Hushwater Hollow. It’s running downhill towards the houses.'),
      L('iona', 'Alden, wake the families by the stream. Meet us at the cave.'),
      L('alden', 'Already woke them. We’ve got half the village in our kitchen.'),
      L('narrator', 'At the bottom of every dungeon waits its master. The party will go as deep as it can. The last fight waits until you are there to see it.'),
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
      L('pell', 'Warm air from the deep? Then the heart still beats. Take my old map. It goes blank a day’s walk out.'),
      L('tavi', 'You wrote “fine view” on this hill. Who wrote “if you’re six feet tall” underneath?'),
      L('pell', 'Oh, that’s…'),
      L('narrator', 'Pell takes off his spectacles. He cleans them twice.'),
      L('pell', 'I can see the ink on those fingers. Why can’t I remember the name?'),
      L('mira', 'We’ll send you a drawing from the top. Two views.'),
      L('pell', 'Yes. Please do.'),
    ],
    reward: { xpMin: 14, goldMin: 14, gearTier: 0 },
  },
  {
    n: 4, chapter: 2, chapterTitle: 'Past the Edge of the Map', title: 'The First Long Road',
    blurb: 'Beyond the edge of Pell’s map, a voice under the road calls Alden by his childhood name.',
    intro: [
      L('narrator', 'The last milepost in the downs says GOOD LUCK on one side. On the back someone has carved YOU TOO.'),
      L('glim', 'A whole day to the next town! The party will keep walking while you rest.'),
      L('tavi', 'And if we meet something the size of a town?'),
      L('alden', 'We fall back, train a bit and try again. That’s how I learnt to fight our goose.'),
      L('iona', 'You still go round the back of the house.'),
    ],
    steps: [
      {
        role: 'giver', label: 'Walk to {giver} and hear the news',
        beat: [
          L('narrator', 'The villagers leave a stretch of road bare of snow. They kneel to listen. Alden drops his pack.'),
          L('alden', '“Bertie, mind the hot end.” Only Mum called me Bertie. We used to carry the bread home on a board.'),
          L('tavi', 'How long since you heard her voice?'),
          L('alden', 'Nine years in spring. Could we sit here a bit?'),
        ],
      },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [
          L('narrator', 'A vein of forge-iron flares beneath the fallen beast. A woman laughs. As the iron cools, her laugh slows to a groan.'),
          L('alden', 'That’s Mum again. What’s it doing to her?'),
        ],
      },
    ],
    outro: [
      L('alden', 'I know she laughed. I know because you heard it too. But when I try to hear it in my head…'),
      L('iona', 'My dad forgot my birthday three years running. Then one morning he laid a place for me and asked me who I was.'),
      L('iona', 'We live by a milepost just like that one. I’m going to find out what’s under it.'),
    ],
    reward: { xpMin: 18, goldMin: 18 },
  },
  {
    n: 5, chapter: 3, chapterTitle: 'Proof of Courage', title: 'Proof of Courage',
    blurb: 'The warden has closed the road. Iona wants to know what it costs to open it.',
    intro: [
      L('pell', '(by letter) The wardens once tested every traveller. Their roads wind all round the world, from pole to pole.'),
      L('pell', '(by letter) I found your milepost in my notes. In that other hand again. “When the iron sings, get off the road.”'),
      L('iona', 'I dug under six posts last night. Every one has an iron pipe running down to the forge.'),
      L('tavi', 'Seven. I filled one in before I realised it was you.'),
    ],
    steps: [
      {
        role: 'site', label: 'Walk to {site}, where the wardens keep the road',
        beat: [
          L('narrator', 'The warden holds out an iron cup. In its depths a boy whistles through a gap in his teeth.'),
          L('mira', 'Kit! He does that when he’s got both hands full and wants me to open the door.'),
          L('narrator', 'The cup fills with fire. A mile of road lights up behind them.'),
        ],
      },
      {
        role: 'boss', label: 'Face the warden of {site} (you must be there)',
        beat: [
          L('narrator', 'The warden falls to its knees. “Break the cup. Please. They made me take a toll.”'),
          L('alden', 'If that’s where she is, I could hear her again. Just once.'),
          L('narrator', 'Alden turns the cup over on the stone and brings his heel down hard.'),
        ],
      },
      { role: 'return', label: 'Carry the news to {giver}: the road is open' },
    ],
    outro: [
      L('narrator', 'The bells ring for the opening of the road. Mira stands at the inn door, her arms full of wood.'),
      L('mira', 'How did it go? That little tune Kit does?'),
      L('iona', 'The iron used it for fuel. That’s what’s been keeping the roads warm. Our memories.'),
      L('mira', 'I stood there and watched. I thought it was pretty.'),
    ],
    reward: { xpMin: 22, goldMin: 22, gearTier: 0, unlocks: [{ type: 'flag', flag: 'quest:proof_of_courage' }] },
  },
  {
    n: 6, chapter: 4, chapterTitle: 'The Cold Mile', title: 'The Cold Mile',
    blurb: 'Something is feeding on the last embers of the forge. Follow the voices into the cold.',
    intro: [
      L('iona', 'Give me your cuffs. I’m stitching our names inside. Dad did mine when he knew he was starting to forget.'),
      L('tavi', 'Give me yours, then. You can’t sew your own name upside down.'),
      L('narrator', 'The monsters grow fiercer here. If the party falls back to train, spend what they earn to help them push on.'),
    ],
    steps: [
      {
        role: 'giver', label: 'Walk to {giver}',
        beat: [
          L('narrator', 'At supper a thin whistle comes from the little window in Glim’s pocket. Two notes up. A squeak.'),
          L('mira', 'Do that again.'),
          L('glim', 'I caught it when Alden broke the cup. I’ve been practising the squeak.'),
          L('mira', 'You got it just right. He’d be furious.'),
        ],
      },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [
          L('narrator', 'The beast lets go of the pipe. A thousand voices rush out, tumbling over one another. Glim darts among them, trying to catch each one.'),
          L('alden', 'Easy, little one. Let me help. Which way do I hold my hands?'),
          L('glim', 'There were so many more the night I pulled the fire out.'),
        ],
      },
    ],
    outro: [
      L('iona', 'You pulled it out?'),
      L('glim', 'All the roads were singing at once. I could hear people forgetting their children halfway through saying goodnight.'),
      L('glim', 'So I put out the Starforge. The roads are still feeding on the scraps. If you light it again, it’ll take everything.'),
      L('mira', 'Glim. How long have you been walking with us, afraid we’d do that?'),
      L('glim', 'Since the hen house.'),
    ],
    reward: { xpMin: 26, goldMin: 26, gearTier: 0 },
  },
  {
    n: 7, chapter: 5, chapterTitle: 'The Halfway Lantern', title: 'The Halfway Lantern',
    blurb: 'The Halfway Lantern holds a record of the night the Starforge went dark.',
    intro: [
      L('mira', 'You knew what the roads were doing. You let me walk on them.'),
      L('glim', 'I thought once I put the fire out, they’d stop feeding. I was wrong.'),
      L('narrator', 'Glim climbs out of the pocket. Mira holds it open.'),
      L('mira', 'Get in. I can be angry with you in here where it’s warm.'),
      L('iona', 'The Halfway Lantern keeps a little of every light that passes through it. Let’s see what happened that night.'),
    ],
    steps: [
      { role: 'site', label: 'Walk to {site}', beat: [
        L('alden', 'Look at the names under the soot. “Pell and Nell, repairs to the old roads.”'),
        L('tavi', 'That’s the other hand on the map. Look how she writes her N. Like a little chair tipped over.'),
      ] },
      {
        role: 'boss', label: 'Defeat the master of {site} (you must be there)',
        beat: [
          L('narrator', 'As the lantern flares, two figures lean across a map. Pell, with black hair. A woman with the very same nose.'),
          L('narrator', '“My sister Nell,” says young Pell, “has just heated a cottage across the sea with the waste heat from a bakery.”'),
          L('narrator', '“And my brother Pell,” she says, “has just burnt their toast.”'),
          L('narrator', 'The light skips ahead. The night the forge went dark. An old woman wrestling a lever down with both hands.'),
          L('narrator', '“Pell! Something’s living in the heart. It’s pulling memories out of us. Shut your end!”'),
          L('pell', 'I’m sorry, madam. How do you know my name?'),
          L('glim', 'That’s when I pulled the fire out. I rode the pipes all the way to a wall where a boy was knocking.'),
        ],
      },
      { role: 'return', label: 'Carry the lantern-light to {giver}' },
    ],
    outro: [
      L('iona', 'Nell’s pipes run both ways. If a bakery can warm a house across the sea, what could a thousand kitchens do?'),
      L('mira', 'We need to know who can hear us. Tavi, how many letters can we afford?'),
      L('tavi', 'One. To Pell. He taught every post rider in Orrin how to read a map.'),
      L('mira', 'Tell every town to knock twice on cold forge-iron. Then wait for an answer.'),
      L('tavi', 'And what do I tell Pell about his sister?'),
      L('mira', 'Start with the toast.'),
    ],
    reward: { xpMin: 28, goldMin: 28, gearTier: 1 },
  },
  {
    n: 8, chapter: 6, chapterTitle: 'Where the Roads Hum', title: 'Where the Roads Hum',
    blurb: 'The roads hum with a thousand distant knocks. The last warden bars the way to the heart.',
    intro: [
      L('narrator', 'Two knocks come up through the soles of their boots. Then two more. By dusk the hills are humming.'),
      L('mira', 'They got our message. Listen to how many of them there are.'),
      L('glim', 'I used to know every town by the taste of its fire. That one there, with the little stutter? They burn apple wood.'),
    ],
    steps: [
      {
        role: 'giver', label: 'Walk to {giver}',
        beat: [
          L('narrator', 'At the smithy a girl has fallen asleep with her cheek against the anvil. There is a warm patch where her face was.'),
          L('iona', 'Alden, put your hand there. I’ll take the iron pump across the street.'),
          L('alden', 'Here?'),
          L('iona', 'There! The handle went warm right under my fingers.'),
        ],
      },
      { role: 'site', label: 'Walk to {site}' },
      {
        role: 'boss', label: 'Defeat the last warden at {site} (you must be there)',
        beat: [
          L('narrator', 'The last warden gives Alden its blade and opens an iron fist. In its palm lie the burnt husks of a hundred sparks.'),
          L('glim', 'Oh. I wondered why nobody ever came back.'),
          L('narrator', '“One spark will buy you another winter,” says the warden. “I have held this gate for years to keep that little one out.”'),
        ],
      },
    ],
    outro: [
      L('glim', 'How long is a winter? Is it long enough for Kit to grow that tooth?'),
      L('mira', 'Glim. I want you there to see it.'),
      L('iona', 'Every hand on the iron sends a little heat. If we can open the roads both ways, we have a whole world to light the forge.'),
      L('glim', 'I can open them from inside. I need a way back out.'),
      L('tavi', 'Give me a spool of copper and an hour with that pocket.'),
    ],
    reward: { xpMin: 32, goldMin: 32, gearTier: 1 },
  },
  {
    n: 9, chapter: 7, chapterTitle: 'The Starforge', title: 'The Starforge',
    blurb: 'At the far side of the world, the Hollow Heart holds the roads shut. Visit the big towns nearby. Take the airship across the Molten Sea, then leave it parked for the final approach on foot.',
    intro: [
      L('narrator', 'On the last road, Tavi stitches copper round the little window. A fine bright thread trails out behind.'),
      L('tavi', 'Follow that thread home. I left the window open.'),
      L('glim', 'Tavi? My hands are shaking. I haven’t even got hands.'),
      L('tavi', 'Those are mine.'),
      L('mira', 'We go round every big town near the forge first. When we strike that anvil, I want all of their hands on the iron.'),
    ],
    steps: [
      {
        role: 'giver', label: 'Walk to {giver}, the last town before the forge',
        beat: [
          L('alden', 'When you hear one knock back, put both hands on the iron. Pass it down the line.'),
          L('narrator', 'The baker tells the watch. The watch lights the beacons. One by one the stars below outnumber the stars above.'),
        ],
      },
      {
        role: 'site', label: 'Walk to {site}, final approach on foot',
        beat: [
          L('narrator', 'Under the Starforge’s island, every road in the world ends between the teeth of the Hollow Heart.'),
          L('narrator', 'It whistles through a gap in those teeth. Just as Glim did on the road.'),
          L('mira', 'It wants me to come closer.'),
          L('alden', 'Take my hand. We go together.'),
        ],
      },
      {
        role: 'boss', label: 'Defeat The Hollow Heart (you must be there)',
        beat: [
          L('narrator', 'The Hollow Heart splits. Alden wedges the warden’s blade between its jaws. Glim dives through, trailing copper.'),
          L('iona', 'Wait for it. We need every road open.'),
          L('narrator', 'Far below, a spark flares. The iron roads swing apart like the ribs of a great ship.'),
          L('iona', 'Now, Mira!'),
          L('narrator', 'Mira strikes the anvil once. The whole world hears her. Here.'),
        ],
      },
    ],
    outro: [
      L('narrator', 'A girl lays her cheek back on an anvil. A queen takes off her gloves. Kit puts both hands on the iron and leans in with all his weight.'),
      L('narrator', 'Dawn breaks under their feet. Two rivers of gold race round the world and meet in the Starforge.'),
      L('pell', 'Nell. Oh, Nell, you drew the mountains upside down so I could read them from my side of the table.'),
      L('alden', '“Bertie, mind the hot end.” Iona, I can hear her.'),
      L('narrator', 'At a table by a milepost, a man starts a letter. “Dear Iona,” he writes. He sits looking at those two words until the ink dries.'),
      L('narrator', 'Mira remembers a whistle. The high note always went a little flat. She turns to tell Glim.'),
      L('narrator', 'The pocket is dark. The last inch of copper melts into the seam.'),
      L('tavi', 'Come on. You were supposed to follow the thread.'),
      L('narrator', 'Tavi taps twice on the little window.'),
      L('glim', '… Tap.'),
      L('tavi', 'You can’t just SAY tap.'),
      L('glim', 'Still haven’t got hands.'),
      L('narrator', 'It takes a while before Tavi can see well enough to sew the pocket back on.'),
      L('mira', 'I’d like to go home the long way. There’s a boy you ought to meet.'),
      L('narrator', 'The End. The roads stay open. Keep exploring the towns and dungeons of Orrin.'),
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
