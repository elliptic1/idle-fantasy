// Region-exclusive monsters (t416u). Todd: "I want it to be that you're interested in going to a new
// place because of the monsters that you'll see there."
//
// Every monster the party can meet in the wild is a Species with one home. A home is a bestiary
// region: the ten biome palettes (content.ts REGIONS order), the Highlands and Riverbanks (the
// altitude and water fauna of bigworld/fauna.ts, which live wherever the land is high or wet), the
// Open Sea, and the Secret Isle. A home's spawn table yields only its own locals, plus its rare
// variant about 2% of the time (with a sparkle tell). Area bosses live at the guardian lairs.
//
// `family` is the body archetype (art.ts ARCHETYPES): it keeps kill quests ("defeat 5 Imps"),
// weaknesses, turn speed and the quest engine's monster types working unchanged. Each biome's
// species use exactly that biome's content.ts roster families, one species per family, so the
// quests that ask for a biome's monster types can always be fulfilled there. The look is the
// family's body in the species' own palette (hue, accent hue2) plus a trait overlay drawn on top
// (monsters/traits.ts: horns, frost, coral...), so a Coral Crab and a Sand Hermit never read as recolours.
// Stats stay level-based (combat.groupHp at the region's danger level), so the progression curve is
// untouched. Pure: no DOM.
import { REGIONS } from '../content';
import { ELDERS, MOUNTAIN, WATERSIDE } from '../bigworld/fauna';

export type Trait = 'horns' | 'crown' | 'spikes' | 'leaf' | 'flame' | 'frost' | 'crystal' | 'eyes' | 'shell' | 'stars'
  | 'wings' | 'fins' | 'moss' | 'bubbles' | 'rocks' | 'glow' | 'petals' | 'spots' | 'coral' | 'mask';
export type Rank = 'local' | 'rare' | 'boss';

export interface Species {
  id: string;
  name: string;
  /** Bestiary region (HOMES index). */
  home: number;
  rank: Rank;
  /** Body archetype (art.ts ARCHETYPES). */
  family: number;
  hue: number;
  /** Accent hue for the trait overlay (default: a complement of hue). */
  hue2?: number;
  trait?: Trait;
  /** Hand-drawn sea monsters (bigworld/sprites.ts). */
  special?: 'kraken' | 'ghost';
  /** One line for the bestiary. */
  note: string;
}

export const HOME = { Highlands: 10, Riverbanks: 11, Sea: 12, Isle: 13 } as const;
export interface Home { name: string; /** Where to look, for the bestiary's ??? hint. */ hint: string; hidden?: boolean }
export const HOMES: Home[] = [
  ...REGIONS.map(r => ({ name: r.name, hint: r.lore })),
  { name: 'Highlands', hint: 'High ground and snowy peaks, in any land.' },
  { name: 'Riverbanks', hint: 'Rivers, lakes and marshes, in any land.' },
  { name: 'Open Sea', hint: 'Out on the water, by boat.' },
  { name: 'Mistveil Isle', hint: 'Sailors whisper of an isle hidden in the mist.', hidden: true },
];
export const HOME_COUNT = HOMES.length;

const L = (id: string, name: string, home: number, family: number, hue: number, trait: Trait | undefined, note: string, hue2?: number): Species =>
  ({ id, name, home, rank: 'local', family, hue, trait, note, hue2 });
const R = (id: string, name: string, home: number, family: number, hue: number, trait: Trait | undefined, note: string, hue2?: number): Species =>
  ({ id, name, home, rank: 'rare', family, hue, trait, note, hue2 });
const B = (id: string, name: string, home: number, family: number, hue: number, trait: Trait | undefined, note: string, hue2?: number): Species =>
  ({ id, name, home, rank: 'boss', family, hue, trait, note, hue2 });

// Families: 0 Slime, 1 Beetle, 2 Wisp, 3 Wolf, 4 Mushroom, 5 Bat, 6 Serpent, 7 Crab, 8 Imp, 9 Golem,
// 10 Treant, 11 Crystal, 12 Moth, 13 Scorpion, 14 Boar, 15 Drake.
const BIOMES: Species[] = [
  // 0 Sunpetal Downs: Slime, Mushroom, Bat, Wolf
  L('dewdrop-jelly', 'Dewdrop Jelly', 0, 0, 110, 'leaf', 'Wobbles through the morning grass, sipping dew.'),
  L('puffcap', 'Puffcap', 0, 4, 20, 'spots', 'Sneezes clouds of sleepy spores when startled.', 50),
  L('petalwing', 'Petalwing', 0, 5, 300, 'petals', 'A bat that sleeps upside down in flower beds.', 330),
  L('shadow-wolf', 'Shadow Wolf', 0, 3, 35, undefined, 'Hunts the meadows at dusk with burning red eyes.'),
  R('golden-jelly', 'Golden Jelly', 0, 0, 48, 'crown', 'A jelly that swallowed a crown. Rarely seen, never forgotten.'),
  B('thornhide-boar', REGIONS[0].bossName, 0, 14, 290, 'crown', 'Guards the Downs. Its hide is a hedge of thorns.', 48),
  // 1 Briarwood: Treant, Beetle, Bat, Mushroom, Wolf
  L('mossback', 'Mossback', 1, 10, 95, 'moss', 'A young treant, mossy and slow, and very patient.'),
  L('thorn-beetle', 'Thorn Beetle', 1, 1, 140, 'spikes', 'Its shell grows thorns like a rose bush.', 100),
  L('hollow-bat', 'Hollow Bat', 1, 5, 260, 'eyes', 'Lives in hollow trees. Has more eyes than it needs.'),
  L('lantern-cap', 'Lantern Cap', 1, 4, 30, 'glow', 'Glows at night so travellers walk straight into it.', 60),
  L('briar-wolf', 'Briar Wolf', 1, 3, 120, 'spikes', 'A wolf grown wild with brambles down its back.', 100),
  R('silverbark', 'Silverbark', 1, 10, 200, 'crystal', 'An ancient treant with bark like moonlit silver.', 190),
  B('elder-barkwalker', REGIONS[1].bossName, 1, 10, 275, 'crown', 'The oldest tree in Briarwood, and the angriest.', 48),
  // 2 Amber Dunes: Scorpion, Crab, Serpent, Slime
  L('dune-stinger', 'Dune Stinger', 2, 13, 40, undefined, 'Buries itself in warm sand and waits for ankles.'),
  L('sand-hermit', 'Sand Hermit', 2, 7, 25, 'shell', 'A crab that wears an old clay pot as a shell.', 30),
  L('dust-adder', 'Dust Adder', 2, 6, 50, 'horns', 'Horned and quick. Its rattle sounds like sand.'),
  L('sunbaked-ooze', 'Sunbaked Ooze', 2, 0, 30, 'rocks', 'An ooze dried to a crust on top, still gooey inside.'),
  R('glass-scorpion', 'Glass Scorpion', 2, 13, 180, 'crystal', 'Made of sand turned to glass by lightning.', 170),
  B('dunestinger-matriarch', REGIONS[2].bossName, 2, 13, 220, 'crown', 'Mother of every stinger in the dunes.', 48),
  // 3 Moonfen: Wisp, Serpent, Moth, Slime, Imp
  L('will-o-lantern', 'Will-o-Lantern', 3, 2, 190, 'glow', 'Bobs over the black water, pretending to be a lamp.', 160),
  L('fen-eel', 'Fen Eel', 3, 6, 150, 'glow', 'Its glowing spots lure frogs, and the odd traveller.', 90),
  L('dusk-moth', 'Dusk Moth', 3, 12, 280, 'eyes', 'Its wings are covered in staring eye spots.'),
  L('bog-gloop', 'Bog Gloop', 3, 0, 80, 'bubbles', 'Burps marsh gas. Smells exactly as you expect.', 140),
  L('murk-imp', 'Murk Imp', 3, 8, 300, 'horns', 'Steals boots left on the bank. Nobody knows why.'),
  R('moonlit-moth', 'Moonlit Moth', 3, 12, 220, 'stars', 'Only flies on nights with a full moon.', 200),
  B('gloom-moth-queen', REGIONS[3].bossName, 3, 12, 100, 'crown', 'Her wings dim every lantern in the fen.', 48),
  // 4 Rimecrest: Wolf, Crystal, Golem, Bat
  L('snowmane', 'Snowmane', 4, 3, 40, 'petals', 'A cream-white wolf. Snowflakes drift from its mane as it runs.', 200),
  L('rime-shard', 'Rime Shard', 4, 11, 190, undefined, 'A living crystal of ice. It hums in the cold.'),
  L('glacier-golem', 'Glacier Golem', 4, 9, 210, 'frost', 'A golem of packed snow and blue glacier ice.', 195),
  L('icewing', 'Icewing', 4, 5, 220, 'frost', 'A bat with frost on its wings. Its bite is cold.', 195),
  R('aurora-shard', 'Aurora Shard', 4, 11, 140, 'stars', 'Shines green and violet like the northern lights.', 280),
  B('frostbound-colossus', REGIONS[4].bossName, 4, 9, 30, 'crown', 'A giant frozen mid-stride long ago. It thawed.', 48),
  // 5 Ember Ruins: Wisp, Imp, Golem, Drake, Beetle
  L('cinder-wisp', 'Cinder Wisp', 5, 2, 15, 'flame', 'An ember that would not go out.', 40),
  L('ash-imp', 'Ash Imp', 5, 8, 0, 'horns', 'Lights fires for fun. Bad at putting them out.'),
  L('slag-golem', 'Slag Golem', 5, 9, 25, 'flame', 'Molten stone that cooled into a grumpy shape.', 30),
  L('ember-drakeling', 'Ember Drakeling', 5, 15, 10, 'spikes', 'A little drake that hatched in the ashes.', 40),
  L('coal-beetle', 'Coal Beetle', 5, 1, 35, 'flame', 'Its shell glows red when it is cross.', 20),
  R('phoenix-wisp', 'Phoenix Wisp', 5, 2, 45, 'crown', 'Born from a fire that sang. It still sings.', 30),
  B('cinderwing-drake', REGIONS[5].bossName, 5, 15, 190, 'crown', 'It burned the city down. It liked it.', 48),
  // 6 Glasscoral Shoals: Crab, Slime, Serpent, Crystal, Moth
  L('coral-crab', 'Coral Crab', 6, 7, 170, 'coral', 'Grows a little coral garden on its back.', 340),
  L('tide-jelly', 'Tide Jelly', 6, 0, 185, 'bubbles', 'Washed up on the rocks, and stayed to sulk.', 170),
  L('reef-eel', 'Reef Eel', 6, 6, 160, 'spots', 'Darts between tide pools faster than you can blink.', 30),
  L('sea-glass', 'Sea Glass', 6, 11, 175, 'bubbles', 'Smooth green glass that rolled up the beach and woke.', 170),
  L('spray-moth', 'Spray Moth', 6, 12, 195, 'petals', 'Rides the salt spray. Its wings are always damp.', 180),
  R('pearl-crab', 'Pearl Crab', 6, 7, 330, 'shell', 'Carries a giant pearl and will not share it.', 40),
  B('tidecrown-crab', REGIONS[6].bossName, 6, 7, 350, 'crown', 'King of the shoals, with a crown of coral.', 48),
  // 7 Skyspire Steppe: Bat, Wolf, Imp, Boar, Wisp
  L('gale-bat', 'Gale Bat', 7, 5, 270, 'wings', 'Rides the wind between the pillars, never flapping.', 250),
  L('steppe-wolf', 'Steppe Wolf', 7, 3, 250, 'horns', 'A horned wolf of the high plains.'),
  L('kite-imp', 'Kite Imp', 7, 8, 290, 'wings', 'An imp that flies on leaf wings. Badly.', 100),
  L('plains-boar', 'Plains Boar', 7, 14, 260, 'horns', 'Charges at anything that moves. Or doesn\'t.'),
  L('zephyr-wisp', 'Zephyr Wisp', 7, 2, 300, 'petals', 'A puff of violet wind with a face.', 280),
  R('thunder-boar', 'Thunder Boar', 7, 14, 50, 'stars', 'Its hooves crackle with lightning when it runs.', 60),
  B('skyhorn-charger', REGIONS[7].bossName, 7, 14, 80, 'crown', 'Its horn once split a pillar in two.', 48),
  // 8 Starfall Crater: Crystal, Moth, Wisp, Golem, Drake
  L('star-shardling', 'Star Shardling', 8, 11, 310, 'stars', 'A splinter of the fallen star, still warm.', 60),
  L('comet-moth', 'Comet Moth', 8, 12, 320, 'glow', 'Leaves a trail of glitter where it flies.', 60),
  L('glint-wisp', 'Glint Wisp', 8, 2, 290, 'stars', 'Twinkles like a star that came down to look around.', 55),
  L('meteor-golem', 'Meteor Golem', 8, 9, 300, 'rocks', 'Built from meteor rock. Heavy, and a bit magnetic.'),
  L('nova-drake', 'Nova Drake', 8, 15, 330, 'crystal', 'Crystals grow along its spine as it ages.', 300),
  R('prismatic-drake', 'Prismatic Drake', 8, 15, 180, 'crystal', 'Its scales split light into rainbows.', 300),
  B('prism-heart', REGIONS[8].bossName, 8, 11, 130, 'crown', 'The glowing heart of the fallen star.', 48),
  // 9 The Veilward Rim: Imp, Drake, Crystal, Moth, Treant
  L('veil-imp', 'Veil Imp', 9, 8, 230, 'mask', 'Wears a bone mask. Nobody has seen what is under it.'),
  L('gloam-drake', 'Gloam Drake', 9, 15, 250, 'horns', 'A drake of the dusk, with long curling horns.'),
  L('hollow-crystal', 'Hollow Crystal', 9, 11, 200, 'eyes', 'A crystal with eyes inside it. They follow you.'),
  L('aurora-moth', 'Aurora Moth', 9, 12, 280, 'stars', 'Glows faintly with the colours of the mist.', 160),
  L('mistwood', 'Mistwood', 9, 10, 220, 'glow', 'A treant made of mist and moonlight.', 170),
  R('void-treant', 'Void Treant', 9, 10, 270, 'eyes', 'A treant from somewhere past the edge of the map.', 300),
  B('veil-warden', REGIONS[9].bossName, 9, 15, 60, 'crown', 'Keeper of the edge of the world.', 48),
];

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
const fauna = (home: number, rank: Rank, s: { name: string; archetype: number; hue: number }, trait?: Trait): Species =>
  ({ id: slug(s.name), name: s.name, home, rank, family: s.archetype, hue: s.hue, trait, note: FAUNA_NOTES[s.name] ?? '' });
const HIGH_TRAIT: Record<string, Trait> = { 'Harpy': 'wings', 'Rock Golem': 'rocks', 'Mountain Troll': 'moss', 'Frost Wolf': 'frost', 'Griffon': 'wings', 'Wyvern': 'spikes' };
const WET_TRAIT: Record<string, Trait> = { 'Giant Frog': 'spots', 'Lizardfolk': 'fins', 'Shore Crab': 'bubbles', 'Water Serpent': 'fins', 'Bog Wraith': 'glow' };

const TERRAIN: Species[] = [
  ...MOUNTAIN.map(s => fauna(HOME.Highlands, 'local', s, HIGH_TRAIT[s.name])),
  ...ELDERS.map(s => fauna(HOME.Highlands, 'rare', s, 'crown')),
  ...WATERSIDE.map(s => fauna(HOME.Riverbanks, 'local', s, WET_TRAIT[s.name])),
  R('jade-frog', 'Jade Frog', HOME.Riverbanks, 0, 150, 'crown', 'A frog carved from living jade. It croaks in chimes.', 48),
];

/** The open sea (was world.ts SEA_ROSTER): the Kraken and Ghost Ship are hand-drawn and always come alone. */
const SEA: Species[] = [
  { ...L('kraken', 'Kraken', HOME.Sea, 6, 280, undefined, 'Eight arms, one appetite.'), special: 'kraken' },
  { ...L('ghost-ship', 'Ghost Ship', HOME.Sea, 9, 150, undefined, 'A wreck that never stopped sailing.'), special: 'ghost' },
  L('sea-serpent', 'Sea Serpent', HOME.Sea, 6, 175, 'spikes', 'Its back rises from the waves like a row of hills.', 200),
  L('giant-crab', 'Giant Crab', HOME.Sea, 7, 8, 'spikes', 'Big enough to sink a rowing boat.'),
  L('drift-jelly', 'Drift Jelly', HOME.Sea, 0, 300, 'bubbles', 'A jelly as big as a cart, drifting with the tide.', 280),
  L('storm-ray', 'Storm Ray', HOME.Sea, 5, 205, 'wings', 'Glides above the waves before a storm.', 60),
  L('reef-golem', 'Reef Golem', HOME.Sea, 9, 165, 'coral', 'A golem of coral and barnacles.', 340),
  L('brine-drake', 'Brine Drake', HOME.Sea, 15, 190, 'fins', 'A sea drake that spits salt water.', 170),
  R('abyssal-ray', 'Abyssal Ray', HOME.Sea, 5, 250, 'stars', 'Rises from the deepest water only once in a long while.', 180),
  { ...B('sea-guardian', 'Sea Guardian', HOME.Sea, 6, 190, undefined, 'The great beasts that guard the open sea. Any one counts.'), special: 'kraken' },
];

/** Mistveil Isle (monsters/isle.ts): four monsters found nowhere else in the world (the rarest of all: you
 * have to find the isle first), and its own boss. On the isle they are its everyday locals. */
const ISLE: Species[] = [
  L('opal-slime', 'Opal Slime', HOME.Isle, 0, 320, 'crystal', 'Shimmers every colour at once. Found only on the isle.', 180),
  L('totem-golem', 'Totem Golem', HOME.Isle, 9, 30, 'mask', 'Carved by someone long gone, and still keeping watch.', 120),
  L('sunfeather-drake', 'Sunfeather Drake', HOME.Isle, 15, 345, 'wings', 'A drake with sunset-red feathers instead of scales.', 45),
  L('mist-moth', 'Mist Moth', HOME.Isle, 12, 160, 'glow', 'Its wings are made of the isle\'s mist.', 190),
  B('isle-sovereign', 'The Mistveil Sovereign', HOME.Isle, 10, 330, 'crown', 'The ancient tree-king of the hidden isle.', 48),
];

export const SPECIES: readonly Species[] = [...BIOMES, ...TERRAIN, ...SEA, ...ISLE];
const BY_ID = new Map(SPECIES.map(s => [s.id, s]));
const BY_NAME = new Map(SPECIES.map(s => [s.name, s]));
export const speciesById = (id: string | undefined) => id ? BY_ID.get(id) : undefined;
export const speciesByName = (name: string) => BY_NAME.get(name);

const byHome = (home: number, rank: Rank) => SPECIES.filter(s => s.home === home && s.rank === rank);
const LOCALS = HOMES.map((_, h) => byHome(h, 'local'));
const RARES = HOMES.map((_, h) => byHome(h, 'rare'));
export const localsOf = (home: number) => LOCALS[home] ?? [];
export const raresOf = (home: number) => RARES[home] ?? [];
export const bossOf = (home: number) => SPECIES.find(s => s.home === home && s.rank === 'boss');
export const speciesOf = (home: number) => SPECIES.filter(s => s.home === home);
/** The kinds of monster (family names) a biome's spawn table yields: quest boards ask for these. */
export const homeFamilies = (home: number) => [...new Set(localsOf(home).map(s => s.family))];

/** Chance that a fight is a home's rare variant (t416u: "about 2% of fights", with a sparkle tell). */
export const RARE_CHANCE = 0.02;

/**
 * The spawn table: who a wild fight is, from two rolls in 0..1. `home` is the bestiary region under
 * the spawn; `local` optionally names the local the terrain already chose (the Highlands' and
 * Riverbanks' altitude / wetness species, bigworld/fauna.ts). Only the home's locals and rares come out.
 */
export function spawnSpecies(home: number, rRare: number, rPick: number, local?: string): Species {
  const rares = raresOf(home), locals = localsOf(home);
  const pick = <T>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(rPick * a.length))];
  if (!locals.length || (rares.length && rRare < RARE_CHANCE)) return pick(rares.length ? rares : locals);
  const named = local ? locals.find(s => s.name === local) : undefined;
  return named ?? pick(locals);
}

/** A biome's locals for a group member (no rares: a rare always comes alone). */
export function groupSpecies(home: number, r: number) {
  const locals = localsOf(home).filter(s => !s.special);
  return locals.length ? locals[Math.min(locals.length - 1, Math.floor(r * locals.length))] : undefined;
}
