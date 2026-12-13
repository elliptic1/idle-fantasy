// The hometown as data (Todd, 2026-12-11: "The town is too small ... There should be a bunch of
// extra stuff, other buildings and people in the town, to make it really big. And their houses
// don't all need to be right next to each other."). A walled town of 600 x 520 units (one unit =
// one sprite pixel at scale 1) in districts:
//   north  : the chapel and its garden, the school and its yard, the town hall over the plaza,
//            the mill on the pond with a dock;
//   middle : the long avenue east-west; the plaza with its fountain and market stalls; the
//            armory (where the starter weapons come from) and the bakery facing the avenue;
//   south  : the farm (fields, barn, chickens), the inn by the main road, houses, the south gate.
// The four heroes live in four different neighbourhoods (NW, NE, SW by the farm, SE). Their walks
// follow the streets. Pure data + small helpers; scene.ts draws it, plan.ts times it.
export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const TOWN_W = 600, TOWN_H = 520;
/** The town wall (inside edge) and the south gate. */
export const WALL = { x0: 10, y0: 26, x1: 590, y1: 500 };
export const GATE: Pt = { x: 300, y: 500 };
export const GATE_HALF = 14;
/** The avenue (east-west) and the main road (north-south, out through the gate). */
export const AV_Y = 290, MAIN_X = 300;

export type BuildingKind = 'hero' | 'house' | 'inn' | 'chapel' | 'hall' | 'school' | 'bakery' | 'armory' | 'mill' | 'barn' | 'stall';
export interface Building extends Rect { kind: BuildingKind; name: string; hero?: number }
/** The door of a building: bottom-centre of its walls. */
export const doorOf = (b: Rect): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h });

export const BUILDINGS: readonly Building[] = [
  // The four heroes' homes, one per neighbourhood.
  { kind: 'hero', name: "Mira's house", hero: 0, x: 40, y: 190, w: 40, h: 26 },
  { kind: 'hero', name: "Alden's house", hero: 1, x: 500, y: 170, w: 40, h: 26 },
  { kind: 'hero', name: "Tavi's house", hero: 2, x: 170, y: 420, w: 40, h: 26 },
  { kind: 'hero', name: "Iona's house", hero: 3, x: 500, y: 400, w: 40, h: 26 },
  // Town buildings.
  { kind: 'armory', name: 'Armory', x: 170, y: 228, w: 56, h: 34 },
  { kind: 'hall', name: 'Town hall', x: 260, y: 104, w: 80, h: 50 },
  { kind: 'chapel', name: 'Chapel', x: 56, y: 62, w: 58, h: 56 },
  { kind: 'school', name: 'School', x: 150, y: 116, w: 58, h: 36 },
  { kind: 'bakery', name: 'Bakery', x: 380, y: 230, w: 46, h: 32 },
  { kind: 'inn', name: 'The Sleeping Griffin', x: 336, y: 326, w: 76, h: 46 },
  { kind: 'mill', name: 'Mill', x: 432, y: 64, w: 40, h: 36 },
  { kind: 'barn', name: 'Barn', x: 150, y: 330, w: 52, h: 40 },
  // Neighbours' houses.
  { kind: 'house', name: 'House', x: 100, y: 196, w: 36, h: 24 },
  { kind: 'house', name: 'House', x: 466, y: 214, w: 36, h: 22 },
  { kind: 'house', name: 'House', x: 388, y: 120, w: 36, h: 24 },
  { kind: 'house', name: 'House', x: 222, y: 46, w: 36, h: 24 },
  { kind: 'house', name: 'House', x: 336, y: 410, w: 36, h: 24 },
  { kind: 'house', name: 'House', x: 404, y: 428, w: 36, h: 24 },
  { kind: 'house', name: 'House', x: 524, y: 322, w: 36, h: 24 },
  { kind: 'house', name: 'House', x: 520, y: 248, w: 36, h: 22 },
  { kind: 'house', name: 'House', x: 54, y: 300, w: 36, h: 24 },
  // Market stalls round the plaza.
  { kind: 'stall', name: 'Fruit stall', x: 240, y: 188, w: 20, h: 12 },
  { kind: 'stall', name: 'Cloth stall', x: 240, y: 236, w: 20, h: 12 },
  { kind: 'stall', name: 'Fish stall', x: 340, y: 188, w: 20, h: 12 },
  { kind: 'stall', name: 'Pottery stall', x: 340, y: 236, w: 20, h: 12 },
];

export const HERO_HOUSES = [0, 1, 2, 3].map(i => BUILDINGS.find(b => b.hero === i)!);
export const ARMORY = BUILDINGS.find(b => b.kind === 'armory')!;
export const INN = BUILDINGS.find(b => b.kind === 'inn')!;

/** Open ground features (drawn, walked round). */
export const PLAZA: Rect = { x: 236, y: 172, w: 128, h: 104 };
export const FOUNTAIN: Pt = { x: 300, y: 222 };
export const POND = { x: 520, y: 92, rx: 46, ry: 30 };
export const DOCK: Rect = { x: 470, y: 103, w: 34, h: 7 };
export const FIELDS: Rect = { x: 24, y: 340, w: 112, h: 130 };
export const GARDEN: Rect = { x: 122, y: 70, w: 22, h: 40 };
export const SCHOOL_YARD: Rect = { x: 150, y: 162, w: 58, h: 20 };

/** Streets (rectangles of packed earth). The avenue, the main road, and the lanes to every door. */
export const ROADS: readonly Rect[] = (() => {
  const r: Rect[] = [
    { x: 24, y: AV_Y - 9, w: 552, h: 18 },                 // the avenue
    { x: MAIN_X - 9, y: 150, w: 18, h: TOWN_H + 120 - 150 },// the main road, through the gate and on south
    { x: 60 - 4, y: 216, w: 8, h: AV_Y - 216 },             // Mira's lane
    { x: 520 - 4, y: 196, w: 8, h: AV_Y - 196 },            // Alden's lane
    { x: 240 - 5, y: AV_Y, w: 10, h: 462 - AV_Y },          // Tavi's lane (from the avenue south)
    { x: 186, y: 446, w: 8, h: 16 }, { x: 186, y: 452, w: 58, h: 10 },
    { x: 470 - 5, y: AV_Y, w: 10, h: 442 - AV_Y },          // Iona's lane
    { x: 516, y: 426, w: 8, h: 16 }, { x: 466, y: 432, w: 58, h: 10 },
    { x: 84, y: 118, w: 8, h: AV_Y - 118 },                  // chapel lane
    { x: 175, y: 152, w: 8, h: AV_Y - 152 - 66 },            // school lane (to the yard)
    { x: 150, y: 182, w: 120, h: 8 },                        // school yard to the plaza
    { x: 452, y: 100, w: 8, h: AV_Y - 100 },                 // mill lane
    { x: 400, y: 144, w: 8, h: 86 },                         // north-east houses
    { x: 236, y: 70, w: 8, h: 112 }, { x: 236, y: 70, w: 70, h: 8 }, { x: 296, y: 70, w: 8, h: 40 },
    { x: 370, y: 372, w: 8, h: 92 }, { x: 330, y: 456, w: 120, h: 8 },   // south houses round the inn
    { x: 538, y: 270, w: 8, h: 54 },                         // east houses
    { x: 68, y: AV_Y, w: 8, h: 10 },
  ];
  return r;
})();

/** Is (x, y) on a street? */
export const onRoad = (x: number, y: number) => ROADS.some(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
  || (x >= PLAZA.x && x < PLAZA.x + PLAZA.w && y >= PLAZA.y && y < PLAZA.y + PLAZA.h);
/** Is (x, y) inside a building's walls (shrunk by `pad`)? */
export const inBuilding = (x: number, y: number, pad = 0) =>
  BUILDINGS.some(b => x > b.x + pad && x < b.x + b.w - pad && y > b.y + pad && y < b.y + b.h - pad);

// ---- the heroes' walks --------------------------------------------------------------------

/** Where each hero's townsperson stands, and the spot on the hero's way where they stop to talk. */
export const TALK_AT: readonly Pt[] = [{ x: 60, y: 252 }, { x: 520, y: 240 }, { x: 240, y: 400 }, { x: 470, y: 380 }];
export const FOLK_AT: readonly Pt[] = TALK_AT.map((t, i) => ({ x: t.x + (i % 2 ? -16 : 16), y: t.y }));
/** The smith at the armory door, and where each hero stands to be handed their weapon. */
export const SMITH_AT: Pt = { x: doorOf(ARMORY).x, y: doorOf(ARMORY).y + 4 };
export const COUNTER: readonly Pt[] = [-21, -7, 7, 21].map(dx => ({ x: SMITH_AT.x + dx, y: AV_Y + 2 }));
/** The muster line inside the gate, and the elder beside it. */
export const MUSTER: readonly Pt[] = [-18, -6, 6, 18].map(dx => ({ x: GATE.x + dx, y: GATE.y - 16 }));
export const ELDER_AT: Pt = { x: GATE.x + 36, y: GATE.y - 24 };

/** Door to doorstep (the first steps out of the house). */
export function doorWalk(i: number): Pt[] {
  const d = doorOf(HERO_HOUSES[i]);
  return [d, { x: d.x, y: d.y + 10 }];
}
/** Doorstep to the townsperson, along the hero's own lane. */
export function toTalk(i: number): Pt[] {
  const s = doorWalk(i)[1], t = TALK_AT[i];
  switch (i) {
    case 0: case 1: return [s, t];
    case 2: return [s, { x: s.x, y: 457 }, { x: 240, y: 457 }, t];
    default: return [s, { x: s.x, y: 437 }, { x: 470, y: 437 }, t];
  }
}
/** The townsperson to the armory counter, along the hero's lane and the avenue. */
export function toArmory(i: number): Pt[] {
  const t = TALK_AT[i], c = COUNTER[i];
  return [t, { x: t.x, y: AV_Y }, { x: c.x, y: AV_Y }, c];
}
/** The counter to the muster line, down the main road to the gate. */
export function toMuster(i: number): Pt[] {
  const c = COUNTER[i], m = MUSTER[i];
  return [c, { x: c.x, y: AV_Y }, { x: MAIN_X, y: AV_Y }, { x: MAIN_X, y: m.y - 14 }, { x: m.x, y: m.y - 14 }, m];
}
export const pathLength = (p: readonly Pt[]) => p.slice(1).reduce((s, q, k) => s + Math.hypot(q.x - p[k].x, q.y - p[k].y), 0);

// ---- the townsfolk ------------------------------------------------------------------------

export type FolkLook = 'villager' | 'guard' | 'innkeeper' | 'sage' | 'merchant' | 'farmer' | 'kid' | 'priest' | 'baker' | 'fisher' | 'crier';
/** Somebody standing about their business (they sway, turn, or work in place). */
export interface Stander { at: Pt; look: FolkLook; job: number; left?: boolean; work?: 'sway' | 'hoe' | 'fish' | 'play' | 'call' }
/** Somebody walking a loop round town (along the streets), at their own pace and phase. */
export interface Walker { route: readonly Pt[]; look: FolkLook; job: number; speed: number; phase: number }

export const STANDERS: readonly Stander[] = [
  { at: { x: 250, y: 204 }, look: 'merchant', job: 3, work: 'call' }, { at: { x: 250, y: 252 }, look: 'merchant', job: 0 },
  { at: { x: 350, y: 204 }, look: 'merchant', job: 2, left: true }, { at: { x: 350, y: 252 }, look: 'merchant', job: 3, left: true, work: 'call' },
  { at: { x: 403, y: 270 }, look: 'baker', job: 0 },
  { at: { x: 384, y: 380 }, look: 'innkeeper', job: 0, left: true },
  { at: { x: 96, y: 128 }, look: 'priest', job: 2 },
  { at: { x: 214, y: 168 }, look: 'sage', job: 2, left: true },                       // the teacher
  { at: { x: 160, y: 174 }, look: 'kid', job: 0, work: 'play' }, { at: { x: 176, y: 170 }, look: 'kid', job: 1, work: 'play' },
  { at: { x: 194, y: 176 }, look: 'kid', job: 3, work: 'play' },
  { at: { x: 52, y: 380 }, look: 'farmer', job: 0, work: 'hoe' }, { at: { x: 108, y: 430 }, look: 'farmer', job: 1, work: 'hoe' },
  { at: { x: 446, y: 112 }, look: 'villager', job: 1, work: 'sway' },                   // the miller
  { at: { x: 500, y: 107 }, look: 'fisher', job: 0, work: 'fish' },
  { at: { x: GATE.x - 26, y: GATE.y - 6 }, look: 'guard', job: 1 }, { at: { x: GATE.x + 26, y: GATE.y - 6 }, look: 'guard', job: 1, left: true },
  { at: { x: 318, y: 184 }, look: 'crier', job: 0, work: 'call' },
  { at: { x: 280, y: 268 }, look: 'sage', job: 2 }, { at: { x: 322, y: 268 }, look: 'villager', job: 3, left: true },  // on the bench
  { at: { x: 302, y: 166 }, look: 'guard', job: 1 },                                     // at the town hall
];

const loop = (...p: Pt[]): Pt[] => [...p, p[0]];
export const WALKERS: readonly Walker[] = [
  { route: loop({ x: 40, y: AV_Y + 3 }, { x: 560, y: AV_Y + 3 }), look: 'villager', job: 0, speed: 16, phase: 0.1 },
  { route: loop({ x: 560, y: AV_Y - 3 }, { x: 40, y: AV_Y - 3 }), look: 'villager', job: 3, speed: 13, phase: 0.55 },
  { route: loop({ x: 270, y: 180 }, { x: 330, y: 180 }, { x: 330, y: 258 }, { x: 270, y: 258 }), look: 'villager', job: 2, speed: 11, phase: 0.3 },
  { route: loop({ x: 330, y: 258 }, { x: 270, y: 258 }, { x: 270, y: 180 }, { x: 330, y: 180 }), look: 'merchant', job: 0, speed: 9, phase: 0.7 },
  { route: loop({ x: MAIN_X + 3, y: 300 }, { x: MAIN_X + 3, y: 470 }), look: 'villager', job: 1, speed: 12, phase: 0.2 },
  { route: loop({ x: 456, y: 110 }, { x: 456, y: AV_Y - 2 }), look: 'farmer', job: 0, speed: 10, phase: 0.6 },
  { route: loop({ x: 88, y: 130 }, { x: 88, y: AV_Y - 2 }), look: 'villager', job: 2, speed: 10, phase: 0.45 },
  { route: loop({ x: 374, y: 380 }, { x: 374, y: 460 }, { x: 446, y: 460 }, { x: 374, y: 460 }), look: 'kid', job: 0, speed: 18, phase: 0.15 },
  { route: loop({ x: 404, y: 150 }, { x: 404, y: 226 }), look: 'villager', job: 0, speed: 8, phase: 0.8 },
  { route: loop({ x: 542, y: 276 }, { x: 542, y: 318 }), look: 'villager', job: 3, speed: 7, phase: 0.35 },
];

/** Chickens pecking round the barn, and a cat or two. */
export const CRITTERS: readonly { at: Pt; kind: 'hen' | 'cat'; r: number }[] = [
  { at: { x: 214, y: 380 }, kind: 'hen', r: 6 }, { at: { x: 222, y: 392 }, kind: 'hen', r: 8 }, { at: { x: 206, y: 398 }, kind: 'hen', r: 5 },
  { at: { x: 156, y: 384 }, kind: 'hen', r: 7 }, { at: { x: 228, y: 372 }, kind: 'hen', r: 4 },
  { at: { x: 420, y: 274 }, kind: 'cat', r: 3 }, { at: { x: 132, y: 228 }, kind: 'cat', r: 2 },
];

/** Position along a polyline loop at time t (units/s, phase 0..1). */
export function walkerAt(w: Walker, t: number): { p: Pt; left: boolean } {
  const len = pathLength(w.route);
  let d = ((w.phase * len + t * w.speed) % len + len) % len;
  for (let k = 1; k < w.route.length; k++) {
    const a = w.route[k - 1], b = w.route[k], s = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= s) { const f = s ? d / s : 0; return { p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, left: b.x < a.x }; }
    d -= s;
  }
  return { p: w.route[0], left: false };
}
