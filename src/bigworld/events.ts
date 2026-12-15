// World event bus (for optional modules such as quests). Pure: no DOM, never throws into the game.
export interface WorldEvents {
  kill: { monsterType: string; regionId: number; dangerTier: number; atSea: boolean; size: number; /** [t416u] monsters/species.ts id */ species?: string };
  sea_monster_killed: { monsterType: string; regionId: number; dangerTier: number };
  region_entered: { regionId: number; name: string; biome: number; sea: boolean; level: number };
  landmark_reached: { id: string; kind: 'landmark' | 'island' | 'marvel'; name: string; regionId: number };
  town_arrived: { id: string; name: string; regionId: number; first: boolean; fastTravel: boolean };
  port_arrived: { id: string; name: string; regionId: number; first: boolean; fastTravel: boolean };
  dungeon_cleared: { id: string; name: string; regionId: number; theme?: string; floors?: number };
  dungeon_entered: { id: string; name: string; regionId: number; theme: string; floors: number; floor: number };
  dungeon_floor: { id: string; floor: number; floors: number };
  castle_visited: { id: string; name: string; regionId: number; ruler: string; first: boolean };
  /** castleId is the interior's POI id (a castle or a town). */
  npc_met: { castleId: string; role: 'ruler' | 'guard' | 'smith' | 'merchant' | 'sage' | 'villager' | 'innkeeper' | 'shopkeeper' | 'priest' | 'board' | 'quest' | 'local' | 'healer'; name: string };
  town_visited: { id: string; name: string; regionId: number; port: boolean };
  wreck_cleared: { id: string; name: string; regionId: number };
  retreat: { id: string };
  boss_defeated: { id: string; name: string; regionId: number; sea: boolean; level: number; dungeon?: string };
  ocean_crossed: { distance: number };
  /** Stuck-party safety net (world.ts checkUnstuck): stuck `secs` s, warped `hop` tiles from `from` to `to`. */
  party_unstuck: { secs: number; hop: number; regionId: number; from: [number, number, number]; to: [number, number, number] };
  /** A maker gave the party a vehicle (bigworld/vehicle-quests.ts): the canoe, ship or airship. */
  vehicle_unlocked: { id: 'canoe' | 'ship' | 'airship'; town: string };
  /**
   * The party was stopped for want of a vehicle (Todd 2026-12-12): the open sea without a ship, the
   * Molten Sea without the airship. quests/engine.ts issues that vehicle's quest (once) and fills in
   * `quest` (its title) and `town` (where the maker is), so the world's message can say so.
   */
  vehicle_blocked: { id: 'ship' | 'airship'; p: [number, number, number]; quest?: string; town?: string; tracked?: boolean; fresh?: boolean };
  shard_found: { id: string; name: string; counted: boolean; total: number };
  /** A place was heard of (world rev 7): it now shows on the Map as rumoured. */
  place_rumoured: { id: string; name: string; kind: string };
  /** [t399u] A wild group the party sized up: passed by, fled, or caught it (ambushed or not). `text` is the log line. */
  /** [t416u] A species met in battle (monsters/bestiary.ts): `first` shows the New monster! banner; `page` / `book` completed (gems paid). */
  monster_seen: { id: string; name: string; home: number; rank: 'local' | 'rare' | 'boss'; first: boolean; page?: { home: number; gems: number }; book?: { gems: number } };
  encounter: { name: string; choice: 'fight' | 'ignore' | 'avoid'; outcome: 'ignored' | 'fled' | 'caught' | 'ambushed' | 'touched'; text: string };
}
export type WorldEvent = keyof WorldEvents;
type Handler<K extends WorldEvent> = (e: WorldEvents[K]) => void;

export class EventBus {
  private handlers = new Map<WorldEvent, Set<Handler<WorldEvent>>>();

  /** Subscribe; returns an unsubscribe function. */
  on<K extends WorldEvent>(type: K, fn: Handler<K>) {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, set = new Set());
    set.add(fn as Handler<WorldEvent>);
    return () => { set!.delete(fn as Handler<WorldEvent>); };
  }

  emit<K extends WorldEvent>(type: K, e: WorldEvents[K]) {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of set) {
      try { (fn as Handler<K>)(e); } catch (err) { console.error(`world event ${type} handler failed`, err); }
    }
  }
}
