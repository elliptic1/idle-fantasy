// Town and castle life (Todd 2026-12-11: "spend more time making the towns and castles more fun").
// Everything here is pure and seeded, so a town looks and plays the same on every visit and after a
// reload, and the tests can pin it down:
//   - reputation per town or castle (quests done there, daily visits, small wins), its tiers and what
//     they unlock (armory discounts, a likelier rare merchant, friendlier talk, castle titles, the
//     royal chest);
//   - mini-activities that play out on their own in 5-15 s (a wish at the well, arm-wrestling, the
//     fortune teller, the fishing pier, the training dummy), with small capped rewards;
//   - secret stashes (found once, ever), the rare visiting merchant, the inn's rest buff;
//   - the townsfolk: kids, dogs, cats, chickens and strollers walking daily routines, and a town
//     crier with the news; reactive chatter (party level, recent quests, region, time of day, rep);
//   - the castle's rooms and decor (banners, torches, banquet, treasury, armory racks, sparring ring).
// The World (world.ts) owns the clock, the save and the rewards; this file only decides.
import { ihash } from './noise';
import { distances, hashId, passable, T, type Cell, type Floor, type InteriorPlan } from './interior';

const rngOf = (seed: number) => { let k = 0; return () => ihash(seed, k++, 0x70f) >>> 0; };
const pick = <V>(a: readonly V[], h: number) => a[(h >>> 0) % a.length];

// ---- reputation ---------------------------------------------------------------------------------

/** What a town or castle remembers of the party (stored on its interior record; all optional so old saves load). */
export interface TownRec {
  /** Reputation 0..REP_MAX. */
  rep?: number;
  /** Day (epoch days) the daily-visit reputation was last given. */
  rv?: number;
  /** Activity kind -> day it was last played for a reward. */
  a?: Partial<Record<ActivityKind, number>>;
  /** Secret stashes found here (bitmask over townSecrets()). */
  s?: number;
  /** Day the tavern last told of a new place. */
  tv?: number;
  /** Castles: day the royal chest was last opened; the highest title announced; the royal errand (place id) and the day it was given. */
  rc?: number; tt?: number; er?: string; ed?: number;
  /** Day the party last read in the library here (books.ts: new places once a day). */
  bk?: number;
  /** Day the rare merchant's ware was bought here (one sale per day). */
  rm?: number;
  /** Big castles (castle-gen.ts): secret doors found (bitmask, found once, ever); tower tops climbed for a
   *  rumour (bitmask); day the crypt fight last paid. */
  cx?: number; cv?: number; cf?: number;
}

export const REP_MAX = 100;
/** Reputation needed for each tier. */
export const REP_TIERS = [0, 5, 15, 30, 60] as const;
export const REP_NAMES = ['Stranger', 'Known face', 'Friend', 'Honored', 'Hero'] as const;
/** What raises it: a quest step finished here, the first visit of a day, an activity won, a royal errand. */
export const REP_GAIN = { quest: 4, visit: 1, activity: 1, errand: 5 } as const;

export function repTier(rep = 0): number {
  let t = 0;
  for (let k = 0; k < REP_TIERS.length; k++) if (rep >= REP_TIERS[k]) t = k;
  return t;
}
/** Armory discount by tier: 0, 3, 6, 9, 12 %. */
export const repDiscount = (tier: number) => Math.max(0, Math.min(4, tier | 0)) * 0.03;

/** Repair a record from any save (missing, negative, NaN or absurd values become defaults). */
export function cleanRec<R extends TownRec>(r: R): R {
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  r.rep = Math.max(0, Math.min(REP_MAX, Math.floor(num(r.rep) ?? 0)));
  for (const k of ['rv', 'tv', 'rc', 'tt', 'ed', 'rm', 'bk', 's', 'cx', 'cv', 'cf'] as const) if (r[k] !== undefined && num(r[k]) === undefined) delete r[k];
  if (r.a !== undefined && (typeof r.a !== 'object' || r.a === null || Array.isArray(r.a))) delete r.a;
  if (r.er !== undefined && typeof r.er !== 'string') delete r.er;
  return r;
}

/** Add reputation (clamped). Returns the tier before and after. */
export function addRep(r: TownRec, n: number): { from: number; to: number } {
  cleanRec(r);
  const from = repTier(r.rep);
  r.rep = Math.max(0, Math.min(REP_MAX, r.rep! + Math.max(0, Math.floor(n))));
  return { from, to: repTier(r.rep) };
}

/** The first visit of a day is worth a point. Returns true when it counted. */
export function visitRep(r: TownRec, day: number) {
  if (r.rv === day) return false;
  r.rv = day;
  addRep(r, REP_GAIN.visit);
  return true;
}

/** The title a castle's ruler grants at each tier (none for strangers). */
export function castleTitle(tier: number, castle: string): string | null {
  const short = castle.replace(/^(The|Castle) /, '');
  return [null, 'Guest of the Court', 'Friend of the Crown', `Knight of ${short}`, `Champion of ${short}`][Math.max(0, Math.min(4, tier))] ?? null;
}

// ---- the daily budget (no runaway economy) ------------------------------------------------------

/** Rewarded activities and secret finds across ALL towns in one day: past this they still play, for fun only. */
export const DAILY_TOWN_REWARDS = 18;
export interface TownDay { d: number; n: number }
/** Take one reward from today's budget (false when it is spent). */
export function takeDaily(w: { townDay?: TownDay }, day: number): boolean {
  if (!w.townDay || w.townDay.d !== day || !Number.isFinite(w.townDay.n)) w.townDay = { d: day, n: 0 };
  if (w.townDay.n >= DAILY_TOWN_REWARDS) return false;
  w.townDay.n++;
  return true;
}

// ---- activities -----------------------------------------------------------------------------------

export type ActivityKind = 'wish' | 'wrestle' | 'fortune' | 'fish' | 'dummy';
export interface Activity {
  kind: ActivityKind;
  /** Where the leader stands (passable, reachable), and the prop's cell (drawn: table, tent, dummy, water). */
  at: Cell; prop: Cell;
  /** Name for the action bar ("Arm-wrestling at the Tankard"). */
  name: string;
  /** Seconds it takes to play out (5-15). */
  dur: number;
}
export const ACTIVITY_DUR: Record<ActivityKind, number> = { wish: 6, wrestle: 11, fortune: 9, fish: 13, dummy: 8 };
export const ACTIVITY_NAME: Record<ActivityKind, string> = {
  wish: 'A wish at the well', wrestle: 'Arm-wrestling', fortune: 'The fortune teller', fish: 'Fishing off the pier', dummy: 'The training dummy',
};

/**
 * The activities a town offers: 2 in a hamlet, 3 in a town or city, picked by seed from the ones its
 * layout has room for (ports always fish). Each stands on a reachable open cell, never on an NPC,
 * a stop or the gate, with its prop beside it.
 */
export function townActivities(f: Floor, plan: Pick<InteriorPlan, 'seed' | 'id' | 'theme'>): Activity[] {
  if (!f.tier) return [];
  const r = rngOf(ihash(plan.seed ^ 0xac7, hashId(plan.id), 11));
  const d = distances(f, f.start);
  const taken = new Set<number>([f.start.y * f.w + f.start.x, ...f.npcs.map(n => n.at.y * f.w + n.at.x), ...f.stops.map(s => s.at.y * f.w + s.at.x)]);
  const tile = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  const ok = (c: Cell) => c.x > 0 && c.y > 0 && c.x < f.w - 1 && c.y < f.h - 1 && passable(f, c.x, c.y) && d[c.y * f.w + c.x] > 2 && !taken.has(c.y * f.w + c.x)
    && tile(c.x, c.y) !== T.Up && tile(c.x, c.y) !== T.Door && tile(c.x, c.y) !== T.Stairs && tile(c.x, c.y) !== T.Down;
  const openProp = (c: Cell) => { const t = tile(c.x, c.y); return t === T.Floor || t === T.Flower || t === T.Road; };
  /** Nearest usable stand cell to `near` (rings out to 6), with a prop cell from `props` around it. */
  const place = (near: Cell, props: (c: Cell) => Cell | null): { at: Cell; prop: Cell } | null => {
    for (let rad = 0; rad <= 6; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const c = { x: near.x + dx, y: near.y + dy };
        if (!ok(c)) continue;
        const p = props(c);
        if (p && !taken.has(p.y * f.w + p.x)) return { at: c, prop: p };
      }
    }
    return null;
  };
  const spot = (k: string) => f.spots?.find(s => s.kind === k);
  const out: Activity[] = [];
  const add = (kind: ActivityKind, got: { at: Cell; prop: Cell } | null, where: string) => {
    if (!got) return;
    taken.add(got.at.y * f.w + got.at.x); taken.add(got.prop.y * f.w + got.prop.x);
    out.push({ kind, at: got.at, prop: got.prop, name: `${ACTIVITY_NAME[kind]}${where}`, dur: ACTIVITY_DUR[kind] });
  };
  const cands: ActivityKind[] = [];
  const well = spot('well') ?? spot('fountain');
  if (well) cands.push('wish');
  cands.push('wrestle', 'fortune', 'dummy');
  // Shuffle (seeded), then ports put the pier first.
  for (let i = cands.length - 1; i > 0; i--) { const j = r() % (i + 1); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  const pier = plan.theme === 'port' ? spot('docks') : undefined;
  if (pier) cands.unshift('fish');
  const want = f.tier === 'hamlet' ? 2 : 3;
  const market = spot('market')?.at ?? f.start;
  for (const kind of cands) {
    if (out.length >= want) break;
    if (kind === 'wish' && well) {
      // Stand beside the water and toss the coin in: the prop is the water tile itself.
      const water = [[0, -1], [1, 0], [-1, 0], [0, 1]].map(([dx, dy]) => ({ x: well.at.x + dx, y: well.at.y + dy })).find(c => tile(c.x, c.y) === T.Hazard);
      add('wish', water ? place(well.at, c => Math.abs(c.x - water.x) + Math.abs(c.y - water.y) <= 1 ? water : null) : null, '');
    } else if (kind === 'fish' && pier) {
      add('fish', place(pier.at, c => { const w = [[1, 0], [0, 1], [0, -1], [-1, 0]].map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).find(q => tile(q.x, q.y) === T.Hazard); return w ?? null; }), '');
    } else if (kind === 'wrestle') {
      const inn = f.buildings?.find(b => b.kind === 'inn');
      const near = inn ? { x: inn.door.x, y: inn.door.y + 2 } : market;
      add('wrestle', place(near, c => openProp({ x: c.x + 1, y: c.y }) && openProp({ x: c.x + 2, y: c.y }) ? { x: c.x + 1, y: c.y } : null), inn?.name ? ` outside ${inn.name}` : ' on the green');
    } else if (kind === 'fortune') {
      const ch = f.buildings?.find(b => b.kind === 'library' || b.kind === 'church');
      const near = { x: Math.round((market.x + (ch ? ch.door.x : market.x)) / 2), y: Math.round((market.y + (ch ? ch.door.y + 1 : market.y)) / 2) };
      add('fortune', place(near, c => openProp({ x: c.x, y: c.y - 1 }) ? { x: c.x, y: c.y - 1 } : null), '’s tent');
    } else if (kind === 'dummy') {
      const arm = f.buildings?.find(b => b.kind === 'armory') ?? f.buildings?.find(b => b.kind === 'barn');
      const near = arm ? { x: arm.door.x + 2, y: arm.door.y + 2 } : spot('farm')?.at ?? market;
      add('dummy', place(near, c => openProp({ x: c.x + 1, y: c.y }) ? { x: c.x + 1, y: c.y } : null), ' in the yard');
    }
  }
  return out;
}

/** How an activity went: seeded per town, kind, day and try, nudged by party level. */
export interface ActivityResult {
  win: boolean;
  /** Reward as multipliers the World turns into gold (chest shares) and XP (idle minutes); item: a small gear find. */
  gold: number; xpMin: number; item: boolean;
  /** What the leader (or the stall keeper) says at the end. */
  line: string;
  /** For the animation: the arm-wrestle lean at the end (-1 lost .. 1 won), the catch, the fortune. */
  catchName?: string;
}
const FORTUNES = [
  'I see... a long road. And at the end of it, a slightly shorter road.',
  'Beware a stranger with a familiar face. Probably your reflection.',
  'Great treasure awaits you, in a place you have not looked. Try under the bed.',
  'The stars say you will win your next fight. The stars are very optimistic.',
  'You will meet a tall dark monster. Be polite. It is shy.',
  'Your lucky number is four. Count your party. You see? Lucky.',
  'A shard of the sky will find you, when you stop looking for it.',
  'Your future is bright! Bring sunglasses. What are sunglasses? Never mind.',
];
const CATCHES: [string, number][] = [['an old boot', 0], ['a silver trout', 1], ['a grumpy crab', 1], ['a rainbow carp', 2], ['a tangle of weed', 0], ['a sunken ring', 3], ['a lazy eel', 1]];
const WISHES = ['The coin spins, sinks, and something glints back.', 'Plink! A ripple, then a warm little breeze.', 'The coin is gone. The water hums, pleased.'];
const WRESTLE_WIN = ['And down! The crowd roars. Someone spills their ale.', 'Victory! The champion demands a rematch. Tomorrow.', 'Slam! "Best of three?" "No."'];
const WRESTLE_LOSE = ['Down goes our hero. The champion flexes. Rude.', 'So close! The champion did eat three breakfasts.', 'A noble defeat. The table survived, mostly.'];
const DUMMY = ['Whack! Thwack! The dummy has seen better days.', 'A flurry of blows. The straw goes everywhere.', 'Perfect form! The dummy files a complaint.'];

export function playActivity(kind: ActivityKind, seed: number, town: string, day: number, level: number, tries = 0): ActivityResult {
  const h = ihash(seed ^ 0xfa11, hashId(town) ^ hashId(kind), day * 7 + tries);
  const roll = h % 100;
  switch (kind) {
    case 'wish': {
      // Small and sure: a few coins come back, now and then a trinket.
      const item = roll < 8;
      return { win: true, gold: item ? 0 : 0.25, xpMin: 1, item, line: pick(WISHES, h >>> 7) };
    }
    case 'wrestle': {
      // Stronger parties win more often (55 % to 85 %).
      const win = roll < Math.min(85, 55 + Math.floor(level / 4));
      return { win, gold: win ? 0.45 : 0.1, xpMin: win ? 2 : 1, item: false, line: pick(win ? WRESTLE_WIN : WRESTLE_LOSE, h >>> 9) };
    }
    case 'fortune': {
      const lucky = roll < 12;
      return { win: true, gold: 0, xpMin: 2, item: lucky, line: `“${pick(FORTUNES, h >>> 5)}”${lucky ? ' (A lucky charm changes hands.)' : ''}` };
    }
    case 'fish': {
      const [name, worth] = pick(CATCHES, h >>> 6);
      return { win: worth > 0, gold: [0.05, 0.3, 0.45, 0.7][worth], xpMin: 1 + (worth >= 2 ? 1 : 0), item: worth === 3 && roll < 50, line: `Caught ${name}!${worth === 0 ? ' Back it goes.' : ''}`, catchName: name };
    }
    case 'dummy':
      return { win: true, gold: 0, xpMin: 3, item: false, line: pick(DUMMY, h >>> 8) };
  }
}

/** The lean of an arm-wrestle t seconds in (-1 opponent wins .. 1 we win): see-saws, then tips to the result. */
export function wrestleLean(t: number, dur: number, win: boolean) {
  const k = Math.max(0, Math.min(1, t / dur));
  const sway = Math.sin(t * 2.3) * 0.45 * (1 - k) + Math.sin(t * 5.1) * 0.12 * (1 - k);
  const end = k < 0.75 ? 0 : (k - 0.75) / 0.25;
  return Math.max(-1, Math.min(1, sway * (1 - end) + (win ? 1 : -1) * end));
}

// ---- secrets and the rare merchant -------------------------------------------------------------------

/**
 * Secret stashes: 1 (hamlet) to 3 (city) cells off the streets, in grass, flowers or gardens, that
 * anyone walking by can turn up. Seeded per town; each is found once, ever (TownRec.s).
 */
export function townSecrets(f: Floor, plan: Pick<InteriorPlan, 'seed' | 'id'>): Cell[] {
  if (!f.tier) return [];
  const want = f.tier === 'hamlet' ? 1 : f.tier === 'town' ? 2 : 3;
  const r = rngOf(ihash(plan.seed ^ 0x5ec2, hashId(plan.id), 3));
  const d = distances(f, f.start);
  const busy = new Set<number>([...f.stops.map(s => s.at.y * f.w + s.at.x), ...(f.spots ?? []).map(s => s.at.y * f.w + s.at.x), ...(f.hidden ? [f.hidden.y * f.w + f.hidden.x] : [])]);
  const out: Cell[] = [];
  for (let a = 0; a < 400 && out.length < want; a++) {
    const x = 1 + r() % (f.w - 2), y = 1 + r() % (f.h - 2), i = y * f.w + x, t = f.tiles[i];
    if ((t !== T.Floor && t !== T.Flower) || d[i] < 6 || busy.has(i) || !passable(f, x, y)) continue;
    if (out.some(c => Math.abs(c.x - x) + Math.abs(c.y - y) < 6)) continue;
    out.push({ x, y });
  }
  return out;
}

/** Chance (percent) the rare travelling merchant is in town today: 8 % plus 3 % a reputation tier. */
export const rareMerchantChance = (tier: number) => 8 + 3 * Math.max(0, Math.min(4, tier));
export function rareMerchantToday(seed: number, town: string, day: number, tier: number) {
  return ihash(seed ^ 0x3e7c, hashId(town), day) % 100 < rareMerchantChance(tier);
}
export const RARE_MERCHANT_NAMES = ['Zephyrine the Far-Travelled', 'Old Mott and his Mule', 'Ysolde of the Seven Bags', 'Quillon the Curious', 'Madame Brass'];

// ---- the inn ------------------------------------------------------------------------------------------

/** Resting at an inn: fights pay this much more XP for REST_MINUTES (refreshing, never stacking). */
export const REST_BONUS = 0.15, REST_MINUTES = 10;
export const restMult = (until: number | undefined, now: number) => typeof until === 'number' && until > now ? 1 + REST_BONUS : 1;

// ---- townsfolk -------------------------------------------------------------------------------------------

export type FolkKind = 'kid' | 'dog' | 'cat' | 'chicken' | 'stroller' | 'crier';
export interface Folk {
  kind: FolkKind;
  x: number; y: number; cell: Cell; path: Cell[];
  /** Seconds to idle before the next walk; pace in tiles per second; facing (-1 / 1); colour index; rng state. */
  wait: number; pace: number; dir: number; hue: number; r: number;
  /** Daily routine: the places this one goes between (stroller), or where it stays near (crier, chicken). */
  home: Cell; haunts: Cell[]; k: number;
  /** A little emote over the head, and its timer. */
  emote: string | null; emoteT: number;
}

const step32 = (s: number) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0; };
const next = (f: Folk) => (f.r = step32(f.r || 1)) / 4294967296;

/**
 * Who is out and about at this hour (0-23): kids and chickens by day, cats at night, strollers going
 * to market in the morning and the inn in the evening, the crier in the square from 7 to 20.
 */
export function spawnFolk(f: Floor, plan: Pick<InteriorPlan, 'seed' | 'id'>, hour: number): Folk[] {
  if (!f.tier) return [];
  const r = rngOf(ihash(plan.seed ^ 0xf01c, hashId(plan.id), 17));
  const d = distances(f, f.start);
  const roads: Cell[] = [], grass: Cell[] = [];
  for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
    const i = y * f.w + x, t = f.tiles[i];
    if (d[i] < 3 || !passable(f, x, y)) continue;
    if (t === T.Road) roads.push({ x, y }); else if (t === T.Floor || t === T.Flower) grass.push({ x, y });
  }
  if (!roads.length) return [];
  const spot = (k: string) => f.spots?.find(s => s.kind === k)?.at;
  const inn = f.stops.find(s => s.kind === 'inn')?.at, market = spot('market') ?? roads[0], church = f.stops.find(s => s.kind === 'church')?.at;
  const day = hour >= 7 && hour < 20, night = hour >= 21 || hour < 5;
  const size = f.tier === 'hamlet' ? 1 : f.tier === 'town' ? 2 : 3;
  const plan_: [FolkKind, number][] = [
    ['kid', day ? size + 1 : 0], ['dog', size >= 2 ? 1 : 1], ['cat', night ? size + 1 : 1],
    ['chicken', day ? (f.tier === 'city' ? 1 : 2) : 0], ['stroller', night ? 1 : size + 1], ['crier', day ? 1 : 0],
  ];
  const out: Folk[] = [];
  for (const [kind, n] of plan_) for (let k = 0; k < n; k++) {
    const pool = kind === 'chicken' || kind === 'cat' ? (grass.length ? grass : roads) : roads;
    let home = pool[r() % pool.length];
    if (kind === 'crier') home = nearestOf(f, market, roads);
    if (kind === 'chicken') { const farm = spot('farm'); if (farm) home = nearestOf(f, farm, pool); }
    // Routines: morning to market, evening to the inn, Sundays (seeded) by the church.
    const haunts = kind === 'stroller' ? [home, hour < 12 ? market : hour < 18 ? (church ?? market) : (inn ?? market)].map(c => nearestOf(f, c, roads)) : [home];
    out.push({ kind, x: home.x, y: home.y, cell: { ...home }, path: [], wait: (r() % 40) / 10, pace: kind === 'kid' ? 2.6 : kind === 'dog' ? 3 : kind === 'chicken' ? 1.2 : kind === 'crier' ? 0 : 1.6,
      dir: r() % 2 ? 1 : -1, hue: r() % 6, r: r() | 1, home, haunts, k: 0, emote: null, emoteT: 0 });
  }
  return out;
}
function nearestOf(f: Floor, c: Cell, list: Cell[]): Cell {
  let best = list[0], bd = Infinity;
  for (const q of list) { const dd = Math.abs(q.x - c.x) + Math.abs(q.y - c.y); if (dd < bd) { bd = dd; best = q; } }
  return best ?? c;
}

const EMOTES: Record<FolkKind, string[]> = { kid: ['!', '♪', '?'], dog: ['♥', '!'], cat: ['…', '♥'], chicken: ['?', '!'], stroller: ['♪', '…', '?'], crier: ['!'] };

/** Move everyone along: wander a few tiles (kids dart, chickens peck about home), strollers walk their routine. Never blocks anyone. */
export function stepFolk(f: Floor, folk: Folk[], dt: number) {
  for (const p of folk) {
    if (p.emoteT > 0 && (p.emoteT -= dt) <= 0) p.emote = null;
    if (p.kind === 'crier') continue;
    if (p.path.length) {
      let go = p.pace * dt;
      while (go > 0 && p.path.length) {
        const n = p.path[0], dx = n.x - p.x, dy = n.y - p.y, dd = Math.hypot(dx, dy);
        if (dx) p.dir = dx > 0 ? 1 : -1;
        if (dd <= go) { p.x = n.x; p.y = n.y; p.cell = n; p.path.shift(); go -= dd; }
        else { p.x += dx / dd * go; p.y += dy / dd * go; go = 0; }
      }
      continue;
    }
    if ((p.wait -= dt) > 0) continue;
    p.wait = p.kind === 'kid' ? 0.5 + next(p) * 1.5 : p.kind === 'chicken' ? 0.8 + next(p) * 2 : 1.5 + next(p) * 3;
    if (next(p) < 0.25) { p.emote = EMOTES[p.kind][Math.floor(next(p) * EMOTES[p.kind].length)]; p.emoteT = 1.6; }
    let goal: Cell;
    if (p.kind === 'stroller' && p.haunts.length > 1) { p.k = (p.k + 1) % p.haunts.length; goal = p.haunts[p.k]; }
    else {
      const rad = p.kind === 'chicken' ? 2 : p.kind === 'kid' ? 5 : 4, base = p.kind === 'chicken' ? p.home : p.cell;
      goal = { x: base.x + Math.round((next(p) * 2 - 1) * rad), y: base.y + Math.round((next(p) * 2 - 1) * rad) };
    }
    p.path = walkTo(f, p.cell, goal, 40);
  }
}

/** A short path over open ground (NPCs ignored: folk slip past them), at most `max` steps; [] when unreachable. */
function walkTo(f: Floor, a: Cell, b: Cell, max: number): Cell[] {
  if (b.x < 1 || b.y < 1 || b.x >= f.w - 1 || b.y >= f.h - 1) return [];
  const bare = { ...f, npcs: [] };
  const open = (x: number, y: number) => x > 0 && y > 0 && x < f.w - 1 && y < f.h - 1 && passable(bare, x, y) && f.tiles[y * f.w + x] !== T.Up && f.tiles[y * f.w + x] !== T.Door;
  if (!open(b.x, b.y)) return [];
  const prev = new Int32Array(f.w * f.h).fill(-2), q = [a.y * f.w + a.x];
  prev[q[0]] = -1;
  const goal = b.y * f.w + b.x;
  for (let k = 0; k < q.length && k < 900; k++) {
    const i = q[k];
    if (i === goal) {
      const out: Cell[] = [];
      for (let j = i; prev[j] >= 0; j = prev[j]) out.unshift({ x: j % f.w, y: Math.floor(j / f.w) });
      return out.slice(0, max);
    }
    const x = i % f.w, y = (i - x) / f.w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, j = ny * f.w + nx;
      if (prev[j] !== -2 || !open(nx, ny)) continue;
      prev[j] = i; q.push(j);
    }
  }
  return [];
}

// ---- talk: the crier and reactive chatter ------------------------------------------------------------

export interface ChatCtx {
  town: string; region: string;
  /** Party level (average), quests done in all, the latest quest's title, the reputation tier here. */
  level: number; quests: number; lastQuest?: string; tier: number;
  hour: number; port: boolean; castle?: boolean;
  /** Today's activities here, whether the rare merchant is in, the inn's name. */
  activities?: ActivityKind[]; rare?: boolean; inn?: string;
}
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

const BY_LEVEL: string[][] = [
  ['New to the roads? Tip: the pointy end goes toward the monster.', 'You lot look like you could use a hot meal and a better sword.', 'Fresh adventurers! I give you a week. Kidding! Two weeks.', 'My nan could take a slime. My nan IS a slime, some days.'],
  ['You’ve got that look. Seen a few dungeons, eh?', 'Folk say you cleared out the wolves up the road. Drinks are on you.', 'Nice armour. Is that dent from a troll? Tell me it’s from a troll.', 'Getting a name for yourselves, you are.'],
  ['Is it really you? The ones from the songs? The songs undersold your hair.', 'I told my kids heroes were real. Now I owe them a sweet.', 'They say you’ve walked further than the maps go. Lend us a map?', 'Careful, the bard will want your autographs. He can’t read, mind.'],
];
const BY_TIER: string[][] = [
  ['Strangers, eh? Wipe your boots.', 'Haven’t seen you before. Keep it that way? Joking. Mostly.', 'New faces. The goat is suspicious of you. The goat is a good judge.'],
  ['Oh, it’s you again. Hello again!', 'Back in {town}? The bread’s fresh today.', 'I remember you! You’re the one with the... face.'],
  ['Friends of {town}! Sit, sit. Mind the cat.', 'Everyone, it’s our heroes! Somebody fetch the good cups.', 'You helped my cousin, didn’t you? He won’t shut up about it.'],
  ['The whole of {town} owes you one. Several, actually. We counted.', 'They named a pie after you. It’s mostly gravy. It’s an honour.', 'Honoured guests! The innkeeper waters the ale less for you.'],
  ['HEROES OF {town}! Children, stop staring. No, keep staring, it’s fine.', 'There’s a statue of you going up. It looks a bit like a potato. A heroic potato.', 'Anything you need. Anything. Except my goat.'],
];
const BY_HOUR: [number, number, string[]][] = [
  [5, 10, ['Up early! The bakery’s already sold out of the good rolls.', 'Morning! The rooster’s been at it since four. I may cook it.']],
  [10, 17, ['Busy day at the market. Everyone wants turnips. Why? Who knows.', 'Lovely afternoon for not fighting anything.']],
  [17, 22, ['Evening already? Off to the inn, then. Purely for the stew.', 'Lamps are lit. Means it’s time for gossip.']],
  [22, 29, ['Shh. The town’s asleep. Mostly. Old Tam snores like a dragon.', 'Out late? Watch for the cats. They run this town at night.']],
];
const REGION = ['Folk in {region} are tough. The weather sees to that.', 'Best apples in all {region}. Don’t tell the next town I said so.', 'Walk {region} long enough and the hills start to look like old friends.'];
const PORT = ['Smell that? Salt and fish. Smells like home.', 'Ships came in last night. Half the crew’s still singing.'];
const CASTLE_TALK = ['The cooks have been at it since dawn. The feast is a serious business.', 'Mind the knights in the yard. They swing first and apologise later.', 'The treasury door has three locks. The third is mostly for show.'];

/** A villager's line that knows who they are talking to. `h` picks among the fitting ones. */
export function chatterLine(c: ChatCtx, h: number): string {
  const v = { town: c.town.replace(/^The /, ''), region: c.region };
  const pools: string[][] = [];
  const band = c.level < 12 ? 0 : c.level < 35 ? 1 : 2;
  pools.push(BY_LEVEL[band], BY_TIER[Math.max(0, Math.min(4, c.tier))]);
  const hr = ((c.hour % 24) + 24) % 24, hh = hr < 5 ? hr + 24 : hr;
  const time = BY_HOUR.find(([a, b]) => hh >= a && hh < b);
  if (time) pools.push(time[2]);
  pools.push(REGION);
  if (c.port) pools.push(PORT);
  if (c.castle) pools.push(CASTLE_TALK);
  if (c.lastQuest) pools.push([`Heard you finished “${c.lastQuest}”. My aunt won’t stop talking about it.`, `“${c.lastQuest}”, done and dusted? You lot don’t sit still.`]);
  if (c.quests >= 10) pools.push([`${c.quests} quests? I’ve done one. It was finding my shoe.`]);
  if (c.rare) pools.push(['There’s a strange merchant in the square today. Sells things that hum.']);
  const pool = pools[(h >>> 3) % pools.length];
  return fill(pool[(h >>> 11) % pool.length], v);
}

/** The town crier's news, in order of what is freshest. */
export function crierNews(c: ChatCtx): string[] {
  const t = c.town.replace(/^The /, '');
  const news: string[] = [`Hear ye! Welcome to ${t}, travellers!`];
  if (c.rare) news.push('Hear ye! A rare merchant is in town today! Wares from beyond the map!');
  if (c.lastQuest) news.push(`Hear ye! Heroes complete “${c.lastQuest}”! The town is very impressed!`);
  if (c.tier >= 2) news.push(`Hear ye! ${REP_NAMES[c.tier]}s of ${t} walk among us! Look busy!`);
  for (const a of c.activities ?? []) news.push({
    wish: 'Hear ye! Wishes at the well, one coin! Results not guaranteed!',
    wrestle: 'Hear ye! The arm-wrestling champion is undefeated! Since Tuesday!',
    fortune: 'Hear ye! Madame Zora sees all! Except where she left her spectacles!',
    fish: 'Hear ye! The fish are biting! Bring a rod, not your fingers!',
    dummy: 'Hear ye! Try your swing on the training dummy! It never hits back!',
  }[a]);
  if (c.inn) news.push(`Hear ye! ${c.inn} has warm beds! Rest well, fight better!`);
  news.push(`Hear ye! Weather in ${c.region}: probably weather!`, 'Hear ye! Lost: one goat. Answers to "Goat". Reward offered!');
  return news;
}

// ---- castles: rooms and decor ---------------------------------------------------------------------------

export type RoomKind = 'throne' | 'chapel' | 'treasury' | 'hall' | 'armory' | 'library' | 'courtyard'
  // Big castles (castle-gen.ts).
  | 'gatehouse' | 'tower' | 'kitchen' | 'crypt' | 'dungeon' | 'barracks' | 'stables' | 'garden' | 'gallery' | 'solar' | 'secret';
export interface CastleRoom { kind: RoomKind; name: string; x: number; y: number; w: number; h: number; /** Behind a secret door. */ hidden?: boolean }
export type DecorKind = 'banner' | 'torch' | 'rack' | 'food' | 'gold' | 'shelf' | 'dummy' | 'ring' | 'flowers' | 'chest' | 'bed'
  // Big castles (castle-gen.ts): coffins, the kitchen hearth, stalls with hay, portraits, a sleeping cot,
  // the spiral stair up a tower, and a crack in the stones where a secret door hides.
  | 'coffin' | 'hearth' | 'hay' | 'painting' | 'cot' | 'stair' | 'crack' | 'hedge';
export interface Decor { kind: DecorKind; at: Cell; hue?: number }

/** Decor for a castle floor: banners and torches on the walls of every room, and the furnishings of each. */
export function castleDecor(f: Floor): Decor[] {
  const rooms = f.rooms ?? [];
  const out: Decor[] = [];
  const tile = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  for (const r of rooms) {
    // The wall row just above the room: alternate banners and torches along it.
    for (let x = r.x; x < r.x + r.w; x++) {
      if (tile(x, r.y - 1) !== T.Wall || r.hidden) continue;
      const k = x - r.x;
      if (r.kind === 'gallery' && k % 3 === 1) { out.push({ kind: 'painting', at: { x, y: r.y - 1 }, hue: (x * 7 + r.y) % 5 }); continue; }
      if ((r.kind === 'crypt' || r.kind === 'dungeon') && k % 4 === 1) { out.push({ kind: 'torch', at: { x, y: r.y - 1 } }); continue; }
      if (r.kind === 'crypt' || r.kind === 'dungeon') continue;
      if (r.kind === 'courtyard') { if (k % 4 === 1) out.push({ kind: 'torch', at: { x, y: r.y - 1 } }); else if (k % 4 === 3) out.push({ kind: 'banner', at: { x, y: r.y - 1 }, hue: (k >> 2) % 2 }); continue; }
      if (k % 3 === 1) out.push({ kind: r.kind === 'throne' || r.kind === 'hall' ? 'banner' : 'torch', at: { x, y: r.y - 1 }, hue: k % 2 });
      else if (k % 3 === 0 && (r.kind === 'throne' || r.kind === 'hall')) out.push({ kind: 'torch', at: { x, y: r.y - 1 } });
    }
    if (r.kind === 'armory') for (let x = r.x; x < r.x + r.w; x += 2) out.push({ kind: 'rack', at: { x, y: r.y } });
    if (r.kind === 'library') for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (tile(x, y) === T.Counter) out.push({ kind: 'shelf', at: { x, y } });
    if (r.kind === 'kitchen') for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (tile(x, y) !== T.Counter) continue;
      out.push(y === r.y && (x - r.x) % 3 === 1 ? { kind: 'hearth', at: { x, y } } : { kind: 'food', at: { x, y }, hue: (x * 3 + y) % 4 });
    }
    if (r.kind === 'stables') for (let x = r.x; x < r.x + r.w; x++) if (tile(x, r.y) === T.Hedge) out.push({ kind: 'hay', at: { x, y: r.y }, hue: x % 3 });
    if (r.kind === 'garden') for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (tile(x, y) === T.Hedge) out.push({ kind: 'hedge', at: { x, y } });
    if (r.kind === 'garden') for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) if (tile(x, y) === T.Floor && (x * 5 + y * 3) % 7 === 0) out.push({ kind: 'flowers', at: { x, y } });
    if (r.kind === 'treasury') for (let x = r.x; x < r.x + r.w; x++) if (x !== (r.x + (r.w >> 1)) && tile(x, r.y) === T.Floor) out.push({ kind: 'gold', at: { x, y: r.y } });
    if (r.kind === 'hall') for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (tile(x, y) === T.Counter) out.push({ kind: 'food', at: { x, y }, hue: (x * 3 + y) % 4 });
    if (r.kind === 'chapel') out.push({ kind: 'flowers', at: { x: r.x, y: r.y } }, { kind: 'flowers', at: { x: r.x + r.w - 1, y: r.y } });
  }
  for (const s of f.sparring ?? []) out.push({ kind: 'ring', at: s });
  for (const d of f.dummies ?? []) out.push({ kind: 'dummy', at: d });
  if (f.royal) out.push({ kind: 'chest', at: f.royal });
  for (const b of f.beds ?? []) out.push({ kind: tile(b.x, b.y) === T.Counter ? 'cot' : 'bed', at: b });
  for (const c of f.coffins ?? []) out.push({ kind: 'coffin', at: c });
  for (const t of f.keep?.towers ?? []) out.push({ kind: 'stair', at: t.at });
  for (const sc of f.keep?.secrets ?? []) if (tile(sc.door.x, sc.door.y) === T.Wall) out.push({ kind: 'crack', at: sc.door });
  return out;
}

/** Load-time repair of the town-life fields of a save (old saves have none; damaged ones get defaults). Never throws. */
export function cleanTownLife(w: { townDay?: TownDay; rested?: number; lastQuest?: string; interiors?: Record<string, TownRec> }) {
  try {
    if (w.townDay && (typeof w.townDay !== 'object' || !Number.isFinite(w.townDay.d) || !Number.isFinite(w.townDay.n))) delete w.townDay;
    if (w.rested !== undefined && !Number.isFinite(w.rested)) delete w.rested;
    if (w.lastQuest !== undefined && typeof w.lastQuest !== 'string') delete w.lastQuest;
    for (const r of Object.values(w.interiors ?? {})) if (r && typeof r === 'object') cleanRec(r);
  } catch (err) { console.error('town-life clean failed', err); }
}

/**
 * Where the rare merchant sets up: a stall cell (drawn, the merchant behind the table) with the cell
 * the party stands on below it, near the market and clear of everything else on the floor.
 */
export function rareStall(f: Floor, acts: Activity[]): { at: Cell; prop: Cell } | null {
  if (!f.tier) return null;
  const d = distances(f, f.start);
  const taken = new Set<number>([f.start.y * f.w + f.start.x, ...f.npcs.map(n => n.at.y * f.w + n.at.x), ...f.stops.map(s => s.at.y * f.w + s.at.x),
    ...acts.flatMap(a => [a.at.y * f.w + a.at.x, a.prop.y * f.w + a.prop.x]), ...(f.spots ?? []).map(s => s.at.y * f.w + s.at.x)]);
  const near = f.spots?.find(s => s.kind === 'market')?.at ?? f.start;
  const open = (x: number, y: number) => { const t = f.tiles[y * f.w + x]; return t === T.Floor || t === T.Road || t === T.Flower; };
  for (let rad = 1; rad <= 7; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
    const at = { x: near.x + dx, y: near.y + dy }, prop = { x: at.x, y: at.y - 1 };
    if (at.x < 1 || prop.y < 1 || at.x >= f.w - 1 || at.y >= f.h - 1) continue;
    if (!passable(f, at.x, at.y) || d[at.y * f.w + at.x] < 3 || taken.has(at.y * f.w + at.x) || taken.has(prop.y * f.w + prop.x) || !open(prop.x, prop.y) || !open(at.x, at.y)) continue;
    return { at, prop };
  }
  return null;
}
