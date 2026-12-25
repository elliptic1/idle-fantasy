// What people say in a town's venues and at its features (town-venues.ts decides which line and what
// comes of it). Text only. Every line fits a speech bubble: at most 125 characters once filled in
// (tests/town-venues.test.ts checks). {town} is the town's short name, {keeper} who is speaking.

/** A keeper's lines per kind of building: said when the party steps up, one per visit. */
export const VENUE_LINES: Record<string, string[]> = {
  tavern: [
    'Sit anywhere that isn’t sticky. That narrows it down, I know.',
    'The stew’s been going since spring. We just keep adding to it.',
    'No fighting inside. Outside’s fine. We sell tickets.',
    'First drink’s on the house. The house regrets it every time.',
  ],
  weapons: [
    'Swords on the left, bows on the right, regrets at the back.',
    'This blade slew a dragon. A small one. It was asleep. Still counts.',
    'Mind the rack. Everything on it is pointier than it looks.',
    'Your stance is off. Feet apart. There. Now you look expensive.',
  ],
  magic: [
    'Don’t touch the glowing ones. Don’t touch the others either.',
    'Wands half price! They only work half the time. Fair is fair.',
    'That jar? Bottled lightning. Shake it and it sulks.',
    'Everything here is enchanted. The broom mostly to avoid work.',
  ],
  alchemist: [
    'Careful! That one’s volatile. So is that one. Stand in the middle.',
    'A tonic for the road? Tastes like boot. Works like a charm.',
    'I turned lead into gold once. Turned back by teatime.',
    'If it bubbles green it heals. Blue, it also heals. Purple: run.',
  ],
  bakery: [
    'Fresh from the oven! Blow on it. No, harder. You’ve done this before.',
    'A pie for the heroes! Crust’s on the house. Filling’s a mystery.',
    'Up since four, me. The bread doesn’t respect a lie-in.',
    'Take a roll. Take two. You look like you fight on an empty stomach.',
  ],
  guild: [
    'Sign the ledger. Name, next of kin, favourite last words.',
    'Bounties on the board, trophies on the wall, excuses in the bin.',
    'We map every road in the land. The roads keep moving. It’s rude.',
    'Members get a discount on bandages. You’ll want that.',
  ],
  bank: [
    'Welcome! Your gold is safe with us. Mostly from you.',
    'The vault has seven locks. The eighth is a goose. Don’t ask.',
    'Interest today is very low. So is my interest in explaining it.',
    'We count every coin twice. Once in front of you. Once for joy.',
  ],
  stable: [
    'Mind Buttercup. She bites. That’s the pony. The horse is Tulip. She also bites.',
    'Best hay in {town}. I’d know. I sleep in it.',
    'Pet the grey one. Go on. He’s had a long week.',
    'Horses know the roads better than maps do. Shame about the spelling.',
  ],
  bathhouse: [
    'Hot pool on the left, cold on the right. The middle one we don’t discuss.',
    'Boots off! All of them. Yes, the smell is why we’re asking.',
    'A soak takes the road out of your bones. And off your everything else.',
    'Steam’s free. Towels are a coin. Dignity’s extra.',
  ],
  jeweler: [
    'That pebble in your pack? Let me see. Hm. That’s a pebble. I’ll give you a coin for the hope.',
    'Every gem tells a story. This one’s mostly about being expensive.',
    'Rings sized while you wait. Curses removed at your own risk.',
    'It’s not a fake. It’s an homage.',
  ],
  tailor: [
    'Arms up. Hm. You’ve been stabbed a lot. I can work with that.',
    'A cloak says “hero”. That cloak says “slept in a ditch”. Let me fix it.',
    'Pockets! Everyone forgets pockets. Where do you keep your potions? See.',
    'I can let it out. Adventuring is hungry work. I don’t judge.',
  ],
  fortune: [
    'Sit. I knew you’d come. I also knew you’d trip on the rug. Mind the rug.',
    'The cards say... a journey. They always say a journey. Lazy cards.',
    'Cross my palm with silver. Copper’s fine. Times are hard.',
    'I see four of you. Good. That’s how many there are. It’s working.',
  ],
  theatre: [
    'Tonight: “The Hero and the Very Large Rat”. It’s about you, loosely.',
    'Quiet in the stalls! The ghost in act two is a real ghost. Union rules.',
    'We need a tree for scene three. You, the tall one. Stand still.',
    'Every seat’s the best seat. Except that one. Pigeon.',
  ],
  mage: [
    'Ah. Visitors. Touch nothing. Breathe sparingly.',
    'I was in the middle of something vast. Now I’m in the middle of you.',
    'The tower’s bigger on the inside. I ran out of stairs and kept going.',
    'Ask your question. I’ll answer a different, better one.',
  ],
  museum: [
    'Don’t lean on that. It’s four hundred years old and holds a grudge.',
    'This is a genuine dragon scale. That is a genuine dinner plate. Mind the labels.',
    'Donations welcome. Monster teeth especially. We’re two short of a jaw.',
    'The oldest thing here is the caretaker. I’m the caretaker.',
  ],
  post: [
    'A letter for you! No, wait. Similar face. Different hero.',
    'The birds know every roof in the land. Wages are seeds. Morale is high.',
    'Parcels go out at noon, come back at one. We’re working on it.',
    'Write home. Your mother asked. She asks every week. Loudly.',
  ],
  herbalist: [
    'This one’s for coughs. This one’s for curses. Don’t mix them up. Again.',
    'Smell that? Moonmint. Clears the head. And the room.',
    'A sprig in your boot keeps blisters off. And friends, briefly.',
    'Everything here grew in {town} soil. That’s why it’s so stubborn.',
  ],
  fishmonger: [
    'Fresh this morning! This morning was a while ago, mind.',
    'That one winked at you. Means it’s fresh. Or you’re in trouble.',
    'Eel? Everyone says no to eel. One day someone will say yes.',
    'The cats of {town} salute you. They also follow you. Don’t run.',
  ],
  shipwright: [
    'She’ll float. They all float. It’s the staying afloat that costs extra.',
    'Mind the tar. And the pitch. And the caulk. Just mind everything.',
    'A good hull sings. That one’s humming. We’re nearly there.',
    'Built my first boat at six. It sank at seven. Learned plenty.',
  ],
  mill: [
    'Mind your fingers! The stone doesn’t stop for heroes.',
    'Flour gets everywhere. I’ve been this colour for twenty years.',
    'The wheel creaks when rain’s coming. It creaks a lot. It’s also just old.',
    'Grab that sack, would you? Other end. Lift with your legs!',
  ],
  school: [
    'Class! These are adventurers. No, Pip, you may not have the sword.',
    'Today’s lesson: slimes. Do we poke the slime? We do NOT poke the slime.',
    'Tell them about the world out there. Leave out the teeth.',
    'One of you can read maps? Wonderful. Half my class thinks north is “up the hill”.',
  ],
  inn: ['A second bed in town never hurts. Neither does a second breakfast.', 'Rooms upstairs, stew downstairs, gossip everywhere.'],
  shop: ['A bit of everything. Mostly string. People underestimate string.', 'If we don’t have it, you don’t need it. That’s the motto.'],
  library: ['Shh. The books are sleeping. Some of them bite when woken.', 'Returns go in the box. Overdue ones go in the other box. It’s deeper.'],
  church: ['The door is always open. The roof, sadly, also.', 'Light a candle. Mind the draught.'],
  armory: ['Our forge only mends. But it mends well.', 'Dents out, edges on. Back to work with you.'],
  house: ['Oh! Visitors. Wipe your boots. All eight of them.', 'Tea? It’s nettle. Everything’s nettle this year.'],
  barn: ['Mind the goat. She runs this barn. I just work here.'],
  // The builder's further kinds (town-kinds.ts).
  cartographer: [
    'Every map here is accurate. Some are accurate about places that moved.',
    'Here be dragons. No, really. I asked. They were quite firm about it.',
    'You’ve been walking the land? Sit. Describe every hill. I have ink.',
    'That blank bit? That’s where you come in. Off you go.',
  ],
  hall: [
    'The council sat for six hours on the matter of the duck pond. The ducks won.',
    'Sign the visitors’ book. Last entry: “fine town, odd smell”. Fair.',
    'By-law forty: no dragons on market day. It has never once been needed.',
    'The mayor will see you now. The mayor sees everyone. It’s a small town.',
  ],
  watch: [
    'All quiet. I say that every hour. One day it’ll be true all night.',
    'We’ve one cell and it’s got a regular. He likes the stew.',
    'Seen anything odd on the roads? Odder than you, I mean.',
    'Mind how you go. And if you see a goose, do not engage.',
  ],
  butcher: [
    'Sausages! Don’t ask what’s in them. I don’t. Works for everyone.',
    'That’s boar. That’s more boar. Good year for boar. Bad year for the boar.',
    'A hero marches on their stomach. Sounds painful. Have a pie instead.',
    'Monster steaks? No. Tried it once. It tried back.',
  ],
  carpenter: [
    'Measure twice, cut once, swear three times. That’s the craft.',
    'I made half the doors in this town. The other half stick.',
    'Shield need a new board? Leave it. Come back when the glue stops smelling.',
    'Mind the shavings. And the chisel. And the apprentice, he bites.',
  ],
  curios: [
    'Everything here has a story. Most of them are even true.',
    'That’s a monkey’s paw. Three wishes. Two left. Don’t ask.',
    'I buy anything. I sell everything. What happens between is my business.',
    'Careful with that jar. I don’t know what’s in it and it likes it that way.',
  ],
  warehouse: [
    'Crates in, crates out. Don’t ask me what’s in them. I don’t ask either.',
    'Mind your toes. The stack by the door has opinions about gravity.',
    'Something in crate nine has been knocking since Tuesday. We’re leaving it.',
  ],
  manor: [
    'The family is not at home. The family is never at home. I dust for nobody.',
    'Do wipe your boots. That carpet is older than your whole bloodline.',
    'Her ladyship collects adventurers’ autographs. Sign here. And here.',
  ],
  crypt: ['The caretaker sweeps round the oldest tomb, never up to it. Habit, he says.', 'Cold stone, colder air. The names on the walls go back further than the town.', 'Someone has left fresh candles. Nobody admits to it.'],
  lighthouse: ['Ships have come home by this lamp for two hundred years. One or two on purpose.', 'Mind the stairs. All hundred and nine. I count them every night.', 'The lamp wants trimming, the sea wants watching. Sit, if you’re staying.'],
};
export const VENUE_FALLBACK = ['Welcome, travellers. Mind the step.', 'Come in, come in. Have a look round.'];

/** What the leader (or the place itself) has to say at a feature. */
export const FEATURE_LINES: Record<string, string[]> = {
  statue: [
    'The plaque reads: “{hero}, who saved {town}. Twice. The second time by accident.”',
    'A stone hero points bravely at the bakery. The founders had priorities.',
    'Someone has polished the statue’s boot to a shine. For luck, they say.',
    'The statue of {hero}. The pigeons have opinions about it.',
  ],
  stall: [
    'Apples! Crisp as a cold morning! That one? That’s an onion. Still crisp.',
    'Ribbons, buttons, a slightly used crown. Everything must go!',
    'Hot chestnuts! Mind your fingers. And your tongue. And your friend.',
    'Cheese so strong it has its own stall. This is its stall.',
  ],
  notice: [
    'A notice: “LOST: one sock, left. Sentimental value. Also it is my only sock.”',
    'A notice: “Town meeting cancelled. Nobody could agree on when.”',
    'A notice: “To whoever is feeding the thing in the sewer: stop. Or bring enough for everyone.”',
    'A notice: “Wizard seeks assistant. Must not ask questions. Previous assistant asked questions.”',
  ],
  shrine: [
    'A wayside shrine. Someone left a honey cake. The ants are very devout.',
    'Travellers leave a pebble here for luck. The pile is taller than you are.',
    'The little stone face looks pleased to see you. It looks pleased at everyone.',
  ],
  cart: [
    'A cart with a wheel off. “Hold this,” says the carter. It’s the cart.',
    'The carter’s mule eyes your pack. It has been disappointed before.',
    'Turnips, turnips, a hat, turnips. Someone had a plan and it was turnips.',
  ],
  bandstand: [
    'An empty bandstand. A lone tuba sits there, thinking.',
    'The band’s on a break. The triangle player practises anyway. Bravely.',
    'Someone has chalked a setlist: “Song. Other Song. The Loud One.”',
  ],
  stage: [
    'A rehearsal: “To be, or—” “LINE!” “—not to be.” “Thank you.”',
    'An actor dies magnificently. Then again, with more arm.',
    'The painted dragon has one wing. “It’s a profile shot,” says the stagehand.',
  ],
  maypole: [
    'Ribbons snap in the wind. Somebody has clearly danced the wrong way round.',
    'The maypole leans a little. “Tradition,” says a passer-by. “And rot.”',
    'A child hands you a ribbon end and runs. You’re in the dance now.',
  ],
  pond: [
    'A duck regards you. You regard the duck. The duck wins.',
    'A frog on a lily pad. It croaks once, like a judge.',
    'You skip a stone. Four bounces! Nobody saw. Typical.',
  ],
  bench: [
    'A moment on the bench. The road will keep. It always does.',
    'Carved in the bench: “T + M”. And under it, newer: “M + somebody better”.',
    'The bench is warm. Someone was just here. Or the sun likes it.',
  ],
  'gallows-tree': [
    'An old tree with one long bare branch. Nobody ties their horse here.',
    'The rope is long gone. The ravens still keep the appointment.',
    'Children dare each other to touch the trunk. You touch it. Cold as a cellar.',
  ],
  signpost: [
    'The sign says “{town}”, pointing at the ground. Fair enough.',
    'One arm says “Away”. Another says “Further”. A third just says “No”.',
    'Somebody has turned the signpost round. Somebody thinks they’re funny.',
  ],
  ruin: [
    'Old stones, older than {town}. The mortar is still warm on one side. It shouldn’t be.',
    'A stub of a tower. The stair goes up nine steps and gives up.',
    'Carvings worn smooth. One still shows: a hand, holding a star.',
  ],
  beehive: [
    'The bees are busy. They do not have time for heroes.',
    'A drip of honey on the lid. You help yourself. The bees notice.',
    'The hive hums one long, contented note.',
  ],
  cauldron: [
    'The cauldron goes “blorp”. It sounds pleased with itself.',
    'A bubble rises, turns into a tiny cloud, and rains on your boot.',
    'You sniff it. Your eyebrows tingle. Probably fine.',
  ],
  'crystal-ball': [
    'In the crystal: mist, a road, and somebody who looks like you but better rested.',
    'The ball shows your future: you, looking into a ball. Fair.',
    'A flicker in the glass: a door, somewhere far, slightly open.',
  ],
  trophy: [
    'A mounted head with far too many teeth. The plaque says “Kevin”.',
    'A cracked shield on the wall. The dent is the size of a cow.',
    'Someone’s boot, in a glass case. “All that was left,” says the label, cheerfully.',
  ],
  cage: [
    'Something small and furry in a cage. The sign says “NOT A PET”. It winks.',
    'The cage is empty. The sign says “Invisible weasel, 40 G”. The cage rattles.',
    'A parrot that only says “behind you”. It has said it for years. Nobody buys it.',
  ],
  'dock-crane': [
    'The crane swings a crate over the water. Everyone pretends not to watch.',
    '“Heave!” Something heaves. “Not you!”',
    'A crate stamped “FRAGILE” lands like a meteor. The dockers nod: gently done.',
  ],
  telescope: ['A brass telescope, pointed at the sky. Someone has pencilled “WAS HERE” next to a star.', 'You look through the wrong end. The town looks adorable.'],
  'lighthouse-door': ['A hundred and nine steps, a wet handrail, and a view worth every one.', 'The lamp room smells of oil and old storms.'],
  'bounty-board': ['Bounties, pinned three deep. One just says “the Thing”. No reward listed.'],
  vault: ['A round steel door taller than a horse. It ticks, softly, like it’s thinking.'],
  grave: ['Old stones, older names. Someone keeps the grass short.', 'Here lies somebody’s gran. “She told you so,” says the stone.'],
  sewer: ['An iron grate. Below: drips, dark, and a smell with a personality.'],
  'crypt-door': ['A stone door in the hillside, chained shut.'],
  trapdoor: ['A trapdoor with an iron ring. Bolted from this side.'],
  'secret-door': ['A wall that sounds hollow when you knock.'],
  'well-rope': ['A rope goes down the well, knotted for climbing.'],
  // The builder's further things.
  pigeons: ['A dozen pigeons, one crust. The negotiations are tense.', 'The pigeons regard you. You have been judged, and found breadless.'],
  anvil: ['An anvil, ringing. The smith nods without missing a beat.', 'Sparks, hammer, hiss. A horseshoe happens in front of you.'],
  boat: ['A little boat, tied up and bobbing. Someone has named her “Probably Fine”.', 'Nets drying, a gull supervising. The boat smells of honest work.', 'A rowing boat with one oar. Its owner goes in circles, they say.'],
  pool: ['Warm water, steam, and a sign: “No swords in the pool. You know who you are.”', 'The bath steams gently. Your feet file a formal request.'],
  scarecrow: ['A scarecrow in a better hat than yours. A crow sits on it, unimpressed.', 'The scarecrow points two ways at once. Both wrong, says the farmer.'],
  hull: ['Half a ship, ribs to the sky. It will be the fastest in the bay. One day.', 'The shipwrights argue about the keel. The keel says nothing.'],
  globe: ['A globe of the world. Someone has drawn a small you on it, walking.', 'You spin the globe. Your finger lands in the sea. Typical.'],
  millstone: ['The great stone turns and the whole floor hums with it.', 'Flour in the air, flour in your hair. The miller calls it seasoning.'],
  horse: ['A horse looks you over, slowly, and goes back to its hay. You’ve been dismissed.', 'The horse accepts an apple and your apology for all the walking.'],
  'gem-case': ['Gems under glass, each on its own little cushion. Your purse sighs.', 'A ruby the size of a thumb. The price tag has its own price tag.'],
  exhibit: ['A glass case. Inside: one boot. The label says “Hero, left, c. long ago”.', 'A dragon’s tooth as long as your arm. The card says “replica”. The card is new.', 'A map of the world with a hole burnt in the middle. “Do not ask,” says the label.'],
  cell: ['One cell, one occupant, one tin cup. He waves. He’s in a lot.', 'The cell door is open. The prisoner stays. “The stew,” he explains.'],
};
export const FEATURE_FALLBACK = ['Worth a look. So you look.', 'You stop a moment. {town} goes on around you.'];

/** Who the town's statues are of. */
export const STATUE_HEROES = ['Brannoch the Bold', 'Old Queen Ysa', 'Tam Twice-Lucky', 'Saint Odwin of the Ladle', 'Captain Merrow', 'The Unknown Baker', 'Dame Hollis Ironkettle', 'Wend the Wanderer'];

/** People with a trade or a part to play (NpcRole): what they say when spoken to. */
export const ROLE_LINES: Record<string, string[]> = {
  barkeep: ['What’ll it be? We’ve ale, and we’ve the other ale.', 'You break it, you bought it. That goes for the regulars too.', 'Heard a good one today. Can’t repeat it. The priest’s in.'],
  bard: ['I’m writing a ballad about you! What rhymes with “mostly survived”?', 'One song, one coin. Two coins and I stop.', 'Every tale’s true if you sing it loud enough.'],
  weaponsmith: ['Edge, balance, weight. And a nice handle. People forget the handle.', 'I can tell a fighter by their grip. You grip like a tax collector.', 'Bring it back sharp or don’t bring it back.'],
  wizard: ['Do not perceive me. I’m busy.', 'Magic is simple. You just have to be very, very odd.', 'I’ve forgotten more spells than you’ll learn. It’s a real problem, actually.'],
  alchemist: ['Hold this. Don’t shake it. You’re shaking it.', 'Science is just magic with paperwork.', 'Is my hair on fire? Again? Thank you.'],
  baker: ['Flour, water, time. And a secret. The secret is butter.', 'You look like a currant bun person. I’m never wrong.', 'Don’t tell the tavern, but their pies are my pies.'],
  guildmaster: ['Adventuring is ninety parts walking. The other ten, we don’t put on the poster.', 'I’ve buried better heroes than you. Lovely services, all of them.', 'Keep your boots dry and your will written.'],
  banker: ['Time is money. This chat has cost you two coins. Joking. One.', 'I never forget a face. Or a debt. Mostly the debt.', 'Save a little every day. Says the man with the vault.'],
  stablehand: ['She likes you! That’s her liking face. The teeth are friendly.', 'Horses can smell fear. And carrots. Mostly carrots.', 'I talk to them all day. Better listeners than most.'],
  'fortune-teller': ['Your aura is... beige. A strong beige.', 'I see a great reward. I see it getting a little smaller. There. That’s tax.', 'Beware the third step. Any third step.'],
  jeweler: ['Hold still. Your eyes would make lovely earrings. A compliment! Mostly.', 'Gold doesn’t tarnish. People do.', 'I can tell real from fake by the bite. Of the customer.'],
  tailor: ['Stand straight. Straighter. That’s as straight as you go? All right.', 'Black hides blood. I’m just saying. For your line of work.', 'A stitch in time saves me doing it twice.'],
  actor: ['You, there! Have you ever died on stage? I have. Nightly.', 'I am not a tree. I am PLAYING a tree. Feel the difference.', 'The critics called me “present”. I’ll take it.'],
  gravedigger: ['Six foot down, every time. I’ve a stick for it.', 'Quiet neighbours. Never a complaint. Well. One.', 'Don’t mind the grave with the flowers. We don’t.'],
  beggar: ['Spare a coin? I used to be an adventurer. Then I took an invoice to the knee.', 'I know every stone of {town}. Some of them know me back.', 'Bless you, travellers. I’m keeping count of the kind ones.'],
  urchin: ['Psst. I know where things are hid. Not telling. Might tell. Got any pie?', 'Bet I can outrun you. Bet I already have your— no, kidding. Check, though.', 'The cats run this town. I’m their second in command.'],
  watchman: ['All’s well! I think. I’ve only checked the one street.', 'Move along. Or don’t. I’m not your mother.', 'Twelve years on the watch. Caught a cold once.'],
  fisher: ['It was THIS big. No. Bigger. My arms don’t go that far.', 'Patience. That’s the whole secret. Also worms.', 'The big one’s still down there. We have an understanding.'],
  sailor: ['The sea’s a harsh mistress. The land’s all right. Bit still, for my taste.', 'Seen a kraken once. Lovely eyes.', 'Red sky at night, I’m in the tavern. Red sky at morning, same.'],
  farmer: ['Turnips don’t grow themselves. Well. They do. But they complain.', 'Rain’s coming. My knee and my pig agree.', 'You fight monsters? I fight crows. Call it even.'],
  child: ['Is that a REAL sword? Can I hold it? Can I hold the shield? Can I hold the horse?', 'I’m going to be an adventurer. Or a goat. I haven’t decided.', 'My tooth fell out! Look! LOOK!'],
  elder: ['When I was young this was all fields. Then it was a town. Then fields. It goes in cycles.', 'Sit. I’ll tell you about the winter of the big snow. It’s a long one. Sit.', 'You remind me of someone. They’re dead now. Lovely person.'],
  pilgrim: ['Nine hundred leagues on foot. The blisters have names.', 'We walk to the shrine, then we walk back. It’s the walking, you see.', 'Peace on your road, friends. And decent boots.'],
  // The builder's further people.
  patron: ['Pull up a stool. The stew’s been going since my grandfather’s day. Same pot.', 'You’re those heroes! No? You’ve the look. Drink anyway.', 'I’m not hiding from my wife. I’m resting. Quietly. Behind this pillar.', 'They say the barkeep waters the ale. I say the well’s never been busier.'],
  vendor: ['Fresh today! Well. Fresh this week. Fresh in spirit.', 'Two for one! One for two, for you, as you’re heroes.', 'Best in {town}! The other stall says so too. One of us is lying.'],
  noble: ['Adventurers. How rustic. Do stand downwind.', 'One simply cannot get the dragons these days. Not like in father’s time.', 'I’d go adventuring myself, but there’s so much walking in it.'],
  curator: ['Admission is free. Leaving costs a donation. It’s a system.', 'Please don’t touch. Especially not that. It touches back.', 'If you find anything old out there, think of us. If it’s cursed, think of someone else.'],
  postmaster: ['Every bird knows its route. Gerald knows a shortcut. We don’t see Gerald much.', 'Neither rain nor snow nor wyvern. Well. One wyvern. We lost Tuesday’s bag.', 'Got a letter for the next town? You’re going that way anyway. It’s practically your job.'],
  herbalist: ['That one cures warts. That one causes them. Do not mix up the jars. I did once.', 'Chew this. No, don’t ask. Chew.', 'Moonmint for wounds, sourroot for nerves, and tea for everything else.'],
  fishmonger: ['Fish of the day is fish. It’s always fish. Ask me tomorrow, I’ll surprise you: fish.', 'Caught this morning! By whom, from where, I couldn’t say.', 'Mind the eel. It’s still got views.'],
  shipwright: ['Mind the pitch. It’s hot, it’s sticky, and it’s on your boot now.', 'She’ll float. They all float. It’s the staying floating that costs extra.', 'Forty years of boats and I still can’t swim. Motivates you to build them well.'],
  miller: ['Bring me grain, I give you flour. Bring me trouble, I’ve a very large stone.', 'The wheel turns, the stone turns, the day turns. I mostly stand here.', 'Flour’s honest work. You come out of it white as a ghost and twice as hungry.'],
  teacher: ['Spell “adventure” for the class. No, with a “u”. Thank you. Sit down.', 'Forty children and one of me. The dungeons don’t frighten me, friends.', 'If you meet a former pupil out there, tell them their homework’s still due.'],
  attendant: ['Soap’s extra. Looking at you lot, I’d call it an investment.', 'Towels on the left. Swords in the rack. Dignity is your own affair.', 'The hot pool is hot. The cold pool is a lesson.'],
  mapmaker: ['North is at the top. I had a rival who disagreed. He’s lost now.', 'Tell me where you’ve been and I’ll tell you where it actually is.', 'I draw the coastline from memory. The coastline has complained.'],
  mayor: ['Welcome to {town}! Vote for me. There’s no election. Vote anyway.', 'We’re very proud of the fountain. Or we will be, when we get one.', 'Any monsters you remove from the district are tax-deductible. Probably.'],
  butcher: ['Best cuts go early. You’re late. Have a look at the second-best cuts.', 'Chops, hocks, links. And a bone for the dog that’s been following you.', 'Sharpest knives in town. The smith sulks about it.'],
  carpenter: ['A table should outlive its maker. Mine all have, so far. Bit worrying.', 'If it’s wood, I can fix it. If it isn’t, I can hit it with something that is.', 'You lot go through shields like kindling. Good for business, mind.'],
  pawnbroker: ['That sword? Belonged to a hero. They all did. That’s rather the trouble with heroes.', 'Everything’s for sale. That too. No, not me. Make an offer, though.', 'Somebody pawned a crown here once. Never came back. Kings, eh.'],
  prisoner: ['I didn’t do it. Whatever it was. Was it the goose? It was the goose.', 'Lovely in here. Three meals, no wolves. You should try it.', 'Tell the mayor I’m sorry about the statue. And the other statue.'],
  mystery: ['...You can see me? Hm. Most people’s eyes slide right off.', 'Three knocks on the old door. Never four. Never.', 'This town keeps its secrets badly. Look under things.'],
};

/** A villager who knows something about the town's small mysteries (said now and then, when the story is at that point). */
export const STORY_HINTS = {
  sealedSeen: ['That old {thing}? {holder} keeps the key. Has done since before I was born.', 'Nobody’s opened the {thing} in my lifetime. {holder} would know why.'],
  graveSeen: ['The grave with the flowers? We don’t ask. You could bring some yourself, mind.', 'Fresh flowers every week on that one grave. Nobody’s ever seen who.'],
  sewerSeen: ['Something lives under the grate. The baker’s boy swears it likes crusts.', 'Don’t feed the thing in the sewer. That said, it’s partial to pie.'],
  errand: ['The {from} is waiting on something from the {to}. Has been all week.'],
  vault: ['Old box seven at the bank. Key went missing forty years back. Buried somewhere in town, they say.'],
  stranger: ['There’s a hooded one about. Never in the same place twice. Pays in coins nobody mints any more.'],
} as const;

// ---- the small stories ------------------------------------------------------------------------

export const SEALED_NAME: Record<string, string> = { 'crypt-door': 'crypt', trapdoor: 'cellar', 'secret-door': 'bricked-up door', 'well-rope': 'well', 'lighthouse-door': 'lighthouse' };
export const SEALED = {
  shut: {
    'crypt-door': 'A stone door, chained. The scratches are on the INSIDE. {holder} has the key, they say.',
    trapdoor: 'A cellar door, bolted and sealed with wax. The wax is new. {holder} keeps the key.',
    'secret-door': 'This wall is hollow. And there’s a keyhole in the brick. {holder} might know of a key.',
    'well-rope': 'An iron lid, padlocked over the well. Something knocks, far down. {holder} holds the key.',
    'lighthouse-door': 'The lighthouse door: locked, and the lamp is lit anyway. {holder} has the key.',
  } as Record<string, string>,
  key: [
    'The old {thing}? Nobody’s asked in years. Here. Take the key. Don’t tell me what you find.',
    'You want the key to the {thing}? ...Fine. If anything follows you out, it’s yours.',
    'That key’s been on my hook for thirty years. It hums sometimes. Take it. Please.',
  ],
  open: {
    'crypt-door': 'The door grinds open. Inside: one coffin, one chessboard, mid-game. Someone has been losing for a hundred years.',
    trapdoor: 'Down the steps: forty jars of pickles, a tiny throne, and a purse someone small left behind in a hurry.',
    'secret-door': 'The bricks swing in. A passage, a draught, and a shelf with a purse on it, as if left for you.',
    'well-rope': 'The lid comes off. Down the rope: a dry ledge, a lantern still warm, and a tin box.',
    'lighthouse-door': 'Up and up. At the top the lamp turns by itself. On the sill: a spyglass and a note: “Your turn.”',
  } as Record<string, string>,
  after: {
    'crypt-door': ['The crypt stands open. The chess game has moved on a turn. Black is still losing.', 'Somebody has dusted the coffin. And left a white pawn on the step.'],
    trapdoor: ['The cellar’s open. One jar of pickles is missing. Just the one.', 'The tiny throne has a tiny cushion now.'],
    'secret-door': ['The passage is open. The draught smells of fresh bread. It comes out behind the bakery.', 'New footprints in the dust. Small ones. Going your way.'],
    'well-rope': ['The lantern down the well is lit again. Not by you.', 'From below, faintly: humming. It’s quite a good tune.'],
    'lighthouse-door': ['The lamp turns. Out at sea, something answers: one flash, then two.', 'The note on the sill now reads: “Thank you. Same time next year.”'],
  } as Record<string, string[]>,
};

export const GRAVE = {
  first: 'One grave has no moss and no name. Fresh flowers, though. People cross the lane to avoid it.',
  again: ['The flowers on the nameless grave are fresh again. Nobody’s near.', 'The grave everyone avoids. The grass around it grows greener.'],
  lay: 'You lay the flowers down. The air warms. A voice, very polite: “Thank you. They spelled my name wrong, you see.”',
  whisper: 'The voice again, fainter: “One good turn deserves a road. Listen.”',
  rest: 'The voice again, fainter: “Walk easy, kind ones.” The tiredness lifts off you like a coat.',
  after: ['Fresh flowers again. Not yours. On the stone, in chalk, a name. Spelled properly.', 'The nameless grave has a name now. People have stopped crossing the lane.'],
  flowers: 'Take these, too. On the house. You’ve the look of someone who’s passed a grave lately.',
};

export const SEWER = {
  eyes: ['Two eyes blink in the dark under the grate. They look at your pack. They look hungry.', 'Under the grate: a rustle, a sniff, two patient eyes.'],
  fed: [
    'A small claw takes the crust, very gently. A pause. Then: purring? In a sewer?',
    'The crust vanishes. Something clean and round slides up between the bars: a coin, polished.',
    'A feast! Then a rummaging, and up through the bars comes a gift, wrapped in a leaf. A claw waves.',
  ],
  friend: ['A claw waves up from the grate. You have a friend in low places.', 'Down below, someone small is singing. Off-key, and happy.'],
  crust: 'And here: yesterday’s crust. Somebody will want it. Somebody always does.',
};

export const ERRAND_TEXT: Record<string, { ask: string; pickup: string; done: string; what: string }> = {
  mage: { what: 'the wizard’s order', ask: 'You have legs. Splendid. Fetch my order from the {to}. Don’t open it. Don’t LOOK at it.', pickup: 'The wizard’s order? Here. It’s ticking. It didn’t tick when I wrapped it.', done: 'It ticks! Perfect. You may have this, and my thanks, which are rarer.' },
  tailor: { what: 'the tailor’s parcel', ask: 'I’m short of buttons for the mayor’s coat. The {to} owes me a box. Would you?', pickup: 'For the tailor? One box, forty buttons. Count them. They count theirs.', done: 'Thirty-nine. Close enough! The mayor is missing one anyway. Here, for your trouble.' },
  bakery: { what: 'the baker’s pies', ask: 'These pies go to the {to}, hot. Run. Don’t eat one. I’ve counted.', pickup: 'The pies! Still warm. Hm. Six? The baker said seven. No? Six it is.', done: 'They got there hot? All six? ...All six. Here’s a coin and the seventh pie.' },
  guild: { what: 'the guild’s commission', ask: 'A commission’s ready at the {to}. Guild business. Bring it back and it’s worth your while.', pickup: 'Guild order. Sign here. And here. And here. That last one’s just my autograph book.', done: 'In one piece! That’s better than our last three couriers. Your cut.' },
  bank: { what: 'the bank’s sealed letter', ask: 'A sealed letter is waiting at the {to}. Very dull, very urgent. A coin in it for you.', pickup: 'The bank’s letter. Sealed twice. I only steamed it open the once.', done: 'Sealed... twice. Hm. Three seals when it left. Never mind. As promised.' },
  museum: { what: 'the museum’s exhibit', ask: 'The {to} has been “restoring” our exhibit for a year. Be a dear and fetch it back.', pickup: 'The museum piece? Yes. Done. It was done a year ago. Nobody came.', done: 'Oh, it’s lovely. It’s also upside down. Put it there. A token of our thanks.' },
};
export const ERRAND_THANKS = ['Back again? The last errand went so well I’m thinking up another.', 'No errands today. Enjoy it. It won’t last.'];
export const ERRAND_WAIT = 'Still waiting on {what}. The {to}. Go on.';

export const BOUNTY = {
  take: 'A fresh bounty: {n} monsters off the roads round {town}. Bring back the count, not the heads. We’ve a carpet.',
  wait: ['Your bounty: {left} to go. The roads won’t clear themselves.', '{left} more for the bounty. The board keeps count. Nobody knows how.'],
  claim: 'Bounty done! {n} fewer things with teeth. The guild pays its debts.',
  none: ['No new bounties today. The monsters are unionising. Come back tomorrow.', 'Board’s bare. Somebody thorough has been through. Oh. That was you.'],
};

export const VAULT = {
  hint: 'Box seven hasn’t been opened in forty years. The key was lost. Buried somewhere in {town}, the story goes.',
  open: 'That old key from the stash you dug up? It fits box seven. Inside: a purse, and a note: “Finders keepers. — Gran”.',
  after: ['Box seven stands empty. The clerk has framed Gran’s note.', 'Your gold is safe. Box seven is the talk of the bank.'],
};

export const STRANGER = {
  meet: [
    'We haven’t met. We will have, soon. Don’t look for me. I’ll be somewhere else.',
    'You found me again. Few do. Listen, then. I’ll say it once.',
    'Three times. Hm. This town is hiding something. {hint}',
    'Four. That’s the number I was told. Take this. I’ve carried it far too long.',
  ],
  later: [
    'Still walking? Good. So am I. One of us will get there.',
    'I was never here. Neither were you. Lovely weather we’re not having.',
    'Ask the statues. They see everything. They’re just very slow to answer.',
    'The road goes on after the map ends. I checked.',
  ],
  word: 'A word, for old times’ sake. Then I was never here.',
  hintNone: 'Look under things. Always look under things.',
  hintSealed: 'The {thing}. It was shut for a reason. A small one.',
  hintGrave: 'One grave wants flowers. That’s all it wants.',
  hintSewer: 'Something under the grate is lonelier than it is dangerous.',
};

export const ONCE = {
  telescope: 'Through the glass, past the last hills, something nobody has marked on a map.',
  telescopeNone: 'Through the glass: hills, more hills, and a cow that looks straight back at you.',
  'lighthouse-door': 'From the lamp room you can see for days. And out there, at the edge of it, something new.',
  'lighthouse-doorNone': 'From the lamp room: sea, sky, and one very small boat going the wrong way.',
  ruin: 'Under a loose stone in the ruin: a purse, older than the town. The coins have a face nobody remembers.',
  'well-rope': 'Down the rope, on a ledge: a bucket of wishes. Mostly copper. One isn’t.',
  'secret-door': 'The wall swings in on a hinge. A passage, a cobweb, and somebody’s forgotten rainy-day jar.',
} as Record<string, string>;

/** What a place gives when it gives something (the action bar's second line). */
export const PERK_NOTE: Record<string, string> = {
  rest: 'Well rested', heal: 'Patched up', rumour: 'A new place on the Map', gold: 'A little something', xp: 'Learned a thing or two', rep: 'The town takes note', item: 'A find!',
};
