// What happens at a town's venues and features (Todd 2026-12-25: "more places to go, more things to do").
// Pure and seeded: given the floor, the stop and what the town remembers of the party (TownRec), decide
// the little scene that plays (a line or two in speech bubbles, an effect, a sound) and what comes of it
// (healing, the rest buff, a rumour of a real place, a few coins, a find, reputation), and the next step
// of the town's small stories:
//   - a sealed place (a crypt door, a cellar trapdoor...) whose key somebody in town keeps;
//   - the grave everyone avoids, which only wants flowers;
//   - the thing under the sewer grate, which likes crusts;
//   - an errand between two shops (the wizard's order from the alchemist...);
//   - the guild's bounty, paid for monsters slain out on the roads;
//   - box seven at the bank, whose key is buried in one of the town's secret stashes;
//   - a hooded stranger who stands somewhere else each day.
// The World (world.ts) plays the beats and pays the perk through its own helpers; nothing here touches
// the economy. Rewards are small and capped: one perk per kind of place per town per day, at most
// VENUE_PERKS_PER_DAY per town per day, all out of the daily town budget (town-life.ts takeDaily).
// Story payoffs happen once, ever, per town.
import { ihash } from './noise';
import { hashId, SOLID, T, type Cell, type Floor, type Stop } from './interior';
import type { TownRec, TownStory } from './town-life';
import * as L from './town-venue-lines';
import type { Sfx } from '../audio';

/** A feature stop with this `feature` index is the hooded stranger (he is not on the map: town-life.ts spawns him). */
export const STRANGER_STOP = -1;
/** Paid perks (coins, XP, a find, reputation, a rumour) one town gives in a day, over all its venues and features. */
export const VENUE_PERKS_PER_DAY = 4;
/** Monsters to slay for the guild's bounty; days before the same shop has another errand. */
export const BOUNTY_KILLS = 15, ERRAND_REST_DAYS = 3;

export type Fx = 'sparkle' | 'steam' | 'notes' | 'bubbles' | 'hearts' | 'coins' | 'ghost' | 'eyes' | 'stars' | 'dust' | 'leaves';
/** One speech bubble of a scene: who says it (the keeper, the leader, or the thing itself), for how long. */
export interface Beat { who: 'keeper' | 'lead' | 'thing'; text: string; t: number }
/** What a place gives. Gold is in chest shares (economy chestGold), XP in idle minutes. */
export interface Perk { heal?: boolean; rest?: boolean; rumour?: boolean; gold?: number; xpMin?: number; item?: boolean; rep?: number }
export interface VenueOut {
  beats: Beat[];
  fx?: Fx; sound?: Sfx;
  perk?: Perk;
  /** The perk's once-a-day name in this town (the kind of place); `ever`: a story payoff, once ever, outside the daily budgets. */
  key?: string; ever?: boolean;
  /** Story steps and once-ever sights to write down when the scene plays. */
  story?: Partial<TownStory>; once?: string;
  /** What the '{rumour}' beat says when there is no new place to tell of. */
  noRumour?: string;
  /** The action bar's second line. */
  note?: string;
  /** Where the keeper and the thing are (map cells), for the bubbles and the effect. */
  keeperAt?: Cell; thingAt?: Cell;
}
export interface VenueCtx {
  seed: number;
  /** The town's id and its name. */
  town: string; name: string;
  day: number; hour: number;
  /** Monsters slain in all (the guild's bounty counts from when it was taken). */
  kills: number;
  rec: TownRec;
  /** Today's town budget still has room (town-life.ts dailyLeft). */
  budget: boolean;
  /** Varies the line between visits on the same day. */
  salt?: number;
}

const pick = <V>(a: readonly V[], h: number) => a[(h >>> 0) % a.length];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k) => k in v ? String(v[k]) : m);
const shortName = (n: string) => n.replace(/^The /, '');
const say = (who: Beat['who'], text: string, t = 3.4): Beat => ({ who, text, t: Math.max(2.4, Math.min(4.6, t + Math.max(0, text.length - 70) * 0.02)) });
const RUMOUR_BEAT = '{rumour}';

// ---- what the town has, and who plays what in its stories ----------------------------------------------

type Holder = { npc?: number; kind?: Stop['kind']; building?: number; name: string };
export interface StoryCast {
  /** Building and feature kinds present. */
  has: Set<string>;
  sealed?: { feature: number; kind: string; holder: Holder };
  grave?: number; sewer?: number;
  errand?: { from: string; to: string; fromB: number; toB: number };
  /** Where the bounty is posted and where box seven is: a feature when the town has one, else the building. */
  bounty?: { feature?: number; building?: number };
  vault?: { feature?: number; building?: number };
}
const SEALED_KINDS = ['crypt-door', 'trapdoor', 'secret-door', 'well-rope', 'lighthouse-door'];
const ERRANDS: [string, string[]][] = [
  ['mage', ['alchemist', 'herbalist', 'magic', 'bakery']], ['tailor', ['jeweler', 'post', 'weapons']], ['bakery', ['tavern', 'guild', 'school']],
  ['guild', ['weapons', 'stable', 'alchemist']], ['bank', ['post', 'jeweler']], ['museum', ['jeweler', 'tailor', 'weapons']],
];
const KIND_WORD: Record<string, string> = {
  tavern: 'tavern', weapons: 'weapon shop', magic: 'magic shop', alchemist: 'alchemist', bakery: 'bakery', guild: 'guild', bank: 'bank', stable: 'stable',
  bathhouse: 'bathhouse', jeweler: 'jeweler', tailor: 'tailor', fortune: 'fortune teller', theatre: 'theatre', mage: 'wizard', museum: 'museum', post: 'post office',
  herbalist: 'herbalist', fishmonger: 'fishmonger', shipwright: 'shipwright', mill: 'mill', school: 'school',
  cartographer: 'mapmaker', hall: 'town hall', watch: 'watch house', butcher: 'butcher', carpenter: 'carpenter', curios: 'curio shop', warehouse: 'warehouse', manor: 'manor', crypt: 'crypt', lighthouse: 'lighthouse',
};
/** The plain word for a kind of building ("weapon shop"). */
export const kindWord = (k: string) => KIND_WORD[k] ?? k;

const casts = new WeakMap<Floor, Map<string, StoryCast>>();
/** Who plays what in this town's stories: a pure function of the floor, the world seed and the town's id. */
export function storyCast(f: Floor, seed: number, town: string): StoryCast {
  const key = `${seed}:${town}`;
  let m = casts.get(f);
  if (!m) casts.set(f, m = new Map());
  const got = m.get(key);
  if (got) return got;
  const h = ihash(seed ^ 0x57a9, hashId(town), 3);
  const blds = f.buildings ?? [], feats = f.features ?? [];
  const has = new Set<string>([...blds.map(b => b.kind as string), ...feats.map(x => x.kind)]);
  const venue = (k: string) => f.stops.find(s => s.kind === 'venue' && blds[s.building!]?.kind === k)?.building;
  const feat = (k: string) => { const i = feats.findIndex(x => x.kind === k); return i >= 0 && f.stops.some(s => s.kind === 'feature' && s.feature === i) ? i : undefined; };
  const cast: StoryCast = { has };
  const sk = SEALED_KINDS.find(k => feat(k) !== undefined);
  if (sk) {
    const holders: Holder[] = [];
    const digger = f.npcs.findIndex(n => (n.role as string) === 'gravedigger');
    if (digger >= 0 && f.stops.some(s => s.kind === 'talk' && s.npc === digger)) holders.push({ npc: digger, name: 'The gravedigger' });
    if (f.stops.some(s => s.kind === 'church')) holders.push({ kind: 'church', name: 'The priest' });
    const tav = venue('tavern');
    if (tav !== undefined) holders.push({ building: tav, name: 'The barkeep' });
    if (!holders.length && f.stops.some(s => s.kind === 'shop')) holders.push({ kind: 'shop', name: 'The shopkeeper' });
    if (holders.length) cast.sealed = { feature: feat(sk)!, kind: sk, holder: holders[h % holders.length] };
  }
  cast.grave = feat('grave');
  cast.sewer = feat('sewer');
  const pairs = ERRANDS.map(([from, tos]) => ({ from, fromB: venue(from), to: tos.filter(t => venue(t) !== undefined) })).filter(p => p.fromB !== undefined && p.to.length);
  if (pairs.length) {
    const p = pairs[(h >>> 5) % pairs.length], to = p.to[(h >>> 9) % p.to.length];
    cast.errand = { from: p.from, to, fromB: p.fromB!, toB: venue(to)! };
  }
  const bb = feat('bounty-board'), gb = venue('guild');
  if (bb !== undefined || gb !== undefined) cast.bounty = bb !== undefined ? { feature: bb } : { building: gb };
  const vf = feat('vault'), bk = venue('bank');
  if (vf !== undefined || bk !== undefined) cast.vault = vf !== undefined ? { feature: vf } : { building: bk };
  m.set(key, cast);
  return cast;
}
const isHolder = (stop: Stop, hd: Holder) => hd.npc !== undefined ? stop.kind === 'talk' && stop.npc === hd.npc
  : hd.building !== undefined ? stop.kind === 'venue' && stop.building === hd.building : stop.kind === hd.kind;
const isAt = (stop: Stop, w: { feature?: number; building?: number } | undefined) => !!w && (w.feature !== undefined ? stop.kind === 'feature' && stop.feature === w.feature : stop.kind === 'venue' && stop.building === w.building);
const bountyDone = (st: TownStory, kills: number) => st.b !== undefined && kills - (st.b - 1) >= BOUNTY_KILLS;
const errandOpen = (st: TownStory, day: number) => !st.w || (st.w >= 3 && day - (st.wd ?? 0) >= ERRAND_REST_DAYS);
/** Kinds of place where flowers (for the grave) and a crust (for the sewer) can be had. */
const FLOWERS = ['herbalist', 'stall', 'shrine'], CRUSTS = ['bakery', 'tavern', 'fishmonger', 'stall', 'mill'];
const stopKind = (f: Floor, s: Stop) => s.kind === 'venue' ? f.buildings?.[s.building!]?.kind as string | undefined : s.kind === 'feature' ? f.features?.[s.feature!]?.kind : s.kind;

/**
 * The stops a story is waiting on right now (the key's keeper once the sealed door has been seen, the door once
 * the key is in hand, the errand's other end...): the tour goes to these first.
 */
export function storyWants(f: Floor, ctx: Pick<VenueCtx, 'seed' | 'town' | 'day' | 'kills' | 'rec'>): (stop: Stop) => string | null {
  const cast = storyCast(f, ctx.seed, ctx.town), st = ctx.rec.st ?? {};
  // The answer names the need ("flowers": any of the places that have them will do), so the tour can take one stop for each.
  return stop => {
    const k = stopKind(f, stop);
    if (cast.sealed && st.c === 1 && isHolder(stop, cast.sealed.holder)) return 'key';
    if (cast.sealed && st.c === 2 && stop.kind === 'feature' && stop.feature === cast.sealed.feature) return 'sealed';
    if (cast.grave !== undefined && st.g === 1 && (st.fl ? stop.kind === 'feature' && stop.feature === cast.grave : !!k && FLOWERS.includes(k))) return st.fl ? 'grave' : 'flowers';
    if (cast.sewer !== undefined && (st.s ?? 0) >= 1 && (st.s ?? 0) < 4 && st.sd !== ctx.day && (st.cr ? stop.kind === 'feature' && stop.feature === cast.sewer : !!k && CRUSTS.includes(k))) return st.cr ? 'sewer' : 'crust';
    if (cast.errand && stop.kind === 'venue' && (st.w === 1 && stop.building === cast.errand.toB || st.w === 2 && stop.building === cast.errand.fromB)) return 'errand';
    if (bountyDone(st, ctx.kills) && isAt(stop, cast.bounty)) return 'bounty';
    if ((ctx.rec.s ?? 0) !== 0 && !st.v && isAt(stop, cast.vault)) return 'vault';
    return null;
  };
}

// ---- seen places (the tour shows new ones first) -------------------------------------------------------

const WORD = 30;
const getBit = (a: number[] | undefined, i: number) => i >= 0 && ((a?.[Math.floor(i / WORD)] ?? 0) & (1 << (i % WORD))) !== 0;
const setBit = (a: number[], i: number) => { const k = Math.floor(i / WORD); while (a.length <= k) a.push(0); a[k] |= 1 << (i % WORD); };
/** Which of the record's lists a stop is remembered in, and under what number (null: not remembered: the board, the daily find, the gate). */
export function stopRef(f: Floor, stop: Stop): { set: 'vb' | 'vf' | 'vn'; i: number } | null {
  if (stop.kind === 'venue' && stop.building !== undefined) return { set: 'vb', i: stop.building };
  if (stop.kind === 'feature') return stop.feature !== undefined && stop.feature >= 0 ? { set: 'vf', i: stop.feature } : null;
  if (stop.kind === 'talk') return stop.npc !== undefined && stop.npc >= 0 ? { set: 'vn', i: stop.npc } : null;
  if (stop.kind === 'exit' || stop.kind === 'hidden' || stop.kind === 'board' || stop.kind === 'activity' || stop.kind === 'rare') return null;
  // The inn, shop, forge, church and library: by the building the stop stands in, else by their keeper.
  const b = (f.buildings ?? []).findIndex(o => stop.at.x >= o.x && stop.at.x < o.x + o.w && stop.at.y >= o.y && stop.at.y < o.y + o.h);
  if (b >= 0) return { set: 'vb', i: b };
  return stop.npc !== undefined ? { set: 'vn', i: stop.npc } : null;
}
export function stopSeen(f: Floor, rec: Pick<TownRec, 'vb' | 'vf' | 'vn'>, stop: Stop) {
  const r = stopRef(f, stop);
  return !r || getBit(rec[r.set], r.i);
}
export function markSeen(f: Floor, rec: Pick<TownRec, 'vb' | 'vf' | 'vn'>, stop: Stop) {
  const r = stopRef(f, stop);
  if (r) setBit(rec[r.set] ??= [], r.i);
}

// ---- the perks ---------------------------------------------------------------------------------------------

interface Gift { perk: Perk; chance?: number; fx?: Fx; note?: string; sound?: Sfx; lead?: string; none?: string }
const VENUE_GIFT: Record<string, Gift> = {
  tavern: { perk: { rest: true }, fx: 'steam', note: 'Eternal stew: well rested', sound: 'heal' },
  weapons: { perk: { xpMin: 1 }, fx: 'sparkle', note: 'A tip on your stance', sound: 'clang' },
  magic: { perk: { xpMin: 1 }, fx: 'stars', note: 'A free cantrip', sound: 'chime' },
  alchemist: { perk: { heal: true, rest: true }, fx: 'bubbles', note: 'A tonic: well rested', sound: 'heal' },
  bakery: { perk: { heal: true }, fx: 'steam', note: 'A hot pie', sound: 'heal' },
  guild: { perk: { rumour: true }, fx: 'stars', lead: 'On the map table, a fresh pin.', none: 'The map table has no new pins today.', sound: 'region' },
  bank: { perk: { gold: 0.1 }, chance: 50, fx: 'coins', note: 'A forgotten account', sound: 'coin' },
  stable: { perk: { xpMin: 1 }, fx: 'hearts', note: 'The horses like you', sound: 'blip' },
  bathhouse: { perk: { heal: true, rest: true }, fx: 'steam', note: 'A long soak: well rested', sound: 'heal' },
  jeweler: { perk: { gold: 0.15 }, chance: 60, fx: 'sparkle', note: 'Sold a shiny pebble', sound: 'coin' },
  tailor: { perk: { rep: 1 }, chance: 40, fx: 'sparkle', note: 'Looking sharp', sound: 'upgrade' },
  fortune: { perk: { rumour: true }, chance: 60, fx: 'stars', lead: 'The cards turn. A road you haven’t walked.', none: 'The cards shrug. It happens.', sound: 'chime' },
  theatre: { perk: { xpMin: 1 }, fx: 'notes', note: 'You were a very good tree', sound: 'victory' },
  mage: { perk: { xpMin: 2 }, fx: 'stars', note: 'An arcane tip', sound: 'chime' },
  museum: { perk: { xpMin: 2 }, fx: 'dust', note: 'A tour of the curiosities', sound: 'blip' },
  post: { perk: { rumour: true }, chance: 50, fx: 'leaves', lead: 'A letter, misdelivered. You read it anyway.', none: 'No post today. The birds are on strike.', sound: 'region' },
  herbalist: { perk: { heal: true }, fx: 'leaves', note: 'A poultice of moonmint', sound: 'heal' },
  shipwright: { perk: { rumour: true }, chance: 40, fx: 'dust', lead: 'A sailor’s chart, pinned to the wall.', none: 'The charts are all of places you know.', sound: 'region' },
  mill: { perk: { gold: 0.1 }, chance: 60, fx: 'dust', note: 'An honest hour at the stone', sound: 'coin' },
  school: { perk: { xpMin: 1 }, fx: 'notes', note: 'You learned something too', sound: 'xp' },
  fishmonger: { perk: {}, fx: 'bubbles' },
  // The builder's further kinds: mostly a sight and a line; a few small things.
  cartographer: { perk: { rumour: true }, chance: 60, fx: 'stars', lead: 'A new sheet on the drawing table, the ink still wet.', none: 'Every sheet on the table is a place you know.', sound: 'region' },
  hall: { perk: { rep: 1 }, chance: 40, fx: 'sparkle', note: 'Signed the visitors’ book', sound: 'upgrade' },
  watch: { perk: { xpMin: 1 }, fx: 'dust', note: 'Drilled with the watch', sound: 'clang' },
  butcher: { perk: { heal: true }, fx: 'steam', note: 'A hot sausage', sound: 'heal' },
  carpenter: { perk: { xpMin: 1 }, chance: 60, fx: 'dust', note: 'A shield strap mended', sound: 'thunk' },
  curios: { perk: { gold: 0.12 }, chance: 50, fx: 'sparkle', note: 'Sold an odd find', sound: 'coin' },
  warehouse: { perk: { gold: 0.1 }, chance: 40, fx: 'dust', note: 'Shifted a few crates', sound: 'coin' },
  manor: { perk: { rep: 1 }, chance: 30, fx: 'sparkle', note: 'Signed an autograph', sound: 'upgrade' },
  crypt: { perk: {}, fx: 'ghost' }, lighthouse: { perk: {}, fx: 'stars' },
};
const FEATURE_GIFT: Record<string, Gift> = {
  statue: { perk: { xpMin: 1 }, chance: 50, fx: 'sparkle', note: 'Rubbed the boot for luck', sound: 'chime' },
  stall: { perk: { heal: true }, fx: 'steam', note: 'A snack from the stall', sound: 'coin' },
  shrine: { perk: { rest: true }, fx: 'sparkle', note: 'A blessing: well rested', sound: 'heal' },
  cart: { perk: { gold: 0.1 }, chance: 40, fx: 'dust', note: 'Helped the carter', sound: 'coin' },
  maypole: { perk: { rep: 1 }, chance: 30, fx: 'notes', note: 'A turn round the maypole', sound: 'xp' },
  bandstand: { perk: {}, fx: 'notes' }, stage: { perk: {}, fx: 'notes' },
  pond: { perk: {}, fx: 'bubbles' },
  bench: { perk: { heal: true }, fx: 'leaves', note: 'A moment’s rest' },
  beehive: { perk: { heal: true }, fx: 'leaves', note: 'A lick of honey', sound: 'heal' },
  cauldron: { perk: {}, fx: 'bubbles', sound: 'blip' },
  'crystal-ball': { perk: { rumour: true }, chance: 35, fx: 'stars', lead: 'The mist in the glass clears, for a moment.', none: 'The mist in the glass stays mist.', sound: 'chime' },
  trophy: { perk: { xpMin: 1 }, chance: 50, fx: 'dust', note: 'A lesson in what not to poke' },
  'dock-crane': { perk: { gold: 0.1 }, chance: 40, fx: 'dust', note: 'Lent a hand on the dock', sound: 'coin' },
  pigeons: { perk: {}, fx: 'leaves' }, anvil: { perk: { xpMin: 1 }, chance: 40, fx: 'sparkle', note: 'A turn at the bellows', sound: 'clang' },
  boat: { perk: {}, fx: 'bubbles' }, pool: { perk: { heal: true }, fx: 'steam', note: 'Feet in the warm water', sound: 'heal' }, scarecrow: { perk: {}, fx: 'leaves' },
  hull: { perk: {}, fx: 'dust' }, globe: { perk: { rumour: true }, chance: 30, fx: 'stars', lead: 'The globe stops under your finger.', none: 'The globe stops on the sea.', sound: 'chime' },
  millstone: { perk: {}, fx: 'dust' }, horse: { perk: {}, fx: 'hearts' }, 'gem-case': { perk: {}, fx: 'sparkle' }, cell: { perk: {} },
  'gallows-tree': { perk: {}, fx: 'leaves' }, ruin: { perk: {}, fx: 'dust' }, cage: { perk: {}, fx: 'hearts' }, signpost: { perk: {} }, notice: { perk: {} },
};
/** Once-ever sights: a view that tells of a place, a find under an old stone. */
const ONCE_GIFT: Record<string, Gift> = {
  telescope: { perk: { rumour: true }, fx: 'stars', sound: 'region' },
  'lighthouse-door': { perk: { rumour: true }, fx: 'stars', sound: 'region' },
  ruin: { perk: { gold: 0.4 }, fx: 'dust', note: 'An old purse under a stone', sound: 'chest' },
  'well-rope': { perk: { gold: 0.3 }, fx: 'coins', note: 'A bucket of wishes', sound: 'chest' },
  'secret-door': { perk: { gold: 0.3 }, fx: 'dust', note: 'A forgotten rainy-day jar', sound: 'chest' },
};
const paid = (p: Perk) => !!(p.gold || p.xpMin || p.item || p.rep || p.rumour);

/** Paid perks this town can still give today. */
export function perksLeft(rec: TownRec, day: number) { return rec.vd === day ? Math.max(0, VENUE_PERKS_PER_DAY - (rec.vc ?? 0)) : VENUE_PERKS_PER_DAY; }

/** A place's ordinary gift for today, if it has one left: once a day per kind per town, paid ones only while the budgets last. */
function giftOf(g: Gift | undefined, key: string, ctx: VenueCtx, h: number): Gift | null {
  if (!g || !Object.keys(g.perk).length) return null;
  if (ctx.rec.vk?.[key] === ctx.day) return null;
  if (g.chance !== undefined && h % 100 >= g.chance) return null;
  if (paid(g.perk)) {
    if (!ctx.budget || perksLeft(ctx.rec, ctx.day) <= 0) return null;
    if (g.perk.rumour && ctx.rec.vk?.rumour === ctx.day) return null;
    if (g.perk.rep && ctx.rec.vk?.rep === ctx.day) return null;   // the town notices once a day
  }
  return g;
}

/**
 * Write down what a scene did (the story's step, the once-ever sight, today's perk flags) and take a paid perk out
 * of the day's town budget (`take`: town-life.ts takeDaily). Returns the perk to pay, or null.
 */
export function settleVenue(rec: TownRec, out: VenueOut, day: number, take: () => boolean): Perk | null {
  if (out.story) {
    const st: Record<string, unknown> = { ...(rec.st ?? {}) };
    for (const [k, v] of Object.entries(out.story)) { if (v === undefined) delete st[k]; else st[k] = v; }
    rec.st = st as TownStory;
  }
  if (out.once) { const st = rec.st ??= {}; (st.o ??= {})[out.once] = 1; }
  let p = out.perk;
  if (!p || !Object.keys(p).length) return null;
  if (out.ever) return p;
  // The town notices the party once a day, whoever it was that noticed (a gift, an errand run, a bounty).
  if (p.rep && rec.vk?.rep === day) { p = { ...p }; delete p.rep; if (!Object.keys(p).length) return null; }
  if (out.key) (rec.vk ??= {})[out.key] = day;
  if (!paid(p)) return p;
  if (!take()) return p.heal || p.rest ? { heal: p.heal, rest: p.rest } : null;
  if (rec.vd !== day) { rec.vd = day; rec.vc = 0; }
  rec.vc = (rec.vc ?? 0) + 1;
  if (p.rumour) (rec.vk ??= {}).rumour = day;
  if (p.rep) (rec.vk ??= {}).rep = day;
  return p;
}

// ---- the scenes ------------------------------------------------------------------------------------------------

/** Add the gift's bits to a scene that ends on a keeper's or a place's line. */
function withGift(out: VenueOut, g: Gift | null, key: string, who: Beat['who']): VenueOut {
  if (!g) return out;
  out.perk = { ...g.perk }; out.key = key; out.fx = out.fx ?? g.fx; out.sound = g.sound ?? out.sound; out.note = g.note;
  if (g.perk.rumour) { if (g.lead) out.beats.push(say(who, g.lead, 2.6)); out.beats.push(say(who, RUMOUR_BEAT, 4)); out.noRumour = g.none ?? 'Nothing new today.'; out.note = undefined; }
  return out;
}

/**
 * What happens at this stop. Venues and features always get a scene; other stops (the church, a shop, a person)
 * only when a story has business there or the person has a trade with lines of their own: null means the World's
 * ordinary handling.
 */
export function visitStop(f: Floor, stop: Stop, ctx: VenueCtx): VenueOut | null {
  const cast = storyCast(f, ctx.seed, ctx.town), st = ctx.rec.st ?? {}, v = { town: shortName(ctx.name) };
  const h = ihash(ctx.seed ^ 0x7e9, hashId(ctx.town) + (stop.building ?? 0) * 131 + (stop.feature ?? 0) * 977 + (stop.npc ?? 0) * 31, ctx.day * 13 + (ctx.salt ?? 0));
  const keeper = stop.npc !== undefined ? f.npcs[stop.npc] : undefined;
  const base = (): VenueOut => ({ beats: [], keeperAt: keeper?.at });

  // The key's keeper, once the sealed place has been seen.
  if (cast.sealed && st.c === 1 && isHolder(stop, cast.sealed.holder)) {
    const o = base();
    o.beats.push(say('keeper', fill(pick(L.SEALED.key, h), { thing: L.SEALED_NAME[cast.sealed.kind] ?? 'door' }), 4));
    o.story = { c: 2 }; o.note = 'Got a rusty key'; o.sound = 'upgrade'; o.fx = 'sparkle';
    return o;
  }
  if (stop.kind === 'feature') return stop.feature! < 0 ? strangerScene(cast, ctx, h) : featureScene(f, stop, ctx, cast, h);
  if (stop.kind === 'venue') return venueScene(f, stop, ctx, cast, h);
  if (stop.kind === 'talk' && keeper) {
    const lines = L.ROLE_LINES[keeper.role as string];
    if ((keeper.role as string) === 'villager' || !lines) {
      // Now and then a villager knows something about the town's mysteries.
      const hint = h % 100 < 22 ? storyHint(cast, st, ctx, h) : null;
      return hint ? { ...base(), beats: [say('keeper', hint, 3.6)] } : null;
    }
    const o = base();
    o.beats.push(say('keeper', fill(pick(lines, h >>> 3), v)));
    const role = keeper.role as string;
    if (role === 'beggar') withGift(o, giftOf({ perk: { rep: 1 }, fx: 'hearts', note: 'A coin for the beggar', sound: 'coin' }, 'beggar', ctx, h), 'beggar', 'keeper');
    else if (role === 'bard') withGift(o, giftOf({ perk: { rest: true }, fx: 'notes', note: 'A song: well rested', sound: 'xp' }, 'bard', ctx, h), 'bard', 'keeper');
    else if (role === 'elder' || role === 'sailor' || role === 'pilgrim') withGift(o, giftOf({ perk: { rumour: true }, chance: 35, none: 'Ah. It’s gone. It’ll come back to me.', sound: 'region' }, role, ctx, h), role, 'keeper');
    else if (role === 'urchin' || role === 'mystery') { const hint = h % 100 < 50 ? storyHint(cast, st, ctx, h) : null; if (hint) o.beats.push(say('keeper', hint, 3.6)); }
    return o;
  }
  return null;
}

function venueScene(f: Floor, stop: Stop, ctx: VenueCtx, cast: StoryCast, h: number): VenueOut {
  const b = f.buildings?.[stop.building!], kind = (b?.kind as string | undefined) ?? 'house', st = ctx.rec.st ?? {};
  const keeper = stop.npc !== undefined ? f.npcs[stop.npc] : undefined;
  const v = { town: shortName(ctx.name) };
  const o: VenueOut = { beats: [], keeperAt: keeper?.at ?? stop.at };
  const er = cast.errand, tx = er ? L.ERRAND_TEXT[er.from] : undefined;
  const asker = !!er && stop.building === er.fromB, bounty = isAt(stop, cast.bounty), vault = isAt(stop, cast.vault);
  // Story business first, the step that pays before the one that asks: the errand brought back, the parcel
  // handed over, a bounty claimed, box seven opened; then a new errand, a new bounty.
  if (asker && st.w === 2) {
    o.beats.push(say('keeper', tx!.done, 4));
    if (ctx.budget && perksLeft(ctx.rec, ctx.day) > 0) { o.perk = { gold: 0.4, xpMin: 2, rep: 1 }; o.key = 'errand'; }
    o.story = { w: 3, wd: ctx.day }; o.note = 'Errand done!'; o.fx = 'coins'; o.sound = 'victory';
    return o;
  }
  if (er && stop.building === er.toB && st.w === 1) {
    o.beats.push(say('keeper', tx!.pickup, 4));
    o.story = { w: 2, wd: ctx.day }; o.note = `Picked up ${tx!.what}`; o.sound = 'loot'; o.fx = 'sparkle';
    return o;
  }
  if (bounty && bountyDone(st, ctx.kills)) return bountyScene(o, 'keeper', ctx, st, h);
  if (vault && !st.v && (ctx.rec.s ?? 0) !== 0) return vaultScene(o, 'keeper', ctx, st, h);
  if (asker && errandOpen(st, ctx.day)) {
    o.beats.push(say('keeper', fill(tx!.ask, { to: kindWord(er!.to) }), 4));
    o.story = { w: 1, wd: ctx.day }; o.note = `Errand: to the ${kindWord(er!.to)}`; o.sound = 'select';
    return o;
  }
  if (bounty && st.b === undefined && st.bd !== ctx.day) return bountyScene(o, 'keeper', ctx, st, h);
  // Otherwise the keeper's own line and the place's gift; a reminder of what is still owed, now and then.
  if (asker && st.w === 1 && h % 2) o.beats.push(say('keeper', fill(L.ERRAND_WAIT, { what: tx!.what, to: kindWord(er!.to) })));
  else if (asker && st.w === 3 && h % 4 === 0) o.beats.push(say('keeper', pick(L.ERRAND_THANKS, h >>> 4)));
  else if (bounty && st.b !== undefined && h % 2) return bountyScene(o, 'keeper', ctx, st, h);
  else if (vault && h % 3 === 0) return vaultScene(o, 'keeper', ctx, st, h);
  else o.beats.push(say('keeper', fill(pick(L.VENUE_LINES[kind] ?? L.VENUE_FALLBACK, h >>> 3), v)));
  withGift(o, giftOf(VENUE_GIFT[kind], kind, ctx, h >>> 7), kind, 'keeper');
  // Something for one of the stories, handed over with the rest: flowers for the grave, a crust for the sewer.
  if (cast.grave !== undefined && st.g === 1 && !st.fl && FLOWERS.includes(kind)) { o.beats.push(say('keeper', L.GRAVE.flowers, 3.6)); o.story = { ...o.story, fl: 1 }; }
  else if (cast.sewer !== undefined && (st.s ?? 0) >= 1 && (st.s ?? 0) < 4 && !st.cr && CRUSTS.includes(kind)) { o.beats.push(say('keeper', L.SEWER.crust, 3.2)); o.story = { ...o.story, cr: 1 }; }
  return o;
}

/** The bounty: taken, counted, claimed (one a day). */
function bountyScene(o: VenueOut, who: Beat['who'], ctx: VenueCtx, st: TownStory, h: number): VenueOut {
  const v = { town: shortName(ctx.name), n: BOUNTY_KILLS };
  if (st.b !== undefined) {
    if (bountyDone(st, ctx.kills)) {
      o.beats.push(say(who, fill(L.BOUNTY.claim, v), 4));
      if (ctx.budget && perksLeft(ctx.rec, ctx.day) > 0) { o.perk = { gold: 0.5, rep: 1 }; o.key = 'bounty'; }
      o.story = { b: undefined, bd: ctx.day }; o.note = 'Bounty paid!'; o.fx = 'coins'; o.sound = 'victory';
    } else o.beats.push(say(who, fill(pick(L.BOUNTY.wait, h), { left: Math.max(1, BOUNTY_KILLS - (ctx.kills - (st.b - 1))) })));
    return o;
  }
  if (st.bd === ctx.day) { o.beats.push(say(who, pick(L.BOUNTY.none, h))); return o; }
  o.beats.push(say(who, fill(L.BOUNTY.take, v), 4.2));
  o.story = { b: Math.max(0, Math.floor(ctx.kills)) + 1 }; o.note = `Bounty: slay ${BOUNTY_KILLS} monsters`; o.sound = 'select';
  return o;
}

/** Box seven: a hint until a secret stash has turned up its key, then it opens (once). */
function vaultScene(o: VenueOut, who: Beat['who'], ctx: VenueCtx, st: TownStory, h: number): VenueOut {
  if (st.v) { o.beats.push(say(who, pick(L.VAULT.after, h))); return o; }
  if ((ctx.rec.s ?? 0) !== 0) {
    o.beats.push(say(who, L.VAULT.open, 4.4));
    o.perk = { gold: 0.5 }; o.ever = true; o.story = { v: 1 }; o.note = 'Box seven opens!'; o.fx = 'coins'; o.sound = 'chest';
    return o;
  }
  o.beats.push(say(who, fill(L.VAULT.hint, { town: shortName(ctx.name) }), 4));
  return o;
}

function featureScene(f: Floor, stop: Stop, ctx: VenueCtx, cast: StoryCast, h: number): VenueOut {
  const ft = f.features![stop.feature!], kind = ft?.kind ?? 'thing', st = ctx.rec.st ?? {};
  const tender = ft?.npc !== undefined ? f.npcs[ft.npc] : stop.npc !== undefined ? f.npcs[stop.npc] : undefined;
  const who: Beat['who'] = tender ? 'keeper' : 'thing';
  const v = { town: shortName(ctx.name), hero: pick(L.STATUE_HEROES, ihash(ctx.seed, hashId(ctx.town), stop.feature!)), holder: cast.sealed?.holder.name ?? 'Somebody' };
  const o: VenueOut = { beats: [], thingAt: ft?.at ?? stop.at, keeperAt: tender?.at };
  const night = ctx.hour >= 20 || ctx.hour < 5;
  // The sealed place.
  if (cast.sealed && cast.sealed.feature === stop.feature) {
    const k = cast.sealed.kind;
    if (!st.c) { o.beats.push(say('thing', fill(L.SEALED.shut[k], v), 4.2)); o.story = { c: 1 }; o.sound = 'block'; o.note = `${v.holder[0].toUpperCase()}${v.holder.slice(1)} has the key`; return o; }
    if (st.c === 1) { o.beats.push(say('lead', `Still shut. ${v.holder} has the key.`, 2.8)); return o; }
    if (st.c === 2) {
      o.beats.push(say('lead', 'The rusty key turns. Just.', 2.4), say('thing', L.SEALED.open[k], 4.6));
      o.perk = h % 4 === 0 ? { item: true } : { gold: 0.6 }; o.ever = true; o.story = { c: 3 }; o.fx = 'dust'; o.sound = 'chest'; o.note = `The ${L.SEALED_NAME[k] ?? 'door'} is open!`;
      return o;
    }
    o.beats.push(say('thing', pick(L.SEALED.after[k], h + Math.floor(ctx.day / 7)), 3.8));
    o.fx = 'dust';
    return o;
  }
  // The grave everyone avoids.
  if (cast.grave === stop.feature) {
    if (!st.g) { o.beats.push(say('thing', L.GRAVE.first, 4.2)); o.story = { g: 1 }; o.fx = 'leaves'; return o; }
    if (st.g === 1 && st.fl) {
      o.beats.push(say('thing', L.GRAVE.lay, 4.6));
      if (night) { o.beats.push(say('thing', L.GRAVE.whisper, 3), say('thing', RUMOUR_BEAT, 4)); o.perk = { rumour: true, rest: true }; o.noRumour = L.GRAVE.rest; }
      else { o.beats.push(say('thing', L.GRAVE.rest, 3.6)); o.perk = { rest: true, xpMin: 2 }; }
      o.ever = true; o.story = { g: 2, fl: undefined }; o.fx = 'ghost'; o.sound = 'chime'; o.note = 'The nameless grave is at peace';
      return o;
    }
    o.beats.push(say('thing', pick(st.g === 2 ? L.GRAVE.after : L.GRAVE.again, h), 3.6));
    o.fx = st.g === 2 ? 'sparkle' : 'leaves';
    return o;
  }
  // The thing in the sewer.
  if (cast.sewer === stop.feature) {
    const s = st.s ?? 0;
    if (s >= 4) { o.beats.push(say('thing', pick(L.SEWER.friend, h), 3.2)); o.fx = 'hearts'; return o; }
    if (s >= 1 && st.cr && st.sd !== ctx.day) {
      o.beats.push(say('lead', 'You push the crust through the bars.', 2.4), say('thing', L.SEWER.fed[s - 1], 4.2));
      o.story = { s: s + 1, sd: ctx.day, cr: undefined }; o.fx = s === 3 ? 'hearts' : 'eyes'; o.sound = s >= 2 ? 'coin' : 'blip';
      if (s === 2) { o.perk = { gold: 0.2 }; o.ever = true; o.note = 'A very clean coin'; }
      if (s === 3) { o.perk = h % 3 === 0 ? { item: true } : { gold: 0.6 }; o.ever = true; o.note = 'A friend in low places'; }
      return o;
    }
    o.beats.push(say('thing', pick(L.SEWER.eyes, h), 3.6));
    if (!s) o.story = { s: 1 };
    o.fx = 'eyes'; o.sound = 'blip';
    return o;
  }
  if (isAt(stop, cast.bounty)) return bountyScene(o, who, ctx, st, h);
  if (isAt(stop, cast.vault)) return vaultScene(o, who, ctx, st, h);
  // Once-ever sights.
  const once = ONCE_GIFT[kind];
  if (once && !st.o?.[kind]) {
    o.beats.push(say('thing', L.ONCE[kind], 4));
    if (once.perk.rumour) { o.beats.push(say('thing', RUMOUR_BEAT, 4)); o.noRumour = L.ONCE[`${kind}None`]; }
    o.perk = { ...once.perk }; o.ever = true; o.once = kind; o.fx = once.fx; o.sound = once.sound; o.note = once.note;
    return o;
  }
  const lines = L.FEATURE_LINES[kind] ?? L.FEATURE_FALLBACK;
  // A notice now and then is about one of the town's own mysteries.
  const hint = kind === 'notice' && h % 100 < 40 ? storyHint(cast, st, ctx, h) : null;
  o.beats.push(say(who, hint ? `A notice, in a hurried hand: “${hint}”` : fill(pick(lines, h >>> 3), v), 3.6));
  if (kind === 'gallows-tree' && night) o.fx = 'ghost';
  withGift(o, giftOf(FEATURE_GIFT[kind], kind, ctx, h >>> 7), kind, who);
  if (!o.fx) o.fx = FEATURE_GIFT[kind]?.fx;
  if (cast.grave !== undefined && st.g === 1 && !st.fl && FLOWERS.includes(kind)) { o.beats.push(say('lead', kind === 'stall' ? 'And a bunch of flowers. For a grave you passed.' : 'You pick a few of the flowers left here. Someone needs them more.', 3)); o.story = { ...o.story, fl: 1 }; }
  else if (cast.sewer !== undefined && (st.s ?? 0) >= 1 && (st.s ?? 0) < 4 && !st.cr && CRUSTS.includes(kind)) { o.beats.push(say('lead', 'You pocket the crust. Somebody under a grate will want it.', 3)); o.story = { ...o.story, cr: 1 }; }
  return o;
}

/** A line that points at a story's next step (null when none is waiting on anything). */
function storyHint(cast: StoryCast, st: TownStory, ctx: Pick<VenueCtx, 'rec'>, h: number): string | null {
  const opts: string[] = [];
  if (cast.sealed && (st.c ?? 0) === 1) opts.push(fill(pick(L.STORY_HINTS.sealedSeen, h), { thing: L.SEALED_NAME[cast.sealed.kind] ?? 'door', holder: cast.sealed.holder.name }));
  if (cast.grave !== undefined && st.g === 1) opts.push(pick(L.STORY_HINTS.graveSeen, h));
  if (cast.sewer !== undefined && (st.s ?? 0) >= 1 && (st.s ?? 0) < 4) opts.push(pick(L.STORY_HINTS.sewerSeen, h));
  if (cast.errand && st.w === 1) opts.push(fill(pick(L.STORY_HINTS.errand, h), { from: kindWord(cast.errand.from), to: kindWord(cast.errand.to) }));
  if (cast.vault && !st.v && !(ctx.rec.s ?? 0)) opts.push(pick(L.STORY_HINTS.vault, h));
  if ((st.h ?? 0) < 4) opts.push(pick(L.STORY_HINTS.stranger, h));
  return opts.length ? opts[(h >>> 9) % opts.length] : null;
}

// ---- the hooded stranger -------------------------------------------------------------------------------------

/** Is he in town today? About two days in three. */
export const strangerToday = (seed: number, town: string, day: number) => ihash(seed ^ 0x5712, hashId(town), day) % 3 !== 0;

/**
 * Where he stands today, and where the party stands to speak to him: beside a grave, a ruin, the sewer grate, a
 * statue, the well... a different one each day, on open ground clear of every stop. Null when he is away, or the
 * town has nowhere for him.
 */
export function strangerSpot(f: Floor, seed: number, town: string, day: number): { at: Cell; stand: Cell } | null {
  if (!f.tier || !strangerToday(seed, town, day)) return null;
  const haunts: Cell[] = [];
  for (const x of f.features ?? []) if (['grave', 'ruin', 'sewer', 'statue', 'gallows-tree', 'shrine', 'crypt-door', 'signpost', 'well-rope', 'pond'].includes(x.kind)) haunts.push(x.stand ?? x.at);
  for (const s of f.spots ?? []) if (['well', 'garden', 'bridge', 'docks', 'fountain', 'lane'].includes(s.kind as string)) haunts.push(s.at);
  if (!haunts.length) return null;
  const busy = new Set<number>([f.start.y * f.w + f.start.x, ...f.stops.map(s => s.at.y * f.w + s.at.x), ...f.npcs.map(n => n.at.y * f.w + n.at.x), ...(f.spots ?? []).map(s => s.at.y * f.w + s.at.x)]);
  const reach = reachMap(f);
  const open = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= f.w - 1 || y >= f.h - 1) return false;
    const i = y * f.w + x, t = f.tiles[i];
    return reach[i] >= 0 && !busy.has(i) && (t === T.Floor || t === T.Road || t === T.Flower);
  };
  const h = ihash(seed ^ 0x5713, hashId(town), day);
  for (let a = 0; a < haunts.length; a++) {
    const c = haunts[(h + a) % haunts.length];
    for (let rad = 1; rad <= 3; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
      const x = c.x + dx, y = c.y + dy;
      if (!open(x, y)) continue;
      const side = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([ex, ey]) => ({ x: x + ex, y: y + ey })).find(q => open(q.x, q.y));
      if (side) return { at: { x, y }, stand: side };
    }
  }
  return null;
}

function strangerScene(cast: StoryCast, ctx: VenueCtx, h: number): VenueOut {
  const st = ctx.rec.st ?? {}, n = st.h ?? 0;
  const o: VenueOut = { beats: [], fx: 'leaves', sound: 'blip' };
  if (st.hd === ctx.day) { o.beats.push(say('keeper', pick(L.STRANGER.later, h), 3.4)); return o; }
  o.story = { h: n + 1, hd: ctx.day };
  if (n === 0) o.beats.push(say('keeper', L.STRANGER.meet[0], 4.2));
  else if (n === 1) { o.beats.push(say('keeper', L.STRANGER.meet[1], 3.4), say('keeper', RUMOUR_BEAT, 4)); o.perk = { rumour: true }; o.ever = true; o.noRumour = L.STRANGER.later[3]; o.sound = 'region'; }
  else if (n === 2) {
    const sealed = cast.sealed && (st.c ?? 0) < 3 ? cast.sealed : null;
    const hint = sealed ? fill(L.STRANGER.hintSealed, { thing: L.SEALED_NAME[sealed.kind] ?? 'door' }) : cast.grave !== undefined && (st.g ?? 0) < 2 ? L.STRANGER.hintGrave
      : cast.sewer !== undefined && (st.s ?? 0) < 4 ? L.STRANGER.hintSewer : L.STRANGER.hintNone;
    o.beats.push(say('keeper', fill(L.STRANGER.meet[2], { hint }), 4.4));
  } else if (n === 3) { o.beats.push(say('keeper', L.STRANGER.meet[3], 4.2)); o.perk = h % 3 === 0 ? { item: true } : { gold: 0.5 }; o.ever = true; o.fx = 'sparkle'; o.sound = 'chest'; o.note = 'The stranger’s parting gift'; }
  else if (n % 5 === 4 && ctx.budget && ctx.rec.vk?.rumour !== ctx.day) { o.beats.push(say('keeper', L.STRANGER.word, 3), say('keeper', RUMOUR_BEAT, 4)); o.perk = { rumour: true }; o.key = 'stranger'; o.noRumour = L.STRANGER.later[3]; }
  else o.beats.push(say('keeper', pick(L.STRANGER.later, h), 3.4));
  return o;
}

// ---- walking distances (shared with the tour) -------------------------------------------------------------------

const blockedOf = new WeakMap<Floor, Uint8Array>();
/** 1 where nobody can walk: solid tiles and the people standing about. */
export function blockedMap(f: Floor): Uint8Array {
  let b = blockedOf.get(f);
  if (b && b.length === f.w * f.h) return b;
  b = new Uint8Array(f.w * f.h);
  for (let i = 0; i < b.length; i++) b[i] = SOLID[f.tiles[i]];
  for (const n of f.npcs) if (n.at.x >= 0 && n.at.y >= 0 && n.at.x < f.w && n.at.y < f.h) b[n.at.y * f.w + n.at.x] = 1;
  blockedOf.set(f, b);
  return b;
}
/** Steps from a cell to every open cell (-1: cannot be reached). The source may itself be blocked (a person, a counter). */
export function stepsFrom(f: Floor, from: Cell): Int16Array {
  const W = f.w, H = f.h, blk = blockedMap(f), d = new Int16Array(W * H).fill(-1), q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const s = from.y * W + from.x;
  d[s] = 0; q[qt++] = s;
  while (qh < qt) {
    const i = q[qh++], x = i % W, nd = d[i] + 1;
    if (x + 1 < W && d[i + 1] < 0 && !blk[i + 1]) { d[i + 1] = nd; q[qt++] = i + 1; }
    if (x > 0 && d[i - 1] < 0 && !blk[i - 1]) { d[i - 1] = nd; q[qt++] = i - 1; }
    if (i + W < W * H && d[i + W] < 0 && !blk[i + W]) { d[i + W] = nd; q[qt++] = i + W; }
    if (i >= W && d[i - W] < 0 && !blk[i - W]) { d[i - W] = nd; q[qt++] = i - W; }
  }
  return d;
}
const reachOf = new WeakMap<Floor, Int16Array>();
/** Steps from the gate to every cell. */
export function reachMap(f: Floor): Int16Array {
  let r = reachOf.get(f);
  if (!r) reachOf.set(f, r = stepsFrom(f, f.start));
  return r;
}

/** Where a cell is, for the action bar: the building's name (or its kind) indoors, else the district. */
export function whereIn(f: Floor, c: Cell): string | null {
  const b = (f.buildings ?? []).find(o => o.enter && c.x > o.x && c.x < o.x + o.w - 1 && c.y > o.y && c.y < o.y + o.h - 1);
  if (b) { const w = b.name ?? kindWord(b.kind); return w[0].toUpperCase() + w.slice(1); }
  const d = (f.districts ?? []).find(o => c.x >= o.x && c.x < o.x + o.w && c.y >= o.y && c.y < o.y + o.h);
  return d?.name ?? null;
}
