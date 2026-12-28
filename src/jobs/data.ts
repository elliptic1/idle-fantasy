// Job table for Idle Fantasy (docs/jobs-design.md). Pure data: no imports with side effects, so
// economy.ts, art.ts and the tests can all read it without import cycles.
//
// The array index is the save value (hero.job). Indices 0-3 keep their 1.0 meaning
// (Warrior, Knight, Rogue -> Thief, Arcanist -> Black Mage); never reorder, only append.
import type { GearType } from '../sprite-forge.js';
import type { Element, Spell } from '../content';

export type AbilityKind =
  | 'strike' | 'magic' | 'heal' | 'healAll' | 'raise' | 'protect' | 'haste' | 'slow' | 'song'
  | 'steal' | 'flee' | 'cover' | 'jump' | 'summon' | 'drain' | 'sacrifice' | 'chakra' | 'lore'
  | 'terrain' | 'dance';

/**
 * Where an ability comes from ("not everybody has everything", docs §13). Spell schools are
 * white, black, time, summon, blue and geo; weapon skills, ki, songs, dances and the Dark Knight's
 * dark sword are NOT spells.
 */
export type School = 'weapon' | 'ki' | 'song' | 'dance' | 'dark' | 'white' | 'black' | 'time' | 'summon' | 'blue' | 'geo';
export const SPELL_SCHOOLS: readonly School[] = ['white', 'black', 'time', 'summon', 'blue', 'geo'];

export interface Ability {
  id: string;
  name: string;
  kind: AbilityKind;
  school: School;
  /** Milestone tier inside its job (1–8 for base abilities, 1/3/5 for original class-change abilities, 9–12 for late ones). */
  tier: number;
  /** Hero level that teaches it (from JOB_TIER_LEVEL or the class-change ladder). */
  lv: number;
  /** Damage multiplier, heal fraction or buff strength (kind-specific; see battle.ts). */
  power: number;
  element?: Element;
  hits?: number;
  /** Cooldown in this hero's turns. */
  cd: number;
  /**
   * A variety spell (Todd 2026-12-25: "more spells so that we don't see the same one over and over"): the AI never
   * picks it; battle.ts casts it IN PLACE of a spell that hits at least as hard, so fights look different and
   * are no easier. Its power must not exceed a same-job spell learned by then, or it is never seen.
   */
  alt?: boolean;
  desc: string;
}

/** AI rules are ability kinds, tried in order; 'attack' (plain hit / hero-level skill) is implicit last. */
export type AiRule = AbilityKind;

export type Anim = 'slash' | 'thrust' | 'stab' | 'bolt' | 'flurry' | 'smash' | 'shoot' | 'jump' | 'strum' | 'spin' | 'iai';
export type BodyKind = 'heavy' | 'light' | 'robe' | 'gi';
export type HeadKind = 'hood' | 'hat' | 'horned' | 'plume' | 'dragon' | 'bandana' | 'feather' | 'straw' | 'turban' | 'mask' | 'circlet' | 'wide' | 'crown' | 'hair' | 'santa';

export interface JobLook {
  main: string; accent: string; hair: string; trim: string;
  body: BodyKind; head: HeadKind;
  cape?: boolean; scarf?: boolean; pauldrons?: boolean; sash?: boolean;
  /** Drawn in hand instead of the weapon row's icon (the gear row keeps its own type). */
  prop?: 'bow' | 'harp';
}

export interface Unlock {
  /** A hero has reached this hero level while holding each listed job. */
  jobs?: [JobId, number][];
  renown?: number;
  /** Quest flag ('quest:<name>'); satisfied by the flag OR by renown >= questOrRenown. */
  quest?: string;
  questTitle?: string;
  questOrRenown?: number;
  /** Star Shards, spent automatically once everything else is met. */
  shards?: number;
}

export interface Job {
  id: JobId;
  name: string;
  role: string;
  /** UI / effect colour (also the 1.0 colour for 0-3). */
  color: string;
  /** Gear family: weapon row type, armor row type, armor class (damage taken). */
  weapon: GearType;
  armor: GearType;
  armorClass: 'heavy' | 'light' | 'robe';
  /** Economy perk category: 0 battle gold, 1 party speed, 2 loot, 3 XP, -1 none. */
  perkKind: -1 | 0 | 1 | 2 | 3;
  perk: string;
  /** Attack base and growth per hero level; speed, HP and magic multipliers. */
  atk: [number, number];
  spd: number; hp: number; mag: number;
  anim: Anim;
  look: JobLook;
  abilities: Ability[];
  ai: AiRule[];
  /** Heal threshold (HP fraction) for heal/healAll rules. */
  healAt?: number;
  /** Berserker: ignores rules other than strike/drain and hits harder. */
  berserk?: boolean;
  /** Hero-level skills (1.0 "spells") for jobs 4+; 0-3 use content.ts SPELLS. */
  strikes?: Spell[];
  starting?: boolean;
  unlock?: Unlock;
  /** Grown-up (class change) form: name and extra abilities, available once a hero is promoted. */
  adv: { name: string; abilities: Ability[] };
  /** Spell schools allowed before / after the class change, and the highest spell tier (1-3). */
  magic: { base: School[]; adv: School[]; maxTier: 1 | 2 | 3 };
}

export const JOB_IDS = [
  'warrior', 'knight', 'thief', 'blackmage', 'whitemage', 'monk', 'redmage', 'paladin', 'ranger', 'dragoon',
  'summoner', 'bard', 'ninja', 'samurai', 'darkknight', 'timemage', 'bluemage', 'geomancer', 'dancer',
  'berserker', 'sage',
] as const;
export type JobId = typeof JOB_IDS[number];

const PERKS = ['+20% battle gold', 'Party attacks 10% faster', 'Finds more chests and loot', '+15% experience'] as const;
const STRIKE_LEVELS = [3, 9, 18, 32, 55];
const STRIKE_POWER = [1.8, 2.2, 2.8, 3.6, 4.8];
function strikes(list: [string, Element][]): Spell[] {
  return list.map(([name, element], k) => ({ name, element, level: STRIKE_LEVELS[k], power: STRIKE_POWER[k] }));
}
const DEFAULT_SCHOOL: Partial<Record<AbilityKind, School>> = {
  heal: 'white', healAll: 'white', raise: 'white', haste: 'time', slow: 'time', summon: 'summon', lore: 'blue',
  terrain: 'geo', song: 'song', dance: 'dance', chakra: 'ki', sacrifice: 'dark',
};
/**
 * Job milestones (Todd, 2026-12-10: "Just keep level up and the job happens at certain levels"):
 * there are no job levels any more. A job's abilities come at fixed HERO levels, about every 5-10
 * levels in the early game. Base tiers 1/2/4/6/8 -> Lv 1/5/10/20/30; class-change abilities (the class
 * change itself needs every hero at Lv 25) start at Lv 25/35, with a third at Lv 45 for some jobs.
 * Late class-change abilities extend every ladder to Lv 70.
 */
export const JOB_TIER_LEVEL: Readonly<Record<number, number>> = { 1: 1, 2: 5, 3: 8, 4: 10, 5: 15, 6: 20, 7: 25, 8: 30 };
/** Class-change ability levels by how many the grown-up form has. */
export const ADV_LEVELS: Readonly<Record<number, readonly number[]>> = { 1: [25], 2: [25, 35], 3: [25, 35, 45] };
const a = (id: string, name: string, kind: AbilityKind, tier: number, power: number, cd: number, desc: string, extra: Partial<Ability> = {}): Ability =>
  ({ id, name, kind, tier, lv: JOB_TIER_LEVEL[tier], power, cd, desc, school: kind === 'magic' ? (extra.element === 'holy' ? 'white' : 'black') : DEFAULT_SCHOOL[kind] ?? 'weapon', ...extra });

type Def = Omit<Job, 'id' | 'perk' | 'adv' | 'magic'>;
const DEFS: Record<JobId, Def> = {
  warrior: {
    name: 'Warrior', role: 'Front-line damage', color: '#e0604a', weapon: 'sword', armor: 'armor', armorClass: 'heavy',
    perkKind: 0, atk: [6, 2.4], spd: 1, hp: 1.25, mag: 0.6, anim: 'slash', starting: true,
    look: { main: '#e0604a', accent: '#a01830', hair: '#a8401c', trim: '#e8b848', body: 'heavy', head: 'hair', cape: true, pauldrons: true },
    abilities: [
      a('power_slash', 'Power Slash', 'strike', 1, 1.6, 3, 'A heavy two-handed cut.'),
      a('sunder', 'Sunder', 'strike', 2, 2.0, 4, 'Splits armor with an earth-shaking blow.', { element: 'earth' }),
      a('brace', 'Brace', 'protect', 4, 0.6, 8, 'The party braces: less damage for a while.'),
      a('twin_cleave', 'Twin Cleave', 'strike', 6, 1.3, 5, 'Two quick cleaves.', { hits: 2 }),
      a('last_stand', 'Last Stand', 'strike', 8, 3.2, 8, 'Everything in one swing.'),
    ],
    ai: ['protect', 'strike'],
  },
  knight: {
    name: 'Knight', role: 'Guard and cover', color: '#5f9de0', weapon: 'spear', armor: 'shield', armorClass: 'heavy',
    perkKind: 1, atk: [5, 2.1], spd: 1, hp: 1.35, mag: 0.6, anim: 'thrust',
    look: { main: '#5f9de0', accent: '#a01830', hair: '#8a6034', trim: '#e8b848', body: 'heavy', head: 'plume', pauldrons: true },
    abilities: [
      a('guard', 'Guard', 'cover', 1, 0.7, 4, 'Steps in front of a wounded ally.'),
      a('lance_drive', 'Lance Drive', 'strike', 2, 1.8, 3, 'A running lance thrust.'),
      a('shield_wall', 'Shield Wall', 'protect', 4, 0.6, 8, 'Locks shields: the party takes less damage.'),
      a('valor_thrust', 'Valor Thrust', 'strike', 6, 2.6, 5, 'A thrust that never misses its mark.', { element: 'slash' }),
    ],
    ai: ['cover', 'protect', 'strike'],
    unlock: { jobs: [['warrior', 5]], renown: 2 },
  },
  thief: {
    name: 'Thief', role: 'Steal, flee, speed', color: '#7cc65a', weapon: 'dagger', armor: 'helmet', armorClass: 'light',
    perkKind: 2, atk: [4.5, 2.15], spd: 1, hp: 0.95, mag: 0.7, anim: 'stab', starting: true,
    look: { main: '#7cc65a', accent: '#38b4a0', hair: '#3a2838', trim: '#8c5838', body: 'light', head: 'hood', scarf: true },
    abilities: [
      a('pilfer', 'Pilfer', 'steal', 1, 1.5, 1, 'Tries to lift gold from the foe (once per foe).'),
      a('slip_away', 'Slip Away', 'flee', 1, 1, 1, 'Leads the party out of a losing fight.'),
      a('backstab', 'Backstab', 'strike', 2, 2.0, 3, 'Strikes from behind.'),
      a('shadowstep', 'Shadowstep', 'strike', 4, 1.4, 4, 'Two cuts from the shadows.', { hits: 2 }),
      a('gilded_fingers', 'Gilded Fingers', 'steal', 6, 2.5, 1, 'Steals far more gold (once per foe).'),
    ],
    ai: ['flee', 'steal', 'strike'],
  },
  blackmage: {
    name: 'Black Mage', role: 'Elemental magic', color: '#b07ef0', weapon: 'staff', armor: 'armor', armorClass: 'robe',
    perkKind: 3, atk: [5.5, 2.3], spd: 1, hp: 0.85, mag: 1.3, anim: 'bolt', starting: true,
    look: { main: '#b07ef0', accent: '#e8b848', hair: '#6c6094', trim: '#e8b848', body: 'robe', head: 'hat' },
    abilities: [
      a('ember', 'Ember', 'magic', 1, 1.7, 2, 'A burst of fire.', { element: 'fire' }),
      a('frost', 'Frost', 'magic', 2, 1.7, 2, 'A spray of ice.', { element: 'ice' }),
      a('stone_spike', 'Stone Spike', 'magic', 3, 1.7, 2, 'A spike of rock from below.', { element: 'earth', alt: true }),
      a('bolt', 'Bolt', 'magic', 4, 1.9, 2, 'A lightning strike.', { element: 'storm' }),
      a('miasma', 'Miasma', 'magic', 5, 1.9, 3, 'A choking purple cloud.', { element: 'shadow', alt: true }),
      a('inferno', 'Inferno', 'magic', 6, 2.8, 4, 'A pillar of flame.', { element: 'fire' }),
      a('blizzard', 'Blizzard', 'magic', 7, 2.8, 4, 'A wall of driving ice.', { element: 'ice', alt: true }),
      a('void_tide', 'Void Tide', 'magic', 8, 3.6, 6, 'A wave of darkness.', { element: 'shadow' }),
    ],
    ai: ['magic'],
  },
  whitemage: {
    name: 'White Mage', role: 'Heal, raise, ward', color: '#f0e6d2', weapon: 'staff', armor: 'helmet', armorClass: 'robe',
    perkKind: -1, atk: [4.2, 1.8], spd: 1, hp: 0.9, mag: 1.3, anim: 'bolt', starting: true, healAt: 0.55,
    look: { main: '#f4eee2', accent: '#d84a4a', hair: '#c09450', trim: '#d84a4a', body: 'robe', head: 'hood' },
    abilities: [
      a('mend', 'Mend', 'heal', 1, 0.35, 1, 'Heals the most wounded ally.'),
      a('revive', 'Revive', 'raise', 2, 0.4, 3, 'Brings a fallen ally back.'),
      a('gleam', 'Gleam', 'magic', 3, 1.6, 2, 'A flash of holy light.', { element: 'holy', alt: true }),
      a('ward', 'Ward', 'protect', 4, 0.6, 8, 'A shimmering barrier over the party.', { school: 'white' }),
      a('zephyr', 'Zephyr', 'magic', 5, 2.0, 3, 'A cutting wind.', { element: 'slash', school: 'white', alt: true }),
      a('mend_all', 'Mend All', 'healAll', 6, 0.3, 4, 'Heals the whole party.'),
      a('radiance', 'Radiance', 'magic', 8, 2.4, 4, 'Searing holy light.', { element: 'holy' }),
    ],
    ai: ['raise', 'healAll', 'heal', 'protect', 'magic'],
    strikes: strikes([['Glimmer', 'holy'], ['Halo Tap', 'holy'], ['Chime of Dawn', 'holy'], ['Lantern Rite', 'holy'], ['Sunveil', 'holy']]),
  },
  monk: {
    name: 'Monk', role: 'Fists, counters, self-heal', color: '#e8a040', weapon: 'staff', armor: 'helmet', armorClass: 'light',
    perkKind: 0, atk: [5.8, 2.35], spd: 1.05, hp: 1.15, mag: 0.7, anim: 'flurry', starting: true,
    look: { main: '#e8a040', accent: '#6a3a1c', hair: '#1e1626', trim: '#fff0a0', body: 'gi', head: 'bandana', sash: true },
    abilities: [
      a('twin_fist', 'Twin Fist', 'strike', 1, 0.9, 2, 'Two fast blows.', { hits: 2 }),
      a('inner_calm', 'Inner Calm', 'chakra', 2, 0.3, 5, 'Breathes deep and heals itself.'),
      a('rising_palm', 'Rising Palm', 'strike', 4, 2.2, 4, 'An upward palm that cracks stone.', { element: 'earth' }),
      a('hundred_blows', 'Hundred Blows', 'strike', 6, 0.6, 6, 'A blur of strikes.', { hits: 5 }),
    ],
    ai: ['chakra', 'strike'],
    strikes: strikes([['Knuckle Rush', 'earth'], ['Crane Kick', 'slash'], ['Tiger Palm', 'earth'], ['Mountain Fist', 'earth'], ['Skyward Kick', 'slash']]),
  },
  redmage: {
    name: 'Red Mage', role: 'Light magic of both kinds', color: '#d8343c', weapon: 'sword', armor: 'armor', armorClass: 'light',
    perkKind: 3, atk: [5.2, 2.25], spd: 1, hp: 1.0, mag: 1.1, anim: 'slash', healAt: 0.45,
    look: { main: '#d8343c', accent: '#f4eee2', hair: '#e8c880', trim: '#e8b848', body: 'light', head: 'feather', cape: true },
    abilities: [
      a('flicker', 'Flicker', 'magic', 1, 1.4, 2, 'A small flame.', { element: 'fire' }),
      a('red_mend', 'Mend', 'heal', 2, 0.25, 2, 'A light heal.'),
      a('pebble', 'Pebble', 'magic', 3, 1.4, 2, 'A flung stone.', { element: 'earth', alt: true }),
      a('chill', 'Chill', 'magic', 4, 1.4, 2, 'A cold snap.', { element: 'ice' }),
      a('glint', 'Glint', 'magic', 5, 1.4, 2, 'A dart of light.', { element: 'holy', alt: true }),
      a('fencer_lunge', 'Fencer’s Lunge', 'strike', 6, 2.2, 3, 'A quick rapier lunge.'),
      a('spark', 'Spark', 'magic', 8, 1.5, 2, 'A small bolt of lightning.', { element: 'storm' }),
    ],
    ai: ['heal', 'magic', 'strike'],
    strikes: strikes([['Fencer Cut', 'slash'], ['Spellblade', 'fire'], ['Crimson Lunge', 'slash'], ['Rapier Storm', 'storm'], ['Scarlet Verse', 'fire']]),
    unlock: { jobs: [['whitemage', 8], ['blackmage', 8]], shards: 1 },
  },
  paladin: {
    name: 'Paladin', role: 'Cover, holy blade, heal', color: '#ffe08a', weapon: 'sword', armor: 'shield', armorClass: 'heavy',
    perkKind: 1, atk: [5.6, 2.25], spd: 0.95, hp: 1.4, mag: 0.9, anim: 'smash', healAt: 0.4,
    look: { main: '#eef0f8', accent: '#3c64c8', hair: '#ecc880', trim: '#e8b848', body: 'heavy', head: 'circlet', cape: true, pauldrons: true },
    abilities: [
      a('shelter', 'Shelter', 'cover', 1, 0.6, 3, 'Takes blows meant for a weak ally.'),
      a('shield_strike', 'Shield Strike', 'strike', 2, 1.8, 3, 'Slams the foe with the shield’s rim.', { element: 'earth' }),
      a('vigil', 'Vigil', 'protect', 4, 0.55, 8, 'Plants the shield: the party takes less damage.'),
      a('lay_hands', 'Lay on Hands', 'heal', 6, 0.22, 4, 'A light healing touch for a badly hurt ally.', { school: 'ki' }),
      a('crusader_strike', 'Crusader Strike', 'strike', 8, 3.0, 6, 'An oath-sworn overhead blow.'),
    ],
    ai: ['cover', 'heal', 'protect', 'magic', 'strike'],
    strikes: strikes([['Oath Strike', 'slash'], ['Valiant Edge', 'slash'], ['Aegis Slam', 'earth'], ['Crusade Lance', 'slash'], ['Heavensfall', 'earth']]),
    unlock: { jobs: [['warrior', 10], ['whitemage', 10]], renown: 4 },
  },
  ranger: {
    name: 'Ranger', role: 'Bow volleys', color: '#4f8a3c', weapon: 'dagger', armor: 'helmet', armorClass: 'light',
    perkKind: 2, atk: [5.4, 2.25], spd: 1.05, hp: 1.0, mag: 0.7, anim: 'shoot',
    look: { main: '#4f8a3c', accent: '#c09450', hair: '#8a6034', trim: '#8c5838', body: 'light', head: 'feather', cape: true, prop: 'bow' },
    abilities: [
      a('aimed_shot', 'Aim', 'strike', 1, 1.7, 2, 'Takes careful aim: a sure, heavy shot.'),
      a('twin_arrows', 'Twin Arrows', 'strike', 2, 1.0, 3, 'Two arrows at once.', { hits: 2 }),
      a('piercing_arrow', 'Piercing Arrow', 'strike', 4, 1.8, 3, 'An arrow that punches through armor.'),
      a('arrow_rain', 'Arrow Rain', 'strike', 6, 0.7, 5, 'A storm of arrows.', { hits: 5 }),
    ],
    ai: ['strike'],
    strikes: strikes([['Pinning Shot', 'slash'], ['Hawk Eye', 'slash'], ['Barbed Quarrel', 'slash'], ['Volley', 'slash'], ['Heartseeker', 'slash']]),
    unlock: { jobs: [['thief', 5]], shards: 1 },
  },
  dragoon: {
    name: 'Dragoon', role: 'Jump', color: '#4a5fc8', weapon: 'spear', armor: 'armor', armorClass: 'heavy',
    perkKind: 0, atk: [5.9, 2.4], spd: 0.95, hp: 1.2, mag: 0.6, anim: 'jump',
    look: { main: '#4a5fc8', accent: '#a8c0f0', hair: '#4a3420', trim: '#a8b6cc', body: 'heavy', head: 'dragon', pauldrons: true },
    abilities: [
      a('leap', 'Leap', 'jump', 1, 2.4, 2, 'Leaps out of reach and dives on the foe.'),
      a('wyrm_thrust', 'Wyrm Thrust', 'strike', 2, 1.6, 3, 'A piercing thrust.'),
      a('high_leap', 'High Leap', 'jump', 4, 3.2, 3, 'An even higher, harder dive.'),
      a('wyrmbite', 'Wyrmbite', 'drain', 6, 1.8, 4, 'Drains the foe’s strength.'),
    ],
    ai: ['jump', 'drain', 'strike'],
    strikes: strikes([['Skyward Thrust', 'slash'], ['Talon Dive', 'slash'], ['Scale Rend', 'slash'], ['Wyvern Fall', 'earth'], ['Falling Lance', 'earth']]),
    unlock: { jobs: [['knight', 8]], quest: 'quest:trial_of_the_spire', questTitle: 'Trial of the Spire', questOrRenown: 6 },
  },
  summoner: {
    name: 'Summoner', role: 'Summons', color: '#2fb3a0', weapon: 'staff', armor: 'helmet', armorClass: 'robe',
    perkKind: 3, atk: [4.6, 2.1], spd: 0.95, hp: 0.9, mag: 1.4, anim: 'bolt',
    look: { main: '#2fb3a0', accent: '#e8b848', hair: '#3a8a6a', trim: '#e8b848', body: 'robe', head: 'horned' },
    abilities: [
      a('call_cinderwyrm', 'Call Cinderwyrm', 'summon', 1, 3.2, 5, 'A wyrm of embers breathes fire.', { element: 'fire' }),
      a('call_rimefox', 'Call Rimefox', 'summon', 2, 3.2, 5, 'A frost fox howls a blizzard.', { element: 'ice' }),
      a('call_galehawk', 'Call Galehawk', 'summon', 3, 3.2, 5, 'A hawk rides in on a gale.', { element: 'slash', alt: true }),
      a('call_thunderroc', 'Call Thunderroc', 'summon', 4, 3.6, 5, 'A great bird of storms.', { element: 'storm' }),
      a('call_nightwolf', 'Call Nightwolf', 'summon', 5, 3.6, 5, 'A wolf made of midnight.', { element: 'shadow', alt: true }),
      a('call_stonebear', 'Call Stonebear', 'summon', 6, 4.0, 5, 'A bear of living rock.', { element: 'earth' }),
      a('call_frostgiant', 'Call Frostgiant', 'summon', 7, 4.0, 5, 'A giant of the old ice.', { element: 'ice', alt: true }),
      a('call_dawnstag', 'Call Dawnstag', 'summon', 8, 5.0, 6, 'A stag of morning light.', { element: 'holy' }),
    ],
    ai: ['summon'],
    strikes: strikes([['Spirit Flick', 'holy'], ['Wisp Lash', 'storm'], ['Ember Familiar', 'fire'], ['Moonfox Bite', 'ice'], ['Elder Call', 'earth']]),
    unlock: { jobs: [['blackmage', 10]], shards: 3 },
  },
  bard: {
    name: 'Bard', role: 'Songs: buffs and regen', color: '#e48fc0', weapon: 'dagger', armor: 'helmet', armorClass: 'light',
    perkKind: 1, atk: [4.4, 1.9], spd: 1.05, hp: 0.95, mag: 1.0, anim: 'strum', healAt: 0.5,
    look: { main: '#e48fc0', accent: '#5a3c86', hair: '#e07030', trim: '#e8b848', body: 'light', head: 'feather', cape: true, prop: 'harp' },
    abilities: [
      a('marching_tune', 'Marching Tune', 'song', 1, 1.2, 6, 'The party fights harder and mends a little.'),
      a('soothing_air', 'Soothing Air', 'healAll', 2, 0.15, 4, 'A gentle healing melody.', { school: 'song' }),
      a('battle_hymn', 'Battle Hymn', 'song', 4, 1.35, 6, 'A rousing hymn.'),
      a('shrill_note', 'Shrill Note', 'strike', 6, 1.8, 3, 'A note sharp enough to cut.', { school: 'song' }),
    ],
    ai: ['song', 'healAll', 'strike'],
    strikes: strikes([['Sharp Chord', 'slash'], ['Echo Strike', 'slash'], ['Ballad Blade', 'slash'], ['Drum Refrain', 'earth'], ['Final Verse', 'slash']]),
    unlock: { quest: 'quest:lost_verse', questTitle: 'The Lost Verse', questOrRenown: 5 },
  },
  ninja: {
    name: 'Ninja', role: 'Throw and speed', color: '#3a3a5a', weapon: 'dagger', armor: 'helmet', armorClass: 'light',
    perkKind: 2, atk: [5.2, 2.2], spd: 1.2, hp: 0.95, mag: 0.8, anim: 'stab',
    look: { main: '#3a3a5a', accent: '#d83848', hair: '#1e1626', trim: '#6a7896', body: 'light', head: 'mask', scarf: true },
    abilities: [
      a('shuriken', 'Shuriken', 'strike', 1, 1.6, 2, 'A spinning star.'),
      a('vanish', 'Vanish', 'flee', 2, 1, 1, 'Smoke, and the party is gone.'),
      a('throw', 'Throw', 'strike', 4, 1.9, 3, 'Hurls a fistful of knives and stars.'),
      a('thousand_stars', 'Thousand Stars', 'strike', 6, 0.8, 5, 'A fan of throwing stars.', { hits: 4 }),
    ],
    ai: ['flee', 'strike'],
    strikes: strikes([['Kunai Toss', 'slash'], ['Caltrops', 'earth'], ['Mist Cut', 'slash'], ['Moonless Step', 'slash'], ['Crescent Cut', 'slash']]),
    unlock: { jobs: [['thief', 10], ['monk', 10]], shards: 2 },
  },
  samurai: {
    name: 'Samurai', role: 'Quick-draw', color: '#c04a6a', weapon: 'sword', armor: 'armor', armorClass: 'heavy',
    perkKind: 0, atk: [6.2, 2.45], spd: 0.95, hp: 1.2, mag: 0.6, anim: 'iai',
    look: { main: '#c04a6a', accent: '#1e1626', hair: '#1e1626', trim: '#e8b848', body: 'heavy', head: 'wide', sash: true },
    abilities: [
      a('quick_draw', 'Quick Draw', 'strike', 1, 2.0, 3, 'Draws and cuts in one motion.'),
      a('petal_cut', 'Petal Cut', 'strike', 2, 1.2, 3, 'Two cuts like falling petals.', { hits: 2 }),
      a('moon_arc', 'Moon Arc', 'strike', 4, 2.6, 4, 'A pale crescent of steel.', { element: 'slash' }),
      a('golden_edge', 'Golden Edge', 'strike', 6, 3.4, 6, 'A perfect, gleaming cut.'),
    ],
    ai: ['strike'],
    strikes: strikes([['Sheath Strike', 'slash'], ['Wind Cut', 'slash'], ['Crossing Draw', 'slash'], ['Still Water', 'slash'], ['Sky Splitter', 'earth']]),
    unlock: { jobs: [['warrior', 15], ['monk', 8]], shards: 3 },
  },
  darkknight: {
    name: 'Dark Knight', role: 'Power for HP', color: '#6a3a6a', weapon: 'sword', armor: 'armor', armorClass: 'heavy',
    perkKind: 0, atk: [6.2, 2.5], spd: 0.95, hp: 1.3, mag: 0.9, anim: 'smash',
    look: { main: '#4a3048', accent: '#c02838', hair: '#d0c8ec', trim: '#8a6094', body: 'heavy', head: 'horned', cape: true, pauldrons: true },
    abilities: [
      a('dark_edge', 'Dark Edge', 'sacrifice', 1, 2.2, 2, 'Dark sword: trades a little life for a dark blow.', { element: 'shadow' }),
      a('life_thief', 'Life Thief', 'drain', 2, 1.6, 3, 'A dark cut that drinks the foe’s life.', { element: 'shadow', school: 'dark' }),
      a('night_fall', 'Night Fall', 'sacrifice', 4, 3.0, 4, 'A heavier dark blow.', { element: 'shadow' }),
      a('abyss', 'Abyss', 'sacrifice', 6, 3.2, 6, 'Pours its own life into the blade: a huge dark blow.', { element: 'shadow' }),
    ],
    ai: ['drain', 'sacrifice'],
    strikes: strikes([['Grim Cut', 'shadow'], ['Hollow Edge', 'shadow'], ['Dread Slam', 'earth'], ['Eclipse', 'shadow'], ['Black Sun', 'shadow']]),
    unlock: { jobs: [['knight', 10], ['blackmage', 8]], quest: 'quest:oath_of_shadow', questTitle: 'Oath of Shadow', questOrRenown: 7 },
  },
  timemage: {
    name: 'Time Mage', role: 'Haste and slow', color: '#c8b040', weapon: 'staff', armor: 'helmet', armorClass: 'robe',
    perkKind: 1, atk: [4.4, 1.9], spd: 1.05, hp: 0.85, mag: 1.25, anim: 'bolt',
    look: { main: '#c8b040', accent: '#3c3460', hair: '#9c90c0', trim: '#3c3460', body: 'robe', head: 'wide' },
    abilities: [
      a('quicken', 'Quicken', 'haste', 1, 1.25, 6, 'The party moves faster.'),
      a('drag', 'Drag', 'slow', 2, 1.35, 6, 'The foe slows down.'),
      a('time_slip', 'Time Slip', 'magic', 3, 1.8, 3, 'A crackling skip in time.', { element: 'storm', school: 'time', alt: true }),
      a('gravity_well', 'Gravity Well', 'magic', 4, 2.2, 4, 'Crushing weight.', { element: 'earth', school: 'time' }),
      a('frozen_hour', 'Frozen Hour', 'magic', 5, 2.2, 4, 'An hour frozen solid.', { element: 'ice', school: 'time', alt: true }),
      a('meteor_rain', 'Meteor Rain', 'magic', 6, 3.4, 6, 'Stones fall from the sky.', { element: 'fire', school: 'time' }),
    ],
    ai: ['haste', 'slow', 'magic'],
    strikes: strikes([['Tick', 'storm'], ['Hourglass', 'earth'], ['Rewind', 'ice'], ['Still Moment', 'holy'], ['Age of Stars', 'fire']]),
    unlock: { jobs: [['redmage', 8]], shards: 2 },
  },
  bluemage: {
    name: 'Blue Mage', role: 'Monster lore', color: '#2ab4e0', weapon: 'sword', armor: 'helmet', armorClass: 'light',
    perkKind: 3, atk: [5.0, 2.1], spd: 1, hp: 1.0, mag: 1.15, anim: 'slash', healAt: 0.45,
    look: { main: '#2ab4e0', accent: '#e8b848', hair: '#5c1c14', trim: '#1c5a8a', body: 'light', head: 'mask', cape: true },
    abilities: [
      a('learned_lore', 'Learned Lore', 'lore', 1, 1.8, 2, 'Turns the foe’s own kind of power back on it.'),
      a('dew_drop', 'Dew Drop', 'heal', 2, 0.25, 3, 'A slime’s trick: soothing goo.', { school: 'blue' }),
      a('bramble_burst', 'Bramble Burst', 'magic', 3, 1.8, 3, 'A thornback’s trick: flying spines.', { element: 'earth', school: 'blue', alt: true }),
      a('mimic_roar', 'Mimic Roar', 'lore', 4, 2.6, 4, 'A roar copied from a beast.'),
      a('frost_breath', 'Frost Breath', 'magic', 5, 2.4, 4, 'A wolf’s winter breath.', { element: 'ice', school: 'blue', alt: true }),
      a('star_breath', 'Star Breath', 'magic', 6, 3.0, 5, 'Breathes starlight.', { element: 'holy', school: 'blue' }),
    ],
    ai: ['heal', 'lore', 'magic'],
    strikes: strikes([['Goo Toss', 'earth'], ['Moth Dust', 'shadow'], ['Wolf Fang', 'slash'], ['Crystal Gaze', 'ice'], ['Drake Breath', 'fire']]),
    unlock: { renown: 4, shards: 2 },
  },
  geomancer: {
    name: 'Geomancer', role: 'Terrain magic', color: '#8a6a3a', weapon: 'axe', armor: 'helmet', armorClass: 'light',
    perkKind: 2, atk: [5.0, 2.1], spd: 1, hp: 1.05, mag: 1.1, anim: 'smash', healAt: 0.45,
    look: { main: '#8a6a3a', accent: '#5f9488', hair: '#4a3420', trim: '#a8b6cc', body: 'light', head: 'turban', sash: true },
    abilities: [
      a('lay_of_land', 'Lay of the Land', 'terrain', 1, 1.8, 2, 'Calls on the land underfoot.'),
      a('moss_balm', 'Moss Balm', 'heal', 2, 0.25, 3, 'A poultice of healing moss.', { school: 'geo' }),
      a('gust_front', 'Gust Front', 'magic', 3, 1.8, 3, 'The wind off the hills.', { element: 'slash', school: 'geo', alt: true }),
      a('quake', 'Quake', 'magic', 4, 2.4, 4, 'The earth heaves.', { element: 'earth', school: 'geo' }),
      a('magma_rise', 'Magma Rise', 'magic', 5, 2.4, 4, 'Molten rock wells up.', { element: 'fire', school: 'geo', alt: true }),
      a('wild_ground', 'Wild Ground', 'terrain', 6, 3.0, 4, 'The land itself rises up.'),
    ],
    ai: ['heal', 'terrain', 'magic'],
    strikes: strikes([['Pebble Sling', 'earth'], ['Rootsnare', 'earth'], ['Sandgale', 'storm'], ['Lava Vent', 'fire'], ['World Pulse', 'earth']]),
    unlock: { jobs: [['monk', 5]], quest: 'quest:pact_of_stone', questTitle: 'Pact of Stone', questOrRenown: 5 },
  },
  dancer: {
    name: 'Dancer', role: 'Random dances', color: '#f06a8a', weapon: 'dagger', armor: 'helmet', armorClass: 'light',
    perkKind: 2, atk: [4.6, 1.95], spd: 1.1, hp: 0.95, mag: 1.0, anim: 'spin', healAt: 0.45,
    look: { main: '#f06a8a', accent: '#f4d040', hair: '#a8401c', trim: '#f4d040', body: 'light', head: 'circlet', scarf: true },
    abilities: [
      a('whirl', 'Whirl', 'dance', 1, 1.8, 2, 'A dance with a random effect.'),
      a('healing_step', 'Healing Step', 'healAll', 2, 0.15, 4, 'A soothing step heals the party.', { school: 'dance' }),
      a('sword_dance', 'Sword Dance', 'strike', 4, 1.0, 4, 'Three spinning cuts.', { hits: 3 }),
      a('grand_waltz', 'Grand Waltz', 'song', 6, 1.3, 6, 'The whole party moves in time.', { school: 'dance' }),
    ],
    ai: ['healAll', 'song', 'dance', 'strike'],
    strikes: strikes([['Twirl', 'slash'], ['Ribbon Lash', 'slash'], ['Heel Stomp', 'earth'], ['Moon Waltz', 'slash'], ['Fiesta', 'slash']]),
    unlock: { jobs: [['thief', 8], ['bard', 5]], shards: 1 },
  },
  berserker: {
    name: 'Berserker', role: 'Always attacks, hits hard', color: '#a03a20', weapon: 'axe', armor: 'armor', armorClass: 'heavy',
    perkKind: 0, atk: [6.6, 2.45], spd: 0.95, hp: 1.2, mag: 0.4, anim: 'smash', berserk: true,
    look: { main: '#a03a20', accent: '#3c2228', hair: '#e07030', trim: '#6a7896', body: 'gi', head: 'horned', pauldrons: true },
    abilities: [
      a('frenzy', 'Frenzy', 'strike', 1, 1.5, 2, 'Wild swings.'),
      a('crushing_blow', 'Crushing Blow', 'strike', 2, 2.2, 3, 'A blow that cracks the ground.', { element: 'earth' }),
      a('bloodlust', 'Bloodlust', 'drain', 4, 1.8, 4, 'Feeds on the fight.'),
      a('rampage', 'Rampage', 'strike', 6, 0.9, 5, 'Four savage blows.', { hits: 4 }),
    ],
    ai: ['drain', 'strike'],
    strikes: strikes([['Maul', 'earth'], ['Howl', 'earth'], ['Bone Splitter', 'slash'], ['Red Fury', 'slash'], ['Worldbreaker', 'earth']]),
    unlock: { jobs: [['warrior', 20]], renown: 6 },
  },
  sage: {
    name: 'Sage', role: 'Healing and magic', color: '#5ad08a', weapon: 'staff', armor: 'armor', armorClass: 'robe',
    perkKind: 3, atk: [4.8, 2.05], spd: 1, hp: 0.95, mag: 1.45, anim: 'bolt', healAt: 0.5,
    look: { main: '#5ad08a', accent: '#f4eee2', hair: '#eef4fa', trim: '#e8b848', body: 'robe', head: 'crown', cape: true },
    abilities: [
      a('kindle', 'Kindle', 'magic', 1, 1.8, 2, 'Bright fire.', { element: 'fire' }),
      a('sage_mend', 'Mend', 'heal', 2, 0.35, 1, 'Heals the most wounded ally.'),
      a('rime', 'Rime', 'magic', 3, 1.8, 2, 'Biting frost.', { element: 'ice', alt: true }),
      a('sage_revive', 'Revive', 'raise', 4, 0.5, 3, 'Brings a fallen ally back strongly.'),
      a('sunburst', 'Sunburst', 'magic', 5, 2.4, 3, 'A burst of noon light.', { element: 'holy', alt: true }),
      a('tempest', 'Tempest', 'magic', 6, 2.6, 3, 'A howling storm.', { element: 'storm' }),
      a('umbra', 'Umbra', 'magic', 7, 2.6, 4, 'The shadow behind the light.', { element: 'shadow', alt: true }),
      a('aurora', 'Aurora', 'healAll', 8, 0.35, 4, 'Light that heals everyone.'),
    ],
    ai: ['raise', 'healAll', 'heal', 'magic'],
    strikes: strikes([['Insight', 'holy'], ['Frost Rune', 'ice'], ['Ember Rune', 'fire'], ['Storm Rune', 'storm'], ['Starlit Word', 'holy']]),
    unlock: { jobs: [['whitemage', 20], ['blackmage', 20]], renown: 8, shards: 5 },
  },
};

// ---- class change (FF1-style "growing up"; docs/jobs-design.md §12) ------------------------
// Advanced abilities use kinds the base job's AI already uses. Warrior's FF1 "Knight" and Thief's "Ninja" are base
// jobs here, so their grown-up forms are the Champion and the Nightblade.
const v = (id: string, name: string, kind: AbilityKind, tier: number, power: number, cd: number, desc: string, extra: Partial<Ability> = {}) =>
  a(id, name, kind, tier, power, cd, desc, extra);
const ADVANCED: Record<JobId, { name: string; abilities: Ability[] }> = {
  warrior: { name: 'Champion', abilities: [v('valor_rend', 'Valor Rend', 'strike', 1, 2.6, 4, 'A champion’s cleaving blow.'), v('rally_cry', 'Rally Cry', 'protect', 5, 0.5, 8, 'A war cry that steels the party.')] },
  knight: { name: 'Templar', abilities: [v('bulwark', 'Bulwark', 'cover', 1, 0.5, 3, 'An unbreakable guard over an ally.'), v('grand_lance', 'Grand Lance', 'strike', 5, 3.0, 5, 'A charge that splits shields.')] },
  thief: { name: 'Nightblade', abilities: [v('mug', 'Mug', 'steal', 1, 3.0, 1, 'Robs the foe blind (once per foe).'), v('blade_storm', 'Blade Storm', 'strike', 5, 0.8, 5, 'Four cuts in a heartbeat.', { hits: 4 })] },
  blackmage: { name: 'Black Wizard', abilities: [v('firestorm', 'Firestorm', 'magic', 1, 3.4, 4, 'A storm of fire.', { element: 'fire' }), v('glacier', 'Glacier', 'magic', 3, 3.4, 4, 'A falling glacier.', { element: 'ice' }), v('thunderhead', 'Thunderhead', 'magic', 5, 3.6, 4, 'A cloud of lightning.', { element: 'storm' })] },
  whitemage: { name: 'White Wizard', abilities: [v('full_mend', 'Full Mend', 'heal', 1, 0.7, 2, 'A deep, complete heal.'), v('rebirth', 'Rebirth', 'raise', 3, 0.8, 3, 'Raises a fallen ally almost whole.'), v('holy_lance', 'Holy Lance', 'magic', 5, 3.4, 4, 'A spear of pure light.', { element: 'holy' })] },
  monk: { name: 'Master', abilities: [v('iron_body', 'Iron Body', 'chakra', 1, 0.5, 4, 'Breath of iron: a big self-heal.'), v('dragon_palm', 'Dragon Palm', 'strike', 5, 3.4, 5, 'A palm strike like a dragon’s tail.', { element: 'earth' })] },
  redmage: { name: 'Red Wizard', abilities: [v('riposte', 'Riposte', 'strike', 1, 2.8, 3, 'Parry, then a perfect counter-thrust.'), v('frost_flick', 'Frost Flick', 'magic', 3, 1.6, 2, 'A quick shard of ice.', { element: 'ice' })] },
  paladin: { name: 'Lightbringer', abilities: [v('cure', 'Cure', 'heal', 1, 0.3, 3, 'A paladin’s prayer heals an ally.'), v('dawn_guard', 'Dawn Guard', 'protect', 3, 0.45, 8, 'Raises the shield over the whole party.'), v('holy', 'Holy', 'magic', 5, 2.6, 5, 'A lance of holy light.', { element: 'holy' })] },
  ranger: { name: 'Sniper', abilities: [v('deadeye', 'Deadeye', 'strike', 1, 3.4, 4, 'One perfect shot.'), v('storm_of_arrows', 'Storm of Arrows', 'strike', 5, 0.9, 6, 'Arrows blot out the sky.', { hits: 6 })] },
  dragoon: { name: 'Wyrmlord', abilities: [v('sky_dive', 'Sky Dive', 'jump', 1, 4.2, 3, 'A dive from the clouds.'), v('wyrm_fang', 'Wyrm Fang', 'drain', 5, 2.6, 4, 'A lance bite that feeds its master.')] },
  summoner: { name: 'Evoker', abilities: [v('call_tidewyrm', 'Call Tidewyrm', 'summon', 1, 5.2, 5, 'A sea wyrm drowns the field.', { element: 'ice' }), v('call_starfather', 'Call Starfather', 'summon', 5, 6.4, 7, 'An ancient of the sky descends.', { element: 'holy' })] },
  bard: { name: 'Minstrel', abilities: [v('heroic_anthem', 'Heroic Anthem', 'song', 1, 1.5, 6, 'A song of legends.'), v('requiem', 'Requiem', 'strike', 5, 3.0, 4, 'A dirge so sharp it wounds.', { school: 'song' })] },
  ninja: { name: 'Kage', abilities: [v('mirror_blades', 'Mirror Blades', 'strike', 1, 1.0, 4, 'Shadow copies strike as one.', { hits: 4 }), v('grand_throw', 'Grand Throw', 'strike', 5, 3.2, 4, 'Throws its best blade, and it always returns.')] },
  samurai: { name: 'Sword Saint', abilities: [v('moonlit_draw', 'Moonlit Draw', 'strike', 1, 3.6, 4, 'A draw too fast to see.'), v('thousand_petals', 'Thousand Petals', 'strike', 5, 0.9, 6, 'Cuts like a storm of blossoms.', { hits: 6 })] },
  darkknight: { name: 'Dread Knight', abilities: [v('soul_eater', 'Soul Eater', 'drain', 1, 2.6, 3, 'A dark blade that devours the foe’s life.', { element: 'shadow', school: 'dark' }), v('black_moon', 'Black Moon', 'sacrifice', 5, 4.2, 4, 'A moon of darkness falls.', { element: 'shadow' })] },
  timemage: { name: 'Chronomancer', abilities: [v('hourglass_hold', 'Hourglass Hold', 'slow', 1, 1.7, 6, 'Nearly stops the foe’s clock.'), v('comet', 'Comet', 'magic', 5, 4.2, 6, 'A comet called down.', { element: 'fire', school: 'time' })] },
  bluemage: { name: 'Lore Master', abilities: [v('beast_mimicry', 'Beast Mimicry', 'lore', 1, 3.4, 4, 'A perfect copy of the foe’s power.'), v('white_wind', 'White Wind', 'heal', 5, 0.5, 3, 'A healing wind learned from a wisp.', { school: 'blue' })] },
  geomancer: { name: 'Earthwarden', abilities: [v('living_world', 'Living World', 'terrain', 1, 3.8, 4, 'The whole land fights back.'), v('spring_water', 'Spring Water', 'heal', 5, 0.45, 3, 'A healing spring wells up.', { school: 'geo' })] },
  dancer: { name: 'Muse', abilities: [v('starlight_waltz', 'Starlight Waltz', 'healAll', 1, 0.3, 4, 'A waltz that heals everyone.', { school: 'dance' }), v('grand_finale', 'Grand Finale', 'dance', 5, 3.0, 3, 'The last, greatest dance.')] },
  berserker: { name: 'Warlord', abilities: [v('skull_splitter', 'Skull Splitter', 'strike', 1, 3.8, 4, 'An axe blow that ends arguments.', { element: 'earth' }), v('blood_feast', 'Blood Feast', 'drain', 5, 2.6, 4, 'Grows stronger on every wound.')] },
  sage: { name: 'Archsage', abilities: [v('full_revival', 'Full Revival', 'raise', 1, 1.0, 3, 'Raises a fallen ally fully.'), v('primal_word', 'Primal Word', 'magic', 5, 4.2, 5, 'The first word ever spoken.', { element: 'holy' })] },
};

// Tiers above the original eight keep late abilities out of v1 job-level migration.
const LATE_ADVANCED: Record<JobId, [Ability, Ability, Ability, Ability]> = {
  warrior: [
    v('iron_crescent', 'Iron Crescent', 'strike', 9, 2, 4, 'Two wide cuts sweep across the foe.', { hits: 2, element: 'slash' }),
    v('faultline_cleave', 'Faultline Cleave', 'strike', 10, 4.3, 5, 'A downward cleave splits the ground.', { element: 'earth' }),
    v('warforge', 'Warforge', 'strike', 11, 1.5, 5, 'Three heavy blows back the foe down.', { hits: 3 }),
    v('red_horizon', 'Red Horizon', 'strike', 12, 4.9, 6, 'A full-force cut traces a red arc.', { element: 'slash' }),
  ],
  knight: [
    v('gatebreaker_joust', 'Gatebreaker Joust', 'strike', 9, 3.5, 4, 'A running thrust drives the foe back.'),
    v('granite_lance', 'Granite Lance', 'strike', 10, 3.8, 5, 'A grounded stance lends weight to the lance.', { element: 'earth' }),
    v('twin_standard', 'Twin Standard', 'strike', 11, 2.1, 5, 'Two lance thrusts strike in quick succession.', { hits: 2 }),
    v('keepfall', 'Keepfall', 'strike', 12, 4.6, 6, 'A full charge brings the lance down like a falling gate.'),
  ],
  thief: [
    v('velvet_cut', 'Velvet Cut', 'strike', 9, 1.9, 4, 'Two silent dagger cuts.', { hits: 2 }),
    v('smoke_knives', 'Smoke Knives', 'strike', 10, 1.1, 5, 'Four knives fly from the smoke.', { hits: 4, element: 'slash' }),
    v('crown_lift', 'Crown Lift', 'steal', 11, 3.5, 1, 'Lifts an extra-rich haul from a foe that still carries loot.'),
    v('midnight_feint', 'Midnight Feint', 'strike', 12, 4.7, 5, 'A false retreat opens the way for a deep cut.'),
  ],
  blackmage: [
    v('obsidian_shards', 'Obsidian Shards', 'magic', 9, 3.8, 4, 'Volcanic glass erupts from the ground.', { element: 'earth' }),
    v('rime_prison', 'Rime Prison', 'magic', 10, 4.1, 5, 'Jagged ice closes in around the foe.', { element: 'ice' }),
    v('cinder_crown', 'Cinder Crown', 'magic', 11, 4.4, 5, 'A ring of fire collapses inward.', { element: 'fire' }),
    v('violet_thunder', 'Violet Thunder', 'magic', 12, 4.7, 6, 'A violet bolt splits a dark cloud.', { element: 'storm' }),
  ],
  whitemage: [
    v('morning_veil', 'Morning Veil', 'healAll', 9, 0.42, 5, 'A veil of dawn light restores the party.'),
    v('sanctuary_ray', 'Sanctuary Ray', 'magic', 10, 3.8, 5, 'A bright ray cuts through the foe.', { element: 'holy' }),
    v('mercy_bloom', 'Mercy Bloom', 'healAll', 11, 0.5, 5, 'A bloom of light restores wounded allies.'),
    v('daybreak_spire', 'Daybreak Spire', 'magic', 12, 4.3, 6, 'A spire of sunlight rises beneath the foe.', { element: 'holy' }),
  ],
  monk: [
    v('stone_pulse', 'Stone Pulse', 'strike', 9, 3.7, 4, 'A palm strike sends a jolt through the ground.', { element: 'earth' }),
    v('still_lake', 'Still Lake', 'chakra', 10, 0.6, 5, 'Steady breathing restores the monk’s strength.'),
    v('comet_fists', 'Comet Fists', 'strike', 11, 1.4, 4, 'Three punches land in a blur.', { hits: 3 }),
    v('bellbreaker', 'Bellbreaker', 'strike', 12, 4.8, 6, 'A single fist lands like a ringing bell.', { element: 'earth' }),
  ],
  redmage: [
    v('scarlet_cross', 'Scarlet Cross', 'strike', 9, 1.8, 4, 'Two rapier cuts cross at the point.', { hits: 2, element: 'slash' }),
    v('ash_needle', 'Ash Needle', 'magic', 10, 1.9, 2, 'A needle of flame pierces the air.', { element: 'fire' }),
    v('garnet_salute', 'Garnet Salute', 'strike', 11, 4.1, 5, 'A flourish hides a sudden rapier thrust.'),
    v('rose_of_steel', 'Rose of Steel', 'strike', 12, 1.6, 5, 'Three quick thrusts trace a rose.', { hits: 3 }),
  ],
  paladin: [
    v('sunshield_bash', 'Sunshield Bash', 'strike', 9, 3.6, 4, 'A rising shield blow shakes the foe.', { element: 'earth' }),
    v('pilgrims_grace', 'Pilgrim’s Grace', 'heal', 10, 0.48, 3, 'A quiet blessing restores a wounded ally.'),
    v('gilded_oath', 'Gilded Oath', 'magic', 11, 3.0, 3, 'A flash of gold strikes the foe.', { element: 'holy' }),
    v('watchtower_fall', 'Watchtower Fall', 'strike', 12, 4.7, 6, 'The paladin brings sword and shield down together.'),
  ],
  ranger: [
    v('crosswind_shot', 'Crosswind Shot', 'strike', 9, 4.2, 4, 'An arrow curves in on the wind.', { element: 'slash' }),
    v('thorn_fan', 'Thorn Fan', 'strike', 10, 1.2, 5, 'Four thorn-tipped arrows spread like a fan.', { hits: 4 }),
    v('highland_quarrel', 'Highland Quarrel', 'strike', 11, 5.3, 5, 'A stone-tipped arrow drops from a high arc.', { element: 'earth' }),
    v('seven_feathers', 'Seven Feathers', 'strike', 12, 0.85, 6, 'Seven arrows fly before the first one lands.', { hits: 7 }),
  ],
  dragoon: [
    v('raptor_plunge', 'Raptor Plunge', 'jump', 9, 4.5, 4, 'The dragoon drops with the speed of a hunting raptor.'),
    v('spire_skewer', 'Spire Skewer', 'strike', 10, 4.3, 4, 'A spear thrust keeps the dragoon on the ground.'),
    v('wyrmheart', 'Wyrmheart', 'drain', 11, 3.8, 4, 'A deep spear thrust restores the dragoon’s HP.'),
    v('falling_firmament', 'Falling Firmament', 'jump', 12, 5.3, 5, 'The dragoon vanishes high overhead before diving.'),
  ],
  summoner: [
    v('call_ashmantle', 'Call Ashmantle', 'summon', 9, 6.0, 6, 'A salamander rolls cinders across the field.', { element: 'fire' }),
    v('call_hollowlynx', 'Call Hollowlynx', 'summon', 10, 6.5, 6, 'A lynx leaps out of its own shadow.', { element: 'shadow' }),
    v('call_copperbeak', 'Call Copperbeak', 'summon', 11, 6.8, 7, 'A copper-feathered bird calls down a bolt.', { element: 'storm' }),
    v('call_mountainback', 'Call Mountainback', 'summon', 12, 7.2, 8, 'A great tortoise shakes the ground with its step.', { element: 'earth' }),
  ],
  bard: [
    v('iron_chord', 'Iron Chord', 'strike', 9, 3.4, 4, 'A low chord strikes like a hammer.', { school: 'song', element: 'earth' }),
    v('hearth_refrain', 'Hearth Refrain', 'healAll', 10, 0.32, 4, 'A familiar refrain restores the party’s HP.', { school: 'song' }),
    v('razor_cadence', 'Razor Cadence', 'strike', 11, 2.0, 5, 'Two sharp notes cut the foe.', { school: 'song', hits: 2, element: 'slash' }),
    v('thunder_verse', 'Thunder Verse', 'strike', 12, 4.6, 5, 'A crashing chord rolls out over the field.', { school: 'song', element: 'earth' }),
  ],
  ninja: [
    v('needlerain', 'Needlerain', 'strike', 9, 1.1, 4, 'Four needles fan out from one hand.', { hits: 4 }),
    v('split_shadow', 'Split Shadow', 'strike', 10, 2.1, 4, 'A pair of cuts from the shadows converge on the foe.', { hits: 2 }),
    v('silent_comet', 'Silent Comet', 'strike', 11, 4.7, 5, 'A heavy throwing blade cuts through the air.', { element: 'slash' }),
    v('black_silk', 'Black Silk', 'strike', 12, 1.3, 5, 'Four cuts land with barely a sound.', { hits: 4 }),
  ],
  samurai: [
    v('rain_draw', 'Rain Draw', 'strike', 9, 4.2, 4, 'The blade clears the sheath in one fluid cut.', { element: 'slash' }),
    v('reed_cutter', 'Reed Cutter', 'strike', 10, 2.5, 4, 'Two flat cuts pass like wind through reeds.', { hits: 2 }),
    v('jade_arc', 'Jade Arc', 'strike', 11, 5.4, 5, 'A rising draw leaves a jade-colored arc.'),
    v('horizon_draw', 'Horizon Draw', 'strike', 12, 5.8, 6, 'A low, sweeping draw cuts across the foe.', { element: 'slash' }),
  ],
  darkknight: [
    v('grave_tithe', 'Grave Tithe', 'drain', 9, 3.5, 4, 'A dark cut draws life back into the knight.', { element: 'shadow', school: 'dark' }),
    v('ashen_debt', 'Ashen Debt', 'sacrifice', 10, 4.6, 5, 'The knight spends HP to feed a heavy sword blow.'),
    v('dusk_harvest', 'Dusk Harvest', 'drain', 11, 4.0, 5, 'A sweeping cut steals the foe’s life.', { element: 'shadow', school: 'dark' }),
    v('eclipse_brand', 'Eclipse Brand', 'sacrifice', 12, 5.2, 6, 'The knight gives up HP for a crushing dark blow.', { element: 'shadow' }),
  ],
  timemage: [
    v('rift_clock', 'Rift Clock', 'magic', 9, 4.0, 4, 'A crack in time releases a bolt of energy.', { school: 'time', element: 'storm' }),
    v('still_epoch', 'Still Epoch', 'magic', 10, 4.3, 5, 'A moment of stillness freezes around the foe.', { school: 'time', element: 'ice' }),
    v('orbital_crush', 'Orbital Crush', 'magic', 11, 4.6, 5, 'Gravity pulls a ring of debris into the foe.', { school: 'time', element: 'earth' }),
    v('last_second', 'Last Second', 'magic', 12, 4.9, 6, 'Stored moments collapse in a dark burst.', { school: 'time', element: 'shadow' }),
  ],
  bluemage: [
    v('drake_bellow', 'Drake Bellow', 'lore', 9, 3.8, 4, 'A drake’s roar echoes with the foe’s element.'),
    v('moth_salve', 'Moth Salve', 'heal', 10, 0.6, 4, 'A giant moth’s shimmering dust restores an ally.', { school: 'blue' }),
    v('glasswing_burst', 'Glasswing Burst', 'magic', 11, 4.2, 5, 'A glasswing’s brittle scales burst into shards.', { school: 'blue', element: 'ice' }),
    v('apex_echo', 'Apex Echo', 'lore', 12, 4.6, 5, 'A predator’s cry echoes with the foe’s element.'),
  ],
  geomancer: [
    v('deep_vein', 'Deep Vein', 'terrain', 9, 4.1, 4, 'Draws power from deep beneath the current terrain.'),
    v('rainwell', 'Rainwell', 'heal', 10, 0.58, 4, 'Draws up clear water to heal an ally.', { school: 'geo' }),
    v('sky_fault', 'Sky Fault', 'magic', 11, 4.5, 5, 'A fault in the clouds lets a bolt through.', { school: 'geo', element: 'storm' }),
    v('landwake', 'Landwake', 'terrain', 12, 4.9, 6, 'The land underfoot surges into the foe.'),
  ],
  dancer: [
    v('ribbon_storm', 'Ribbon Storm', 'dance', 9, 3.5, 4, 'A ribbon dance may heal, rally, or strike.'),
    v('lotus_step', 'Lotus Step', 'healAll', 10, 0.4, 4, 'A slow turn restores the party’s HP.', { school: 'dance' }),
    v('glass_heel', 'Glass Heel', 'strike', 11, 4.1, 4, 'A sharp heel strike ends a full spin.', { school: 'dance', element: 'slash' }),
    v('comet_waltz', 'Comet Waltz', 'dance', 12, 4.6, 5, 'A bright waltz may heal, rally, or strike.'),
  ],
  berserker: [
    v('boulder_split', 'Boulder Split', 'strike', 9, 4.2, 4, 'A heavy axe blow shakes the earth.', { element: 'earth' }),
    v('red_maw', 'Red Maw', 'drain', 10, 3.6, 4, 'A savage axe strike restores the berserker’s HP.'),
    v('axe_hail', 'Axe Hail', 'strike', 11, 1.55, 5, 'Three axe blows fall like hail.', { hits: 3 }),
    v('mountain_sunder', 'Mountain Sunder', 'strike', 12, 5.1, 6, 'The axe comes down with a mountain’s weight.', { element: 'earth' }),
  ],
  sage: [
    v('winter_script', 'Winter Script', 'magic', 9, 4.0, 4, 'A line of ancient script breaks into ice.', { element: 'ice' }),
    v('silver_font', 'Silver Font', 'healAll', 10, 0.45, 5, 'Pale light spills out to restore the party.'),
    v('storm_script', 'Storm Script', 'magic', 11, 4.5, 5, 'A rune releases the storm written inside it.', { element: 'storm' }),
    v('zenith_word', 'Zenith Word', 'magic', 12, 4.9, 6, 'A spoken word calls down the noon light.', { element: 'holy' }),
  ],
};

// ---- who may cast what (docs §13: "not everybody has everything") ----------------------------
/** Jobs that cast spells. Everyone else uses weapon skills, ki, songs, dances or the dark sword. */
export const MAGIC_JOB_IDS: readonly JobId[] = ['whitemage', 'blackmage', 'redmage', 'timemage', 'summoner', 'sage', 'bluemage', 'geomancer'];
/** Pure physical jobs: never a spell, in either form. */
export const PHYSICAL_JOB_IDS: readonly JobId[] = ['warrior', 'knight', 'monk', 'thief', 'ninja', 'samurai', 'berserker', 'dragoon', 'ranger'];
/** Only knights and paladins carry shields (and so the best shields). */
export const SHIELD_JOB_IDS: readonly JobId[] = ['knight', 'paladin'];
const MAGIC: Partial<Record<JobId, Job['magic']>> = {
  whitemage: { base: ['white'], adv: ['white'], maxTier: 3 },
  blackmage: { base: ['black'], adv: ['black'], maxTier: 3 },
  redmage: { base: ['white', 'black'], adv: ['white', 'black'], maxTier: 1 },   // low-tier only
  timemage: { base: ['time'], adv: ['time'], maxTier: 3 },
  summoner: { base: ['summon'], adv: ['summon'], maxTier: 3 },
  sage: { base: ['white', 'black'], adv: ['white', 'black'], maxTier: 3 },
  bluemage: { base: ['blue'], adv: ['blue'], maxTier: 3 },
  geomancer: { base: ['geo'], adv: ['geo'], maxTier: 3 },
  paladin: { base: [], adv: ['white'], maxTier: 2 },   // only holy and healing spells, after the class change
};
const NO_MAGIC: Job['magic'] = { base: [], adv: [], maxTier: 1 };

export const isSpell = (ab: Pick<Ability, 'school'>) => SPELL_SCHOOLS.includes(ab.school);
/** Spell tier 1-3 from its strength (0 for non-spells): Red Mages stay at tier 1. */
export function spellTier(ab: Ability): 0 | 1 | 2 | 3 {
  if (!isSpell(ab)) return 0;
  const p = ab.power * (ab.hits ?? 1);
  switch (ab.kind) {
    case 'heal': return p <= 0.35 ? 1 : p <= 0.5 ? 2 : 3;
    case 'healAll': return p <= 0.35 ? 2 : 3;
    case 'raise': return p <= 0.5 ? 2 : 3;
    case 'haste': case 'slow': return p <= 1.35 ? 1 : 2;
    case 'protect': return 1;
    default: return p <= 1.9 ? 1 : p <= 3.0 ? 2 : 3;
  }
}

/** Hero levels past a spell's own level at which it grows to rank II and III (Todd 2026-12-25: Fire, Fire II, Fire III). */
export const SPELL_RANK_AFTER = [10, 25] as const;
/** A spell's rank (1-3) for a hero of this level: it grows as the hero outlevels it. 0 for non-spells. */
export function spellRank(ab: Ability, heroLevel: number): 0 | 1 | 2 | 3 {
  if (!isSpell(ab)) return 0;
  const over = heroLevel - ab.lv;
  return over >= SPELL_RANK_AFTER[1] ? 3 : over >= SPELL_RANK_AFTER[0] ? 2 : 1;
}
/** 'Ember', 'Ember II', 'Ember III': a spell's name at this hero level (other abilities keep their name). */
export const rankedName = (ab: Ability, heroLevel: number) => ab.name + ['', '', ' II', ' III'][spellRank(ab, heroLevel)];

/** Assign late milestones separately so extending the ladder leaves the original unlock levels intact. */
function withAdvLevels(id: JobId) {
  const adv = ADVANCED[id];
  const levels = ADV_LEVELS[adv.abilities.length];
  const original = [...adv.abilities].sort((x, y) => x.tier - y.tier)
    .map((ab, i) => ({ ...ab, lv: levels[i] }));
  const lateLevels = [levels.length === 3 ? 50 : 45, 55, 65, 70];
  const late = LATE_ADVANCED[id].map((ab, i) => ({ ...ab, lv: lateLevels[i] }));
  return { ...adv, abilities: [...original, ...late] };
}
export const JOBS: Job[] = JOB_IDS.map(id => {
  const d = DEFS[id];
  return { id, ...d, perk: d.perkKind >= 0 ? (PERKS as readonly string[])[d.perkKind] as string : 'Keeps the party alive', adv: withAdvLevels(id), magic: MAGIC[id] ?? NO_MAGIC };
});

/** Class change requirements (docs §12): renown and hero levels, plus the trial quest or a later renown. */
export const CLASS_CHANGE = {
  renown: 5, heroLevel: 25,
  quest: 'quest:proof_of_courage', questTitle: 'Proof of Courage', questOrRenown: 8,
  /** Promotion bonuses: attack, HP, speed, and extra gear upgrade levels on the hero's rows. */
  atk: 1.25, hp: 1.3, spd: 1.05, gearCap: 12,
} as const;

/** 'a Knight' / 'an Evoker'. */
export const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

export const JOB_INDEX: Record<JobId, number> = Object.fromEntries(JOB_IDS.map((id, i) => [id, i])) as Record<JobId, number>;
export const STARTING_JOBS: JobId[] = JOBS.filter(j => j.starting).map(j => j.id);
/** Highest milestone tier (base abilities); used for the job-mastery attack bonus. */
export const JOB_TIER_MAX = 8;
/** New-game party (hero order Mira, Alden, Tavi, Iona). */
export const NEW_PARTY: JobId[] = ['warrior', 'thief', 'whitemage', 'blackmage'];
export const ARMOR_CLASS_DAMAGE = { heavy: 0.8, light: 1, robe: 1.15 } as const;

export const jobOf = (index: number): Job => JOBS[index] ?? JOBS[0];
export const isJobId = (v: unknown): v is JobId => typeof v === 'string' && (JOB_IDS as readonly string[]).includes(v);

/** Quest flags that unlock jobs, for the quest generator. */
export const JOB_QUEST_FLAGS = JOBS.filter(j => j.unlock?.quest).map(j => ({ flag: j.unlock!.quest!, job: j.id, title: j.unlock!.questTitle ?? j.name }));

/**
 * Normalise a job id from other modules: accepts the canonical ids ('whitemage') and the
 * snake_case spelling other threads use ('white_mage', 'dark_knight'), case-insensitive.
 */
export function toJobId(v: unknown): JobId | null {
  if (typeof v !== 'string') return null;
  const s = v.toLowerCase().replace(/[\s_-]/g, '');
  return isJobId(s) ? s : null;
}
/** The snake_case spelling of each job id (for quests/analytics docs). */
export const JOB_SNAKE_IDS: Record<JobId, string> = Object.fromEntries(JOBS.map(j => [j.id, j.name.toLowerCase().replace(/\s+/g, '_')])) as Record<JobId, string>;
