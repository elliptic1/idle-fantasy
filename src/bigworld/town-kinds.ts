// Towns (town-gen.ts): what a town can hold. Tables only: every kind of building with its size, keeper,
// names and the districts it likes; district names; the pools a town of each size draws its own selection from.
import type { Building, BuildingKind, DistrictKind, NpcRole, SpotKind, Stop, TownTier } from './interior';

export interface KindDef {
  /** Footprint, walls included: [wMin, wMax, hMin, hMax]. */
  size: [number, number, number, number];
  /** Districts it likes, best first (the first one the town has is used). */
  near: DistrictKind[];
  /** Who keeps it: role and how they are called. */
  keeper?: [NpcRole, string];
  names?: string[];
  /** The stop kind of its venue stop (the five old kinds keep theirs; new ones are 'venue'). */
  stop?: Stop['kind'];
  spot?: SpotKind;
  /** How the spot inside reads ("{n}" is the building's name). */
  where?: string;
  /** Not enterable (a barn, a mausoleum, the lighthouse). */
  shut?: boolean;
}

const V = 'venue' as const;
export const KINDS: Record<BuildingKind, KindDef> = {
  inn: { size: [8, 9, 6, 7], near: ['inn', 'market', 'docks'], keeper: ['innkeeper', 'the innkeeper'], stop: 'inn', spot: 'inn', where: 'in the common room of {n}',
    names: ['The Gilded Goose', 'The Sleepy Boar', 'The Lantern Inn', 'The Wanderer’s Rest', 'The Green Dragon', 'The Three Feathers', 'The Pilgrim’s Bed', 'The Sign of the Moon'] },
  shop: { size: [6, 8, 5, 6], near: ['market', 'inn'], keeper: ['shopkeeper', 'the shopkeeper'], stop: 'shop', spot: 'shop', where: 'inside {n}',
    names: ['General Store', 'Odds & Ends', 'The Trading Post', 'Pack & Provision', 'The Corner Store', 'Wares of the Road'] },
  armory: { size: [6, 8, 5, 6], near: ['craft', 'market', 'inn'], keeper: ['smith', 'the smith'], stop: 'smith', spot: 'armory', where: 'inside {n}',
    names: ['Ironworks', 'The Anvil', 'Blade & Buckler', 'The Red Forge', 'Hammerfall'] },
  church: { size: [7, 7, 7, 8], near: ['temple'], keeper: ['priest', 'the priest'], stop: 'church', spot: 'church', where: 'beneath the bells of {n}',
    names: ['Chapel of Dawn', 'Temple of the Star', 'Shrine of Mercy', 'The Bell House', 'Hall of the Quiet Light'] },
  library: { size: [8, 9, 6, 7], near: ['temple', 'rich', 'market'], keeper: ['sage', 'the librarian'], stop: 'sage', spot: 'library', where: 'among the shelves of {n}',
    names: ['Old Library', 'Hall of Scrolls', 'The Quiet Stacks', 'The Lamp-Lit Archive', 'House of a Thousand Pages'] },
  house: { size: [4, 7, 4, 5], near: ['residential', 'poor', 'inn', 'temple'] },
  manor: { size: [7, 8, 6, 6], near: ['rich', 'residential'], names: ['Rosewood House', 'The Old Manor', 'Hollyhock Hall', 'Greystone House', 'Larkspur House'] },
  barn: { size: [4, 5, 4, 4], near: ['outskirts'], shut: true },
  tavern: { size: [8, 9, 6, 7], near: ['inn', 'poor', 'docks', 'market'], keeper: ['barkeep', 'the barkeep'], stop: V, spot: 'tavern', where: 'in the din of {n}',
    names: ['The Rusty Tankard', 'The Drunken Griffin', 'The Bent Nail', 'The Leaky Barrel', 'The Laughing Crow', 'The Black Kettle', 'The Split Oar'] },
  weapons: { size: [6, 8, 5, 6], near: ['craft', 'market'], keeper: ['weaponsmith', 'the weaponsmith'], stop: V, spot: 'venue', where: 'among the blades of {n}',
    names: ['The Keen Edge', 'Bows & Blades', 'Steel & String', 'The Whetstone', 'Pike and Arrow'] },
  magic: { size: [6, 8, 5, 6], near: ['rich', 'market', 'temple'], keeper: ['wizard', 'the enchanter'], stop: V, spot: 'venue', where: 'among the glowing wares of {n}',
    names: ['The Glimmering Eye', 'Wands & Wonders', 'The Seventh Star', 'Moth & Candle', 'The Whispering Jar'] },
  alchemist: { size: [6, 8, 5, 6], near: ['craft', 'poor', 'market'], keeper: ['alchemist', 'the alchemist'], stop: V, spot: 'venue', where: 'in the fumes of {n}',
    names: ['The Bubbling Flask', 'Salt & Sulphur', 'The Green Bottle', 'Tinctures & Tonics', 'The Copper Alembic'] },
  bakery: { size: [6, 6, 5, 6], near: ['market', 'residential', 'inn'], keeper: ['baker', 'the baker'], stop: V, spot: 'venue', where: 'in the warm smell of {n}',
    names: ['The Warm Loaf', 'Crumb & Crust', 'The Morning Oven', 'Honeybun Bakery', 'The Rolling Pin'] },
  guild: { size: [8, 9, 6, 7], near: ['craft', 'market', 'inn'], keeper: ['guildmaster', 'the guildmaster'], stop: V, spot: 'venue', where: 'in the hall of {n}',
    names: ['Adventurers’ Guild', 'The Wayfarers’ Lodge', 'Hall of the Long Road', 'The Company of the Lantern'] },
  bank: { size: [7, 7, 6, 6], near: ['rich', 'market'], keeper: ['banker', 'the banker'], stop: V, spot: 'venue', where: 'under the high ceiling of {n}',
    names: ['The Counting House', 'Goldweight Bank', 'The Royal Exchange', 'Coffer & Key'] },
  stable: { size: [7, 8, 5, 5], near: ['inn', 'outskirts', 'craft'], keeper: ['stablehand', 'the stablehand'], stop: V, spot: 'stable', where: 'among the horses of {n}',
    names: ['Gate Stables', 'The Hay Loft', 'Swift Hoof Stables', 'The Post Horse'] },
  bathhouse: { size: [8, 8, 6, 6], near: ['rich', 'residential', 'inn'], keeper: ['attendant', 'the bath attendant'], stop: V, spot: 'venue', where: 'in the steam of {n}',
    names: ['The Steaming Stone', 'Warm Springs Baths', 'The Copper Tub', 'Lily Pool Baths'] },
  jeweler: { size: [6, 6, 5, 5], near: ['rich', 'market'], keeper: ['jeweler', 'the jeweler'], stop: V, spot: 'venue', where: 'among the cases of {n}',
    names: ['The Bright Stone', 'Gem & Setting', 'The Silver Thread', 'Opal & Ore'] },
  tailor: { size: [6, 6, 5, 5], near: ['market', 'rich', 'residential'], keeper: ['tailor', 'the tailor'], stop: V, spot: 'venue', where: 'among the bolts of cloth at {n}',
    names: ['Needle & Thread', 'The Fine Stitch', 'Cloak & Collar', 'The Silk Ribbon'] },
  fortune: { size: [5, 5, 5, 5], near: ['poor', 'market', 'inn'], keeper: ['fortune-teller', 'the fortune teller'], stop: V, spot: 'venue', where: 'in the dim of {n}',
    names: ['Madame Zella’s Parlour', 'The Veiled Eye', 'The House of Cards', 'Mother Moth’s'] },
  theatre: { size: [9, 9, 7, 7], near: ['rich', 'market', 'inn'], keeper: ['actor', 'the lead player'], stop: V, spot: 'stage', where: 'in the stalls of {n}',
    names: ['The Globe & Feather', 'The Painted Stage', 'The Lantern Playhouse', 'The Jester’s Hall'] },
  mage: { size: [6, 6, 7, 7], near: ['rich', 'temple', 'residential'], keeper: ['wizard', 'the wizard'], stop: V, spot: 'tower', where: 'up the wizard’s tower',
    names: ['The Wizard’s Tower', 'The Star Tower', 'The Crooked Spire', 'The Tower of Hours'] },
  museum: { size: [8, 9, 6, 6], near: ['rich', 'temple', 'market'], keeper: ['curator', 'the curator'], stop: V, spot: 'venue', where: 'among the curiosities of {n}',
    names: ['House of Curiosities', 'The Cabinet of Wonders', 'Museum of Old Things', 'The Relic Hall'] },
  post: { size: [6, 6, 5, 5], near: ['market', 'inn'], keeper: ['postmaster', 'the postmaster'], stop: V, spot: 'venue', where: 'among the messenger birds of {n}',
    names: ['The Dovecote', 'Wing & Letter', 'The Post House', 'Swift Feather Post'] },
  herbalist: { size: [6, 6, 5, 5], near: ['temple', 'outskirts', 'residential', 'market'], keeper: ['herbalist', 'the herbalist'], stop: V, spot: 'venue', where: 'among the drying herbs of {n}',
    names: ['The Green Bundle', 'Root & Leaf', 'Thistle & Thyme', 'The Mossy Mortar'] },
  fishmonger: { size: [6, 6, 5, 5], near: ['docks', 'market'], keeper: ['fishmonger', 'the fishmonger'], stop: V, spot: 'venue', where: 'among the day’s catch at {n}',
    names: ['The Silver Scale', 'Catch of the Day', 'The Net & Gull', 'Brine & Barrel'] },
  shipwright: { size: [8, 8, 6, 6], near: ['docks'], keeper: ['shipwright', 'the shipwright'], stop: V, spot: 'venue', where: 'by the half-built hull at {n}',
    names: ['Keel & Plank', 'The Dry Dock', 'Tar & Timber Yard', 'The Shipwright’s Shed'] },
  mill: { size: [5, 5, 5, 5], near: ['outskirts'], keeper: ['miller', 'the miller'], stop: V, spot: 'mill', where: 'by the turning stones of {n}',
    names: ['The Old Mill', 'Wind’s Favour Mill', 'The Dusty Miller', 'Barleybrook Mill'] },
  school: { size: [7, 7, 6, 6], near: ['temple', 'residential'], keeper: ['teacher', 'the schoolmaster'], stop: V, spot: 'venue', where: 'at the back of the class in {n}',
    names: ['The Dame School', 'The Slate & Chalk', 'Little Scholars’ Hall'] },
  cartographer: { size: [6, 6, 5, 5], near: ['market', 'craft', 'rich'], keeper: ['mapmaker', 'the mapmaker'], stop: V, spot: 'venue', where: 'among the charts of {n}',
    names: ['The Folded Map', 'Compass & Quill', 'The Edge of the Map', 'Here Be Dragons'] },
  hall: { size: [9, 9, 6, 7], near: ['market', 'rich'], keeper: ['mayor', 'the mayor'], stop: V, spot: 'venue', where: 'in the council chamber of {n}',
    names: ['Town Hall', 'The Moot Hall', 'The Council House'] },
  watch: { size: [8, 8, 5, 5], near: ['inn', 'poor', 'market'], keeper: ['watchman', 'the watch sergeant'], stop: V, spot: 'venue', where: 'in {n}, by the cell',
    names: ['The Watch House', 'The Gate Lockup', 'The Old Roundhouse'] },
  butcher: { size: [6, 6, 5, 5], near: ['market', 'poor', 'residential'], keeper: ['butcher', 'the butcher'], stop: V, spot: 'venue', where: 'under the hanging hams of {n}',
    names: ['Chop & Cleaver', 'The Prime Cut', 'The Smokehouse'] },
  carpenter: { size: [6, 7, 5, 5], near: ['craft', 'outskirts', 'residential'], keeper: ['carpenter', 'the carpenter'], stop: V, spot: 'venue', where: 'in the sawdust of {n}',
    names: ['Plane & Chisel', 'The Sawpit', 'Oak & Dowel', 'The Joiner’s Shop'] },
  curios: { size: [6, 8, 5, 5], near: ['poor', 'market', 'docks'], keeper: ['pawnbroker', 'the pawnbroker'], stop: V, spot: 'venue', where: 'among the dusty oddments of {n}',
    names: ['The Magpie’s Nest', 'Three Brass Balls', 'Lost & Found', 'The Cracked Teapot'] },
  warehouse: { size: [6, 8, 5, 5], near: ['docks', 'craft'], spot: 'venue', where: 'among the crates of a warehouse' },
  crypt: { size: [3, 3, 3, 3], near: ['temple'], shut: true },
  lighthouse: { size: [3, 3, 3, 3], near: ['docks'], shut: true, names: ['The Lighthouse', 'The Old Light', 'Gull Rock Light'] },
};

export const DISTRICT_NAMES: Record<DistrictKind, string[]> = {
  market: ['Market Square', 'Old Market', 'Coin Cross', 'Fair Green', 'Cheapside', 'The Buttermarket'],
  residential: ['Willow Lanes', 'Hearth Row', 'Lantern Lanes', 'Cobble End', 'Thatch Row', 'Elder Lane', 'Chimney Row', 'Sparrow Street'],
  inn: ['Tankard Quarter', 'Gate Row', 'Wayfarer Street', 'Southgate'],
  temple: ['Temple Hill', 'Bell Close', 'Chapel Green', 'Saints’ Rise'],
  docks: ['The Docks', 'Saltwharf', 'Gull Quay', 'Fishgate'],
  castle: ['Castle Approach', 'Crown Walk', 'King’s Stair'],
  outskirts: ['Millfields', 'Barley Edge', 'Orchard End', 'The Commons'],
  craft: ['Craftsmen’s Row', 'Hammer Street', 'Guild Row', 'Tanners’ Yard'],
  rich: ['Silver Terrace', 'High Garden', 'The Laurels', 'Merchants’ Rise'],
  poor: ['The Warrens', 'Mud Lane', 'Rag Row', 'Ratcatcher’s Alley', 'The Shambles'],
  park: ['Lily Park', 'The Green Walk', 'Queen’s Garden', 'Swan Park'],
};

/** Venues every town of the tier has (an armory town adds its armory first). */
export const ESSENTIAL: Record<TownTier, BuildingKind[]> = {
  hamlet: ['inn', 'shop', 'church'],
  town: ['inn', 'shop', 'church', 'armory', 'library', 'tavern'],
  city: ['inn', 'shop', 'church', 'armory', 'library', 'tavern', 'guild'],
};
/** The pool each town draws the rest of its venues from (by seed, no kind twice), and how many it draws. */
export const POOL: Record<TownTier, BuildingKind[]> = {
  hamlet: ['tavern', 'bakery', 'herbalist', 'stable', 'fortune', 'carpenter', 'butcher', 'weapons', 'alchemist', 'post', 'mill', 'mill'],
  town: ['weapons', 'magic', 'alchemist', 'bakery', 'guild', 'bank', 'stable', 'bathhouse', 'jeweler', 'tailor', 'fortune', 'theatre', 'mage', 'museum', 'post', 'herbalist', 'school',
    'cartographer', 'hall', 'watch', 'butcher', 'carpenter', 'curios', 'mill', 'mill'],
  city: ['weapons', 'magic', 'alchemist', 'bakery', 'bank', 'stable', 'bathhouse', 'jeweler', 'tailor', 'fortune', 'theatre', 'mage', 'museum', 'post', 'herbalist', 'school',
    'cartographer', 'hall', 'watch', 'butcher', 'carpenter', 'curios', 'mill'],
};
export const DRAWS: Record<TownTier, [number, number]> = { hamlet: [2, 3], town: [8, 10], city: [15, 18] };
/** Cities double up on some of these (Todd: "more libraries, inns, armories"); the second armory is a forge that only mends. */
export const SECOND: BuildingKind[] = ['inn', 'shop', 'library', 'tavern', 'armory', 'bakery'];
/** Port-only venues. */
export const PORT_KINDS: BuildingKind[] = ['fishmonger', 'shipwright', 'warehouse'];

/** Market stalls: what each sells (the feature's name). */
export const STALL_WARES = ['fruit', 'cheese', 'cloth', 'pots', 'spices', 'fish', 'flowers', 'candles', 'bread', 'trinkets', 'honey', 'hats', 'rope and nets', 'herbs', 'toys', 'old books'];
export const STATUES = ['the founder', 'a forgotten king', 'the weeping maiden', 'a hero of old', 'the stone knight', 'a dragon slayer', 'the three sisters', 'a sea captain'];
export const GRAVE_NAMES = ['Old Tam', 'the first miller', 'a nameless knight', 'Dame Hesper', 'the drowned sailor', 'Captain Rook the Elder', 'a poet nobody read', 'Brother Alder', 'the clockmaker', 'Mad Wenna'];
export const FIRST_NAMES = ['Ada', 'Bram', 'Cora', 'Dunstan', 'Elsa', 'Fenn', 'Greta', 'Hob', 'Ines', 'Jory', 'Kesta', 'Lorne', 'Maud', 'Nils', 'Orla', 'Piet', 'Rosa', 'Sten', 'Tamsin', 'Wil', 'Marta', 'Odo', 'Perrin', 'Sibyl', 'Tobin', 'Una'];

/** Roof art geometry shared by the drawing (interior-draw) and the night lights (town-night.ts), in town pixels (a tile is 12). */
const NO_WINDOWS = new Set<BuildingKind>(['barn', 'crypt', 'lighthouse', 'stable', 'warehouse', 'fortune', 'mill']);
/** Height of the front wall under the eaves: tall fronts, two storeys where there is room, as the houses stand outside. */
export function roofFront(b: Pick<Building, 'h'>) { const hh = b.h * 12; return Math.min(hh - 8, Math.round(hh * 0.5), 34); }
/** Two storeys: a floor beam and a second row of windows. */
export const twoStoreys = (b: Pick<Building, 'h'>) => roofFront(b) >= 24;
/** Top left corners (from the building's own) of its front windows, each 6 wide and 5 high: a row per storey. */
export function roofWindows(b: Pick<Building, 'kind' | 'x' | 'w' | 'h' | 'door'>): [number, number][] {
  if (NO_WINDOWS.has(b.kind)) return [];
  const w = b.w * 12, hh = b.h * 12, dx = (b.door.x - b.x) * 12, top = hh - roofFront(b) + 3, out: [number, number][] = [];
  for (const y of twoStoreys(b) ? [top, hh - 10] : [top]) for (let wx = 4; wx < w - 6; wx += 14) if (Math.abs(wx + 2 - (dx + 6)) > 8) out.push([wx, y]);
  return out;
}
