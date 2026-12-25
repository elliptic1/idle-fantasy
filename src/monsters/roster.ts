// Every monster in the game, land by land. To add one, add a line to its land here; docs/monsters.md
// is the how-to, and the index of who already lives where (regenerate it after a change).
//
//   L  a classic local: a family's body in its own colours, plus a trait. Spawns whenever its land does.
//   R  the land's rare (about 2% of fights).     B  the land's boss, at its guardian lair.
//   V  a monster with a body plan of its own (monsters/bodies/) and a spawn rule. New ones are usually these.
//
// Append to the END of a land's list: a spawn roll picks by position. Never rename or reuse an id: saves
// and quests hold them.
//
// Families: 0 Slime, 1 Beetle, 2 Wisp, 3 Wolf, 4 Mushroom, 5 Bat, 6 Serpent, 7 Crab, 8 Imp, 9 Golem,
// 10 Treant, 11 Crystal, 12 Moth, 13 Scorpion, 14 Boar, 15 Drake. A body-plan monster keeps one for the
// game's rules (weaknesses, turn speed, kill quests), picked to suit: a skeleton is an Imp, a bear a Boar.
import { REGIONS } from '../content';
import { ELDERS, MOUNTAIN, WATERSIDE } from '../bigworld/fauna';
import { HOME } from './homes';
import type { Rank, SpawnRule, Species, Trait } from './species';

type Entry = Omit<Species, 'home'>;
const land = (home: number, list: Entry[]): Species[] => list.map(s => ({ ...s, home }));

const classic = (rank: Rank) => (id: string, name: string, family: number, hue: number, trait: Trait | undefined, note: string, hue2?: number): Entry =>
  ({ id, name, rank, family, hue, trait, note, hue2 });
const L = classic('local'), R = classic('rare'), B = classic('boss');
const V = (id: string, name: string, family: number, body: string, hue: number, hue2: number, rule: SpawnRule, note: string, attack: string, trait?: Trait): Entry =>
  ({ id, name, rank: 'local', family, hue, hue2, trait, note, body, rule, attack });
// ANY spawns whenever its land does, so it joins the everyday roster (quest boards, a new party's first fights).
const NIGHT: SpawnRule = { time: 'night' }, DAY: SpawnRule = { time: 'day' }, ANY: SpawnRule = {};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const FAUNA_NOTES: Record<string, string> = {
  'Harpy': 'Shrieks from the cliffs and dives at hats.',
  'Rock Golem': 'Looks like a boulder until it stands up.',
  'Mountain Troll': 'Lives under mountain bridges. Charges a toll.',
  'Frost Wolf': 'A wolf of the snowfields, white as the peaks.',
  'Griffon': 'Half eagle, half lion, all bad temper.',
  'Wyvern': 'Nests on the highest ledges, far above the clouds.',
  'Giant Frog': 'Its croak shakes the reeds.',
  'Lizardfolk': 'River hunters with spears and very good balance.',
  'Shore Crab': 'Pinches first, asks questions never.',
  'Water Serpent': 'Coils in deep river pools.',
  'Bog Wraith': 'A cold light that drifts over the marsh.',
  'Elder Wyvern': 'An ancient wyvern of the highest peaks. Carries treasure.',
  'Storm Griffon': 'Rides the thunderheads over the mountains.',
  'Frost Titan': 'A giant of ice that sleeps on the summits.',
};
// The altitude and water fauna that are drawn as what their names say (Todd 2026-12-25: a Griffon was a recoloured
// drake, a Giant Frog a slime). The family stays, so weaknesses, turn speed and kill quests are unchanged.
const FAUNA_BODY: Record<string, { body: string; attack: string; hue2: number }> = {
  'Harpy': { body: 'harpy', attack: 'Talon Dive', hue2: 345 },
  'Mountain Troll': { body: 'troll', attack: 'Boulder Smash', hue2: 28 },
  'Griffon': { body: 'griffon', attack: 'Rending Talons', hue2: 46 },
  'Storm Griffon': { body: 'griffon', attack: 'Rending Talons', hue2: 50 },
  'Giant Frog': { body: 'hopper', attack: 'Tongue Lash', hue2: 50 },
  'Lizardfolk': { body: 'lizardfolk', attack: 'Spear Thrust', hue2: 22 },
  'Bog Wraith': { body: 'ghost', attack: 'Bog Chill', hue2: 90 },
};
const fauna = (rank: Rank, s: { name: string; archetype: number; hue: number }, trait?: Trait): Entry =>
  ({ id: slug(s.name), name: s.name, rank, family: s.archetype, hue: s.hue, trait, note: FAUNA_NOTES[s.name] ?? '', ...FAUNA_BODY[s.name] });
const HIGH_TRAIT: Record<string, Trait> = { 'Rock Golem': 'rocks', 'Mountain Troll': 'moss', 'Frost Wolf': 'frost', 'Wyvern': 'spikes' };
const WET_TRAIT: Record<string, Trait> = { 'Giant Frog': 'spots', 'Shore Crab': 'bubbles', 'Water Serpent': 'fins', 'Bog Wraith': 'glow' };


export const SPECIES: readonly Species[] = [
  // ---- Sunpetal Downs ----
  // Everyday families: Slime, Mushroom, Bat, Wolf.
  ...land(HOME.Downs, [
    L('dewdrop-jelly', 'Dewdrop Jelly', 0, 110, 'leaf', 'Wobbles through the morning grass, sipping dew.'),
    L('puffcap', 'Puffcap', 4, 20, 'spots', 'Sneezes clouds of sleepy spores when startled.', 50),
    L('petalwing', 'Petalwing', 5, 300, 'petals', 'A bat that sleeps upside down in flower beds.', 330),
    L('shadow-wolf', 'Shadow Wolf', 3, 35, undefined, 'Hunts the meadows at dusk with burning red eyes.'),
    R('golden-jelly', 'Golden Jelly', 0, 48, 'crown', 'A jelly that swallowed a crown. Rarely seen, never forgotten.'),
    B('thornhide-boar', REGIONS[0].bossName, 14, 290, 'crown', 'Guards the Downs. Its hide is a hedge of thorns.', 48),
    V('glowmite-swarm', 'Glowmite Swarm', 12, 'swarm', 60, 70, NIGHT, 'A cloud of fireflies that rises from the meadows after dark. Stings like nettles.', 'Swarm'),
    V('sunshell-snail', 'Sunshell Snail', 0, 'snail', 42, 60, DAY, 'Suns its golden shell on warm afternoons. Hides at dusk.', 'Slime Spit'),
    V('hay-haunt', 'Hay Haunt', 8, 'scarecrow', 14, 45, NIGHT, 'By day a scarecrow. After dark it climbs down and minds the fields itself.', 'Pitchfork'),
  ]),
  // ---- Briarwood ----
  // Everyday families: Treant, Beetle, Bat, Mushroom, Wolf.
  ...land(HOME.Briarwood, [
    L('mossback', 'Mossback', 10, 95, 'moss', 'A young treant, mossy and slow, and very patient.'),
    L('thorn-beetle', 'Thorn Beetle', 1, 140, 'spikes', 'Its shell grows thorns like a rose bush.', 100),
    L('hollow-bat', 'Hollow Bat', 5, 260, 'eyes', 'Lives in hollow trees. Has more eyes than it needs.'),
    L('lantern-cap', 'Lantern Cap', 4, 30, 'glow', 'Glows at night so travellers walk straight into it.', 60),
    L('briar-wolf', 'Briar Wolf', 3, 120, 'spikes', 'A wolf grown wild with brambles down its back.', 100),
    R('silverbark', 'Silverbark', 10, 200, 'crystal', 'An ancient treant with bark like moonlit silver.', 190),
    B('elder-barkwalker', REGIONS[1].bossName, 10, 275, 'crown', 'The oldest tree in Briarwood, and the angriest.', 48),
    V('gloomhoot', 'Gloomhoot', 5, 'owl', 30, 55, NIGHT, 'Watches the forest paths at night with lamp-bright eyes.', 'Talons'),
    V('pollen-pixie', 'Pollen Pixie', 2, 'fairy', 320, 60, DAY, 'Flits between the sunbeams in Briarwood glades, flinging sparks.', 'Pixie Spark'),
    V('briar-snapper', 'Briar Snapper', 10, 'flytrap', 110, 340, { near: 'forest' }, 'Waits rooted in the undergrowth with its jaws open. Do not step there.', 'Snap'),
    V('thornback-weaver', 'Thornback Weaver', 1, 'spider', 100, 60, { near: 'forest' }, 'Strings webs from trunk to trunk deep in the wood.', 'Venom Fang', 'spikes'),
    V('bramble-bear', 'Bramble Bear', 14, 'bear', 24, 40, { near: 'forest', solo: true }, 'The biggest thing in Briarwood, and it knows it.', 'Maul', 'moss'),
  ]),
  // ---- Amber Dunes ----
  // Everyday families: Scorpion, Crab, Serpent, Slime.
  ...land(HOME.Dunes, [
    L('dune-stinger', 'Dune Stinger', 13, 40, undefined, 'Buries itself in warm sand and waits for ankles.'),
    L('sand-hermit', 'Sand Hermit', 7, 25, 'shell', 'A crab that wears an old clay pot as a shell.', 30),
    L('dust-adder', 'Dust Adder', 6, 50, 'horns', 'Horned and quick. Its rattle sounds like sand.'),
    L('sunbaked-ooze', 'Sunbaked Ooze', 0, 30, 'rocks', 'An ooze dried to a crust on top, still gooey inside.'),
    R('glass-scorpion', 'Glass Scorpion', 13, 180, 'crystal', 'Made of sand turned to glass by lightning.', 170),
    B('dunestinger-matriarch', REGIONS[2].bossName, 13, 220, 'crown', 'Mother of every stinger in the dunes.', 48),
    V('sandmaw', 'Sandmaw', 6, 'worm', 36, 10, { near: 'sand', solo: true }, 'A worm as long as a caravan. Feel the sand tremble, then run.', 'Engulf'),
    V('sand-lynx', 'Sand Lynx', 3, 'cat', 38, 50, ANY, 'A tufted desert cat the colour of the dunes. You see it when it pounces.', 'Pounce'),
    V('sunscale-frill', 'Sunscale Frill', 6, 'lizard', 34, 15, DAY, 'Basks on hot rocks by day and flares an orange frill at anyone close.', 'Frill Bite'),
    V('sun-ant', 'Sun Ant', 13, 'ant', 12, 50, DAY, 'Marches in long lines over the hot sand. Gone underground by nightfall.', 'Mandibles'),
    V('tomb-wrapper', 'Tomb Wrapper', 9, 'mummy', 42, 140, NIGHT, 'Climbs out of buried tombs once the dunes cool at night.', 'Grasp'),
  ]),
  // ---- Moonfen ----
  // Everyday families: Wisp, Serpent, Moth, Slime, Imp.
  ...land(HOME.Moonfen, [
    L('will-o-lantern', 'Will-o-Lantern', 2, 190, 'glow', 'Bobs over the black water, pretending to be a lamp.', 160),
    L('fen-eel', 'Fen Eel', 6, 150, 'glow', 'Its glowing spots lure frogs, and the odd traveller.', 90),
    L('dusk-moth', 'Dusk Moth', 12, 280, 'eyes', 'Its wings are covered in staring eye spots.'),
    L('bog-gloop', 'Bog Gloop', 0, 80, 'bubbles', 'Burps marsh gas. Smells exactly as you expect.', 140),
    L('murk-imp', 'Murk Imp', 8, 300, 'horns', 'Steals boots left on the bank. Nobody knows why.'),
    R('moonlit-moth', 'Moonlit Moth', 12, 220, 'stars', 'Only flies on nights with a full moon.', 200),
    B('gloom-moth-queen', REGIONS[3].bossName, 12, 100, 'crown', 'Her wings dim every lantern in the fen.', 48),
    V('sheetwraith', 'Sheetwraith', 2, 'ghost', 190, 160, NIGHT, 'A drowned traveller\'s ghost. It moans over the fen when the moon is up.', 'Chill Touch'),
    V('web-lurker', 'Web Lurker', 1, 'spider', 280, 0, NIGHT, 'Spins between the reeds by moonlight. The red hourglass is a warning.', 'Venom Fang'),
    V('fen-hydra', 'Fen Hydra', 6, 'hydra', 150, 48, { solo: true }, 'Three heads, and they never agree on dinner. You will do.', 'Triple Bite'),
    V('marsh-darter', 'Marsh Darter', 12, 'dragonfly', 195, 330, DAY, 'A dragonfly as long as a spear, and about as friendly.', 'Needle Dive'),
  ]),
  // ---- Rimecrest ----
  // Everyday families: Wolf, Crystal, Golem, Bat.
  ...land(HOME.Rimecrest, [
    L('snowmane', 'Snowmane', 3, 40, 'petals', 'A cream-white wolf. Snowflakes drift from its mane as it runs.', 200),
    L('rime-shard', 'Rime Shard', 11, 190, undefined, 'A living crystal of ice. It hums in the cold.'),
    L('glacier-golem', 'Glacier Golem', 9, 210, 'frost', 'A golem of packed snow and blue glacier ice.', 195),
    L('icewing', 'Icewing', 5, 220, 'frost', 'A bat with frost on its wings. Its bite is cold.', 195),
    R('aurora-shard', 'Aurora Shard', 11, 140, 'stars', 'Shines green and violet like the northern lights.', 280),
    B('frostbound-colossus', REGIONS[4].bossName, 9, 30, 'crown', 'A giant frozen mid-stride long ago. It thawed.', 48),
    V('snowy-owl', 'Snowy Owl', 5, 'owl', 210, 48, DAY, 'Hunts the bright snowfields by day, when the glare hides it.', 'Talons'),
    V('rimeback-tortoise', 'Rimeback Tortoise', 7, 'turtle', 196, 200, { solo: true }, 'Carries a glacier on its back. Very slow, very hard to hurt.', 'Shell Slam', 'frost'),
    V('drift-mammoth', 'Drift Mammoth', 14, 'mammoth', 22, 45, { near: 'snow', solo: true }, 'Ploughs through snowdrifts taller than houses. Do not stand in front.', 'Tusk Toss'),
    V('frostbeak', 'Frostbeak', 5, 'penguin', 222, 44, DAY, 'Very dignified, until it throws itself at you on its belly.', 'Belly Slide'),
  ]),
  // ---- Ember Ruins (the lava fields) ----
  // Everyday families: Wisp, Imp, Golem, Drake, Beetle.
  ...land(HOME.Ember, [
    L('cinder-wisp', 'Cinder Wisp', 2, 15, 'flame', 'An ember that would not go out.', 40),
    L('ash-imp', 'Ash Imp', 8, 0, 'horns', 'Lights fires for fun. Bad at putting them out.'),
    L('slag-golem', 'Slag Golem', 9, 25, 'flame', 'Molten stone that cooled into a grumpy shape.', 30),
    L('ember-drakeling', 'Ember Drakeling', 15, 10, 'spikes', 'A little drake that hatched in the ashes.', 40),
    L('coal-beetle', 'Coal Beetle', 1, 35, 'flame', 'Its shell glows red when it is cross.', 20),
    R('phoenix-wisp', 'Phoenix Wisp', 2, 45, 'crown', 'Born from a fire that sang. It still sings.', 30),
    B('cinderwing-drake', REGIONS[5].bossName, 15, 190, 'crown', 'It burned the city down. It liked it.', 48),
    V('magma-brute', 'Magma Brute', 9, 'elemental', 10, 30, { near: 'lava' }, 'Climbs out of the lava pools, still molten inside.', 'Molten Fist'),
    V('cinder-salamander', 'Cinder Salamander', 15, 'lizard', 4, 40, { near: 'lava' }, 'Swims in lava like a newt in a pond.', 'Fire Bite', 'flame'),
    V('magmaw', 'Magmaw', 6, 'worm', 2, 30, { near: 'lava', solo: true }, 'A worm that tunnels through cooling lava. The ground glows where it went.', 'Engulf', 'flame'),
    V('ash-crawler', 'Ash Crawler', 1, 'centipede', 20, 32, ANY, 'A centipede as long as a cart, black with soot and glowing at the joints.', 'Sting'),
    V('ember-toad', 'Ember Toad', 0, 'hopper', 18, 50, { near: 'lava' }, 'Sits by the lava pools to keep warm, and spits sparks.', 'Tongue Lash'),
    V('cinder-shade', 'Cinder Shade', 2, 'ghost', 16, 30, { time: 'night' }, 'The ghost of a burned city, glowing like an ember after dark.', 'Searing Touch'),
  ]),
  // ---- Glasscoral Shoals ----
  // Everyday families: Crab, Slime, Serpent, Crystal, Moth.
  ...land(HOME.Shoals, [
    L('coral-crab', 'Coral Crab', 7, 170, 'coral', 'Grows a little coral garden on its back.', 340),
    L('tide-jelly', 'Tide Jelly', 0, 185, 'bubbles', 'Washed up on the rocks, and stayed to sulk.', 170),
    L('reef-eel', 'Reef Eel', 6, 160, 'spots', 'Darts between tide pools faster than you can blink.', 30),
    L('sea-glass', 'Sea Glass', 11, 175, 'bubbles', 'Smooth green glass that rolled up the beach and woke.', 170),
    L('spray-moth', 'Spray Moth', 12, 195, 'petals', 'Rides the salt spray. Its wings are always damp.', 180),
    R('pearl-crab', 'Pearl Crab', 7, 330, 'shell', 'Carries a giant pearl and will not share it.', 40),
    B('tidecrown-crab', REGIONS[6].bossName, 7, 350, 'crown', 'King of the shoals, with a crown of coral.', 48),
    V('tidepool-snail', 'Tidepool Snail', 0, 'snail', 176, 330, ANY, 'Its shell is a little rock pool, with tiny crabs living in it.', 'Slime Spit', 'bubbles'),
    V('pearl-snapper', 'Pearl Snapper', 7, 'clam', 285, 330, DAY, 'It shows you the pearl first. That is the trap.', 'Clamp Shut'),
    V('spindle-urchin', 'Spindle Urchin', 13, 'urchin', 265, 340, NIGHT, 'Rolls up the beach at night. Best not to step on it, or near it.', 'Spine Volley'),
  ]),
  // ---- Skyspire Steppe ----
  // Everyday families: Bat, Wolf, Imp, Boar, Wisp.
  ...land(HOME.Skyspire, [
    L('gale-bat', 'Gale Bat', 5, 270, 'wings', 'Rides the wind between the pillars, never flapping.', 250),
    L('steppe-wolf', 'Steppe Wolf', 3, 250, 'horns', 'A horned wolf of the high plains.'),
    L('kite-imp', 'Kite Imp', 8, 290, 'wings', 'An imp that flies on leaf wings. Badly.', 100),
    L('plains-boar', 'Plains Boar', 14, 260, 'horns', 'Charges at anything that moves. Or doesn\'t.'),
    L('zephyr-wisp', 'Zephyr Wisp', 2, 300, 'petals', 'A puff of violet wind with a face.', 280),
    R('thunder-boar', 'Thunder Boar', 14, 50, 'stars', 'Its hooves crackle with lightning when it runs.', 60),
    B('skyhorn-charger', REGIONS[7].bossName, 14, 80, 'crown', 'Its horn once split a pillar in two.', 48),
    V('rattlebones', 'Rattlebones', 8, 'skeleton', 40, 190, NIGHT, 'An old soldier of the steppe wars, still on patrol after dark.', 'Rusty Hack'),
    V('pillar-cyclops', 'Pillar Cyclops', 9, 'cyclops', 24, 90, { solo: true }, 'Knocks the tops off stone pillars to see what is on them.', 'Club Smash'),
    V('blade-mantis', 'Blade Mantis', 1, 'mantis', 95, 50, DAY, 'Stands as still as the tall grass, right up until it does not.', 'Twin Scythes'),
  ]),
  // ---- Starfall Crater ----
  // Everyday families: Crystal, Moth, Wisp, Golem, Drake.
  ...land(HOME.Starfall, [
    L('star-shardling', 'Star Shardling', 11, 310, 'stars', 'A splinter of the fallen star, still warm.', 60),
    L('comet-moth', 'Comet Moth', 12, 320, 'glow', 'Leaves a trail of glitter where it flies.', 60),
    L('glint-wisp', 'Glint Wisp', 2, 290, 'stars', 'Twinkles like a star that came down to look around.', 55),
    L('meteor-golem', 'Meteor Golem', 9, 300, 'rocks', 'Built from meteor rock. Heavy, and a bit magnetic.'),
    L('nova-drake', 'Nova Drake', 15, 330, 'crystal', 'Crystals grow along its spine as it ages.', 300),
    R('prismatic-drake', 'Prismatic Drake', 15, 180, 'crystal', 'Its scales split light into rainbows.', 300),
    B('prism-heart', REGIONS[8].bossName, 11, 130, 'crown', 'The glowing heart of the fallen star.', 48),
    V('star-jelly', 'Star Jelly', 0, 'jelly', 300, 60, NIGHT, 'Drifts through the crater air on starry nights, glowing like the star that fell.', 'Starsting', 'stars'),
    V('astral-gazer', 'Astral Gazer', 2, 'beholder', 275, 170, NIGHT, 'Something looked out of the fallen star, and has not blinked much since.', 'Star Glare'),
    V('crater-roller', 'Crater Roller', 1, 'armadillo', 215, 40, DAY, 'Practises on the crater walls all day. You are the skittles.', 'Bowl Over'),
  ]),
  // ---- The Veilward Rim ----
  // Everyday families: Imp, Drake, Crystal, Moth, Treant.
  ...land(HOME.Rim, [
    L('veil-imp', 'Veil Imp', 8, 230, 'mask', 'Wears a bone mask. Nobody has seen what is under it.'),
    L('gloam-drake', 'Gloam Drake', 15, 250, 'horns', 'A drake of the dusk, with long curling horns.'),
    L('hollow-crystal', 'Hollow Crystal', 11, 200, 'eyes', 'A crystal with eyes inside it. They follow you.'),
    L('aurora-moth', 'Aurora Moth', 12, 280, 'stars', 'Glows faintly with the colours of the mist.', 160),
    L('mistwood', 'Mistwood', 10, 220, 'glow', 'A treant made of mist and moonlight.', 170),
    R('void-treant', 'Void Treant', 10, 270, 'eyes', 'A treant from somewhere past the edge of the map.', 300),
    B('veil-warden', REGIONS[9].bossName, 15, 60, 'crown', 'Keeper of the edge of the world.', 48),
    V('dusk-panther', 'Dusk Panther', 3, 'cat', 262, 170, NIGHT, 'Only its teal eyes show in the mist. By day nobody has ever seen one.', 'Pounce'),
    V('veil-reaper', 'Veil Reaper', 2, 'reaper', 255, 170, NIGHT, 'Walks the edge of the world at night, tidying up.', 'Soul Sweep'),
    V('false-chest', 'False Chest', 8, 'mimic', 22, 48, DAY, 'All teeth, no treasure. Well, a little treasure.', 'Chomp'),
  ]),
  // ---- Highlands ----
  // High ground in any land. The first six and the elders come from the altitude table (bigworld/fauna.ts).
  ...land(HOME.Highlands, [
    ...MOUNTAIN.map(s => fauna('local', s, HIGH_TRAIT[s.name])),
    ...ELDERS.map(s => fauna('rare', s, 'crown')),
    V('frostmane-yeti', 'Frostmane Yeti', 9, 'yeti', 200, 190, { minAlt: 0.45, solo: true }, 'Lives above the snow line. Its roar starts avalanches.', 'Avalanche'),
    V('crag-ram', 'Crag Ram', 14, 'ram', 32, 40, { minAlt: 0.35 }, 'Leaps from ledge to ledge and butts anything on its path.', 'Headbutt'),
    V('peak-eagle', 'Peak Eagle', 15, 'eagle', 28, 46, { minAlt: 0.35, time: 'day' }, 'Circles the summits on the warm winds of the day.', 'Stoop'),
    V('crag-weaver', 'Crag Weaver', 1, 'spider', 214, 50, { minAlt: 0.35, time: 'night' }, 'Spins webs across mountain passes after dark.', 'Venom Fang', 'rocks'),
    V('rune-brute', 'Rune Brute', 9, 'elemental', 222, 190, { minAlt: 0.45 }, 'A mountain\'s heart of stone, held together by old blue runes.', 'Rune Fist'),
  ]),
  // ---- Riverbanks ----
  // Rivers, lakes and marshes in any land. The first five come from the wetness table (bigworld/fauna.ts).
  ...land(HOME.Riverbanks, [
    ...WATERSIDE.map(s => fauna('local', s, WET_TRAIT[s.name])),
    { ...R('jade-frog', 'Jade Frog', 0, 150, 'crown', 'A frog carved from living jade. It croaks in chimes.', 48), body: 'hopper', attack: 'Chiming Croak' },
    V('mire-toad', 'Mire Toad', 0, 'hopper', 92, 30, ANY, 'A warty toad the size of a dog. Its tongue is faster than an arrow.', 'Tongue Lash'),
    V('sky-heron', 'Sky Heron', 5, 'heron', 205, 36, DAY, 'Stalks the shallows by day on long legs, stabbing with its bill.', 'Spear Bill'),
    V('logjaw', 'Logjaw', 15, 'croc', 100, 50, DAY, 'It is not a log. It was never a log.', 'Death Roll'),
    V('river-kelpie', 'River Kelpie', 14, 'kelpie', 200, 150, NIGHT, 'A fine wet horse that offers you a ride across. Say no.', 'Drowning Stamp'),
  ]),
  // ---- Open Sea ----
  // Sea creatures only (Todd 2026-12-21). The Kraken and Ghost Whale are hand-drawn and always come alone. Ids are kept from
  // when some were a ship, a golem and a drake, so bestiaries and quests in old saves still count them.
  ...land(HOME.Sea, [
    { ...L('kraken', 'Kraken', 6, 280, undefined, 'Eight arms, one appetite.'), special: 'kraken' },
    { ...L('ghost-ship', 'Ghost Whale', 9, 150, undefined, 'A pale old whale that sank long ago and never stopped swimming.'), special: 'ghost' },
    L('sea-serpent', 'Sea Serpent', 6, 175, 'spikes', 'Its back rises from the waves like a row of hills.', 200),
    L('giant-crab', 'Giant Crab', 7, 8, 'spikes', 'Big enough to sink a rowing boat.'),
    { ...L('drift-jelly', 'Drift Jelly', 0, 300, 'bubbles', 'A jelly as big as a cart, drifting with the tide.', 280), body: 'jelly', attack: 'Sting' },
    { ...L('storm-ray', 'Storm Ray', 5, 205, undefined, 'Leaps clear of the waves before a storm.', 60), body: 'ray', attack: 'Tail Whip' },
    { ...L('reef-golem', 'Reef Octopus', 7, 165, 'coral', 'Wears coral and barnacles like a suit of armour.', 340), body: 'octo', attack: 'Tentacle Whip' },
    { ...L('brine-drake', 'Brine Seahorse', 6, 190, undefined, 'A seahorse as tall as a mast. It spits salt water.', 48), body: 'seahorse', attack: 'Brine Jet' },
    { ...R('abyssal-ray', 'Abyssal Ray', 5, 250, 'stars', 'Rises from the deepest water only once in a long while.', 180), body: 'ray', attack: 'Tail Whip' },
    { ...B('sea-guardian', 'Sea Guardian', 6, 190, undefined, 'The great beasts that guard the open sea. Any one counts.'), special: 'kraken' },
    V('reefjaw', 'Reefjaw', 6, 'fish', 205, 0, { water: 'sea' }, 'A shark that follows boats for scraps, and sometimes for sailors.', 'Bite'),
    V('lanternfin', 'Lanternfin', 6, 'fish', 236, 60, { water: 'sea', time: 'night' }, 'A deep-water shark that surfaces at night, glowing spots and all.', 'Bite', 'glow'),
    V('shell-titan', 'Shell Titan', 7, 'turtle', 140, 45, { water: 'shore', solo: true }, 'A turtle as big as a cottage, with a reef on its back. Comes ashore to rest.', 'Shell Slam', 'coral'),
    V('tide-octo', 'Tide Octo', 7, 'octo', 352, 30, { water: 'shore' }, 'Crawls out of the surf to raid the tide pools.', 'Tentacle Whip'),
    V('moon-jelly', 'Moon Jelly', 0, 'jelly', 220, 190, { water: 'shore', time: 'night' }, 'Rises on moonlit nights and drifts onto the beaches.', 'Sting'),
  ]),
  // ---- Mistveil Isle ----
  // Mistveil Isle (monsters/isle.ts): four monsters found nowhere else, and its own boss.
  ...land(HOME.Isle, [
    L('opal-slime', 'Opal Slime', 0, 320, 'crystal', 'Shimmers every colour at once. Found only on the isle.', 180),
    L('totem-golem', 'Totem Golem', 9, 30, 'mask', 'Carved by someone long gone, and still keeping watch.', 120),
    L('sunfeather-drake', 'Sunfeather Drake', 15, 345, 'wings', 'A drake with sunset-red feathers instead of scales.', 45),
    L('mist-moth', 'Mist Moth', 12, 160, 'glow', 'Its wings are made of the isle\'s mist.', 190),
    B('isle-sovereign', 'The Mistveil Sovereign', 10, 330, 'crown', 'The ancient tree-king of the hidden isle.', 48),
  ]),
];
