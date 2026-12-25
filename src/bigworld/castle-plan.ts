// The map of a castle's inside (Todd 2026-12-25: "do a full pass on the inside of towns and the inside of castles.
// Make them more interesting, adventurous, mysterious, and exciting to explore, with more places to go... Just make
// them bigger and more interesting").
//
// One floor, laid out like a real castle, north at the top:
//
//   [ cellar level: the undercroft and its vaults (north of the keep, or down its west or east side) ]
//   [ corner tower ]  wing rooms | throne room | wing rooms  [ corner tower ]
//                     wing rooms | great hall  | wing rooms            (two rooms deep each side: an inner one off the
//                     wing rooms | lower hall  | wing rooms             hall and an outer one behind it, or one wide room)
//   wall-  [ range ]        the inner ward: a court (garden, hedge maze, cloister...)        [ range ]  wall-
//   walk   ----------------------------------- the inner wall and its gate -------------------------    walk
//   (up    [ outbuildings ]  the outer ward: the yard, the sparring ring, the fountain  [ outbuildings ] (up
//   stairs)[ gate tower ] [ lodge ]            [ gatehouse ]            [ lodge ] [ gate tower ]        stairs)
//
// The cellar is "downstairs" and the wall-walks "upstairs": areas of the same map, joined by stair tiles. Which rooms a
// castle has is drawn by its seed from a pool of about sixty kinds (each of the six styles has two only it has), and
// so are the column widths, the doors (with extra ones, so the keep has loops rather than dead ends), the hidden
// closets, the secret passage between two rooms, the sealed vault in the cellar and the locked doors.
//
// Everything a room holds is placed through `solid` / `person`, which refuse a cell that would wall anything off: with
// every secret door open the whole keep is one piece. A pure function of the plan (seeded randoms only).
//
// Note: interior.ts imports castle-gen.ts, which imports this file: nothing here may use their exports at module load.
import { ihash } from './noise';
import { hashId, SOLID, T, type Cell, type Feature, type Floor, type InteriorPlan, type Npc, type NpcRole, type Spot, type SpotKind, type Stop } from './interior';
import type { CastleRoom, Decor, DecorKind, RoomKind } from './town-life';
import { castleRelic, castleStyle, MAX_CHESTS, personalityOf, type CastleStyle, type Keep, type KeepLink, type Personality, type Say, type Who } from './castle-gen';

const rngOf = (seed: number) => { let k = 0; return () => ihash(seed, k++, 0xca5) >>> 0; };

// ---- names ---------------------------------------------------------------------------------------

const GUARDS = ['Sir Bram', 'Dame Ilsa', 'Sir Oswin', 'Dame Petra', 'Sir Tobin', 'Dame Wren', 'Sir Hale', 'Dame Corra', 'Sir Edric', 'Dame Lys', 'Sir Gareth', 'Dame Odile'];
const SMITHS = ['Hagen', 'Marta', 'Orrin', 'Bess', 'Gundra', 'Tov'];
const MERCHANTS = ['Pim', 'Sella', 'Quill', 'Rudd', 'Maro', 'Fitch'];
const SAGES = ['Elder Maelis', 'Elder Thorne', 'Elder Sabine', 'Elder Corvo', 'Elder Yarrow', 'Elder Ombre'];
const GUESTS = ['Lady Fenna', 'Lord Ambry', 'Baroness Quell', 'Lord Pell', 'Lady Ysmay', 'Count Orlo', 'Duchess Wynn', 'the Ambassador', 'Dame Hesper', 'Lord Tamsin'];
const COOKS = ['Mother Huddle', 'Big Rolf', 'Cook Agnet', 'Old Saffron', 'Cook Barnaby'];
const FOLK = ['Hob', 'Tilda', 'Wick', 'Marigold', 'Odo', 'Nettie', 'Garret', 'Posy', 'Alder', 'Fern', 'Bartle', 'Sorrel', 'Jem', 'Lise', 'Corwin', 'Maud'];
const SAINTS = ['St. Aldo', 'St. Brigid', 'St. Cuthwin', 'the Dawn', 'the Lantern', 'St. Elowen'];
const TOWERS = ['the Raven Tower', 'the Bell Tower', 'the Star Tower', 'the Wind Tower', 'the Maiden Tower', 'the Watch Tower', 'the Lantern Tower', 'the Old Tower'];
const DYNASTY = ['the old kings', 'the first queens', 'the Founders', 'the Hollow Crown', 'the Seven Lords'];

/** Where a kind of room may stand (w: a keep wing, r: an inner-ward range, o: an outbuilding or gate lodge, c: the cellar) and what it is called. */
interface Def { t: string; n: string[]; wide?: boolean; minW?: number; minH?: number; only?: CastleStyle }
const DEFS: Partial<Record<RoomKind, Def>> = {
  solar: { t: 'w', n: ['{ruler}’s solar', 'the solar', 'the lady’s bower'] },
  bedchamber: { t: 'w', n: ['the royal bedchamber', '{ruler}’s bedchamber'] },
  nursery: { t: 'w', n: ['the nursery', 'the royal nursery'] },
  'war-room': { t: 'w', n: ['the war room', 'the council of war'] },
  'map-room': { t: 'wr', n: ['the map room', 'the chart room'] },
  'music-room': { t: 'wr', n: ['the music room', 'the minstrels’ room'] },
  ballroom: { t: 'w', n: ['the ballroom', 'the hall of mirrors'], wide: true, minW: 12 },
  'trophy-hall': { t: 'w', n: ['the trophy hall', 'the hall of beasts'], wide: true },
  gallery: { t: 'w', n: ['the long gallery', 'the portrait gallery', 'the hall of banners'], wide: true },
  'guest-rooms': { t: 'wro', n: ['the guest rooms', 'the ambassadors’ rooms'], wide: true },
  bathhouse: { t: 'wr', n: ['the bathhouse', 'the royal baths'], wide: true, minW: 8, minH: 6 },
  laboratory: { t: 'w', n: ['the alchemist’s laboratory', 'the stillroom'] },
  scriptorium: { t: 'wr', n: ['the scriptorium', 'the scribes’ room'] },
  shrine: { t: 'wr', n: ['the shrine of {saint}', 'the little shrine'] },
  'guard-room': { t: 'wo', n: ['the guard room', 'the watch room'] },
  'servants-hall': { t: 'wo', n: ['the servants’ hall'] },
  laundry: { t: 'o', n: ['the laundry', 'the wash-house'] },
  pantry: { t: 'wc', n: ['the pantry', 'the larder'] },
  greenhouse: { t: 'r', n: ['the greenhouse', 'the orangery'] },
  aviary: { t: 'r', n: ['the aviary'] },
  forge: { t: 'o', n: ['the forge', 'the smithy'] },
  barracks: { t: 'o', n: ['the barracks'] },
  stables: { t: 'o', n: ['the stables'] },
  mews: { t: 'o', n: ['the mews', 'the falcon mews'] },
  kennels: { t: 'o', n: ['the kennels'] },
  'well-room': { t: 'o', n: ['the well house'] },
  menagerie: { t: 'o', n: ['the menagerie', 'the royal menagerie'], minW: 8 },
  'wine-cellar': { t: 'c', n: ['the wine cellar', 'the buttery'] },
  cistern: { t: 'c', n: ['the cistern', 'the great cistern'], minW: 7, minH: 6 },
  tomb: { t: 'c', n: ['the tomb of the founder', 'the tomb of {dynasty}'] },
  oubliette: { t: 'c', n: ['the oubliette', 'the forgotten cell'] },
  dungeon: { t: 'c', n: ['the dungeons', 'the old cells'], minW: 7 },
  // Only one style has these.
  'round-table': { t: 'wr', n: ['the hall of the round table'], wide: true, minW: 9, minH: 7, only: 'stone' },
  'spice-store': { t: 'oc', n: ['the spice store', 'the caravan store'], only: 'sand' },
  'hot-spring': { t: 'rc', n: ['the hot spring', 'the steam baths'], minW: 7, minH: 6, only: 'ice' },
  'heart-tree': { t: 'wr', n: ['the hall of the heart-tree', 'the grove hall'], wide: true, minW: 9, minH: 7, only: 'elven' },
  'summoning-circle': { t: 'c', n: ['the summoning chamber', 'the circle room'], minW: 7, minH: 6, only: 'dark' },
  ossuary: { t: 'cr', n: ['the ossuary', 'the bone chapel'], only: 'dark' },
  'smugglers-dock': { t: 'c', n: ['the smugglers’ dock', 'the sea cave'], minW: 7, minH: 6, only: 'sea' },
};
/** Fixed and special rooms: their names. */
const NAMES: Partial<Record<RoomKind, string[]>> = {
  treasury: ['the treasury'], kitchen: ['the kitchens', 'the great kitchen', 'the castle kitchens'],
  library: ['the library', 'the library of {short}', 'the old library'], chapel: ['the chapel', 'the chapel of {saint}', 'the castle chapel'],
  crypt: ['the crypt of {dynasty}'], armory: ['the armory'], vault: ['the vault', 'the deep vault'], storeroom: ['a storeroom', 'the old stores', 'the lumber room'],
  'wizard-tower': ['the wizard’s tower'], observatory: ['the observatory'], 'clock-tower': ['the clock tower'], 'bell-tower': ['the bell tower'], lighthouse: ['the lighthouse', 'the beacon tower'],
  garden: ['the cloister garden', 'the queen’s garden', 'the walled garden'], 'hedge-maze': ['the hedge maze'], cloister: ['the cloister'],
  'sun-court': ['the sun court'], 'ice-garden': ['the ice garden'], 'moon-pool': ['the court of the moon pool'], tiltyard: ['the tiltyard'],
};
/** A ruler's taste: rooms this personality is three times as likely to have. */
const TASTE: Record<Personality, RoomKind[]> = {
  stern: ['war-room', 'scriptorium', 'guard-room', 'barracks'], jovial: ['ballroom', 'music-room', 'guest-rooms', 'kennels'], scholarly: ['map-room', 'scriptorium', 'laboratory', 'greenhouse'],
  warlike: ['war-room', 'trophy-hall', 'forge', 'barracks'], anxious: ['shrine', 'guard-room', 'oubliette', 'well-room'], dreamy: ['music-room', 'gallery', 'aviary', 'bathhouse'],
};
const HIDDEN_NAME: Partial<Record<RoomKind, string>> = {
  library: 'the hidden study', crypt: 'the sealed ossuary', treasury: 'the secret vault', kitchen: 'the smugglers’ larder', pantry: 'the smugglers’ larder',
  chapel: 'the reliquary', solar: 'the secret stair', bedchamber: 'the priest hole', dungeon: 'the escape tunnel', gallery: 'the forgotten gallery', garden: 'the overgrown grotto',
  armory: 'the hidden arsenal', 'war-room': 'the spymaster’s closet', laboratory: 'the forbidden shelf', 'wine-cellar': 'the oldest vintage', 'guest-rooms': 'the listening post',
  'trophy-hall': 'the poacher’s hoard', scriptorium: 'the banned books', barracks: 'the deserter’s stash', 'map-room': 'the lost charts', 'music-room': 'the silent organ loft',
};
const SEALED = ['the walled-up chamber', 'the forgotten shrine', 'the lost treasury', 'the sealed archive', 'the old king’s hoard'];
const SPOT_OF: Partial<Record<RoomKind, SpotKind>> = {
  library: 'library', scriptorium: 'library', 'map-room': 'library', armory: 'armory', forge: 'armory', tower: 'rooftop', rampart: 'rooftop', 'wizard-tower': 'rooftop', observatory: 'rooftop', 'clock-tower': 'rooftop',
  'bell-tower': 'rooftop', lighthouse: 'rooftop', crypt: 'cellar', dungeon: 'cellar', undercroft: 'cellar', 'wine-cellar': 'cellar', cistern: 'cellar', tomb: 'cellar', oubliette: 'cellar', ossuary: 'cellar',
  'summoning-circle': 'cellar', 'smugglers-dock': 'cellar', garden: 'garden', 'hedge-maze': 'garden', cloister: 'garden', 'sun-court': 'garden', 'ice-garden': 'garden', 'moon-pool': 'garden', greenhouse: 'garden',
  chapel: 'church', shrine: 'church', stables: 'farm', mews: 'farm', kennels: 'farm', menagerie: 'farm', courtyard: 'fountain', 'well-room': 'well', gatehouse: 'castle', throne: 'castle',
};
/** The level a kind of room is on (CastleRoom.area). */
const TOWER_KINDS: RoomKind[] = ['wizard-tower', 'observatory', 'clock-tower', 'bell-tower', 'tower'];
const isTower = (k: RoomKind | undefined) => !!k && (TOWER_KINDS.includes(k) || k === 'lighthouse');

interface R { x: number; y: number; w: number; h: number }
/** A place for a room: a keep wing (inner / outer / one wide room), an inner-ward range, an outbuilding or gate lodge, a cellar vault. */
interface Slot { q: R; tag: 'w' | 'r' | 'o' | 'c'; side: number; row: number; col?: 'inner' | 'outer' | 'wide'; lodge?: boolean; kind?: RoomKind; room: number; shut?: 'secret' | 'lock'; door?: Cell; front?: Cell }

/**
 * The keep for an intact castle: a pure function of (world seed, castle id, name, ruler, region palette).
 * Throws nothing; every room (with its hidden and locked doors open) is reachable from the gate.
 * `opts.secrets`: the doors already found (bitmask over keep.secrets), drawn and walked as open.
 */
export function castleFloor(plan: InteriorPlan, opts: { secrets?: number } = {}): Floor {
  const r = rngOf(ihash(plan.seed ^ 0xca57e, hashId(plan.id), 12));
  const ri = (a: number, b: number) => b <= a ? a : a + r() % (b - a + 1);
  const pick = <V>(list: readonly V[]) => list[r() % list.length];
  const chance = (n: number, d: number) => r() % d < n;
  const shuffle = <V>(l: V[]) => { for (let k = l.length - 1; k > 0; k--) { const j = r() % (k + 1); [l[k], l[j]] = [l[j], l[k]]; } return l; };
  const c = plan.castle!;
  const short = plan.name.replace(/^(The|Castle) /, '');
  const style = castleStyle(plan.seed, plan.id, plan.palette);
  const personality = personalityOf(plan.seed, plan.id);
  const named = (s: string) => s.replace('{short}', short).replace('{ruler}', c.ruler).replace('{saint}', SAINTS[short.length % SAINTS.length]).replace('{dynasty}', DYNASTY[short.length % DYNASTY.length]);
  const nameOf = (k: RoomKind) => named(pick(DEFS[k]?.n ?? NAMES[k] ?? [`the ${k.replace(/-/g, ' ')}`]));

  // ---- the ground plan ---------------------------------------------------------------------------
  // Columns of the keep: outer west | inner west | the spine (odd, so the carpet runs down the middle) | inner east | outer east.
  const b = ri(8, 11) * 2 + 1;
  const wi = [ri(10, 13), ri(10, 13)], wo = [ri(9, 12), ri(9, 12)];
  const R = r() % 4 ? 3 : 2;
  const hs = [ri(10, 12), ri(12, 15), ri(8, 10)].slice(0, R);
  const hI = ri(13, 17), hO = ri(16, 20), hG = 7;
  const cellarAt = (['north', 'north', 'west', 'east'] as const)[r() % 4];
  const dC = ri(6, 8), CB = dC + 4;                     // a cellar vault's depth; the band: vaults, a wall, the corridor (2), a wall
  const X0 = cellarAt === 'west' ? CB + 1 : 4;          // otherwise: the wall-walk (2) between two walls
  const KW = wo[0] + wi[0] + b + wi[1] + wo[1] + 4;
  const X1 = X0 + KW;
  const W = X1 + (cellarAt === 'east' ? CB + 1 : 4);
  const Y = [cellarAt === 'north' ? CB + 1 : 1];
  for (let k = 0; k < R; k++) Y.push(Y[k] + hs[k] + 1);
  const YI = Y[R], YO = YI + hI + 1, YG = YO + hO + 1, H = YG + hG + 2;
  const xo = [X0, X1 - wo[1]], xi = [X0 + wo[0] + 1, X1 - wo[1] - 1 - wi[1]], xs = xi[0] + wi[0] + 1;
  const cx = xs + (b >> 1);
  const KH = Y[R] - 1 - Y[0];                           // the keep's rows, top to bottom

  const tiles = new Uint8Array(W * H);
  const idx = (x: number, y: number) => y * W + x;
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const get = (x: number, y: number) => inMap(x, y) ? tiles[idx(x, y)] : T.Wall;
  const set = (x: number, y: number, t: number) => { if (inMap(x, y)) tiles[idx(x, y)] = t; };
  const fill = (q: R, t: number = T.Floor) => { for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) set(x, y, t); };
  const keepM = new Uint8Array(W * H);   // cells that must stay open (doors, paths, stops)
  const hold = (x: number, y: number) => { if (inMap(x, y)) keepM[idx(x, y)] = 1; };
  const held = (x: number, y: number) => !inMap(x, y) || keepM[idx(x, y)] === 1;
  const rooms: CastleRoom[] = [];
  const addRoom = (kind: RoomKind, name: string, q: R, extra: Partial<CastleRoom> = {}) => { rooms.push({ kind, name, x: q.x, y: q.y, w: q.w, h: q.h, ...extra }); return rooms.length - 1; };
  const doorAt = (x: number, y: number, dx: number, dy: number, t: number = T.Door): Cell => { set(x, y, t); hold(x, y); hold(x - dx, y - dy); hold(x + dx, y + dy); return { x, y }; };
  /** A door in the wall two rooms share (they stand side by side or one above the other), `m` cells clear of the corners. */
  const link = (a: R, q: R, t: number = T.Door, m = 1): Cell | null => {
    if (a.x + a.w + 1 === q.x || q.x + q.w + 1 === a.x) {
      const y0 = Math.max(a.y, q.y) + m, y1 = Math.min(a.y + a.h, q.y + q.h) - 1 - m;
      return y1 < y0 ? null : doorAt(a.x < q.x ? a.x + a.w : q.x + q.w, ri(y0, y1), 1, 0, t);
    }
    if (a.y + a.h + 1 === q.y || q.y + q.h + 1 === a.y) {
      const x0 = Math.max(a.x, q.x) + m, x1 = Math.min(a.x + a.w, q.x + q.w) - 1 - m;
      return x1 < x0 ? null : doorAt(ri(x0, x1), a.y < q.y ? a.y + a.h : q.y + q.h, 0, 1, t);
    }
    return null;
  };
  /** Cut a length into n parts with a wall between each, none shorter than min. */
  const split = (total: number, n: number, min: number) => {
    while (n > 1 && (total - (n - 1)) / n < min) n--;
    const room = total - (n - 1), base = Math.floor(room / n);
    const out = new Array<number>(n).fill(base);
    out[n - 1] += room - base * n;
    for (let k = 0; k + 1 < n; k++) { const d = Math.min(ri(0, 2), out[k] - min); out[k] -= d; out[k + 1] += d; }
    return out;
  };

  // The spine.
  const spine: R[] = hs.map((h, k) => ({ x: xs, y: Y[k], w: b, h }));
  const throneR = spine[0], hallR = spine[1], lowR: R | null = spine[2] ?? null;
  // The wards and the gate row.
  const rw = [ri(10, 13), ri(10, 13)], ow = [ri(8, 11), ri(8, 11)];
  const court: R = { x: X0 + rw[0] + 1, y: YI, w: KW - rw[0] - rw[1] - 2, h: hI };
  const yard: R = { x: X0, y: YO, w: KW, h: hO };
  const yx0 = X0 + ow[0] + 1, yx1 = X1 - ow[1] - 2;      // the open yard between the outbuildings
  const gateR: R = { x: cx - 4, y: YG, w: 9, h: hG };
  const towerW: R = { x: X0 - 3, y: YG, w: 8, h: hG }, towerE: R = { x: X1 - 5, y: YG, w: 8, h: hG };
  const walks: R[] = [{ x: X0 - 3, y: YI, w: 2, h: YG - 1 - YI }, { x: X1 + 1, y: YI, w: 2, h: YG - 1 - YI }];

  // ---- which room goes where ------------------------------------------------------------------------
  const slots: Slot[] = [];
  const tSide = r() % 2 ? 1 : -1, kSide = r() % 2 ? 1 : -1;
  for (let row = 0; row < R; row++) for (const side of [-1, 1]) {
    const s = side < 0 ? 0 : 1, y = Y[row], h = hs[row];
    if (row >= 1 && !(row === 1 && side === kSide) && chance(1, 4)) {
      slots.push({ q: { x: Math.min(xo[s], xi[s]), y, w: wo[s] + wi[s] + 1, h }, tag: 'w', side, row, col: 'wide', room: -1 });
    } else {
      slots.push({ q: { x: xi[s], y, w: wi[s], h }, tag: 'w', side, row, col: 'inner', room: -1 });
      slots.push({ q: { x: xo[s], y, w: wo[s], h }, tag: 'w', side, row, col: 'outer', room: -1 });
    }
  }
  // Inner-ward ranges: one tall building or two, each side.
  for (const side of [-1, 1]) {
    const s = side < 0 ? 0 : 1, x = side < 0 ? X0 : X1 - rw[1];
    const parts = hI >= 14 && chance(2, 3) ? split(hI, 2, 6) : [hI];
    let y = YI;
    for (const h of parts) { slots.push({ q: { x, y, w: rw[s], h }, tag: 'r', side, row: 0, room: -1 }); y += h + 1; }
  }
  // Outbuildings down each side of the outer ward (two a side; the last rows by the gate towers stay open), and the gate lodges.
  const outCol = hO - 3;
  for (const side of [-1, 1]) {
    const s = side < 0 ? 0 : 1, x = side < 0 ? X0 : X1 - ow[1];
    let y = YO;
    for (const h of split(outCol, 2, 5)) { slots.push({ q: { x, y, w: ow[s], h }, tag: 'o', side, row: 0, room: -1 }); y += h + 1; }
  }
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? X0 + 6 : cx + 6, x1 = side < 0 ? cx - 6 : X1 - 7, len = x1 - x0 + 1;
    let x = x0;
    for (const w of split(len, len >= 15 ? 2 : 1, 6)) { slots.push({ q: { x, y: YG, w, h: hG }, tag: 'o', side, row: 1, lodge: true, room: -1 }); x += w + 1; }
  }
  // The cellar: a corridor against the keep, vaults off its far side.
  const north = cellarAt === 'north';
  const corridor: R = north ? { x: X0, y: dC + 2, w: KW, h: 2 } : { x: cellarAt === 'west' ? dC + 2 : X1 + 1, y: Y[0], w: 2, h: KH };
  {
    const len = north ? KW : KH, parts = split(len, Math.max(3, Math.min(7, Math.round(len / ri(9, 12)))), 6);
    let u = north ? X0 : Y[0];
    for (const l of parts) {
      const q: R = north ? { x: u, y: 1, w: l, h: dC } : { x: cellarAt === 'west' ? 1 : X1 + 4, y: u, w: dC, h: l };
      slots.push({ q, tag: 'c', side: 0, row: 0, room: -1 });
      u += l + 1;
    }
  }
  const at = (row: number, side: number, col: Slot['col']) => slots.find(s => s.tag === 'w' && s.row === row && s.side === side && s.col === col);
  const fits = (s: Slot, k: RoomKind) => { const d = DEFS[k]; return !d || (s.q.w >= (d.minW ?? 5) && s.q.h >= (d.minH ?? 5) && (s.col !== 'wide' || !!d.wide)); };
  const used = new Set<RoomKind>();
  const give = (s: Slot | undefined, k: RoomKind) => { if (!s || s.kind) return false; s.kind = k; used.add(k); return true; };
  /** Put a kind in a free slot of one of these tags (tried in order). */
  const place = (k: RoomKind, tags: string, want?: (s: Slot) => boolean) => {
    for (const tag of tags) {
      const free = slots.filter(s => !s.kind && s.tag === tag && fits(s, k) && (!want || want(s)));
      if (free.length) return give(pick(free), k);
    }
    return false;
  };
  give(at(0, tSide, 'inner'), 'treasury');
  give(at(1, kSide, 'inner'), 'kitchen');
  give(at(1, kSide, 'outer'), pick(['pantry', 'servants-hall', 'pantry'] as const));
  // The keep's top corners: one is always a tower with something in it, the other often.
  const corners = shuffle([-1, 1]);
  const towerKinds = shuffle(TOWER_KINDS.slice());
  give(at(0, corners[0], 'outer'), style === 'sea' ? 'lighthouse' : towerKinds[0]);
  if (chance(1, 2)) give(at(0, corners[1], 'outer'), towerKinds[1]);
  place('library', chance(1, 2) ? 'wr' : 'rw');
  place('chapel', chance(2, 3) ? 'rw' : 'wr');
  place('armory', 'o', s => !s.lodge);
  place('guard-room', 'o', s => !!s.lodge);
  place('crypt', 'c');
  // What only this style has (before the cellar fills up).
  for (const [k, d] of Object.entries(DEFS) as [RoomKind, Def][]) if (d.only === style) place(k, shuffle(d.t.split('')).join(''));
  if (chance(9, 10)) place('dungeon', 'c');
  if (chance(4, 5)) place('wine-cellar', 'c');
  // The lower hall (a keep of three rows): a gallery, a trophy hall or a ballroom on the carpet's way.
  const lowKind: RoomKind | null = lowR ? pick(['gallery', 'trophy-hall', 'ballroom', 'gallery'] as const) : null;
  if (lowKind) used.add(lowKind);
  const courtKind: RoomKind = style === 'sand' ? 'sun-court' : style === 'ice' ? 'ice-garden' : style === 'elven' ? 'moon-pool' : pick(['garden', 'hedge-maze', 'cloister', 'garden', 'hedge-maze'] as const);
  // The cellar's shut vaults: one sealed behind a secret door, and often the vault behind a locked one.
  const cellarFree = () => slots.filter(s => s.tag === 'c' && !s.kind);
  if (cellarFree().length > 1) { const s = pick(cellarFree()); s.kind = 'secret'; s.shut = 'secret'; }
  if (cellarFree().length > 1 && chance(3, 4)) { const s = pick(cellarFree()); s.kind = 'vault'; s.shut = 'lock'; used.add('vault'); }
  // Everything else: drawn from the pool, no kind twice, the ruler's taste weighing in.
  for (const s of slots) {
    if (s.kind) continue;
    const pool: RoomKind[] = [];
    for (const [k, d] of Object.entries(DEFS) as [RoomKind, Def][]) {
      if (used.has(k) || d.only || !d.t.includes(s.tag) || !fits(s, k)) continue;
      for (let n = TASTE[personality].includes(k) ? 3 : 1; n > 0; n--) pool.push(k);
    }
    if (pool.length) give(s, pick(pool)); else s.kind = 'storeroom';
  }

  // ---- carve ----------------------------------------------------------------------------------------
  for (const q of spine) fill(q);
  fill(court); fill(yard); fill(gateR); fill(towerW); fill(towerE); fill(corridor);
  for (const q of walks) fill(q);
  for (const s of slots) {
    if (s.tag === 'o' && !s.lodge) {
      // An outbuilding stands in the yard: walls round it.
      for (let y = s.q.y - 1; y <= s.q.y + s.q.h; y++) for (let x = s.q.x - 1; x <= s.q.x + s.q.w; x++) if (x >= yard.x && x < yard.x + yard.w && y >= yard.y && y < yard.y + yard.h) set(x, y, T.Wall);
    }
    fill(s.q);
  }
  // Round the towers off (their corners).
  const round = (q: R) => { for (const [x, y] of [[q.x, q.y], [q.x + q.w - 1, q.y], [q.x, q.y + q.h - 1], [q.x + q.w - 1, q.y + q.h - 1]]) if (!held(x, y)) set(x, y, T.Wall); };

  const start: Cell = { x: cx, y: YG + hG - 1 }, gate: Cell = { x: cx, y: YG + hG };
  set(gate.x, gate.y, T.Up);
  hold(start.x, start.y); hold(gate.x, gate.y);

  // ---- doors ----------------------------------------------------------------------------------------
  // The way up the middle: gate, yard, inner gate, court, the keep's halls, the throne (three cells wide).
  for (const y of [...Y.slice(1, R).map(v => v - 1), YI - 1, YO - 1, YG - 1]) for (const dx of [-1, 0, 1]) doorAt(cx + dx, y, 0, 1, dx ? T.Door : T.Carpet);
  // The keep's wings: every inner room opens off the spine, every outer room off the inner one; and doors up and down between them.
  const wings = slots.filter(s => s.tag === 'w');
  for (const s of wings) {
    if (s.col !== 'outer') link(s.q, spine[s.row], T.Door, s.q.h >= 9 ? 3 : 1);
    else link(s.q, at(s.row, s.side, 'inner')!.q, T.Door, s.q.h >= 9 ? 3 : 1);
  }
  for (const a of wings) for (const q of wings) {
    if (a.side !== q.side || q.row !== a.row + 1) continue;
    const outer = a.col !== 'inner' && q.col !== 'inner';
    if (chance(outer ? 3 : 2, 5)) link(a.q, q.q);
  }
  // The inner ward: ranges open on the court (and now and then into the keep above, or one into the other); the lowest
  // inner rooms may open onto the court; posterns through the inner wall.
  const ranges = slots.filter(s => s.tag === 'r');
  for (const s of ranges) {
    link(s.q, court);
    for (const a of wings) if (a.row === R - 1 && a.side === s.side && a.col !== 'inner' && s.q.y === YI && chance(1, 2)) link(a.q, s.q);
    const below = ranges.find(q => q.side === s.side && q.q.y === s.q.y + s.q.h + 1);
    if (below && chance(1, 2)) link(s.q, below.q);
  }
  for (const a of wings) if (a.row === R - 1 && a.col !== 'outer' && chance(3, 5)) link(a.q, court);
  const outs = slots.filter(s => s.tag === 'o' && !s.lodge), lodges = slots.filter(s => s.lodge);
  for (const side of [-1, 1]) {
    if (!chance(1, 2)) continue;
    const x = side < 0 ? ri(Math.max(court.x + 1, yx0 + 1), cx - 7) : ri(cx + 7, Math.min(court.x + court.w - 2, yx1 - 1));
    if (Math.abs(x - cx) >= 6 && get(x, YO) === T.Floor) doorAt(x, YO - 1, 0, 1);
  }
  // The outer ward: every outbuilding opens on the yard; some into each other, or up into the range above.
  for (const s of outs) {
    doorAt(s.side < 0 ? s.q.x + s.q.w : s.q.x - 1, ri(s.q.y + 1, s.q.y + s.q.h - 2), 1, 0);
    const below = outs.find(q => q.side === s.side && q.q.y === s.q.y + s.q.h + 1);
    if (below && chance(2, 5)) link(s.q, below.q);
    const above = ranges.find(q => q.side === s.side && q.q.y + q.q.h + 1 === s.q.y);
    if (above && chance(1, 3)) link(above.q, s.q);
  }
  // Gate lodges open up onto the yard; the one by the gatehouse may have a side door into it, the one by a tower into the tower.
  for (const s of lodges) {
    doorAt(ri(s.q.x + 1, s.q.x + s.q.w - 2), YG - 1, 0, 1);
    if (chance(1, 2)) link(s.q, gateR);
    if (chance(2, 5)) link(s.q, s.side < 0 ? towerW : towerE);
  }
  doorAt(X0 + 2, YG - 1, 0, 1); doorAt(X1 - 3, YG - 1, 0, 1);
  // The wall-walks: stairs up from each gate tower, and down into an outbuilding and a range on the way round.
  walks.forEach((q, k) => {
    for (let x = q.x; x < q.x + 2; x++) doorAt(x, YG - 1, 0, 1, T.Stairs);
    const wx = k ? X1 : X0 - 1, side = k ? 1 : -1;
    const o = outs.find(s => s.side === side && s.q.y === YO), g = shuffle(ranges.filter(s => s.side === side))[0];
    for (const s of [o, g]) if (s) doorAt(wx, ri(s.q.y + 1, s.q.y + s.q.h - 2), 1, 0, T.Stairs);
  });
  // The cellar: vault doors onto the corridor (shut ones are found later), and stairs down from the keep.
  const cellars = slots.filter(s => s.tag === 'c');
  for (const s of cellars) {
    const q = s.q;
    if (north) { const x = ri(q.x + 1, q.x + q.w - 2); s.door = { x, y: dC + 1 }; s.front = { x, y: dC + 2 }; hold(x, dC); }
    else { const y = ri(q.y + 1, q.y + q.h - 2), wx = cellarAt === 'west' ? dC + 1 : X1 + 3, dx = cellarAt === 'west' ? 1 : -1; s.door = { x: wx, y }; s.front = { x: wx + dx, y }; hold(wx - dx, y); }
    set(s.door.x, s.door.y, s.shut ? T.Floor : T.Door);
    hold(s.door.x, s.door.y); hold(s.front.x, s.front.y);
  }
  {
    // Two stairs (a loop through the cellar), into rooms of the keep that are not the throne room.
    const hosts = shuffle(wings.filter(s => north ? s.row === 0 : (cellarAt === 'west' ? s.side < 0 : s.side > 0) && s.col !== 'inner'));
    const first = hosts[0], second = hosts.find(s => s !== first && (north ? s.side !== first.side : s.row !== first.row)) ?? hosts[1];
    for (const s of [first, second]) {
      if (!s) continue;
      if (north) doorAt(ri(s.q.x + 1, s.q.x + s.q.w - 2), Y[0] - 1, 0, 1, T.Stairs);
      else doorAt(cellarAt === 'west' ? X0 - 1 : X1, ri(s.q.y + 1, s.q.y + s.q.h - 2), 1, 0, T.Stairs);
    }
  }
  for (const s of wings) if (s.col === 'outer' && s.row === 0 && isTower(s.kind)) round(s.q);
  round(towerW); round(towerE);

  // ---- rooms ----------------------------------------------------------------------------------------
  const theRoom = addRoom('throne', 'the throne room', throneR, { area: 'keep' });
  const hallRoom = addRoom('hall', `the great hall of ${short}`, hallR, { area: 'keep' });
  const lowRoom = lowR && lowKind ? addRoom(lowKind, nameOf(lowKind), lowR, { area: 'keep' }) : -1;
  const courtRoom = addRoom(courtKind, named(pick(NAMES[courtKind] ?? ['the inner ward'])), court, { area: 'inner' });
  const yardRoom = addRoom('courtyard', 'the outer bailey', yard, { area: 'outer' });
  const gateRoom = addRoom('gatehouse', 'the gatehouse', gateR, { area: 'gate' });
  const twName = shuffle(TOWERS.slice());
  const towerRooms = [addRoom('tower', twName[0], towerW, { area: 'gate' }), addRoom('tower', twName[1], towerE, { area: 'gate' })];
  const cellarRoom = addRoom('undercroft', 'the undercroft', corridor, { area: 'cellar' });
  const walkRooms = walks.map((q, k) => addRoom('rampart', k ? 'the east wall-walk' : 'the west wall-walk', q, { area: 'rampart' }));
  const AREA = { w: 'keep', r: 'inner', o: 'outer', c: 'cellar' } as const;
  for (const s of slots) {
    const k = s.kind!;
    const name = k === 'secret' ? pick(SEALED) : k === 'tower' ? twName[2 + (s.side > 0 ? 1 : 0)] : nameOf(k);
    s.room = addRoom(k, name, s.q, { area: s.lodge ? 'gate' : isTower(k) ? 'tower' : AREA[s.tag], ...(s.shut ? { hidden: true } : {}), ...(s.shut === 'lock' ? { locked: true } : {}) });
  }

  const npcs: Npc[] = [];
  const stops: (Stop & { room: number })[] = [];
  const chests: Cell[] = [];
  const features: Feature[] = [];
  const decor: Decor[] = [];
  const npcM = new Uint8Array(W * H);
  const secrets: Keep['secrets'] = [];
  const towers: Keep['towers'] = [];
  let crypt: Keep['crypt'] = null;
  const coffins: Cell[] = [], beds: Cell[] = [], dummies: Cell[] = [], sparring: Cell[] = [];
  let royal: Cell = { x: cx, y: Y[0] };

  // ---- connectivity-safe placement -------------------------------------------------------------
  // A solid tile or a person goes only where every open cell stays reachable from the gate. Most cells are settled
  // by looking at their eight neighbours (the open ones still touch each other); the rest by a flood fill.
  // `sealM`: a secret passage and its two doors, shut while the castle is furnished, so nothing comes to depend on
  // it for a way through. `hideM`: the cells of a hidden closet; only the closet's own things go there.
  const sealM = new Uint8Array(W * H), hideM = new Uint8Array(W * H);
  let inCloset = false;
  const solidT = SOLID;   // (a local: the flood fill below looks it up a million times a castle)
  const blocked = (i: number) => solidT[tiles[i]] === 1 || npcM[i] === 1 || sealM[i] === 1;
  const queue = new Int32Array(W * H), seen = new Uint8Array(W * H);
  const reach = () => {
    seen.fill(0);
    let n = 0, head = 0, tail = 0;
    queue[tail++] = idx(start.x, start.y); seen[queue[0]] = 1;
    while (head < tail) {
      const i = queue[head++]; n++;
      const x = i % W;
      if (x > 0 && !seen[i - 1] && !blocked(i - 1)) { seen[i - 1] = 1; queue[tail++] = i - 1; }
      if (x < W - 1 && !seen[i + 1] && !blocked(i + 1)) { seen[i + 1] = 1; queue[tail++] = i + 1; }
      if (i >= W && !seen[i - W] && !blocked(i - W)) { seen[i - W] = 1; queue[tail++] = i - W; }
      if (i < W * (H - 1) && !seen[i + W] && !blocked(i + W)) { seen[i + W] = 1; queue[tail++] = i + W; }
    }
    return n;
  };
  let open = 0;
  /** Recount after carving in bulk; any open pocket the gate cannot reach is walled up. */
  const settle = () => {
    open = reach();
    for (let i = 0; i < W * H; i++) if (!seen[i] && !blocked(i) && tiles[i] !== T.Up) tiles[i] = T.Wall;
  };
  const free = (x: number, y: number) => inMap(x, y) && !blocked(idx(x, y));
  const safeHere = (x: number, y: number) => {
    const n = free(x, y - 1), e = free(x + 1, y), s = free(x, y + 1), w = free(x - 1, y);
    const orth = +n + +e + +s + +w;
    if (orth <= 1) return true;
    const joins = +(n && e && free(x + 1, y - 1)) + +(e && s && free(x + 1, y + 1)) + +(s && w && free(x - 1, y + 1)) + +(w && n && free(x - 1, y - 1));
    return orth - joins <= 1;
  };
  /** Make cell i impassable (apply), if nothing gets cut off; undo otherwise. */
  const shut = (x: number, y: number, apply: () => void, undo: () => void) => {
    if (safeHere(x, y)) { apply(); open--; return true; }
    apply();
    const n = reach();
    if (n === open - 1) { open = n; return true; }
    undo();
    return false;
  };
  const solid = (x: number, y: number, t: number) => {
    if (!inMap(x, y)) return false;
    const i = idx(x, y);
    if (tiles[i] !== T.Floor || keepM[i] || npcM[i] || (hideM[i] && !inCloset)) return false;
    if (!SOLID[t]) { tiles[i] = t; return true; }
    return shut(x, y, () => { tiles[i] = t; }, () => { tiles[i] = T.Floor; });
  };
  /** Keep one open neighbour of a person or solid target, so nothing placed later walls them in. */
  const guard = (x: number, y: number) => {
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) if (free(x + dx, y + dy)) { hold(x + dx, y + dy); return; }
  };
  const person = (who: Who, role: NpcRole, name: string, x: number, y: number, extra: Partial<Npc> = {}) => {
    if (!inMap(x, y)) return -1;
    const i = idx(x, y), t = tiles[i];
    if (keepM[i] || npcM[i] || hideM[i] || (t !== T.Floor && t !== T.Road && t !== T.Grass && t !== T.Throne)) return -1;
    if (t === T.Throne) npcM[i] = 1;
    else if (!shut(x, y, () => { npcM[i] = 1; }, () => { npcM[i] = 0; })) return -1;
    npcs.push({ role, name, at: { x, y }, ...extra, who });
    guard(x, y);
    return npcs.length - 1;
  };
  /** Someone in a room (a seeded cell away from the walls), with a talk stop unless `talk` is false. */
  const P = (who: Who, role: NpcRole, name: string, q: R, room: number, o: { say?: Say; talk?: boolean; act?: Npc['act'] } = {}) => {
    const cells: Cell[] = [], m = q.w >= 4 && q.h >= 4 ? 1 : 0;
    for (let y = q.y + m; y < q.y + q.h - m; y++) for (let x = q.x + m; x < q.x + q.w - m; x++) cells.push({ x, y });
    for (let k = 0; k < 30 && cells.length; k++) {
      const p = cells.splice(r() % cells.length, 1)[0];
      const n = person(who, role, name, p.x, p.y, { ...(o.say ? { say: o.say } : {}), ...(o.act ? { act: o.act } : {}) });
      if (n >= 0) { if (o.talk !== false) stops.push({ at: p, kind: 'talk', npc: n, room }); return n; }
    }
    return -1;
  };
  // Chests: a keep holds about what the old, smaller keeps held (3-8, each opens once, ever). At most four stand in
  // the open, thinned by chance so no part of the castle is favoured, and two or three hidden rooms hold one.
  const OPEN_CHESTS = 4, HIDDEN_CHESTS = 2 + r() % 2;
  const chestIn = (q: R, room: number, stop = true) => {
    if (chests.length >= (stop ? OPEN_CHESTS : MAX_CHESTS) || (stop && !chance(1, 2))) return -1;
    const cells: Cell[] = [{ x: q.x, y: q.y }, { x: q.x + q.w - 1, y: q.y }, { x: q.x, y: q.y + q.h - 1 }, { x: q.x + q.w - 1, y: q.y + q.h - 1 }];
    for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) if (x === q.x || x === q.x + q.w - 1 || y === q.y || y === q.y + q.h - 1) cells.push({ x, y });
    for (const p of cells) {
      if (!solid(p.x, p.y, T.Chest)) continue;
      guard(p.x, p.y);
      chests.push(p);
      if (stop) stops.push({ at: p, kind: 'crate', room, chest: chests.length - 1 });
      return chests.length - 1;
    }
    return -1;
  };
  const D = (kind: DecorKind, x: number, y: number, hue = 0) => { decor.push({ kind, at: { x, y }, ...(hue ? { hue } : {}) }); };
  /** A piece of furniture: solid, drawn by its decor kind. */
  const prop = (kind: DecorKind, x: number, y: number, hue = 0, t: number = T.KProp) => { if (!solid(x, y, t)) return false; D(kind, x, y, hue); return true; };
  const water = (q: R) => { for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) solid(x, y, T.Pool); };
  const walkable = (x: number, y: number) => { const t = get(x, y); return free(x, y) && !(hideM[idx(x, y)] && !inCloset) && (t === T.Floor || t === T.Road || t === T.Carpet || t === T.Grass || t === T.Flower); };
  /**
   * Something to do: a solid thing (or, with `flat`, a mark on the floor the party stands on) with a stop beside it.
   * Returns its index in floor.features, or -1 when there was no room for it.
   */
  const feat = (kind: string, x: number, y: number, room: number, o: { name?: string; hue?: number; flat?: boolean; npc?: number } = {}) => {
    let stand: Cell | null = null;
    if (o.flat) {
      if (!walkable(x, y) || get(x, y) === T.Carpet) return -1;
      stand = { x, y };
    } else {
      if (!solid(x, y, T.KProp)) return -1;
      for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) if (walkable(x + dx, y + dy)) { stand = { x: x + dx, y: y + dy }; break; }
      if (!stand) { tiles[idx(x, y)] = T.Floor; open++; return -1; }
    }
    hold(stand.x, stand.y);
    D(kind as DecorKind, x, y, o.hue ?? 0);
    features.push({ kind, at: { x, y }, stand, room, ...(o.name ? { name: o.name } : {}), ...(o.npc !== undefined && o.npc >= 0 ? { npc: o.npc } : {}) });
    stops.push({ at: stand, kind: 'feature', feature: features.length - 1, room });
    return features.length - 1;
  };
  /** Something on the wall above a room (a portrait, a clock face): the party stands under it. */
  const wallUsed = new Set<number>();
  const wallFeat = (kind: string, x: number, y: number, room: number, name?: string, hue = 0) => {
    if (get(x, y) !== T.Wall || !walkable(x, y + 1) || wallUsed.has(idx(x, y))) return -1;
    wallUsed.add(idx(x, y));
    hold(x, y + 1);
    D(kind as DecorKind, x, y, hue);
    features.push({ kind, at: { x, y }, stand: { x, y: y + 1 }, room, ...(name ? { name } : {}) });
    stops.push({ at: { x, y: y + 1 }, kind: 'feature', feature: features.length - 1, room });
    return features.length - 1;
  };
  const climb = (x: number, y: number, room: number) => {
    hold(x, y);
    towers.push({ at: { x, y }, room, name: rooms[room].name });
    stops.push({ at: { x, y }, kind: 'tower', room });
    D('stair', x, y);
  };

  // ---- hidden rooms, a secret passage, locked doors ---------------------------------------------------
  // The sealed vaults of the cellar first (their doors were cut above).
  for (const s of cellars) if (s.shut) secrets.push({ door: s.door!, front: s.front!, room: s.room, chest: -1, name: rooms[s.room].name, ...(s.shut === 'lock' ? { lock: true as const } : {}) });
  // A secret passage behind one of the keep's inner rooms: from the hall or throne room to the outer room beyond.
  if (chance(7, 10)) {
    for (const s of shuffle(wings.filter(x => x.col === 'inner' && x.q.h >= 9))) {
      const q = s.q, x0 = q.x, x1 = q.x + q.w - 1;
      const edge = shuffle([0, 1]).find(top => { const ly = top ? q.y : q.y + q.h - 1, wy = top ? q.y + 1 : q.y + q.h - 2; for (let x = x0; x <= x1; x++) if (held(x, ly) || held(x, wy)) return false; return !held(x0 - 1, ly) && !held(x1 + 1, ly); });
      if (edge === undefined) continue;
      const ly = edge ? q.y : q.y + q.h - 1, wy = edge ? q.y + 1 : q.y + q.h - 2;
      if (!walkable(x0 - 2, ly) || !walkable(x1 + 2, ly)) continue;
      for (let x = x0; x <= x1; x++) { set(x, wy, T.Wall); hold(x, ly); }
      for (let x = x0 - 1; x <= x1 + 1; x++) sealM[idx(x, ly)] = 1;
      const lane = addRoom('secret', 'a secret passage', { x: x0, y: ly, w: q.w, h: 1 }, { hidden: true, area: 'keep' });
      const k0 = secrets.length;
      for (const [dx, fx] of [[x0 - 1, x0 - 2], [x1 + 1, x1 + 2]]) {
        set(dx, ly, T.Floor); hold(dx, ly); hold(fx, ly);
        secrets.push({ door: { x: dx, y: ly }, front: { x: fx, y: ly }, room: lane, chest: -1, name: 'a secret passage' });
      }
      secrets[k0].pass = k0 + 1; secrets[k0 + 1].pass = k0;
      s.q = edge ? { x: q.x, y: q.y + 2, w: q.w, h: q.h - 2 } : { x: q.x, y: q.y, w: q.w, h: q.h - 2 };
      Object.assign(rooms[s.room], s.q);
      break;
    }
  }
  // Hidden closets in the corners of rooms (two to four); one of them may be a locked strongroom instead.
  {
    const want = 2 + r() % 3;
    let made = 0, locked = false;
    const hosts = shuffle(slots.filter(s => !s.shut && s.q.w >= 8 && s.q.h >= 7 && !isTower(s.kind)));
    for (const s of hosts) {
      if (made >= want) break;
      const q = s.q, cw = q.w >= 11 && chance(1, 2) ? 4 : 3, ch = 3;
      for (const [left, top] of shuffle([[1, 1], [0, 1], [1, 0], [0, 0]])) {
        const cq: R = { x: left ? q.x : q.x + q.w - cw, y: top ? q.y : q.y + q.h - ch, w: cw, h: ch };
        const wx = left ? cq.x + cw : cq.x - 1, wy = top ? cq.y + ch : cq.y - 1;
        let ok = true;
        for (let y = Math.min(cq.y, wy); y <= Math.max(cq.y + ch - 1, wy) && ok; y++) for (let x = Math.min(cq.x, wx); x <= Math.max(cq.x + cw - 1, wx); x++) if (held(x, y) || get(x, y) !== T.Floor) { ok = false; break; }
        const dy = cq.y + 1, fx = left ? wx + 1 : wx - 1;
        if (!ok || get(fx, dy) !== T.Floor) continue;
        for (let y = Math.min(cq.y, wy); y <= Math.max(cq.y + ch - 1, wy); y++) set(wx, y, T.Wall);
        for (let x = Math.min(cq.x, wx); x <= Math.max(cq.x + cw - 1, wx); x++) set(x, wy, T.Wall);
        set(wx, dy, T.Floor); hold(wx, dy); hold(fx, dy); hold(left ? wx - 1 : wx + 1, dy);
        for (let y = cq.y; y < cq.y + ch; y++) for (let x = cq.x; x < cq.x + cw; x++) hideM[idx(x, y)] = 1;
        hideM[idx(wx, dy)] = 1;
        const lock = !locked && (s.kind === 'treasury' || s.kind === 'armory' || s.kind === 'wine-cellar' || s.kind === 'laboratory') && chance(2, 3);
        if (lock) locked = true;
        const name = lock ? (s.kind === 'treasury' ? 'the strongroom' : s.kind === 'armory' ? 'the armory cage' : s.kind === 'wine-cellar' ? 'the locked cellar' : 'the poison cabinet') : HIDDEN_NAME[s.kind!] ?? 'a hidden room';
        const room = addRoom('secret', name, cq, { hidden: true, area: rooms[s.room].area, ...(lock ? { locked: true } : {}) });
        secrets.push({ door: { x: wx, y: dy }, front: { x: fx, y: dy }, room, chest: -1, name, ...(lock ? { lock: true as const } : {}) });
        made++;
        break;
      }
    }
  }

  // ---- paths (kept open) -----------------------------------------------------------------------
  // The carpet: from the gatehouse up the middle to the throne (gravel across the wards).
  for (let y = Y[0] + 1; y < YG + hG; y++) {
    if (get(cx, y) !== T.Floor && get(cx, y) !== T.Carpet) continue;
    hold(cx, y);
    set(cx, y, y < YI - 1 || y >= YG - 1 ? T.Carpet : T.Road);
  }
  // The yard: a walk along the foot of the wall (lodges and towers open on it), one across the middle, a square round the fountain.
  const ym = YO + Math.max(5, (hO >> 1) - 1);
  for (const y of [ym + 2, YO + hO - 1]) for (let x = y === ym + 2 ? yx0 : X0; x <= (y === ym + 2 ? yx1 : X1 - 1); x++) if (get(x, y) === T.Floor) { set(x, y, T.Road); hold(x, y); }
  for (let y = ym - 1; y <= ym + 1; y++) for (let x = cx - 2; x <= cx + 2; x++) { set(x, y, T.Road); hold(x, y); }
  // The court: its walks are laid by its kind (below); the way through the middle stays clear.
  for (let y = YI; y < YI + hI; y++) for (const dx of [-1, 1]) hold(cx + dx, y);
  // The cellar corridor and the wall-walks stay clear to walk.
  for (let y = corridor.y; y < corridor.y + corridor.h; y++) for (let x = corridor.x; x < corridor.x + corridor.w; x++) if (north ? y === corridor.y + 1 : x === (cellarAt === 'west' ? corridor.x + 1 : corridor.x)) hold(x, y);
  walks.forEach((q, k) => { for (let y = q.y; y < q.y + q.h; y++) hold(k ? q.x : q.x + 1, y); });
  settle();

  // ---- furnish ------------------------------------------------------------------------------------
  const gName = shuffle(GUARDS.slice());
  let gN = 0;
  const knight = () => gName[gN++ % gName.length];
  const folk = (title: string) => `${title} ${pick(FOLK)}`;
  /** A table: counters in a row, laid with `kind` (food, flasks, maps...). */
  const table = (x: number, y: number, len: number, kind: DecorKind = 'table') => { for (let k = 0; k < len; k++) prop(kind, x + k, y, (x + k) * 3 + y, T.Counter); };
  const cot = (x: number, y: number) => { if (prop('cot', x, y, 0, T.Counter)) beds.push({ x, y }); };

  // The throne room: the throne and the ruler at the top, guards either side, rows of pillars, the founder's portrait.
  {
    const q = throneR;
    set(cx, q.y, T.Throne);
    settle();
    person('ruler', 'ruler', `${c.title} ${c.ruler}`, cx, q.y);
    stops.push({ at: { x: cx, y: q.y + 1 }, kind: 'ruler', room: theRoom });
    hold(cx, q.y + 1);
    person('throne-guard', 'guard', knight(), cx - 2, q.y); person('throne-guard', 'guard', knight(), cx + 2, q.y);
    const pStep = 2 + r() % 2, pOff = 3 + r() % Math.max(1, (b >> 1) - 4);
    for (let y = q.y + 2; y < q.y + q.h - 1; y += pStep) { solid(cx - pOff, y, T.Pillar); solid(cx + pOff, y, T.Pillar); }
    wallFeat('portrait', cx + (chance(1, 2) ? 4 : -4), q.y - 1, theRoom, `the portrait of the first ${c.title.toLowerCase()}`);
    P('page', 'villager', folk('Page'), { x: q.x, y: q.y + 2, w: q.w, h: q.h - 3 }, theRoom);
    if (chance(1, 2)) feat('armor-stand', q.x, q.y + q.h - 1, theRoom, { name: 'a suit of armor' });
    // The dais: braziers and standards either side of the throne, suits of armour along the walls.
    for (const dx of [-4, 4]) prop('brazier', cx + dx, q.y + 1);
    for (const dx of [-6, 6]) if (cx + dx > q.x && cx + dx < q.x + q.w - 1) prop('banner-stand', cx + dx, q.y, dx > 0 ? 1 : 0);
    for (let y = q.y + 3; y < q.y + q.h - 1; y += 3) { prop('armor-stand', q.x, y); prop('armor-stand', q.x + q.w - 1, y); }
    prop('candle', q.x, q.y); prop('candle', q.x + q.w - 1, q.y);
  }
  // The great hall: long tables each side of the carpet (two or three rows), guests feasting, the jester, a minstrel, the hearth.
  let jester = -1;
  {
    const q = hallR;
    const rows = q.h >= 12 ? [q.y + 2, q.y + (q.h >> 1), q.y + q.h - 3] : [q.y + 2, q.y + q.h - 3];
    const tl = Math.min(6, (b >> 1) - 3);
    let n = 0;
    const guests = shuffle(GUESTS.slice());
    for (const ty of rows) {
      table(cx - 1 - tl, ty, tl, 'food'); table(cx + 2, ty, tl, 'food');
      for (const [gx, gy] of [[cx - 3, ty - 1], [cx + 3, ty + 1], [cx - tl, ty + 1], [cx + tl, ty - 1]]) if (person('guest', 'villager', guests[n % guests.length], gx, gy, { act: 'feast' }) >= 0) n++;
    }
    stops.push({ at: { x: cx, y: q.y + (q.h >> 1) + (q.h >= 12 ? 1 : 0) }, kind: 'banquet', room: hallRoom });
    for (const [x, y] of [[q.x + 1, q.y + 1], [q.x + q.w - 2, q.y + 1], [q.x + 1, q.y + q.h - 2], [q.x + q.w - 2, q.y + q.h - 2]]) solid(x, y, T.Pillar);
    prop('fireplace', q.x + 3, q.y, 0); prop('fireplace', q.x + q.w - 4, q.y, 0);
    jester = P('jester', 'villager', folk('Jester'), { x: q.x, y: q.y + 1, w: q.w, h: q.h - 2 }, hallRoom);
    P('minstrel', 'villager', `the Bard ${pick(FOLK)}`, { x: q.x, y: q.y + 1, w: q.w, h: q.h - 2 }, hallRoom);
  }

  /** Furnish a room by its kind: what stands in it, who is there, what there is to do. `out`: its far (outer) side is west (-1) or east (1). */
  const furnish = (kind: RoomKind, q: R, room: number, out: number) => {
    const { x, y, w, h } = q, x1 = x + w - 1, y1 = y + h - 1, mx = x + (w >> 1), my = y + (h >> 1);
    const fx = out <= 0 ? x : x1, nx = out <= 0 ? x1 : x;       // the far wall's column, the near one's
    const top = (k: DecorKind, step = 1, from = 0, t: number = T.KProp) => { for (let i = from; i < w; i += step) prop(k, x + i, y, i, t); };
    const inner: R = { x, y: y + 1, w, h: h - 1 };
    switch (kind) {
      case 'treasury': {
        royal = { x: mx, y };
        keepM[idx(mx, y)] = 0;
        if (!solid(mx, y, T.KProp)) set(mx, y, T.KProp);
        hold(mx, y + 1);
        stops.push({ at: { x: mx, y: y + 1 }, kind: 'treasury', room });
        for (let i = 0; i < w; i++) if (x + i !== mx) prop('gold', x + i, y, i);
        P('treasurer', 'guard', folk('Treasurer'), inner, room, { say: 'scribe', talk: false });
        feat('treasure-pile', fx, y1, room, { name: 'a heap of old coin' });
        table(mx - 1, my + 1, 3, 'ledger');
        break;
      }
      case 'kitchen': {
        for (let i = 1; i < w - 1; i++) prop(i % 3 === 1 ? 'hearth' : 'food', x + i, y, (x + i) * 3 + y, T.Counter);
        table(x + 2, my, w - 4, 'food');
        P('cook', 'villager', pick(COOKS), inner, room, { say: 'cook' });
        P('scullion', 'villager', folk('Scullion'), inner, room, { say: 'maid', talk: false });
        feat('spit', x + 1, y1, room, { name: 'the roasting spit' });
        prop('barrel', x1, y1); prop('sacks', x1 - 1, y1);
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'library': {
        top('shelf', 1, 0, T.Counter);
        for (let yy = y + 3; yy < y1 - 1; yy += 3) for (let i = 2; i < w - 2; i++) if (i % 5 !== 0) prop('shelf', x + i, yy, i, T.Counter);
        const n = P('librarian', 'sage', pick(SAGES), inner, room, { talk: false });
        if (n >= 0) stops.push({ at: npcs[n].at, kind: 'sage', room });
        feat('bookcase', fx, y + 2, room, { name: 'a bookcase with one odd book' });
        feat('globe', nx === x ? x + 1 : x1 - 1, y1, room, { name: 'a great globe' });
        prop('desk', mx, y1, 1);
        break;
      }
      case 'chapel': {
        solid(mx, y, T.Altar);
        hold(mx, y + 1);
        for (let yy = y + 3; yy < y1; yy += 2) { for (let xx = x + 1; xx < mx - 1; xx++) prop('pew', xx, yy, 0, T.Counter); for (let xx = mx + 2; xx < x1; xx++) prop('pew', xx, yy, 0, T.Counter); }
        person('chaplain', 'priest', `the chaplain of ${pick(SAINTS)}`, mx - 1, y + 1);
        stops.push({ at: { x: mx, y: y + 1 }, kind: 'chapel', room });
        D('flowers', x, y); D('flowers', x1, y);
        prop('candle', mx - 2, y); prop('candle', mx + 2, y);
        feat('statue', fx, y1, room, { name: `the statue of ${pick(SAINTS)}`, hue: 1 });
        break;
      }
      case 'shrine': {
        feat('statue', mx, y, room, { name: `the shrine of ${SAINTS[short.length % SAINTS.length]}`, hue: 1 });
        prop('candle', mx - 1, y); prop('candle', mx + 1, y);
        feat('font', mx, my + 1, room, { name: 'a stone font' });
        D('flowers', x, y1); D('flowers', x1, y1); D('rug', mx, y + 2, 2);
        P('hermit', 'priest', folk('Brother'), inner, room);
        break;
      }
      case 'crypt': {
        const at0 = { x: mx, y: my };
        hold(mx, my);
        const cs: Cell[] = [];
        for (let yy = y + 1; yy < y1; yy += 3) for (let xx = x + 1; xx < x1; xx += 3) if (Math.abs(xx - mx) + Math.abs(yy - my) >= 2 && prop('coffin', xx, yy)) cs.push({ x: xx, y: yy });
        coffins.push(...cs);
        crypt = { room, at: at0, coffins: cs.slice(0, 6) };
        stops.push({ at: at0, kind: 'crypt', room });
        chestIn(q, room);
        D('cobweb', x, y); D('cobweb', x1, y);
        break;
      }
      case 'tomb': {
        feat('sarcophagus', mx, my, room, { name: 'the founder’s sarcophagus' });
        for (const [dx, dy] of [[-2, -1], [2, -1], [-2, 1], [2, 1]]) prop('candle', mx + dx, my + dy);
        prop('statue', x, y, 2); prop('statue', x1, y, 2);
        chestIn(q, room);
        D('cobweb', x1, y1);
        break;
      }
      case 'dungeon': {
        // Cells along the far wall: bars with a door gap each, a prisoner in one.
        const cy = north ? y + 2 : y + 2;
        for (let i = 0; i < w; i++) if (i % 4 !== 2) solid(x + i, cy, T.Bars);
        for (let i = 0; i < w; i += 4) for (let yy = y; yy < cy; yy++) solid(x + i, yy, T.Bars);
        P('prisoner', 'villager', folk('Prisoner'), { x, y, w, h: 2 }, room, { say: 'prisoner' });
        P('jailer', 'guard', folk('Jailer'), { x, y: cy + 1, w, h: y1 - cy }, room, { say: 'jailer' });
        feat('lever', fx, y1, room, { name: 'a rusty lever' });
        prop('bucket', nx, y1);
        if (chance(1, 2)) chestIn({ x, y: cy + 1, w, h: y1 - cy }, room);
        break;
      }
      case 'oubliette': {
        feat('pit', mx, my, room, { name: 'the oubliette' });
        D('skeleton', x, y1); D('chains', x1, y); D('cobweb', x, y);
        prop('bucket', x1, y1);
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'wine-cellar': {
        top('cask', 1, 0);
        for (let i = 1; i < w - 1; i += 2) prop('bottles', x + i, y1);
        feat('cask', mx, my, room, { name: 'the great tun' });
        P('cellarer', 'villager', folk('Cellarer'), inner, room, { say: 'cook' });
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'cistern': {
        water({ x: x + 2, y: y + 2, w: w - 4, h: h - 4 });
        for (const [xx, yy] of [[x + 1, y + 1], [x1 - 1, y + 1], [x + 1, y1 - 1], [x1 - 1, y1 - 1]]) solid(xx, yy, T.Pillar);
        feat('well', mx, y + 1, room, { name: 'the cistern winch' });
        D('cobweb', x, y);
        break;
      }
      case 'vault': {
        for (let i = 0; i < w; i += 2) prop('gold', x + i, y, i);
        feat('strongbox', mx, my, room, { name: 'the iron strongbox' });
        feat('treasure-pile', x, y1, room, { name: 'the crown’s hoard' });
        prop('gold', x1, y1, 3);
        break;
      }
      case 'secret': {
        // A sealed vault of the cellar: whatever was walled up, long ago.
        prop('crate', x, y); prop('barrel', x1, y); D('cobweb', x1, y1); D('skeleton', mx, my); prop('statue', mx, y, 2);
        break;
      }
      case 'storeroom': {
        for (let i = 0; i < w; i += 2) prop(i % 4 ? 'barrel' : 'crate', x + i, y);
        prop('sacks', x, y1); prop('crate', x1, y1); D('cobweb', x1, y);
        if (chance(1, 3)) chestIn(q, room);
        break;
      }
      case 'pantry': {
        for (let i = 0; i < w; i++) prop(i % 3 === 0 ? 'barrel' : i % 3 === 1 ? 'sacks' : 'jars', x + i, y);
        table(x + 1, my + 1, Math.max(2, w - 4), 'food');
        feat('trapdoor', fx, y1, room, { name: 'a trapdoor to the cellars', flat: true });
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'servants-hall': {
        table(x + 2, my, w - 4, 'table');
        for (let i = 2; i < w - 2; i += 2) { D('bench', x + i, my - 1); D('bench', x + i, my + 1); }
        feat('loom', fx, y, room, { name: 'the big loom' });
        prop('fireplace', mx, y);
        P('maid', 'villager', folk('Maid'), inner, room, { say: 'maid' });
        P('page', 'villager', folk('Page'), inner, room, { talk: false });
        break;
      }
      case 'laundry': {
        feat('wash-tub', mx, my, room, { name: 'the great wash-tub' });
        water({ x: fx, y: y1 - 1, w: 1, h: 2 });
        for (let i = 1; i < w - 1; i += 2) D('linen', x + i, y + 1);
        prop('bucket', nx, y); prop('sacks', nx, y1);
        P('laundress', 'villager', folk('Laundress'), inner, room, { say: 'maid' });
        break;
      }
      case 'solar': {
        prop('fireplace', mx, y);
        feat('loom', fx, y + 1, room, { name: 'a half-woven tapestry' });
        feat('chessboard', mx, my + 1, room, { name: 'a game of chess, half played' });
        D('rug', mx, my, 1); prop('chair', mx - 1, my + 1); prop('chair', mx + 1, my + 1);
        P('lady', 'villager', folk(chance(1, 2) ? 'Lady' : 'Lord'), inner, room, { say: 'maid' });
        chestIn(q, room);
        break;
      }
      case 'bedchamber': {
        if (prop('royal-bed', mx, y)) { solid(mx - 1, y, T.KProp); solid(mx, y + 1, T.KProp); solid(mx - 1, y + 1, T.KProp); beds.push({ x: mx, y }); }
        prop('wardrobe', fx, y); prop('candle', mx + 1, y);
        feat('mirror', nx, y + 2, room, { name: 'a tall silver mirror' });
        D('rug', mx, my + 1, 3);
        P('maid', 'villager', folk('Chambermaid'), inner, room, { say: 'maid' });
        chestIn(q, room);
        break;
      }
      case 'nursery': {
        feat('cradle', mx, y + 1, room, { name: 'the royal cradle' });
        feat('throne-small', fx, y1, room, { name: 'a very small throne' });
        prop('toys', nx, y); prop('toys', mx + 2, my + 1, 1); D('rug', mx, my, 4);
        cot(x1 - 1, y);
        P('nurse', 'villager', folk('Nurse'), inner, room);
        P(chance(1, 2) ? 'prince' : 'princess', 'villager', `${chance(1, 2) ? 'Little' : 'Young'} ${pick(FOLK)}`, inner, room);
        break;
      }
      case 'war-room': {
        feat('map-table', mx, my, room, { name: 'the war table' });
        table(mx - 2, my, 2, 'maps'); table(mx + 1, my, 2, 'maps');
        top('rack', 2, 0);
        P('general', 'guard', `General ${pick(FOLK)}`, inner, room, { say: 'captain' });
        P('knight', 'guard', knight(), inner, room, { say: 'knight', talk: false });
        break;
      }
      case 'map-room': {
        top('scrolls', 1, 0, T.Counter);
        feat('globe', mx, my, room, { name: 'a globe of the known world' });
        feat('map-table', fx === x ? x + 1 : x1 - 1, y1 - 1, room, { name: 'a table of sea charts' });
        P('cartographer', 'villager', folk('Mapmaker'), inner, room, { say: 'scribe' });
        break;
      }
      case 'music-room': {
        feat('harp', mx, y + 1, room, { name: 'a golden harp' });
        prop('drum', fx, y); prop('organ', nx, y);
        for (let i = 2; i < w - 2; i += 2) prop('chair', x + i, y1 - 1);
        D('rug', mx, my, 2);
        P('minstrel', 'villager', folk('Minstrel'), inner, room);
        break;
      }
      case 'ballroom': {
        for (let yy = y + 1; yy < y1; yy += 3) { solid(x + 1, yy, T.Pillar); solid(x1 - 1, yy, T.Pillar); }
        D('chandelier', mx - 3, my); D('chandelier', mx + 3, my);
        if (q !== lowR) feat('mirror', mx, y, room, { name: 'a wall of mirrors' }); else feat('mirror', x, my, room, { name: 'a wall of mirrors' });
        P('dancer', 'villager', pick(GUESTS), { x: x + 2, y: y + 2, w: w - 4, h: h - 4 }, room);
        P('dancer', 'villager', pick(GUESTS), { x: x + 2, y: y + 2, w: w - 4, h: h - 4 }, room, { talk: false });
        P('minstrel', 'villager', folk('Fiddler'), { x: x + 2, y, w: w - 4, h: 2 }, room, { talk: false });
        break;
      }
      case 'trophy-hall': {
        for (let i = 2; i < w - 2; i += 3) if (Math.abs(x + i - cx) > 1 || q !== lowR) feat('trophy', x + i, y + (i % 2 ? 1 : h - 2), room, { name: pick(['a dragon’s tooth', 'a giant’s club', 'a stuffed owlbear', 'a kraken’s beak', 'the horn of a great stag']), hue: i });
        feat('armor-stand', x, y1, room, { name: 'a suit of armor (it moved?)' }); prop('armor-stand', x1, y1);
        P('squire', 'guard', folk('Squire'), inner, room, { say: 'knight' });
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'gallery': {
        for (let i = 1; i < w - 1; i += 3) if (Math.abs(x + i - cx) > 1) wallFeat('portrait', x + i, y - 1, room, pick(['a stern ancestor', 'a lady with a hawk', 'a king nobody remembers', 'a child with a wolfhound', 'a knight in black']), i);
        for (let i = 2; i < w - 2; i += 4) if (Math.abs(x + i - cx) > 2) prop('statue', x + i, y1, i % 3);
        P('steward', 'villager', folk('Steward'), inner, room, { say: 'steward' });
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'guest-rooms': {
        for (let i = 0; i < w; i += 3) cot(x + i, y);
        for (let i = 1; i < w; i += 3) prop('candle', x + i, y);
        feat('chessboard', mx, my + 1, room, { name: 'a board set for a game' });
        D('rug', mx, my, 1);
        P('guest', 'villager', pick(GUESTS), inner, room);
        P('spy', 'villager', pick(GUESTS), inner, room, { talk: false });
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'bathhouse': {
        water({ x: mx - Math.min(3, (w >> 1) - 2), y: my - 1, w: Math.min(6, w - 4), h: Math.min(3, h - 4) });
        feat('bath', mx, y, room, { name: 'the hot tap' });
        for (let i = 0; i < w; i += 2) if (x + i !== mx) prop('bench', x + i, y1);
        D('steam', mx - 1, my - 1); D('steam', mx + 1, my);
        P('bath-keeper', 'villager', folk('Bath-keeper'), inner, room);
        break;
      }
      case 'laboratory': {
        top('jars', 1, 0, T.Counter);
        feat('cauldron', mx, my, room, { name: 'a bubbling cauldron' });
        table(x + 1, y1 - 1, Math.max(2, (w >> 1) - 1), 'flasks');
        feat('crystal', fx, y1, room, { name: 'a humming crystal' });
        P('alchemist', 'sage', folk('Alchemist'), inner, room);
        break;
      }
      case 'scriptorium': {
        top('shelf', 1, 0, T.Counter);
        for (let yy = y + 3; yy < y1; yy += 2) for (let i = 1; i < w - 1; i += 3) prop('desk', x + i, yy, 0, T.Counter);
        feat('bookcase', fx, y1, room, { name: 'a shelf of chained books' });
        P('scribe', 'villager', folk('Scribe'), inner, room, { say: 'scribe' });
        P('scribe', 'villager', folk('Scribe'), inner, room, { say: 'scribe', talk: false });
        break;
      }
      case 'guard-room': {
        top('rack', 2, 0);
        table(mx - 1, my, 3, 'table');
        cot(fx, y1); cot(fx, y1 - 2);
        feat('armor-stand', nx, y1, room, { name: 'a suit of armor' });
        if (rooms[room].area === 'gate') feat('lever', nx, y + 1, room, { name: 'the portcullis winch' });
        P('guard', 'guard', knight(), inner, room, { say: 'knight' });
        P('guard', 'guard', knight(), inner, room, { say: 'gate', talk: false });
        break;
      }
      case 'armory': {
        top('rack', 2, 0);
        const n = P('armorer', 'smith', pick(SMITHS), inner, room, { talk: false });
        if (n >= 0) stops.push({ at: npcs[n].at, kind: 'smith', room });
        feat('weapon-rack', fx, y1, room, { name: 'a rack of old blades' });
        feat('armor-stand', nx, y1, room, { name: 'a suit of armor' });
        prop('crate', mx, y1);
        break;
      }
      case 'forge': {
        prop('forge', mx, y); prop('bellows', mx + 1, y); prop('trough', mx - 2, y);
        feat('anvil', mx, my, room, { name: 'the anvil' });
        prop('crate', fx, y1); prop('rack', nx, y);
        P('blacksmith', 'smith', pick(SMITHS), inner, room);
        break;
      }
      case 'barracks': {
        for (let i = 0; i < w; i += 2) cot(x + i, y);
        feat('weapon-rack', fx, y1, room, { name: 'the watch’s spears' });
        table(mx - 1, my + 1, 2, 'table');
        P('captain', 'guard', `Captain ${pick(FOLK)}`, inner, room, { say: 'captain' });
        P('squire', 'guard', folk('Squire'), inner, room, { talk: false });
        break;
      }
      case 'stables': {
        for (let i = 0; i < w; i += 3) prop('hay', x + i, y, 1);
        for (let i = 1; i < w; i += 3) prop('hay', x + i, y, 0);
        prop('trough', fx, y1); prop('hay', nx, y1, 0);
        P('stablehand', 'villager', folk('Stablehand'), inner, room, { say: 'stable' });
        break;
      }
      case 'mews': {
        feat('falcon-perch', mx, y, room, { name: 'the falcon’s perch' });
        feat('pigeon-loft', fx, y, room, { name: 'the pigeon loft' });
        prop('perch', nx, y); prop('crate', nx, y1);
        P('falconer', 'villager', folk('Falconer'), inner, room, { say: 'falconer' });
        break;
      }
      case 'kennels': {
        feat('kennel', mx, y, room, { name: 'the hounds’ kennel' });
        prop('kennel', x, y, 1); prop('kennel', x1, y, 2);
        D('dog', mx - 1, my + 1); D('dog', mx + 2, my, 1);
        P('kennel-master', 'villager', folk('Houndsman'), inner, room, { say: 'stable' });
        break;
      }
      case 'well-room': {
        feat('well', mx, my, room, { name: 'the castle well' });
        prop('bucket', fx, y); prop('bucket', nx, y1); prop('barrel', nx, y);
        P('maid', 'villager', folk('Maid'), inner, room, { say: 'maid' });
        break;
      }
      case 'menagerie': {
        // Cages along the top wall: a beast behind bars in each.
        let n = 0;
        const beasts = shuffle(['a sleepy bear', 'a very proud peacock', 'a two-headed lizard', 'a wolf with white eyes', 'a monkey in a tiny hat']);
        for (let i = 0; i + 2 < w; i += 4) {
          if (feat('cage', x + i + 1, y, room, { name: beasts[n % beasts.length], hue: n % 5 }) < 0) continue;
          solid(x + i, y, T.Bars); solid(x + i + 2, y, T.Bars);
          n++;
        }
        prop('hay', fx, y1); prop('bucket', nx, y1);
        P('beast-keeper', 'villager', folk('Keeper'), { x, y: y + 2, w, h: h - 2 }, room, { say: 'stable' });
        break;
      }
      case 'aviary': {
        for (let i = 1; i < w - 1; i += 3) prop('perch', x + i, y + (i % 2 ? 1 : 2), i);
        feat('cage', mx, my + 1, room, { name: 'a cage of songbirds', hue: 5 });
        solid(x, y1, T.Tree); solid(x1, y, T.Tree);
        P('falconer', 'villager', folk('Bird-keeper'), inner, room, { say: 'falconer' });
        break;
      }
      case 'greenhouse': {
        for (let yy = y + 1; yy < y1; yy += 2) for (let i = 1; i < w - 1; i++) if (i !== (w >> 1)) prop('planter', x + i, yy, i + yy);
        feat('strange-plant', mx, y, room, { name: 'a plant that snaps at flies' });
        P('gardener', 'villager', folk('Gardener'), q, room, { say: 'gardener' });
        break;
      }
      case 'observatory': {
        feat('telescope', mx, my, room, { name: 'the great telescope' });
        feat('orrery', fx === x ? x + 2 : x1 - 2, y1 - 1, room, { name: 'a brass orrery' });
        D('rug', mx, my + 1, 5); prop('scrolls', mx - 2, y + 1, 0, T.Counter); prop('scrolls', mx + 2, y + 1, 0, T.Counter);
        P('astronomer', 'sage', folk('Astronomer'), inner, room);
        break;
      }
      case 'wizard-tower': {
        feat('crystal', mx, my, room, { name: 'the wizard’s crystal ball' });
        feat('orrery', mx + 2, y + 1, room, { name: 'a model of the heavens' });
        prop('shelf', mx - 2, y + 1, 0, T.Counter); prop('shelf', mx - 1, y + 1, 1, T.Counter); prop('cauldron', mx - 2, y1 - 1);
        D('rug', mx, my + 1, 5);
        P('court-wizard', 'sage', folk('Magister'), inner, room);
        break;
      }
      case 'clock-tower': {
        feat('clock', mx, my, room, { name: 'the works of the great clock' });
        wallFeat('clock-face', mx, y - 1, room, 'the clock’s face');
        prop('crate', mx - 2, y + 1); prop('bellows', mx + 2, y1 - 1);
        P('clock-keeper', 'villager', folk('Clock-keeper'), inner, room);
        break;
      }
      case 'bell-tower': {
        feat('bell', mx, my, room, { name: 'the great bell' });
        prop('crate', mx - 2, y1 - 1);
        P('bell-ringer', 'villager', folk('Ringer'), inner, room);
        break;
      }
      case 'lighthouse': {
        feat('beacon', mx, my, room, { name: 'the beacon lamp' });
        prop('barrel', mx - 2, y + 1); prop('barrel', mx + 2, y + 1); prop('crate', mx + 2, y1 - 1);
        P('lamp-keeper', 'villager', folk('Lamp-keeper'), inner, room, { say: 'lookout' });
        break;
      }
      case 'tower': {
        P('lookout', 'guard', knight(), inner, room, { say: 'lookout' });
        prop('barrel', mx - 2, y + 1); prop('rack', mx + 2, y + 1);
        if (chance(1, 2)) chestIn({ x: x + 1, y: y + 1, w: w - 2, h: h - 2 }, room);
        break;
      }
      // ---- only one style has these ----
      case 'round-table': {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) solid(mx + dx, my + dy, T.KProp);
        feat('round-table', mx, my, room, { name: 'the round table' });
        for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [-2, -1], [2, 1]]) D('chair', mx + dx, my + dy);
        top('banner-stand', 3, 1);
        person('knight', 'guard', knight(), mx - 2, my + 1, { say: 'knight' }); person('knight', 'guard', knight(), mx + 2, my - 1, { say: 'knight' });
        break;
      }
      case 'spice-store': {
        for (let i = 0; i < w; i++) prop(i % 2 ? 'jars' : 'sacks', x + i, y, i);
        feat('spice-jars', mx, my, room, { name: 'jars of saffron and pepper' });
        prop('sacks', fx, y1, 2); prop('crate', nx, y1);
        P('spicer', 'villager', folk('Spicer'), inner, room);
        break;
      }
      case 'hot-spring': {
        water({ x: mx - 2, y: my - 1, w: 4, h: 3 });
        feat('hot-spring', mx, my - 2 >= y ? my - 2 : y, room, { name: 'a steaming spring' });
        D('steam', mx - 1, my - 1); D('steam', mx + 1, my + 1); D('steam', mx, my);
        prop('bench', x, y1); prop('bench', x1, y1); prop('ice-statue', x, y, 1);
        P('bath-keeper', 'villager', folk('Bath-keeper'), q, room);
        break;
      }
      case 'heart-tree': {
        for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) solid(mx + dx, my + dy, T.KProp);
        feat('heart-tree', mx, my, room, { name: 'the heart-tree' });
        for (let k = 0; k < w + h; k++) solid(ri(x, x1), ri(y, y1), T.Flower);
        prop('lantern', x, y); prop('lantern', x1, y); prop('lantern', x, y1); prop('lantern', x1, y1);
        P('moon-singer', 'villager', folk('Singer'), q, room);
        break;
      }
      case 'summoning-circle': {
        feat('summoning-circle', mx, my, room, { name: 'a circle chalked on the floor' });
        for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) prop('candle', mx + dx, my + dy, 1);
        prop('skulls', x, y); prop('shelf', x1, y, 3, T.Counter);
        P('acolyte', 'sage', folk('Acolyte'), q, room);
        break;
      }
      case 'ossuary': {
        top('skulls', 1, 0);
        feat('skull-shelf', mx, y1, room, { name: 'a wall of skulls (one of them winks)' });
        prop('candle', x, y1, 1); prop('candle', x1, y1, 1); D('bones', mx - 1, my); D('bones', mx + 1, my + 1);
        if (chance(1, 2)) chestIn(q, room);
        break;
      }
      case 'smugglers-dock': {
        // Black water at the far end, a boat tied up, crates on the quay.
        const wq: R = north ? { x, y, w, h: Math.max(2, h - 4) } : { x: fx === x ? x : x1 - Math.max(2, w - 4) + 1, y, w: Math.max(2, w - 4), h };
        water(wq);
        const bx = north ? mx : (fx === x ? wq.x + wq.w : wq.x - 1), by = north ? wq.y + wq.h : my;
        feat('boat', bx, by, room, { name: 'a boat with muffled oars' });
        prop('crate', nx, y1); prop('barrel', nx, y1 - 1); prop('crate', nx === x ? x + 1 : x1 - 1, y1);
        P('smuggler', 'villager', folk('Smuggler'), { x: north ? x : (fx === x ? wq.x + wq.w + 1 : x), y: north ? wq.y + wq.h + 1 : y, w: north ? w : w - wq.w - 1, h: north ? h - wq.h - 1 : h }, room);
        chestIn({ x: nx, y, w: 1, h }, room);
        break;
      }
    }
  };

  // The lower hall on the carpet's way.
  if (lowR && lowKind) furnish(lowKind, lowR, lowRoom, 0);

  // ---- the outer ward -----------------------------------------------------------------------------
  {
    // The fountain in the middle of the square.
    for (let x = cx - 1; x <= cx + 1; x++) { keepM[idx(x, ym)] = 0; tiles[idx(x, ym)] = T.Pool; }
    settle();
    features.push({ kind: 'fountain', at: { x: cx, y: ym }, stand: { x: cx, y: ym + 1 }, room: yardRoom, name: 'the bailey fountain' });
    stops.push({ at: { x: cx, y: ym + 1 }, kind: 'feature', feature: features.length - 1, room: yardRoom });
    D('fountain', cx, ym);
    // The sparring ring and its knights, dummies, a merchant's stall, trees by the walls.
    const ringSide = r() % 2 ? 1 : -1;
    const ry = ym + 4 <= YO + hO - 3 ? ym + 4 : ym - 3;
    const rx = ringSide < 0 ? Math.max(yx0 + 3, cx - 10 - r() % 3) : Math.min(yx1 - 4, cx + 9 + r() % 3);
    sparring.push({ x: rx, y: ry });
    solid(rx, ry, T.KProp); solid(rx + 1, ry, T.KProp);   // the ring's middle is the knights' (nobody strolls through a bout)
    const k0 = person('knight', 'guard', knight(), rx - 1, ry, { act: 'spar' });
    const k1 = person('knight', 'guard', knight(), rx + 2, ry, { act: 'spar' });
    const spar = { x: rx, y: ry - 2 };
    if (k0 >= 0 && k1 >= 0) { stops.push({ at: spar, kind: 'spar', room: yardRoom }); hold(spar.x, spar.y); }
    const dx0 = ringSide < 0 ? cx + 6 : cx - 8;
    for (const dx of [dx0, dx0 + 3]) if (dx > yx0 && dx < yx1 && solid(dx, ry, T.KProp)) dummies.push({ x: dx, y: ry });
    const mx = ringSide < 0 ? Math.min(yx1 - 2, cx + 6 + r() % 4) : Math.max(yx0 + 2, cx - 8 - r() % 4), my = ym - 2;
    if (get(mx - 1, my) === T.Floor && prop('stall', mx, my, 0, T.Counter)) {
      hold(mx - 1, my);
      if (person('merchant', 'merchant', pick(MERCHANTS), mx + 1, my) >= 0) stops.push({ at: { x: mx - 1, y: my }, kind: 'merchant', room: yardRoom });
    }
    // Stone castles hold tourneys: the tiltyard, its rail down the middle and the quintain to ride at.
    if (style === 'stone') {
      const tq: R = { x: ringSide < 0 ? cx + 3 : yx0 + 1, y: YO + 1, w: (ringSide < 0 ? yx1 - 1 : cx - 3) - (ringSide < 0 ? cx + 3 : yx0 + 1) + 1, h: 3 };
      if (tq.w >= 8) {
        const tr = addRoom('tiltyard', 'the tiltyard', tq, { area: 'outer' });
        for (let x = tq.x + 1; x < tq.x + tq.w - 1; x++) prop('fence', x, tq.y + 1);
        feat('quintain', tq.x + tq.w - 1, tq.y + 1, tr, { name: 'the quintain' });
        P('herald', 'villager', folk('Herald'), { x: tq.x, y: tq.y + 2, w: tq.w, h: 1 }, tr);
      }
    } else {
      // The other styles' own corner of the bailey: a harbour basin, an oasis, a frozen pond, a grove, a graveyard.
      const lx0 = ringSide < 0 ? cx + 4 : yx0 + 2, lx1 = ringSide < 0 ? yx1 - 2 : cx - 4, lm = (lx0 + lx1) >> 1, ly = YO + 3;
      const basin = (rw: number, kind: string, name: string, hue = 0) => {
        const stand = [{ x: lm, y: ly + 2 }, { x: lm, y: ly - 2 }].find(p => walkable(p.x, p.y));
        if (!stand) return;
        hold(stand.x, stand.y);
        if (!solid(lm, ly, T.Pool)) return;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -rw; dx <= rw; dx++) if (Math.abs(dx) < rw || dy === 0) solid(lm + dx, ly + dy, T.Pool);
        features.push({ kind, at: { x: lm, y: ly }, stand, room: yardRoom, name });
        stops.push({ at: stand, kind: 'feature', feature: features.length - 1, room: yardRoom });
        D(kind as DecorKind, lm, ly, hue);
      };
      if (lx1 - lx0 >= 8) switch (style) {
        case 'sea':
          basin(3, 'boat', 'a fishing boat in the harbour basin');
          for (const dx of [-4, 4]) { prop('barrel', lm + dx, ly + 1); prop('crate', lm + dx, ly); }
          break;
        case 'sand':
          basin(2, 'fountain', 'the oasis pool');
          for (const [dx, dy] of [[-3, -1], [3, -1], [-4, 1], [4, 1], [0, -2]]) prop('palm', lm + dx, ly + dy);
          break;
        case 'ice':
          basin(3, 'ice-statue', 'a skater carved of ice on the frozen pond', 1);
          for (const dx of [-5, 5]) prop('pine', lm + dx, ly);
          break;
        case 'elven':
          feat('statue', lm, ly, yardRoom, { name: 'a standing stone grown over with ivy' });
          for (const [dx, dy] of [[-2, -1], [2, -1], [-3, 0], [3, 0], [-2, 1], [2, 1], [-1, -2], [1, -2]]) solid(lm + dx, ly + dy, T.Tree);
          for (const dx of [-4, 4]) prop('lantern', lm + dx, ly + 1);
          break;
        case 'dark':
          feat('statue', lm, ly - 1, yardRoom, { name: 'a weeping angel of black stone', hue: 2 });
          for (let i = -4; i <= 4; i += 2) if (i) { prop('coffin', lm + i, ly + 1); if (walkable(lm + i, ly)) D('flowers', lm + i, ly); }
          prop('candle', lm - 1, ly - 1, 1); prop('candle', lm + 1, ly - 1, 1);
          break;
      }
    }
    // A lane along the fronts of the outbuildings each side, so every door opens on a path.
    for (const x of [yx0, yx1]) for (let y = YO; y < YO + hO; y++) if (get(x, y) === T.Floor) { set(x, y, T.Road); hold(x, y); }
    // Standards along the middle walk, lights at the corners of the fountain square.
    for (let y = YO + 2; y < YO + hO - 2; y += 4) if (Math.abs(y - ym) > 2) { prop('banner-stand', cx - 2, y, 0); prop('banner-stand', cx + 2, y, 1); }
    for (const [dx, dy] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) prop(style === 'elven' ? 'lantern' : 'brazier', cx + dx, ym + dy);
    // The market corner by the merchant: more stalls, and goods stacked behind them.
    for (const dx of [3, 5]) if (mx + dx < yx1 - 1 && mx + dx !== cx) { if (prop('stall', mx + dx, my, dx, T.Counter)) prop(pick(['crate', 'sacks', 'barrel'] as const), mx + dx, my - 1); }
    // The working side of the yard: a cart, hay, the stocks, a woodpile, a well if the castle has no other, a kitchen garden.
    prop('cart', yx0 + 2, YO + hO - 3); prop('hay', yx0 + 3, YO + hO - 3);
    prop('stocks', yx1 - 3, YO + hO - 3);
    for (const [bx, by] of [[yx0 + 1, YO], [yx1 - 1, YO], [yx0 + 1, ym], [yx1 - 1, ym + 4]]) { prop(pick(['crate', 'barrel', 'sacks'] as const), bx, by); prop(pick(['barrel', 'crate'] as const), bx + (bx < cx ? 1 : -1), by); }
    if (!slots.some(s => s.kind === 'well-room') && courtKind !== 'garden' && courtKind !== 'cloister') feat('well', ringSide < 0 ? yx1 - 3 : yx0 + 3, ym - 3, yardRoom, { name: 'the bailey well' });
    {
      const gx = ringSide < 0 ? yx0 + 2 : yx1 - 6, gy = YO + 2;
      for (let i = 0; i < 5; i++) for (const dy of [0, 2]) prop('planter', gx + i, gy + dy, i + dy);
    }
    if (style === 'dark') for (let k = 0; k < 5; k++) { const bx = ri(yx0 + 1, yx1 - 1), by = ri(YO + 1, YO + hO - 3); if (walkable(bx, by)) D(k % 2 ? 'bones' : 'skeleton', bx, by); }
    // Trees in clumps, flowers in drifts (the ring stays clear).
    for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 3; dx++) hold(rx + dx, ry + dy);
    for (let k = 0; k < 7; k++) {
      const tx = ri(yx0 + 2, yx1 - 2), ty = k % 2 ? ri(YO + hO - 5, YO + hO - 3) : ri(YO + 3, ym - 2);
      if (Math.abs(tx - cx) < 5) continue;
      for (let j = 0; j < 4; j++) solid(tx + ri(-2, 2), ty + ri(-1, 1), T.Tree);
    }
    for (let k = 0; k < 9; k++) {
      const fx = ri(yx0 + 1, yx1 - 1), fy = ri(YO + 1, YO + hO - 3);
      for (let j = 0; j < 9; j++) { const tx = fx + ri(-2, 2), ty = fy + ri(-1, 1); if (tx > yx0 && tx < yx1 && get(tx, ty) === T.Floor && !held(tx, ty)) set(tx, ty, T.Flower); }
    }
    P('knight', 'guard', knight(), { x: yx0, y: ym - 1, w: yx1 - yx0 + 1, h: 4 }, yardRoom, { say: 'knight' });
    P('squire', 'guard', folk('Squire'), { x: yx0, y: YO + 1, w: yx1 - yx0 + 1, h: 4 }, yardRoom, { say: 'knight', talk: false });
  }
  // The gatehouse: two guards flanking the way in. Gate towers: the spiral stair to the top.
  person('gate-guard', 'guard', knight(), cx - 2, start.y, { say: 'gate' });
  person('gate-guard', 'guard', knight(), cx + 2, start.y, { say: 'gate' });
  for (const [x, y] of [[gateR.x, gateR.y], [gateR.x + gateR.w - 1, gateR.y]]) solid(x, y, T.Pillar);
  if (!slots.some(s => s.kind === 'guard-room')) feat('lever', gateR.x, gateR.y + 3, gateRoom, { name: 'the portcullis winch' });
  [towerW, towerE].forEach((t, k) => {
    climb(t.x + (k ? 3 : 4), t.y + (t.h >> 1), towerRooms[k]);
    prop('barrel', t.x + (k ? 6 : 1), t.y + t.h - 2);
    if (chance(1, 2)) chestIn({ x: t.x + 1, y: t.y + 1, w: t.w - 2, h: t.h - 2 }, towerRooms[k]);
  });

  // ---- the inner ward's court ---------------------------------------------------------------------
  {
    const q = court, y0 = q.y, y1 = q.y + q.h - 1;
    // Either side of the middle walk: a rectangle a cell in from the court's edges.
    const halves: R[] = [{ x: q.x + 1, y: y0 + 1, w: cx - 3 - (q.x + 1) + 1, h: q.h - 2 }, { x: cx + 3, y: y0 + 1, w: q.x + q.w - 2 - (cx + 3) + 1, h: q.h - 2 }];
    const lawn = (h: R) => { for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) if (get(x, y) === T.Floor && !held(x, y)) set(x, y, T.Grass); };
    const maze = (h: R) => {
      // A hedge maze on a grid of odd cells; a way in from the middle walk and one from the far side; a statue (and a chest) at its heart.
      const mw = h.w % 2 ? h.w : h.w - 1, mh = h.h % 2 ? h.h : h.h - 1;
      if (mw < 7 || mh < 7) return false;
      const ox = h.x + (h.x < cx ? h.w - mw : 0), oy = h.y;
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (held(ox + x, oy + y)) return false;
      const cw = mw >> 1, chh = mh >> 1, vis = new Uint8Array(cw * chh);
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) set(ox + x, oy + y, x % 2 && y % 2 ? T.Grass : T.Hedge);
      const stack = [((chh >> 1) * cw) + (cw >> 1)];
      vis[stack[0]] = 1;
      while (stack.length) {
        const cur = stack[stack.length - 1], px = cur % cw, py = (cur - px) / cw;
        const next = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]).find(([dx, dy]) => px + dx >= 0 && py + dy >= 0 && px + dx < cw && py + dy < chh && !vis[(py + dy) * cw + px + dx]);
        if (!next) { stack.pop(); continue; }
        set(ox + 1 + px * 2 + next[0], oy + 1 + py * 2 + next[1], T.Grass);
        vis[(py + next[1]) * cw + px + next[0]] = 1;
        stack.push((py + next[1]) * cw + px + next[0]);
      }
      // A few extra gaps, so the maze has loops; the ways in.
      for (let k = 0; k < 4; k++) { const x = ox + 2 * ri(1, cw - 1), y = oy + 1 + 2 * ri(0, chh - 1); set(x, y, T.Grass); }
      const inX = h.x < cx ? ox + mw - 1 : ox, farX = h.x < cx ? ox : ox + mw - 1;
      set(inX, oy + 1 + 2 * (chh >> 1), T.Grass); set(farX, oy + 1 + 2 * ri(0, chh - 1), T.Grass);
      settle();
      const hx = ox + 1 + 2 * (cw >> 1), hy = oy + 1 + 2 * (chh >> 1);
      if (feat('statue', hx, hy - 2 >= oy + 1 ? hy - 2 : hy, courtRoom, { name: 'the statue at the heart of the maze' }) < 0) hold(hx, hy);
      chestIn({ x: hx - 2, y: hy, w: 5, h: 1 }, courtRoom);
      return true;
    };
    const beds2 = (h: R) => {
      // A garden: a lawn with flower beds, hedges, trees and a statue.
      lawn(h);
      for (let k = 0; k < (h.w * h.h) / 5; k++) { const x = ri(h.x, h.x + h.w - 1), y = ri(h.y, h.y + h.h - 1); if (get(x, y) === T.Grass && !held(x, y)) set(x, y, T.Flower); }
      for (let x = h.x + 1; x < h.x + h.w - 1; x++) if ((x - h.x) % 5 !== 2) { solid2(x, h.y, T.Hedge); solid2(x, h.y + h.h - 1, T.Hedge); }
      for (let k = 0; k < 5; k++) solid2(ri(h.x + 1, h.x + h.w - 2), ri(h.y + 1, h.y + h.h - 2), T.Tree);
      feat2('statue', h.x + (h.w >> 1), h.y + (h.h >> 1), courtRoom, { name: pick(['a mossy statue of a queen', 'a statue of a knight asleep', 'a sundial statue with no shadow']), hue: r() % 3 });
      prop2('bench', h.x + 2, h.y + 2); prop2('bench', h.x + h.w - 3, h.y + h.h - 3);
    };
    // Grass counts as open ground for furniture here.
    const solid2 = (x: number, y: number, t: number) => { if (get(x, y) === T.Grass && !held(x, y)) set(x, y, T.Floor); return solid(x, y, t); };
    const prop2 = (k: DecorKind, x: number, y: number, hue = 0) => { if (get(x, y) === T.Grass && !held(x, y)) set(x, y, T.Floor); return prop(k, x, y, hue); };
    const feat2 = (k: string, x: number, y: number, room: number, o: { name?: string; hue?: number } = {}) => { if (get(x, y) === T.Grass && !held(x, y)) set(x, y, T.Floor); return feat(k, x, y, room, o); };
    const pond = (h: R, kind: string, name: string) => {
      // A round pool with the thing itself in the middle of it, and a place at its edge to stand and look.
      const px = h.x + (h.w >> 1), py = h.y + (h.h >> 1);
      const stand = ([[0, 2], [0, -2], [-3, 0], [3, 0]] as const).map(([dx, dy]) => ({ x: px + dx, y: py + dy })).find(p => walkable(p.x, p.y));
      if (!stand) return;
      hold(stand.x, stand.y);
      const pool = (x: number, y: number) => { if ((get(x, y) === T.Grass || get(x, y) === T.Flower) && !held(x, y)) set(x, y, T.Floor); return solid(x, y, T.Pool); };
      if (!pool(px, py)) return;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) < 3) pool(px + dx, py + dy);
      features.push({ kind, at: { x: px, y: py }, stand, room: courtRoom, name });
      stops.push({ at: stand, kind: 'feature', feature: features.length - 1, room: courtRoom });
      D(kind as DecorKind, px, py);
    };
    const order = shuffle([0, 1]);
    switch (courtKind) {
      case 'hedge-maze': {
        if (!maze(halves[order[0]])) beds2(halves[order[0]]);
        if (chance(1, 3)) { if (!maze(halves[order[1]])) beds2(halves[order[1]]); } else { beds2(halves[order[1]]); pond({ ...halves[order[1]], w: halves[order[1]].w >> 1 }, 'fountain', 'the garden fountain'); }
        P('gardener', 'villager', folk('Gardener'), { x: cx - 2, y: y0, w: 5, h: q.h }, courtRoom, { say: 'gardener' });
        break;
      }
      case 'garden': {
        beds2(halves[0]); beds2(halves[1]);
        pond({ ...halves[order[0]], w: halves[order[0]].w >> 1 }, 'fountain', 'the garden fountain');
        feat2('well', halves[order[1]].x + 2, halves[order[1]].y + (halves[order[1]].h >> 1), courtRoom, { name: 'the garden well' });
        P('gardener', 'villager', folk('Gardener'), halves[order[1]], courtRoom, { say: 'gardener' });
        break;
      }
      case 'cloister': {
        // A paved cloister: an arcade of pillars round two lawns, a statue on one and a well on the other.
        for (const h of halves) {
          for (let x = h.x; x < h.x + h.w; x += 2) { solid(x, h.y, T.Pillar); solid(x, h.y + h.h - 1, T.Pillar); }
          for (let y = h.y + 2; y < h.y + h.h - 2; y += 2) { solid(h.x, y, T.Pillar); solid(h.x + h.w - 1, y, T.Pillar); }
          lawn({ x: h.x + 2, y: h.y + 2, w: h.w - 4, h: h.h - 4 });
        }
        feat2('statue', halves[order[0]].x + (halves[order[0]].w >> 1), halves[order[0]].y + (halves[order[0]].h >> 1), courtRoom, { name: 'the founder’s statue' });
        feat2('well', halves[order[1]].x + (halves[order[1]].w >> 1), halves[order[1]].y + (halves[order[1]].h >> 1), courtRoom, { name: 'the cloister well' });
        for (const h of halves) { prop2('bench', h.x + 3, h.y + 3); solid2(h.x + h.w - 4, h.y + 3, T.Tree); solid2(h.x + 3, h.y + h.h - 4, T.Tree); }
        P('chaplain', 'villager', folk('Brother'), halves[order[0]], courtRoom);
        break;
      }
      case 'sun-court': {
        // Sand: a sundial on a dais, long basins of water, palms.
        for (const h of halves) { water({ x: h.x + 2, y: h.y + (h.h >> 1), w: h.w - 4, h: 1 }); for (let x = h.x + 1; x < h.x + h.w - 1; x += 4) { prop('palm', x, h.y); prop('palm', x, h.y + h.h - 1); } }
        feat('sundial', halves[order[0]].x + (halves[order[0]].w >> 1), halves[order[0]].y + 2, courtRoom, { name: 'the great sundial' });
        prop('bench', halves[order[1]].x + 3, halves[order[1]].y + 2); prop('brazier', halves[order[1]].x + (halves[order[1]].w >> 1), halves[order[1]].y + 2);
        P('sun-priest', 'priest', folk('Sun-priest'), halves[order[0]], courtRoom);
        break;
      }
      case 'ice-garden': {
        // Ice: statues carved of ice, a frozen pond, frosted pines.
        for (const h of halves) for (let k = 0; k < 3; k++) feat('ice-statue', h.x + 2 + k * Math.max(3, (h.w - 4) >> 1), h.y + 1 + (k % 2) * (h.h - 3), courtRoom, { name: pick(['an ice swan', 'an ice knight', 'a dragon carved of ice', 'an ice queen', 'a bear of blue ice']), hue: k });
        pond(halves[order[0]], 'fountain', 'the frozen fountain');
        for (const h of halves) for (let k = 0; k < 4; k++) prop('pine', ri(h.x, h.x + h.w - 1), ri(h.y, h.y + h.h - 1));
        P('ice-carver', 'villager', folk('Carver'), halves[order[1]], courtRoom);
        break;
      }
      case 'moon-pool': {
        // Elven: the moon pool, lanterns, willows, flowers everywhere.
        for (const h of halves) { lawn(h); for (let k = 0; k < (h.w * h.h) / 4; k++) { const x = ri(h.x, h.x + h.w - 1), y = ri(h.y, h.y + h.h - 1); if (get(x, y) === T.Grass && !held(x, y)) set(x, y, T.Flower); } }
        pond(halves[order[0]], 'moon-pool', 'the moon pool');
        for (const h of halves) { prop2('lantern', h.x, h.y); prop2('lantern', h.x + h.w - 1, h.y); prop2('lantern', h.x, h.y + h.h - 1); prop2('lantern', h.x + h.w - 1, h.y + h.h - 1); prop2('willow', h.x + 3, h.y + 1); prop2('willow', h.x + h.w - 4, h.y + h.h - 2); }
        feat2('harp', halves[order[1]].x + (halves[order[1]].w >> 1), halves[order[1]].y + (halves[order[1]].h >> 1), courtRoom, { name: 'a harp the wind plays' });
        P('moon-singer', 'villager', folk('Singer'), halves[order[1]], courtRoom);
        break;
      }
    }
    settle();
  }

  /**
   * Dress a furnished room: what stands along its side walls and in its corners by the kind of room (barrels in a
   * kitchen, candle stands in a chapel, wardrobes in a bedchamber), and a rug where people live. Never in a doorway.
   */
  const FILL: Partial<Record<RoomKind, DecorKind[]>> = {
    treasury: ['crate', 'strongbox', 'sacks', 'candle'], kitchen: ['barrel', 'sacks', 'crate', 'jars', 'bucket'], pantry: ['barrel', 'sacks', 'jars', 'crate'],
    library: ['scrolls', 'chair', 'candle', 'desk'], scriptorium: ['scrolls', 'candle', 'chair'], 'map-room': ['scrolls', 'chair', 'candle', 'banner-stand'],
    chapel: ['candle', 'planter', 'candle'], shrine: ['candle', 'planter'], crypt: ['candle', 'bones', 'skulls'], tomb: ['candle', 'bones', 'brazier'], ossuary: ['skulls', 'candle', 'bones'],
    dungeon: ['bucket', 'bones', 'crate', 'barrel'], oubliette: ['bones', 'bucket', 'skeleton'], 'wine-cellar': ['barrel', 'bottles', 'crate', 'barrel'], cistern: ['bucket', 'barrel', 'crate'],
    vault: ['crate', 'sacks', 'candle'], secret: ['crate', 'cobweb', 'bones', 'barrel'], storeroom: ['crate', 'barrel', 'sacks', 'jars'], 'servants-hall': ['bucket', 'chair', 'crate', 'candle'],
    laundry: ['bucket', 'linen', 'crate'], solar: ['chair', 'planter', 'candle', 'wardrobe'], bedchamber: ['wardrobe', 'candle', 'chair', 'planter'], nursery: ['wardrobe', 'chair', 'candle'],
    'war-room': ['banner-stand', 'rack', 'chair', 'brazier'], 'music-room': ['chair', 'candle', 'planter', 'bench'], ballroom: ['candle', 'planter', 'bench', 'banner-stand'],
    'trophy-hall': ['bench', 'candle', 'banner-stand'], gallery: ['bench', 'planter', 'candle'], 'guest-rooms': ['wardrobe', 'chair', 'candle', 'bucket'], bathhouse: ['bucket', 'planter', 'bench', 'linen'],
    laboratory: ['jars', 'crate', 'candle', 'barrel', 'scrolls'], 'guard-room': ['rack', 'barrel', 'bench', 'crate'], armory: ['crate', 'barrel', 'rack', 'banner-stand'], forge: ['barrel', 'crate', 'bucket', 'sacks'],
    barracks: ['crate', 'rack', 'barrel', 'bench'], stables: ['barrel', 'bucket', 'sacks', 'crate'], mews: ['crate', 'bucket', 'sacks'], kennels: ['bucket', 'sacks', 'barrel'], 'well-room': ['bucket', 'barrel', 'crate'],
    menagerie: ['bucket', 'sacks', 'crate'], aviary: ['planter', 'bucket', 'sacks'], greenhouse: ['planter', 'bucket', 'sacks', 'planter'], observatory: ['scrolls', 'candle', 'chair'], 'wizard-tower': ['candle', 'jars', 'scrolls'],
    'clock-tower': ['crate', 'candle', 'barrel'], 'bell-tower': ['crate', 'barrel', 'candle'], lighthouse: ['barrel', 'crate', 'sacks'], tower: ['crate', 'barrel', 'rack'], 'round-table': ['banner-stand', 'candle', 'brazier'],
    'spice-store': ['sacks', 'jars', 'crate', 'barrel'], 'hot-spring': ['bucket', 'bench', 'linen'], 'heart-tree': ['planter', 'lantern', 'bench'], 'summoning-circle': ['candle', 'skulls', 'jars'],
    'smugglers-dock': ['crate', 'barrel', 'sacks', 'crate'],
  };
  const RUG: Partial<Record<RoomKind, number>> = { library: 2, 'map-room': 1, treasury: 0, 'war-room': 0, 'music-room': 3, 'guest-rooms': 4, 'trophy-hall': 0, gallery: 0, scriptorium: 2, 'servants-hall': 4, 'guard-room': 1, 'round-table': 0 };
  const FLAT_FILL = new Set<DecorKind>(['bones', 'skeleton', 'cobweb', 'linen']);
  const dress = (kind: RoomKind, q: R, room: number) => {
    const fill = FILL[kind];
    const { x, y, w, h } = q, x1 = x + w - 1, y1 = y + h - 1;
    if (RUG[kind] !== undefined && w >= 7 && h >= 7 && !decor.some(d => d.kind === 'rug' && d.at.x >= x && d.at.x <= x1 && d.at.y >= y && d.at.y <= y1)) {
      const mx = x + (w >> 1), my = y + (h >> 1) + 1;
      if ([-1, 0, 1].every(dx => get(mx + dx, my) === T.Floor && get(mx + dx, my + 1) === T.Floor)) D('rug', mx, my, RUG[kind]);
    }
    if (!fill) return;
    const cells: Cell[] = [];
    for (let yy = y + 1; yy <= y1; yy++) { cells.push({ x, y: yy }); cells.push({ x: x1, y: yy }); }
    for (let xx = x + 1; xx < x1; xx++) cells.push({ x: xx, y: y1 });
    shuffle(cells);
    let n = Math.max(2, Math.round((2 * h + w) / 5));
    for (const p of cells) {
      if (n <= 0) break;
      // Not beside something already standing there (things in a row come from the room's own furnishing).
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(p.x + dx, p.y + dy) === T.KProp || get(p.x + dx, p.y + dy) === T.Counter) && chance(2, 3)) continue;
      const k = fill[r() % fill.length];
      if (FLAT_FILL.has(k)) { if (walkable(p.x, p.y) && !decor.some(d => d.at.x === p.x && d.at.y === p.y)) { D(k, p.x, p.y, r() % 3); n--; } }
      else if (prop(k, p.x, p.y, r() % 4)) n--;
    }
  };

  // ---- the rooms, most needed first ----------------------------------------------------------------
  const FIRST: RoomKind[] = ['library', 'chapel', 'armory'];
  const order = slots.slice().sort((p, q) => (FIRST.includes(q.kind!) ? 1 : 0) - (FIRST.includes(p.kind!) ? 1 : 0));
  for (const s of order) {
    const out = s.tag === 'c' ? (cellarAt === 'east' ? 1 : -1) : s.side;
    furnish(s.kind!, s.q, s.room, out);
    if (isTower(s.kind)) climb(s.side < 0 ? s.q.x + 2 : s.q.x + s.q.w - 3, s.q.y + 2, s.room);
  }
  for (const s of order) dress(s.kind!, s.q, s.room);
  // The undercroft: barrels and cobwebs along the corridor, and a lever if the dungeon has none.
  {
    const q = corridor;
    for (let k = 0; k < 6; k++) { const x = north ? ri(q.x, q.x + q.w - 1) : (cellarAt === 'west' ? q.x : q.x + 1), y = north ? q.y : ri(q.y, q.y + q.h - 1); prop(k % 2 ? 'barrel' : 'crate', x, y); }
    D('cobweb', q.x, q.y); D('cobweb', q.x + q.w - 1, q.y + q.h - 1);
    if (!features.some(f => f.kind === 'lever' && rooms[f.room!].area === 'cellar')) feat('lever', north ? q.x : (cellarAt === 'west' ? q.x : q.x + 1), north ? q.y : q.y + q.h - 1, cellarRoom, { name: 'a lever in the dark' });
  }
  // The wall-walks: a lookout, a brazier, a place to lean out and look.
  walks.forEach((q, k) => {
    const ox = k ? q.x + 1 : q.x;
    feat('balcony', ox, q.y + (q.h >> 1), walkRooms[k], { name: k ? 'the view east from the wall' : 'the view west from the wall', flat: true });
    prop('brazier', ox, q.y + 1); prop('ballista', ox, q.y + q.h - 3);
    P('lookout', 'guard', knight(), { x: ox, y: q.y + 2, w: 1, h: q.h - 6 }, walkRooms[k], { say: 'lookout' });
    if (chance(1, 3)) chestIn({ x: ox, y: q.y, w: 1, h: 1 }, walkRooms[k]);
  });
  // The hidden rooms' chests (a closet or sealed vault each; a passage has none), then keep their floors clear of the rest.
  // Locked rooms first; the other hidden rooms hold old lumber, cobwebs, somebody's bones.
  let hiddenChests = 0;
  for (const s of secrets.slice().sort((a, b) => +!!b.lock - +!!a.lock)) {
    const rm = rooms[s.room];
    if (rm.h === 1 || s.chest >= 0 || secrets.some(o => o !== s && o.room === s.room && o.chest >= 0)) continue;
    inCloset = true;
    if (hiddenChests < HIDDEN_CHESTS) { s.chest = chestIn(rm, s.room, false); if (s.chest >= 0) hiddenChests++; }
    if (s.chest < 0 || rm.w * rm.h > 12) {
      const cells: Cell[] = [];
      for (let y = rm.y; y < rm.y + rm.h; y++) for (let x = rm.x; x < rm.x + rm.w; x++) cells.push({ x, y });
      shuffle(cells);
      prop(pick(['crate', 'barrel', 'sacks', 'skulls'] as const), cells[0].x, cells[0].y);
      for (const p of cells.slice(1, 3)) if (walkable(p.x, p.y)) D(pick(['cobweb', 'bones', 'skeleton'] as const), p.x, p.y);
    }
    inCloset = false;
  }

  // ---- what hangs on the walls -----------------------------------------------------------------------
  const STYLE_HUE = { stone: 0, sand: 2, ice: 4, elven: 6, dark: 8, sea: 10 }[style];
  for (let k = rooms.length - 1; k >= 0; k--) {
    const rm = rooms[k];
    if (rm.hidden || rm.kind === 'rampart' || rm.kind === 'tiltyard') continue;
    for (let x = rm.x; x < rm.x + rm.w; x++) {
      const wy = rm.y - 1, i = idx(x, wy);
      if (get(x, wy) !== T.Wall || wallUsed.has(i) || SOLID[get(x, rm.y)] && get(x, rm.y) !== T.KProp && get(x, rm.y) !== T.Counter) continue;
      const n = x - rm.x, low = get(x, rm.y) === T.Counter || get(x, rm.y) === T.KProp;
      let kind: DecorKind | null = null, hue = 0;
      const dark = rm.area === 'cellar';
      if (dark) kind = n % 4 === 1 ? 'torch' : rm.kind === 'dungeon' || rm.kind === 'oubliette' ? (n % 4 === 3 ? 'chains' : null) : null;
      else if (rm.kind === 'throne' || rm.kind === 'hall') { kind = n % 3 === 1 ? 'banner' : n % 3 === 0 ? 'torch' : null; hue = STYLE_HUE + (n % 2); }
      else if (rm.area === 'outer' || rm.area === 'inner' && k === courtRoom) { kind = n % 4 === 1 ? 'torch' : n % 4 === 3 ? 'banner' : null; hue = STYLE_HUE + ((n >> 2) % 2); }
      else if (low) kind = n % 5 === 2 ? 'torch' : null;
      else if (rm.kind === 'trophy-hall') kind = n % 3 === 1 ? 'antlers' : n % 6 === 3 ? 'torch' : null;
      else if (rm.kind === 'chapel' || rm.kind === 'shrine') kind = n % 3 === 1 ? 'window' : n % 6 === 3 ? 'torch' : null;
      else if (rm.kind === 'kitchen' || rm.kind === 'pantry') kind = n % 4 === 2 ? 'hams' : n % 4 === 0 ? 'torch' : null;
      else if (rm.kind === 'gallery') kind = n % 6 === 3 ? 'torch' : null;
      else if (rm.kind === 'ballroom' || rm.kind === 'bedchamber' || rm.kind === 'solar' || rm.kind === 'guest-rooms') { kind = n % 4 === 1 ? 'tapestry' : n % 4 === 3 ? 'torch' : null; hue = n; }
      else { kind = n % 3 === 1 ? 'torch' : n % 6 === 3 ? 'window' : null; }
      if (!kind) continue;
      wallUsed.add(i);
      D(kind, x, wy, hue);
    }
  }
  // The wall-walks' battlements (on the outer wall) and the steps.
  walks.forEach((q, k) => { for (let y = q.y; y < q.y + q.h; y += 2) D('merlon', k ? q.x + 2 : q.x - 1, y, k); });

  // ---- spots (one per room), the canonical stop order, the secret doors shut ------------------
  const spots: Spot[] = [];
  const roomSpot = (rm: CastleRoom, prefer: Cell | null): Cell | null => {
    const ok = (x: number, y: number) => x >= rm.x && y >= rm.y && x < rm.x + rm.w && y < rm.y + rm.h && walkable(x, y) && !rooms.some(o => o.hidden && x >= o.x && y >= o.y && x < o.x + o.w && y < o.y + o.h);
    if (prefer && ok(prefer.x, prefer.y)) return prefer;
    const mx = rm.x + (rm.w >> 1), my = rm.y + (rm.h >> 1);
    for (let rad = 0; rad < 14; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
      if (ok(mx + dx, my + dy)) return { x: mx + dx, y: my + dy };
    }
    return null;
  };
  rooms.forEach((rm, k) => {
    if (rm.hidden) return;
    const at0 = roomSpot(rm, k === theRoom ? { x: cx, y: throneR.y + 2 } : null);
    if (!at0) return;
    hold(at0.x, at0.y);
    spots.push({ at: at0, kind: SPOT_OF[rm.kind] ?? 'castle', name: rm.name, district: 0, room: k });
    stops.push({ at: at0, kind: 'area', room: k });
  });
  /** The room a cell is in: the last (most particular) one that is not hidden. */
  const roomAt = (p: Cell) => { for (let k = rooms.length - 1; k >= 0; k--) { const rm = rooms[k]; if (!rm.hidden && p.x >= rm.x && p.x < rm.x + rm.w && p.y >= rm.y && p.y < rm.y + rm.h) return k; } return yardRoom; };
  secrets.forEach((s, k) => {
    stops.push({ at: s.front, kind: 'secret', room: roomAt(s.front), secret: k });
    if (s.chest >= 0) stops.push({ at: chests[s.chest], kind: 'crate', room: s.room, chest: s.chest });
  });

  // ---- the places for this castle's mysteries --------------------------------------------------------
  const links: KeepLink[] = [];
  {
    const fIdx = (kinds: string[], ok: (f: Feature) => boolean = () => true) => shuffle(features.map((f, i) => ({ f, i })).filter(o => kinds.includes(o.f.kind) && !rooms[o.f.room!].hidden && ok(o.f))).map(o => o.i);
    const hiddenLeft = shuffle(secrets.map((s, i) => ({ s, i })).filter(o => !o.s.lock && (o.s.pass === undefined || o.i < o.s.pass))).map(o => o.i);
    const cands: KeepLink[] = [];
    secrets.forEach((s, i) => {
      if (!s.lock) return;
      const [from] = fIdx(['cask', 'bookcase', 'armor-stand', 'weapon-rack', 'cradle', 'well', 'trophy', 'loom', 'clock', 'statue', 'kennel', 'skull-shelf', 'globe', 'chessboard', 'font'], f => f.room !== roomAt(s.front));
      if (from !== undefined) links.push({ kind: 'key', from: { feature: from }, to: { secret: i } });
    });
    const [lever] = fIdx(['lever'], f => !/winch/.test(f.name ?? ''));
    if (lever !== undefined && hiddenLeft.length) cands.push({ kind: 'lever', from: { feature: lever }, to: { secret: hiddenLeft.shift()! } });
    const haunt = shuffle(rooms.map((rm, i) => ({ rm, i })).filter(o => ['crypt', 'tomb', 'gallery', 'chapel', 'ossuary', 'undercroft'].includes(o.rm.kind)))[0];
    const hauntAt = haunt && spots.find(s => s.room === haunt.i)?.at;
    if (haunt && hauntAt && hiddenLeft.length) cands.push({ kind: 'ghost', from: { room: haunt.i, at: hauntAt }, to: { secret: hiddenLeft.shift()! } });
    const [portrait] = fIdx(['portrait']), [bookcase] = fIdx(['bookcase']);
    if (portrait !== undefined && bookcase !== undefined) {
      const near = secrets.findIndex(s => !s.lock && roomAt(s.front) === features[bookcase].room && hiddenLeft.includes(secrets.indexOf(s)));
      cands.push({ kind: 'painting', from: { feature: portrait }, to: { feature: bookcase, ...(near >= 0 ? { secret: near } : {}) } });
    }
    const [answer] = fIdx(['globe', 'telescope', 'map-table', 'orrery', 'sundial', 'clock', 'chessboard', 'harp', 'bell', 'moon-pool', 'beacon'], f => f.room !== hallRoom);
    if (jester >= 0 && answer !== undefined) cands.push({ kind: 'riddle', from: { npc: jester }, to: { feature: answer } });
    const prisoner = npcs.findIndex(n => n.who === 'prisoner');
    const [loot] = fIdx(['treasure-pile', 'cask', 'well', 'trapdoor', 'pit']);
    const vault = secrets.findIndex(s => s.lock && rooms[s.room].kind === 'vault');
    if (prisoner >= 0 && (vault >= 0 || loot !== undefined)) cands.push({ kind: 'tip', from: { npc: prisoner }, to: vault >= 0 ? { secret: vault } : { feature: loot } });
    shuffle(cands);
    for (const l of cands) if (links.length < 4) links.push(l);
  }

  // Shut what has not been found yet: hidden doors are wall again, locked doors are locked.
  const found = opts.secrets ?? 0;
  secrets.forEach((s, k) => {
    const openNow = !!(found & (1 << k));
    set(s.door.x, s.door.y, openNow ? (s.lock ? T.Door : T.Floor) : s.lock ? T.Locked : T.Wall);
  });
  stops.push({ at: start, kind: 'exit', room: gateRoom });

  const keepInfo: Keep = { style, personality, secrets, towers, crypt, relic: castleRelic(plan.seed, plan.id, plan.name), cellar: cellarAt, links, decor };
  return {
    w: W, h: H, tiles, start, up: gate, down: null, chests, miniBoss: null, boss: null, portal: null, npcs, stops,
    rooms, royal, sparring, dummies, beds, spots, keep: keepInfo, coffins, features,
  };
}
