// A castle fixture for the castle-life tests: the keeps of a world seed, the contract's wish lists as written
// there, and a keep with one feature of every kind (the map castle-build is making, in small).
import assert from 'node:assert/strict';
import { castleOf, REGION_COUNT } from '../src/bigworld/gen';
import { distances, passable, planInterior, SOLID, type Floor, type InteriorPlan } from '../src/bigworld/interior';
import { keepCtx, type KeepCtx } from '../src/bigworld/castle-life';

/** Intact castles of a world seed, with their plans. */
export function castles(seed: number, n = 99): { plan: InteriorPlan; id: string; name: string; region: number }[] {
  const out: { plan: InteriorPlan; id: string; name: string; region: number }[] = [];
  for (let id = 0; id < REGION_COUNT && out.length < n; id++) {
    const c = castleOf(seed, id);
    if (!c || c.ruined) continue;
    out.push({ plan: planInterior(seed, { id: `c:${id}`, kind: 'castle', name: c.name, region: id }, 3, id % 10, c)!, id: `c:${id}`, name: c.name, region: id });
  }
  return out;
}
export const HEROES = ['Mira', 'Alden', 'Tavi', 'Iona'];
export const ctxOf = (plan: InteriorPlan, f: Floor, day = 100): KeepCtx => keepCtx(plan, f.keep!, day, 14, HEROES);

/** The contract's wish lists, spelled as written there. */
export const CONTRACT_ROOMS = ['armory', 'barracks', 'stables', 'observatory', 'laboratory', 'war-room', 'bedchamber', 'nursery', 'ballroom', 'music-room', 'trophy-hall', 'vault',
  'wine-cellar', 'pantry', 'bathhouse', 'menagerie', 'aviary', 'greenhouse', 'hedge-maze', 'well-room', 'cistern', 'forge', 'scriptorium', 'map-room', 'guest-rooms', 'servants-hall',
  'laundry', 'oubliette', 'portrait-gallery', 'shrine', 'tomb of the founder', "wizard's tower", 'clock-tower', 'rampart walk', "smuggler's dock", 'ice garden', 'moon pool', 'sun court',
  'summoning circle', 'throne', 'hall', 'gallery', 'garden', 'courtyard', 'gatehouse', 'tower', 'treasury', 'kitchen', 'library', 'chapel', 'crypt', 'dungeon', 'solar', 'secret'];
export const CONTRACT_FEATURES = ['telescope', 'cauldron', 'map-table', 'harp', 'mirror', 'portrait', 'armor-stand', 'lever', 'bookcase', 'clock', 'bell', 'cage', 'fountain', 'statue', 'sarcophagus',
  'cask', 'loom', 'anvil', 'orrery', 'globe', 'chessboard', 'throne-small', 'cradle', 'well', 'trapdoor', 'ladder', 'balcony', 'pigeon-loft', 'kennel', 'falcon-perch', 'trophy', 'weapon-rack',
  'treasure-pile', 'strongbox', 'crystal', 'summoning-circle', 'ice-statue', 'moon-pool', 'sundial'];
export const CONTRACT_ROLES = ['jester', 'cook', 'maid', 'steward', 'astronomer', 'court-wizard', 'alchemist', 'jailer', 'prisoner', 'squire', 'page', 'falconer', 'gardener', 'minstrel', 'chaplain',
  'nurse', 'prince', 'princess', 'ghost', 'guest', 'spy'];
/** A line fits a speech bubble (27 characters a row, 5 rows) and has no placeholder left in it. */
export const fits = (line: string, what: string) => {
  assert.ok(line.length > 8 && line.length <= 135, `${what}: fits a bubble (${line.length}): ${line}`);
  assert.ok(!/[{}]|undefined|NaN/.test(line), `${what}: nothing unfilled: ${line}`);
};

/**
 * A keep with exactly these features in place of its own (one of every kind in the contract by default), spread over
 * its rooms on open cells, each with its stop; and a jester to talk to. For checking every kind, and far more of them
 * than any real keep has.
 */
export function withFeatures(f0: Floor, kinds: string[] = CONTRACT_FEATURES): Floor {
  const f: Floor = { ...f0, tiles: f0.tiles.slice(), npcs: f0.npcs.map(n => ({ ...n })), stops: f0.stops.filter(s => s.kind !== 'feature').map(s => ({ ...s })), features: [],
    ...(f0.keep ? { keep: { ...f0.keep, links: [] } } : {}) };
  const d = distances(f, f.start);
  const used = new Set<number>([...f.stops.map(s => s.at.y * f.w + s.at.x), ...f.npcs.map(n => n.at.y * f.w + n.at.x), ...(f.spots ?? []).map(s => s.at.y * f.w + s.at.x)]);
  const rooms = f.rooms!.map((r, i) => ({ r, i })).filter(o => !o.r.hidden && o.r.kind !== 'gatehouse');
  const exit = f.stops.pop()!;
  const cellIn = (room: number) => {
    const r = f.rooms![room];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const i = y * f.w + x;
      if (passable(f, x, y) && d[i] >= 0 && !used.has(i) && !SOLID[f.tiles[i]]) { used.add(i); return { x, y }; }
    }
    return null;
  };
  kinds.forEach((kind, k) => {
    let room = -1, at: { x: number; y: number } | null = null;
    for (let j = 0; j < rooms.length && !at; j++) { room = rooms[(k * 11 + 3 + j) % rooms.length].i; at = cellIn(room); }
    if (!at) return;
    f.features!.push({ kind, at, room });
    f.stops.push({ kind: 'feature', feature: f.features!.length - 1, room, at });
  });
  const hall = f.rooms!.findIndex(r => r.kind === 'hall'), jat = cellIn(hall);
  if (jat) { f.npcs.push({ role: 'jester' as never, name: 'Motley', at: jat }); f.stops.push({ kind: 'talk', npc: f.npcs.length - 1, room: hall, at: jat }); }
  f.stops.push(exit);
  return f;
}

