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
  /** Monster variety: its own body plan (monsters/bodies.ts) instead of the family's body. */
  body?: string;
  /** Monster variety: when and where it may appear (no rule: whenever its home spawns). */
  rule?: SpawnRule;
  /** Its attack's name in battle (default: the family's). */
  attack?: string;
}

// ---- spawn rules (monster variety, Todd 2026-12-12) ----------------------------------------------
// "Some monsters only at night, some only in the day; some only in the desert, the forest, the ocean,
// the lava fields, the mountains." A species' home already pins its land (a desert species' home is
// the Amber Dunes palette, a mountain species' the Highlands); its rule narrows that further, all as
// data checked by one pure function (canSpawn) that the spawn table, group members and tests share.

export type TimeOfDay = 'day' | 'night' | 'any';
/** Terrain that must be close to the spawn (world.ts counts the tiles around it: nearKinds). */
export type NearKind = 'sea' | 'lava' | 'forest' | 'sand' | 'snow';
export interface SpawnRule {
  /** Only by day, or only at night (default any). */
  time?: TimeOfDay;
  /** Needs this terrain within a few tiles (lava pools, deep forest, open sand, the sea). */
  near?: NearKind;
  /** Sea species: 'sea' only out on the water (sailing; the default for Open Sea species), 'shore' also on land by the sea. */
  water?: 'sea' | 'shore';
  /** Highlands: the lowest normalised altitude (fauna.ts scale, 0..1) it lives at. */
  minAlt?: number;
  /** Too big for company: always alone, and never smaller than size 2. */
  solo?: boolean;
}
/** Where and when a spawn happens. */
export interface SpawnCtx {
  night: boolean;
  /** The spawn point is on open water (the party is sailing). */
  sea: boolean;
  /** Terrain kinds close to the spawn point. */
  near: Partial<Record<NearKind, boolean>>;
  /** Normalised altitude of the spawn point (0..1; 0 on water). */
  alt: number;
}
/** Night for the spawn tables: the sky's darkness (sky.ts DayLight.night) past half. */
export const isNight = (light: { night: number }) => light.night >= 0.5;
/** Tiles round the spawn point that count as "near" (world.ts terrainNear). */
export const NEAR_RADIUS = 8;
/**
 * Which terrain kinds are near, from tile counts in the (2 NEAR_RADIUS + 1)^2 window round the spawn:
 * any lava or a little sea is enough (they are the point of those monsters); forest, sand and snow
 * must be a real share of the ground.
 */
export function nearKinds(c: { n: number; sea: number; lava: number; forest: number; sand: number; snow: number }): SpawnCtx['near'] {
  const n = Math.max(1, c.n);
  return { sea: c.sea >= 3, lava: c.lava >= 1, forest: c.forest / n >= 0.12, sand: c.sand / n >= 0.2, snow: c.snow / n >= 0.15 };
}

/** May species s appear at a spawn like c? (Its home was already chosen: this is the rule on top.) */
export function canSpawn(s: Species, c: SpawnCtx): boolean {
  const r = s.rule;
  if (s.home === HOME.Sea && !c.sea && !(r?.water === 'shore' && c.near.sea)) return false;
  if (s.home !== HOME.Sea && c.sea) return false;
  if (!r) return true;
  if (r.time === 'night' && !c.night) return false;
  if (r.time === 'day' && c.night) return false;
  if (r.water === 'sea' && !c.sea) return false;
  if (r.near && !c.near[r.near]) return false;
  if (r.minAlt !== undefined && c.alt < r.minAlt) return false;
  return true;
}
const NEAR_WORDS: Record<NearKind, string> = { sea: 'by the sea', lava: 'near the lava', forest: 'deep in the trees', sand: 'out on the open sand', snow: 'in the snow' };
/** Where and when to look, for the bestiary ("Only at night, near the lava."), or '' for an everyday local. */
export function ruleHint(s: Species): string {
  const r = s.rule;
  if (!r) return '';
  const bits = [r.time === 'night' ? 'only at night' : r.time === 'day' ? 'only by day' : '',
    r.water === 'shore' ? 'at sea or on the coast' : r.water === 'sea' ? 'only out at sea' : '',
    r.near ? NEAR_WORDS[r.near] : '', r.minAlt !== undefined ? (r.minAlt >= 0.45 ? 'high on the mountains' : 'up in the mountains') : ''].filter(Boolean);
  if (!bits.length) return '';
  const t = bits.join(', ');
  return t[0].toUpperCase() + t.slice(1) + '.';
}

/** Spawns whenever its home does: any time, no terrain or altitude need, fits in a group. */
export const everyday = (s: Species) => !s.rule || (!s.rule.near && !s.rule.minAlt && !s.rule.solo && (s.rule.time ?? 'any') === 'any');


export const HOME = { Highlands: 10, Riverbanks: 11, Sea: 12, Isle: 13 } as const;
export interface Home { name: string; /** Where to look, for the bestiary's ??? hint. */ hint: string; hidden?: boolean }
export const HOMES: Home[] = [
  ...REGIONS.map(r => ({ name: r.name, hint: r.lore })),
  { name: 'Highlands', hint: 'High ground and snowy peaks, in any land.' },
  { name: 'Riverbanks', hint: 'Rivers, lakes and marshes, in any land.' },
  { name: 'Open Sea', hint: 'Out on the water, by boat; a few come ashore on the coasts.' },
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

/** The open sea (was world.ts SEA_ROSTER): sea creatures only (Todd 2026-12-21).
 * The Kraken and Ghost Whale are hand-drawn and always come alone. Ids are kept from when some were a ship, a golem
 * and a drake, so bestiaries and quests in old saves still count them. */
const SEA: Species[] = [
  { ...L('kraken', 'Kraken', HOME.Sea, 6, 280, undefined, 'Eight arms, one appetite.'), special: 'kraken' },
  { ...L('ghost-ship', 'Ghost Whale', HOME.Sea, 9, 150, undefined, 'A pale old whale that sank long ago and never stopped swimming.'), special: 'ghost' },
  L('sea-serpent', 'Sea Serpent', HOME.Sea, 6, 175, 'spikes', 'Its back rises from the waves like a row of hills.', 200),
  L('giant-crab', 'Giant Crab', HOME.Sea, 7, 8, 'spikes', 'Big enough to sink a rowing boat.'),
  { ...L('drift-jelly', 'Drift Jelly', HOME.Sea, 0, 300, 'bubbles', 'A jelly as big as a cart, drifting with the tide.', 280), body: 'jelly', attack: 'Sting' },
  { ...L('storm-ray', 'Storm Ray', HOME.Sea, 5, 205, undefined, 'Leaps clear of the waves before a storm.', 60), body: 'ray', attack: 'Tail Whip' },
  { ...L('reef-golem', 'Reef Octopus', HOME.Sea, 7, 165, 'coral', 'Wears coral and barnacles like a suit of armour.', 340), body: 'octo', attack: 'Tentacle Whip' },
  { ...L('brine-drake', 'Brine Seahorse', HOME.Sea, 6, 190, undefined, 'A seahorse as tall as a mast. It spits salt water.', 48), body: 'seahorse', attack: 'Brine Jet' },
  { ...R('abyssal-ray', 'Abyssal Ray', HOME.Sea, 5, 250, 'stars', 'Rises from the deepest water only once in a long while.', 180), body: 'ray', attack: 'Tail Whip' },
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

// ---- the monster variety pass (Todd 2026-12-12) --------------------------------------------------
// New species with body plans of their own (monsters/bodies.ts) and spawn rules: night and day
// creatures, desert, forest, sea and shore, lava and mountain monsters. `family` stays a classic
// archetype for the game's rules (weaknesses, turn speed, kill quests) and is picked to suit
// (a skeleton is an Imp, a bear a Boar); quest boards only ask for everyday families (homeFamilies).
const V = (id: string, name: string, home: number, family: number, body: string, hue: number, hue2: number, rule: SpawnRule, note: string, attack: string, trait?: Trait): Species =>
  ({ id, name, home, rank: 'local', family, hue, hue2, trait, note, body, rule, attack });
const NIGHT: SpawnRule = { time: 'night' }, DAY: SpawnRule = { time: 'day' }, ANY: SpawnRule = {};
const VARIETY: Species[] = [
  // Night only.
  V('glowmite-swarm', 'Glowmite Swarm', 0, 12, 'swarm', 60, 70, NIGHT, 'A cloud of fireflies that rises from the meadows after dark. Stings like nettles.', 'Swarm'),
  V('gloomhoot', 'Gloomhoot', 1, 5, 'owl', 30, 55, NIGHT, 'Watches the forest paths at night with lamp-bright eyes.', 'Talons'),
  V('sheetwraith', 'Sheetwraith', 3, 2, 'ghost', 190, 160, NIGHT, 'A drowned traveller\'s ghost. It moans over the fen when the moon is up.', 'Chill Touch'),
  V('web-lurker', 'Web Lurker', 3, 1, 'spider', 280, 0, NIGHT, 'Spins between the reeds by moonlight. The red hourglass is a warning.', 'Venom Fang'),
  V('rattlebones', 'Rattlebones', 7, 8, 'skeleton', 40, 190, NIGHT, 'An old soldier of the steppe wars, still on patrol after dark.', 'Rusty Hack'),
  V('dusk-panther', 'Dusk Panther', 9, 3, 'cat', 262, 170, NIGHT, 'Only its teal eyes show in the mist. By day nobody has ever seen one.', 'Pounce'),
  V('star-jelly', 'Star Jelly', 8, 0, 'jelly', 300, 60, NIGHT, 'Drifts through the crater air on starry nights, glowing like the star that fell.', 'Starsting', 'stars'),
  // Day only.
  V('sunshell-snail', 'Sunshell Snail', 0, 0, 'snail', 42, 60, DAY, 'Suns its golden shell on warm afternoons. Hides at dusk.', 'Slime Spit'),
  V('pollen-pixie', 'Pollen Pixie', 1, 2, 'fairy', 320, 60, DAY, 'Flits between the sunbeams in Briarwood glades, flinging sparks.', 'Pixie Spark'),
  V('snowy-owl', 'Snowy Owl', 4, 5, 'owl', 210, 48, DAY, 'Hunts the bright snowfields by day, when the glare hides it.', 'Talons'),
  // Desert (the Amber Dunes).
  V('sandmaw', 'Sandmaw', 2, 6, 'worm', 36, 10, { near: 'sand', solo: true }, 'A worm as long as a caravan. Feel the sand tremble, then run.', 'Engulf'),
  V('sand-lynx', 'Sand Lynx', 2, 3, 'cat', 38, 50, ANY, 'A tufted desert cat the colour of the dunes. You see it when it pounces.', 'Pounce'),
  V('sunscale-frill', 'Sunscale Frill', 2, 6, 'lizard', 34, 15, DAY, 'Basks on hot rocks by day and flares an orange frill at anyone close.', 'Frill Bite'),
  V('sun-ant', 'Sun Ant', 2, 13, 'ant', 12, 50, DAY, 'Marches in long lines over the hot sand. Gone underground by nightfall.', 'Mandibles'),
  V('tomb-wrapper', 'Tomb Wrapper', 2, 9, 'mummy', 42, 140, NIGHT, 'Climbs out of buried tombs once the dunes cool at night.', 'Grasp'),
  // Forest (Briarwood), in the thick of the trees.
  V('briar-snapper', 'Briar Snapper', 1, 10, 'flytrap', 110, 340, { near: 'forest' }, 'Waits rooted in the undergrowth with its jaws open. Do not step there.', 'Snap'),
  V('thornback-weaver', 'Thornback Weaver', 1, 1, 'spider', 100, 60, { near: 'forest' }, 'Strings webs from trunk to trunk deep in the wood.', 'Venom Fang', 'spikes'),
  V('bramble-bear', 'Bramble Bear', 1, 14, 'bear', 24, 40, { near: 'forest', solo: true }, 'The biggest thing in Briarwood, and it knows it.', 'Maul', 'moss'),
  // Ocean: out on the water, and some along the coast.
  V('reefjaw', 'Reefjaw', HOME.Sea, 6, 'fish', 205, 0, { water: 'sea' }, 'A shark that follows boats for scraps, and sometimes for sailors.', 'Bite'),
  V('lanternfin', 'Lanternfin', HOME.Sea, 6, 'fish', 236, 60, { water: 'sea', time: 'night' }, 'A deep-water shark that surfaces at night, glowing spots and all.', 'Bite', 'glow'),
  V('shell-titan', 'Shell Titan', HOME.Sea, 7, 'turtle', 140, 45, { water: 'shore', solo: true }, 'A turtle as big as a cottage, with a reef on its back. Comes ashore to rest.', 'Shell Slam', 'coral'),
  V('tide-octo', 'Tide Octo', HOME.Sea, 7, 'octo', 352, 30, { water: 'shore' }, 'Crawls out of the surf to raid the tide pools.', 'Tentacle Whip'),
  V('moon-jelly', 'Moon Jelly', HOME.Sea, 0, 'jelly', 220, 190, { water: 'shore', time: 'night' }, 'Rises on moonlit nights and drifts onto the beaches.', 'Sting'),
  // Lava fields (the Ember Ruins' volcanic land); most need lava close by.
  V('magma-brute', 'Magma Brute', 5, 9, 'elemental', 10, 30, { near: 'lava' }, 'Climbs out of the lava pools, still molten inside.', 'Molten Fist'),
  V('cinder-salamander', 'Cinder Salamander', 5, 15, 'lizard', 4, 40, { near: 'lava' }, 'Swims in lava like a newt in a pond.', 'Fire Bite', 'flame'),
  V('magmaw', 'Magmaw', 5, 6, 'worm', 2, 30, { near: 'lava', solo: true }, 'A worm that tunnels through cooling lava. The ground glows where it went.', 'Engulf', 'flame'),
  V('ash-crawler', 'Ash Crawler', 5, 1, 'centipede', 20, 32, ANY, 'A centipede as long as a cart, black with soot and glowing at the joints.', 'Sting'),
  V('ember-toad', 'Ember Toad', 5, 0, 'hopper', 18, 50, { near: 'lava' }, 'Sits by the lava pools to keep warm, and spits sparks.', 'Tongue Lash'),
  V('cinder-shade', 'Cinder Shade', 5, 2, 'ghost', 16, 30, { time: 'night' }, 'The ghost of a burned city, glowing like an ember after dark.', 'Searing Touch'),
  // Mountains (the Highlands: high ground in any land).
  V('frostmane-yeti', 'Frostmane Yeti', HOME.Highlands, 9, 'yeti', 200, 190, { minAlt: 0.45, solo: true }, 'Lives above the snow line. Its roar starts avalanches.', 'Avalanche'),
  V('crag-ram', 'Crag Ram', HOME.Highlands, 14, 'ram', 32, 40, { minAlt: 0.35 }, 'Leaps from ledge to ledge and butts anything on its path.', 'Headbutt'),
  V('peak-eagle', 'Peak Eagle', HOME.Highlands, 15, 'eagle', 28, 46, { minAlt: 0.35, time: 'day' }, 'Circles the summits on the warm winds of the day.', 'Stoop'),
  V('crag-weaver', 'Crag Weaver', HOME.Highlands, 1, 'spider', 214, 50, { minAlt: 0.35, time: 'night' }, 'Spins webs across mountain passes after dark.', 'Venom Fang', 'rocks'),
  V('rune-brute', 'Rune Brute', HOME.Highlands, 9, 'elemental', 222, 190, { minAlt: 0.45 }, 'A mountain\'s heart of stone, held together by old blue runes.', 'Rune Fist'),
  // Elsewhere.
  V('mire-toad', 'Mire Toad', HOME.Riverbanks, 0, 'hopper', 92, 30, ANY, 'A warty toad the size of a dog. Its tongue is faster than an arrow.', 'Tongue Lash'),
  V('sky-heron', 'Sky Heron', HOME.Riverbanks, 5, 'heron', 205, 36, DAY, 'Stalks the shallows by day on long legs, stabbing with its bill.', 'Spear Bill'),
  V('rimeback-tortoise', 'Rimeback Tortoise', 4, 7, 'turtle', 196, 200, { solo: true }, 'Carries a glacier on its back. Very slow, very hard to hurt.', 'Shell Slam', 'frost'),
  V('tidepool-snail', 'Tidepool Snail', 6, 0, 'snail', 176, 330, ANY, 'Its shell is a little rock pool, with tiny crabs living in it.', 'Slime Spit', 'bubbles'),
];

export const SPECIES: readonly Species[] = [...BIOMES, ...TERRAIN, ...SEA, ...ISLE, ...VARIETY];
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
/** The kinds of monster (family names) a home yields at any hour: quest boards ask for these. */
export const homeFamilies = (home: number) => [...new Set(EVERYDAY[home].map(s => s.family))];
/** A home's locals that spawn whenever it does (no time, terrain or altitude need): group members and spawns without a context. */
const EVERYDAY = HOMES.map((_, h) => LOCALS[h].filter(everyday));
export const everydayOf = (home: number) => EVERYDAY[home] ?? [];

/** Chance that a fight is a home's rare variant (t416u: "about 2% of fights", with a sparkle tell). */
export const RARE_CHANCE = 0.02;

/**
 * The spawn table: who a wild fight is, from two rolls in 0..1. `home` is the bestiary region under
 * the spawn; `local` optionally names the local the terrain already chose (the Highlands' and
 * Riverbanks' altitude / wetness species, bigworld/fauna.ts). Only the home's locals and rares come out.
 */
export function spawnSpecies(home: number, rRare: number, rPick: number, local?: string, ctx?: SpawnCtx, rFeature = 1): Species {
  const rares = raresOf(home), all = localsOf(home);
  // With a spawn context: every local whose rule fits it; without: the everyday ones.
  const locals = ctx ? all.filter(s => canSpawn(s, ctx)) : everydayOf(home);
  const pick = <T>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(rPick * a.length))];
  const rareOk = ctx ? rares.filter(s => canSpawn(s, ctx)) : rares;
  if (rareOk.length && rRare < RARE_CHANCE) return pick(rareOk);
  if (!locals.length) return pick(rares.length ? rares : all.length ? all : [SPECIES[0]]);
  const named = local ? locals.find(s => s.name === local) : undefined;
  if (named) {
    // A Highlands or Riverbanks local the terrain chose: half the time one of the home's rule-bound
    // species that fits here instead (the yeti above the snow line, the heron by day).
    const featured = locals.filter(s => s.rule && s !== named);
    return featured.length && rFeature < 0.5 ? featured[Math.min(featured.length - 1, Math.floor(rFeature * 2 * featured.length))] : named;
  }
  return pick(locals);
}

/** A home's locals for a group member (no rares, solo giants or hand-drawn sea monsters; with a context, only those its rule allows). */
export function groupSpecies(home: number, r: number, ctx?: SpawnCtx) {
  const locals = (ctx ? localsOf(home).filter(s => canSpawn(s, ctx)) : everydayOf(home)).filter(s => !s.special && !s.rule?.solo);
  return locals.length ? locals[Math.min(locals.length - 1, Math.floor(r * locals.length))] : undefined;
}
