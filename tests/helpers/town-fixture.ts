// A small hand-made town floor for the town-life tests (town-venues, town-tour, companions): a main street up
// from the gate, a cross street, enterable venues with a keeper and a 'venue' stop each, the old kinds of place
// (inn, shop, church) with their own stops, and a handful of features. No generator involved.
import { T, type Building, type Feature, type Floor, type Npc, type Spot, type Stop, type TownTier } from '../../src/bigworld/interior';

export interface FixtureOpts { w?: number; h?: number; tier?: TownTier; venues?: string[]; features?: string[]; people?: string[] }
export const ALL_VENUES = ['tavern', 'weapons', 'magic', 'alchemist', 'bakery', 'guild', 'bank', 'stable', 'bathhouse', 'jeweler', 'tailor', 'fortune', 'theatre', 'mage', 'museum', 'post', 'herbalist', 'fishmonger', 'shipwright', 'mill', 'school',
  // town-build's further kinds (town-kinds.ts)
  'cartographer', 'hall', 'watch', 'butcher', 'carpenter', 'curios', 'warehouse', 'manor', 'crypt', 'lighthouse'];
export const ALL_FEATURES = ['statue', 'grave', 'crypt-door', 'sewer', 'stage', 'stall', 'notice', 'shrine', 'cart', 'bandstand', 'maypole', 'pond', 'bench', 'gallows-tree', 'signpost', 'ruin', 'beehive', 'cauldron',
  'crystal-ball', 'bounty-board', 'vault', 'trophy', 'telescope', 'cage', 'dock-crane', 'lighthouse-door', 'secret-door', 'trapdoor', 'well-rope',
  'pigeons', 'anvil', 'boat', 'pool', 'scarecrow', 'hull', 'globe', 'millstone', 'horse', 'gem-case', 'cell'];
export const ALL_ROLES = ['barkeep', 'bard', 'weaponsmith', 'wizard', 'alchemist', 'baker', 'guildmaster', 'banker', 'stablehand', 'fortune-teller', 'jeweler', 'tailor', 'actor', 'gravedigger', 'beggar', 'urchin', 'watchman',
  'fisher', 'sailor', 'farmer', 'child', 'elder', 'pilgrim', 'mystery',
  'patron', 'vendor', 'noble', 'curator', 'postmaster', 'herbalist', 'fishmonger', 'shipwright', 'miller', 'teacher', 'attendant', 'mapmaker', 'mayor', 'butcher', 'carpenter', 'pawnbroker', 'prisoner'];

/** Buildings in rows of 6x5 lots either side of the main street; features and people along the streets between. */
export function fixtureTown(o: FixtureOpts = {}): Floor {
  const venues = o.venues ?? ['tavern', 'mage', 'alchemist', 'bakery', 'guild', 'bank', 'herbalist'];
  const feats = o.features ?? ['statue', 'grave', 'crypt-door', 'sewer', 'notice', 'stall', 'telescope', 'bench'];
  const people = o.people ?? ['gravedigger', 'beggar', 'elder'];
  const kinds = ['inn', 'shop', 'church', ...venues];
  const rows = Math.ceil(kinds.length / 4);
  const W = o.w ?? 34, H = o.h ?? Math.max(16, 6 + rows * 8);
  const tiles = new Uint8Array(W * H).fill(T.Floor);
  for (let x = 0; x < W; x++) { tiles[x] = T.Wall; tiles[(H - 1) * W + x] = T.Wall; }
  for (let y = 0; y < H; y++) { tiles[y * W] = T.Wall; tiles[y * W + W - 1] = T.Wall; }
  const gx = W >> 1;
  tiles[(H - 1) * W + gx] = T.Up;
  for (let y = 1; y < H - 1; y++) { tiles[y * W + gx] = T.Road; tiles[y * W + gx - 1] = T.Road; }
  const buildings: Building[] = [], npcs: Npc[] = [], stops: Stop[] = [], features: Feature[] = [], spots: Spot[] = [];
  const OLD: Record<string, [Npc['role'], Stop['kind']]> = { inn: ['innkeeper', 'inn'], shop: ['shopkeeper', 'shop'], church: ['priest', 'church'] };
  kinds.forEach((kind, k) => {
    const row = Math.floor(k / 4), col = k % 4;
    const x0 = [2, 9, gx + 2, gx + 9][col], y0 = H - 9 - row * 8, w = 6, h = 5;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) tiles[y * W + x] = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1 ? T.BWall : T.Plank;
    const door = { x: x0 + 2, y: y0 + h - 1 };
    tiles[door.y * W + door.x] = T.Door;
    // A street along the fronts of each row.
    for (let x = 1; x < W - 1; x++) tiles[(y0 + h) * W + x] = T.Road;
    tiles[(y0 + 1) * W + x0 + 1] = T.Counter;
    const b = buildings.push({ kind: kind as Building['kind'], x: x0, y: y0, w, h, door, enter: true, name: `The ${kind}` }) - 1;
    const n = npcs.push({ role: (OLD[kind]?.[0] ?? 'villager') as Npc['role'], name: `the ${kind} keeper`, at: { x: x0 + 2, y: y0 + 1 } }) - 1;
    const at = { x: x0 + 2, y: y0 + 2 };
    stops.push(OLD[kind] ? { at, kind: OLD[kind][1] } : { at, kind: 'venue', building: b, npc: n });
    spots.push({ at, kind: 'shop', name: `inside the ${kind}`, district: 0 });
  });
  // Features and people stand on the grass just above the row streets, spread along them.
  const slots: { x: number; y: number }[] = [];
  for (let row = 0; row < rows + 1; row++) for (let x = 2; x < W - 2; x += 3) {
    const y = H - 3 - row * 8;
    if (y > 1 && tiles[y * W + x] === T.Floor && tiles[(y + 1) * W + x] !== T.BWall) slots.push({ x, y });
  }
  let si = 0;
  feats.forEach(kind => {
    const c = slots[si++ % slots.length];
    tiles[c.y * W + c.x] = T.Pillar;
    const i = features.push({ kind, at: c, stand: { x: c.x, y: c.y + 1 } }) - 1;
    stops.push({ at: { x: c.x, y: c.y + 1 }, kind: 'feature', feature: i });
  });
  people.forEach(role => {
    const c = slots[si++ % slots.length];
    const n = npcs.push({ role: role as Npc['role'], name: `a ${role}`, at: c }) - 1;
    stops.push({ at: c, kind: 'talk', npc: n });
  });
  spots.push({ at: { x: gx, y: 2 }, kind: 'well', name: 'by the old well', district: 0 }, { at: { x: 3, y: H - 3 }, kind: 'garden', name: 'in a garden', district: 0 });
  const start = { x: gx, y: H - 2 };
  stops.push({ at: { x: gx + 1, y: H - 4 }, kind: 'board' }, { at: start, kind: 'exit' });
  tiles[(H - 5) * W + gx + 1] = T.Board;
  return { w: W, h: H, tiles, start, up: { x: gx, y: H - 1 }, down: null, chests: [], miniBoss: null, boss: null, portal: null, npcs, stops, buildings, tier: o.tier ?? 'town', districts: [{ kind: 'market', name: 'Market', x: 1, y: 1, w: W - 2, h: H - 2 }], spots, features };
}
