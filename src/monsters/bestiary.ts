// The Bestiary (t416u): which species the party has met and beaten, and the Purple Gem rewards for
// completing a region's page and the whole book. Saved as a versioned module block
// (economy.ts moduleState 'bestiary'): a save from before t416u has no block and starts empty; later
// versions migrate in `migrate` below. Pure: no DOM.
import { moduleState, type Game } from '../economy';
import { earnGems } from '../gems';
import { HOME, HOME_COUNT, HOMES, localsOf, SPECIES, speciesById, speciesOf, type Species } from './species';
import { familyOf } from '../palettes';

export const BESTIARY_VERSION = 1;
export interface BestiaryState {
  /** Species id -> times met in battle (>= 1 once seen). */
  seen: Record<string, number>;
  /** Species id -> times defeated. */
  won: Record<string, number>;
  /** Homes whose page-complete gems have been paid. */
  paid: number[];
  /** The whole-book gems have been paid. */
  all: boolean;
}
const DEFAULTS: BestiaryState = { seen: {}, won: {}, paid: [], all: false };

/** Gems for completing a region's page (the secret isle pays more), and for the whole book. Kept small (gems.ts: gems are rare). */
export const PAGE_GEMS = 1, ISLE_GEMS = 2, BOOK_GEMS = 5;
export const pageGems = (home: number) => home === HOME.Isle ? ISLE_GEMS : PAGE_GEMS;

const clean = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object') for (const [k, n] of Object.entries(v)) if (speciesById(k) && Number.isFinite(n) && (n as number) > 0) out[k] = Math.floor(n as number);
  return out;
};

/** Blocks already checked this session: handed back as they are (callers keep a reference and mutate it). */
const checked = new WeakSet<object>();

export function bestiary(g: Game): BestiaryState {
  const cur = g.modules?.bestiary as (BestiaryState & { version: number }) | undefined;
  if (cur && checked.has(cur) && cur.version === BESTIARY_VERSION) return cur;
  const st = moduleState(g, 'bestiary', BESTIARY_VERSION, DEFAULTS);
  checked.add(st);
  // Repair a damaged block (bad ids, negative counts) rather than trust it.
  st.seen = clean(st.seen); st.won = clean(st.won);
  st.paid = Array.isArray(st.paid) ? st.paid.filter(h => Number.isInteger(h) && h >= 0 && h < HOME_COUNT) : [];
  st.all = st.all === true;
  return st;
}

export const hasSeen = (g: Game, id: string) => (bestiary(g).seen[id] ?? 0) > 0;
/** Seen / total for a home's page. */
export function pageProgress(g: Game, home: number) {
  const list = speciesOf(home), st = bestiary(g);
  return { seen: list.filter(s => (st.seen[s.id] ?? 0) > 0).length, total: list.length };
}
export function bookProgress(g: Game) {
  const st = bestiary(g);
  return { seen: SPECIES.filter(s => (st.seen[s.id] ?? 0) > 0).length, total: SPECIES.length };
}

export interface SeenResult {
  species: Species;
  /** First time ever: show the "New monster!" banner. */
  first: boolean;
  /** This completed the species' home page: gems paid. */
  page?: { home: number; gems: number };
  /** This completed the whole book: gems paid. */
  book?: { gems: number };
}

/** The party met species `id` in battle. Pays page / book gems once when they complete. */
export function seeMonster(g: Game, id: string): SeenResult | null {
  const species = speciesById(id);
  if (!species) return null;
  const st = bestiary(g);
  const first = !(st.seen[id] > 0);
  st.seen[id] = (st.seen[id] ?? 0) + 1;
  const out: SeenResult = { species, first };
  if (!first) return out;
  const { home } = species;
  const p = pageProgress(g, home);
  if (p.seen >= p.total && !st.paid.includes(home)) {
    st.paid.push(home);
    out.page = { home, gems: pageGems(home) };
    earnGems(g, out.page.gems, 'bestiary');
  }
  const b = bookProgress(g);
  if (b.seen >= b.total && !st.all) {
    st.all = true;
    out.book = { gems: BOOK_GEMS };
    earnGems(g, BOOK_GEMS, 'bestiary');
  }
  return out;
}

export function winMonster(g: Game, id: string) {
  if (!speciesById(id)) return;
  const st = bestiary(g);
  st.won[id] = (st.won[id] ?? 0) + 1;
}

/**
 * Map hook (t416u §3): unseen wild monsters that live in this region (planet region with `palette`;
 * `sea` for an ocean region). Counts the biome's or the sea's locals and its rare; bosses are
 * counted separately (their lair is a marker of its own). For the Map's place-state legend.
 */
export function undiscoveredMonsters(g: Game, region: { palette: number; sea: boolean }) {
  const home = region.sea ? HOME.Sea : familyOf(region.palette);
  const st = bestiary(g);
  return speciesOf(home).filter(s => s.rank !== 'boss' && !(st.seen[s.id] > 0)).length;
}
export const hasUndiscoveredMonsters = (g: Game, region: { palette: number; sea: boolean }) => undiscoveredMonsters(g, region) > 0;
/** A region's guardian (boss) not yet met. */
export function bossUnseen(g: Game, region: { palette: number; sea: boolean }) {
  const boss = speciesOf(region.sea ? HOME.Sea : familyOf(region.palette)).find(s => s.rank === 'boss');
  return !!boss && !hasSeen(g, boss.id);
}

/** t391u Map: the monsters around a place (its region's page; the secret isle has its own).
 *  `unseen` counts locals and rares (not the guardian, which the lair itself shows). */
export function placeMonsters(g: Game, region: { palette: number; sea: boolean }, placeId?: string) {
  const home = placeId?.startsWith('isle:') ? HOME.Isle : region.sea ? HOME.Sea : familyOf(region.palette);
  const st = bestiary(g), list = speciesOf(home).filter(s => s.rank !== 'boss');
  const met = list.filter(s => (st.seen[s.id] ?? 0) > 0).length;
  return { home, met, total: list.length, unseen: list.length - met };
}

export { HOMES, localsOf };
