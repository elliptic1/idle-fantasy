// Music director: turns game state (MusicContext) into a theme choice, an
// energy level and a transition style, with hysteresis so the music never
// flip-flops at region borders or between back-to-back fights (battle music starts at once).
// Pure (time is passed in), so it is unit-tested.

import type { ThemeId } from './types';
import type { TransitionKind } from './engine';
import { baseTheme, isRegion, splitVariant, variantId } from './variants';

export type BattleKind = 'normal' | 'elite' | 'sea' | 'guardian' | 'seaGuardian';
/** The lands (bigworld/music-context.ts landFor): each has a walking theme of its own. */
export type LandId = 'homeland' | 'wildmarch' | 'oldkingdoms' | 'fallen' | 'strange' | 'lastdark' | 'isles';

export interface MusicContext {
  /** Which screen is up. 'world' = exploring. */
  scene: 'title' | 'prologue' | 'camp' | 'world' | 'town' | 'castle' | 'dungeon';
  /** Interior tileset from big-world (cave, ruins, ice, volcano, tower, wreck, haunted, castle, town, port). */
  theme?: string | null;
  /** Interior floor (0-based) and depth; deeper floors raise the danger layers. */
  floor?: number;
  depth?: number;
  /** Region index (1.0 regions 0..9) or a biome/area name ('meadow', 'forest', 'ocean', ...). */
  area: number | string;
  /** Biome palette index/name if different from area (big-world regions carry a palette). */
  biome?: number | string;
  /** 0..1 danger near the party (e.g. clamp((encounterLevel - partyPower + 1) / 3)). */
  danger: number;
  atSea: boolean;
  inTown: boolean;
  /** Town is a port (only meaningful with inTown). */
  port: boolean;
  inDungeon: boolean;
  /** Inside a Dread zone (Maelstrom waters when atSea). */
  dread: boolean;
  inBattle: boolean;
  /** Up in the airship (big-world airship.ts): the soaring flight theme plays until it lands. */
  flying?: boolean;
  battleKind: BattleKind;
  /** Guardian / boss fight (legacy flag; same as battleKind 'guardian'). */
  boss: boolean;
  /** Wide border band between areas: `to` is the neighbouring area/biome
   *  (index or name, like `area`) and `mix` 0..1 how far the party is toward
   *  it (0 = fully in `area`, 1 = fully in `to`). null/omitted = no border. */
  blend?: { to: number | string; mix: number } | null;
  /** Weather at the party (t390u): while it rains outdoors the area music gives way to the rain. */
  weather?: 'clear' | 'rain';
  /** This rainy spell plays the soft rain theme instead of rain alone (audio.ts ducks the rest). */
  rainTheme?: boolean;
  /** 0..1 how dark it is at the party (world.ts light.night): region themes play their night
   *  version past NIGHT_ON and go back to day below NIGHT_OFF. */
  night?: number;
  /** Settings → Battle music (default on). Off: no battle or guardian themes at all; the area's tune
   *  (day or night version) simply keeps playing through every fight, at its calm energy. */
  battleMusic?: boolean;
  peacefulView?: boolean;
  /** The land the party walks in (Todd 2026-12-17). Out walking, its theme and the biome's take turns,
   *  one whole loop each; the Last Dark plays only its own. */
  land?: LandId | null;
  /** Set by the Director: the land's theme has the turn (not the biome's). */
  landTurn?: boolean;
}

export const DEFAULT_CONTEXT: MusicContext = {
  scene: 'title', area: 0, danger: 0, atSea: false, inTown: false, port: false,
  inDungeon: false, dread: false, inBattle: false, battleKind: 'normal', boss: false, blend: null,
};

/** 1.0 region / big-world biome palette order. */
export const BIOME_THEMES: ThemeId[] = [
  'meadow', 'forest', 'desert', 'swamp', 'snow', 'volcanic', 'shoals', 'steppe', 'crater', 'veil',
  // Climates (2026-12-14), the nearest theme until they have their own: jungle, red rock, canyons, snowy peaks, cold coast.
  'forest', 'desert', 'steppe', 'snow', 'shoals',
];

const ALIASES: Record<string, ThemeId> = {
  meadow: 'meadow', grassland: 'meadow', plains: 'meadow', downs: 'meadow', sunpetal: 'meadow',
  forest: 'forest', woods: 'forest', briarwood: 'forest',
  desert: 'desert', dunes: 'desert', sand: 'desert', amber: 'desert',
  swamp: 'swamp', fen: 'swamp', marsh: 'swamp', moonfen: 'swamp',
  snow: 'snow', ice: 'snow', tundra: 'snow', rimecrest: 'snow',
  volcanic: 'volcanic', ember: 'volcanic', ash: 'volcanic', ashlands: 'volcanic', lava: 'volcanic',
  shoals: 'shoals', coast: 'shoals', beach: 'shoals', coral: 'shoals', glasscoral: 'shoals',
  steppe: 'steppe', skyspire: 'steppe', highlands: 'steppe',
  crater: 'crater', starfall: 'crater', star: 'crater',
  veil: 'veil', veilward: 'veil', rim: 'veil', mist: 'veil',
  ocean: 'ocean', sea: 'ocean', dread: 'dread', maelstrom: 'maelstrom',
  town: 'town', port: 'port', dungeon: 'dungeon',
};

export function areaTheme(area: number | string | undefined): ThemeId {
  if (typeof area === 'number' && Number.isFinite(area)) {
    const n = BIOME_THEMES.length;
    return BIOME_THEMES[((Math.floor(area) % n) + n) % n];
  }
  if (typeof area === 'string') {
    const k = area.toLowerCase().replace(/[^a-z]/g, ' ').trim().split(/\s+/);
    for (const w of k) if (ALIASES[w]) return ALIASES[w];
  }
  return 'meadow';
}

/** Theme for the world when not fighting. */
export function exploreTheme(c: MusicContext): ThemeId {
  if (c.inDungeon) return 'dungeon';
  // The airship's own theme while airborne (over sea, Dread and rain alike); a fight still takes over.
  if (c.flying) return 'airship';
  if (c.weather === 'rain' && c.rainTheme) return 'rain';
  if (c.inTown) return c.port ? 'port' : 'town';
  if (c.dread) return c.atSea ? 'maelstrom' : 'dread';
  if (c.atSea) return 'ocean';
  if (c.land && (c.land === 'lastdark' || c.landTurn)) return c.land;
  return areaTheme(c.biome ?? c.area);
}

/** Guardians keep their own themes; every other fight plays the battle version of the region's tune
 *  (the ocean's at sea). Places without a region tune (dungeons, towns, Dread) use the shared ones. */
export function battleTheme(c: MusicContext): ThemeId {
  const guardian = c.boss || c.battleKind === 'guardian' || c.battleKind === 'seaGuardian';
  const sea = c.atSea || c.battleKind === 'sea' || c.battleKind === 'seaGuardian';
  if (guardian) return sea ? 'seaGuardian' : 'guardian';
  // Where the fight is, ignoring the rain and airship overlays.
  const place = exploreTheme({ ...c, rainTheme: false, flying: false });
  if (isRegion(place) && (!sea || place === 'ocean')) return variantId(place, 'battle');
  return sea ? 'seaBattle' : 'battle';
}

/** Any fight theme: the shared battle/guardian themes and every region's battle version. */
export function isBattleTheme(id: ThemeId): boolean {
  return BATTLE_THEMES.has(id) || splitVariant(id).kind === 'battle';
}

/** Night hysteresis on light.night (0 day .. 1 deep night): dusk and dawn never flap. */
export const NIGHT_ON = 0.6;
export const NIGHT_OFF = 0.35;

export interface Decision {
  theme: ThemeId;
  energy: number;
  transition: TransitionKind;
  /** 0.4..1 texture fullness: themes thin out toward a border handover. */
  presence: number;
}

/** Border hysteresis: hand over at mix 0.6, hand back below 0.4. */
export const BLEND_OUT = 0.6;
export const BLEND_BACK = 0.4;

/** Texture fullness across a border band: full at either side, thinnest
 *  (0.4) through the 0.4..0.6 handover zone, so the outgoing theme leaves
 *  thin and the incoming one arrives thin and fills in. Continuous in mix. */
export function presenceFor(mix: number): number {
  return 0.4 + 0.6 * Math.max(0, Math.min(1, (Math.abs(mix - 0.5) - 0.1) / 0.3));
}

/** Todd 2026-12-11 ("the fight music is always really late to start"): every fight switches to the
 *  battle theme the moment it begins. This used to be 9 s (short fights kept the area theme), so most
 *  fights never got battle music and the rest got it late. Kept as an exported 0 so tests pin it. */
export const BATTLE_THEME_AFTER = 0;
/** After a fight ENDS the battle theme holds this long before the area theme resumes, so fights
 *  chained back to back (the next foe a few steps on) stay on the battle music instead of flapping.
 *  The START is never delayed. */
export const BATTLE_HOLD = 4;
/** A new area must persist this long before the theme changes. */
export const AREA_SETTLE = 2.5;

export class Director {
  private current: ThemeId | null = null;
  private battleSince: number | null = null;
  private pending: { theme: ThemeId; since: number } | null = null;
  private inBattleTheme = false;
  /** When the last fight ended (for BATTLE_HOLD), or null while fighting / long after. */
  private battleEnded: number | null = null;
  /** The battle theme the last fight chose, kept through the hold. */
  private heldBattle: ThemeId | null = null;
  /** The exploration theme where the last fight happened: the hold only applies there. */
  private fightPlace: ThemeId | null = null;
  /** Night version of the region themes (with hysteresis). */
  private night = false;
  /** Land/biome turns: the land's theme has the turn, the walking tune whose loop is being counted,
   *  and how long it has played (fights and towns pause the count, they do not reset it). */
  private landTurn = false;
  private land: LandId | null = null;
  private walkBase: ThemeId | null = null;
  private walked = 0;
  private lastNow: number | null = null;

  /** `loopSec`: one loop of a theme in seconds (audio.ts: the compiled score); the default never rotates. */
  constructor(private readonly loopSec: (id: ThemeId) => number = () => Infinity) {}

  update(raw: MusicContext, now: number): Decision {
    const dt = this.lastNow === null ? 0 : Math.max(0, Math.min(1, now - this.lastNow));
    this.lastNow = now;
    const land = raw.land ?? null;
    // A new land announces itself: its own theme takes the next turn.
    if (land !== this.land) { this.land = land; this.landTurn = !!land; this.walked = 0; }
    const c = { ...normalizeContext(raw), landTurn: this.landTurn };
    const dark = c.night ?? 0;
    if (!this.night && dark >= NIGHT_ON) this.night = true;
    else if (this.night && dark <= NIGHT_OFF) this.night = false;
    // Battle music off (Todd 2026-12-14: "the normal music is nice and puts me to sleep"): a fight is
    // not a music event at all, so nothing switches, stings or gets louder.
    const battling = c.scene === 'world' && c.inBattle && c.battleMusic !== false && !c.peacefulView;
    if (battling && this.battleSince === null) this.battleSince = now;
    if (!battling && this.battleSince !== null) { this.battleSince = null; this.battleEnded = now; }
    if (battling) this.battleEnded = null;
    if (battling) this.fightPlace = exploreTheme(c);
    // A fight that just ended keeps the battle theme for BATTLE_HOLD, as long as the party is still
    // where it fought (a scene or place change, e.g. leaving a dungeon after its boss, is not held).
    const holding = !battling && c.scene === 'world' && c.battleMusic !== false && !c.peacefulView && this.inBattleTheme && this.battleEnded !== null
      && now >= this.battleEnded && now - this.battleEnded < BATTLE_HOLD && exploreTheme(c) === this.fightPlace;
    const guardian = battling && (c.boss || c.battleKind === 'guardian' || c.battleKind === 'seaGuardian');
    const fight = battling && this.battleSince !== null && now - this.battleSince >= BATTLE_THEME_AFTER;
    let energy = Math.max(0, Math.min(1, c.danger || 0));
    // Each floor down adds a little weight (up to +0.4).
    if (c.inDungeon) energy = Math.max(energy, Math.min(0.4, 0.08 * Math.max(c.floor ?? 0, c.depth ?? 0)));
    if (battling || holding) energy = Math.max(energy, 0.55);

    let want: ThemeId;
    let kind: TransitionKind = 'bar';
    let presence = 1;
    let blended = false;
    if (c.scene !== 'world') {
      want = c.scene as ThemeId; // normalized: title | prologue | camp
    } else if (guardian || fight) {
      want = battleTheme(c);
      kind = 'stinger';
      this.heldBattle = want;
    } else if (holding && this.heldBattle) {
      want = this.heldBattle;
      kind = 'stinger';
    } else {
      want = exploreTheme(c);
      if (this.inBattleTheme) kind = 'resume';
      const b = c.blend;
      // The border hysteresis compares places, so a night version counts as its region.
      const cur = this.current && !this.inBattleTheme ? baseTheme(this.current) : this.current;
      if (b && Number.isFinite(b.mix)) {
        const mix = Math.max(0, Math.min(1, b.mix));
        const home = want;
        const other = exploreTheme({ ...c, area: b.to, biome: undefined });
        if (other !== home) {
          blended = true;
          if (cur === home) want = mix >= BLEND_OUT ? other : home;
          else if (cur === other) want = mix <= BLEND_BACK ? home : other;
          else want = mix >= 0.5 ? other : home;
          presence = presenceFor(mix);
        }
      }
      if (this.night && isRegion(want)) want = variantId(want, 'night');
      // Day <-> night in the same region: the same tune, crossfaded on a bar line.
      if (!this.inBattleTheme && this.current && this.current !== want && baseTheme(this.current) === baseTheme(want)) kind = 'fade';
    }

    if (want === this.current) {
      this.pending = null;
      this.countTurn(c, want, dt);
      return { theme: want, energy, transition: kind, presence };
    }
    // Area changes settle before switching; scene changes, battles and
    // returns from battle are immediate.
    // A blend weight already carries its own hysteresis, so it hands over at once.
    // Entering/leaving towns, ports and interiors is a discrete event (no border to flicker on).
    // Taking off and landing are discrete too: the flight theme crossfades in and out at once.
    const discrete = INTERIORS.has(want) || (this.current !== null && INTERIORS.has(this.current)) || want === 'airship' || this.current === 'airship';
    const immediate = blended || discrete || c.scene !== 'world' || kind !== 'bar' || this.current === null || !BIOME_OR_PLACE.has(baseTheme(this.current));
    if (!immediate) {
      if (!this.pending || this.pending.theme !== want) this.pending = { theme: want, since: now };
      if (now - this.pending.since < AREA_SETTLE) {
        return { theme: this.current!, energy, transition: 'bar', presence };
      }
    }
    this.pending = null;
    this.current = want;
    this.inBattleTheme = isBattleTheme(want);
    return { theme: want, energy, transition: kind, presence };
  }
  /** Count the walking tune's playing time; after one whole loop the other of land/biome gets the turn. */
  private countTurn(c: MusicContext, playing: ThemeId, dt: number): void {
    if (c.scene !== 'world' || isBattleTheme(playing)) return;
    // Only where the land and the biome would play different tunes (not at sea, in town, in the Last Dark...).
    if (exploreTheme({ ...c, landTurn: true }) === exploreTheme({ ...c, landTurn: false })) return;
    const base = baseTheme(playing);
    if (base !== this.walkBase) { this.walkBase = base; this.walked = 0; }
    this.walked += dt;
    if (this.walked >= this.loopSec(playing)) { this.landTurn = !this.landTurn; this.walked = 0; }
  }
}

const BATTLE_THEMES = new Set<ThemeId>(['battle', 'seaBattle', 'guardian', 'seaGuardian']);
const LAND_THEMES: ThemeId[] = ['homeland', 'wildmarch', 'oldkingdoms', 'fallen', 'strange', 'lastdark', 'isles'];
const BIOME_OR_PLACE = new Set<ThemeId>([...BIOME_THEMES, ...LAND_THEMES, 'ocean', 'dread', 'maelstrom', 'town', 'port', 'dungeon']);

const INTERIORS = new Set<ThemeId>(['town', 'port', 'dungeon']);
const SCENES = new Set(['title', 'prologue', 'camp', 'world']);

/** Accept big-world's interior scenes ('town', 'castle', 'dungeon') and any
 *  unknown scene safely: they are places in the world, never silence. */
export function normalizeContext(c: MusicContext): MusicContext {
  const scene = c.scene as string;
  if (SCENES.has(scene)) return c;
  if (scene === 'town') {
    return { ...c, scene: 'world', inTown: true, port: c.port || c.theme === 'port', inDungeon: false };
  }
  if (scene === 'castle' || scene === 'dungeon') {
    // Castle and per-tileset interior themes are a planned follow-up; until
    // then every interior plays the dungeon theme.
    return { ...c, scene: 'world', inDungeon: true, inTown: false };
  }
  return { ...c, scene: 'world' };
}
