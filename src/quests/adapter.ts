// Narrow interfaces between the quest module and the rest of the game (docs/quests-design.md §5).
// The real adapters wrap the Big World `World` and economy.ts; tests use fakes.
import type { TalkHook } from './talk';
import { CHUNK, CHUNKS_PER_FACE, danger, generateChunk, type Chunk, type Poi, type Region } from '../bigworld/gen';
import type { JournalEntry } from '../bigworld/explore';
import type { EventBus } from '../bigworld/events';
import { tileOf, type V3 } from '../bigworld/sphere';
import { grantGear, grantGold, grantXp, rates, tierCap, type Game } from '../economy';
import { nameKnown } from '../bigworld/known-names';
import type { VehicleId } from '../bigworld/water';
import type { QuestCall } from '../bigworld/quest-visit';
/** Share of a minute of chest gold a quest pays per reward minute (t423u: gold is mostly chests). */
const QUEST_GOLD = 0.25;

export interface QuestWorld {
  readonly seed: number;
  pos(): V3;
  /** Dominant region id at the party. */
  region(): number;
  readonly regions: readonly Region[];
  /** Danger level at a point (design §4.1). */
  levelAt(p: V3): number;
  /** POIs in the (2r+1)² chunks around p (same cube face). */
  poisNear(p: V3, r: number): Poi[];
  journal(): readonly JournalEntry[];
  /** Already in the journal (discovered / looted). */
  isKnown?(id: string): boolean;
  /** The party knows its name: been there, or told of it (bigworld/known-names.ts). */
  nameKnown?(id: string): boolean;
  /** The party was told of a place (a notice it read): its name is known from now on. True when it was news. */
  heardOf?(id: string): boolean;
  readonly events: Pick<EventBus, 'on'>;
  getBias(): V3 | null;
  setBias(p: V3 | null): void;
  /** Free fast travel to a discovered town (UI only). */
  fastTravel?(id: string): boolean;
  /** "Walk there" (world rev 7): the party's destination, and setting it (the main story steers with it). */
  destination?(): StoryDest | null;
  setDestination?(d: StoryDest | null): void;
  /** Quest interiors (bigworld/quest-visit.ts): this place's live quest step completes inside it. */
  questGate?(id: string): boolean;
}

/** `armory`: a held stop at armory N's town (main story): the party walks in to shop (world.ts steerToDest). `vehicle`: a maker's town. */
export interface StoryDest { id: string; name: string; p: V3; /** A stop on a flight. */ stop?: object; story?: boolean; hold?: boolean; armory?: number; vehicle?: VehicleId; then?: { id: string; name: string; p: V3; hold?: boolean; armory?: number; vehicle?: VehicleId }[] }

export interface QuestEconomy {
  grantXp(g: Game, n: number): void;
  grantGold(g: Game, n: number): void;
  grantGear(g: Game, tier: number): { equipped: boolean; gold: number };
  /** XP and gold earned per minute at an encounter level. */
  perMinute(g: Game, level: number): { xp: number; gold: number };
  tierCap(level: number): number;
}

export const economyAdapter: QuestEconomy = {
  grantXp, grantGold,
  grantGear: (g, tier) => grantGear(g, tier),
  // t423u: quests pay XP at the minute rate but only a small purse of gold (gold is mostly chests).
  perMinute: (g, level) => { const r = rates(g, level); return { xp: r.xp * 60, gold: r.gold * 60 * QUEST_GOLD }; },
  tierCap,
};

/** POIs around p from the pure chunk generator (or a cache with the same signature). */
export function poisAround(seed: number, p: V3, r: number, chunk: (face: number, cx: number, cy: number) => Chunk = (f, x, y) => generateChunk(seed, f, x, y)) {
  const t = tileOf(p);
  const cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK);
  const out: Poi[] = [];
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      const x = cx + i, y = cy + j;
      if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
      out.push(...chunk(t.face, x, y).pois);
    }
  }
  return out;
}

/** The shape of World the adapter needs (kept structural so this file doesn't import world.ts). */
export interface WorldLike {
  readonly game: Game;
  readonly pos: V3;
  readonly region: number;
  readonly planet: { regions: Region[]; spawn: V3 };
  readonly chart: { chunk(face: number, cx: number, cy: number): Chunk };
  readonly explorer: { journal: JournalEntry[]; known(id: string): boolean; addRumour?(id: string): boolean };
  readonly events: EventBus;
  bias: V3 | null;
  fastTravel(id: string): boolean;
  readonly destination: StoryDest | null;
  setDestination(d: StoryDest | null): void;
  /** Town/castle interiors (big-world §2.10–2.11); absent on older worlds. */
  interiorHooks?: { talk?: TalkHook; questCalls?: (id: string) => QuestCall[]; questArrive?: (id: string) => QuestCall[]; questTargets?: () => { id: string; p: V3 }[] };
  /** Quest interiors: whether a place's live quest step completes inside it. */
  questGate?(id: string): boolean;
}

export function worldAdapter(w: WorldLike): QuestWorld {
  const seed = w.game.seed;
  return {
    seed,
    pos: () => w.pos,
    region: () => w.region,
    regions: w.planet.regions,
    levelAt: p => danger(seed, p, w.planet.spawn),
    poisNear: (p, r) => poisAround(seed, p, r, (f, x, y) => w.chart.chunk(f, x, y)),
    journal: () => w.explorer.journal,
    isKnown: id => w.explorer.known(id),
    nameKnown: id => nameKnown(w.game, id),
    heardOf: id => w.explorer.addRumour?.(id) ?? false,
    events: w.events,
    getBias: () => w.bias,
    setBias: p => { w.bias = p; },
    fastTravel: id => w.fastTravel(id),
    destination: () => w.destination,
    setDestination: d => w.setDestination(d),
    ...(w.questGate ? { questGate: (id: string) => w.questGate!(id) } : {}),
  };
}
