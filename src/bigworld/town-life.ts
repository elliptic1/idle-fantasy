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
import { distances, hashId, passable, SOLID, T, type Cell, type Floor, type InteriorPlan } from './interior';
import { cleanKeepRec } from './castle-life';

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
  /** Town venues (town-venues.ts): the buildings, features and people the leader has been to (bitmasks of 30 bits a
   *  number over floor.buildings / features / npcs; forgotten when the layout changes: explore.ts resetLayout);
   *  kind of place -> the day it last gave something; the day and count of paid venue perks here; the small stories. */
  vb?: number[]; vf?: number[]; vn?: number[]; vk?: Record<string, number>; vd?: number; vc?: number; st?: TownStory;
  /** Castle life (castle-life.ts): steps done of each of the castle's mysteries (each pays once, when its last step is done);
   *  features whose first look is done (30 bits a word). */
  my?: number[]; fw?: number[]; ra?: number[];
}
/** A town's small stories (town-venues.ts). Every field is optional: a town starts with none of them begun. */
export interface TownStory {
  /** The sealed place: 1 seen shut, 2 the key in hand, 3 opened. */
  c?: number;
  /** The grave everyone avoids: 1 seen, 2 flowers laid; `fl`: carrying flowers for it. */
  g?: number; fl?: 1;
  /** The thing in the sewer: 1 seen, 2 and 3 fed, 4 a friend; the day it was last fed; `cr`: carrying a crust for it. */
  s?: number; sd?: number; cr?: 1;
  /** The errand between two shops: 1 asked, 2 picked up, 3 done; the day of its last step. */
  w?: number; wd?: number;
  /** The guild's bounty: monsters slain (+1) when it was taken; the day one was last paid. */
  b?: number; bd?: number;
  /** Box seven at the bank is open. */
  v?: 1;
  /** The hooded stranger: times met, and the day of the last. */
  h?: number; hd?: number;
  /** Once-ever sights, by kind of feature (the telescope, the ruin...). */
  o?: Record<string, 1>;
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
  // Town venues: lists of whole numbers, a kind -> day table, counters, and the stories (numbers only).
  const bits = (v: unknown) => Array.isArray(v) && v.length <= 64 && v.every(n => Number.isInteger(n) && n >= 0 && n < 2 ** 30);
  for (const k of ['vb', 'vf', 'vn'] as const) if (r[k] !== undefined && !bits(r[k])) delete r[k];
  for (const k of ['vd', 'vc'] as const) if (r[k] !== undefined && (!Number.isInteger(r[k]) || r[k]! < 0)) delete r[k];
  const table = (v: unknown): v is Record<string, number> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (r.vk !== undefined) { if (!table(r.vk)) delete r.vk; else for (const k of Object.keys(r.vk)) if (num(r.vk[k]) === undefined) delete r.vk[k]; }
  if (r.st !== undefined) {
    if (!table(r.st)) delete r.st;
    else {
      const st = r.st as Record<string, unknown>;
      for (const k of Object.keys(st)) {
        if (k === 'o') { if (!table(st.o)) delete st.o; }
        else if (num(st[k]) === undefined || (st[k] as number) < 0) delete st[k];
      }
    }
  }
  cleanKeepRec(r);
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

/** Is there room left in today's town budget? (Asking takes nothing.) */
export const dailyLeft = (w: { townDay?: TownDay }, day: number) => !w.townDay || w.townDay.d !== day || !Number.isFinite(w.townDay.n) || w.townDay.n < DAILY_TOWN_REWARDS;

// ---- activities -----------------------------------------------------------------------------------

export type ActivityKind = 'wish' | 'wrestle' | 'fortune' | 'fish' | 'dummy'
  // At the new venues (Todd 2026-12-25): darts and dice in the tavern, a song with the band, the bakery's
  // tasting, a friendly duel at the guild, the alchemist's potion.
  | 'darts' | 'dice' | 'song' | 'taste' | 'duel' | 'potion';
export interface Activity {
  kind: ActivityKind;
  /** Where the leader stands (passable, reachable), and the prop's cell (drawn: table, tent, dummy, water). */
  at: Cell; prop: Cell;
  /** Name for the action bar ("Arm-wrestling at the Tankard"). */
  name: string;
  /** Seconds it takes to play out (5-15). */
  dur: number;
}
export const ACTIVITY_DUR: Record<ActivityKind, number> = { wish: 6, wrestle: 11, fortune: 9, fish: 13, dummy: 8, darts: 9, dice: 8, song: 10, taste: 8, duel: 11, potion: 8 };
export const ACTIVITY_NAME: Record<ActivityKind, string> = {
  wish: 'A wish at the well', wrestle: 'Arm-wrestling', fortune: 'The fortune teller', fish: 'Fishing off the pier', dummy: 'The training dummy',
  darts: 'A game of darts', dice: 'A throw of the dice', song: 'A song', taste: 'The bake-off tasting', duel: 'A friendly duel', potion: 'The potion test',
};
/** How many shows a town has, by size. */
export const ACTIVITY_COUNT = { hamlet: 2, town: 4, city: 5 } as const;

/**
 * The activities a town offers: 2 in a hamlet, 4 in a town, 5 in a city, picked by seed from the ones its
 * layout has room for (ports always fish; a tavern has darts or dice, a guild its duelling floor...). Each
 * stands on a reachable open cell, never on an NPC, a stop or the gate, with its prop beside it.
 */
export function townActivities(f: Floor, plan: Pick<InteriorPlan, 'seed' | 'id' | 'theme'>): Activity[] {
  if (!f.tier) return [];
  const r = rngOf(ihash(plan.seed ^ 0xac7, hashId(plan.id), 11));
  const d = distances(f, f.start);
  const taken = new Set<number>([f.start.y * f.w + f.start.x, ...f.npcs.map(n => n.at.y * f.w + n.at.x), ...f.stops.map(s => s.at.y * f.w + s.at.x)]);
  const tile = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  const ok = (c: Cell) => c.x > 0 && c.y > 0 && c.x < f.w - 1 && c.y < f.h - 1 && passable(f, c.x, c.y) && d[c.y * f.w + c.x] > 2 && !taken.has(c.y * f.w + c.x)
    && tile(c.x, c.y) !== T.Up && tile(c.x, c.y) !== T.Door && tile(c.x, c.y) !== T.Stairs && tile(c.x, c.y) !== T.Down;
  const openProp = (c: Cell) => { const t = tile(c.x, c.y); return t === T.Floor || t === T.Flower || t === T.Road || t === T.Cobble || t === T.Path; };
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
    // The venue games' names must fit the action bar's second line on a phone: the place is named only when it fits.
    const venueGame = kind === 'darts' || kind === 'dice' || kind === 'song' || kind === 'taste' || kind === 'duel' || kind === 'potion';
    out.push({ kind, at: got.at, prop: got.prop, name: venueGame && (ACTIVITY_NAME[kind] + where).length > 27 ? ACTIVITY_NAME[kind] : `${ACTIVITY_NAME[kind]}${where}`, dur: ACTIVITY_DUR[kind] });
  };
  const cands: ActivityKind[] = [];
  const well = spot('well') ?? spot('fountain');
  if (well) cands.push('wish');
  cands.push('wrestle', 'fortune', 'dummy');
  // The new venues bring their own games.
  const bld = (...kinds: string[]) => f.buildings?.find(b => b.enter && !b.locked && kinds.includes(b.kind as string));
  const feat = (...kinds: string[]) => f.features?.find(x => kinds.includes(x.kind));
  const tavern = bld('tavern'), bakery = bld('bakery'), guild = bld('guild'), alch = bld('alchemist'), band = feat('bandstand', 'stage'), theatre = bld('theatre');
  const venue: ActivityKind[] = [];
  if (tavern) venue.push(r() % 2 ? 'darts' : 'dice');
  if (band || theatre) venue.push('song');
  if (bakery) venue.push('taste');
  if (guild) venue.push('duel');
  if (alch) venue.push('potion');
  // Shuffle (seeded): the venue games go first (a town with a tavern has its darts), then ports put the pier before all.
  const shuffle = (a: ActivityKind[]) => { for (let i = a.length - 1; i > 0; i--) { const j = r() % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } };
  shuffle(cands); shuffle(venue);
  const pier = plan.theme === 'port' ? spot('docks') : undefined;
  if (pier) cands.unshift('fish');
  const want = ACTIVITY_COUNT[f.tier];
  const market = spot('market')?.at ?? f.start;
  /** Indoors: a free plank cell with a free plank cell beside it for the prop, clear of the door. Else out by the door. */
  const indoors = (b: NonNullable<Floor['buildings']>[number]): { at: Cell; prop: Cell } | null => {
    const plank = (c: Cell) => tile(c.x, c.y) === T.Plank && !taken.has(c.y * f.w + c.x) && passable(f, c.x, c.y);
    for (let y = b.y + b.h - 2; y > b.y; y--) for (let x = b.x + 1; x < b.x + b.w - 1; x++) {
      const c = { x, y };
      if (!plank(c) || !ok(c) || (Math.abs(x - b.door.x) + Math.abs(y - b.door.y)) <= 1) continue;
      const p = [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y - 1 }].find(q => plank(q) && Math.abs(q.x - b.door.x) + Math.abs(q.y - b.door.y) > 1);
      if (p) return { at: c, prop: p };
    }
    return place({ x: b.door.x, y: b.door.y + 2 }, c => openProp({ x: c.x + 1, y: c.y }) ? { x: c.x + 1, y: c.y } : null);
  };
  const tryPlace = (kind: ActivityKind) => {
    if ((kind === 'darts' || kind === 'dice') && tavern) add(kind, indoors(tavern), tavern.name ? ` at ${tavern.name}` : ' in the tavern');
    else if (kind === 'taste' && bakery) add(kind, indoors(bakery), '');
    else if (kind === 'duel' && guild) add(kind, indoors(guild), ' at the guild');
    else if (kind === 'potion' && alch) add(kind, indoors(alch), '');
    else if (kind === 'song') {
      const near = band ? band.stand ?? band.at : theatre ? { x: theatre.door.x, y: theatre.door.y + 2 } : market;
      add(kind, theatre && !band ? indoors(theatre) : place(near, c => [{ x: c.x + 1, y: c.y }, { x: c.x - 1, y: c.y }, { x: c.x, y: c.y - 1 }].find(q => openProp(q) && !taken.has(q.y * f.w + q.x)) ?? null), band ? ` at the ${band.kind}` : '');
    } else if (kind === 'wish' && well) {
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
  };
  // The pier and one open-air show always have their place (a town with no venues is as it was); then the venue
  // games (a town with a tavern has its darts); then the other open-air shows while there is room.
  const openAir = () => out.some(a => a.kind !== 'fish' && !venue.includes(a.kind));
  for (const kind of cands) { if (out.length < want && (kind === 'fish' || !venue.length || !openAir())) tryPlace(kind); }
  for (const kind of venue) if (out.length < want) tryPlace(kind);
  for (const kind of cands) if (out.length < want && !out.some(a => a.kind === kind)) tryPlace(kind);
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
const DARTS_WIN = ['Thunk. Thunk. THUNK. Three in the middle! The regulars buy the next round.', 'Bullseye! The barkeep pretends it was the wind.', 'A perfect throw. Someone’s granddad nods, slowly. High praise.'];
const DARTS_LOSE = ['One in the board, one in the beam, one in the barkeep’s hat.', 'The dart lands in the stew. “Adds iron,” says the barkeep.', 'So close! To the door. Which is not the board.'];
const DICE_WIN = ['Double sixes! The table groans. The coins slide your way.', 'A lucky roll! The dice were the barkeep’s. He checks them. Twice.', 'Seven! Again seven! Somebody mutters about wizards.'];
const DICE_LOSE = ['Snake eyes. The table cheers. Not for you.', 'The dice roll off the table and under a large, sleeping dog. House wins.', 'A two and a one. The old-timers call that “the hero’s breakfast”.'];
const SONGS = ['The crowd joins in on the chorus. Nobody knows the words. Everybody sings.', 'A ballad of the road, slightly out of tune, hugely applauded.', 'Verse nine. People are crying. Verse ten may be why.', 'The band keeps up, mostly. The triangle player has a moment.'];
const TASTES = ['The verdict: “The second pie. Definitely. May we also keep the others?”', 'Three pies, three clean plates. The baker beams. The judges waddle.', 'A hush. A chew. A nod. The blue ribbon goes to the plum.', 'The crust shatters just so. Somebody says “oh” very quietly.'];
const DUEL_WIN = ['Parry, parry, flick! The guild blade spins away. Polite applause.', 'A clean touch! “Again tomorrow,” says the duellist, rubbing a shoulder.', 'Disarmed in four moves. The guildmaster writes something down.'];
const DUEL_LOSE = ['A tap on the ribs. “Dead,” says the duellist, kindly.', 'Feint, lunge, and you are sitting down. The floor is very well swept.', 'So close! The duellist has done this every day for thirty years, mind.'];
const POTION_GOOD = ['It tastes of mint and lightning. You can count the leaves on a far tree.', 'Your hair turns blue. It suits you. The feeling of knowing things lasts longer.', 'A warm glow, toes to ears. “That’s the good batch,” says the alchemist, surprised.'];
const POTION_BAD = ['You hiccup a small cloud. It rains on the cat.', 'Everything smells purple for a while. Otherwise: nothing.', 'Your voice goes squeaky. The alchemist writes “squeaky” and underlines it.'];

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
    case 'darts': {
      // Three darts; steadier hands as the party grows (50 % to 80 %).
      const win = roll < Math.min(80, 50 + Math.floor(level / 4));
      return { win, gold: win ? 0.3 : 0.05, xpMin: win ? 2 : 1, item: false, line: pick(win ? DARTS_WIN : DARTS_LOSE, h >>> 9) };
    }
    case 'dice': {
      // Pure luck.
      const win = roll < 45;
      return { win, gold: win ? 0.4 : 0, xpMin: 1, item: false, line: pick(win ? DICE_WIN : DICE_LOSE, h >>> 9) };
    }
    case 'song': {
      const tips = roll < 40;
      return { win: true, gold: tips ? 0.15 : 0, xpMin: 2, item: false, line: pick(SONGS, h >>> 7) + (tips ? ' A hat goes round.' : '') };
    }
    case 'taste':
      return { win: true, gold: 0, xpMin: 2, item: false, line: pick(TASTES, h >>> 6) };
    case 'duel': {
      const win = roll < Math.min(85, 50 + Math.floor(level / 3));
      return { win, gold: win ? 0.45 : 0.1, xpMin: win ? 3 : 1, item: false, line: pick(win ? DUEL_WIN : DUEL_LOSE, h >>> 9) };
    }
    case 'potion': {
      const good = roll < 70, lucky = roll < 6;
      return { win: good, gold: 0, xpMin: good ? 3 : 1, item: lucky, line: pick(good ? POTION_GOOD : POTION_BAD, h >>> 8) + (lucky ? ' (And a spare flask for the road.)' : '') };
    }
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
/** The same after a night at the inn, the end of a long stay (town-tour.ts). */
export const NIGHT_REST_MINUTES = 60;
export const restMult = (until: number | undefined, now: number) => typeof until === 'number' && until > now ? 1 + REST_BONUS : 1;

// ---- townsfolk -------------------------------------------------------------------------------------------

export type FolkKind = 'kid' | 'dog' | 'cat' | 'chicken' | 'stroller' | 'crier'
  // More of them in a bigger town, with routines (Todd 2026-12-25): a watchman on patrol, the baker's boy on his
  // round, pilgrims walking to the church in a line, a street musician, pigeons, a goose; and the hooded stranger
  // (town-venues.ts), who only stands and waits.
  | 'watchman' | 'runner' | 'pilgrim' | 'musician' | 'pigeon' | 'goose' | 'stranger';
export interface Folk {
  kind: FolkKind;
  x: number; y: number; cell: Cell; path: Cell[];
  /** Seconds to idle before the next walk; pace in tiles per second; facing (-1 / 1); colour index; rng state. */
  wait: number; pace: number; dir: number; hue: number; r: number;
  /** Daily routine: the places this one goes between (stroller, watchman, runner, pilgrim), or where it stays near (crier, chicken). */
  home: Cell; haunts: Cell[]; k: number;
  /** A little emote over the head, and its timer. */
  emote: string | null; emoteT: number;
  /** The far place being walked to, a leg at a time. Who this one walks behind (a pilgrim: index in the list). */
  goal?: Cell; follow?: number;
  /** Reactions to the party: seconds before the next one; a dog tagging along (seconds left); a pigeon in the air (seconds left, from where). */
  cool?: number; pal?: number; fly?: number; from?: Cell;
}

const step32 = (s: number) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0; };
const next = (f: Folk) => (f.r = step32(f.r || 1)) / 4294967296;
const PACE: Record<FolkKind, number> = { kid: 2.6, dog: 3, cat: 1.6, chicken: 1.2, stroller: 1.6, crier: 0, watchman: 1.3, runner: 3.1, pilgrim: 1.1, musician: 0, pigeon: 1, goose: 1.4, stranger: 0 };
/** How long a scattered pigeon is in the air (s). */
export const PIGEON_FLIGHT = 0.9;

/**
 * Who is out and about at this hour (0-23): kids and chickens by day, cats at night, strollers going
 * to market in the morning and the inn in the evening, the crier in the square from 7 to 20. A bigger town has
 * more of everyone, and people with rounds: the watch (two of them after dark), the baker's boy in the morning,
 * pilgrims by day, a musician from late morning, pigeons round the square, a goose where there is water.
 */
export function spawnFolk(f: Floor, plan: Pick<InteriorPlan, 'seed' | 'id'>, hour: number): Folk[] {
  if (!f.tier) return [];
  const r = rngOf(ihash(plan.seed ^ 0xf01c, hashId(plan.id), 17));
  const d = distances(f, f.start);
  const roads: Cell[] = [], grass: Cell[] = [];
  const paved = (t: number) => t === T.Road || t === T.Cobble || t === T.Path;
  for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
    const i = y * f.w + x, t = f.tiles[i];
    if (d[i] < 3 || !passable(f, x, y)) continue;
    if (paved(t)) roads.push({ x, y }); else if (t === T.Floor || t === T.Flower) grass.push({ x, y });
  }
  if (!roads.length) return [];
  const spot = (k: string) => f.spots?.find(s => s.kind === k)?.at;
  const feat = (...kinds: string[]) => { const x = f.features?.find(o => kinds.includes(o.kind)); return x ? x.stand ?? x.at : undefined; };
  const front = (kind: string) => { const b = f.buildings?.find(o => (o.kind as string) === kind); return b ? { x: b.door.x, y: b.door.y + 1 } : undefined; };
  const inn = f.stops.find(s => s.kind === 'inn')?.at, market = spot('market') ?? roads[0], church = f.stops.find(s => s.kind === 'church')?.at;
  const day = hour >= 7 && hour < 20, night = hour >= 21 || hour < 5;
  const size = f.tier === 'hamlet' ? 1 : f.tier === 'town' ? 2 : 3;
  // The old, small maps keep their numbers; the bigger ones (town-gen.ts, 2026-12-25) fill up.
  const more = Math.min(3, Math.floor(f.w * f.h / 1200));
  const bakery = front('bakery'), water = feat('pond') ?? spot('bridge') ?? spot('pond');
  const plan_: [FolkKind, number][] = [
    ['kid', day ? size + 1 + more : 0], ['dog', 1 + (more >= 1 ? 1 : 0)], ['cat', night ? size + 1 + more : 1 + (more >= 2 ? 1 : 0)],
    ['chicken', day ? (f.tier === 'city' ? 1 : 2) : 0], ['stroller', night ? 1 + (more >= 2 ? 1 : 0) : size + 1 + 2 * more], ['crier', day ? 1 : 0],
    ['watchman', size >= 2 ? (night ? 2 : 1) : night ? 1 : 0], ['runner', hour >= 5 && hour < 16 && (bakery || size >= 2) ? 1 : 0],
    ['pilgrim', day && church && size >= 2 ? size : 0], ['musician', hour >= 10 && hour < 23 && size >= 2 ? 1 : 0],
    ['pigeon', day ? 2 + size : 0], ['goose', day && water ? 1 : 0],
  ];
  // Far road cells for the watch's round: the farthest from the gate, and the farthest to either side.
  const far = (score: (c: Cell) => number) => roads.reduce((a, b) => score(b) > score(a) ? b : a);
  const doors = (f.buildings ?? []).filter(b => b.enter && !b.locked).map(b => nearestOf(f, { x: b.door.x, y: b.door.y + 1 }, roads));
  const out: Folk[] = [];
  let lead = -1;
  for (const [kind, n] of plan_) for (let k = 0; k < n; k++) {
    const pool = kind === 'chicken' || kind === 'cat' || kind === 'goose' ? (grass.length ? grass : roads) : roads;
    let home = pool[r() % pool.length];
    if (kind === 'crier') home = nearestOf(f, market, roads);
    if (kind === 'chicken') { const farm = spot('farm'); if (farm) home = nearestOf(f, farm, pool); }
    // Routines: morning to market, evening to the inn, Sundays (seeded) by the church.
    let haunts = kind === 'stroller' ? [home, hour < 12 ? market : hour < 18 ? (church ?? market) : (inn ?? market)].map(c => nearestOf(f, c, roads)) : [home];
    // In a bigger town a stroller also calls at a shop door or two on the way.
    if (kind === 'stroller' && more && doors.length) haunts.splice(1, 0, doors[r() % doors.length], ...(more > 1 ? [doors[r() % doors.length]] : []));
    if (kind === 'watchman') {
      home = nearestOf(f, k ? market : f.start, roads);
      const round = [home, nearestOf(f, market, roads), far(c => d[c.y * f.w + c.x]), far(c => c.x - Math.abs(c.y - f.h / 2)), far(c => -c.x - Math.abs(c.y - f.h / 2))];
      haunts = k ? round.reverse() : round;
    } else if (kind === 'runner') {
      home = nearestOf(f, bakery ?? market, roads);
      haunts = [home, ...[0, 1, 2].map(() => doors.length ? doors[r() % doors.length] : roads[r() % roads.length])];
    } else if (kind === 'pilgrim') {
      if (k === 0) { home = nearestOf(f, { x: f.start.x, y: f.start.y - 3 }, roads); haunts = [home, nearestOf(f, church ?? market, roads), nearestOf(f, feat('shrine', 'statue', 'grave') ?? market, roads)]; lead = out.length; }
      else { home = out[lead].home; haunts = [home]; }
    } else if (kind === 'musician') home = nearestOf(f, feat('bandstand', 'stage') ?? front('tavern') ?? market, roads.filter(c => !f.stops.some(s => s.at.x === c.x && s.at.y === c.y)));
    else if (kind === 'pigeon') home = nearestOf(f, k % 2 ? feat('statue') ?? market : market, roads);
    else if (kind === 'goose' && water) home = nearestOf(f, water, pool);
    out.push({ kind, x: home.x, y: home.y, cell: { ...home }, path: [], wait: (r() % 40) / 10, pace: PACE[kind],
      dir: r() % 2 ? 1 : -1, hue: r() % 6, r: r() | 1, home, haunts, k: 0, emote: null, emoteT: 0, ...(kind === 'pilgrim' && k > 0 ? { follow: lead } : {}) });
  }
  return out;
}
/** The hooded stranger, standing where town-venues.ts put him today. */
export function strangerFolk(at: Cell): Folk {
  return { kind: 'stranger', x: at.x, y: at.y, cell: { ...at }, path: [], wait: 0, pace: 0, dir: 1, hue: 0, r: 1, home: at, haunts: [at], k: 0, emote: null, emoteT: 0 };
}
function nearestOf(f: Floor, c: Cell, list: Cell[]): Cell {
  let best = list[0], bd = Infinity;
  for (const q of list) { const dd = Math.abs(q.x - c.x) + Math.abs(q.y - c.y); if (dd < bd) { bd = dd; best = q; } }
  return best ?? c;
}

const EMOTES: Record<FolkKind, string[]> = {
  kid: ['!', '♪', '?'], dog: ['♥', '!'], cat: ['…', '♥'], chicken: ['?', '!'], stroller: ['♪', '…', '?'], crier: ['!'],
  watchman: ['…', '?'], runner: ['!', '♪'], pilgrim: ['…', '♪'], musician: ['♪'], pigeon: ['?'], goose: ['!'], stranger: ['…'],
};
/** Folk who walk a round (far places, a leg at a time) rather than wander. */
const ROUNDS = new Set<FolkKind>(['stroller', 'watchman', 'runner', 'pilgrim']);

/**
 * Move everyone along: wander a few tiles (kids dart, chickens peck about home), strollers, the watch, the baker's
 * boy and the pilgrims walk their rounds. Never blocks anyone. `party`: where the heroes are; the folk react when
 * one comes close (pigeons scatter, a dog tags along, a kid stares, a cat slinks off, the watchman nods: warmer
 * with reputation, `mood` 0-4).
 */
export function stepFolk(f: Floor, folk: Folk[], dt: number, party?: readonly { x: number; y: number }[], mood = 0) {
  for (const p of folk) {
    if (p.emoteT > 0 && (p.emoteT -= dt) <= 0) p.emote = null;
    if (p.cool !== undefined && p.cool > 0) p.cool -= dt;
    if (p.kind === 'crier' || p.kind === 'stranger') continue;
    if (p.kind === 'musician') {
      // Plays where he stands: a note every second or so.
      if ((p.wait -= dt) <= 0) { p.wait = 0.9 + next(p) * 0.8; p.emote = '♪'; p.emoteT = 0.7; }
      continue;
    }
    if (p.fly !== undefined && p.from) {
      // In the air: a straight hop to the landing cell.
      p.fly -= dt;
      const k = 1 - Math.max(0, p.fly) / PIGEON_FLIGHT;
      p.x = p.from.x + (p.cell.x - p.from.x) * k; p.y = p.from.y + (p.cell.y - p.from.y) * k;
      if (p.fly <= 0) { p.x = p.cell.x; p.y = p.cell.y; p.fly = undefined; p.from = undefined; p.wait = 0.6 + next(p); }
      continue;
    }
    if (party?.length && !(p.cool! > 0)) react(f, p, party, mood);
    if (p.fly !== undefined) continue;
    if (p.pal !== undefined && p.pal > 0) p.pal -= dt;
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
    p.wait = p.kind === 'kid' ? 0.5 + next(p) * 1.5 : p.kind === 'chicken' || p.kind === 'pigeon' ? 0.8 + next(p) * 2 : 1.5 + next(p) * 3;
    if (next(p) < 0.25) { p.emote = EMOTES[p.kind][Math.floor(next(p) * EMOTES[p.kind].length)]; p.emoteT = 1.6; }
    if (p.follow !== undefined) {
      // Behind the one in front: up to them, never onto them.
      const L = folk[p.follow];
      p.wait = 0.3 + next(p) * 0.4;
      if (!L || Math.abs(L.cell.x - p.cell.x) + Math.abs(L.cell.y - p.cell.y) <= 1 + (p.hue % 2)) continue;
      const path = walkTo(f, p.cell, L.cell, 8, true);
      path.pop();
      p.path = path;
      continue;
    }
    if (p.pal !== undefined && p.pal > 0 && party?.length) {
      // A dog that has taken to the party trots after the leader for a while.
      p.wait = 0.2;
      const h = party[0], path = walkTo(f, p.cell, { x: Math.round(h.x), y: Math.round(h.y) }, 6, true);
      path.pop();
      p.path = path;
      continue;
    }
    if (ROUNDS.has(p.kind) && p.haunts.length > 1) {
      if (!p.goal || (p.goal.x === p.cell.x && p.goal.y === p.cell.y)) { p.k = (p.k + 1) % p.haunts.length; p.goal = p.haunts[p.k]; }
      p.path = walkTo(f, p.cell, p.goal, 24, true);
      const last = p.path[p.path.length - 1];
      if (!p.path.length) p.goal = undefined;   // cannot get there: the next place on the round
      // At the end of the round's leg: a pause (the watch looks about, the pilgrims pray); else straight on.
      else if (last.x !== p.goal.x || last.y !== p.goal.y) p.wait = 0.05;
      else p.wait = p.kind === 'runner' ? 1 + next(p) : p.kind === 'pilgrim' ? 5 + next(p) * 3 : p.kind === 'watchman' ? 2 + next(p) * 2 : 3 + next(p) * 5;
      continue;
    }
    const rad = p.kind === 'chicken' || p.kind === 'pigeon' || p.kind === 'goose' ? 2 : p.kind === 'kid' ? 5 : 4, base = rad === 2 ? p.home : p.cell;
    const goal = { x: base.x + Math.round((next(p) * 2 - 1) * rad), y: base.y + Math.round((next(p) * 2 - 1) * rad) };
    p.path = walkTo(f, p.cell, goal, 40);
  }
}

/** A hero has come close: each kind does its own little thing, then leaves the party alone for a while. */
function react(f: Floor, p: Folk, party: readonly { x: number; y: number }[], mood: number) {
  let h = party[0], d = Infinity;
  for (const q of party) { const dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < d) { d = dd; h = q; } }
  const face = () => { if (Math.abs(h.x - p.x) > 0.2) p.dir = h.x > p.x ? 1 : -1; };
  const say = (e: string, t = 1.4) => { p.emote = e; p.emoteT = t; };
  const away = (n: number): Cell => {
    const dx = p.x - h.x, dy = p.y - h.y, m = Math.hypot(dx, dy) || 1;
    return { x: Math.round(p.x + dx / m * n + (next(p) * 2 - 1) * 1.5), y: Math.round(p.y + dy / m * n + (next(p) * 2 - 1) * 1.5) };
  };
  const open = (c: Cell) => c.x > 0 && c.y > 0 && c.x < f.w - 1 && c.y < f.h - 1 && !SOLID[f.tiles[c.y * f.w + c.x]] && f.tiles[c.y * f.w + c.x] !== T.Up && f.tiles[c.y * f.w + c.x] !== T.Door && f.tiles[c.y * f.w + c.x] !== T.Plank;
  switch (p.kind) {
    case 'pigeon': {
      if (d > 1.8) return;
      for (let a = 0; a < 6; a++) {
        const c = away(3 + a % 3);
        if (!open(c)) continue;
        p.from = { x: p.x, y: p.y }; p.cell = c; p.path = []; p.fly = PIGEON_FLIGHT; p.cool = 2.5;
        p.dir = c.x >= p.x ? 1 : -1;
        return;
      }
      p.cool = 1;
      return;
    }
    case 'cat': if (d > 1.6) return; p.path = walkTo(f, p.cell, away(4), 8); p.wait = 0; p.cool = 4; return;
    case 'dog': if (d > 2.5) return; face(); say('♥'); p.pal = 5 + next(p) * 4; p.path = []; p.wait = 0.4; p.cool = 22; return;
    case 'kid': if (d > 2) return; face(); say(mood >= 3 ? '♥' : '!', 1.2); p.path = []; p.wait = 1.2; p.cool = 9; return;
    case 'stroller': if (d > 1.6) return; face(); say(mood >= 3 ? '♥' : mood >= 1 ? '♪' : '…'); p.wait = Math.max(p.wait, 0.8); p.cool = 10; return;
    case 'watchman': if (d > 2.2) return; face(); say(mood >= 2 ? '♪' : '!', 1.2); p.path = []; p.wait = 1.1; p.cool = 14; return;
    case 'goose': if (d > 2.2) return; face(); say('!', 1); p.path = walkTo(f, p.cell, { x: Math.round(h.x), y: Math.round(h.y) }, 2); p.wait = 0; p.cool = 6; return;
    case 'pilgrim': if (d > 1.6) return; say('…'); p.cool = 12; return;
    case 'runner': if (d > 1.4) return; say('!', 0.9); p.cool = 7; return;
    default: return;
  }
}

/** A short path over open ground (NPCs ignored: folk slip past them), at most `max` steps; [] when unreachable. */
function walkTo(f: Floor, a: Cell, b: Cell, max: number, far = false): Cell[] {
  if (b.x < 1 || b.y < 1 || b.x >= f.w - 1 || b.y >= f.h - 1) return [];
  const bare = { ...f, npcs: [] };
  const open = (x: number, y: number) => x > 0 && y > 0 && x < f.w - 1 && y < f.h - 1 && passable(bare, x, y) && f.tiles[y * f.w + x] !== T.Up && f.tiles[y * f.w + x] !== T.Door;
  if (!open(b.x, b.y)) return [];
  const prev = new Int32Array(f.w * f.h).fill(-2), q = [a.y * f.w + a.x];
  prev[q[0]] = -1;
  const goal = b.y * f.w + b.x;
  // A wander looks a little way; someone on a round may cross the whole town.
  for (let k = 0, cap = far ? f.w * f.h : 900; k < q.length && k < cap; k++) {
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
    darts: 'Hear ye! Darts at the tavern! Mind the barkeep’s hat!',
    dice: 'Hear ye! Dice at the tavern! The house always wins! Sometimes!',
    song: 'Hear ye! The band plays today! Requests taken, and ignored!',
    taste: 'Hear ye! The bake-off needs judges! Bring your own spoon!',
    duel: 'Hear ye! Duels at the guild! Blunt swords, sharp words!',
    potion: 'Hear ye! The alchemist seeks volunteers! Side effects are a surprise!',
  }[a]);
  if (c.inn) news.push(`Hear ye! ${c.inn} has warm beds! Rest well, fight better!`);
  news.push(`Hear ye! Weather in ${c.region}: probably weather!`, 'Hear ye! Lost: one goat. Answers to "Goat". Reward offered!');
  return news;
}

// ---- castles: rooms and decor ---------------------------------------------------------------------------

export type RoomKind = 'throne' | 'chapel' | 'treasury' | 'hall' | 'armory' | 'library' | 'courtyard'
  // Big castles (castle-gen.ts).
  | 'gatehouse' | 'tower' | 'kitchen' | 'crypt' | 'dungeon' | 'barracks' | 'stables' | 'garden' | 'gallery' | 'solar' | 'secret'
  // Bigger castles (castle-plan.ts). The keep's wings:
  | 'bedchamber' | 'nursery' | 'war-room' | 'map-room' | 'music-room' | 'ballroom' | 'trophy-hall' | 'guest-rooms' | 'bathhouse' | 'laboratory' | 'scriptorium'
  | 'shrine' | 'guard-room' | 'servants-hall' | 'pantry' | 'storeroom'
  // towers with something in them, and the wall-walks:
  | 'wizard-tower' | 'observatory' | 'clock-tower' | 'bell-tower' | 'rampart'
  // the wards (courts and outbuildings):
  | 'hedge-maze' | 'cloister' | 'greenhouse' | 'aviary' | 'forge' | 'mews' | 'kennels' | 'well-room' | 'menagerie' | 'laundry'
  // the cellar level:
  | 'undercroft' | 'wine-cellar' | 'cistern' | 'vault' | 'tomb' | 'oubliette'
  // and rooms only one style has: stone, sand, ice, elven, dark, sea (two each).
  | 'round-table' | 'tiltyard' | 'sun-court' | 'spice-store' | 'ice-garden' | 'hot-spring' | 'moon-pool' | 'heart-tree' | 'summoning-circle' | 'ossuary' | 'smugglers-dock' | 'lighthouse';
export interface CastleRoom { kind: RoomKind; name: string; x: number; y: number; w: number; h: number;
  /** Behind a secret door (or, with `locked`, a locked one): not on the list of rooms to explore. */ hidden?: boolean; locked?: boolean;
  /** Which part of the castle it is in: the keep, the inner or outer ward, the gate row, a tower, the cellar level (down a stair), the wall-walks (up one). */
  area?: 'keep' | 'inner' | 'outer' | 'gate' | 'tower' | 'cellar' | 'rampart' }
export type DecorKind = 'banner' | 'torch' | 'rack' | 'food' | 'gold' | 'shelf' | 'dummy' | 'ring' | 'flowers' | 'chest' | 'bed'
  // Big castles (castle-gen.ts): coffins, the kitchen hearth, stalls with hay, portraits, a sleeping cot,
  // the spiral stair up a tower, and a crack in the stones where a secret door hides.
  | 'coffin' | 'hearth' | 'hay' | 'painting' | 'cot' | 'stair' | 'crack' | 'hedge'
  // Bigger castles (castle-plan.ts; drawn by castle-draw.ts). On the walls:
  | 'antlers' | 'chains' | 'cobweb' | 'hams' | 'merlon' | 'tapestry' | 'window' | 'clock-face' | 'lock'
  // furniture:
  | 'table' | 'bench' | 'chair' | 'rug' | 'desk' | 'pew' | 'candle' | 'brazier' | 'wardrobe' | 'royal-bed' | 'toys' | 'fireplace' | 'ledger' | 'maps' | 'scrolls' | 'flasks' | 'jars'
  | 'barrel' | 'crate' | 'sacks' | 'bottles' | 'bucket' | 'drum' | 'organ' | 'chandelier' | 'banner-stand' | 'stall' | 'cart' | 'stocks' | 'fence' | 'forge' | 'bellows' | 'trough'
  | 'planter' | 'perch' | 'beast' | 'dog' | 'linen' | 'steam' | 'skeleton' | 'bones' | 'skulls' | 'ballista' | 'lantern' | 'palm' | 'pine' | 'willow'
  // and the things to do (floor.features: the decor kind is the feature's kind).
  | 'telescope' | 'cauldron' | 'map-table' | 'harp' | 'mirror' | 'portrait' | 'armor-stand' | 'lever' | 'bookcase' | 'clock' | 'bell' | 'cage' | 'fountain' | 'statue' | 'sarcophagus'
  | 'cask' | 'loom' | 'anvil' | 'orrery' | 'globe' | 'chessboard' | 'throne-small' | 'cradle' | 'well' | 'trapdoor' | 'balcony' | 'pigeon-loft' | 'kennel' | 'falcon-perch' | 'trophy'
  | 'weapon-rack' | 'treasure-pile' | 'strongbox' | 'crystal' | 'summoning-circle' | 'ice-statue' | 'moon-pool' | 'sundial' | 'bath' | 'hot-spring' | 'heart-tree' | 'boat' | 'beacon'
  | 'quintain' | 'font' | 'pit' | 'spice-jars' | 'skull-shelf' | 'wash-tub' | 'spit' | 'round-table' | 'strange-plant';
export interface Decor { kind: DecorKind; at: Cell; hue?: number }

/**
 * Decor for a castle floor: everything castle-plan.ts furnished it with (banners and torches on the walls, each room's
 * furniture, the things to do), and what depends on the visit: the royal chest, the ring, the dummies, the seam of a
 * secret door not yet found and the lock on a locked one.
 */
export function castleDecor(f: Floor): Decor[] {
  const out: Decor[] = (f.keep?.decor ?? []).slice();
  const tile = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  for (const s of f.sparring ?? []) out.push({ kind: 'ring', at: s });
  for (const d of f.dummies ?? []) out.push({ kind: 'dummy', at: d });
  if (f.royal) out.push({ kind: 'chest', at: f.royal });
  for (const sc of f.keep?.secrets ?? []) {
    if (tile(sc.door.x, sc.door.y) === T.Wall) out.push({ kind: 'crack', at: sc.door });
    else if (tile(sc.door.x, sc.door.y) === T.Locked) out.push({ kind: 'lock', at: sc.door });
  }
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
