// Towns (design §2.11, rev 2): seeded, procedural multi-district towns in three sizes.
//   hamlet  about one screen: a lane, a few buildings, a well, a field
//   town    three or four screens: market square, two cross streets, temple, inn quarter, lanes, farms
//   city    eight to ten screens: all of that plus a river with bridges, a terrace with great stairs
//           and the castle approach; ports add docks with piers on the east side.
// Enterable buildings (shop, armory, inn, church, library, houses) have plank floors and furniture
// under roofs the renderer lifts when the leader walks in; some houses have a cellar or attic ladder
// with a chest. Hidden corners: a secret garden, a quest-locked house, a well, a rooftop stair.
// A pure function of (plan, day, unlocked): saves keep only progress.
import { ihash } from './noise';
import {
  distances, hashId, passable, T, VILLAGERS,
  type Building, type BuildingKind, type Cell, type District, type DistrictKind, type Floor, type InteriorPlan, type Npc, type NpcRole, type Spot, type SpotKind, type Stop, type TownTier,
} from './interior';

/** Town size from the plan: ports are never hamlets. */
export function townTier(plan: Pick<InteriorPlan, 'seed' | 'id' | 'theme' | 'tier'>): TownTier {
  if (plan.tier) return plan.tier;
  const h = ihash(plan.seed ^ 0x7177, hashId(plan.id), 5) % 100;
  if (plan.theme === 'port') return h < 55 ? 'town' : 'city';
  return h < 30 ? 'hamlet' : h < 75 ? 'town' : 'city';
}
/** Size in tiles (walls included). At 18 px per tile a screen shows about 10 x 12 tiles. */
export const TOWN_SIZE: Record<TownTier, [number, number]> = { hamlet: [16, 14], town: [22, 24], city: [32, 36] };

const DISTRICT_NAMES: Record<DistrictKind, string[]> = {
  market: ['Market Square', 'Old Market', 'Coin Cross', 'Fair Green'],
  residential: ['Willow Lanes', 'Hearth Row', 'Lantern Lanes', 'Cobble End', 'Thatch Row', 'Elder Lane'],
  inn: ['Tankard Quarter', 'Gate Row', 'Wayfarer Street'],
  temple: ['Temple Hill', 'Bell Close', 'Chapel Green'],
  docks: ['The Docks', 'Saltwharf', 'Gull Quay'],
  castle: ['Castle Approach', 'Crown Walk'],
  outskirts: ['Millfields', 'Barley Edge', 'Orchard End'],
};
const NAMES: Record<string, string[]> = {
  inn: ['The Gilded Goose', 'The Sleepy Boar', 'The Lantern Inn', 'The Wanderer’s Rest'],
  shop: ['General Store', 'Odds & Ends', 'The Trading Post'],
  armory: ['Ironworks', 'The Anvil', 'Blade & Buckler'],
  church: ['Chapel of Dawn', 'Temple of the Star', 'Shrine of Mercy'],
  library: ['Old Library', 'Hall of Scrolls', 'The Quiet Stacks'],
};
const KEEPER: Partial<Record<BuildingKind, [NpcRole, string]>> = {
  shop: ['shopkeeper', 'the shopkeeper'], armory: ['smith', 'the smith'], inn: ['innkeeper', 'the innkeeper'],
  church: ['priest', 'the priest'], library: ['sage', 'the librarian'],
};

export function townFloor(plan: InteriorPlan, day: number, unlocked = false): Floor {
  const tier = townTier(plan), port = plan.theme === 'port';
  const [W, H] = TOWN_SIZE[tier];
  const big = tier === 'city', small = tier === 'hamlet';
  const tiles = new Uint8Array(W * H).fill(T.Floor);
  const base = ihash(plan.seed ^ 0x70e1, hashId(plan.id), 7);
  let rk = 0;
  const rnd = () => ihash(base, rk++, 13);
  const ri = (a: number, b: number) => a + rnd() % (b - a + 1);
  const pick = <V>(a: V[]) => a[rnd() % a.length];
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const inb = (x: number, y: number) => x > 0 && y > 0 && x < W - 1 && y < H - 1;
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? T.Wall : tiles[y * W + x]);
  const set = (x: number, y: number, t: number) => { if (inb(x, y)) tiles[y * W + x] = t; };
  for (let x = 0; x < W; x++) { tiles[x] = T.Wall; tiles[(H - 1) * W + x] = T.Wall; }
  for (let y = 0; y < H; y++) { tiles[y * W] = T.Wall; tiles[y * W + W - 1] = T.Wall; }

  // ---- water: docks (ports) -------------------------------------------------------------------
  const dockX = port ? W - (big ? 7 : 5) : W - 1;
  if (port) for (let y = 1; y < H - 1; y++) for (let x = dockX; x < W - 1; x++) tiles[y * W + x] = T.Hazard;
  const right = port ? dockX - 1 : W - 2;              // last land column
  const gx = W >> 1;
  tiles[(H - 1) * W + gx] = T.Up;
  const start = { x: gx, y: H - 2 };

  // ---- the city terrace and the castle approach ----------------------------------------------
  const ty = big ? Math.round(H * 0.2) : 0;           // terrace wall row (city)
  const mw = small ? 1 : 2;                           // main street width
  const top = big ? 5 : small ? 3 : 2;                // where the main street ends

  // ---- main street: winds up from the gate ----------------------------------------------------
  const mx = new Int16Array(H).fill(gx);
  {
    let x = gx, run = 2, prev = gx;
    for (let y = H - 2; y >= top; y--) {
      if (!small && y < H - 4 && --run <= 0 && !(big && Math.abs(y - ty) < 3)) { x = clamp(x + (rnd() % 3) - 1, 4, right - mw - 3); run = ri(3, 6); }
      mx[y] = x;
      for (let c = Math.min(x, prev); c <= Math.max(x, prev) + mw - 1; c++) set(c, y, T.Road);
      prev = x;
    }
  }
  const mainAt = (y: number) => mx[clamp(y, top, H - 2)];

  // ---- cross streets ----------------------------------------------------------------------------
  const levels = small ? [] : big ? [Math.round(H * 0.38), Math.round(H * 0.58), Math.round(H * 0.8)] : [Math.round(H * 0.33), Math.round(H * 0.64)];
  const cross: Int16Array[] = [];
  const marketLevel = Math.min(1, levels.length - 1);
  levels.forEach((cy0, li) => {
    const row = new Int16Array(W).fill(cy0);
    let y = cy0, run = ri(3, 6), prev = cy0;
    // The market street crosses the whole town; the others branch off the main street to one side.
    const full = li === marketLevel, east = (li + (base & 1)) % 2 === 0, m = mx[clamp(cy0, top, H - 2)];
    const x0 = full || !east ? 1 : m, x1 = full || east ? (port ? dockX - 1 : W - 2) : m + mw - 1;
    for (let x = x0; x <= x1; x++) {
      if (!small && --run <= 0 && Math.abs(x - mainAt(y)) > 2) { y = clamp(y + (rnd() % 3) - 1, cy0 - 1, cy0 + 1); run = ri(4, 7); }
      row[x] = y;
      for (let r = Math.min(y, prev); r <= Math.max(y, prev); r++) set(x, r, T.Road);
      prev = y;
    }
    cross.push(row);
  });

  // ---- terrace wall with the great stairs; the castle gate (city) ------------------------------
  const castleRect = big ? { x: gx - 4, y: 1, w: 9, h: 3 } : null;
  if (big) {
    for (let x = 1; x <= right; x++) {
      const onMain = x >= mx[ty] && x < mx[ty] + mw;
      set(x, ty, onMain ? T.Stairs : T.BWall);
    }
    // The grand avenue: three wide from the stairs to the castle gate, lined with trees.
    for (let y = top - 1; y < ty; y++) for (let x = gx - 1; x <= gx + 1; x++) set(x, y, T.Road);
    for (let y = ty - 1; y >= top; y--) { mx[y] = gx; if ((y - top) % 2 === 0) { set(gx - 3, y, T.Tree); set(gx + 3, y, T.Tree); } }
    for (let x = mx[ty]; x !== gx && Math.abs(x - gx) < W; x += Math.sign(gx - x)) set(x, ty - 1, T.Road);
    for (let y = castleRect!.y; y < castleRect!.y + castleRect!.h; y++) for (let x = castleRect!.x; x < castleRect!.x + castleRect!.w; x++) set(x, y, T.BWall);
  }

  // ---- market square ----------------------------------------------------------------------------
  const mi = Math.min(1, cross.length - 1);
  const cyM = small ? Math.round(H * 0.42) : levels[mi];
  const [pw, ph] = small ? [4, 3] : big ? [8, 6] : [6, 5];
  const pcx = small ? mainAt(cyM) + (rnd() % 2 ? 1 + (pw >> 1) : -(pw >> 1)) : mainAt(cyM) + (mw >> 1);
  const plaza = { x: clamp(pcx - (pw >> 1), 2, right - pw), y: clamp(cyM - (ph >> 1), 2, H - ph - 3), w: pw, h: ph };
  for (let y = plaza.y; y < plaza.y + ph; y++) for (let x = plaza.x; x < plaza.x + pw; x++) set(x, y, T.Road);
  const fountain = { x: plaza.x + (pw >> 1), y: plaza.y + (ph >> 1) - (small ? 0 : 1) };
  set(fountain.x, fountain.y, T.Hazard);
  if (big) set(fountain.x - 1, fountain.y, T.Hazard);
  const board = { x: plaza.x + pw - 1, y: plaza.y };
  set(board.x, board.y, T.Board);
  if (!small) { set(plaza.x, plaza.y, T.Counter); if (big) set(plaza.x, plaza.y + ph - 1, T.Counter); }

  // ---- river with bridges (cities, some towns) -------------------------------------------------
  let river: { y: number; x2: number } | null = null;
  if (big || (!small && ihash(base, 99, 1) % 10 < 4)) {
    const ys = levels.slice(0, big ? 3 : 2).sort((a, b) => a - b);
    let best = -1, ry = 0;
    for (let i = 0; i + 1 < ys.length && best < 0; i++) {
      // Two water rows between two cross streets, clear of both and of the market square.
      for (let y = ys[i] + 3; y + 1 <= ys[i + 1] - 3; y++) {
        if (y + 1 >= plaza.y - 1 && y <= plaza.y + ph) continue;
        best = i; ry = y; break;
      }
    }
    if (best >= 0) {
      const x2 = clamp(gx + (rnd() % 2 ? -1 : 1) * ri(5, 8), 3, right - 2);
      for (let x = 1; x <= right; x++) for (const y of [ry, ry + 1]) {
        const t = get(x, y);
        set(x, y, t === T.Road || x === x2 ? T.Bridge : T.Hazard);
      }
      // The second bridge carries a lane between the cross streets.
      for (let y = ys[best] + 1; y < ry; y++) if (get(x2, y) === T.Floor) set(x2, y, T.Road);
      for (let y = ry + 2; y < ys[best + 1]; y++) if (get(x2, y) === T.Floor) set(x2, y, T.Road);
      river = { y: ry, x2 };
    }
  }

  // ---- piers -----------------------------------------------------------------------------------
  const piers: Cell[] = [];
  if (port) {
    for (let y = 3; y < H - 3; y += ri(5, 7)) {
      const len = ri(2, (W - 2) - dockX - 1);
      for (let x = dockX; x < dockX + len; x++) set(x, y, T.Bridge);
      piers.push({ x: dockX + len - 1, y });
    }
  }

  // ---- districts -------------------------------------------------------------------------------
  const districts: District[] = [];
  const anchors: { kind: DistrictKind; x: number; y: number }[] = [];
  const addD = (kind: DistrictKind, x: number, y: number, r: number) => {
    anchors.push({ kind, x, y });
    districts.push({ kind, name: pick(DISTRICT_NAMES[kind]), x: clamp(x - r, 1, W - 2), y: clamp(y - r, 1, H - 2), w: r * 2 + 1, h: r * 2 + 1 });
  };
  const side = rnd() % 2 ? 1 : -1;
  addD('market', plaza.x + (pw >> 1), plaza.y + (ph >> 1), (pw >> 1) + 2);
  const lowY = small ? H - 6 : Math.round(H * 0.82), upY = big ? ty + 5 : small ? 4 : Math.round(H * 0.18);
  addD('temple', clamp(gx - side * Math.round(W * 0.25), 4, right - 4), upY, small ? 3 : 5);
  addD('inn', clamp(gx + side * Math.round(W * 0.22), 4, right - 4), lowY, small ? 3 : 5);
  if (!small) {
    addD('residential', clamp(gx - side * Math.round(W * 0.28), 4, right - 4), Math.round(H * 0.5) + (big ? 3 : 0), 6);
    addD('residential', clamp(gx + side * Math.round(W * 0.28), 4, right - 4), Math.round(H * 0.45), 6);
  }
  addD('outskirts', side > 0 ? 4 : right - 4, small ? 5 : H - 5, 4);
  if (port) addD('docks', dockX - 2, Math.round(H * 0.5), 4);
  if (big) addD('castle', gx, 3, 4);
  const anchorOf = (k: DistrictKind, n = 0) => anchors.filter(a => a.kind === k)[n] ?? anchors[0];
  const districtAt = (c: Cell) => {
    let bi = 0, bd = Infinity;
    anchors.forEach((a, i) => { const d = Math.abs(a.x - c.x) + Math.abs(a.y - c.y); if (d < bd) { bd = d; bi = i; } });
    return bi;
  };

  // ---- carving helpers -------------------------------------------------------------------------
  const carvable = (t: number) => t === T.Floor || t === T.Flower || t === T.Tree || t === T.Field;
  const isRoad = (t: number) => t === T.Road || t === T.Bridge || t === T.Stairs;
  /** Shortest carve from c to any road through grass; paints it as a lane. Returns false if too far. */
  const lane = (c: Cell, maxLen: number, avoid?: (x: number, y: number) => boolean) => {
    if (isRoad(get(c.x, c.y))) return true;
    const prev = new Int32Array(W * H).fill(-2);
    const q = [c.y * W + c.x];
    prev[q[0]] = -1;
    for (let k = 0; k < q.length; k++) {
      const i = q[k], x = i % W, y = (i - x) / W;
      let steps = 0;
      for (let j = i; prev[j] >= 0; j = prev[j]) steps++;
      if (steps > maxLen) continue;
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const a = x + dx, b = y + dy, j = b * W + a;
        if (!inb(a, b) || prev[j] !== -2 || avoid?.(a, b)) continue;
        const t = tiles[j];
        if (isRoad(t)) {
          prev[j] = i;
          for (let p = i; p >= 0; p = prev[p]) if (carvable(tiles[p])) tiles[p] = T.Road;
          return true;
        }
        if (!carvable(t)) continue;
        prev[j] = i;
        q.push(j);
      }
    }
    return false;
  };

  // ---- buildings -------------------------------------------------------------------------------
  const buildings: Building[] = [];
  const npcs: Npc[] = [];
  const chests: Cell[] = [];
  const spots: Spot[] = [];
  const stops: Stop[] = [];
  const spot = (at: Cell, kind: SpotKind, name: string, chest?: number) => spots.push({ at: { ...at }, kind, name, district: districtAt(at), chest });
  // t381u: an armory town (even a hamlet) always has its armory, placed first so it always fits.
  const want: { kind: BuildingKind; near: DistrictKind; n?: number }[] = [
    ...(plan.armory ? [{ kind: 'armory' as const, near: 'market' as const }] : []),
    { kind: 'inn', near: 'inn' }, { kind: 'shop', near: 'market' }, { kind: 'church', near: 'temple' },
    ...(small ? [] : [...(plan.armory ? [] : [{ kind: 'armory' as const, near: 'market' as const }]), { kind: 'library' as const, near: 'temple' as const }]),
  ];
  const houses = small ? 2 : big ? 7 : 3;
  for (let i = 0; i < houses; i++) want.push({ kind: 'house', near: small ? (i ? 'temple' : 'inn') : i % 4 === 3 ? 'inn' : i % 4 === 2 && big ? 'temple' : 'residential', n: i % 2 });
  const barns = small ? 1 : 2;
  for (let i = 0; i < barns; i++) want.push({ kind: 'barn', near: 'outskirts' });
  let lockedDone = small;
  const sizeOf = (k: BuildingKind): [number, number] => {
    if (k === 'church') return [ri(5, 6), 5];
    if (k === 'barn') return [3, 3];
    if (k === 'house') return [4, 4];
    return [5, 4];
  };
  const free = (x0: number, y0: number, w: number, h: number) => {
    if (x0 < 2 || y0 < 2 || x0 + w > right || y0 + h > H - 2) return false;
    if (big && y0 <= ty + 1) return false;
    // The footprint is open grass; the ring around it may be street but never another structure.
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) {
      const t = get(x, y), ring = y < y0 || y >= y0 + h || x < x0 || x >= x0 + w;
      if (ring ? !(t === T.Floor || isRoad(t)) || t === T.Stairs : t !== T.Floor) return false;
    }
    return true;
  };
  const essential = new Set<BuildingKind>(['inn', 'shop', 'church', ...(plan.armory ? ['armory' as const] : [])]);
  let placed: Building | null = null;
  for (const b of want) {
    placed = null;
    const a = b.kind === 'barn' ? anchorOf('outskirts') : anchorOf(b.near, b.n);
    // Essentials fall back to a smaller footprint when the town is tight.
    // A library has room to walk along its shelves (books.ts) wherever the town has room for that.
    for (const [w, h] of essential.has(b.kind) ? [sizeOf(b.kind), [4, 4] as [number, number]] : b.kind === 'library' ? [[7, 5], [7, 4], [5, 5], sizeOf(b.kind)] as [number, number][] : [sizeOf(b.kind)]) {
    // Every lot that fits, nearest the district first (a little seeded jitter keeps towns varied).
    const yMin = big ? ty + 2 : 2, lots: [number, number, number][] = [];
    for (let y0 = yMin; y0 <= H - 2 - h; y0++) for (let x0 = 2; x0 <= right - w; x0++) {
      if (free(x0, y0, w, h)) lots.push([x0, y0, Math.abs(x0 + (w >> 1) - a.x) + Math.abs(y0 + (h >> 1) - a.y) + (ihash(base, x0 * 64 + y0, 41) % 3)]);
    }
    lots.sort((p, q) => p[2] - q[2]);
    for (let t = 0; t < Math.min(lots.length, 24); t++) {
      const [x0, y0] = lots[t];
      // The door opens onto a street where it can.
      const doors = Array.from({ length: w - 2 }, (_, i) => x0 + 1 + i);
      const dx = doors.find(x => isRoad(get(x, y0 + h))) ?? doors[ri(0, doors.length - 1)], below = { x: dx, y: y0 + h };
      const inRect = (x: number, y: number) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
      const snapshot = tiles.slice();
      if (!lane(below, small ? 8 : 12, inRect)) { tiles.set(snapshot); continue; }
      const enter = b.kind !== 'barn';
      const locked = b.kind === 'house' && !lockedDone && buildings.some(o => o.kind === 'house');
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
        tiles[y * W + x] = !enter || edge ? T.BWall : T.Plank;
      }
      if (enter) tiles[(y0 + h - 1) * W + dx] = locked && !unlocked ? T.Locked : T.Door;
      const bd: Building = { kind: b.kind, x: x0, y: y0, w, h, door: { x: dx, y: y0 + h - 1 }, enter, locked, name: NAMES[b.kind] ? pick(NAMES[b.kind]) : undefined };
      buildings.push(bd);
      if (locked) lockedDone = true;
      furnish(bd);
      placed = bd;
      break;
    }
    if (placed && buildings[buildings.length - 1] === placed) break;
    }
  }

  /** Counters, altars, shelves, keepers, ladders and chests inside an enterable building. */
  function furnish(b: Building) {
    if (!b.enter) return;
    const ix0 = b.x + 1, ix1 = b.x + b.w - 2, iy0 = b.y + 1, iy1 = b.y + b.h - 2, dx = b.door.x;
    const keeper = KEEPER[b.kind];
    const label = b.name ?? b.kind;
    if (b.kind === 'shop' || b.kind === 'armory') {
      // The keeper stands between two counters at the back; customers stand in front.
      const kx = clamp(dx === ix0 ? ix0 + 1 : dx, ix0, ix1);
      for (let x = ix0; x <= ix1; x++) if (x !== kx) set(x, iy0, T.Counter);
      npcs.push({ role: keeper![0], name: keeper![1], at: { x: kx, y: iy0 } });
      const at = { x: kx, y: iy1 };
      stops.push({ at, kind: b.kind === 'shop' ? 'shop' : 'smith' });
      spot(at, b.kind, `inside ${label}`);
    } else if (b.kind === 'inn') {
      const kx = dx <= (ix0 + ix1) >> 1 ? ix1 : ix0;
      set(kx + (kx === ix1 ? -1 : 1), iy0, T.Counter);
      npcs.push({ role: 'innkeeper', name: keeper![1], at: { x: kx, y: iy0 } });
      const at = { x: kx, y: iy1 };
      stops.push({ at, kind: 'inn' });
      spot(at, 'inn', `in the common room of ${label}`);
    } else if (b.kind === 'church') {
      const cx = clamp(dx, ix0 + 1, ix1 - 1);
      set(cx, iy0, T.Altar);
      const roomy = iy1 - iy0 >= 2;
      if (roomy) for (let x = ix0; x <= ix1; x++) if (Math.abs(x - cx) >= 2) set(x, iy1, T.Counter);
      // A chapel too small for pews: the priest stands beside the altar instead of before it.
      npcs.push({ role: 'priest', name: keeper![1], at: roomy ? { x: cx, y: iy0 + 1 } : { x: cx === ix0 ? cx + 1 : cx - 1, y: iy0 } });
      const at = { x: cx, y: iy1 };
      stops.push({ at, kind: 'church' });
      spot(at, 'church', `beneath the bells of ${label}`);
    } else if (b.kind === 'library') {
      for (let x = ix0; x <= ix1; x++) set(x, iy0, T.Counter);
      const sx = dx <= (ix0 + ix1) >> 1 ? ix1 : ix0;
      npcs.push({ role: 'sage', name: keeper![1], at: { x: sx, y: iy1 } });
      const at = { x: sx + (sx === ix1 ? -1 : 1), y: iy1 };
      stops.push({ at, kind: 'sage' });
      spot(at, 'library', `among the shelves of ${label}`);
    } else if (b.kind === 'house') {
      const leftDoor = dx <= (ix0 + ix1) >> 1;
      const lx = leftDoor ? ix1 : ix0;               // ladder in the back corner away from the door
      if (b.locked) {
        const ci = chests.push({ x: lx === ix0 ? ix0 + 1 : ix1 - 1, y: iy0 }) - 1;
        if (unlocked) spot({ x: lx === ix0 ? ix0 + 1 : ix1 - 1, y: iy0 + 1 }, 'secret', 'behind the old locked door', ci);
        return;
      }
      npcs.push({ role: 'villager', name: pick(VILLAGERS), at: { x: leftDoor ? ix1 : ix0, y: iy1 } });
      if (rnd() % 100 < 55 && iy1 > iy0) {
        const cellar = rnd() % 2 === 0;
        set(lx, iy0, cellar ? T.Down : T.Stairs);
        const cx = lx === ix0 ? ix0 + 1 : ix1 - 1;
        const ci = chests.push({ x: cx, y: iy0 }) - 1;
        spot({ x: lx, y: iy0 }, cellar ? 'cellar' : 'attic', cellar ? 'down in a cellar' : 'up in an attic', ci);
      }
    }
  }

  // ---- fields by the barns ---------------------------------------------------------------------
  for (const b of buildings.filter(o => o.kind === 'barn')) {
    const fx = b.x + (b.x < gx ? b.w + 1 : -5), fy = b.y;
    let cells = 0;
    for (let y = fy; y < fy + 3; y++) for (let x = fx; x < fx + 4; x++) if (get(x, y) === T.Floor && inb(x, y)) { set(x, y, T.Field); cells++; }
    const at = { x: fx + 1, y: fy + 3 };
    if (cells >= 6 && get(at.x, at.y) === T.Floor && lane(at, 10)) spot(at, 'farm', 'out in the fields');
  }

  // ---- hidden corners --------------------------------------------------------------------------
  // A secret garden in a quiet corner: hedges all round, one gap, flowers and a tree inside.
  if (!small || rnd() % 2 === 0) {
    const [gw, gh] = big ? [5, 5] : [4, 4];
    for (let t = 0; t < 120; t++) {
      // Anywhere quiet: prefer the town's edges (the first tries hug the walls).
      const edge = t < 60;
      const x0 = edge ? (t % 2 ? 1 : right - gw + 1) : ri(1, right - gw + 1), y0 = ri(1, H - gh - 2);
      let ok = x0 >= 1 && y0 >= 1 && x0 + gw <= right && y0 + gh <= H - 2 && !(big && y0 <= ty && y0 + gh > ty) && !(castleRect && y0 <= castleRect.y + castleRect.h);
      for (let y = y0; ok && y < y0 + gh; y++) for (let x = x0; x < x0 + gw; x++) if (get(x, y) !== T.Floor) { ok = false; break; }
      if (!ok) continue;
      const snapshot = tiles.slice();
      for (let y = y0; y < y0 + gh; y++) for (let x = x0; x < x0 + gw; x++) {
        const edge = x === x0 || y === y0 || x === x0 + gw - 1 || y === y0 + gh - 1;
        set(x, y, edge ? T.Hedge : T.Flower);
      }
      set(x0 + gw - 2, y0 + 1, T.Tree);
      // The gap: on a side facing grass (preferably away from the streets).
      const gaps = [{ x: x0 + (gw >> 1), y: y0 + gh - 1, o: { x: x0 + (gw >> 1), y: y0 + gh } }, { x: x0, y: y0 + (gh >> 1), o: { x: x0 - 1, y: y0 + (gh >> 1) } }, { x: x0 + gw - 1, y: y0 + (gh >> 1), o: { x: x0 + gw, y: y0 + (gh >> 1) } }];
      const gap = gaps.find(g => get(g.o.x, g.o.y) === T.Floor && inb(g.o.x, g.o.y));
      if (!gap) { tiles.set(snapshot); continue; }
      set(gap.x, gap.y, T.Flower);
      const inside = (x: number, y: number) => x >= x0 && x < x0 + gw && y >= y0 && y < y0 + gh;
      if (!lane(gap.o, 14, inside)) { tiles.set(snapshot); continue; }
      tiles[gap.o.y * W + gap.o.x] = tiles[gap.o.y * W + gap.o.x] === T.Road ? T.Road : T.Flower;
      spot({ x: x0 + 1, y: y0 + gh - 2 }, 'garden', 'in a secret garden');
      break;
    }
  }
  // A well among the houses (the hamlet's sits in the square instead).
  if (small) spot({ x: fountain.x, y: fountain.y + 1 }, 'well', 'by the village well');
  else {
    spot({ x: fountain.x, y: fountain.y + 1 }, 'fountain', 'by the fountain');
    const a = anchorOf('residential');
    for (let t = 0; t < 60; t++) {
      const x = a.x + ri(-5, 5), y = a.y + ri(-5, 5);
      if (!inb(x, y) || get(x, y) !== T.Floor || get(x, y + 1) !== T.Floor || [[1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => get(x + dx, y + dy) !== T.Floor)) continue;
      const snap = tiles.slice();
      set(x, y, T.Hazard);
      if (!lane({ x, y: y + 1 }, 8)) { tiles.set(snap); continue; }
      spot({ x, y: y + 1 }, 'well', 'by an old well');
      break;
    }
  }
  spot({ x: plaza.x + 1, y: plaza.y + ph - 1 }, 'market', small ? 'on the village green' : 'at the market stalls');
  // Rooftops: an outside stair up the side of a house or the inn.
  if (!small) for (const b of buildings) {
    if (b.kind !== 'house' && b.kind !== 'inn') continue;
    const sx = b.x + b.w, sy = b.y + b.h - 1;
    if (get(sx, sy) !== T.Floor || get(sx, sy + 1) === T.BWall || !inb(sx, sy)) continue;
    const snap = tiles.slice();
    set(sx, sy, T.Stairs);
    if (!lane({ x: sx, y: sy }, 6)) { tiles.set(snap); continue; }
    spot({ x: sx, y: sy }, 'rooftop', 'up on the rooftops');
    break;
  }
  if (river) spot({ x: river.x2, y: river.y }, 'bridge', 'on the old bridge');
  if (big) { spot({ x: mx[ty], y: ty }, 'stairs', 'on the great stairs'); spot({ x: gx, y: castleRect!.y + castleRect!.h }, 'castle', 'before the castle gate'); }
  if (piers.length) {
    const p = piers.reduce((a, b) => (b.x > a.x ? b : a));
    for (const q of piers) lane({ x: dockX - 1, y: q.y }, 12);
    spot(p, 'docks', 'at the end of the pier');
  }

  // ---- greenery --------------------------------------------------------------------------------
  const nearRoad = (x: number, y: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isRoad(get(x + dx, y + dy)) || get(x + dx, y + dy) === T.Door || get(x + dx, y + dy) === T.Stairs);
  const trees = Math.round(W * H / (small ? 22 : 28));
  for (let k = 0; k < trees * 3 && k < 400; k++) {
    const x = ri(1, right), y = ri(1, H - 3);
    if (get(x, y) !== T.Floor || nearRoad(x, y)) continue;
    set(x, y, k % 3 === 0 ? T.Flower : T.Tree);
  }
  for (let k = 0; k < W * H / 30; k++) { const x = ri(1, right), y = ri(1, H - 3); if (get(x, y) === T.Floor && !nearRoad(x, y)) set(x, y, T.Flower); }

  const f: Floor = {
    w: W, h: H, tiles, start, up: { x: gx, y: H - 1 }, down: null, chests, miniBoss: null, boss: null, portal: null, npcs, stops: [],
    buildings, tier, districts, spots: [],
  };

  // ---- villagers on the streets ----------------------------------------------------------------
  const goals = () => [...stops.map(s => s.at), ...spots.map(s => s.at), board];
  const allReach = () => {
    const d = distances(f, start);
    return goals().every(c => d[c.y * W + c.x] >= 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (d[(c.y + dy) * W + c.x + dx] ?? -1) >= 0));
  };
  const street = small ? 3 : big ? 9 : 5;
  for (let a = 0, n = 0; a < 120 && n < street; a++) {
    const c = { x: ri(1, right), y: ri(1, H - 3) };
    const t = get(c.x, c.y);
    if ((t !== T.Road && t !== T.Floor && t !== T.Flower) || !passable(f, c.x, c.y) || Math.abs(c.x - start.x) + Math.abs(c.y - start.y) < 3) continue;
    if (npcs.some(o => Math.abs(o.at.x - c.x) + Math.abs(o.at.y - c.y) < 4) || goals().some(g => g.x === c.x && g.y === c.y)) continue;
    npcs.push({ role: 'villager', name: pick(VILLAGERS), at: c });
    if (!allReach()) { npcs.pop(); continue; }
    n++;
  }
  // Keep only reachable spots (and at most 30: progress is a bitmask).
  const d = distances(f, start);
  const reach = (c: Cell) => d[c.y * W + c.x] >= 0;
  f.spots = spots.filter(s => reach(s.at)).slice(0, 30);

  // ---- the leader's route: villager chats, the shops and the board, nearest first -------------
  const vill = npcs.map((n, i) => ({ n, i })).filter(o => o.n.role === 'villager' && pathTo4(o.n.at));
  function pathTo4(c: Cell) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (d[(c.y + dy) * W + c.x + dx] ?? -1) >= 0); }
  const route: Stop[] = stops.filter(s => reach(s.at));
  for (const o of vill.slice(0, small ? 2 : big ? 4 : 3)) route.push({ at: o.n.at, kind: 'talk', npc: o.i });
  route.push({ at: board, kind: 'board' });
  // Greedy nearest-neighbour from the gate keeps the walk sensible in a big town; the day shuffles the start.
  const ordered: Stop[] = [];
  let cur: Cell = start;
  const rest = route.slice();
  if (rest.length > 2) { const j = ihash(base, day, 3) % rest.length; cur = rest[j].at; ordered.push(rest.splice(j, 1)[0]); }
  while (rest.length) {
    let bi = 0, bd = Infinity;
    rest.forEach((s, i) => { const dd = Math.abs(s.at.x - cur.x) + Math.abs(s.at.y - cur.y); if (dd < bd) { bd = dd; bi = i; } });
    cur = rest[bi].at;
    ordered.push(rest.splice(bi, 1)[0]);
  }
  // A small hidden find: a different tile each day.
  for (let a = 0; a < 40; a++) {
    const h = ihash(plan.seed ^ 0x41de, hashId(plan.id), day * 31 + a);
    const c = { x: 1 + h % (W - 2), y: 1 + (h >>> 8) % (H - 3) };
    if (passable(f, c.x, c.y) && (get(c.x, c.y) === T.Floor || get(c.x, c.y) === T.Flower) && reach(c)) { f.hidden = c; break; }
  }
  // t381u: in an armory town the party heads for the armory first.
  const smith = plan.armory ? ordered.findIndex(s => s.kind === 'smith') : -1;
  if (smith > 0) ordered.unshift(...ordered.splice(smith, 1));
  if (f.hidden) ordered.push({ at: f.hidden, kind: 'hidden' });
  ordered.push({ at: start, kind: 'exit' });
  f.stops = ordered;
  return f;
}
