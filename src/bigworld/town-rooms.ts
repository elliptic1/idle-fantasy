// Towns (town-gen.ts): the inside of every enterable building. Furniture that shows what the place is
// (interior-draw paints shelves, tables and hearths by the building's kind), back rooms behind a partition,
// cellar trapdoors and attic ladders with a chest, keepers behind their counters and customers before them,
// and the things to do there (Floor.features). Everything goes through Gen.put / Gen.npc, which never wall
// anything off, or through the template's own fixed rows (a counter always keeps its flap).
import { T, VILLAGERS, type Cell, type NpcRole } from './interior';
import { KINDS } from './town-kinds';
import type { Gen } from './town-gen';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Kinds whose main room is a shop front: shelves along the back, the keeper behind a counter. */
const SHOPS = new Set(['shop', 'armory', 'weapons', 'magic', 'alchemist', 'bakery', 'jeweler', 'tailor', 'post', 'herbalist', 'fishmonger', 'cartographer', 'butcher', 'carpenter', 'curios', 'bank']);
/** Kinds that may have a back room (storage, a bedroom, a study), when the building is wide enough. */
const BACK = new Set(['shop', 'armory', 'weapons', 'alchemist', 'bakery', 'tavern', 'inn', 'library', 'manor', 'house', 'guild', 'watch', 'curios', 'warehouse', 'magic', 'butcher']);

export function furnish(g: Gen, bi: number) {
  const b = g.buildings[bi], def = KINDS[b.kind], kind = b.kind;
  const { rnd, ri, pick, chance } = g;
  let x0 = b.x + 1, x1 = b.x + b.w - 2;
  const y0 = b.y + 1, y1 = b.y + b.h - 2, dx = b.door.x;
  const leftDoor = dx <= (x0 + x1) >> 1;
  const entry = { x: dx, y: y1 };
  g.hold(entry);
  const label = b.name ?? (kind === 'house' ? 'a house' : `the ${kind}`);
  const plank = (x: number, y: number) => g.get(x, y) === T.Plank;
  const inMain = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  /** A prop, if it blocks nothing. */
  const P = (x: number, y: number, t: number) => inMain(x, y) && g.put(x, y, t, v => v === T.Plank);
  /** A fixed part of the template (its walkway is by design). */
  const F = (x: number, y: number, t: number) => { if (!plank(x, y) || g.held(x, y) || g.occ[g.idx(x, y)]) return false; g.set(x, y, t); return true; };
  /** The nearest open floor of the room to a cell (the cell itself first). */
  const freeNear = (c: Cell, ok: (x: number, y: number) => boolean): Cell | null => {
    for (let r = 0; r <= 5; r++) for (let y = c.y - r; y <= c.y + r; y++) for (let x = c.x - r; x <= c.x + r; x++) {
      if (Math.abs(x - c.x) + Math.abs(y - c.y) === r && inMain(x, y) && plank(x, y) && !g.occ[g.idx(x, y)] && ok(x, y)) return { x, y };
    }
    return null;
  };
  /** The keeper at their place; never in a doorway or on a cell that has to stay clear. */
  const keeper = (at0: Cell, role?: NpcRole, title?: string) => {
    const k = def.keeper ?? ['villager', 'the owner'];
    const at = freeNear(at0, (x, y) => !g.held(x, y)) ?? at0;
    const i = g.npc(role ?? k[0], title ?? k[1], at, true);
    if (i >= 0 && b.keeper === undefined) b.keeper = i;
    return i;
  };
  /** The venue's stop and its spot. */
  const venue = (at0: Cell, npc: number) => {
    const at = g.blocked(at0.x, at0.y) ? freeNear(npc >= 0 ? g.npcs[npc].at : at0, () => true) ?? at0 : at0;
    g.hold(at);
    if (def.stop) g.stops.push({ at: { ...at }, kind: def.stop, building: bi, ...(npc >= 0 ? { npc } : {}) });
    if (def.spot) g.spot(at, def.spot, (def.where ?? 'inside {n}').replace('{n}', label));
  };
  const patrons = (n: number, role: NpcRole = 'patron', yMin = y0 + 1) => {
    for (let t = 0, made = 0; t < 30 && made < n; t++) {
      const c = { x: ri(x0, x1), y: ri(Math.min(yMin, y1), y1) };
      if (!plank(c.x, c.y) || (c.x === dx && c.y >= y1 - 1)) continue;
      if (g.npc(role, role === 'child' ? `Little ${g.name()}` : pick(VILLAGERS), c) >= 0) made++;
    }
  };
  const feat = (k: string, at: Cell, name: string, stand?: Cell, npc?: number) => g.feature(k, at, { name, building: bi, ...(stand ? { stand } : {}), ...(npc !== undefined ? { npc } : {}) });
  /** A cellar trapdoor or an attic ladder in a corner with a chest beside it (none once the town's chests are used up). */
  const ladder = (lx: number, ly: number, cellar: boolean, cx: number) => {
    if (!plank(lx, ly) || g.held(lx, ly) || !plank(cx, ly) || g.held(cx, ly)) return false;
    const ci = g.chest({ x: cx, y: ly });
    if (ci === undefined) return false;
    g.set(lx, ly, cellar ? T.Down : T.Stairs);
    g.spot({ x: lx, y: ly }, cellar ? 'cellar' : 'attic', cellar ? `down in the cellar of ${label}` : `up in the attic of ${label}`, ci);
    return true;
  };

  // ---- a back room behind a partition, on the side away from the door ----------------------------
  let room: { x0: number; x1: number } | null = null;
  const iw = x1 - x0 + 1, ih = y1 - y0 + 1;
  let secretRoom = false;
  if (BACK.has(kind) && iw >= 6 && ih >= 3 && (kind !== 'house' || chance(60))) {
    const rw = iw >= 7 && (kind === 'inn' || kind === 'manor' || kind === 'tavern') ? 3 : 2;
    const wallX = leftDoor ? x1 - rw : x0 + rw;
    const gapY = ih >= 5 && chance(50) ? y1 - 1 : y1;
    secretRoom = (kind === 'library' && chance(60)) || (kind === 'magic' && chance(50)) || (kind === 'curios' && chance(40)) || (kind === 'manor' && chance(25));
    for (let y = y0; y <= y1; y++) g.set(wallX, y, T.BWall);
    g.set(wallX, gapY, kind === 'watch' ? T.Locked : secretRoom ? T.Secret : T.Plank);
    g.hold({ x: wallX, y: gapY }); g.hold({ x: wallX - 1, y: gapY }); g.hold({ x: wallX + 1, y: gapY });
    room = leftDoor ? { x0: wallX + 1, x1 } : { x0, x1: wallX - 1 };
    if (leftDoor) x1 = wallX - 1; else x0 = wallX + 1;
    const rx0 = room.x0, rx1 = room.x1, outer = leftDoor ? rx1 : rx0, door = { x: wallX, y: gapY }, standOut = { x: leftDoor ? wallX - 1 : wallX + 1, y: gapY };
    const R = (x: number, y: number, t: number) => x >= rx0 && x <= rx1 && g.put(x, y, t, v => v === T.Plank);
    if (kind === 'watch') {
      // The lockup: somebody is in it, and the sergeant will not say why.
      R(outer, y0, T.Bed);
      const pi = g.npc('prisoner', pick(['a silent prisoner', 'a grinning prisoner', 'a prisoner who hums', 'a prisoner in a fine coat']), { x: outer, y: Math.min(y1, y0 + 2) }, true);
      feat('cell', door, 'the lockup', standOut, pi);
    } else if (secretRoom) {
      // A room that is not on any plan: a chest, a desk, dust.
      R(outer, y0, T.Shelf); R(outer, y1, T.Table);
      const ci = g.chest({ x: leftDoor ? rx0 : rx1, y: y0 });
      g.spot({ x: leftDoor ? rx0 : rx1, y: Math.min(y1, y0 + 1) }, 'hideout', `in a hidden room of ${label}`, ci);
      feat('secret-door', door, kind === 'library' ? 'a bookcase that swings' : 'a panel that gives', standOut);
    } else if (kind === 'inn' || kind === 'manor' || kind === 'house') {
      // Bedrooms.
      R(outer, y0, T.Bed); if (y1 - y0 >= 3) R(outer, y0 + 2, T.Bed);
      R(leftDoor ? rx0 : rx1, y0, T.Shelf);
      if (kind === 'inn') g.spot({ x: leftDoor ? rx0 : rx1, y: Math.min(y1, y0 + 1) }, 'backroom', `in a guest room of ${label}`);
      if (kind === 'manor' && chance(50)) { const ci = g.chest({ x: leftDoor ? rx0 : rx1, y: y1 }); if (ci !== undefined) g.spot({ x: leftDoor ? rx0 : rx1, y: y1 - 1 }, 'backroom', `in the bedchamber of ${label}`, ci); }
    } else if (kind === 'tavern') {
      // The back room: a card table, and now and then somebody who would rather not be seen.
      R(outer, y0 + 1, T.Table); R(outer, y0, T.Barrel);
      g.spot({ x: leftDoor ? rx0 : rx1, y: Math.min(y1, y0 + 2) }, 'backroom', `in the back room of ${label}`);
      if (chance(45)) { const mi = g.npc('mystery', 'a hooded stranger', { x: outer, y: Math.min(y1, y0 + 2) }); if (mi >= 0) g.stops.push({ at: g.npcs[mi].at, kind: 'talk', npc: mi }); }
      else if (plank(leftDoor ? rx0 : rx1, y0)) { g.set(leftDoor ? rx0 : rx1, y0, T.Down); feat('trapdoor', { x: leftDoor ? rx0 : rx1, y: y0 }, 'a trapdoor nailed shut'); }
    } else if (kind === 'guild') {
      // The guild's strongroom: trophies and the charter.
      R(outer, y0, T.Prop) && feat('trophy', { x: outer, y: y0 }, `the ${pick(['horn of a great stag', 'fang of the marsh wyrm', 'shield of the first master', 'banner from the old war'])}`);
      R(leftDoor ? rx0 : rx1, y0, T.Shelf);
    } else {
      // A store room: barrels and sacks, sometimes the way down to the cellar.
      R(outer, y0, T.Barrel); R(outer, y0 + 1, T.Barrel); R(leftDoor ? rx0 : rx1, y0, T.Shelf);
      if (chance(kind === 'warehouse' ? 70 : 35)) ladder(outer, y1, true, leftDoor ? rx0 : rx1);
      else if (kind === 'shop' || kind === 'warehouse') g.spot({ x: leftDoor ? rx0 : rx1, y: Math.min(y1, y0 + 1) }, 'backroom', `in the store room of ${label}`);
    }
  }
  // The side of the main room away from the door (the back room may have taken the far end of the house).
  const mw = x1 - x0 + 1, mcx = (x0 + x1) >> 1, far = dx - x0 >= x1 - dx ? x0 : x1, nearX = far === x0 ? x1 : x0;

  // ---- the main room ------------------------------------------------------------------------------
  if (SHOPS.has(kind)) {
    const hearth = kind === 'bakery' || kind === 'armory' || kind === 'weapons' || kind === 'alchemist';
    let stop: Cell, ki: number;
    if (ih >= 4) {
      for (let x = x0; x <= x1; x++) F(x, y0, hearth && x === far ? T.Hearth : kind === 'bank' && x === mcx ? T.Locked : T.Shelf);
      const flap = far;
      for (let x = x0; x <= x1; x++) if (x !== flap) F(x, y0 + 2, T.Counter);
      const kx = clamp(dx, flap === x0 ? x0 + 1 : x0, flap === x1 ? x1 - 1 : x1);
      ki = keeper({ x: kx, y: y0 + 1 });
      stop = { x: kx, y: y0 + 3 };
      if (kind === 'bank') feat('vault', { x: mcx, y: y0 }, 'the vault door', { x: mcx === flap ? mcx - 1 : mcx, y: y0 + 3 }, ki);
      if (kind === 'alchemist') feat('cauldron', { x: far, y: y0 }, 'a bubbling cauldron', { x: far, y: y0 + 3 }, ki);
    } else {
      const kx = clamp(dx, x0 + (mw >= 3 ? 1 : 0), x1 - (mw >= 3 ? 1 : 0));
      for (let x = x0; x <= x1; x++) if (x !== kx) F(x, y0, hearth && x === far ? T.Hearth : T.Counter);
      ki = keeper({ x: kx, y: y0 });
      stop = { x: kx, y: Math.min(y1, y0 + 1) };
      if (kind === 'alchemist') feat('cauldron', { x: far, y: y0 }, 'a bubbling cauldron', { x: far, y: y0 + 1 }, ki);
    }
    venue(stop, ki);
    // Wares on show along the side walls, and the odd thing each kind of shop has.
    const side = (t: number) => { for (const [sx, sy] of [[nearX, y1], [far, y1], [far, y1 - 1]] as const) if (sy > stop.y - 1 && !(sx === stop.x && sy === stop.y) && P(sx, sy, t)) return { x: sx, y: sy }; return null; };
    if (kind === 'magic') {
      const c = side(T.Table); if (c) feat('crystal-ball', c, 'a crystal ball', undefined, ki);
      const k2 = side(T.Prop); if (k2) feat('cage', k2, `a cage with ${pick(['something that glows', 'a two-headed newt', 'a sulking imp', 'a moth as big as a hat'])} in it`, undefined, ki);
    } else if (kind === 'curios') { const c = side(T.Prop); if (c) feat('cage', c, `a cage with ${pick(['a talking magpie', 'a very old tortoise', 'a cat that is not for sale'])} in it`, undefined, ki); side(T.Barrel); }
    else if (kind === 'post') { const c = side(T.Prop); if (c) feat('pigeons', c, 'the messenger birds', undefined, ki); }
    else if (kind === 'cartographer') { const c = side(T.Prop); if (c) feat('globe', c, 'a great globe', undefined, ki); side(T.Table); }
    else if (kind === 'jeweler') { const c = side(T.Table); if (c) feat('gem-case', c, 'a case of cut stones', undefined, ki); }
    else if (kind === 'weapons' || kind === 'armory') { side(T.Shelf); if (kind === 'weapons') { const c = side(T.Prop); if (c) feat('anvil', c, 'the grinding wheel', undefined, ki); } }
    else if (kind !== 'bank') { side(T.Barrel); if (chance(50)) side(T.Table); }
    if (chance(55)) patrons(1, 'patron', stop.y);
  } else if (kind === 'inn' || kind === 'tavern') {
    // A bar along the back with kegs behind it, tables in the room, the hearth in the corner.
    let ki: number, stop: Cell;
    if (ih >= 5 && kind === 'tavern') {
      for (let x = x0; x <= x1; x++) F(x, y0, x === nearX ? T.Hearth : T.Barrel);
      for (let x = x0; x <= x1; x++) if (x !== far) F(x, y0 + 2, T.Counter);
      const kx = clamp(dx, far === x0 ? x0 + 1 : x0, far === x1 ? x1 - 1 : x1);
      ki = keeper({ x: kx, y: y0 + 1 });
      stop = { x: kx, y: y0 + 3 };
    } else {
      const kx = far === x1 ? x1 - 1 : x0 + 1;
      F(kx - 1, y0, T.Counter); F(kx + 1, y0, T.Counter);
      F(nearX, y0, T.Hearth);
      ki = keeper({ x: kx, y: y0 });
      stop = { x: kx, y: y0 + 1 };
    }
    venue(stop, ki);
    for (const [tx, tyy] of [[nearX === x0 ? x0 + 1 : x1 - 1, y1 - 1], [mcx, y1 - 1], [far, y1]] as const) if (tyy > stop.y && !(tx === stop.x) && tx !== dx) P(tx, tyy, T.Table);
    if (kind === 'tavern') {
      const bi2 = g.npc('bard', `${pick(['Minstrel', 'Fiddler', 'Piper', 'Songbird'])} ${g.name()}`, { x: nearX, y: Math.max(stop.y, y1 - 2) });
      if (bi2 >= 0) g.stops.push({ at: g.npcs[bi2].at, kind: 'talk', npc: bi2 });
      patrons(ri(2, 3), 'patron', stop.y);
    } else {
      patrons(ri(1, 2), 'patron', stop.y);
      if (!room) ladder(far, y1, false, far === x1 ? x1 - 1 : x0 + 1);
    }
  } else if (kind === 'church') {
    const cx = clamp(dx, x0 + 1, x1 - 1);
    F(cx, y0, T.Altar);
    P(x0, y0, T.Statue); P(x1, y0, T.Statue);
    const roomy = ih >= 3;
    // Pews either side of the aisle.
    if (roomy) for (let y = y0 + 2; y <= y1 - (ih >= 5 ? 1 : 0); y += ih >= 5 ? 1 : 2) for (let x = x0; x <= x1; x++) if (Math.abs(x - cx) >= 1 && y !== y0 + 2 - 0 && (y - y0) % 2 === (ih >= 5 ? 1 : 0)) F(x, y, T.Counter);
    const ki = keeper(roomy ? { x: cx, y: y0 + 1 } : { x: cx === x0 ? cx + 1 : cx - 1, y: y0 });
    venue({ x: cx, y: Math.min(y1, y0 + 2) }, ki);
    if (ih >= 5 && chance(60)) patrons(1, 'pilgrim', y1 - 1);
  } else if (kind === 'library' || kind === 'school') {
    // Shelves to walk along (books.ts reads at the cell below a shelf), a desk, a reading table.
    for (let x = x0; x <= x1; x++) F(x, y0, T.Counter);
    if (ih >= 5 && kind === 'library') for (let x = x0 + 1; x <= x1 - 1; x++) if (x !== mcx) F(x, y0 + 2, T.Counter);
    if (kind === 'school') { for (let y = y0 + 2; y <= y1 - 1; y += 2) for (let x = x0 + 1; x <= x1 - 1; x += 2) if (x !== dx) P(x, y, T.Table); }
    const sx = far, sy = kind === 'school' ? y0 + 1 : y1;
    const ki = keeper({ x: sx, y: sy });
    const at = { x: sx + (sx === x1 ? -1 : 1), y: sy };
    venue(at, ki);
    if (kind === 'library') { if (ih >= 4) P(nearX, y1 - 1, T.Table); if (chance(50)) patrons(1, 'patron', ih >= 4 ? y1 - 1 : y1); }
    else patrons(ri(2, 3), 'child', y0 + 2);
  } else if (kind === 'house' || kind === 'manor') {
    const who = kind === 'manor' ? g.npc('noble', `${pick(['Lady', 'Lord', 'Dame', 'Sir'])} ${g.name()}`, { x: far, y: y1 }) : g.npc('villager', pick(VILLAGERS), { x: far, y: y1 });
    if (b.locked) {
      // The house nobody has been into for years: a chest, and dust (its secret spot only counts once unlocked).
      const cx = far === x0 ? x0 + 1 : x1 - 1, ci = g.chest({ x: cx, y: y0 });
      if (g.unlocked) g.spot({ x: cx, y: Math.min(y1, y0 + 1) }, 'secret', 'behind the old locked door', ci);
      P(far, y0, T.Shelf); P(nearX, y0, T.Bed);
      return;
    }
    void who;
    if (mw >= 3 && ih >= 3) {
      P(mcx, y0, T.Hearth);
      if (!room) P(nearX, y0, T.Bed);
      if (ih >= 3 && mw >= 4) P(mcx + (mcx === dx ? 1 : 0), y0 + 2 <= y1 - 1 ? y0 + 2 : y0 + 1, T.Table);
      if (kind === 'manor') { P(nearX, y1, T.Shelf); for (let y = y0 + 1; y <= y1; y++) if (plank(dx, y)) g.set(dx, y, T.Rug); }
    } else P(nearX, y0, T.Bed);
    if (kind === 'house' && !room && chance(45) && ih >= 2) { const cellar = (rnd() & 1) === 0; ladder(far, y0, cellar, far === x0 ? x0 + 1 : x1 - 1); }
  } else if (kind === 'guild') {
    // The hall: the bounty board on the back wall, trophies, the map table, the master at a desk.
    F(mcx, y0, T.Prop);
    const kx = far === x1 ? x1 - 1 : x0 + 1;
    F(kx, y0 + 1, T.Counter);
    const ki = keeper({ x: kx, y: y0 });
    venue({ x: kx, y: y0 + 2 }, ki);
    feat('bounty-board', { x: mcx, y: y0 }, 'the bounty board', { x: mcx, y: y0 + 1 }, ki);
    if (P(nearX, y0, T.Prop)) feat('trophy', { x: nearX, y: y0 }, `the ${pick(['skull of a cave bear', 'claw of the bog troll', 'broken blade of a giant', 'tooth of something very large'])}`, undefined, ki);
    P(mcx, y1 - 1, T.Table); P(mcx - 1, y1 - 1, T.Table);
    patrons(ri(1, 2), 'patron', y0 + 2);
  } else if (kind === 'stable') {
    // Stalls along the back: horses with hay between, a trough by the door.
    for (let x = x0; x <= x1; x++) F(x, y0, (x - x0) % 2 ? T.Hay : T.Prop);
    const ki = keeper({ x: far, y: y1 });
    venue({ x: far + (far === x1 ? -1 : 1), y: y1 }, ki);
    const hx = x0 + (mw > 2 ? 2 : 0);
    feat('horse', { x: hx, y: y0 }, `${pick(['Bramble', 'Old Thunder', 'Daisy', 'Pepper', 'Duke', 'Moss'])} the ${pick(['cart horse', 'grey mare', 'pony', 'plough horse'])}`, { x: hx, y: y0 + 1 }, ki);
    P(nearX, y1, T.Barrel);
  } else if (kind === 'bathhouse') {
    // The pool takes the middle of the room; benches along the back.
    for (let y = y0 + 1; y <= y1 - 1; y++) for (let x = x0 + 1; x <= x1 - 1; x++) if (!g.held(x, y) && plank(x, y)) g.set(x, y, T.Hazard);
    P(x0, y0, T.Bench); P(x1, y0, T.Bench);
    const ki = keeper({ x: far, y: y1 });
    venue({ x: far + (far === x1 ? -1 : 1), y: y1 }, ki);
    feat('pool', { x: mcx, y: y1 - 1 }, 'the warm pool', { x: mcx === dx ? mcx + 1 : mcx, y: y1 }, ki);
  } else if (kind === 'theatre') {
    // The stage across the back, benches before it, an aisle down the middle.
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y0 + 1; y++) if (plank(x, y)) g.set(x, y, T.Stage);
    const ki = keeper({ x: mcx, y: y0 }, 'actor', `${g.name()} the player`);
    for (let y = y0 + 3; y <= y1 - 1; y++) for (let x = x0; x <= x1; x++) if (x !== dx && x !== nearX) F(x, y, T.Bench);
    venue({ x: dx, y: y0 + 2 }, ki);
    feat('stage', { x: mcx, y: y0 + 1 }, 'the stage', { x: mcx, y: y0 + 2 }, ki);
    const a2 = g.npc('actor', `${g.name()} the understudy`, { x: mcx + 2 <= x1 ? mcx + 2 : mcx - 2, y: y0 + 1 }); void a2;
  } else if (kind === 'mage') {
    // The wizard's tower: books, a telescope, a circle on the floor, a ladder up.
    for (let x = x0; x <= x1; x++) F(x, y0, x === far ? T.Prop : T.Shelf);
    const ki = keeper({ x: mcx, y: y0 + 1 });
    for (let y = y0 + 2; y <= Math.min(y1 - 1, y0 + 3); y++) for (let x = x0 + 1; x <= x1 - 1; x++) if (plank(x, y)) g.set(x, y, T.Rug);
    venue({ x: mcx, y: y0 + 2 }, ki);
    feat('telescope', { x: far, y: y0 }, 'a brass telescope', { x: far, y: y0 + 1 }, ki);
    if (P(nearX, y1, T.Table)) feat('crystal-ball', { x: nearX, y: y1 }, 'a clouded scrying glass', undefined, ki);
    if (plank(far, y1) && !g.held(far, y1)) { g.set(far, y1, T.Stairs); g.spot({ x: far, y: y1 }, 'tower', `up the stair of ${label}`); }
  } else if (kind === 'museum') {
    // Curiosities on plinths, each with a card nobody reads.
    const ki = keeper({ x: far, y: y1 }, 'curator');
    venue({ x: far + (far === x1 ? -1 : 1), y: y1 }, ki);
    const names = ['a crown too small for any king', 'the left boot of a giant', 'a map of a land that is not there', 'a sword rusted into its sheath', 'an egg of grey stone', 'a clock that runs backwards', 'the mask of a forgotten play', 'a jar of very old air'];
    let n = 0;
    for (let x = x0; x <= x1 && n < 4; x += 2) { if (F(x, y0, T.Prop)) { feat('exhibit', { x, y: y0 }, names.splice(rnd() % names.length, 1)[0], { x, y: y0 + 1 }, ki); n++; } }
    if (ih >= 4) for (let x = x0 + 1; x <= x1 - 1; x += 3) if (x !== dx) P(x, y0 + 2, T.Statue);
    for (let y = y0 + 1; y <= y1; y++) if (plank(dx, y)) g.set(dx, y, T.Rug);
  } else if (kind === 'fortune') {
    // A round table, a crystal ball, and the teller behind it.
    F(mcx, y0 + 1, T.Table);
    const ki = keeper({ x: mcx, y: y0 });
    for (const [rx, ry] of [[mcx - 1, y0 + 2], [mcx, y0 + 2], [mcx + 1, y0 + 2]]) if (plank(rx, ry)) g.set(rx, ry, T.Rug);
    venue({ x: mcx, y: y0 + 2 }, ki);
    feat('crystal-ball', { x: mcx, y: y0 + 1 }, 'the crystal ball', { x: mcx, y: y0 + 2 }, ki);
    P(x0, y0, T.Shelf); P(x1, y0, T.Shelf);
  } else if (kind === 'hall') {
    // The council table under the town's banners; the mayor at its head.
    for (let x = x0; x <= x1; x += 2) F(x, y0, T.Shelf);
    for (let x = mcx - 1; x <= mcx + 1; x++) F(x, y0 + 2, T.Table);
    const ki = keeper({ x: mcx, y: y0 + 1 });
    venue({ x: mcx, y: y0 + 3 }, ki);
    const c2 = g.npc('villager', `Clerk ${g.name()}`, { x: far, y: y1 }); void c2;
  } else if (kind === 'watch') {
    F(mcx, y0 + 1, T.Counter);
    const ki = keeper({ x: mcx, y: y0 });
    venue({ x: mcx, y: y0 + 2 }, ki);
    P(nearX, y0, T.Shelf);
  } else if (kind === 'mill') {
    // The stones turn in the middle; sacks of flour wait by the wall.
    F(mcx, y0, T.Prop);
    const ki = keeper({ x: far, y: y0 });
    venue({ x: mcx, y: Math.min(y1, y0 + 2) }, ki);
    feat('millstone', { x: mcx, y: y0 }, 'the millstones', { x: mcx, y: y0 + 1 }, ki);
    P(nearX, y0 + 1, T.Barrel); P(far, y1, T.Barrel);
    if (plank(nearX, y0) && !g.held(nearX, y0)) { g.set(nearX, y0, T.Stairs); g.spot({ x: nearX, y: y0 }, 'tower', `up among the sails of ${label}`); }
  } else if (kind === 'shipwright') {
    // A hull on the slip, half planked.
    for (let x = x0 + 1; x <= x1 - 1; x++) F(x, y0 + 1, T.Prop);
    const ki = keeper({ x: far, y: y1 });
    venue({ x: far + (far === x1 ? -1 : 1), y: y1 }, ki);
    feat('hull', { x: mcx, y: y0 + 1 }, `the hull of the ${pick(['Sea Wren', 'Windward Lass', 'Brave Herring', 'Second Chance'])}`, { x: mcx, y: y0 + 2 }, ki);
    P(x0, y0, T.Barrel); P(x1, y0, T.Shelf);
  } else if (kind === 'warehouse') {
    // Crates to the rafters, and whatever was left behind them.
    for (let y = y0; y <= y1 - 1; y++) for (let x = x0; x <= x1; x++) if ((x + y) % 2 === 0 && x !== dx) P(x, y, T.Barrel);
    venue({ x: dx, y: Math.max(y0, y1 - 1) }, -1);
    if (!room && chance(60)) { const c = { x: far, y: y0 }; if (plank(c.x, c.y)) { const ci = g.chest(c); if (ci !== undefined) g.spot({ x: c.x, y: c.y + 1 }, 'backroom', 'behind the crates in a warehouse', ci); } }
  }
  // Nobody behind the counter (a cramped room): the keeper stands wherever there is floor, and the stop is them.
  if (def.keeper && b.keeper === undefined) {
    for (let y = y0; y <= y1 && b.keeper === undefined; y++) for (let x = x0; x <= x1; x++) {
      if (!plank(x, y) || (x === dx && y === y1) || keeper({ x, y }) < 0) continue;
      const st = g.stops.find(q => q.building === bi && q.kind === def.stop);
      if (st) st.npc = b.keeper;
      break;
    }
  }
}
