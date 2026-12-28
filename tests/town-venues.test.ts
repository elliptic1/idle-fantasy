// Town venues, features and the small stories (town-venues.ts), and the visit's tour (town-tour.ts): pure logic
// against a hand-made floor. Every kind of place does something; perks are small and capped; stories span
// buildings and visits and pay off once; the tour shows new places first and always fits its time budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetLayout, type InteriorProgress } from '../src/bigworld/explore';
import type { Floor, Stop } from '../src/bigworld/interior';
import { cleanRec, type TownRec } from '../src/bigworld/town-life';
import * as L from '../src/bigworld/town-venue-lines';
import {
  BOUNTY_KILLS, ERRAND_REST_DAYS, markSeen, perksLeft, reachMap, settleVenue, stopSeen, storyCast, storyWants, strangerSpot, strangerToday, STRANGER_STOP,
  VENUE_PERKS_PER_DAY, visitStop, type Perk, type VenueCtx, type VenueOut,
} from '../src/bigworld/town-venues';
import { DWELL, TOUR_BUDGET, TOUR_SPEED, townTour } from '../src/bigworld/town-tour';
import { ALL_FEATURES, ALL_ROLES, ALL_VENUES, fixtureTown } from './helpers/town-fixture';

const SEED = 4242, TOWN = 'pl:777';
const ctxOf = (rec: TownRec, over: Partial<VenueCtx> = {}): VenueCtx => ({ seed: SEED, town: TOWN, name: 'The Long Name of Testford', day: 100, hour: 12, kills: 0, rec, budget: true, ...over });
const venueStop = (f: Floor, kind: string) => f.stops.find(s => s.kind === 'venue' && f.buildings![s.building!].kind === kind)!;
const featStop = (f: Floor, kind: string) => f.stops.find(s => s.kind === 'feature' && f.features![s.feature!].kind === kind)!;
/** Play a stop: decide, write it down, and return the scene and the perk actually paid. */
function play(f: Floor, stop: Stop, rec: TownRec, over: Partial<VenueCtx> = {}, take: () => boolean = () => true): { out: VenueOut; perk: Perk | null } {
  const out = visitStop(f, stop, ctxOf(rec, over));
  assert.ok(out, `a scene at ${stop.kind}`);
  const perk = settleVenue(rec, out, over.day ?? 100, take);
  markSeen(f, rec, stop);
  return { out, perk };
}
const text = (o: VenueOut) => o.beats.map(b => b.text).join(' | ');

test('every line fits a speech bubble', () => {
  const strings: string[] = [];
  const walk = (v: unknown) => { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(L);
  assert.ok(strings.length > 250, `${strings.length} lines`);
  for (const s of strings) {
    const full = s.replace('{town}', 'Saltmarsh Crossing').replace('{keeper}', 'the shopkeeper').replace('{hero}', 'Saint Odwin of the Ladle').replace('{holder}', 'The gravedigger')
      .replace('{thing}', 'bricked-up door').replace('{to}', 'fortune teller').replace('{from}', 'fortune teller').replace('{what}', 'the wizard’s order').replace('{left}', '15').replace('{n}', '15').replace('{hint}', L.STRANGER.hintSealed);
    assert.ok(full.length <= 135, `${full.length} chars: ${full}`);
    assert.ok(!/\{rumour\}/.test(s), `the rumour is its own beat: ${s}`);
  }
});

test('every kind of venue, feature and person in the contract has a scene of its own', () => {
  const f = fixtureTown({ venues: ALL_VENUES, features: ALL_FEATURES, people: ALL_ROLES, w: 40 });
  assert.ok(reachMap(f)[f.stops[0].at.y * f.w + f.stops[0].at.x] >= 0, 'the fixture is walkable');
  for (const kind of ALL_VENUES) {
    assert.ok(L.VENUE_LINES[kind]?.length >= 3, `${kind} has lines`);
    const { out } = play(f, venueStop(f, kind), {});
    assert.ok(out.beats.length >= 1 && out.beats.every(b => (b.text.length > 8 || b.text === '{rumour}') && b.t >= 2 && b.t <= 5), `${kind}: ${text(out)}`);
    assert.ok(out.keeperAt, `${kind}: the keeper speaks`);
  }
  for (const kind of ALL_FEATURES) {
    assert.ok(L.FEATURE_LINES[kind]?.length >= 1, `${kind} has lines`);
    const { out } = play(f, featStop(f, kind), {});
    assert.ok(out.beats.length >= 1 && out.beats.every(b => b.text.length > 8 || b.text === '{rumour}'), `${kind}: ${text(out)}`);
    assert.ok(out.thingAt, `${kind}: the bubble has a place`);
  }
  for (const role of ALL_ROLES) {
    assert.ok(L.ROLE_LINES[role]?.length >= 3, `${role} has lines`);
    const stop = f.stops.find(s => s.kind === 'talk' && f.npcs[s.npc!].role as string === role)!;
    const out = visitStop(f, stop, ctxOf({}));
    assert.ok(out && out.beats.length >= 1, `${role} speaks`);
  }
  // Scenes vary from day to day, and stay short.
  const tav = venueStop(f, 'tavern');
  const days = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(d => visitStop(f, tav, ctxOf({}, { day: d }))!.beats[0].text));
  assert.ok(days.size >= 3, 'the barkeep has more than one thing to say');
  for (const s of f.stops) {
    const o = visitStop(f, s, ctxOf({}));
    if (o) assert.ok(o.beats.reduce((t, b) => t + b.t, 0) <= 13, `a scene is over in seconds: ${text(o)}`);
  }
  // An ordinary villager is left to the old chatter (most of the time).
  const g = fixtureTown({ people: [] });
  g.npcs.push({ role: 'villager', name: 'Mira', at: { x: 5, y: 2 } });
  const talk: Stop = { at: { x: 5, y: 2 }, kind: 'talk', npc: g.npcs.length - 1 };
  const outs = Array.from({ length: 40 }, (_, d) => visitStop(g, talk, ctxOf({ st: { g: 1 } }, { day: d })));
  assert.ok(outs.filter(o => !o).length >= 20 && outs.some(o => o), 'mostly the old chatter, now and then a hint');
});

test('perks: small, once a day per kind of place, a few a day per town, and nothing paid when the day’s budget is spent', () => {
  const f = fixtureTown({ venues: ALL_VENUES, features: ALL_FEATURES, w: 40 });
  // Sizes: whatever a place gives is small.
  for (let day = 0; day < 60; day++) for (const s of f.stops) {
    const o = visitStop(f, s, ctxOf({}, { day, hour: day % 24 }));
    const p = o?.perk;
    if (!p) continue;
    assert.ok((p.gold ?? 0) <= 0.6 && (p.xpMin ?? 0) <= 3 && (p.rep ?? 0) <= 2, JSON.stringify(p));
    if (p.item) assert.ok(o!.ever, 'a find is a story payoff, once ever');
  }
  // One town, one day, every stop twice over: at most VENUE_PERKS_PER_DAY paid perks.
  const rec: TownRec = { st: { c: 3, g: 2, s: 4, v: 1, o: { telescope: 1, ruin: 1, 'well-rope': 1, 'secret-door': 1, 'lighthouse-door': 1 } } };
  let paid = 0, takes = 0;
  const isPaid = (p: Perk | null) => !!p && !!(p.gold || p.xpMin || p.item || p.rep || p.rumour);
  for (let round = 0; round < 2; round++) for (const s of f.stops) {
    if (s.kind !== 'venue' && s.kind !== 'feature') continue;
    const { perk } = play(f, s, rec, {}, () => { takes++; return true; });
    if (isPaid(perk)) paid++;
  }
  assert.ok(paid >= 2 && paid <= VENUE_PERKS_PER_DAY, `${paid} paid perks`);
  assert.equal(takes, paid, 'each one came out of the daily town budget');
  assert.equal(perksLeft(rec, 100), VENUE_PERKS_PER_DAY - paid);
  assert.equal(perksLeft(rec, 101), VENUE_PERKS_PER_DAY, 'a new day');
  // The same place, the same day: its gift only once.
  const r2: TownRec = {};
  const a = play(f, venueStop(f, 'bathhouse'), r2), b = play(f, venueStop(f, 'bathhouse'), r2);
  assert.ok(a.perk?.rest && a.perk.heal, 'the bathhouse rests and heals');
  assert.equal(b.perk, null, 'once a day');
  assert.ok(play(f, venueStop(f, 'bathhouse'), r2, { day: 101 }).perk?.rest, 'again tomorrow');
  // Budget spent: free comforts still, nothing paid.
  const r3: TownRec = {};
  for (const s of f.stops) {
    if (s.kind !== 'venue' && s.kind !== 'feature') continue;
    const out = visitStop(f, s, ctxOf(r3, { budget: false }))!;
    const perk = settleVenue(r3, out, 100, () => false);
    if (!out.ever) assert.ok(!isPaid(perk), `nothing paid at ${s.kind} with the budget spent: ${JSON.stringify(perk)}`);
  }
  // A place that tells of somewhere new: one such rumour per town per day.
  const r4: TownRec = {};
  let rumours = 0;
  for (let k = 0; k < 6; k++) for (const kind of ['guild', 'fortune', 'post', 'shipwright']) if (play(f, venueStop(f, kind), r4, { salt: k }).perk?.rumour) rumours++;
  assert.ok(rumours <= 1, `${rumours} rumours in a day`);
});

test('the sealed place: seen shut, the key from its keeper, opened once', () => {
  const f = fixtureTown();
  const cast = storyCast(f, SEED, TOWN);
  assert.equal(cast.sealed?.kind, 'crypt-door');
  const door = featStop(f, 'crypt-door'), rec: TownRec = {};
  const holder = f.stops.find(s => cast.sealed!.holder.npc !== undefined ? s.kind === 'talk' && s.npc === cast.sealed!.holder.npc : cast.sealed!.holder.building !== undefined ? s.kind === 'venue' && s.building === cast.sealed!.holder.building : s.kind === cast.sealed!.holder.kind)!;
  assert.ok(holder, 'somebody in town keeps the key');
  assert.equal(visitStop(f, holder, ctxOf(rec))?.story?.c, undefined, 'no key before the door has been seen');
  const wants = () => f.stops.filter(storyWants(f, ctxOf(rec)));
  assert.deepEqual(wants(), []);
  const a = play(f, door, rec);
  assert.equal(rec.st?.c, 1);
  assert.match(text(a.out), /key/);
  assert.equal(a.perk, null);
  assert.deepEqual(wants(), [holder], 'the tour now wants the keeper');
  assert.equal(play(f, door, rec).perk, null, 'still shut');
  assert.equal(rec.st?.c, 1);
  const b = play(f, holder, rec);
  assert.equal(rec.st?.c, 2);
  assert.match(text(b.out), /key/i);
  assert.deepEqual(wants(), [door], 'and then the door');
  const c = play(f, door, rec);
  assert.equal(rec.st?.c, 3);
  assert.ok(c.out.ever && (c.perk?.gold || c.perk?.item), 'the find');
  const d = play(f, door, rec);
  assert.equal(d.perk, null, 'once, ever');
  assert.equal(rec.st?.c, 3);
  assert.deepEqual(wants(), []);
});

test('the grave everyone avoids wants flowers; the thing in the sewer wants crusts', () => {
  const f = fixtureTown();
  const rec: TownRec = {};
  const grave = featStop(f, 'grave'), herb = venueStop(f, 'herbalist');
  assert.ok(!play(f, herb, rec).out.story?.fl, 'no flowers before the grave has been seen');
  play(f, grave, rec);
  assert.equal(rec.st?.g, 1);
  assert.ok(f.stops.filter(storyWants(f, ctxOf(rec))).includes(herb), 'the tour looks for flowers');
  assert.equal(play(f, grave, rec).perk, null);
  play(f, herb, rec, { day: 101 });
  assert.equal(rec.st?.fl, 1, 'the herbalist hands over flowers');
  assert.deepEqual(f.stops.filter(storyWants(f, ctxOf(rec))), [grave]);
  const laid = play(f, grave, rec, { day: 101, hour: 23 });
  assert.equal(rec.st?.g, 2);
  assert.equal(rec.st?.fl, undefined);
  assert.ok(laid.perk?.rumour && laid.out.beats.some(b => b.text === '{rumour}') && laid.out.noRumour, 'at night the grave whispers of a place');
  assert.equal(play(f, grave, rec, { day: 102 }).perk, null, 'at peace: once');
  const day = fixtureTown(), r2: TownRec = { st: { g: 1, fl: 1 } };
  assert.ok(play(day, featStop(day, 'grave'), r2, { hour: 12 }).perk?.rest, 'by day: a blessing');

  // The sewer: eyes, then a crust a day for three days.
  const r3: TownRec = {};
  const sewer = featStop(f, 'sewer'), bakery = venueStop(f, 'bakery');
  assert.equal(play(f, sewer, r3).out.fx, 'eyes');
  assert.equal(r3.st?.s, 1);
  const gifts: (Perk | null)[] = [];
  for (let d = 0; d < 3; d++) {
    play(f, bakery, r3, { day: 200 + d });
    assert.equal(r3.st?.cr, 1, 'a crust from the bakery');
    gifts.push(play(f, sewer, r3, { day: 200 + d }).perk);
    assert.equal(r3.st?.cr, undefined);
    play(f, bakery, r3, { day: 200 + d, salt: 9 });
    if (d < 2) assert.equal(play(f, sewer, r3, { day: 200 + d }).out.story?.s, undefined, 'one feed a day');
  }
  assert.equal(r3.st?.s, 4);
  assert.equal(gifts[0], null);
  assert.ok(gifts[1]?.gold && (gifts[2]?.gold || gifts[2]?.item), 'a coin, then a gift');
  assert.equal(play(f, sewer, r3, { day: 210 }).out.fx, 'hearts');
  assert.equal(play(f, sewer, r3, { day: 210 }).perk, null, 'a friend: no more gifts');
});

test('an errand between two shops: asked, fetched, paid; another after a few days', () => {
  const f = fixtureTown();
  const er = storyCast(f, SEED, TOWN).errand!;
  assert.ok(er && ['alchemist', 'herbalist', 'bakery', 'tavern', 'guild'].includes(er.to), `${er.from} -> ${er.to}`);
  const from = f.stops.find(s => s.kind === 'venue' && s.building === er.fromB)!, to = f.stops.find(s => s.kind === 'venue' && s.building === er.toB)!;
  const rec: TownRec = {};
  play(f, from, rec);
  assert.equal(rec.st?.w, 1);
  assert.equal(play(f, from, rec).perk, null, 'still waiting');
  assert.deepEqual(f.stops.filter(storyWants(f, ctxOf(rec))), [to]);
  play(f, to, rec);
  assert.equal(rec.st?.w, 2);
  const done = play(f, from, rec);
  assert.equal(rec.st?.w, 3);
  assert.ok(done.perk?.gold && done.perk.gold <= 0.5 && done.perk.rep, 'paid, a little');
  assert.equal(visitStop(f, from, ctxOf(rec, { day: 100 + ERRAND_REST_DAYS - 1 }))?.story?.w, undefined, 'no new errand yet');
  assert.equal(visitStop(f, from, ctxOf(rec, { day: 100 + ERRAND_REST_DAYS }))?.story?.w, 1, 'a new one after a few days');
  // With the budget spent the errand still ends, unpaid.
  const r2: TownRec = { st: { w: 2 } };
  const out = visitStop(f, from, ctxOf(r2, { budget: false }))!;
  assert.equal(out.perk, undefined);
  assert.equal(out.story?.w, 3);
});

test('the guild’s bounty pays for monsters slain on the road; box seven opens with a key from a secret stash', () => {
  const f = fixtureTown({ venues: ['guild', 'bank', 'tavern'] });
  const guild = venueStop(f, 'guild'), rec: TownRec = {};
  const a = play(f, guild, rec, { kills: 1000 });
  assert.equal(rec.st?.b, 1001);
  assert.equal(a.perk, null);
  assert.ok([0, 1, 2, 3, 4, 5].some(k => /\b4\b/.test(text(play(f, guild, rec, { kills: 1000 + BOUNTY_KILLS - 4, salt: k }).out))), 'the count is kept');
  assert.ok(f.stops.filter(storyWants(f, ctxOf(rec, { kills: 1000 + BOUNTY_KILLS }))).includes(guild), 'the tour goes to claim it');
  const paid = play(f, guild, rec, { kills: 1000 + BOUNTY_KILLS });
  assert.ok(paid.perk?.gold && paid.perk.gold <= 0.5);
  assert.equal(rec.st?.b, undefined);
  assert.equal(visitStop(f, guild, ctxOf(rec, { kills: 5000 }))?.story?.b, undefined, 'no second bounty the same day');
  assert.equal(visitStop(f, guild, ctxOf(rec, { kills: 5000, day: 101 }))?.story?.b, 5001);

  const bank = venueStop(f, 'bank'), r2: TownRec = {};
  let hints = 0;
  for (let d = 0; d < 9; d++) { const o = play(f, bank, r2, { day: 300 + d }).out; assert.ok(!o.ever, 'shut without the key'); if (/Box seven/.test(text(o))) hints++; }
  assert.ok(hints >= 1, 'the clerk mentions box seven');
  r2.s = 1;   // a secret stash found in this town (town-life.ts)
  assert.deepEqual(f.stops.filter(storyWants(f, ctxOf(r2))), [bank]);
  const open = play(f, bank, r2, { day: 310 });
  assert.ok(open.out.ever && open.perk?.gold);
  assert.equal(r2.st?.v, 1);
  assert.ok(!play(f, bank, r2, { day: 311 }).out.ever, 'once, ever');
});

test('the hooded stranger: somewhere else each day, four meetings, one a day', () => {
  const f = fixtureTown();
  const spots = new Set<string>();
  let away = 0;
  for (let d = 0; d < 40; d++) {
    const sp = strangerSpot(f, SEED, TOWN, d);
    if (!sp) { away++; assert.ok(!strangerToday(SEED, TOWN, d)); continue; }
    const c = sp.at;
    assert.equal(Math.abs(sp.stand.x - c.x) + Math.abs(sp.stand.y - c.y), 1, 'the party stands beside him');
    assert.ok(reachMap(f)[sp.stand.y * f.w + sp.stand.x] >= 0);
    spots.add(`${c.x},${c.y}`);
    assert.ok(reachMap(f)[c.y * f.w + c.x] >= 0, 'on ground the party can walk to');
    assert.ok(!f.stops.some(s => s.at.x === c.x && s.at.y === c.y) && !f.npcs.some(n => n.at.x === c.x && n.at.y === c.y), 'in nobody’s way');
  }
  assert.ok(away >= 5 && away <= 25, `away ${away} days of 40`);
  assert.ok(spots.size >= 3, `he moves about: ${spots.size} places`);
  const stop: Stop = { at: { x: 1, y: 1 }, kind: 'feature', feature: STRANGER_STOP }, rec: TownRec = {};
  const one = play(f, stop, rec, { day: 1 });
  assert.equal(rec.st?.h, 1);
  assert.equal(one.perk, null);
  play(f, stop, rec, { day: 1 });
  assert.equal(rec.st?.h, 1, 'one meeting a day');
  assert.ok(play(f, stop, rec, { day: 2 }).perk?.rumour, 'the second time: word of a place');
  assert.match(text(play(f, stop, rec, { day: 3 }).out), /crypt|grave|grate|under things/);
  const gift = play(f, stop, rec, { day: 4 });
  assert.ok(gift.out.ever && (gift.perk?.gold || gift.perk?.item), 'the fourth: a parting gift');
  for (let d = 5; d < 12; d++) { const p = play(f, stop, rec, { day: d }).perk; assert.ok(!p?.gold && !p?.item, 'nothing more to give'); }
  assert.equal(stopSeen(f, rec, stop), true, 'he is not a place to tick off');
});

test('a long stay: everything new on one walk, the inn last; not for a brand-new party', () => {
  const f = fixtureTown({ venues: ALL_VENUES, features: ALL_FEATURES.slice(0, 14), people: ALL_ROLES.slice(0, 8), w: 40, tier: 'city' });
  const inp = { rec: {}, seed: SEED, town: TOWN, day: 100 }, t = townTour(f, inp);
  assert.ok(t.stay && t.left === 0 && t.fresh > 30, `${t.fresh} new, ${t.left} left`);
  assert.equal(t.stops.at(-1)!.kind, 'exit');
  assert.equal(t.stops.at(-2)!.kind, 'inn', 'the night comes last');
  assert.equal(townTour(f, { ...inp, short: true }).stay, false);
});

test('the short tour: new places first, inside the time budget, the rest another day; then everything has been seen', () => {
  const f = fixtureTown({ venues: ALL_VENUES, features: ALL_FEATURES.slice(0, 14), people: ALL_ROLES.slice(0, 8), w: 40, tier: 'city' });
  const rec: TownRec = {};
  const [lo, hi] = TOUR_BUDGET.city;
  const total = f.stops.filter(s => !stopSeen(f, rec, s)).length;
  assert.ok(total > 30, `${total} places to see`);
  const first = townTour(f, { rec, seed: SEED, town: TOWN, day: 100, short: true });
  assert.equal(sig(first), sig(townTour(f, { rec, seed: SEED, town: TOWN, day: 100, short: true })), 'deterministic');
  assert.equal(first.budget, hi, 'a new city gets the long visit');
  assert.equal(first.stops[first.stops.length - 1].kind, 'exit');
  assert.ok(first.left > 0 && first.fresh >= 5, `${first.fresh} new on the walk, ${first.left} left for later`);
  let visits = 0, seenBefore = 0;
  for (; visits < 30; visits++) {
    const tour = townTour(f, { rec, seed: SEED, town: TOWN, day: 100 + visits, short: true });
    assert.ok(tour.budget >= lo && tour.budget <= hi);
    assert.ok(tour.est <= tour.budget + 12, `visit ${visits}: planned ${tour.est} s of ${tour.budget}`);
    // Walk it for real: step counts from the fast BFS, the dwell at each stop.
    let t = 0, at = f.start;
    for (const s of tour.stops) {
      const d = reachFrom(f, at, s.at);
      assert.ok(d >= 0, `stop ${s.kind} can be walked to`);
      t += d / TOUR_SPEED + (DWELL[s.kind] ?? 0);
      at = s.at;
    }
    assert.ok(t <= tour.budget + 20, `visit ${visits}: walked ${t.toFixed(0)} s of ${tour.budget}`);
    if (tour.left > 0) assert.ok(tour.fresh >= 2, `visit ${visits} shows something new (${tour.fresh})`);
    for (const s of tour.stops) { const o = visitStop(f, s, ctxOf(rec, { day: 100 + visits })); if (o) settleVenue(rec, o, 100 + visits, () => true); markSeen(f, rec, s); }
    const seen = f.stops.filter(s => stopSeen(f, rec, s)).length;
    assert.ok(seen >= seenBefore);
    seenBefore = seen;
    if (!tour.left && f.stops.every(s => stopSeen(f, rec, s))) break;
  }
  assert.ok(visits >= 3 && visits < 30, `everything seen after ${visits + 1} visits`);
  // Fully seen: a shorter stroll, a different handful each day, the inn always.
  const strolls = [0, 1, 2, 3, 4, 5].map(d => townTour(f, { rec, seed: SEED, town: TOWN, day: 500 + d }));
  for (const s of strolls) { assert.equal(s.budget, lo); assert.ok(s.stops.length >= 4 && s.stops.length <= 16, `${s.stops.length} stops`); assert.ok(s.stops.some(x => x.kind === 'inn')); }
  assert.ok(new Set(strolls.map(s => sig(s.stops.map(x => [x.at.x, x.at.y])))).size >= 4, 'not the same walk every day');
});

/** Steps between two cells for the test's own walk (a stop on a person or a counter is walked up to). */
function reachFrom(f: Floor, a: { x: number; y: number }, b: { x: number; y: number }) {
  const open = (x: number, y: number) => reachMap(f)[y * f.w + x] >= 0;
  const d = new Int16Array(f.w * f.h).fill(-1), q = [a.y * f.w + a.x];
  d[q[0]] = 0;
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % f.w, y = (i - x) / f.w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, j = ny * f.w + nx;
      if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h || d[j] >= 0) continue;
      if (nx === b.x && ny === b.y) return d[i] + (open(nx, ny) ? 1 : 0);
      if (!open(nx, ny)) continue;
      d[j] = d[i] + 1; q.push(j);
    }
  }
  return a.x === b.x && a.y === b.y ? 0 : -1;
}
const sig = (x: unknown) => JSON.stringify(x);

test('the tour: the armory first, a story’s next step before new places, an errand run there and back, extras woven in', () => {
  const f = fixtureTown({ venues: ['tavern', 'mage', 'alchemist', 'bakery', 'guild', 'bank', 'herbalist', 'armory'] });
  const smith = f.stops.find(s => s.kind === 'venue' && f.buildings![s.building!].kind as string === 'armory')!;
  smith.kind = 'smith';
  const rec: TownRec = {};
  const t = townTour(f, { rec, seed: SEED, town: TOWN, day: 100, armory: true });
  assert.equal(t.stops[0], smith, 'the armory first');
  assert.notEqual(townTour(f, { rec, seed: SEED, town: TOWN, day: 100 }).stops[0], smith, 'only in an armory town');
  // A quest visit: the World walks the quest's people; the tour is the armory and the gate.
  assert.deepEqual(townTour(f, { rec, seed: SEED, town: TOWN, day: 100, armory: true, questOnly: true }).stops.map(s => s.kind), ['smith', 'exit']);
  assert.deepEqual(townTour(f, { rec, seed: SEED, town: TOWN, day: 100, questOnly: true }).stops.map(s => s.kind), ['exit']);
  // Everything seen, then the crypt door's key is wanted: its keeper is on the walk whatever the day's draw.
  for (const s of f.stops) markSeen(f, rec, s);
  rec.st = { c: 1, w: 3, wd: 100 };
  const cast = storyCast(f, SEED, TOWN);
  for (let d = 0; d < 8; d++) {
    const tour = townTour(f, { rec, seed: SEED, town: TOWN, day: 200 + d });
    const holder = tour.stops.find(s => cast.sealed!.holder.npc !== undefined ? s.kind === 'talk' && s.npc === cast.sealed!.holder.npc : cast.sealed!.holder.building !== undefined ? s.kind === 'venue' && s.building === cast.sealed!.holder.building : s.kind === cast.sealed!.holder.kind);
    assert.ok(holder, `day ${d}: the key's keeper is on the walk`);
  }
  // The errand: asked earlier, so the walk goes to fetch it and back to the shop that asked.
  rec.st = { w: 1, wd: 100 };
  const er = cast.errand!;
  const run = townTour(f, { rec, seed: SEED, town: TOWN, day: 101 }).stops;
  const ti = run.findIndex(s => s.kind === 'venue' && s.building === er.toB);
  assert.ok(ti >= 0 && run[ti + 1].kind === 'venue' && run[ti + 1].building === er.fromB, 'fetch, then straight back');
  // A fresh town: when both shops are on the walk, the asker comes first and is called at again after.
  const fresh = townTour(f, { rec: {}, seed: SEED, town: TOWN, day: 100 }).stops;
  const fi = fresh.findIndex(s => s.kind === 'venue' && s.building === er.fromB), tj = fresh.findIndex(s => s.kind === 'venue' && s.building === er.toB);
  if (fi >= 0 && tj >= 0) { assert.ok(fi < tj, 'asked before fetched'); assert.equal(fresh[tj + 1].building, er.fromB); }
  // Extras: the rare merchant always; at most two shows, but all of them on a long stay.
  const extras = [
    { stop: { at: { x: 16, y: 3 }, kind: 'rare' as const }, dwell: 6, rank: 3 },
    ...[0, 1, 2, 3].map(k => ({ stop: { at: { x: 15, y: 4 + k * 2 }, kind: 'activity' as const, act: k }, dwell: 12, rank: 2.5 })),
  ];
  const withX = townTour(f, { rec: {}, seed: SEED, town: TOWN, day: 100, extras, short: true }).stops;
  assert.ok(withX.some(s => s.kind === 'rare'));
  assert.equal(withX.filter(s => s.kind === 'activity').length, 2);
  assert.equal(townTour(f, { rec: {}, seed: SEED, town: TOWN, day: 100, extras }).stops.filter(s => s.kind === 'activity').length, 4);
});

test('saves: venue fields are optional, repaired when damaged, and forgotten with the layout (the stories stay)', () => {
  const bad = { rep: 3, vb: 'x', vf: [1, 'a'], vn: [5, 6], vk: [1], vd: 'q', vc: NaN, st: { c: 2, g: 'z', h: -4, o: 7, w: 1 } } as unknown as TownRec;
  cleanRec(bad);
  assert.deepEqual(bad, { rep: 3, vn: [5, 6], st: { c: 2, w: 1 } });
  assert.deepEqual(cleanRec({ st: 5 } as unknown as TownRec), { rep: 0 });
  assert.deepEqual(cleanRec({ vk: { tavern: 5, bank: 'x' } } as unknown as TownRec), { rep: 0, vk: { tavern: 5 } });
  const old: TownRec = cleanRec({});
  const f = fixtureTown();
  assert.ok(visitStop(f, venueStop(f, 'tavern'), ctxOf(old)), 'an old save with no venue fields plays');
  assert.ok(townTour(f, { rec: old, seed: SEED, town: TOWN, day: 1 }).stops.length > 3);
  const prog: InteriorProgress = { f: 0, c: [3], at: 0, lv: 1, vb: [7], vf: [1], vn: [2], st: { c: 3, h: 2 }, vk: { tavern: 9 }, rep: 12 };
  assert.ok(resetLayout(prog, 2));
  assert.equal(prog.vb, undefined); assert.equal(prog.vf, undefined); assert.equal(prog.vn, undefined);
  assert.deepEqual(prog.st, { c: 3, h: 2 });
  assert.equal(prog.rep, 12);
});
