// World event bus (for optional modules such as quests). Pure: no DOM, never throws into the game.
export interface WorldEvents {
  kill: { monsterType: string; regionId: number; dangerTier: number; atSea: boolean; size: number };
  sea_monster_killed: { monsterType: string; regionId: number; dangerTier: number };
  region_entered: { regionId: number; name: string; biome: number; sea: boolean; level: number };
  landmark_reached: { id: string; kind: 'landmark' | 'island' | 'marvel'; name: string; regionId: number };
  town_arrived: { id: string; name: string; regionId: number; first: boolean; fastTravel: boolean };
  port_arrived: { id: string; name: string; regionId: number; first: boolean; fastTravel: boolean };
  dungeon_cleared: { id: string; name: string; regionId: number };
  wreck_cleared: { id: string; name: string; regionId: number };
  boss_defeated: { id: string; name: string; regionId: number; sea: boolean; level: number };
  ocean_crossed: { distance: number };
  shard_found: { id: string; name: string; counted: boolean; total: number };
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
