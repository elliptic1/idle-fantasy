// What happens inside a castle (Todd 2026-12-25: "make them more interesting, adventurous, mysterious, and
// exciting to explore... more things to do, more people").
//
// castle-gen.ts builds the keep and orders the visit; this file decides what each place in it DOES:
//   - every kind of room says something when the party first walks in, and a few do something (a bath heals);
//   - every kind of feature (telescope, cauldron, map table, mirror, portrait, lever, bookcase, cage...) plays a
//     short event: a line, a small animation, often a modest result, now and then a surprise;
//   - mysteries: 2-4 per castle, picked by seed and style, each a chain of two or three steps in different rooms
//     (a key and its lock, a lever and the wall it moves, a ghost who leads somewhere, a painting's clue, the
//     jester's riddle, a prisoner's tip...). Progress is kept in the castle's record (TownRec.my) and each pays
//     once, ever;
//   - the court: what every kind of person says (by role, by the ruler's personality, by the castle's style,
//     and hints at the mysteries still open), and who walks about (servants, a patrol, a page, the cat).
// Pure and seeded: nothing here touches the save, the clock or the canvas. world.ts applies the results
// (keepStop / keepGain); castle-life-draw.ts draws the effects.
//
// Kind names are matched loosely (lower case, letters only), so "war-room", "War Room" and "warroom" are one.
import { ihash } from './noise';
import { distances, hashId, SOLID, T, type Cell, type Floor, type InteriorPlan, type Npc, type Stop } from './interior';
import type { CastleStyle, Keep, Personality, Say } from './castle-gen';
import type { Folk } from './town-life';

const norm = (k: string | undefined) => (k ?? '').toLowerCase().replace(/[^a-z]/g, '');
const pick = <V>(a: readonly V[], h: number): V => a[(h >>> 0) % a.length];
const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;
const fill = (s: string, v: Record<string, string | undefined>) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

/** What the event knows about the castle and the party. */
export interface KeepCtx {
  seed: number; id: string;
  /** The castle's name, the ruler's title ("Queen") and name. */
  castle: string; title: string; ruler: string;
  style: CastleStyle; personality: Personality;
  day: number; hour: number;
  /** The four heroes' names (remarks are theirs). */
  heroes: readonly string[];
}

/** The context of a castle from its plan and its keep (the day, the hour and the heroes' names as given). */
export function keepCtx(plan: Pick<InteriorPlan, 'seed' | 'id' | 'name' | 'castle'>, keep: Pick<Keep, 'style' | 'personality'>, day = 0, hour = 12, heroes: readonly string[] = []): KeepCtx {
  return { seed: plan.seed, id: plan.id, castle: plan.name, title: plan.castle?.title ?? 'Lord', ruler: plan.castle?.ruler ?? '', style: keep.style, personality: keep.personality, day, hour, heroes };
}

/** A modest result (world.ts keepGain turns it into the game's own rewards; all through the helpers already there). */
export interface Gain {
  /** HP and MP full (free, like the banquet). */
  heal?: boolean;
  /** Gold as a share of a chest's gold; XP as idle minutes; a small gear find. */
  gold?: number; xpMin?: number; item?: boolean;
  /** Reputation points here. */
  rep?: number;
  /** Word of a real place, added to the Map. */
  rumour?: boolean;
  /** Minutes of the inn's rest buff (refreshing, never stacking). */
  rest?: number;
}
export type FxKind = 'stars' | 'puff' | 'notes' | 'eyes' | 'shake' | 'shimmer' | 'ghost' | 'dust' | 'ring' | 'splash' | 'spark'
  | 'heart' | 'glow' | 'flap' | 'gears' | 'frost' | 'flame' | 'coin' | 'key' | 'zzz' | 'bang';
/** A small animation on the map: where, how long, and (a ghost, a bird) where it drifts to. */
export interface KeepFx { kind: FxKind; at: Cell; to?: Cell; t: number; dur: number }

/** What plays when the party reaches a stop. */
export interface KeepEvent {
  /** The bubble: its text, and where it hangs (the thing, the person; null = over the leader). */
  line: string; at: Cell | null;
  /** A line for the action bar. */
  note?: string;
  fx?: FxKind; fxAt?: Cell; fxTo?: Cell;
  sound?: string;
  /** Seconds the party lingers. */
  dur: number;
  gain?: Gain;
  /** Something rises to be fought (like the crypt): how many, and round which cell. */
  fight?: { foes: number; at: Cell; note: string };
  /** A mystery moved on: which, the step now done, whether that solved it, a secret door it opened. */
  mystery?: { k: number; step: number; solved: boolean; opens?: number; title: string; won: string };
  /** A feature seen for the first time (world.ts marks it once its result is paid). */
  feature?: number;
  /** A surprise (for the tests and the tally). */
  surprise?: boolean;
  /** A locked door (keep.secrets) the party gets open here, no mystery needed. */
  opens?: number;
}

// ---- rooms ----------------------------------------------------------------------------------------

interface RoomDef { first: string[]; again?: string[]; gain?: Gain; fx?: FxKind; sound?: string }
const ROOM: Record<string, RoomDef> = {
  throne: { first: ['Banners to the rafters, and one very tall chair.', 'Every footstep echoes. Even the guards seem to whisper.'] },
  hall: { first: ['Long tables, a roaring hearth, and the smell of roast everything.', 'The great hall could seat a village. Today it nearly does.'], again: ['Still feasting. Do they ever stop?'] },
  gallery: { first: ['Painted faces all down the wall. Every one of them is looking at the door.', 'Long windows, old banners, and dust dancing in the light.'], again: ['The portraits have not moved. Probably.'] },
  portraitgallery: { first: ['Forty rulers in forty frames. The noses run in the family.', 'One frame hangs empty. Nobody will say whose it was.'], fx: 'eyes' },
  garden: { first: ['Roses, bees, and a bench worn smooth by centuries of sitting.', 'Green and quiet. Hard to believe there are walls all round.'], again: ['The roses nod. The bees have not noticed us.'] },
  courtyard: { first: ['The yard rings with hammers, hooves and somebody shouting about hay.', 'Sky overhead again. The walls look even taller from inside.'] },
  gatehouse: { first: ['The portcullis hangs overhead like a row of teeth.', 'Murder holes in the ceiling. Best not to linger under them.'] },
  tower: { first: ['A stair winds up and up. Somebody counted the steps once and gave up.', 'Arrow slits, a brazier, and a view worth the climb.'], again: ['Still a lot of stairs.'] },
  treasury: { first: ['Iron door, three locks, and a treasurer who counts us as we come in.', 'Gold, stacked like firewood. Nobody touch anything.'] },
  kitchen: { first: ['Six fires, forty pots, one cook, and nobody dares stand still.', 'Something is always boiling here. Sometimes it is the cook.'], again: ['Out of the way! Hot soup!'] },
  library: { first: ['More books than the party has read between them. By a lot.', 'It smells of dust, ink and one forgotten apple.'], again: ['Shh.'] },
  chapel: { first: ['Candles, coloured glass, and a hush you can lean on.', 'The light comes in red and gold through the high windows.'], gain: { heal: true }, sound: 'heal' },
  crypt: { first: ['Cold stone, old names, and a draught that has no business down here.', 'The founders sleep here. Lightly, by the sound of it.'], fx: 'frost' },
  dungeon: { first: ['Drip. Drip. Clank. Somebody down here is humming.', 'Iron bars and straw. It is cleaner than some inns.'] },
  barracks: { first: ['Rows of cots, rows of boots, and one sock nobody will claim.', 'Dice stop rolling the moment we walk in. Nobody was playing. Honest.'] },
  stables: { first: ['Warm hay, soft noses, and a pony that wants our apples.', 'The horses look us over. One of them is not impressed.'], fx: 'heart' },
  solar: { first: ['Cushions, a window seat, and half a letter left on the desk.', 'The private rooms. We should not be here. We are, though.'] },
  armory: { first: ['Racks of spears, shields by the dozen, and the smell of oil and iron.', 'Enough steel here to arm the whole valley.'] },
  // The wider pool (castle-build's new rooms).
  observatory: { first: ['A dome of brass and glass, open to the sky.', 'Star charts everywhere, pinned over older star charts.'], fx: 'stars' },
  laboratory: { first: ['Glass pipes, green smoke, and a scorch mark shaped like a person.', 'Everything here bubbles. Some of it is supposed to.'], fx: 'puff' },
  warroom: { first: ['A table the size of a barn door, covered in tiny wooden armies.', 'Maps on every wall, and pins in all of them.'] },
  bedchamber: { first: ['A bed with curtains, a wardrobe with opinions, and slippers lined up like guards.', 'The royal bedchamber. The pillows alone outrank us.'] },
  nursery: { first: ['Wooden knights, a rocking horse, and a very small crown on a very small hook.', 'Somebody has drawn a dragon on the wall. It is rather good.'] },
  ballroom: { first: ['A floor like a mirror and a ceiling full of painted clouds.', 'Chandeliers by the dozen. The echo dances even when nobody does.'], fx: 'notes' },
  musicroom: { first: ['A harp, a lute, and a drum somebody has clearly been told to stop playing.', 'The air still hums from the last song.'], fx: 'notes' },
  trophyhall: { first: ['Antlers, tusks and one stuffed thing nobody can name.', 'Every wall is a hunting story. Most of them are true.'] },
  vault: { first: ['A door a foot thick, and behind it the things too precious for the treasury.', 'Iron shelves, sealed coffers, and not a speck of dust.'] },
  winecellar: { first: ['Barrels as tall as a horse, in rows that fade off into the dark.', 'Cool, dim, and it smells wonderful.'], again: ['The cellarer pretends not to see us.'] },
  pantry: { first: ['Hams from the beams, cheeses on the shelves, and a mouse who lives better than we do.', 'Enough food for a siege. Or one good feast.'] },
  bathhouse: { first: ['Steam, warm tiles, and a pool big enough to float a rowing boat.', 'Hot water! Somebody stop the fighter before the armour goes in too.'], gain: { heal: true }, fx: 'splash', sound: 'heal' },
  menagerie: { first: ['Cages, perches and pens. Something in the far one is watching us back.', 'A zoo of gifts from other kings. Some gifts bite.'] },
  aviary: { first: ['A hundred wings at once, and then quiet, and a hundred eyes.', 'Songbirds from five kingdoms, all arguing.'], fx: 'flap' },
  greenhouse: { first: ['Warm as summer under the glass. A vine has got at the watering can.', 'Flowers that should not grow this far north, growing anyway.'] },
  hedgemaze: { first: ['Hedges twice our height. Left, left, right... no. Left?', 'A maze. The gardener swears there is a middle.'] },
  wellroom: { first: ['A well, a winch, and a very long way down.', 'Drop a pebble. Count. ...Still counting.'], fx: 'splash' },
  cistern: { first: ['Black water under stone arches, still as glass.', 'The keep drinks from here. Something plops, far off.'], fx: 'splash' },
  forge: { first: ['Heat like a wall, sparks like fireflies, and a hammer that never rests.', 'The bellows breathe. The iron glows. Mind your eyebrows.'], fx: 'spark' },
  scriptorium: { first: ['Quills scratch. Nobody looks up. A cat sleeps on the finished pages.', 'Desks in rows, each with a candle and a very patient scribe.'] },
  maproom: { first: ['The whole world, in ink, with sea monsters in the corners.', 'Maps rolled, maps pinned, maps under glass. One is of this very keep.'] },
  guestrooms: { first: ['Beds made, fires laid, and a visiting baron snoring behind a door.', 'Rooms for guests. Grander than any inn on the road.'] },
  servantshall: { first: ['A long plain table, a pot of tea, and all the real news of the castle.', 'Below stairs. This is where the castle is actually run.'] },
  laundry: { first: ['Steam, soap and a mile of sheets on the line.', 'Somebody has shrunk the royal hose. Nobody is owning up.'], fx: 'splash' },
  oubliette: { first: ['A hole in the floor with a grate over it. Nobody is down there. Now.', 'A place to be forgotten in. We remember it, hurriedly, and move on.'], fx: 'frost' },
  shrine: { first: ['A small shrine, older than the walls round it.', 'One candle, never out. Nobody admits to lighting it.'], gain: { heal: true }, fx: 'glow', sound: 'heal' },
  tomb: { first: ['The founder lies here in stone, sword in hand, looking faintly annoyed.', 'A tomb of white marble. The flowers on it are fresh.'], fx: 'frost' },
  wizardstower: { first: ['Books that hum, a broom that sweeps by itself, and a smell of struck matches.', 'Stairs that go up further than the tower does from outside.'], fx: 'shimmer' },
  clocktower: { first: ['Wheels within wheels, all ticking. The whole room keeps time.', 'A pendulum the size of a door swings past. And back. And past.'], fx: 'gears' },
  rampart: { first: ['Wind, crows, and the whole land laid out below the wall.', 'The wall walk. Mind the gap between the merlons.'] },
  smugglersdock: { first: ['A cave under the keep, a jetty, and a boat with no name on it.', 'Sea-wet stone and coiled rope. This is not on the official plans.'], fx: 'splash' },
  icegarden: { first: ['Trees of frost, flowers of ice, and all of it chiming in the wind.', 'A garden that only blooms when it freezes.'], fx: 'frost' },
  moonpool: { first: ['A round pool, open to the sky, holding the moon even at noon.', 'Still silver water. The reflection is a moment ahead of us.'], gain: { heal: true }, fx: 'shimmer', sound: 'heal' },
  suncourt: { first: ['White stone, blue tiles, and a sun so bright the shadows have edges.', 'A court built to catch the noon. It does.'], fx: 'glow' },
  summoningcircle: { first: ['Chalk rings, black candles, and a chill that is not the weather.', 'Somebody drew this very carefully. Nobody step on the lines.'], fx: 'flame' },
  secret: { first: ['Dust, cobwebs, and a room nobody has stood in for a hundred years.'] },
  // The bigger keeps (castle-plan.ts): the cellar level, the wards, the towers with something in them.
  undercroft: { first: ['Down the stair: low vaults, barrels in the dark, and a draught from somewhere it should not come from.', 'The castle’s cellars. Cool, quiet, and a great many doors.'], again: ['Still dark down here. Still more doors than anyone needs.'] },
  guardroom: { first: ['A rack of spears, a card game stopped mid-hand, and four guards trying to look busy.', 'Boots by the fire, helmets on pegs. The watch is between rounds.'], again: ['The same card game. Somebody is losing badly.'] },
  storeroom: { first: ['Crates to the ceiling. One is labelled “DO NOT OPEN” in three different hands.', 'Rope, lamp oil, spare banners, and a stuffed bear nobody will explain.'] },
  mews: { first: ['Hooded falcons on their blocks, turning their heads as one.', 'Feathers, leather and silence. Every bird here outranks us.'], fx: 'flap' },
  kennels: { first: ['A dozen hounds, and every one of them has to say hello first.', 'Wagging from wall to wall. {hero} is the favourite at once.'], fx: 'heart', sound: 'blip' },
  cloister: { first: ['A covered walk round a square of green. Our footsteps sound like somebody else’s.', 'Arches, shade, and a sparrow bathing in the stone basin.'], again: ['Round the cloister once more. It is good for thinking.'] },
  belltower: { first: ['Ropes hang down out of the dark. Far above, something very large and bronze is waiting.', 'The bell tower. Everyone looks up, and nobody touches a rope.'], fx: 'ring', sound: 'chime' },
  lighthouse: { first: ['A stair, a great lamp, and all the sea beyond the glass.', 'The beacon turns slowly. Its light walks across the water and back.'], fx: 'glow' },
  tiltyard: { first: ['Sand, a painted rail, and the thunder of one knight practising alone.', 'The lists. Splinters of old lances are trodden into the ground.'], fx: 'dust' },
  roundtable: { first: ['A table with no head, and a name carved at every seat. One seat has none.', 'Round, so nobody sits above anybody. The chairs are still not the same size.'] },
  spicestore: { first: ['Pepper, cinnamon, saffron: the air is worth more than our boots.', 'Sacks from the far end of every caravan road. {hero} sneezes first.'], fx: 'puff' },
  hotspring: { first: ['Steam, warm stone, and water that comes hot out of the mountain. In, all of us.', 'A pool that never cools. Aching feet stop aching.'], gain: { heal: true }, fx: 'puff', sound: 'heal' },
  hearttree: { first: ['A hall grown round a living tree. Its leaves move, and there is no wind.', 'The heart-tree. Older than the keep, and it knows it.'], gain: { heal: true }, fx: 'glow', sound: 'chime' },
  ossuary: { first: ['Walls of skulls, neat as bricks. Somebody has given the nearest one a hat.', 'The bone chapel. Very tidy. Very quiet. Very many.'], fx: 'eyes', sound: 'frost' },
};
/** Looser names for the same rooms. */
const ROOM_ALIAS: Record<string, string> = {
  bonechapel: 'ossuary', cellars: 'undercroft', watchroom: 'guardroom', beacontower: 'lighthouse', lists: 'tiltyard', grovehall: 'hearttree', steambaths: 'hotspring',
  greathall: 'hall', banquethall: 'hall', longgallery: 'gallery', cloister: 'garden', herbgarden: 'garden', bailey: 'courtyard', yard: 'courtyard',
  cells: 'dungeon', dungeoncells: 'dungeon', mews: 'stables', kennels: 'stables', royalbedchamber: 'bedchamber', bedroom: 'bedchamber',
  cellar: 'winecellar', larder: 'pantry', baths: 'bathhouse', bath: 'bathhouse', maze: 'hedgemaze', well: 'wellroom', smithy: 'forge',
  guestroom: 'guestrooms', guests: 'guestrooms', servants: 'servantshall', tomboffounder: 'tomb', tombofthefounder: 'tomb', founderstomb: 'tomb',
  wizardtower: 'wizardstower', wizard: 'wizardstower', magetower: 'wizardstower', clock: 'clocktower', ramparts: 'rampart', rampartwalk: 'rampart', wallwalk: 'rampart',
  dock: 'smugglersdock', smugglerdock: 'smugglersdock', docks: 'smugglersdock', summoning: 'summoningcircle', circle: 'summoningcircle', warroom: 'warroom', lab: 'laboratory',
  alchemy: 'laboratory', trophy: 'trophyhall', trophyroom: 'trophyhall', music: 'musicroom', study: 'solar', mapsroom: 'maproom', suncourtyard: 'suncourt',
};
/** The canonical key of a room kind (any spelling), or '' when unknown. */
export function roomKey(kind: string | undefined): string {
  const k = norm(kind);
  if (ROOM[k]) return k;
  if (ROOM_ALIAS[k]) return ROOM_ALIAS[k];
  for (const part of ['tower', 'garden', 'gallery', 'cellar', 'hall', 'dungeon', 'chapel', 'kitchen', 'library']) if (k.includes(part)) return ROOM[part] ? part : ROOM_ALIAS[part] ?? '';
  return '';
}
const GENERIC_ROOM: RoomDef = { first: ['Another door, another room. This keep goes on and on.', 'Old stone, a cold hearth, and the feeling of being watched by the furniture.'] };

/**
 * Arriving in a room. First time: one of its remarks (and what the room does, if anything); later a
 * short word one visit in three, so a stroll through known rooms keeps moving.
 */
export function roomEvent(c: KeepCtx, f: Floor, room: number, fresh: boolean, n = 0): KeepEvent | null {
  const rm = f.rooms?.[room];
  if (!rm) return null;
  const def = ROOM[roomKey(rm.kind)] ?? GENERIC_ROOM;
  const h = ihash(c.seed ^ 0x700f, hashId(c.id) ^ Math.imul(room + 1, 0x9e3779b1), fresh ? 1 : c.day * 16 + n);
  if (!fresh) {
    if (!def.again || h % 3) return null;
    return { line: pick(def.again, h >>> 4), at: null, dur: 1.5 };
  }
  const who = pick(c.heroes.length ? c.heroes : ['Someone'], h >>> 9);
  return { line: `${who}: ${pick(def.first, h >>> 4)}`, at: null, dur: 2.3, ...(def.gain ? { gain: def.gain } : {}), ...(def.fx ? { fx: def.fx } : {}), ...(def.sound ? { sound: def.sound } : {}) };
}

// ---- features -------------------------------------------------------------------------------------

interface FeatureDef {
  /** What it is called in a line ("the telescope"). */
  the: string;
  lines: string[]; again?: string[];
  fx?: FxKind; sound?: string; dur?: number;
  /** Paid the first time, once ever. */
  gain?: Gain;
  /** Now and then (percent of visits): something unexpected. */
  odd?: { pct: number; lines: string[]; fx?: FxKind; sound?: string; fight?: number; gain?: Gain };
}
const FEATURE: Record<string, FeatureDef> = {
  telescope: { the: 'the telescope', lines: ['Through the glass: a far road, a smudge of smoke, and a place the maps forgot.', '{hero} turns the brass wheel. The horizon jumps closer.'], again: ['Clouds tonight. Nothing new in the glass.', 'The same stars, a little to the left.'], fx: 'stars', sound: 'chime', gain: { rumour: true }, odd: { pct: 12, lines: ['Something very large flies across the moon. Nobody says dragon. Everybody thinks dragon.'], fx: 'stars' } },
  cauldron: { the: 'the cauldron', lines: ['It bubbles green, then gold. {hero} tries a ladle. Warm all the way down.', 'A fizzing tonic, "good for marching", says the label.'], again: ['Still bubbling. It has gone a thoughtful purple.'], fx: 'puff', sound: 'spell', gain: { rest: 10 }, odd: { pct: 18, lines: ['The cauldron burps. A frog climbs out, looks at us, and leaves with great dignity.'], fx: 'puff', sound: 'thunk' } },
  maptable: { the: 'the map table', lines: ['Little flags mark every road. One flag stands where no road goes.', '{hero} follows a pencilled line off the edge of the known map.'], again: ['Somebody has moved the little flags again.'], fx: 'glow', sound: 'region', gain: { rumour: true } },
  harp: { the: 'the harp', lines: ['{hero} brushes the strings. The room hums, and tired shoulders drop.', 'One chord, soft as rain. Everyone breathes out.'], again: ['A string twangs by itself as we pass.'], fx: 'notes', sound: 'chime', gain: { heal: true } },
  mirror: { the: 'the mirror', lines: ['Our reflections wave. A moment after we do.', 'In the glass the room is the same, but the candles are lit.'], again: ['Only us in the mirror today.'], fx: 'shimmer', sound: 'chime', gain: { xpMin: 1 }, odd: { pct: 20, lines: ['For a blink the mirror shows a fifth traveller behind us. We turn. Nobody.'], fx: 'ghost', sound: 'frost' } },
  portrait: { the: 'the portrait', lines: ['The painted eyes follow {hero} across the room. And back.', 'A stern old face in oils. The plaque says only: "He knew."'], again: ['Still staring.'], fx: 'eyes', odd: { pct: 15, lines: ['The portrait winks. Definitely winks. Nobody else saw it.'], fx: 'eyes', sound: 'blip' } },
  armorstand: { the: 'the suit of armour', lines: ['An empty suit of armour, polished like a mirror.', 'Old plate on a stand. The visor is down. Nobody home.'], again: ['The armour stands where it stood. Good.'], odd: { pct: 30, lines: ['The helmet turns to watch us go. Creak.', 'The empty gauntlet lifts in a slow salute. {hero} salutes back, to be safe.'], fx: 'shake', sound: 'clang', gain: { xpMin: 1 } } },
  lever: { the: 'the lever', lines: ['{hero} pulls it. Clunk. Somewhere far off, a bucket falls over.', 'A lever in the wall. It moves. Nothing else seems to.'], again: ['Clunk. Still nothing. Or nothing we can see.'], fx: 'shake', sound: 'thunk' },
  bookcase: { the: 'the bookcase', lines: ['{hero} finds a page on monsters, with useful notes in the margin.', '"On the Habits of Trolls", much thumbed. Somebody has drawn moustaches on them.'], again: ['The books have been put back in a different order.'], fx: 'dust', gain: { xpMin: 2 } },
  clock: { the: 'the great clock', lines: ['Tick. Tock. The hands are right. The little painted moon is not.', 'It strikes thirteen. The steward says it always has.'], again: ['Tick. Tock.'], fx: 'gears', sound: 'blip' },
  bell: { the: 'the bell', lines: ['{hero} gives the rope one good pull. BONG. Every pigeon in the keep takes off.', 'One deep note rolls out over the whole castle. Somewhere, a cheer.'], again: ['Better not. The ringer is still cross about last time.'], fx: 'ring', sound: 'chime', gain: { rep: 1 } },
  cage: { the: 'the cage', lines: ['Something with too many teeth yawns at us through the bars.', 'A beast from far away, dozing. Its tail twitches as we pass.'], again: ['It opens one eye. It remembers us.'], odd: { pct: 22, lines: ['The latch was never shut! It is out, and it is not pleased!'], fx: 'bang', sound: 'hit', fight: 1 } },
  fountain: { the: 'the fountain', lines: ['Cool water, and coins winking on the bottom. {hero} adds one for luck.', 'Everyone drinks. Everyone feels better.'], again: ['The water chuckles to itself.'], fx: 'splash', sound: 'heal', gain: { heal: true } },
  statue: { the: 'the statue', lines: ['A hero of old, carved larger than life. The nose has been mended twice.', 'The plinth reads: "She held the gate alone." The stone face says she would again.'], again: ['Somebody has given the statue a hat.'], odd: { pct: 12, lines: ['A stone eyelid... no. A trick of the light. Surely.'], fx: 'eyes' } },
  sarcophagus: { the: 'the sarcophagus', lines: ['A stone knight lies on the lid, hands folded over a stone sword.', 'The name is worn away. The flowers carved round it are still sharp.'], again: ['The lid has not moved. We checked twice.'], fx: 'frost', odd: { pct: 18, lines: ['A cold breath lifts the dust. A pale shape stands, bows, and is gone.'], fx: 'ghost', sound: 'frost', gain: { xpMin: 2 } } },
  cask: { the: 'the great cask', lines: ['The cellarer draws a small cup each. "The good year."', '{hero} knocks on the cask. It knocks back? No. An echo.'], again: ['"One cup. That was the bargain."'], fx: 'splash', sound: 'heal', gain: { heal: true } },
  loom: { the: 'the loom', lines: ['A tapestry half done: four travellers at a castle gate. The weaver smiles and says nothing.', 'The shuttle flies. In the cloth, tiny knights chase a tiny dragon.'], again: ['The tapestry has grown a hand’s width.'], fx: 'glow', gain: { rep: 1 } },
  anvil: { the: 'the anvil', lines: ['The smith takes a nick out of {hero}’s blade with three taps. "No charge. Hated looking at it."', 'Sparks, a hiss of steam, and an edge you could shave with.'], again: ['Clang. Clang. The smith nods without stopping.'], fx: 'spark', sound: 'clang', gain: { xpMin: 2 } },
  orrery: { the: 'the orrery', lines: ['Brass planets wheel round a brass sun. One small moon runs backward.', '{hero} turns the crank. The heavens go round, squeaking a little.'], again: ['The planets have moved on. So should we.'], fx: 'gears', sound: 'chime', gain: { xpMin: 2 } },
  globe: { the: 'the globe', lines: ['{hero} spins it and stops it with a finger. Under the finger: a name nobody knows.', 'The seas are painted with ships, the edges with question marks.'], again: ['Round it goes.'], fx: 'glow', sound: 'region', gain: { rumour: true } },
  chessboard: { the: 'the chessboard', lines: ['A game left half played. {hero} moves one piece. Checkmate, apparently.', 'White to move and win. {hero} sees it at once. The others are impressed.'], again: ['Somebody has answered our move.'], gain: { xpMin: 2 }, odd: { pct: 20, lines: ['A black knight slides one square by itself. Your move, it seems to say.'], fx: 'shake', sound: 'blip' } },
  thronesmall: { the: 'the little throne', lines: ['A throne for a child. The cushion is worn; somebody ruled early.', '{hero} sits, just to see. The page at the door coughs. {hero} stands.'], again: ['Nobody sits this time.'] },
  cradle: { the: 'the cradle', lines: ['A carved cradle, rocking very slightly. The nurse puts a finger to her lips.', 'The newest royal, asleep, one fist round a wooden knight.'], again: ['Still asleep. Tiptoe.'], fx: 'zzz', gain: { rep: 1 } },
  well: { the: 'the well', lines: ['{hero} drops a coin and wishes. Plink. Something glints back.', 'The bucket comes up with cold sweet water, and one old coin.'], again: ['The well keeps its secrets today.'], fx: 'splash', sound: 'coin', gain: { gold: 0.1 } },
  trapdoor: { the: 'the trapdoor', lines: ['Under the rug: a trapdoor, and under that a cubby with a forgotten purse.', 'It creaks open on a ladder, a shelf, and somebody’s rainy-day savings.'], again: ['Just dust down there now.'], fx: 'dust', sound: 'chest', gain: { gold: 0.2 } },
  ladder: { the: 'the ladder', lines: ['{hero} goes up for a look. Rafters, a nest of owls, and a fine view of everyone’s hats.', 'Up among the beams: an owl, wide awake, deeply unimpressed.'], again: ['The owl is still there.'], fx: 'flap', gain: { xpMin: 1 } },
  balcony: { the: 'the balcony', lines: ['The land rolls out below. {hero} points: there, past the river. What is that?', 'Wind in our faces and half the kingdom at our feet.'], again: ['A fine view. Nothing new on the roads.'], fx: 'glow', sound: 'region', gain: { rumour: true } },
  pigeonloft: { the: 'the pigeon loft', lines: ['A pigeon lands with a note on its leg. The keeper reads it and whistles.', 'Coo. Coo. News from everywhere, on a hundred small legs.'], again: ['No news today. Only crumbs.'], fx: 'flap', sound: 'region', gain: { rumour: true } },
  kennel: { the: 'the kennels', lines: ['A dozen hounds, all tail. One decides {hero} is its favourite person.', 'Noses through the bars. Somebody here smells of sausages. It is us.'], again: ['The hounds remember. Tails thump.'], fx: 'heart' },
  falconperch: { the: 'the falcon', lines: ['The falcon turns its hooded head. The falconer lets {hero} hold the glove. Heavy bird.', 'Bells on its jesses, eyes like polished stones.'], again: ['The falcon ignores us, magnificently.'], fx: 'flap', gain: { xpMin: 1 } },
  trophy: { the: 'the trophy', lines: ['A horn as long as a man. The plaque: "It was bigger when it was angry."', 'Teeth, mounted on oak. {hero} measures one against a hand. The tooth wins.'], again: ['The plaque has been polished.'] },
  weaponrack: { the: 'the weapon rack', lines: ['{hero} tries the balance of a practice sword. The master-at-arms corrects one elbow.', 'Spears, halberds, and a mace with a name carved in it: "Sorry".'], again: ['All present and sharp.'], sound: 'clang', gain: { xpMin: 1 } },
  treasurepile: { the: 'the heap of treasure', lines: ['Coins have slid off the heap and under the shelf. "Finders keepers," sighs the guard. "Those ones."', 'A pile of old coin. A few have rolled where nobody counts.'], again: ['The heap has been tidied. And counted.'], fx: 'coin', sound: 'coin', gain: { gold: 0.25 } },
  strongbox: { the: 'the strongbox', lines: ['The lid is ajar. Inside: a purse, a ledger, and a note, "for honest finders".', 'An iron box, unlocked for once. The treasurer nods: go on, then.'], again: ['Locked again. Fair enough.'], fx: 'coin', sound: 'chest', gain: { gold: 0.25 } },
  crystal: { the: 'the crystal', lines: ['It glows when {hero} comes near, and the tiredness of the road drains away.', 'Light moves inside it like slow water. Everyone stands a little straighter.'], again: ['The crystal pulses once, like a nod.'], fx: 'shimmer', sound: 'chime', gain: { rest: 10 } },
  summoningcircle: { the: 'the summoning circle', lines: ['The chalk is fresh. The candles light themselves as we come near. We step back.', 'Signs in a ring, and in the middle a scorch mark with footprints.'], again: ['The candles stay dark. This time.'], fx: 'flame', sound: 'frost', odd: { pct: 20, lines: ['The air tears. Something small, red and furious tumbles out of nowhere!'], fx: 'bang', sound: 'zap', fight: 2 } },
  icestatue: { the: 'the ice statue', lines: ['A dancer carved in clear ice. Not one drip, though the fire is lit.', 'Frost flowers bloom on it as we breathe.'], again: ['It has turned a little toward the window.'], fx: 'frost', odd: { pct: 18, lines: ['The ice statue blinks. Slowly. Then it is only ice again.'], fx: 'shimmer', sound: 'frost' } },
  moonpool: { the: 'the moon pool', lines: ['{hero} cups the silver water. Cuts close; aches fade.', 'The pool holds a moon that is not in the sky. We drink. It tastes of cold light.'], again: ['The water is only water by day.'], fx: 'shimmer', sound: 'heal', gain: { heal: true, rest: 10 } },
  sundial: { the: 'the sundial', lines: ['The shadow says {hour}. The motto says: "Later than you think."', 'Bronze, green with age. {hero} checks it against the sun. It is right.'], again: ['The shadow has moved. So it goes.'], fx: 'glow', gain: { xpMin: 1 } },
  // The bigger keeps' own things (castle-plan.ts).
  font: { the: 'the font', lines: ['Cold clear water in a stone bowl. {hero} dips a hand, and feels better for it.', 'The font is carved with small fish, swimming round and round the rim.'], again: ['The water is as still as glass.'], fx: 'shimmer', sound: 'heal', gain: { heal: true } },
  clockface: { the: 'the clock face', lines: ['Behind the great dial: wheels taller than {hero}, turning slow as seasons.', 'From inside, the clock face is a window. The hands sweep past like scythes.'], again: ['Tick. A long wait. Tock.'], fx: 'gears', sound: 'clang', gain: { xpMin: 1 } },
  spit: { the: 'the roasting spit', lines: ['A whole ox, turning. The spit-boy carves {hero} a slice “to test it”.', 'Crackling, dripping, golden. Nobody leaves without a taste.'], again: ['Still turning. It will be ready by supper.'], fx: 'flame', sound: 'sizzle', gain: { heal: true } },
  washtub: { the: 'the wash-tub', lines: ['Suds to the elbows. A laundress hands {hero} a sock that is nobody’s.', 'Steam and soap. Every shirt in the castle comes through this tub.'], again: ['More shirts. There are always more shirts.'], fx: 'splash', odd: { pct: 20, lines: ['Something in the tub blows a bubble. The laundress says it is “just the big sock”.'], fx: 'splash', sound: 'blip' } },
  skullshelf: { the: 'the shelf of skulls', lines: ['Each skull has a name inked on its brow, in a careful hand. One says only “?”.', 'Rows of old kings, smiling. They all smile now.'], again: ['They are all still here. Counted, to be sure.'], fx: 'eyes', sound: 'frost', odd: { pct: 20, lines: ['One jaw drops open with a clack. {hero} very carefully closes it again.'], fx: 'shake', sound: 'thunk' } },
  bath: { the: 'the bath', lines: ['Hot water, to the chin. For a moment nobody is a hero at all.', 'A marble bath big enough for a horse. {hero} is in before anyone can object.'], again: ['The water is still warm. Tempting.'], fx: 'puff', sound: 'heal', gain: { heal: true } },
  hotspring: { the: 'the hot spring', lines: ['Hot from the rock, smelling faintly of matches. Every bruise lets go.', '{hero} sinks in up to the nose and refuses to come out.'], again: ['Steam curls off the water.'], fx: 'puff', sound: 'heal', gain: { heal: true, rest: 10 } },
  hearttree: { the: 'the heart-tree', lines: ['{hero} lays a hand on the bark. It is warm, and something slow answers.', 'A face in the trunk, or only the grain. A leaf comes down into {hero}’s palm.'], again: ['The leaves whisper. It may be a greeting.'], fx: 'glow', sound: 'chime', gain: { rest: 15 } },
  pit: { the: 'the pit', lines: ['{hero} drops a pebble. Everyone counts. Nobody hears it land.', 'A black hole in the floor, with a rusted grate. Cold air comes up, and the smell of the sea.'], again: ['Still no bottom.'], fx: 'dust', odd: { pct: 20, lines: ['From far below, very faint: three knocks. We do not knock back.'], fx: 'shake', sound: 'thunk' } },
  strangeplant: { the: 'the strange plant', lines: ['It turns its flower to follow {hero} round the room.', 'Purple, hairy, and labelled “DO NOT FEED” in four languages.'], again: ['It has grown. It should not have had time to grow.'], fx: 'shimmer', odd: { pct: 25, lines: ['It snaps at {hero}’s sleeve and comes away with a button.', 'It sneezes. Golden pollen everywhere. Everyone feels oddly cheerful.'], fx: 'puff', sound: 'blip', gain: { xpMin: 1 } } },
  spicejars: { the: 'the spice jars', lines: ['A hundred jars. {hero} lifts one lid and sneezes for a full minute.', 'Red, gold, black: colours you can smell from the door.'], again: ['No more lids. We learned.'], fx: 'puff', sound: 'blip' },
  beacon: { the: 'the beacon', lines: ['The great lamp turns. Out past the rocks, a light answers from somewhere no chart shows.', '{hero} trims the wick. Far out, a ship changes course.'], again: ['The beam goes round. The sea keeps its own counsel.'], fx: 'glow', sound: 'region', gain: { rumour: true } },
  boat: { the: 'the boat', lines: ['A black boat with muffled oars, tied up under the castle. The rope is still wet.', 'No name on the bow. A lantern with a shutter. Somebody means to come back.'], again: ['The boat has been moved. Not far.'], fx: 'splash', gain: { xpMin: 1 } },
  quintain: { the: 'the quintain', lines: ['{hero} takes a run at it, hits the shield square, and ducks the sandbag. Mostly.', 'A wooden knight on a pivot. It has unseated better riders than us.'], again: ['It spins idly in the wind, waiting.'], fx: 'bang', sound: 'hit', gain: { xpMin: 2 }, odd: { pct: 30, lines: ['The sandbag comes round faster than expected. {hero} sits down in the sand.'], fx: 'bang', sound: 'thunk' } },
  roundtable: { the: 'the round table', lines: ['A name at every seat, and one left blank. {hero} does not sit in that one.', 'Old oak, ringed with cup marks and one deep sword cut. Nobody sanded it out.'], again: ['The blank seat is still blank.'], fx: 'glow', gain: { rep: 1 } },
};
const FEATURE_ALIAS: Record<string, string> = {
  clockwork: 'clockface', tub: 'washtub', skulls: 'skullshelf', plant: 'strangeplant', spices: 'spicejars', lamp: 'beacon', rowboat: 'boat', tiltingpost: 'quintain',
  armourstand: 'armorstand', armor: 'armorstand', armour: 'armorstand', suitofarmor: 'armorstand', map: 'maptable', maptabletop: 'maptable', books: 'bookcase', bookshelf: 'bookcase', shelf: 'bookcase',
  painting: 'portrait', grandfatherclock: 'clock', beast: 'cage', cagedbeast: 'cage', coffin: 'sarcophagus', tomb: 'sarcophagus', barrel: 'cask', winecask: 'cask', forge: 'anvil',
  smallthrone: 'thronesmall', childthrone: 'thronesmall', hatch: 'trapdoor', view: 'balcony', pigeons: 'pigeonloft', dovecote: 'pigeonloft', kennels: 'kennel', hounds: 'kennel',
  falcon: 'falconperch', perch: 'falconperch', trophies: 'trophy', antlers: 'trophy', weapons: 'weaponrack', rack: 'weaponrack', treasure: 'treasurepile', gold: 'treasurepile', chest: 'strongbox',
  coffer: 'strongbox', crystalball: 'crystal', orb: 'crystal', circle: 'summoningcircle', pentagram: 'summoningcircle', icesculpture: 'icestatue', pool: 'moonpool', dial: 'sundial',
};
/** The canonical key of a feature kind (any spelling), or '' when unknown. */
export function featureKey(kind: string | undefined): string { const k = norm(kind); return FEATURE[k] ? k : FEATURE_ALIAS[k] ?? ''; }
/** Every feature kind with an event of its own (for the tests and the contract). */
export const FEATURE_KINDS = Object.keys(FEATURE);
export const ROOM_KINDS = Object.keys(ROOM);
const GENERIC_FEATURE: FeatureDef = { the: 'it', lines: ['{hero} takes a closer look. Old, well made, and cared for.', 'Curious. Nobody in the party can say what it is for.'], again: ['Just as we left it.'] };
const HOURS = ['midnight', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'noon', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];

/** How a feature is named in a line. */
export function featureName(f: Floor, i: number): string {
  const ft = f.features?.[i];
  return ft?.name ?? (FEATURE[featureKey(ft?.kind)] ?? GENERIC_FEATURE).the;
}

/**
 * The party stops at a feature. `seen`: its first-time result is already paid (then it is flavour only).
 * `n` varies the pick between visits on one day. Deterministic for (castle, feature, day, n).
 * `calm`: no surprise fight (the party has fought in this keep already on this visit).
 */
export function featureEvent(c: KeepCtx, f: Floor, i: number, seen: boolean, n = 0, calm = false): KeepEvent | null {
  const ft = f.features?.[i];
  if (!ft) return null;
  const def = FEATURE[featureKey(ft.kind)] ?? GENERIC_FEATURE;
  const h = ihash(c.seed ^ 0xfea7, hashId(c.id) ^ Math.imul(i + 1, 0x85ebca6b), c.day * 64 + n);
  const v = { hero: pick(c.heroes.length ? c.heroes : ['Someone'], h >>> 6), hour: HOURS[((c.hour % 24) + 24) % 24], c: c.castle, r: c.title };
  const odd = def.odd && (h >>> 11) % 100 < def.odd.pct && !(calm && def.odd.fight) ? def.odd : null;
  if (odd) {
    return {
      line: fill(pick(odd.lines, h >>> 3), v), at: ft.at, dur: odd.fight ? 1.8 : 3, fxAt: ft.at, surprise: true,
      ...(odd.fx ? { fx: odd.fx } : {}), ...(odd.sound ? { sound: odd.sound } : {}),
      ...(odd.fight ? { fight: { foes: odd.fight, at: ft.stand ?? ft.at, note: `Something is loose in ${f.rooms?.[ft.room ?? -1]?.name ?? 'the keep'}!` } } : {}),
      // The first-time result is not lost to a surprise.
      ...(!seen && (def.gain || odd.gain) ? { gain: { ...def.gain, ...odd.gain }, feature: i } : !seen ? { feature: i } : {}),
    };
  }
  const lines = seen ? def.again ?? def.lines : def.lines;
  return {
    line: fill(pick(lines, h >>> 3), v), at: ft.at, dur: seen ? 2 : def.dur ?? 2.8, fxAt: ft.at,
    ...(def.fx ? { fx: def.fx } : {}), ...(def.sound && !seen ? { sound: def.sound } : {}),
    ...(!seen ? { feature: i, ...(def.gain ? { gain: def.gain } : {}) } : {}),
  };
}

// ---- mysteries --------------------------------------------------------------------------------------

/** Where a mystery step happens: a feature, a person with a talk stop, a room (its 'area' stop), a secret door. */
export type Ref = { feature: number } | { npc: number } | { room: number } | { secret: number };
const refKey = (r: Ref) => 'feature' in r ? `f${r.feature}` : 'npc' in r ? `n${r.npc}` : 'room' in r ? `r${r.room}` : `s${r.secret}`;
/** Does a stop of the tour stand at this ref? */
export function refStop(r: Ref, s: Stop): boolean {
  if ('feature' in r) return s.kind === 'feature' && s.feature === r.feature;
  if ('npc' in r) return s.kind === 'talk' && s.npc === r.npc;
  if ('room' in r) return s.kind === 'area' && s.room === r.room;
  return s.kind === 'secret' && s.secret === r.secret;
}
export interface MysteryStep {
  ref: Ref;
  /** What happens (the bubble) when the step is done. */
  line: string;
  /** Said when the party is here before its turn: a hint, never progress. */
  early?: string;
  fx?: FxKind; sound?: string;
  /** A secret door (keep.secrets) this step opens; foes that rise here. */
  opens?: number; fight?: number;
}
export interface Mystery {
  kind: string;
  /** Its name ("The Rusted Key"), what castle folk whisper while it is open, and the toast when solved. */
  title: string; gossip: string; won: string;
  steps: MysteryStep[];
  gain: Gain;
  /** Every door (keep.secrets) that is this mystery's to open: its steps' doors, and the far end of a passage. */
  doors?: number[];
}
/** The room a ref is in (for the tour), or -1. */
export function refRoom(f: Floor, r: Ref): number {
  if ('room' in r) return r.room;
  if ('feature' in r) { const ft = f.features?.[r.feature]; return ft?.room ?? roomAt(f, ft?.stand ?? ft?.at); }
  const st = f.stops.find(s => refStop(r, s));
  return st ? st.room ?? roomAt(f, st.at) : -1;
}
/** The room (not a hidden one) a cell lies in, or -1. */
export function roomAt(f: Floor, c: Cell | undefined): number {
  if (!c) return -1;
  const rooms = f.rooms ?? [];
  let best = -1;
  for (let k = 0; k < rooms.length; k++) {
    const r = rooms[k];
    if (c.x < r.x || c.y < r.y || c.x >= r.x + r.w || c.y >= r.y + r.h) continue;
    // The smallest room that holds the cell (an outbuilding inside the bailey, a hidden room inside its wing).
    if (best < 0 || r.w * r.h < rooms[best].w * rooms[best].h) best = k;
  }
  return best;
}

const RIDDLES: [string, string][] = [
  ['What has a crown but no head, a hall but no floor?', 'a tooth'],
  ['What wears a coat of stone, a hat of slate, and never leaves home?', 'a castle'],
  ['I have keys and open nothing. What am I?', 'a harp'],
  ['The more you take, the more you leave behind. What?', 'footsteps'],
  ['What runs round the keep and never moves?', 'the wall'],
  ['I am full of holes and hold water all the same. What am I?', 'a sponge'],
];
const GHOSTS = ['the Pale Lady', 'the Grey Knight', 'the Lost Page', 'the Weeping Cook', 'the Old Steward'];

interface Finder {
  f: Floor; used: Set<string>;
  /** First free feature of these kinds (canonical keys), not in room `not`. */
  feat(kinds: string[], not?: number[]): Ref | null;
  /** First free room of these kinds with an 'area' stop. */
  room(kinds: string[], not?: number[]): Ref | null;
  /** A person with a talk stop: by role or by what they say. */
  who(roles: string[], says: string[]): Ref | null;
  /** A hidden door (not a locked one) not yet in a mystery, whose host room is not `not`. */
  secret(not?: number[]): Ref | null;
  /**
   * The builder's own pair of places for a mystery of this kind (keep.links), when both ends are free and have
   * stops: `a` where it starts, `b` where it pays off, `door` a hidden door beside `b` that opens with it.
   */
  link(kind: string): { a: Ref; b: Ref; door?: number } | null;
  name(r: Ref): string; where(r: Ref): string;
  take(...r: Ref[]): void;
}
function finder(f: Floor, r: () => number): Finder {
  const used = new Set<string>();
  const stops = f.stops;
  // A place the party can come to: it has a stop, and is not shut away in a hidden or locked room.
  const has = (ref: Ref) => stops.some(s => refStop(ref, s)) && ('secret' in ref || !f.rooms?.[refRoom(f, ref)]?.hidden);
  const endRef = (e: { feature?: number; npc?: number; secret?: number; room?: number } | undefined): Ref | null =>
    !e ? null : e.feature !== undefined ? { feature: e.feature } : e.npc !== undefined ? { npc: e.npc } : e.secret !== undefined ? { secret: e.secret } : e.room !== undefined ? { room: e.room } : null;
  const shuffled = <V>(a: V[]) => { const o = a.slice(); for (let k = o.length - 1; k > 0; k--) { const j = r() % (k + 1); [o[k], o[j]] = [o[j], o[k]]; } return o; };
  const fn: Finder = {
    f, used,
    feat(kinds, not = []) {
      for (const kind of kinds) {
        const idx = shuffled((f.features ?? []).map((_, i) => i).filter(i => featureKey(f.features![i].kind) === kind));
        for (const i of idx) { const ref = { feature: i }; if (!used.has(refKey(ref)) && has(ref) && !not.includes(refRoom(f, ref))) return ref; }
      }
      return null;
    },
    room(kinds, not = []) {
      for (const kind of kinds) {
        const idx = shuffled((f.rooms ?? []).map((_, i) => i).filter(i => !f.rooms![i].hidden && roomKey(f.rooms![i].kind) === kind));
        for (const i of idx) { const ref = { room: i }; if (!used.has(refKey(ref)) && has(ref) && !not.includes(i)) return ref; }
      }
      return null;
    },
    who(roles, says) {
      const idx = shuffled(f.npcs.map((_, i) => i).filter(i => roles.includes(norm(f.npcs[i].who)) || roles.includes(norm(f.npcs[i].role)) || (!!f.npcs[i].say && says.includes(f.npcs[i].say!))));
      for (const i of idx) { const ref = { npc: i }; if (!used.has(refKey(ref)) && has(ref)) return ref; }
      return null;
    },
    secret(not = []) {
      const secs = f.keep?.secrets ?? [];
      for (const k of shuffled(secs.map((_, i) => i))) {
        const ref = { secret: k }, mate = secs[k].pass;
        if (secs[k].lock || used.has(refKey(ref)) || (mate !== undefined && used.has(`s${mate}`))) continue;
        if (has(ref) && !not.includes(refRoom(f, ref))) return ref;
      }
      return null;
    },
    link(kind) {
      for (const l of f.keep?.links ?? []) {
        if (l.kind !== kind) continue;
        const a = endRef(l.from), b = endRef(l.to.feature !== undefined ? { feature: l.to.feature } : l.to);
        if (!a || !b || used.has(refKey(a)) || used.has(refKey(b)) || !has(a) || !has(b) || refRoom(f, a) === refRoom(f, b)) continue;
        const door = l.to.feature !== undefined && l.to.secret !== undefined && !used.has(`s${l.to.secret}`) ? l.to.secret : undefined;
        return { a, b, ...(door !== undefined ? { door } : {}) };
      }
      return null;
    },
    name(ref) {
      if ('feature' in ref) return featureName(f, ref.feature);
      if ('npc' in ref) return f.npcs[ref.npc]?.name ?? 'someone';
      if ('room' in ref) return f.rooms?.[ref.room]?.name ?? 'a room';
      return f.keep?.secrets[ref.secret]?.name ?? 'a hidden room';
    },
    // (Long names lose their tail, "the crypt of the Founders" -> "the crypt", so a line still fits its bubble.)
    where(ref) { const k = refRoom(f, ref), n = f.rooms?.[k]?.name ?? 'the keep'; return n.length > 18 ? n.replace(/ of .*/, '') : n; },
    take(...refs) {
      for (const x of refs) {
        used.add(refKey(x));
        const mate = 'secret' in x ? f.keep?.secrets[x.secret]?.pass : undefined;   // (a passage's two doors are one secret)
        if (mate !== undefined) used.add(`s${mate}`);
      }
    },
  };
  return fn;
}

type Template = (q: Finder, c: Pick<KeepCtx, 'title' | 'ruler' | 'castle'>, r: () => number) => Mystery | null;
const rooms1 = (q: Finder, ...refs: Ref[]) => refs.map(x => refRoom(q.f, x));

const TEMPLATES: Record<string, { styles?: CastleStyle[]; make: Template }> = {
  key: { make: (q) => {
    // A locked door everyone can see, and its key somewhere else (the builder's pair), or a locked thing.
    const L = q.link('key');
    if (L && 'secret' in L.b) {
      q.take(L.a, L.b);
      const door = q.name(L.b);
      return { kind: 'key', title: 'The Rusted Key', gossip: `There is a door off ${q.where(L.b)} nobody has opened in years. The key went missing. On purpose, some say.`, won: 'The rusted key found its lock at last.',
        steps: [
          { ref: L.a, line: `Wedged behind ${q.name(L.a)}: a small rusted key. Its tag is worn down to one word: “${shortRoom(q.where(L.b))}”.`, fx: 'key', sound: 'coin' },
          { ref: L.b, line: `The rusted key turns, stiff, then sweet. Click. The door swings in on ${door}.`, early: 'A stout door, locked tight, and no key in sight. Someone in this keep must have it.', fx: 'key', sound: 'chest' },
        ], gain: { xpMin: 3 } };
    }
    const a = q.feat(['bookcase', 'cask', 'statue', 'trophy', 'weaponrack', 'loom', 'well', 'kennel', 'clock', 'globe', 'chessboard']) ?? q.room(['kitchen', 'solar', 'barracks', 'stables', 'library', 'bedchamber', 'guestrooms', 'servantshall', 'laundry', 'pantry']);
    if (!a) return null;
    const b = q.feat(['strongbox', 'trapdoor', 'sarcophagus', 'treasurepile'], rooms1(q, a)) ?? q.room(['crypt', 'dungeon', 'vault', 'winecellar', 'tower', 'chapel', 'armory', 'gallery'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    const lock = 'feature' in b ? cap(q.name(b)) : 'An iron-bound hatch in the floor';
    return { kind: 'key', title: 'The Rusted Key', gossip: `They say a key went missing years ago. Something in ${q.where(b)} has been locked ever since.`, won: 'The rusted key found its lock at last.',
      steps: [
        { ref: a, line: `Wedged behind ${'feature' in a ? q.name(a) : 'a loose board'}: a small rusted key. Its tag is worn down to one word: “${shortRoom(q.where(b))}”.`, fx: 'key', sound: 'coin' },
        { ref: b, line: 'The rusted key turns, stiff, then sweet. Click. Inside: something wrapped in oilcloth.', early: `${lock}, locked tight, and no key in sight. Someone in this keep must have it.`, fx: 'key', sound: 'chest' },
      ], gain: { item: true } };
  } },
  lever: { make: (q) => {
    const L = q.link('lever');
    const a = L?.a ?? q.feat(['lever']) ?? q.room(['dungeon', 'tower', 'gallery', 'library', 'armory', 'barracks', 'winecellar', 'clocktower']);
    if (!a) return null;
    const s = L?.b ?? q.secret(rooms1(q, a));
    if (!s || !('secret' in s)) return null;
    q.take(a, s);
    const what = 'feature' in a ? 'the lever' : 'a torch bracket that is no torch bracket';
    return { kind: 'lever', title: 'The Wall That Moved', gossip: `Old masons say there is a wall in ${q.where(s)} that is really a door. And a handle for it, somewhere far from it.`, won: 'A lever in one room, a door in another.',
      steps: [
        { ref: a, line: `{hero} pulls ${what}. Deep in the walls, stone grinds on stone... near ${q.where(s)}.`, fx: 'shake', sound: 'thunk', opens: s.secret },
        { ref: s, line: `Where the wall was, a doorway: ${q.name(s)}! Dust still hangs in the air.`, early: 'The wall here sounds hollow, but nothing gives. A catch, somewhere else in the keep?', fx: 'dust', sound: 'region' },
      ], gain: { gold: 0.3 } };
  } },
  ghost: { make: (q, _c, r) => {
    // The builder's haunting ends at a hidden door the ghost walks through; otherwise at a grave.
    const L = q.link('ghost');
    const a = L?.a ?? q.room(['hall', 'gallery', 'ballroom', 'solar', 'bedchamber', 'portraitgallery', 'musicroom', 'guestrooms', 'library']);
    if (!a) return null;
    const b = q.room(['tower', 'chapel', 'gallery', 'garden', 'kitchen', 'nursery', 'servantshall', 'solar', 'library', 'barracks', 'musicroom', 'guestrooms'], [...rooms1(q, a), ...(L ? rooms1(q, L.b) : [])]);
    if (!b) return null;
    const z = L?.b ?? q.feat(['sarcophagus'], rooms1(q, a, b)) ?? q.room(['crypt', 'tomb', 'shrine', 'oubliette', 'dungeon'], rooms1(q, a, b));
    if (!z) return null;
    q.take(a, b, z);
    const who = GHOSTS[r() % GHOSTS.length];
    if ('secret' in z) {
      return { kind: 'ghost', title: cap(who), gossip: `Have you seen ${who}? Walks ${q.where(a)} when the candles burn low. Looking for a door, they say.`, won: `${cap(who)} found the way home.`,
        steps: [
          { ref: a, line: `A pale figure crosses the room without a sound, and walks into the wall. It was pointing toward ${q.where(b)}.`, fx: 'ghost', sound: 'frost' },
          { ref: b, line: `There, again! ${cap(who)} waits by the far door, looks back once, and drifts off toward ${q.where(z)}.`, fx: 'ghost', sound: 'frost' },
          { ref: z, line: `${cap(who)} walks straight into the wall here. {hero} lays a hand on the cold stone, and it swings: ${q.name(z)}.`, early: 'Cold, just here. Colder than stone should be. Something passes this way.', fx: 'ghost', sound: 'region' },
        ], gain: { rest: 20, rep: 2 } };
    }
    return { kind: 'ghost', title: cap(who), gossip: `Have you seen ${who}? Walks ${q.where(a)} when the candles burn low. Looking for something, they say.`, won: `${cap(who)} is at rest.`,
      steps: [
        { ref: a, line: `A pale figure crosses the room without a sound, and walks into the wall. It was pointing toward ${q.where(b)}.`, fx: 'ghost', sound: 'frost' },
        { ref: b, line: `There, again! ${cap(who)} waits by the far door, looks back once, and drifts off toward ${q.where(z)}.`, fx: 'ghost', sound: 'frost' },
        { ref: z, line: 'A name on the stone, half worn away. {hero} reads it aloud. A sigh, a warm draught, and the whole keep feels lighter.', fx: 'glow', sound: 'heal' },
      ], gain: { rest: 20, rep: 2 } };
  } },
  painting: { make: (q, c) => {
    const L = q.link('painting');
    const a = L?.a ?? q.feat(['portrait']) ?? q.room(['gallery', 'portraitgallery', 'hall', 'solar']);
    if (!a) return null;
    const b = L?.b ?? q.feat(['bookcase'], rooms1(q, a)) ?? q.room(['library', 'scriptorium', 'solar', 'maproom'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    if (L?.door !== undefined) {
      // The bookcase stands by a hidden door: the book is its catch.
      const door: Ref = { secret: L.door };
      q.take(door);
      return { kind: 'painting', title: "The Painter's Clue", gossip: `One of the old portraits was painted with a secret in it. The old ${c.title.toLowerCase()} holds a book nobody has ever found.`, won: 'The book in the painting was a door handle.',
        steps: [
          { ref: a, line: `One portrait hangs askew. In it the old ${c.title.toLowerCase()} holds a book: red spine, gold moon. On the spine, tiny: “${shortRoom(q.where(b))}”.`, fx: 'eyes', sound: 'blip' },
          { ref: b, line: `Red spine, gold moon. The book tilts, something clicks, and the wall beside the shelf swings in: ${q.name(door)}!`, early: 'So many books. Hundreds. Which one would anybody hide a secret in?', fx: 'dust', sound: 'region', opens: L.door },
        ], gain: { xpMin: 4, rumour: true } };
    }
    return { kind: 'painting', title: "The Painter's Clue", gossip: `One of the old portraits was painted with a secret in it. The old ${c.title.toLowerCase()} holds a book nobody has ever found.`, won: 'The book in the painting was real.',
      steps: [
        { ref: a, line: `One portrait hangs askew. In it the old ${c.title.toLowerCase()} holds a book: red spine, gold moon. On the spine, tiny: “${shortRoom(q.where(b))}”.`, fx: 'eyes', sound: 'blip' },
        { ref: b, line: 'Red spine, gold moon. The book tilts, something clicks, and a thin drawer slides out of the shelf. An old map!', early: 'So many books. Hundreds. Which one would anybody hide a secret in?', fx: 'dust', sound: 'region' },
      ], gain: { xpMin: 4, rumour: true } };
  } },
  riddle: { make: (q, _c, r) => {
    const L = q.link('riddle');
    const a = L?.a ?? q.who(['jester'], []) ?? q.who(['minstrel', 'page', 'steward'], ['steward', 'knight', 'lookout']);
    if (!a) return null;
    const b = L?.b ?? q.feat(['bookcase'], rooms1(q, a)) ?? q.room(['library', 'scriptorium', 'solar'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    const [ask, answer] = RIDDLES[r() % RIDDLES.length];
    const n = q.name(a);
    const found = 'feature' in b && featureKey(q.f.features![b.feature].kind) !== 'bookcase'
      ? `Scratched small on ${q.name(b)}, by someone stuck here long ago: the answer. ${cap(answer)}. Of course it is.`
      : `A book of riddles lies open at the very page. The answer, in faded ink: ${answer}. Of course it is.`;
    return { kind: 'riddle', title: `${n}'s Riddle`, gossip: `${n} has a riddle nobody in the castle can answer. Offers a purse for it, too.`, won: `“${cap(answer)}!”`,
      steps: [
        { ref: a, line: `${n}: “Riddle me this! ${ask} An answer, and I pay.”`, sound: 'blip' },
        { ref: b, line: found, fx: 'dust', sound: 'xp' },
        { ref: a, line: `${n}: “${cap(answer)}! Ha! You looked it up. Everyone looks it up. A bargain is a bargain.”`, early: `${n}: “Well? ${ask} No? Try ${q.where(b)}.”`, fx: 'coin', sound: 'coin' },
      ], gain: { gold: 0.3, rep: 1 } };
  } },
  tip: { make: (q) => {
    const L = q.link('tip');
    const a = L?.a ?? q.who(['prisoner'], ['prisoner']);
    if (!a) return null;
    const b = L?.b ?? q.room(['vault', 'winecellar', 'kitchen', 'chapel', 'pantry', 'armory', 'stables', 'garden', 'treasury'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    const n = q.name(a);
    if ('secret' in b) {
      // The prisoner knows where the key to a locked door hangs.
      return { kind: 'tip', title: "The Prisoner's Tip", gossip: `${n} keeps hinting about the locked door off ${q.where(b)}. Wants a kind word put in, I expect.`, won: 'The prisoner told the truth.',
        steps: [
          { ref: a, line: `${n}: “Psst. The locked door off ${q.where(b)}? Its key hangs behind the third torch. You never heard it from me.”`, sound: 'blip' },
          { ref: b, line: `Behind the third torch, a key on a nail. It turns. ${cap(q.name(b))}, and chalked inside the door: “told you”.`, early: 'A stout door, locked tight. Somebody in this keep knows where its key is.', fx: 'key', sound: 'chest' },
        ], gain: { gold: 0.3 } };
    }
    if ('feature' in b) {
      return { kind: 'tip', title: "The Prisoner's Tip", gossip: `${n} keeps hinting at something hidden in ${q.where(b)}. Wants a kind word put in, I expect.`, won: 'The prisoner told the truth.',
        steps: [
          { ref: a, line: `${n}: “Psst. Feel under ${q.name(b)}, in ${q.where(b)}. You never heard it from me.”`, sound: 'blip' },
          { ref: b, line: 'Just where the prisoner said: a purse wrapped in oilcloth, and a note: “told you”.', fx: 'coin', sound: 'chest' },
        ], gain: { gold: 0.35 } };
    }
    return { kind: 'tip', title: "The Prisoner's Tip", gossip: `${n} keeps hinting at something hidden in ${q.where(b)}. Wants a kind word put in, I expect.`, won: 'The prisoner told the truth.',
      steps: [
        { ref: a, line: `${n}: “Psst. Third flagstone from the door, in ${q.where(b)}. You never heard it from me.”`, sound: 'blip' },
        { ref: b, line: 'Third flagstone from the door... it lifts. Underneath, a purse wrapped in oilcloth, and a note: “told you”.', fx: 'coin', sound: 'chest' },
      ], gain: { gold: 0.35 } };
  } },
  stars: { make: (q) => {
    const a = q.feat(['telescope']) ?? q.room(['observatory', 'tower', 'rampart', 'wizardstower']);
    if (!a) return null;
    const b = q.feat(['orrery', 'globe', 'maptable', 'sundial'], rooms1(q, a)) ?? q.room(['maproom', 'warroom', 'library', 'scriptorium', 'solar'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    return { kind: 'stars', title: 'The Eighth Star', gossip: `The stargazers argue about an extra star. It is on no chart but one, and that chart is somewhere in ${q.where(b)}.`, won: 'The eighth star was a place all along.',
      steps: [
        { ref: a, line: 'High up, seven stars in a crooked line... and an eighth that should not be there. {hero} sketches it on a cuff.', fx: 'stars', sound: 'chime' },
        { ref: b, line: 'The sketch fits an old chart here, star for star. The eighth is not a star: it marks a place on the ground.', fx: 'glow', sound: 'region' },
      ], gain: { rumour: true, xpMin: 3 } };
  } },
  recipe: { make: (q, c) => {
    const a = q.who(['cook'], ['cook']);
    if (!a) return null;
    const b = q.room(['garden', 'greenhouse', 'hedgemaze', 'pantry', 'winecellar', 'courtyard', 'icegarden', 'moonpool'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    const n = q.name(a);
    return { kind: 'recipe', title: 'The Lost Sprig', gossip: `${n} is in a state. The ${c.title.toLowerCase()}'s favourite dish, and not a leaf of moonmint in the kitchen.`, won: 'Supper is saved.',
      steps: [
        { ref: a, line: `${n}: “The ${c.title.toLowerCase()}'s favourite dish wants moonmint, and the pot-boy lost my last sprig. If you see any about...”`, sound: 'blip' },
        { ref: b, line: 'Growing in a crack by the wall, small and silver, smelling of rain: moonmint. {hero} picks a sprig.', fx: 'glow', sound: 'xp' },
        { ref: a, line: `${n}: “Moonmint! Bless you. Sit. All of you. Nobody leaves my kitchen hungry.”`, early: `${n}: “Moonmint. Small, silver, smells like rain. Try ${q.where(b)}.”`, fx: 'heart', sound: 'heal' },
      ], gain: { heal: true, rest: 15, rep: 1 } };
  } },
  beast: { make: (q) => {
    const a = q.feat(['cage', 'kennel', 'falconperch']) ?? q.room(['menagerie', 'aviary', 'stables']);
    if (!a) return null;
    const b = q.room(['kitchen', 'pantry', 'garden', 'hall', 'servantshall', 'laundry', 'courtyard'], rooms1(q, a));
    if (!b) return null;
    const z = q.room(['winecellar', 'crypt', 'dungeon', 'library', 'cistern', 'barracks', 'gallery', 'tower'], rooms1(q, a, b));
    if (!z) return null;
    q.take(a, b, z);
    return { kind: 'beast', title: 'The Empty Cage', gossip: `Something got out of its cage last night. The cooks found claw marks in ${q.where(b)} this morning.`, won: 'Back in its cage, and sulking.',
      steps: [
        { ref: a, line: `One cage stands open, its bars bent outward. Claw marks lead off across the floor, toward ${q.where(b)}.`, fx: 'bang', sound: 'thunk' },
        { ref: b, line: `Something has been at the stores. A trail of crumbs, and a tuft of fur caught on the door to ${q.where(z)}.`, fx: 'dust', sound: 'blip' },
        { ref: z, line: 'Two eyes in the dark, and a growl. Cornered, it comes out fighting!', fx: 'bang', sound: 'hit', fight: 1 },
      ], gain: { gold: 0.3 } };
  } },
  // ---- one per style -------------------------------------------------------------------------------
  founder: { styles: ['stone'], make: (q) => {
    const a = q.feat(['statue']) ?? q.room(['gallery', 'courtyard', 'hall', 'trophyhall']);
    if (!a) return null;
    const b = q.feat(['anvil'], rooms1(q, a)) ?? q.room(['kitchen', 'forge', 'armory', 'pantry'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    return { kind: 'founder', title: "The Founder's Sword", gossip: 'The founder’s statue has held an empty scabbard for three hundred years. The sword is still in the castle. Everyone says so.', won: 'The founder has a sword again.',
      steps: [
        { ref: a, line: 'A stone founder grips an empty scabbard. Cut in the plinth: “My sword sleeps where the bread is baked.”', fx: 'eyes', sound: 'blip' },
        { ref: b, line: 'Up the chimney, on a hook black with soot: a sword older than the keep. {hero} lifts it down.', fx: 'spark', sound: 'clang' },
        { ref: a, line: 'The old sword slides home. Stone fingers close on the hilt, and below, a drawer grinds open in the plinth.', early: 'The scabbard is still empty. “Where the bread is baked”, it says.', fx: 'shake', sound: 'chest' },
      ], gain: { item: true } };
  } },
  frozen: { styles: ['ice'], make: (q) => {
    const a = q.feat(['icestatue']) ?? q.room(['icegarden', 'crypt', 'gallery', 'garden', 'courtyard']);
    if (!a) return null;
    const b = q.feat(['anvil'], rooms1(q, a)) ?? q.room(['kitchen', 'forge', 'armory', 'bathhouse', 'laboratory'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    return { kind: 'frozen', title: 'The Frozen Knight', gossip: 'There is a knight in the ice here, older than the walls. He is holding something. No fire in this castle has ever got it out of him.', won: 'The ice let go at last.',
      steps: [
        { ref: a, line: 'A knight, frozen mid-step in clear ice. His hand is closed on something. The ice is far too thick to break cold.', fx: 'frost', sound: 'frost' },
        { ref: b, line: '{hero} fills a pan with live coals from the fire. Carefully, now. Do not run.', fx: 'flame', sound: 'sizzle' },
        { ref: a, line: 'The ice sweats, cracks, and falls away. Only armour, empty... and in the gauntlet, a keepsake, still cold.', early: 'The ice does not give. Heat, then. A forge, a kitchen fire?', fx: 'puff', sound: 'chest' },
      ], gain: { item: true } };
  } },
  pool: { styles: ['elven'], make: (q) => {
    const a = q.feat(['moonpool', 'fountain', 'mirror']) ?? q.room(['moonpool', 'garden', 'greenhouse', 'courtyard']);
    if (!a) return null;
    const s = q.secret(rooms1(q, a)) ?? q.room(['library', 'chapel', 'gallery', 'tower', 'solar'], rooms1(q, a));
    if (!s) return null;
    q.take(a, s);
    const sec = 'secret' in s;
    return { kind: 'pool', title: 'The Door in the Water', gossip: `Look into the still water here at the right moment and you see the castle as it was built. With one more door than it has now.`, won: 'The water remembered the way.',
      steps: [
        { ref: a, line: `The water shows the keep upside down. In the reflection a door stands open in ${q.where(s)} that is a blank wall up here.`, fx: 'shimmer', sound: 'chime', ...(sec ? { opens: (s as { secret: number }).secret } : {}) },
        { ref: s, line: sec ? `Just where the water showed it: the stones have parted. ${cap(q.name(s))}, and a silver leaf on the sill.` : 'Just where the water showed it: a seam in the wall, a hollow behind, and in it a silver leaf.',
          early: 'A blank wall. And yet the draught comes from somewhere.', fx: 'glow', sound: 'region' },
      ], gain: { rest: 20, rumour: true } };
  } },
  shadow: { styles: ['sand'], make: (q) => {
    const a = q.feat(['sundial', 'statue', 'fountain']) ?? q.room(['suncourt', 'courtyard', 'garden']);
    if (!a) return null;
    const b = q.room(['gallery', 'chapel', 'stables', 'library', 'tower', 'winecellar', 'kitchen', 'barracks'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    return { kind: 'shadow', title: 'The Second Shadow', gossip: 'Watch the shadows in the yard at noon. One belongs to nothing. It has pointed the same way since the first stone.', won: 'The second shadow can rest.',
      steps: [
        { ref: a, line: `Two shadows where there should be one. The first tells the hour. The second points, always, at ${q.where(b)}.`, fx: 'glow', sound: 'blip' },
        { ref: b, line: 'Where the second shadow falls, one tile is set the wrong way round. Under it: old coins, scoured bright by sand.', fx: 'coin', sound: 'chest' },
      ], gain: { gold: 0.35 } };
  } },
  circle: { styles: ['dark'], make: (q) => {
    const a = q.feat(['summoningcircle', 'crystal', 'sarcophagus']) ?? q.room(['summoningcircle', 'crypt', 'dungeon', 'laboratory']);
    if (!a) return null;
    const b = q.feat(['bookcase'], rooms1(q, a)) ?? q.room(['library', 'scriptorium', 'chapel', 'tower', 'wizardstower'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    return { kind: 'circle', title: 'The Unfinished Circle', gossip: `A circle is chalked on the floor of ${q.where(a)}, one sign short. The last sign is kept somewhere else. On purpose.`, won: 'Whatever it was, it has gone home.',
      steps: [
        { ref: a, line: `A ring of chalk signs, one missing. A note beside it: “Do NOT finish this. The last sign is kept in ${q.where(b)}.”`, fx: 'flame', sound: 'frost' },
        { ref: b, line: 'The last sign, inked on a scrap inside a locked psalter. {hero} copies it down. Probably fine.', fx: 'dust', sound: 'blip' },
        { ref: a, line: 'The last sign goes down. The candles burn blue. Something small and furious climbs out of the floor!', early: 'One sign short. Best left that way? ...No. We want to know.', fx: 'bang', sound: 'zap', fight: 2 },
      ], gain: { xpMin: 5, gold: 0.3 } };
  } },
  tide: { styles: ['sea'], make: (q) => {
    const a = q.feat(['cask', 'well', 'trapdoor']) ?? q.room(['winecellar', 'pantry', 'kitchen', 'smugglersdock']);
    if (!a) return null;
    const b = q.room(['smugglersdock', 'cistern', 'wellroom', 'dungeon', 'crypt', 'bathhouse'], rooms1(q, a));
    if (!b) return null;
    q.take(a, b);
    return { kind: 'tide', title: "The Smugglers' Tide", gossip: 'At low tide something knocks under the cellars. The old smugglers left in a hurry, they say. Left something, too.', won: 'The smugglers’ last cargo, landed.',
      steps: [
        { ref: a, line: `One of these sounds wrong. Not wine: a tarred rope runs out of it, down through the floor, toward ${q.where(b)}.`, fx: 'splash', sound: 'thunk' },
        { ref: b, line: 'The rope ends at a ring in the wall. Haul! A sea-chest comes dripping up out of the dark water.', fx: 'splash', sound: 'chest' },
      ], gain: { item: true, gold: 0.3 } };
  } },
};
/** "the library of Ashford" -> "library" (what fits on a key tag). */
function shortRoom(name: string) { return name.replace(/^the /i, '').replace(/ of .*/, ''); }
/** Every mystery template (tests). */
export const MYSTERY_KINDS = Object.keys(TEMPLATES);

/**
 * This castle's mysteries: 2-4 (as many as its rooms and features have places for), a pure function of the
 * castle and its layout. Its own style's mystery comes first (three castles in four), the rest by seed, so two
 * castles of one style still differ. No two mysteries share a place.
 */
export function castleMysteries(f: Floor, c: Pick<KeepCtx, 'seed' | 'id' | 'title' | 'ruler' | 'castle' | 'style'>): Mystery[] {
  if (!f.keep) return [];
  let k = 0;
  const base = ihash(c.seed ^ 0x3a57e, hashId(c.id), 23);
  const r = () => ihash(base, k++, 0x71) >>> 0;
  const q = finder(f, r);
  const want = 2 + r() % 3;
  const own = Object.keys(TEMPLATES).filter(t => TEMPLATES[t].styles?.includes(c.style));
  const rest = Object.keys(TEMPLATES).filter(t => !TEMPLATES[t].styles);
  for (let i = rest.length - 1; i > 0; i--) { const j = r() % (i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  // A locked door with its key hidden somewhere (the builder's pair) is a mystery worth having: it goes early.
  if (f.keep.links?.some(l => l.kind === 'key') && r() % 3) { rest.splice(rest.indexOf('key'), 1); rest.unshift('key'); }
  const order = r() % 4 ? [...own, ...rest] : [...rest, ...own];
  const out: Mystery[] = [];
  for (const t of order) {
    if (out.length >= want) break;
    const m = TEMPLATES[t].make(q, c, r);
    if (!m) continue;
    const doors = new Set<number>();
    for (const st of m.steps) for (const d of [st.opens, 'secret' in st.ref ? st.ref.secret : undefined]) {
      if (d === undefined) continue;
      doors.add(d);
      const mate = f.keep.secrets[d]?.pass;
      if (mate !== undefined) doors.add(mate);
    }
    if (doors.size) m.doors = [...doors];
    out.push(m);
  }
  return out;
}

/** Steps done per mystery (TownRec.my), read safely. */
export const stepsDone = (my: readonly number[] | undefined, k: number) => Math.max(0, Math.floor(my?.[k] ?? 0)) || 0;
export const solved = (ms: readonly Mystery[], my: readonly number[] | undefined, k: number) => stepsDone(my, k) >= (ms[k]?.steps.length ?? 0);
/** How many of the castle's mysteries are solved. */
export const solvedCount = (ms: readonly Mystery[], my: readonly number[] | undefined) => ms.filter((_, k) => solved(ms, my, k)).length;
/** Secret doors a mystery opens: plain searching never finds these. */
const LOCKS = [
  '{hero} tries the door. Locked. Then tries the ledge above it. A key, under a century of dust.',
  'Locked. {hero} knocks. Nothing. Leans on it, and the old lock gives up with a sigh.',
  'A locked door, and a ring of keys on a nail right beside it. Seventeen keys. The sixteenth turns.',
  'Locked, but the hinges are on this side. {hero} has the pins out before anyone can say it is rude.',
  'The door is locked. The steward’s spare key is in the flowerpot. It is always the flowerpot.',
];
/**
 * A locked door that is no mystery's (a door everyone can see, keep.secrets `lock`): the party gets it open
 * one way or another, once. Hidden doors are found by world.ts's own search; a mystery's doors only by its steps.
 */
function lockEvent(c: KeepCtx, f: Floor, ms: readonly Mystery[], st: KeepState, stop: Stop): KeepEvent | null {
  const k = stop.secret ?? -1, sec = f.keep?.secrets[k];
  if (!sec?.lock || (st.cx ?? 0) & (1 << k) || mysterySecrets(ms).has(k)) return null;
  const h = ihash(c.seed ^ 0x10c4, hashId(c.id), k);
  const line = `${fill(pick(LOCKS, h), { hero: pick(c.heroes.length ? c.heroes : ['Someone'], h >>> 4) })} Beyond: ${sec.name}.`;
  return { line, at: null, dur: 3, fx: 'key', fxAt: sec.door, sound: 'chest', note: `Unlocked: ${sec.name}`, opens: k };
}
export function mysterySecrets(ms: readonly Mystery[]): Set<number> {
  const out = new Set<number>();
  for (const m of ms) {
    for (const d of m.doors ?? []) out.add(d);
    for (const s of m.steps) { if (s.opens !== undefined) out.add(s.opens); if ('secret' in s.ref) out.add(s.ref.secret); }
  }
  return out;
}
/** The step of a mystery waiting at this stop: its turn ('advance'), or too early ('early', when it has a hint). */
export function mysteryAt(ms: readonly Mystery[], my: readonly number[] | undefined, stop: Stop): { k: number; j: number; turn: 'advance' | 'early' } | null {
  let early: { k: number; j: number; turn: 'early' } | null = null;
  for (let k = 0; k < ms.length; k++) {
    const done = stepsDone(my, k), steps = ms[k].steps;
    if (done >= steps.length) continue;
    if (refStop(steps[done].ref, stop)) return { k, j: done, turn: 'advance' };
    for (let j = done + 1; j < steps.length && !early; j++) if (steps[j].early && refStop(steps[j].ref, stop)) early = { k, j, turn: 'early' };
  }
  return early;
}
/** The next step's stop refs of every open mystery (the tour makes sure the party gets there). */
export function nextSteps(ms: readonly Mystery[], my: readonly number[] | undefined): { k: number; ref: Ref; after?: Ref }[] {
  const out: { k: number; ref: Ref; after?: Ref }[] = [];
  ms.forEach((m, k) => { const d = stepsDone(my, k); if (d < m.steps.length) out.push({ k, ref: m.steps[d].ref, ...(m.steps[d + 1] ? { after: m.steps[d + 1].ref } : {}) }); });
  return out;
}

/** The mystery part of a stop: the step played (and the reward when that solves it), or the hint. */
export function mysteryEvent(c: KeepCtx, f: Floor, ms: readonly Mystery[], my: readonly number[] | undefined, stop: Stop, n = 0): KeepEvent | null {
  const hit = mysteryAt(ms, my, stop);
  if (!hit) return null;
  const m = ms[hit.k], st = m.steps[hit.j];
  const h = ihash(c.seed ^ 0x51e9, hashId(c.id) + hit.k * 7 + hit.j, c.day + n);
  const v = { hero: pick(c.heroes.length ? c.heroes : ['Someone'], h >>> 5) };
  const at = 'npc' in st.ref ? f.npcs[st.ref.npc]?.at ?? null : 'feature' in st.ref ? f.features?.[st.ref.feature]?.at ?? null : null;
  const fxAt = at ?? stop.at;
  if (hit.turn === 'early') return { line: fill(st.early!, v), at, dur: 2.8, note: `A mystery: ${m.title}` };
  const last = hit.j === m.steps.length - 1;
  const ev: KeepEvent = {
    line: fill(st.line, v), at, dur: st.fight ? 2 : 3.6, fxAt,
    ...(st.fx ? { fx: st.fx } : {}), ...(st.sound ? { sound: st.sound } : {}),
    note: last ? `Solved: ${m.title}` : hit.j === 0 ? `A mystery: ${m.title}` : `${m.title}: the trail goes on`,
    mystery: { k: hit.k, step: hit.j + 1, solved: last, title: m.title, won: m.won, ...(st.opens !== undefined ? { opens: st.opens } : {}) },
    ...(last ? { gain: m.gain } : {}),
    ...(st.fight ? { fight: { foes: st.fight, at: stop.at, note: `${m.title}!` } } : {}),
  };
  if (st.fx === 'ghost') {
    // The ghost drifts from the party's side of the room to its far wall.
    const rm = f.rooms?.[stop.room ?? roomAt(f, stop.at)];
    if (rm) { ev.fxAt = { x: rm.x + 1, y: stop.at.y }; ev.fxTo = { x: rm.x + rm.w - 1, y: Math.max(rm.y, stop.at.y - 2) }; }
  }
  return ev;
}

// ---- the stop as a whole ---------------------------------------------------------------------------

/** What the save says about this castle, as the events need it. */
export interface KeepState {
  /** Mystery steps done (TownRec.my). */
  my?: readonly number[];
  /** Has this feature's first-time result been paid? */
  seen: (feature: number) => boolean;
  /** Rooms the party had not been shown into when this visit began. */
  fresh: (room: number) => boolean;
  /** Secret and locked doors open already (TownRec.cx). */
  cx?: number;
  /** The party has had its fight for this visit: features spring no more of them. */
  calm?: boolean;
}
/**
 * What plays at a stop of the tour: a mystery step if one waits there, else the feature's or the room's own
 * event. null: nothing of ours (the caller's ordinary talk, chest, tower... goes ahead).
 */
export function stopEvent(c: KeepCtx, f: Floor, ms: readonly Mystery[], st: KeepState, stop: Stop, n = 0): KeepEvent | null {
  if (stop.kind !== 'feature' && stop.kind !== 'area' && stop.kind !== 'talk' && stop.kind !== 'secret') return null;
  const mev = mysteryEvent(c, f, ms, st.my, stop, n);
  if (mev) return stop.kind === 'feature' && stop.feature !== undefined && !st.seen(stop.feature) && mev.mystery ? { ...mev, feature: stop.feature } : mev;
  if (stop.kind === 'secret') return lockEvent(c, f, ms, st, stop);
  if (stop.kind === 'feature' && stop.feature !== undefined) return featureEvent(c, f, stop.feature, st.seen(stop.feature), n, st.calm);
  if (stop.kind === 'area' && stop.room !== undefined) return roomEvent(c, f, stop.room, st.fresh(stop.room), n) ?? wander(c, f, stop.room, n);
  return null;
}

/** A known room on a quiet visit: now and then (one in nine) the keep does something by itself. */
function wander(c: KeepCtx, f: Floor, room: number, n: number): KeepEvent | null {
  const rm = f.rooms?.[room];
  if (!rm) return null;
  const h = ihash(c.seed ^ 0x90a7, hashId(c.id) ^ (room * 977), c.day * 16 + n);
  if (h % 9) return null;
  const key = roomKey(rm.kind);
  const odd: [string, FxKind, string][] = key === 'crypt' || key === 'tomb' || key === 'dungeon' || key === 'oubliette'
    ? [['A candle gutters, and for a breath there is a fifth shadow on the wall.', 'ghost', 'frost']]
    : key === 'hall' || key === 'gallery' || key === 'ballroom' || key === 'portraitgallery'
      ? [['A pale shape crosses the far end of the room and is gone through the wall.', 'ghost', 'frost'], ['Every candle leans the same way at once. No window is open.', 'flame', 'frost']]
      : key === 'kitchen' || key === 'pantry' || key === 'winecellar'
        ? [['A ham swings on its hook. Nobody is near it. A mouse looks innocent.', 'shake', 'blip']]
        : [['A door closes, softly, somewhere behind us. We left it open.', 'dust', 'thunk'], ['The castle cat stalks past with something in its mouth. Best not to ask.', 'heart', 'blip']];
  const [line, fx, sound] = pick(odd, h >>> 5);
  return { line, at: null, dur: 2.4, fx, sound, fxAt: { x: rm.x + 1, y: rm.y + (rm.h >> 1) }, fxTo: { x: rm.x + rm.w - 1, y: rm.y + (rm.h >> 1) }, surprise: true };
}

// ---- talk -----------------------------------------------------------------------------------------

/** New castle people, by role (norm()ed). {c} the castle, {r} the ruler's title, {n} the ruler's name. */
const ROLE_LINES: Record<string, string[]> = {
  jester: ['Why did the knight cross the moat? To get to the other tide! ...I’ll go.', 'I juggle five things. Three if anyone is watching.', 'The {r} laughs at all my jokes. It is the law.', 'A fool sees everything. Nobody watches what they say round a fool.', 'Bells on my hat so the castle hears me coming. It does not help the castle.'],
  cook: ['Taste this! No? More salt, then.', 'Forty for supper, sixty if the knights are hungry. They are always hungry.', 'Out of my kitchen! ...After you try the stew.', 'The secret is butter. The other secret is more butter.', 'Pie for heroes. It is the rule here.'],
  maid: ['Every candle in this castle, I light myself.', 'Don’t mind me, just dusting. Forever.', 'A draught in the old wing means a hidden door. My gran said so and she would know.', 'I have found three secret rooms with this broom. Only told about two.', 'Boots! On my clean floor! ...Oh, go on.'],
  steward: ['If you are lost, follow the carpet. It always leads to the throne.', 'Two hundred rooms, and I know which candle is short in each.', 'The {r} likes things just so. I am the one who knows what "so" is.', 'Dinner is at dusk. The fight over the seating starts at noon.', 'Touch nothing in the gallery. It is older than my family.'],
  astronomer: ['Do not breathe on the lens. Or near it. Or think damply.', 'There is a new star. Or a smudge. Thirty years and I still check for smudges first.', 'The heavens turn like a great clock. Somebody should oil it.', 'Come back on a clear night. I will show you a moon with rings.', 'I have named a comet after the {r}. It is late, and nobody can say where it has been.'],
  courtwizard: ['Magic is mostly reading. And a little setting fire to things.', 'Do not touch the staff. It bites. I mean that exactly.', 'I turned the steward into a newt once. He got better. He holds a grudge.', 'The {r} asks for rain, sun and gold. I can do the rain.', 'This tower has more floors inside than outside. Do not ask where the extra ones go.'],
  alchemist: ['Lead into gold? No. Gold into smoke? Twice this week.', 'If it turns blue, run. If it turns red, run faster.', 'Stand back. Further. A little further. There.', 'I am one ingredient from greatness. I have been for nine years.', 'That smell? Progress.'],
  jailer: ['Nobody escapes on my watch. Well. Hardly anybody.', 'The keys? Safe. Somewhere. Very safe.', 'Most of them are only in for stealing pies.', 'I play dice with the prisoners. I am down two months’ pay.', 'Quiet down there! Oh. Visitors. Carry on.'],
  prisoner: ['I only borrowed the goose! Borrowed!', 'Psst. The old stones in this keep hide doors. Look close.', 'Tell the cook I am sorry about the pies.', 'Got any lockpicks? No? Worth asking.', 'Three more days. Then I am going straight. Straight to the pantry.'],
  squire: ['I polished forty breastplates today. I can see my face in all of them. It looks tired.', 'One day I will be a knight. Today I carry the buckets.', 'Sir says I hold a sword like a ladle. I am very good with a ladle.', 'Is that a real monster dent in your shield? Can I touch it?', 'I am not allowed in the crypt. I do not want to be allowed in the crypt.'],
  page: ['Message for the {r}! Urgent! ...Which way is the throne room again?', 'I run this whole castle top to bottom twelve times a day. Ask me anything.', 'I know a shortcut through the kitchens. It costs one bun.', 'The steward says walk. The message says run.', 'I saw the ghost once. It asked me the way too.'],
  falconer: ['This is Talon. She hunts better than any knight.', 'Hold out your arm. Slowly. Good.', 'The birds see the whole land from up there.', 'A falcon’s trust is earned, not given.', 'She brought back a ring last week. No finger in it. I asked.'],
  gardener: ['Roses are easy. Courtiers are hard.', 'Mind the beds! I only just planted those.', 'There is a plant in the far corner I never planted. It is doing very well.', 'The spring under the keep feeds everything here.', 'Even castles need something growing.'],
  minstrel: ['A song for the heroes! It has forty verses. Thirty-eight are about me.', 'I know a ballad about this castle. The ghost comes in at the third verse.', 'One coin, one song. Two coins, I stop.', 'They say you fought a troll. Does anything rhyme with troll? Bowl. Stroll. I can work with that.', 'Hum a few bars and I will pretend I know it.'],
  chaplain: ['Rest a while. Even heroes may sit.', 'The candles are for the founders. Light one if you like.', 'I bless swords on the first day of the month. Ploughs on the second. Ploughs do more good.', 'The crypt is quiet. Mostly. I say a word at the door each night, to be sure.', 'Peace on your road, travellers.'],
  nurse: ['Shh. I have only just got the little one down.', 'Heroes, is it? Wipe your feet, heroes.', 'That child will rule this castle one day. Today it rules me.', 'A spoon of honey and a story. Works on princes. Works on knights.', 'Not one more step with that sword out. Thank you.'],
  prince: ['Are those real swords? Can I hold one? Nobody lets me hold one.', 'When I am {r} there will be pudding every day. By law.', 'I am supposed to be at my lessons. You have not seen me.', 'I know where the secret passage is. I am not telling. ...It is behind the tapestry.', 'Take me with you! No? Bring me back a monster tooth, then.'],
  princess: ['I am going to be a knight. Mother says queen. I say both.', 'I have mapped every room of this castle. There are four they do not know about.', 'Are those real swords? Mine is wooden. For now.', 'The jester is funnier when he does not mean to be.', 'Bring me a story from the road. A true one, with teeth.'],
  ghost: ['...you can hear me? Then listen. Listen...', 'Cold. So cold, and so long.', 'Have you seen my ring? I had it a moment ago. A hundred years ago.', 'You can see me? Hardly anyone looks.', 'The wall was a door, once.'],
  guest: ['We came for a week. That was in the spring.', 'The {r} keeps a fine table. I intend to keep sitting at it.', 'My own castle is much bigger. It is also much colder.', 'Have you met the jester? I am told one gets used to him.', 'Travellers! Do tell me the roads are safe. I should hate to have to leave.'],
  spy: ['I am a wool merchant. I know a great deal about wool. Ask me nothing about wool.', 'Lovely castle. So many doors. So few of them locked.', 'Me? Listening? I was resting my ear on the keyhole.', 'You did not see me. Here is a coin for not seeing me.', 'The walls have ears. Some of them are mine.'],
  // The bigger keeps' households (castle-gen.ts Who).
  throneguard: ['Eyes front. I have not blinked since breakfast.', 'Approach the throne slowly. I am told I look alarming when surprised.', 'Nobody passes. Except you. And the cat.'],
  gateguard: ['Twelve hours on the gate. I know every rivet by name.', 'State your business. ...I am joking. Everyone knows your business.', 'Portcullis up at dawn, down at dusk. Do not be under it at dusk.'],
  knight: ['A knight’s day: polish, drill, polish, feast. I do not complain about the feast.', 'Hold your shield higher. No, higher. There.', 'I rode in three tourneys this year. Won one. The horse won the other two.'],
  captain: ['Forty on the walls, ten on the gate, two asleep. I know which two.', 'A quiet watch is a good watch. I distrust it completely.', 'If you see a guard without a helmet, tell me. Do not tell the guard.'],
  general: ['Every war is won at the map table. Then lost again at supper.', 'Three roads, two bridges, one pass. Hold those and you hold the realm.', 'I move pins. Far away, young people get muddy. I never forget that.'],
  lookout: ['Wind from the west. Rain by dusk. My knee is never wrong.', 'Saw you coming an hour off. You walk like people with heavy purses.', 'From up here the kingdom looks peaceful. It is the distance.'],
  herald: ['Hear ye! ...Sorry. Habit. Good day.', 'I announce forty names a night and have never once got the Baroness right.', 'A trumpet is only a loud way of saying “look over there”.'],
  treasurer: ['Every coin in, I count. Every coin out, I weep a little.', 'The crown’s chests are full. Kindly leave them that way.', 'Gold does not grow. It only moves about. I watch it move.'],
  merchant: ['By appointment to the crown. The appointment was hard to get.', 'Silk from the coast, spice from the sands, gossip from everywhere.', 'For you, a fair price. For the Baroness, a slightly fairer one.'],
  librarian: ['Shh. ...No, really. The books are sleeping.', 'Nine thousand volumes. Somebody returned one late in my grandfather’s day. We still speak of it.', 'If a book hums, put it back. Gently.'],
  scribe: ['Three copies of everything. The ink costs more than I do.', 'I wrote out the laws of the realm last winter. There is a slip of the pen in the ninth. Tell no one.', 'My hand cramps at the thought of another treaty.'],
  cartographer: ['Every map is a guess with good manners.', 'I left one corner blank on purpose. Maps should be honest.', 'You have been out there? Sit. Tell me where the roads really go.'],
  armorer: ['Good plate should fit like a second skin. A very heavy second skin.', 'Bring it back dented, by all means. Bring it back.', 'Every blade here has a name. That one is called Wednesday.'],
  blacksmith: ['Good steel wants patience. And a great deal of hitting.', 'Leave the dents in. Dents are stories.', 'Hot work, honest work. Mind the sparks.'],
  dancer: ['One, two, three, turn. The trick is to look as though it is easy.', 'I have danced for three courts. This one claps on the wrong beat.', 'Mind my toes, heroes. They are my living.'],
  lady: ['The court is a dance, my dears. Only the steps are whispered.', 'Such sturdy boots. How refreshing.', 'I hear everything in this castle. I repeat only the amusing parts.'],
  scullion: ['Pots. Pots. More pots. Then, for a change, pans.', 'Cook says I will make a fine cook one day. One far-off day.', 'I know where the pies cool. I will not say for less than a copper.'],
  laundress: ['Mud I can shift. Dragon soot, now, that is a week’s work.', 'Every sheet in the castle, every week. I dream in white.', 'Turn out your pockets before the wash, heroes. I keep what I find.'],
  bathkeeper: ['Hot water is the whole of civilisation. The rest is decoration.', 'Boots off. Swords off. Dignity, optional.', 'I heat forty kettles a day and have never once had the first bath.'],
  cellarer: ['Left side, wine. Right side, better wine. The back is not your concern.', 'A cellar should be cool, dark and counted. Twice.', 'One barrel down here sounds hollow. I do not go near that one.'],
  stablehand: ['Mind the grey. She bites people she likes.', 'Up before the horses, abed after them. They live better than I do.', 'Your boots say you walk everywhere. The horses and I pity you.'],
  kennelmaster: ['Every hound here would die for me. Or for a biscuit. Mostly the biscuit.', 'That old one by the fire has hunted with three rulers.', 'Let them sniff your hand. Good. Now you are family.'],
  beastkeeper: ['Do not feed anything. Do not let anything feed on you.', 'The bear is harmless. The peacock is the one to watch.', 'They were a gift from a far kingdom. I think it was meant as an insult.'],
  hermit: ['I came to this cell for silence. Then they built a castle round it.', 'Forty years of quiet thought. My conclusion: soup is good.', 'Sit a moment. Nobody is chasing you in here.'],
  bellringer: ['Six bells for dawn, nine for supper, all of them for dragons.', 'What? Speak up. It is the bells.', 'Pull, let go, duck. It is harder than it sounds.'],
  clockkeeper: ['One hundred and forty wheels, and one that does nothing at all. I dare not take it out.', 'The clock is four minutes fast. The castle has agreed to hurry.', 'I wind it at dawn. If I ever sleep in, time stops. I assume.'],
  lampkeeper: ['Nine hundred steps a night to keep one flame alive. The ships never thank me.', 'A light is a promise. I have never broken it.', 'Fog tonight. I can smell it coming.'],
  acolyte: ['I am only allowed to light the small candles.', 'The Master says patience. The Master says it a great deal.', 'Do not read the book on the stand. I read one line. I can still hear it.'],
  sunpriest: ['The sun sees every deed. It is very busy, and still it sees.', 'Stand in the light a moment. There. Better?', 'We greet the dawn with singing. The dawn has never yet complained.'],
  moonsinger: ['The moon has a hundred names. I am up to forty.', 'Hush. The pool is listening.', 'We sing the moon up and we sing her down. She would manage alone, but it is polite.'],
  spicer: ['Saffron, weight for weight, is dearer than gold. Do not sneeze.', 'One pinch of that and you will see through time. Or only cough.', 'I can tell where you have walked by the dust on you. Smell it, rather.'],
  icecarver: ['Ice wants to be a swan. Stone has to be persuaded.', 'My best work melted in the spring of the warm year. I think of it often.', 'Do not lean on the dragon. It took me a month.'],
  smuggler: ['Me? A fisherman. These are fish. Do not look in the barrels.', 'The tide comes in, the tide goes out. So does the brandy.', 'The crown gets its share. The crown does not ask of what.'],
  smith: ['Good steel wants patience. And a great deal of hitting.', 'Leave the dents in. Dents are stories.'],
  guard: ['All quiet. I like quiet.', 'Halt! ...Oh, it is you. Unhalt.', 'Twelve hours on the wall. My feet have opinions.'],
};
const ROLE_ALIAS: Record<string, string> = { wizard: 'courtwizard', mage: 'courtwizard', stargazer: 'astronomer', bard: 'minstrel', priest: 'chaplain', noble: 'guest', servant: 'maid', scullion: 'maid', butler: 'steward', cellarer: 'steward', stablehand: 'squire', knight: 'guard', captain: 'guard', fool: 'jester', royal: 'prince' };
/** More for the people castle-gen.ts already has (added to its LINES). */
const SAY_MORE: Record<Say, string[]> = {
  gate: ['Mind the murder holes. They are only for show. Mostly.', 'Welcome back to {c}. The {r} is in.', 'Swords stay sheathed inside. The cook’s rule, not mine.', 'First time? Follow the carpet. Second time? You know.'],
  cook: ['Forty for supper, sixty if the knights are hungry. They are always hungry.', 'The secret is butter. The other secret is more butter.', 'Who took my good ladle? Was it the jester? It is always the jester.'],
  captain: ['A castle is only as strong as its sleepiest sentry.', 'We have not been besieged in forty years. I keep the oil hot anyway.', 'You four would make fair guards. Poor at standing still, though.'],
  stable: ['The grey one will not go past the crypt door. Sensible horse.', 'A horse knows a good rider. Yours would have opinions.', 'Mind the pony. Small, but he has a plan.'],
  jailer: ['I play dice with the prisoners. I am down two months’ pay.', 'Cell four is empty. Always has been. Still hear snoring from it.'],
  prisoner: ['Three more days. Then I am going straight. Straight to the pantry.', 'The jailer cheats at dice. I should know. I taught him.'],
  steward: ['Two hundred rooms, and I know which candle is short in each.', 'Dinner is at dusk. The fight over the seating starts at noon.', 'One portrait in this keep is hung crooked. I straighten it nightly. By morning, crooked.'],
  gardener: ['There is a plant in the far corner I never planted. It is doing very well.', 'The bees here are loyal to the crown. I asked.'],
  lookout: ['Saw your dust an hour before you reached the gate.', 'Smoke to the north this morning. Probably a cook-fire. Probably.', 'On a clear day you can see a tower out there that is on no map.'],
  maid: ['I have found three secret rooms with this broom. Only told about two.', 'The east stair has one step too many, going down. Count them.', 'Boots! On my clean floor! ...Oh, go on.'],
  knight: ['I have fought beside the {r}. Good in a scrap. Terrible at cards.', 'Show me your guard. Hm. It will do.', 'The armour in the hall moves at night. I do not care what the steward says.'],
  scribe: ['Somebody has been borrowing from the petty chest. In pies’ worth.', 'I can account for every coin since the founding. Except one. It haunts me.'],
  falconer: ['She brought back a ring last week. No finger in it. I asked.', 'The young one will not come down from the weathercock. Pride.'],
};
/** What the court says about its ruler, by the ruler's nature. */
const ABOUT_RULER: Record<Personality, string[]> = {
  stern: ['The {r} has not smiled since the harvest. That was a good harvest, too.', 'Stand straight when {n} looks at you. Everyone does. Even the dogs.', 'Hard, the {r}, but fair. Mostly fair. Fairly hard.', '{n} inspects the guard at dawn, the kitchens at noon and the cellars at dusk. Nobody has ever been ready.', 'The {r} forgave a poacher last winter. We still talk about it.'],
  jovial: ['The {r} tells the same joke at every feast. We laugh every time. It is rather good.', 'Three feasts this week. The {r} says it is good for the realm.', 'If {n} offers you pie, take the pie. It is an order, kindly meant.', '{n} knows every servant by name, and every servant’s dog.', 'The {r} lost the crown in the soup once. Wore the ladle till it turned up.'],
  scholarly: ['The {r} has read every book in the library. Twice. Corrected a few.', 'Ask {n} one question about old maps and you will be here till supper.', 'The {r} is writing a history of the castle. It is up to the second brick.', '{n} pays the pages a copper for every word the {r} does not know. Nobody has been paid yet.', 'The {r} reads at table. The soup goes cold. The soup has stopped minding.'],
  warlike: ['The {r} spars with the knights at dawn. The knights have asked for a later dawn.', 'Do not arm-wrestle {n}. The table has only just been mended.', 'The {r} sleeps in armour. Says the bed is too soft for thinking.', '{n} keeps a map of every battle on the wall. There is not much wall left.', 'The {r} calls a quiet year “a long wait”.'],
  anxious: ['The {r} has the locks counted every night. Then counted again.', 'If {n} asks whether you were followed, say no. Firmly.', 'Three tasters at the high table now. The third tastes the tasters’ food.', '{n} had the drawbridge raised for a cloud last week. It was an odd cloud, in fairness.', 'The {r} asks after your health. Twice. Then asks who told you to say that.'],
  dreamy: ['The {r} was on the roof all night again, talking to the stars.', '{n} dreamt of you lot, you know. Described your boots exactly.', 'The {r} says the castle hums at dusk. Stand still at dusk. It does.', '{n} gave a whole speech to the wrong hall last month. It was a lovely speech. The chairs were moved.', 'The {r} paints the same hill every morning. It is never the same hill.'],
};
/** What the court says of its own walls, by style. */
const ABOUT_KEEP: Record<CastleStyle, string[]> = {
  stone: ['Good grey stone, quarried from the hill we stand on.', 'These walls have stood four sieges. They barely noticed the last one.', 'The mortar is mixed with ox blood, they say. I say it is just good mortar.', 'Every mason left a mark on one stone. Find a fish, a key and a crooked star and you have found three of them.', 'Cold in winter, cold in summer. That is how you know a proper castle.'],
  sand: ['By noon the stones are too hot to lean on. By night they keep you warm.', 'Sand gets into everything. The soup. The crown. The clock.', 'The old builders cut channels so the wind cools the halls. Listen: it sings.', 'The cisterns under us hold a year of water. We count the days anyway.', 'At dusk the whole keep turns the colour of honey. Worth the heat.'],
  ice: ['Mind the stairs. They are stone. The shine on them is not.', 'We burn a forest a winter and the walls never drip.', 'The windows are ice, cut thin. Nobody knows who taught the first masons that.', 'Three hearths to a hall, and you still see your breath at breakfast.', 'In deep winter the walls ring like glass if you tap them. Do not tap them.'],
  elven: ['The pillars were grown, not built. Look: bark, under the white.', 'Leaves fall indoors here in autumn. Nobody sweeps them. It is thought rude.', 'The keep is older than its trees, and its trees are older than the kingdom.', 'There are no nails in these halls. The wood agreed to stay.', 'At night the lamps here are only jars of fireflies. They are paid in honey.'],
  dark: ['Black stone. It drinks the torchlight. You get used to it.', 'Nobody remembers who built this keep. The cellars go down further than we have cared to look.', 'The gargoyles face inward. I have never liked that.', 'The candles burn a little green in the old wing. The steward says damp. The steward was not smiling.', 'You count the doors on a corridor going out. Count them again coming back.'],
  sea: ['Salt on every sill. You can hear the tide in the cellars.', 'When the fog comes in, we ring the bell so the ships know the rocks from the walls.', 'White stone, washed twice a day by spray. Saves on scrubbing.', 'The lowest stair is under water at high tide. The fish use it.', 'Gulls nest in the east tower. We call it theirs now. It is easier.'],
};

/** Everything `courtLine` may draw on. */
export interface TalkCtx extends KeepCtx {
  /** The castle's open mysteries' whispers (Mystery.gossip), for the odd hint. */
  gossip?: readonly string[];
}
/**
 * What a castle person says: mostly their own trade's lines (castle-gen's and the ones here), now and then
 * a word about the ruler, the walls, or a mystery still open. `own`: castle-gen's lines for npc.say.
 */
export function courtLine(npc: Pick<Npc, 'role' | 'say' | 'name' | 'who'>, c: TalkCtx, h: number, own: readonly string[] = []): string | null {
  // Who they are in the household (castle-plan.ts) comes first; otherwise their old role.
  const who = norm(npc.who), role = ROLE_LINES[who] || ROLE_ALIAS[who] ? who : norm(npc.role), key = ROLE_LINES[role] ? role : ROLE_ALIAS[role] ?? '';
  // A plain guard or villager with a trade (`say`) speaks of the trade; anyone else by who they are, too.
  const byRole = key && !(npc.say && !npc.who && (role === 'guard' || role === 'villager')) ? ROLE_LINES[key] : [];
  const mine = [...own, ...(npc.say ? SAY_MORE[npc.say] ?? [] : []), ...byRole];
  if (!mine.length) return null;
  const roll = (h >>> 3) % 20;
  let pool: readonly string[] = mine;
  // Ghosts, prisoners and spies keep to their own business; the rest gossip now and then.
  if (role !== 'ghost' && role !== 'prisoner' && role !== 'spy' && npc.say !== 'prisoner') {
    if (c.gossip?.length && roll < 3) pool = c.gossip;
    else if (roll < 6) pool = ABOUT_RULER[c.personality] ?? mine;
    else if (roll < 8) pool = ABOUT_KEEP[c.style] ?? mine;
  }
  return fill(pool[(h >>> 9) % pool.length], { c: c.castle.replace(/^The /, ''), r: c.title, n: c.ruler });
}
/** Roles with lines of their own here (tests; the contract). */
export const ROLE_KINDS = Object.keys(ROLE_LINES);

/** The gate guard's word as the party walks in, and as it leaves (what is still to see). */
export function gateGreeting(c: KeepCtx, first: boolean, h: number): string {
  const l = first
    ? ['Welcome to {c}. The {r} will see you. Follow the carpet.', 'Travellers for the {r}! Open up! ...It is open. Go on in.', 'First time in {c}? Mind your heads, mind your manners, mind the cat.']
    : ['Back again? {c} is glad of it.', 'The {r} said you might call. Go on through.', 'You know the way by now. Mind the wet floor in the gallery.'];
  return fill(l[(h >>> 0) % l.length], { c: c.castle.replace(/^The /, ''), r: c.title });
}
export function gateFarewell(c: KeepCtx, left: { rooms: number; mysteries: number }, h: number): string {
  const l = left.rooms > 0
    ? [`Off already? You have not seen the half of it. ${left.rooms} room${left.rooms === 1 ? '' : 's'} yet, by my count.`, `Safe roads. Come back: there are ${left.rooms} doors you never opened.`]
    : left.mysteries > 0
      ? ['Safe roads. And if you work out what goes bump in this keep, tell the rest of us.', `You have seen every room. Not every secret, mind. ${left.mysteries} left, they say.`]
      : ['You know these halls better than I do now. Safe roads.', 'Nothing in {c} is hidden from you lot any more. Come back for the pie.'];
  return fill(l[(h >>> 0) % l.length], { c: c.castle.replace(/^The /, ''), r: c.title });
}
/**
 * What a guest says when the party sits down at the banquet, the end of every visit: a word on what the visit was
 * (a mystery solved, a trail picked up, a lot of new rooms), or else table talk by the ruler's nature.
 */
const FEAST: Record<Personality, string[]> = {
  stern: ['Eat. The {r} holds that a full guest makes no trouble.', 'Plain food, and plenty of it. That is this table all over.'],
  jovial: ['Sit, sit! The {r} has ordered a fourth course. Nobody knows why. Nobody is arguing.', 'Try the pie. No, the other pie. Then the first pie again.'],
  scholarly: ['The {r} had each dish labelled in three languages. The soup is cold, but we know what it is.', 'There is a lecture between courses. Eat slowly and you may miss it.'],
  warlike: ['The {r} carves the roast with a real sword. Mind your elbows.', 'Eat like you march at dawn. Here, somebody always does.'],
  anxious: ['Everything has been tasted twice. It is quite safe. Probably. Do sit.', 'The {r} counts the knives after supper. Use a spoon if you want to leave early.'],
  dreamy: ['The {r} chose tonight’s dishes by their colours. It is a very blue supper.', 'Somebody is playing a harp in the rafters. Nobody has asked how they got up there.'],
};
export function banquetLine(c: KeepCtx, tally: { rooms: number; steps: number; solved: number }, h: number): string {
  const l = tally.solved > 0 ? ['A toast to our guests! One old riddle of this house is laid to rest today, I hear.', 'So it is solved! Sit, eat, and tell it all again from the start.']
    : tally.steps > 0 ? ['You have the look of people on a trail. Eat first. A mystery keeps; a roast does not.', 'I hear you have been poking into old corners. Good. Somebody should. More gravy?']
      : tally.rooms >= 4 ? [`${tally.rooms} new rooms in one visit? Sit down before you wear out the floors.`, 'You have walked half the keep today. The other half will wait till after the pudding.']
        : FEAST[c.personality] ?? FEAST.stern;
  return fill(l[(h >>> 0) % l.length], { c: c.castle.replace(/^The /, ''), r: c.title, n: c.ruler });
}

// ---- the court that moves ----------------------------------------------------------------------------

/** Castle folk who walk about (town-life.ts stepFolk moves them): `look` says how they are drawn. */
export interface CourtFolk extends Folk { look?: 'servant' | 'maid' | 'patrol' | 'page'; carry?: 'tray' | 'broom' | 'torch' | 'scroll' | 'linen' }

/**
 * Who is about at this hour (0-23): servants between the kitchens and the hall, a maid on her rounds, a patrol
 * in the yard (two by night, with torches), a page running messages, the castle cat (and a hound by day).
 * Each walks short legs between open cells of its rooms, so nobody ever needs a long path.
 */
export function courtFolk(f: Floor, c: Pick<KeepCtx, 'seed' | 'id'>, hour: number): CourtFolk[] {
  if (!f.keep || !f.rooms?.length) return [];
  let k = 0;
  const base = ihash(c.seed ^ 0xc0f7, hashId(c.id), 31);
  const r = () => ihash(base, k++, 0x35) >>> 0;
  const taken = new Set<number>([...f.npcs.map(n => n.at.y * f.w + n.at.x), ...f.stops.map(s => s.at.y * f.w + s.at.x)]);
  const d = distances(f, f.start);   // (nobody starts in a hidden room or a walled corner)
  const open = (x: number, y: number) => x > 0 && y > 0 && x < f.w - 1 && y < f.h - 1 && !SOLID[f.tiles[y * f.w + x]] && f.tiles[y * f.w + x] !== T.Up && !taken.has(y * f.w + x) && d[y * f.w + x] >= 0;
  /** An open cell in a room (seeded), kept clear of people and of where the party stands. */
  const cellIn = (room: number): Cell | null => {
    const rm = f.rooms![room];
    if (!rm) return null;
    for (let a = 0; a < 40; a++) {
      const x = rm.x + r() % rm.w, y = rm.y + r() % rm.h;
      if (open(x, y)) return { x, y };
    }
    return null;
  };
  const roomsOf = (...kinds: string[]) => f.rooms!.map((_, i) => i).filter(i => !f.rooms![i].hidden && kinds.includes(roomKey(f.rooms![i].kind)));
  const night = hour >= 21 || hour < 5;
  const out: CourtFolk[] = [];
  const add = (kind: Folk['kind'], haunts: (Cell | null)[], pace: number, extra: Partial<CourtFolk> = {}) => {
    const hs = haunts.filter((x): x is Cell => !!x);
    if (!hs.length) return;
    out.push({ kind, x: hs[0].x, y: hs[0].y, cell: { ...hs[0] }, path: [], wait: (r() % 30) / 10, pace, dir: r() % 2 ? 1 : -1, hue: r() % 6, r: r() | 1, home: hs[0], haunts: hs, k: 0, emote: null, emoteT: 0, ...extra });
  };
  /** Legs short enough for stepFolk's path search: a walk across a big room goes by way of its middle. */
  const legs = (room: number, n: number) => Array.from({ length: n }, () => cellIn(room));
  const hall = roomsOf('hall')[0], kitchen = roomsOf('kitchen')[0], yard = roomsOf('courtyard')[0];
  // Servants: kitchen and hall are neighbours in every keep, so tray-carriers go between them.
  if (hall !== undefined) {
    const n = night ? 1 : 2;
    for (let i = 0; i < n; i++) add('stroller', [kitchen !== undefined ? cellIn(kitchen) : cellIn(hall), cellIn(hall), cellIn(hall)], 1.9, { look: 'servant', carry: 'tray' });
  }
  // A maid on her rounds in the private rooms.
  const priv = roomsOf('solar', 'bedchamber', 'guestrooms', 'gallery', 'portraitgallery', 'laundry', 'servantshall', 'library');
  if (priv.length && !night) { const room = priv[r() % priv.length]; add('stroller', legs(room, 3), 1.4, { look: 'maid', carry: r() % 2 ? 'broom' : 'linen' }); }
  // The patrol: round the yard (the gate, the walls), two by night.
  if (yard !== undefined) for (let i = 0; i < (night ? 2 : 1); i++) add('stroller', legs(yard, 4), 1.3, { look: 'patrol', ...(night ? { carry: 'torch' as const } : {}) });
  // A page with a message, in the gallery or the hall (by day).
  const run = roomsOf('gallery', 'hall', 'throne', 'warroom', 'maproom');
  if (run.length && !night) { const room = run[r() % run.length]; add('kid', legs(room, 3), 2.8, { look: 'page', carry: 'scroll' }); }
  // The castle cat (kitchens, library, wherever it likes) and a hound in the yard.
  const catRooms = roomsOf('kitchen', 'library', 'pantry', 'scriptorium', 'winecellar', 'solar', 'hall');
  if (catRooms.length) add('cat', legs(catRooms[r() % catRooms.length], 2), 1.6);
  if (night && catRooms.length > 1) add('cat', legs(catRooms[r() % catRooms.length], 2), 1.6);
  const dogRooms = roomsOf('stables', 'courtyard', 'barracks');
  if (dogRooms.length && !night) add('dog', legs(dogRooms[r() % dogRooms.length], 2), 3);
  return out;
}

// ---- the visit -----------------------------------------------------------------------------------------

/** One visit's castle life (world.ts keeps it on `life.keep`; nothing here is saved). */
export interface KeepVisit {
  ctx: KeepCtx;
  mysteries: Mystery[];
  /** Rooms not explored when the party walked in (their first-time remarks play this visit). */
  fresh: Set<number>;
  /** Effects playing on the map; events played so far (varies the picks); the farewell said. */
  fx: KeepFx[]; n: number; bye: boolean;
  /** What this visit did, for the last word at the gate. */
  tally: { rooms: number; events: number; steps: number; solved: number; fights: number };
}
export function keepVisit(ctx: KeepCtx, f: Floor, fresh: Iterable<number>): KeepVisit {
  return { ctx, mysteries: castleMysteries(f, ctx), fresh: new Set(fresh), fx: [], n: 0, bye: false, tally: { rooms: 0, events: 0, steps: 0, solved: 0, fights: 0 } };
}
/** Age the effects; drop the finished ones. */
export function stepFx(v: KeepVisit, dt: number) {
  for (const x of v.fx) x.t += dt;
  if (v.fx.some(x => x.t >= x.dur)) v.fx = v.fx.filter(x => x.t < x.dur);
}
const FX_SECS: Partial<Record<FxKind, number>> = { ghost: 3.2, stars: 2.6, notes: 2.4, eyes: 2.4, flap: 2, zzz: 2.4, ring: 1.6 };
export function addFx(v: KeepVisit, kind: FxKind, at: Cell, to?: Cell) {
  if (v.fx.length > 6) v.fx.shift();
  v.fx.push({ kind, at, ...(to ? { to } : {}), t: 0, dur: FX_SECS[kind] ?? 1.8 });
}

// ---- the save ------------------------------------------------------------------------------------------

/** Repair the castle-life fields of a record from any save: `my` (mystery steps), `fw` (features seen), `ra` (rooms the party was shown into). */
export function cleanKeepRec(r: { my?: unknown; fw?: unknown; ra?: unknown }) {
  const nums = (v: unknown, max: number, top: number) => Array.isArray(v) && v.length <= max && v.every(x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= top) ? v.map(x => Math.floor(x as number)) : undefined;
  if (r.my !== undefined) { const v = nums(r.my, 8, 9); if (v) r.my = v; else delete r.my; }
  if (r.fw !== undefined) { const v = nums(r.fw, 16, 0x3fffffff); if (v) r.fw = v; else delete r.fw; }
  if (r.ra !== undefined) { const v = nums(r.ra, 8, 0x3fffffff); if (v) r.ra = v; else delete r.ra; }
}
/**
 * Room k toured? (Its arrival played: the party came to its `area` stop.) Not the same as explored: a spot is
 * found by walking past it, so a room on the way to another is "explored" with nobody having stopped in it.
 */
export const roomSeen = (r: { ra?: number[] }, k: number) => k >= 0 && ((r.ra?.[Math.floor(k / 30)] ?? 0) & (1 << (k % 30))) !== 0;
export function markRoom(r: { ra?: number[] }, k: number) {
  if (k < 0 || k >= 240) return;
  const w = r.ra ??= [], j = Math.floor(k / 30);
  while (w.length <= j) w.push(0);
  w[j] |= 1 << (k % 30);
}
/** Feature i seen? (30 bits a word, like explore.ts spots.) */
export const featureSeen = (r: { fw?: number[] }, i: number) => i >= 0 && ((r.fw?.[Math.floor(i / 30)] ?? 0) & (1 << (i % 30))) !== 0;
export function markFeature(r: { fw?: number[] }, i: number) {
  if (i < 0 || i >= 480) return;
  const w = r.fw ??= [], k = Math.floor(i / 30);
  while (w.length <= k) w.push(0);
  w[k] |= 1 << (i % 30);
}
/** Note a mystery step done. Returns false when it was already (so a reward is never paid twice). */
export function markStep(r: { my?: number[] }, k: number, step: number): boolean {
  if (k < 0 || k >= 8) return false;
  const my = r.my ??= [];
  while (my.length <= k) my.push(0);
  if (my[k] >= step) return false;
  my[k] = step;
  return true;
}
