// Reading in libraries (Todd 2026-12-25: "it would be cool if they walked around inside of it, to the
// bookshelves, and read some books and learned about some places they could go"). After the librarian the
// leader goes from shelf to shelf (world.ts nextGoal 'shelf'), and each book tells of a place. Pure.
import { distances, passable, T, type Cell, type Floor } from './interior';
import { ihash } from './noise';

/** Shelves read per visit, seconds at each. */
export const BOOKS_PER_VISIT = 3, READ_SECS = 3.4;
/** Reading spots are at least this many steps apart, so the leader visibly moves along the shelves. */
const APART = 2;

/** Up to `n` cells to read at (a shelf right behind each, up the screen) in the library `at` stands in, nearest first. */
export function shelvesBy(f: Floor, at: Cell, n: number): Cell[] {
  const holds = (r: { x: number; y: number; w: number; h: number }) => at.x >= r.x && at.x < r.x + r.w && at.y >= r.y && at.y < r.y + r.h;
  const area = f.buildings?.find(b => b.kind === 'library' && holds(b)) ?? f.rooms?.find(r => r.kind === 'library' && holds(r));
  if (!area) return [];
  const from = distances(f, at), all: { c: Cell; d: number }[] = [];
  for (let y = area.y + 1; y < area.y + area.h; y++) for (let x = area.x; x < area.x + area.w; x++) {
    const d = from[y * f.w + x];
    if (d >= 0 && passable(f, x, y) && f.tiles[(y - 1) * f.w + x] === T.Counter) all.push({ c: { x, y }, d });
  }
  const take = () => all.reduce<Cell[]>((out, { c }) =>
    out.length < n && out.every(o => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) >= APART) ? [...out, c] : out, []);
  // Nearest first; along the row instead when that fits more in (a short wall of shelves).
  all.sort((a, b) => a.d - b.d);
  const near = take();
  all.sort((a, b) => a.c.y - b.c.y || a.c.x - b.c.x);
  const row = take();
  if (row.length <= near.length) return near;
  const step = (c: Cell) => from[c.y * f.w + c.x];
  return step(row[0]) <= step(row[row.length - 1]) ? row : row.reverse();
}

const TITLES = ['Roads and Ruins', 'A Walker\'s Atlas', 'The Lantern Gazetteer', 'Places I Got Lost In', 'Old Stones and Where to Find Them', 'Travels with a Goat',
  'The Mapmaker\'s Apology', 'Far Lands, Sore Feet', 'A Short History of Long Walks', 'Letters from the Edge of the Map'];
const LINES = ['{title}: "{name}, {what}, stands {dir} of {here}, {far}."', '{title}: "Go {dir} from {here}, {far}, to {name}, {what}."', '{title}: "Of {name}, {what} {dir} of {here}, much is told. It lies {far}."'];
const DULL = ['{title}. Somebody has drawn moustaches on all the kings.', '{title}. The last page is missing. Of course it is.', '{title}. Mostly about soup.'];

/** What the page says: of a place, or (no place) of nothing much. */
export function bookLine(h: number, place?: { name: string; what: string; dir: string; far: string; here: string }) {
  const title = TITLES[ihash(h, 1, 0xb00c) % TITLES.length], pool = place ? LINES : DULL;
  const v: Record<string, string> = { title, ...place };
  return pool[ihash(h, 2, 0xb00c) % pool.length].replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
}
