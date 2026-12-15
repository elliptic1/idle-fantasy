// Everyone out in the world has their own things to say (Todd 2026-12-15: "the people I meet out in the
// world are kind of saying the same thing ... I want there to be a ton of individual people across the
// world, and they should all have unique things to say").
//
// A person's lines are built from story templates and word pools, every choice seeded by the world seed
// and the person's number, so the same person always tells the same stories (in order: their first,
// second, then local news, then the rest) and two people almost never tell the same one. About 70
// templates x 8-16 fillers in each slot gives millions of distinct stories; tests/folk-lines.test.ts
// checks that a thousand neighbours open with a thousand different ones.
// Pure: no DOM, no game state.
import { ihash } from './noise';
import type { NpcKind } from './fieldtap';

export interface FolkContext {
  /** The region the party is in. */
  area: string;
  /** The place this person lives by (its name), if known. */
  home?: string;
  /** Where the party is walking to, if anywhere. */
  dest?: string;
  /** The nearest town and its compass direction, if one is near. */
  town?: { name: string; dir: string };
  /** A rare in the region (its name). */
  rare?: string;
}

const FIRST = ['Ada', 'Bram', 'Cora', 'Dell', 'Edda', 'Finn', 'Greta', 'Hal', 'Ivo', 'Juna', 'Kit', 'Lark', 'Mabel', 'Ned', 'Orla', 'Pip', 'Rook', 'Sela', 'Tam', 'Wren',
  'Agnes', 'Basil', 'Clem', 'Dora', 'Elsie', 'Fenn', 'Gilly', 'Hob', 'Isolde', 'Jory', 'Kester', 'Lottie', 'Merrick', 'Nell', 'Osric', 'Prue', 'Quill', 'Rosa', 'Silas', 'Tilda',
  'Ulla', 'Vance', 'Winnie', 'Yorick', 'Zella', 'Alder', 'Briony', 'Cass', 'Dunstan', 'Effie', 'Godric', 'Hettie', 'Ianto', 'Jessamy', 'Larkin', 'Maudie', 'Nico', 'Odo', 'Petra', 'Rufus'];
export const firstName = (h: number) => FIRST[h % FIRST.length];

// ---- word pools ----
const KIN = ['sister', 'brother', 'mother', 'father', 'grandmother', 'grandfather', 'aunt', 'uncle', 'cousin', 'oldest friend', 'neighbour', 'godmother', 'twin', 'landlady'];
const ANIMAL = ['goat', 'mule', 'dog', 'cat', 'hen', 'pony', 'tortoise', 'crow', 'goose', 'pig', 'ferret', 'donkey', 'duck', 'sheep'];
const PET = ['Biscuit', 'Turnip', 'Old Grumble', 'Princess', 'Sir Waddles', 'Pebble', 'Mudge', 'Clover', 'Captain', 'Dumpling', 'Hamish', 'Lady Fluff', 'Thunder', 'Parsnip', 'Bishop'];
const OBJECT = ['a silver spoon', "my grandfather's compass", 'a wedding ring', 'a book of recipes', 'a lucky button', 'the deed to my house', 'a jar of honey', 'my second-best boots',
  'a wooden flute', 'a letter I never sent', 'a painted egg', 'a key to nothing', 'a very good hat', 'a map with no names on it', 'a tooth (not mine)', 'a bell with no clapper'];
const FOOD = ['plum cake', 'onion soup', 'smoked eel', 'blackberry pie', 'turnip stew', 'honey bread', 'roast chestnuts', 'mushroom pasties', 'pickled eggs', 'barley porridge', 'apple dumplings', 'nettle soup'];
const WHEN = ['last spring', 'three winters ago', 'when I was small', 'the year of the long rain', 'on midsummer night', 'before the old bridge fell', 'at the last harvest',
  'twenty years ago', 'the night the comet came', 'on my wedding day', 'during the great hailstorm', 'only last week'];
const DREAM = ['open a bakery', 'see the sea just once', 'learn to read properly', 'build a boat with my own hands', 'sing in a castle hall', 'find where the river starts',
  'grow a pumpkin the size of a cart', 'marry someone who laughs at my jokes', 'sleep one night without wolves howling', 'map every well in {area}', 'own a hat with a feather in it',
  'teach a crow to say my name', 'walk to the edge of the world and peek over'];
const FEAR = ['bees', 'deep water', 'the dark between the trees', 'my mother-in-law', 'geese', 'thunder', 'being forgotten', 'heights', 'owls', 'moths', 'mirrors after midnight', 'singing in public'];
const FEAT = ['outran a wild boar', 'arm-wrestled a blacksmith and won', 'slept through a storm up a tree', 'talked a troll out of his bridge toll', 'found a gold coin inside a turnip',
  'fell down a well and found a nicer well', 'beat a wizard at cards', 'carried a calf across a river', 'climbed the tallest tree in {area}', 'held my breath for a whole hymn',
  'ate eleven {food} at one sitting', 'sneezed a candle out from across the room'];
const RUMOR = ['the old well hums at midnight', 'a fish in the lake grants wishes, only bad ones', 'a knight lies buried under every big oak', 'the moon sits closer on Tuesdays',
  "goblins can't count past four", 'someone in {town} is secretly a prince', 'the hills here were giants once, and are only napping', 'there is a door in the rocks that opens for the polite',
  'the crows keep a king of their own', 'it never rains on a wedding in {area}', 'a ghost in {home} only haunts people it likes'];
const RETORT = ['Nonsense, I say.', 'That explains a lot, I say.', "I've heard worse.", 'Somebody has been at the cider.', 'I believe every word.', 'My {kin} swears it is true.'];
const BUY = ['a proper hat', 'a feather bed', 'a little boat', 'a goat with manners', "a sword I'll never use", 'spectacles', 'a door that shuts', 'a cart that does not squeak', 'a fiddle', 'boots that fit both feet'];
const HABIT = ['walk up the hill and shout my name', 'leave bread out for the foxes', 'write one line of a very long poem', 'count the crows', 'polish a stone I like', 'sing to the cabbages',
  'tell the bees the news', 'wave at clouds that look like people I know', 'say sorry to the trees I sat on'];
const DAYTIME = ['morning', 'evening', 'full moon', 'rainy day', 'market day', 'Sunday'];
const PASTJOB = ['a baker', 'a bell-ringer', 'a tax collector', 'a goose herder', 'a candle maker', 'a castle guard', 'a scribe', 'a juggler', 'a lamplighter', 'a ferryman', "a duke's food taster", 'a rat catcher'];
const MISHAP = ['the oven exploded', 'the bell fell on the mayor', 'nobody wanted to pay me', 'the geese turned on me', 'I sneezed during the king\'s speech', 'I fell asleep on duty, twice',
  'the river moved', 'the rats and I came to an understanding', 'I lit the wrong building', 'a lord took a dislike to my laugh'];
const CHANGED = ['with a beard down to here', 'speaking only in rhymes', 'married to a miller', 'twice as rich and half as kind', 'with a pet badger', 'and never said where they had been',
  'tanned as a saddle', 'with a limp and a lot of stories', 'unable to stand the colour green'];
const FAR = ['the coast', 'the far mountains', 'the capital', 'the desert', 'the frozen north', 'sea', 'the islands', 'a castle in the east', 'the big city'];
const HOMEFEEL = ['quiet, which suits me', 'noisy, which suits me', 'home, and that is enough', 'draughty in winter and buggy in summer, and I love it', 'the best spot in {area}, I would know',
  'better than it looks', 'full of nosy neighbours, bless them'];
const SKY = ['the stars over {area} are brighter than anywhere', 'a shooting star landed in my turnip field once, or a very bright beetle', 'the moon follows me home, I am sure of it',
  'there is a red star that only shows in autumn; I call it Grandad', 'the clouds here move against the wind, watch'];
const ADVICE = ['never trust a bridge you can hear', 'always carry a dry pair of socks', 'be kind to cooks', 'a smile costs nothing and gets you soup', 'do not wake a sleeping goose',
  'count your fingers after shaking hands with a peddler', 'never name a pig you plan to eat', 'when lost, follow the ducks', 'walk slower and you will see twice as much'];

// ---- what each kind says first (half the time a person opens with one) ----
const OPEN: Record<NpcKind, string[]> = {
  traveller: ['Fine day for the road.', 'Ah, more walkers! Good.', 'My feet hurt. How are yours?', 'Long way from home, you four?', 'Oh! You startled me.', 'Hello, hello.'],
  farmer: ['Mind the turnips!', 'Up since dawn, me.', 'Careful, I just planted there.', 'Fine weather for growing.', 'Oh, visitors. Grand.', 'Hello! Excuse the mud.'],
  pilgrim: ['Peace on your road.', 'Blessings, travellers.', 'The stars led me here. They are bad at directions.', 'Well met, wanderers.', 'Walk gently, friends.'],
  merchant: ['Wares? Sold out, sorry.', 'Customers! Oh, just heroes.', 'Bargains later. Stories now.', 'You have honest faces. Rare.', 'Coin for a tale? No? Free, then.'],
  bard: ['Ho! Heroes! Stand still, I am composing.', 'Ah, an audience!', 'Do you rhyme with anything? No matter.', 'Listen, this is a good one.', 'Tra-la. Oh, hello.'],
  scout: ['Quiet steps. The wild is listening.', 'Saw you coming a mile off.', 'You four move well. Mostly.', 'Keep your voice low out here.', 'Evening, or near enough.'],
};

// ---- story templates (any kind can tell them) ----
const STORY = [
  'My {kin} {name} went off to {far} {when} and came back {changed}.',
  'My {kin} {name} went off to {far} {when} and never wrote. If you meet someone with my nose, tell them to write.',
  'I lost {object} near {home} {when}. If you find it, I would like it back. Or keep it, it never liked me.',
  'Someday I will {dream}. Everyone laughs, but my {animal} believes in me.',
  'My {animal}, {pet}, ran off {when}. Answers to {pet}. Or does not, really.',
  'My {animal} {pet} is the cleverest {animal} in {area}. Opened a gate yesterday. Shut it after, too.',
  'My {kin} told me a story about {fear} {when}. I have been terrified ever since. Out here that comes up more than you would think.',
  'Nobody makes {food} like my {kin} {name}. Nobody should, honestly, but I miss it.',
  'I once {feat}, {when}. Nobody believes me, but my {kin} saw it.',
  '{When}, a stranger gave me {object} and told me to keep walking. I have been walking since.',
  'I have lived by {home} for {years} years. It is {homefeel}.',
  'They say {rumor}. {retort}',
  'I am saving up for {buy}. {coins} coins so far. Do not tell my {kin}.',
  'Every {daytime} I {habit}. Keeps me sane. Mostly.',
  'I used to be {pastjob}, until {mishap}. Now I do this.',
  'My {kin} {name} says I talk too much. My {kin2} says I do not talk enough. So I talk to travellers.',
  'If you pass {home}, say hello from {me} and my {animal}, {pet}. It will not answer, but it is polite.',
  'You know, {sky}. My {kin} {name} thinks I am mad.',
  'My advice? {Advice}. Took me {years} years to learn that.',
  'I had {food} for breakfast, lunch and supper. My {kin} made a pot of it {when} and it never ends.',
  '{When} I fell in love with someone who kept {animal}s. It did not last, but I still keep one.',
  'I am walking to {far} to give my {kin} back {object}. Took it {when}, felt bad ever since.',
  'My {kin} {name} is the best liar in {area}. Says hello, probably.',
  'I name every {animal} I meet. That one by the road was {pet}. Lovely creature.',
  'Do you know a cure for hiccups? Mine started {when}. My {kin} tried scaring me with {fear}. Did not work.',
  'Once a year I bake {food} for the whole of {home}. Last year my {animal} got to it first.',
  '{When} my {animal} found a hole in the ground that hums. I do not go near it. I do visit, though.',
  'I am writing a book about {fear}, {years} chapters so far. Mostly so I can stop being scared of {fear}.',
  'Heroes came by here {when}. Not as polite as you. One of them stepped on my {animal}.',
  'I dream about {food} most nights. Is that normal? My {kin} says no.',
  'I gave up {pastjob2} work because of {fear}. Long story. Mostly screaming.',
  'I collect buttons. I have {coins}. Would you like to see? No? Another time.',
  'My {kin} and I fell out {when}. Over {food}. I was right, too.',
  'I planted a tree for every year I have lived here. That makes {years}. Some of them are even alive. My {animal} ate the rest.',
  'I tried to {dream} {when}. Got as far as the next village. Next year, though.',
  'There is a rock near {home} shaped like my {kin} {name}. I talk to it every {daytime}. It listens better.',
  'Want some {food}? My {kin} made it {when}. It is a bit old. Like me. Still good, like me.',
  'I taught my {animal} {pet} to dance {when}. Now it will not stop.',
  'The last traveller through here owed me {coins} coins. If you see a tall fellow with one boot, that is him.',
  'I am not lost. I am taking the long way to {far}. It has been {years} days.',
  'My {kin} {name} could sing the birds out of the trees. I can sing them back in. It is a family thing.',
  'I got {object} {when} and have kept it in my pocket for luck ever since. Has not worked yet. Very patient luck.',
  'I came here {when} to get away from my {kin}. Then they moved here too.',
  'I race snails on {daytime}s. My snail is called {pet}. He has never won. I believe in him.',
  'My one rule: {advice}. My {kin} broke it {when}. We do not talk about it.',
  'I counted the stars over {area} {when}. Lost count at {coins} hundred and something. Started again.',
  'A wizard turned my {kin} into a {animal} {when}. Or my {kin} just left and the {animal} arrived. Hard to say.',
  'I sell {food} at the crossroads on {daytime}s. Come by. Bring your own spoon.',
  'I am the second-best whistler in {area}. The best is my {kin} {name}. I am working on it.',
  'I wrote a song about {home}. It has {years} verses. Want to hear one? Just one?',
];
// ---- kind-flavoured stories ----
const KIND_STORY: Record<NpcKind, string[]> = {
  traveller: ['I have walked every road in {area} but one. Saving it for when I am {years} years older.', 'I am heading for {far}. Or away from my {kin}. Same thing, really.',
    'My boots have been to {far} and back. My feet only got as far as {far}. The boots went on with my {kin}.'],
  farmer: ['The crows have eaten my {food} crop {years} years running. This year I planted rocks. Let them try.', 'My {animal} {pet} pulls the plough. Slowly. With complaints.',
    'Best harvest in {years} years, and the mice know it. My {kin} {name} wants the lot.'],
  pilgrim: ['I walk to every shrine in {area} once a year. My knees disagree with my faith. So does my {kin}.', 'I made a vow {when} to speak only kindness. It has been very hard around my {kin}.',
    'A shrine answered me once, {when}. It said: go home. I did not. I went to {far}.'],
  merchant: ['I sold {object} to a duke {when}. Best trade I ever made. It was not mine.', 'Buy low, sell high, and never sell {food} to your {kin}.',
    'I traded my {animal} for {object} {when}. My {kin} has not forgiven me. The {animal} has.'],
  bard: ['My ballad of {far} has {years} verses and one rhyme. I am proud of the rhyme.', 'I played for a king {when}. He clapped once. I live on that clap. So does my {animal}, {pet}.',
    'I am writing a song about you four. It goes to the tune of my {kin}\'s snoring. My {animal} {pet} howls along.'],
  scout: ['Wolf tracks by the water this morning, {coins} paces wide. All right, three paces. Walk in daylight.', 'I have mapped {area} {years} times. It moved the last time, I swear.',
    'Three days without a fire, {when}. Learned to like cold {food}.'],
};
// ---- local news: told once a person knows you a little ----
const PLACE = ['{town} is just {dir} of here. Warm beds, and the bread is nearly fresh.', 'If you want a roof tonight, {town} lies {dir}. Tell them {me} sent you. They will not care, but tell them.'];
const DEST = ['Bound for {dest}? Keep on and you will get there. Roads are like that.', '{dest}! I hear it is worth the walk.'];
const RARE = ['Seen a {rare} round here? Tap it quick before it hops off. They drop gold, heaps of it.', 'Watch for sparkles in {area}. That is a {rare}: rare, rich, and shy.'];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Fill a template's slots from pools, every choice seeded by `h` (and the slot). Null when it needs context this place lacks. */
function fill(t: string, h: number, me: string, ctx: FolkContext): string | null {
  const need = (k: string) => (k === 'home' && !ctx.home) || (k === 'town' && !ctx.town) || (k === 'dest' && !ctx.dest) || (k === 'rare' && !ctx.rare);
  if ([...t.matchAll(/\{(\w+)\}/g)].some(m => need(m[1].toLowerCase()))) return null;
  // The same slot in one story always gets the same word ("My goat Pip ... cleverest goat").
  const pick = (arr: string[], salt: number) => arr[ihash(h, salt, 0x51) % arr.length];
  const v: Record<string, () => string> = {
    kin: () => pick(KIN, 1), kin2: () => pick(KIN.filter(k => k !== pick(KIN, 1)), 2), name: () => firstName(ihash(h, 3, 0x52)), animal: () => pick(ANIMAL, 4), pet: () => pick(PET, 5),
    object: () => pick(OBJECT, 6), food: () => pick(FOOD, 7), when: () => pick(WHEN, 8), dream: () => pick(DREAM, 9), fear: () => pick(FEAR, 10), feat: () => pick(FEAT, 11),
    rumor: () => pick(RUMOR.filter(r => !(r.includes('{town}') && !ctx.town) && !(r.includes('{home}') && !ctx.home)), 12), retort: () => pick(RETORT, 13), buy: () => pick(BUY, 14),
    habit: () => pick(HABIT, 15), daytime: () => pick(DAYTIME, 16), pastjob: () => pick(PASTJOB, 17), pastjob2: () => pick(PASTJOB, 17).replace(/^an? /, ''), mishap: () => pick(MISHAP, 18),
    changed: () => pick(CHANGED, 19), far: () => pick(FAR, 20), homefeel: () => pick(HOMEFEEL, 21), sky: () => pick(SKY, 22), advice: () => pick(ADVICE, 23),
    years: () => String(3 + ihash(h, 24, 0x53) % 46), coins: () => String(7 + ihash(h, 25, 0x54) % 380),
    me: () => me, area: () => ctx.area, home: () => ctx.home ?? '', town: () => ctx.town?.name ?? '', dir: () => ctx.town?.dir ?? '', dest: () => ctx.dest ?? '', rare: () => ctx.rare ?? '',
  };
  // Pools may hold slots of their own ("climbed the tallest tree in {area}"): fill twice.
  let s = t;
  for (let i = 0; i < 3 && /\{\w+\}/.test(s); i++) s = s.replace(/\{(\w+)\}/g, (m, k: string) => {
    const f = v[k.toLowerCase()];
    if (!f) return m;
    const w = f();
    return k[0] === k[0].toUpperCase() ? cap(w) : w;
  });
  return s;
}

/**
 * What person `n` says on their `visit`-th chat: their own stories, the first two always theirs alone,
 * then on the third (one in three of them) a bit of local news (a town near, where the party is headed, a rare about), then
 * more stories. `me` is their first name.
 */
export function folkLine(seed: number, n: number, kind: NpcKind, me: string, ctx: FolkContext, visit = 0): string {
  const h = ihash(seed ^ 0x70f1, n, 0x11);
  // Only some folk pass on news (the same few lines from everyone is what this replaced).
  if (visit === 2 && ihash(h, 0x5b, 1) % 3 === 0) {
    const news = [...(ctx.town ? PLACE : []), ...(ctx.dest ? DEST : []), ...(ctx.rare ? RARE : [])];
    if (news.length) { const s = fill(news[ihash(h, visit, 0x55) % news.length], h, me, ctx); if (s) return s; }
  }
  const pool = [...STORY, ...KIND_STORY[kind], ...KIND_STORY[kind]];   // their own trade comes up a little more
  // Each visit a different template (a stride through the pool), skipping ones this place cannot fill.
  const start = ihash(h, 0x56, 1) % pool.length, stride = 1 + 2 * (ihash(h, 0x57, 1) % 13);
  for (let k = 0; k < pool.length; k++) {
    const i = (start + (visit + k) * stride) % pool.length;
    const s = fill(pool[i], ihash(h, visit + k, 0x58), me, ctx);
    if (!s) continue;
    const open = visit === 0 && ihash(h, 0x59, 1) % 2 === 0 ? OPEN[kind][ihash(h, 0x5a, 1) % OPEN[kind].length] + ' ' : '';
    return (open + s).length > 180 ? s : open + s;   // the talk bubble holds about 7 lines of 30
  }
  return OPEN[kind][h % OPEN[kind].length];
}
