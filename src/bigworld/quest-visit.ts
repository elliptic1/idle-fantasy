// Quest interiors (Todd, 2026-12-11: "make each quest destination a place you go inside of and
// explore and talk to people"). When the party reaches the place a live quest step points at, it
// walks in (world.ts enterInterior): towns, ports, castles, dungeons, caves, towers, ruins and
// volcanoes use their own interiors (interior.ts, town-gen.ts); shrines and landmarks get the small
// "site" layouts below. questCast() then adds the people the visit is about: the quest's contact,
// a local with word of a real place nearby, and sometimes a healer or a merchant. The party walks
// past them in order, and talking to the contact completes the step (quests/engine.ts completeInside).
//
// Pure and deterministic: a layout is a function of (world seed, place id), and the cast also of
// the quest calls, so a place looks the same on every visit and after a reload. Note: interior.ts
// imports this file, so nothing here touches its exports at module load (only inside functions).
import { ihash } from './noise';
import { distances, hashId, passable, pathTo, T, type Cell, type Floor, type InteriorPlan, type Npc, type NpcRole } from './interior';

/** What a quest asks of a place: the step the party is here for (quests/engine.ts callsAt). */
export interface QuestCall {
  questId: string;
  /** Quest title ("Word from Brookmere") and the step's label ("Walk to Brookmere"). */
  title: string;
  label: string;
  /**
   * giver: a town, port or castle that sends the party on (or hears the report back);
   * site: the door of a dungeon, cave, tower, ruin or volcano; sight: a landmark or shrine to see;
   * deliver: letters for someone in town.
   */
  role: 'giver' | 'site' | 'sight' | 'deliver';
  /** Main story quest (the gold "!" and the story's own wording). */
  story?: boolean;
}

export type ExtraRole = 'healer' | 'merchant';
export interface QuestCast {
  /** The augmented floor (a copy: the input is left alone). */
  floor: Floor;
  /** NPC indices: the contact (the step completes on talking to them), the local, the extra (or -1). */
  contact: number; local: number; extra: number; extraRole: ExtraRole | null;
  /** The order the party visits them in: local, extra, then the contact. */
  order: number[];
}

/** A quest visit is meant to take 30-90 s of idle play; past this the contact comes to the party. */
export const QUEST_VISIT_MAX = 75;

const rngOf = (seed: number) => { let k = 0; return () => ihash(seed, k++, 0x51e) >>> 0; };

// ---- site layouts (shrines and landmarks) ---------------------------------------------------

/**
 * A shrine is a hall: the gate at the bottom, a carpeted nave between pillars, the altar room at the
 * top, and seeded side chapels (with a holy pool now and then). A landmark is open ground: a winding
 * path from the gate through trees and a pond to the clearing round the landmark's heart (the altar
 * tile stands for its stone, arch or tree).
 */
export function siteFloor(plan: InteriorPlan): Floor {
  return plan.theme === 'shrine' ? shrineFloor(plan) : groveFloor(plan);
}

function emptyFloor(W: number, H: number): Floor {
  return { w: W, h: H, tiles: new Uint8Array(W * H), start: { x: 0, y: 0 }, up: { x: 0, y: 0 }, down: null, chests: [], miniBoss: null, boss: null, portal: null, npcs: [], stops: [] };
}

function shrineFloor(plan: InteriorPlan): Floor {
  const r = rngOf(ihash(plan.seed ^ 0x5a1, hashId(plan.id), 3));
  const W = 17, H = 21, f = emptyFloor(W, H), t = f.tiles;
  const rect = (x0: number, y0: number, x1: number, y1: number, v: number = T.Floor) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t[y * W + x] = v; };
  const cx = 8;
  const half = 2 + r() % 2;                              // nave half-width: 2 or 3
  const altarY = 2, naveTop = 6, naveBot = 17;
  rect(cx - 4, 1, cx + 4, 4);                            // altar room
  rect(cx - half, naveTop, cx + half, naveBot);          // nave
  t[5 * W + cx] = T.Floor;                               // arch into the altar room
  rect(cx - 1, naveBot + 1, cx + 1, naveBot + 1);        // porch
  t[(H - 1) * W + cx] = T.Up;                            // the gate
  t[(H - 2) * W + cx] = T.Floor;
  rect(cx, 5, cx, naveBot + 1, T.Carpet);
  t[altarY * W + cx] = T.Altar;
  // Pillars down both sides of the nave, every 2 or 3 rows.
  const step = 2 + r() % 2;
  for (let y = naveTop + 1; y < naveBot - 1; y += step) { t[y * W + cx - half] = T.Pillar; t[y * W + cx + half] = T.Pillar; }
  // Side chapels: one or two, at seeded heights; a pool in some.
  const sides = r() % 3 === 0 ? [-1] : r() % 2 ? [1] : [-1, 1];
  for (const sd of sides) {
    const y0 = naveTop + 2 + r() % 5, h = 3 + r() % 2;
    const x0 = sd < 0 ? 1 : cx + half + 2, x1 = sd < 0 ? cx - half - 2 : W - 2;
    rect(x0, y0, x1, Math.min(naveBot, y0 + h - 1));
    const door = y0 + 1;
    t[door * W + (sd < 0 ? cx - half - 1 : cx + half + 1)] = T.Floor;
    if (t[door * W + (sd < 0 ? cx - half : cx + half)] === T.Pillar) t[door * W + (sd < 0 ? cx - half : cx + half)] = T.Floor;
    if (r() % 2) t[(y0 + h - 1 > naveBot ? naveBot : y0 + h - 1) * W + (sd < 0 ? x0 : x1)] = T.Hazard;
  }
  // Candles in the altar room corners now and then (pillars as stands).
  if (r() % 2) { t[1 * W + cx - 4] = T.Pillar; t[1 * W + cx + 4] = T.Pillar; }
  f.up = { x: cx, y: H - 1 };
  f.start = { x: cx, y: H - 2 };
  return keepOpen(f);
}

function groveFloor(plan: InteriorPlan): Floor {
  const r = rngOf(ihash(plan.seed ^ 0x9e0, hashId(plan.id), 5));
  const W = 19, H = 21, f = emptyFloor(W, H), t = f.tiles;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) t[y * W + x] = T.Floor;
  const gx = 3 + r() % (W - 6);
  t[(H - 1) * W + gx] = T.Up;
  f.up = { x: gx, y: H - 1 };
  f.start = { x: gx, y: H - 2 };
  // The heart: a clearing in the upper half, the landmark's stone in the middle.
  const hx = 4 + r() % (W - 8), hy = 3 + r() % 4;
  // A winding path from the gate to the heart: up a few rows, across, up again.
  let x = gx, y = H - 2;
  const path: Cell[] = [{ x, y }];
  while (y > hy + 1) {
    const run = 2 + r() % 3;
    for (let k = 0; k < run && y > hy + 1; k++) { y--; path.push({ x, y }); }
    const want = y <= hy + 3 ? hx : 2 + r() % (W - 4);
    while (x !== want) { x += Math.sign(want - x); path.push({ x, y }); }
  }
  while (x !== hx) { x += Math.sign(hx - x); path.push({ x, y }); }
  for (const c of path) t[c.y * W + c.x] = T.Road;
  t[hy * W + hx] = T.Altar;
  const onPath = new Set(path.map(c => c.y * W + c.x));
  const clear = (cx: number, cy: number, rad: number) => Math.abs(cx - hx) <= rad && Math.abs(cy - hy) <= rad;
  // A pond off the path.
  const px = 2 + r() % (W - 6), py = 8 + r() % (H - 12);
  for (let yy = py; yy < py + 2; yy++) for (let xx = px; xx < px + 3; xx++) if (!onPath.has(yy * W + xx) && !clear(xx, yy, 2)) t[yy * W + xx] = T.Hazard;
  // Trees: a ring round the edges and clumps inside, never on the path, the clearing or the gate.
  for (let k = 0; k < 34; k++) {
    const tx = 1 + r() % (W - 2), ty = 1 + r() % (H - 3);
    const i = ty * W + tx;
    if (onPath.has(i) || clear(tx, ty, 2) || t[i] !== T.Floor || Math.abs(tx - gx) + Math.abs(ty - (H - 2)) < 3) continue;
    t[i] = T.Tree;
    if (!connected(f)) t[i] = T.Floor;
  }
  return keepOpen(f);
}

/** Every open tile reachable from the start (the generators only ever add solid tiles that keep this). */
export function connected(f: Floor) {
  const d = distances(f, f.start, (x, y) => passable(f, x, y));
  for (let i = 0; i < f.w * f.h; i++) if (d[i] < 0 && !isSolid(f, i % f.w, (i - i % f.w) / f.w) && f.tiles[i] !== T.Up) return false;
  return true;
}
function isSolid(f: Floor, x: number, y: number) { return !passable({ ...f, npcs: [] }, x, y); }
/** Fill any open pocket the start cannot reach (a pool or pillar cutting a corner) with wall. */
function keepOpen(f: Floor): Floor {
  const d = distances(f, f.start, (x, y) => passable(f, x, y));
  for (let i = 0; i < f.w * f.h; i++) {
    const x = i % f.w, y = (i - x) / f.w;
    if (d[i] < 0 && passable(f, x, y) && f.tiles[i] !== T.Up) f.tiles[i] = T.Wall;
  }
  return f;
}

// ---- the cast ---------------------------------------------------------------------------------

const FIRST = ['Ada', 'Bram', 'Cora', 'Dunstan', 'Elsa', 'Fenn', 'Greta', 'Hob', 'Ines', 'Jory', 'Kesta', 'Lorne', 'Maud', 'Nils', 'Orla', 'Piet', 'Rosa', 'Sten', 'Tamsin', 'Wil'];
const TITLE: Record<QuestCall['role'] | 'shrine', string[]> = {
  giver: ['Reeve', 'Elder', 'Mayor', 'Steward'],
  site: ['Scout', 'Warden', 'Ranger', 'Delver'],
  sight: ['Keeper', 'Pilgrim', 'Old', 'Watcher'],
  deliver: ['Postmistress', 'Clerk', 'Goodwife', 'Goodman'],
  shrine: ['Keeper', 'Sister', 'Brother', 'Acolyte'],
};
const LOCALS = ['Local', 'Farmhand', 'Tinker', 'Traveller', 'Woodcutter', 'Fisher', 'Herbalist', 'Drover'];

/** The contact's name for a call ("Reeve Maud"); stable per place and quest. */
export function contactName(call: QuestCall, plan: Pick<InteriorPlan, 'id' | 'seed' | 'theme'>) {
  const h = ihash(plan.seed ^ 0xc0a7, hashId(plan.id), hashId(call.questId));
  const list = TITLE[plan.theme === 'shrine' ? 'shrine' : call.role];
  return `${list[h % list.length]} ${FIRST[(h >>> 5) % FIRST.length]}`;
}

/**
 * Add the quest's people to a floor. `kind` picks where the contact stands: by the throne (castles:
 * the ruler is the contact), by the altar or landmark (sites), on a square well into town, or a few
 * steps in from a dungeon's stairs. Every NPC stands on open floor the party can reach, never on
 * another NPC, a stair or the gate, and never where it would cut the floor in two.
 */
export function questCast(floor: Floor, plan: Pick<InteriorPlan, 'id' | 'seed' | 'theme' | 'kind'>, calls: QuestCall[], opts: { hurt?: boolean } = {}): QuestCast {
  const f: Floor = { ...floor, tiles: floor.tiles, npcs: floor.npcs.map(n => ({ ...n, at: { ...n.at } })), stops: floor.stops.slice() };
  const r = rngOf(ihash(plan.seed ^ 0x7a1c, hashId(plan.id), hashId(calls.map(c => c.questId).join('|'))));
  const call = calls.find(c => c.story) ?? calls[0];
  const from = f.start;
  const dist = distances(f, from);
  const reachCount = () => { const d = distances(f, from); let n = 0; for (let i = 0; i < d.length; i++) if (d[i] >= 0) n++; return n; };
  let open = reachCount();
  let goals = goalCount(f, 0);
  const used = new Set<number>([...f.npcs.map(n => n.at.y * f.w + n.at.x), from.y * f.w + from.x,
    ...[f.miniBoss, f.boss, f.hidden].filter((c): c is Cell => !!c).map(c => c.y * f.w + c.x)]);
  const usable = (c: Cell) => {
    const i = c.y * f.w + c.x, t = f.tiles[i];
    if (c.x < 1 || c.y < 1 || c.x >= f.w - 1 || c.y >= f.h - 1 || used.has(i) || dist[i] < 2) return false;
    if (t === T.Up || t === T.Down || t === T.Portal || t === T.Door || t === T.Stairs || t === T.Bridge || t === T.Chest) return false;
    if (!passable(f, c.x, c.y)) return false;
    // Not right by the gate or another NPC (they'd crowd the way in).
    if (f.npcs.some(n => Math.abs(n.at.x - c.x) + Math.abs(n.at.y - c.y) < 2)) return false;
    return true;
  };
  /** Stand someone at the best usable cell (lowest score), keeping the floor in one piece. */
  const place = (role: NpcRole, name: string, score: (c: Cell, d: number) => number): number => {
    const cands: { c: Cell; s: number }[] = [];
    for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
      const c = { x, y };
      if (usable(c)) cands.push({ c, s: score(c, dist[y * f.w + x]) + (r() % 100) / 1000 });
    }
    cands.sort((a, b) => a.s - b.s);
    for (const { c } of cands.slice(0, 40)) {
      f.npcs.push({ role, name, at: c });
      const n = reachCount();
      if (n === open - 1 && goalCount(f, 1) >= goals) { open = n; goals = goalCount(f, 0); used.add(c.y * f.w + c.x); return f.npcs.length - 1; }
      f.npcs.pop();
    }
    return -1;
  };
  const maxD = Math.max(...Array.from(dist));
  // The contact.
  let contact = -1;
  if (plan.kind === 'castle') contact = f.npcs.findIndex(n => n.role === 'ruler');
  if (contact < 0) {
    const name = contactName(call, plan);
    const anchor = anchorOf(f, plan.kind);
    const want = plan.kind === 'dungeon' ? Math.min(7, Math.max(3, maxD >> 2)) : Math.max(4, Math.round(maxD * 0.6));
    contact = place('quest', name, (c, d) => anchor
      ? Math.abs(c.x - anchor.x) + Math.abs(c.y - anchor.y) + Math.abs(d - want) * 0.2
      : Math.abs(d - want));
  }
  // The local stands beside the way to the contact, about a third of the way in.
  const way = contact >= 0 ? pathTo(f, from, f.npcs[contact].at) : [];
  const onWay = new Set(way.map(c => c.y * f.w + c.x));
  const mid = way[Math.floor(way.length * 0.4)] ?? from;
  const localName = `${LOCALS[r() % LOCALS.length]} ${FIRST[r() % FIRST.length]}`;
  const local = place('local', localName, c => (onWay.has(c.y * f.w + c.x) ? 50 : 0) + Math.abs(c.x - mid.x) + Math.abs(c.y - mid.y));
  // Sometimes a third: a healer (always when the party is hurt) or a merchant, near the contact.
  const roll = r() % 3;
  const extraRole: ExtraRole | null = opts.hurt || roll === 0 ? 'healer' : roll === 1 && plan.kind !== 'dungeon' ? 'merchant' : null;
  let extra = -1;
  if (extraRole) {
    const near = contact >= 0 ? f.npcs[contact].at : mid;
    const name = extraRole === 'healer' ? `${plan.theme === 'shrine' ? 'Sister' : 'Healer'} ${FIRST[r() % FIRST.length]}` : `Pedlar ${FIRST[r() % FIRST.length]}`;
    extra = place(extraRole === 'healer' ? 'healer' : 'merchant', name, c => (onWay.has(c.y * f.w + c.x) ? 50 : 0) + Math.abs(Math.abs(c.x - near.x) + Math.abs(c.y - near.y) - 3));
  }
  const order = [local, extra, contact].filter(i => i >= 0);
  return { floor: f, contact, local, extra: extra >= 0 ? extra : -1, extraRole: extra >= 0 ? extraRole : null, order };
}

/** Where the contact should stand near: the altar or landmark heart, a town's square, or nowhere in particular. */
function anchorOf(f: Floor, kind: InteriorPlan['kind']): Cell | null {
  if (kind === 'site') {
    for (let i = 0; i < f.tiles.length; i++) if (f.tiles[i] === T.Altar) return { x: i % f.w, y: Math.floor(i / f.w) + 1 };
  }
  if (kind === 'town') {
    const sq = f.spots?.find(s => s.kind === 'fountain' || s.kind === 'market' || s.kind === 'well');
    if (sq) return sq.at;
    const board = f.stops.find(s => s.kind === 'board');
    if (board) return board.at;
  }
  return null;
}

/** Stairs, chests, the boss, stops and people the party can reach (ignoring the last `skip` NPCs): an NPC must never wall one off. */
function goalCount(f: Floor, skip: number) {
  const d = distances(f, f.start, (x, y) => passable(f, x, y));
  const near = (c: Cell) => d[c.y * f.w + c.x] >= 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const x = c.x + dx, y = c.y + dy;
    return x >= 0 && y >= 0 && x < f.w && y < f.h && d[y * f.w + x] >= 0;
  });
  const goals = [f.up, ...(f.down ? [f.down] : []), ...f.chests, ...(f.boss ? [f.boss] : []), ...(f.portal ? [f.portal] : []), ...(f.miniBoss ? [f.miniBoss] : []),
    ...f.stops.map(s => s.at), ...f.npcs.slice(0, f.npcs.length - skip).map(n => n.at), ...(f.spots ?? []).map(s => s.at)];
  return goals.filter(near).length;
}

// ---- what they say ----------------------------------------------------------------------------

const pick = <T>(list: T[], h: number) => list[h % list.length];

/** The contact's line when the party reaches them (the quest step completes as they finish). */
export function contactLine(call: QuestCall, place: string, h: number): string {
  const p = place.replace(/^The /, 'the ');
  switch (call.role) {
    case 'giver': return pick([
      `You came! I hoped you would. Sit a moment: there is news, and a road for you.`,
      `So you are the four the roads talk of. ${call.title}? Yes. Listen well.`,
      `Welcome to ${p}. I have been watching the gate for you all morning.`,
    ], h);
    case 'site': return pick([
      `You found ${p}. The way in starts past me. Keep your torches high.`,
      `I mapped the first hall of ${p}. The rest is yours. Mind the dark.`,
      `Turn back? No? Then good luck in there. I will tell them you came.`,
    ], h);
    case 'sight': return pick([
      `Few walk this far to see ${p}. Stay a while. It was worth the road.`,
      `Look up. That is ${p}. Older than any kingdom, they say.`,
      `Travellers leave a pebble here for luck. Here, take one of mine.`,
    ], h);
    case 'deliver': return pick([
      `Letters? For me? You walked all this way! Here, for your trouble.`,
      `At last, the post! I thought the roads had swallowed it.`,
      `My sister's hand, I'd know it anywhere. Thank you, truly.`,
    ], h);
  }
}

export const HEALER_LINES = ['Hold still. There, good as new.', 'A little salve, a little rest. Off you go, whole again.', 'Bruises and blisters, I see. Not any more.'];
export const MERCHANT_LINES = ['Maps, string and dried apples. Nothing you need, but look anyway!', 'Fresh bread for the road? On the house, for heroes.', 'Prices are fair and the bread is warm. Safe roads, friends!'];
