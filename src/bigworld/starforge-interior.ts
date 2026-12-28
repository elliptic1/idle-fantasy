// Inside the Starforge (Todd 2026-12-28: "it should be the ultimate end destination for the end of the game, and I
// should be able to go inside of it and spend quite a long time inside of it"). Nine great halls, built by hand (the
// same in every world), each several screens across: chests, sights the party stops to look at, and a captain at
// every stair; the Hollow Heart waits in the last. Its art is in starforge-draw.ts.
// Beaten, it stays open (world.ts forgeAgain): the captains and an echo of the Heart come back once a day.
import { ihash } from './noise';
import { distances, passable, T, type Cell, type Floor, type InteriorPlan } from './interior';

/** Raise when halls, chests or sights move: a save's progress inside is then forgotten (world.ts forgeAgain). */
export const FORGE_REV = 2;
/** The hall whose chests fill again every day once the Heart is beaten. */
export const VAULT = 5;

/** Something to stop and look at: what the party sees, and what it sees once the Heart is beaten. */
export interface Sight { at: Cell; text: string; after?: string }

const W = 37, H = 46, CX = 18;

class Hall {
  readonly t = new Uint8Array(W * H);
  readonly chests: Cell[] = [];
  readonly sights: Sight[] = [];
  up: Cell = { x: CX, y: H - 3 };
  down: Cell = { x: CX, y: 3 };
  mini: Cell = { x: CX, y: 5 };
  set(x: number, y: number, v: number) { if (x > 0 && y > 0 && x < W - 1 && y < H - 1) this.t[y * W + x] = v; }
  fill(x0: number, y0: number, x1: number, y1: number, v: number = T.Floor) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, v); }
  /** The same on both sides of the hall. */
  both(x0: number, y0: number, x1: number, y1: number, v: number = T.Floor) { this.fill(x0, y0, x1, y1, v); this.fill(W - 1 - x1, y0, W - 1 - x0, y1, v); }
  disc(cx: number, cy: number, r: number, v: number = T.Floor) { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (Math.hypot(x - cx, y - cy) <= r) this.set(x, y, v); }
  pair(x: number, y: number, v: number) { this.both(x, y, x, y, v); }
  chest(x: number, y: number) { this.set(x, y, T.Chest); this.chests.push({ x, y }); }
  chests2(x: number, y: number) { this.chest(x, y); this.chest(W - 1 - x, y); }
  sight(x: number, y: number, v: number, text: string, after?: string) { this.set(x, y, v); this.sights.push({ at: { x, y }, text, ...(after ? { after } : {}) }); }
}

interface HallSpec { name: string; captain: string; build(h: Hall, seed: number): void }

export const HALLS: HallSpec[] = [
  { name: 'The Cinder Gate', captain: 'Warden of the Cinder Gate', build(h) {
    h.fill(9, 36, 27, 43);                                   // the landing
    h.both(2, 36, 6, 43); h.both(7, 39, 8, 40);              // guardrooms
    h.fill(2, 28, 34, 35, T.Hazard);                         // the moat
    h.fill(16, 28, 20, 35, T.Bridge);
    h.fill(3, 13, 33, 27);                                   // the court
    for (const y of [15, 19, 23]) { h.pair(7, y, T.Pillar); h.pair(12, y, T.Pillar); }
    h.both(3, 17, 4, 21, T.Hazard);
    h.fill(16, 10, 20, 12); h.fill(8, 2, 28, 9);             // the gate, and the landing behind it
    h.pair(15, 14, T.Statue); h.pair(10, 4, T.Hearth); h.pair(10, 8, T.Pillar);
    h.chests2(3, 37); h.chests2(3, 25); h.chest(27, 3);
    h.sight(13, 37, T.Statue, 'A stone smith as tall as a house. Its hammer has worn a hole in the step.', 'The stone smith is warm. Someone has left a flower on its hammer.');
    h.sight(18, 20, T.Altar, 'The gate bell, cast in one piece with its anvil. It is cracked right through.', 'The gate bell hums. The crack has closed.');
    h.sight(9, 3, T.Sign, 'Cut over the door: WHAT IS MADE HERE HOLDS THE WORLD TOGETHER.');
  } },
  { name: 'The Hall of Hammers', captain: 'The Hammermaster', build(h) {
    h.fill(11, 2, 25, 43);                                   // the nave
    h.both(2, 6, 7, 40);                                     // the aisles
    for (const y of [8, 17, 26, 35]) h.both(8, y, 10, y + 2);
    for (let y = 9; y <= 38; y += 5) { h.pair(13, y, T.Altar); h.pair(16, y + 2, T.Pillar); }
    for (let y = 7; y <= 39; y += 4) h.pair(2, y, T.Hearth);
    h.both(5, 12, 6, 14, T.Hazard); h.both(5, 30, 6, 32, T.Hazard);
    h.chests2(7, 40); h.chests2(7, 6); h.chest(25, 43);
    h.sight(18, 33, T.Altar, 'A hundred anvils, and every one still ringing, too low to hear.', 'The anvils ring in tune now. Tavi hums along, half a beat behind.');
    h.sight(4, 23, T.Rubble, 'Hammers lie where they were dropped. They all fell the same way: away from the stairs.');
    h.sight(32, 23, T.Shelf, 'Work tallies. The last line reads: midnight, all fires out, all hands gone.', 'Someone has started a new tally. First line: all fires lit.');
  } },
  { name: 'The Slag Canals', captain: 'The Slag Eel', build(h) {
    h.fill(2, 2, 34, 43);
    // Six rivers of slag, crossed by turns at one bank and the other.
    [[37, 38], [31, 32], [25, 26], [18, 20], [12, 13], [7, 8]].forEach(([a, b], i) => {
      h.fill(1, a, 35, b, T.Hazard);
      const x = i % 2 ? 4 : 29;
      h.fill(x, a, x + 3, b, T.Bridge);
    });
    h.fill(16, 22, 20, 23, T.Hazard);
    for (const y of [35, 29, 16, 10]) { h.pair(10, y, T.Pillar); h.pair(16, y, T.Pillar); }
    h.chest(3, 35); h.chest(33, 29); h.chest(3, 23); h.chest(33, 15); h.chest(3, 10);
    h.sight(12, 40, T.Sign, 'A ferryman’s bell on a chain. The boat is still tied up. It has melted to the waterline.');
    h.sight(9, 22, T.Statue, 'A statue with its arms full of children. The slag never reached above its knees.', 'Small handprints in the ash, all round the statue’s feet. New ones.');
    h.sight(26, 10, T.Cart, 'An ore cart full of cold stars, none bigger than a pea. One of them blinks.');
  } },
  { name: 'The Great Bellows', captain: 'The Breath-Keeper', build(h) {
    for (const [cy, r] of [[31, 13], [13, 11]] as const) { h.disc(CX, cy, r); h.disc(CX, cy, r - 5, T.Hazard); h.disc(CX, cy, r - 8.5, T.Floor); }
    h.fill(CX - 1, 26, CX + 1, 45, T.Floor); h.fill(CX - 1, 36, CX + 1, 39, T.Bridge);
    h.fill(CX - 2, 17, CX + 2, 20); h.fill(CX - 1, 15, CX + 1, 20, T.Bridge);
    h.fill(CX - 2, 2, CX + 2, 5);
    h.both(2, 20, 6, 24); h.both(6, 23, 8, 26);
    for (const [x, y] of [[7, 28], [7, 34], [9, 11], [9, 15]]) h.pair(x, y, T.Pillar);
    h.chests2(3, 21); h.chests2(10, 8); h.chest(CX, 14);
    h.sight(CX, 30, T.Altar, 'The bellows’ heart: a leather lung the size of a barn. It sighs as you pass.', 'The great lung breathes slow and even, like something asleep and safe.');
    h.sight(6, 31, T.Hearth, 'A furnace mouth, cold to the touch. Far down the pipe, someone is whistling.');
    h.sight(27, 13, T.Statue, 'Nine keepers in a row, cheeks puffed. The tenth plinth has your height marked on it.');
  } },
  { name: 'The Ashen Barracks', captain: 'Captain of the Ashen Guard', build(h, seed) {
    h.fill(15, 2, 21, 43);
    for (let k = 0; k < 5; k++) {
      const y = 4 + k * 8;
      h.both(2, y, 12, y + 5); h.both(13, y + 2, 14, y + 3);
      h.pair(3, y, T.Hearth); h.both(6, y, 8, y, T.Table); h.both(6, y + 5, 7, y + 5, T.Bench);
      h.pair(ihash(seed, k, 5) % 2 ? 11 : 10, y, T.Barrel);
    }
    for (let y = 6; y <= 38; y += 8) h.pair(15, y + 3, T.Statue);
    h.chest(2, 9); h.chest(34, 17); h.chest(2, 25); h.chest(34, 33); h.chest(2, 41);
    h.sight(5, 12, T.Table, 'Dinner for twenty, laid and never eaten. The candles burned down on their own.', 'Dinner for twenty, eaten to the crumbs. They left you a plate.');
    h.sight(31, 28, T.Shelf, 'Letters home, tied with wire. None was ever sent. Pell puts them carefully in a pocket.');
    h.sight(4, 36, T.Rubble, 'Armor in heaps, empty, still buckled. It turns its helmets to watch you go.');
  } },
  { name: 'The Chain Vault', captain: 'The Vault Tyrant', build(h) {
    h.fill(3, 2, 33, 43);
    h.fill(8, 10, 28, 34, T.Hazard);
    h.fill(12, 14, 24, 30);                                  // the island
    h.fill(17, 10, 19, 13, T.Bridge); h.fill(17, 31, 19, 34, T.Bridge); h.both(8, 21, 11, 23, T.Bridge);
    for (const [x, y] of [[12, 14], [12, 30], [15, 18], [15, 26]]) h.pair(x, y, T.Pillar);
    for (let y = 6; y <= 38; y += 8) h.pair(4, y, T.Statue);
    h.chests2(14, 16); h.chests2(14, 28); h.chests2(16, 22);
    h.sight(18, 26, T.Altar, 'Every chain in the vault runs to this block. They are not here to keep thieves out.', 'The chains hang slack. Whatever they held has gone home.');
    h.sight(6, 39, T.Sign, 'A list of kings who came to buy a star. Beside each name: NO.');
    h.sight(30, 8, T.Shelf, 'Crowns, stacked like plates. Somebody has been using one as a cup.');
  } },
  { name: 'The Titan Crucible', captain: 'The Molten Titan', build(h) {
    h.disc(CX, 23, 17); h.disc(CX, 23, 13, T.Hazard); h.disc(CX, 23, 5);
    h.fill(CX - 1, 27, CX + 1, 36, T.Bridge); h.fill(CX - 1, 10, CX + 1, 18, T.Bridge); h.both(5, 22, 13, 24, T.Bridge);
    h.fill(15, 38, 21, 43); h.fill(14, 2, 22, 8);
    h.both(2, 36, 7, 42); h.both(8, 38, 14, 39);
    h.both(2, 3, 7, 9); h.both(8, 5, 13, 6);
    for (const [x, y] of [[15, 21], [15, 25], [5, 15], [5, 31]]) h.pair(x, y, T.Pillar);
    h.chests2(2, 42); h.chests2(2, 3); h.chest(CX + 3, 23);
    h.sight(CX, 23, T.Altar, 'The crucible that poured the first road. Your footsteps still ring in it.', 'The crucible is full again. Tomorrow’s road lies in it, bright and unhurried.');
    h.sight(5, 38, T.Statue, 'A titan’s hand, broken off at the wrist. It was reaching for the way out.');
    h.sight(31, 7, T.Hearth, 'The master furnace. Its door is dented from the inside.');
  } },
  { name: 'The Knot of Roads', captain: 'The Roadless King', build(h, seed) {
    // Every road in the world ends here: a tangle of wide ways (a maze over a 6 x 7 grid, with a few ways round).
    const cols = 6, rows = 7, at = (c: number, r: number) => ({ x: 1 + c * 6, y: 2 + r * 6 });
    const dig = (c: number, r: number, c2: number, r2: number) => { const a = at(Math.min(c, c2), Math.min(r, r2)), b = at(Math.max(c, c2), Math.max(r, r2)); h.fill(a.x, a.y, b.x + 3, b.y + 3, T.Carpet); };
    const seen = new Set<number>([(rows - 1) * cols + 3]), stack = [[3, rows - 1]];
    for (let k = 0; stack.length; k++) {
      const [c, r] = stack[stack.length - 1];
      const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => [c + x, r + y]).filter(([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows && !seen.has(y * cols + x));
      if (!free.length) { stack.pop(); continue; }
      const [x, y] = free[ihash(seed, k, 41) % free.length];
      dig(c, r, x, y); seen.add(y * cols + x); stack.push([x, y]);
    }
    for (let k = 0; k < 5; k++) { const c = ihash(seed, k, 43) % (cols - 1), r = ihash(seed, k, 47) % rows; dig(c, r, c + 1, r); }
    h.up = { x: 20, y: H - 5 }; h.down = { x: 14, y: 3 }; h.mini = { x: 15, y: 4 };
    h.chest(1, 2); h.chest(34, 2); h.chest(1, 41); h.chest(34, 41); h.chest(1, 20);
    h.sight(33, 21, T.Sign, 'Mileposts from every land, pulled up and thrown here. You find the one from home.', 'The mileposts are gone. Each one is back where it belongs.');
    h.sight(9, 26, T.Statue, 'A pilgrim, turned to stone mid-step. The boots are nearly worn through.', 'An empty plinth, and boot prints leading toward the door.');
    h.sight(27, 9, T.Rubble, 'The road from your village ends here, bitten off clean.');
  } },
  { name: 'The Hollow Heart', captain: '', build(h) {
    h.disc(CX, 16, 15.5, T.Hazard); h.disc(CX, 16, 11);
    h.fill(3, 33, 33, 43); h.fill(1, 29, 35, 32, T.Hazard);
    h.fill(CX - 2, 26, CX + 2, 33, T.Bridge);
    for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2; h.set(Math.round(CX + Math.cos(a) * 9), Math.round(16 + Math.sin(a) * 9), T.Statue); }
    h.fill(CX - 1, 15, CX + 1, 25, T.Carpet);
    h.both(3, 36, 4, 40, T.Hazard); for (const y of [35, 38, 41]) h.pair(9, y, T.Pillar);
    h.chests2(6, 42); h.chests2(6, 34);
    h.sight(13, 35, T.Statue, 'Twelve makers stand round the pit with their backs to it. They could not watch.', 'The twelve makers have turned round. Every face is lit.');
    h.sight(23, 35, T.Altar, 'The last anvil. A small dent in it, just the size of one hammer.', 'The last anvil, with two dents in it now. One of them is yours.');
    h.sight(26, 39, T.Sign, 'One word, scratched low, where a child would write it: COLD.', 'Under the scratched word COLD, a fresh one: BETTER.');
  } },
];

/** One of the halls. The last has the Heart and the way out. */
export function forgeHall(plan: InteriorPlan, floor: number): Floor {
  const spec = HALLS[Math.min(floor, HALLS.length - 1)], last = floor >= HALLS.length - 1, h = new Hall();
  spec.build(h, ihash(plan.seed ^ 0xf0f6e, floor, 1));
  h.set(h.up.x, h.up.y, T.Up);
  const f: Floor = {
    w: W, h: H, tiles: h.t, up: h.up, start: { x: h.up.x, y: h.up.y - 1 }, down: null, chests: h.chests,
    miniBoss: null, boss: null, portal: null, npcs: [], stops: [], sights: h.sights, name: spec.name,
  };
  if (last) { f.boss = { x: CX, y: 13 }; f.portal = { x: CX, y: 9 }; h.set(CX, 9, T.Portal); }
  else { f.down = h.down; h.set(h.down.x, h.down.y, T.Down); f.miniBoss = h.mini; f.captain = spec.captain; }
  return f;
}

/** Everything in a hall the party has to get to (the tests check that it can). */
export function forgeGoals(f: Floor): Cell[] {
  return [f.up, ...f.chests, ...f.sights!.map(s => s.at), ...[f.down, f.miniBoss, f.boss, f.portal].filter((c): c is Cell => !!c)];
}
export function forgeReach(f: Floor): Cell[] {
  const d = distances(f, f.start);
  return forgeGoals(f).filter(c => ![[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => passable(f, c.x + x, c.y + y) && d[(c.y + y) * f.w + c.x + x] >= 0));
}
