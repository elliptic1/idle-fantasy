// Deterministic quest generation (docs/quests-design.md §2.1, §2.2).
// Seed = hash(world seed | town id | day key) for boards and hash(world seed | 'daily'/'weekly' | key)
// for dailies and weeklies, so the same save on the same day always sees the same quests.
import { REGIONS } from '../content';
import { familyOf } from '../palettes';
import { ARCHETYPES } from '../art';
import { homeFamilies } from '../monsters/species';
import type { Poi } from '../bigworld/gen';
import { unknownPhrase } from '../bigworld/known-names';
import { angle, dot, RADIUS, type V3 } from '../bigworld/sphere';
import type { QuestWorld } from './adapter';
import { periodSeed, rng, type Rng } from './rng';
import type { BoardTown, Objective, Quest, QuestSource, Reward } from './types';

export type BoardWorld = Pick<QuestWorld, 'seed' | 'regions' | 'levelAt' | 'poisNear'> & Partial<Pick<QuestWorld, 'isKnown' | 'nameKnown'>>;

export const plural = (n: number, s: string) => n === 1 ? s : s.endsWith('y') ? s.slice(0, -1) + 'ies' : s.endsWith('s') || s.endsWith('sh') ? s + 'es' : s.endsWith('Wolf') ? s.slice(0, -1) + 'ves' : s + 's';

/** Monster type names that spawn in lands of a palette (matches the `kill` event's monsterType). */
export function rosterTypes(palette: number): string[] {
  // t416u: the biome's own species (monsters/species.ts), one per roster family.
  return homeFamilies(Math.max(0, Math.min(REGIONS.length - 1, palette))).map(i => ARCHETYPES[i] ?? 'Beast');
}

function quest(id: string, source: QuestSource, type: string, title: string, blurb: string, tier: number, steps: Objective[], reward: Reward, giver?: BoardTown): Quest {
  return {
    id, source, type, title, blurb, tier, steps, step: 0, have: 0, reward, state: 'active', acceptedAt: 0,
    ...(giver ? { giver: { id: giver.townId, name: giver.name } } : {}),
  };
}

const HUNT_TITLES = ['{T} at the Door', 'Too Many {T}', 'The {T} Problem', 'Thin the {T}', 'A Bounty on {T}'];
const HUNT_BLURBS = [
  'The farmers would like their fences back. Defeat {N} {T} roaming these lands.',
  'Someone left the gate open again. {N} {T} need gentle, final persuasion.',
  'The innkeeper swears they are getting bigger. Defeat {N} {T}.',
];
const EXPLORE_BLURBS = [
  'The town cartographer needs someone to confirm {P} is still there. Maps lie; feet don\'t.',
  'A traveller left a note at {P} and would very much like it back. Go and look.',
  'The elders want fresh news from {P}. Take the long way if you like.',
];
const CLEAR_TITLES = ['Clear {P}', 'Trouble Below', 'Lights in {P}'];
const RESCUE_BLURBS = [
  'An apprentice went into {P} "just to look". Bring them out, preferably in one piece.',
  'A lost goat, its very worried owner, and now both are somewhere in {P}. Clear the way.',
];
const DELIVER_BLURBS = [
  'A sack of letters for {P}. One of them is a love poem. Do not read the love poem.',
  'Seeds, salt and a suspicious cheese, all bound for {P}.',
  'The baker\'s cousin in {P} is waiting on a recipe. It is mostly butter.',
];

/** Rewards in minutes of income (docs §4). */
const R = {
  hunt: (n: number): Reward => ({ xpMin: 2 + n * 0.2, goldMin: 2 + n * 0.2 }),
  explore: (): Reward => ({ xpMin: 4, goldMin: 3 }),
  clear: (): Reward => ({ xpMin: 7, goldMin: 6, gearTier: 0 }),
  escort: (): Reward => ({ xpMin: 6, goldMin: 5 }),
  deliver: (d: number): Reward => ({ xpMin: 3 + Math.min(4, d / 150), goldMin: 4 + Math.min(4, d / 150) }),
  bounty: (big: boolean): Reward => ({ xpMin: big ? 8 : 7, goldMin: big ? 8 : 6, gearTier: 0 }),
  salvage: (): Reward => ({ xpMin: 5, goldMin: 7, gearTier: 0 }),
  voyage: (): Reward => ({ xpMin: 9, goldMin: 8 }),
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_, k) => String(v[k] ?? ''));
const dist = (a: V3, b: V3) => Math.round(angle(a, b) * RADIUS);

/** The quest board of a town for a day: 4 offers (5 at ports), never two of the same target. */
export function generateBoard(world: BoardWorld, town: BoardTown, day: number): Quest[] {
  const r = rng(periodSeed(world.seed, town.townId, day));
  const level = world.levelAt(town.p);
  const tier = Math.max(0, Math.floor(level));
  const region = world.regions[town.regionId] ?? world.regions[0];
  const roster = rosterTypes(familyOf(region?.palette ?? 0));
  const near = world.poisNear(town.p, 2).filter(q => q.id !== town.townId);
  const sortNear = (list: Poi[]) => list.sort((a, b) => dot(b.p, town.p) - dot(a.p, town.p) || (a.id < b.id ? -1 : 1));
  const dungeons = sortNear(near.filter(q => q.kind === 'dungeon'));
  // Landmarks are sparse since 2026-12-16 (gen.ts landmarkKept): sights are looked for farther out.
  const sights = sortNear(world.poisNear(town.p, 3).filter(q => q.kind === 'landmark' || q.kind === 'island' || q.kind === 'marvel'));
  const towns = sortNear(near.filter(q => q.kind === 'town' || q.kind === 'port'));
  // A wreck's chest opens once (wreck_cleared fires only then), so never offer one already found.
  const wrecks = sortNear(near.filter(q => q.kind === 'wreck' && !world.isKnown?.(q.id)));
  const used = new Set<string>();
  const take = (list: Poi[]) => {
    const free = list.filter(q => !used.has(q.id)).slice(0, 4);
    if (!free.length) return null;
    const q = r.pick(free);
    used.add(q.id);
    return q;
  };
  const neighbour = () => {
    const opts = world.regions.filter(g => g.id !== town.regionId && !used.has(`region:${g.id}`) && g.level <= level + 1.5)
      .sort((a, b) => dot(b.p, town.p) - dot(a.p, town.p)).slice(0, 3);
    if (!opts.length) return null;
    const g = r.pick(opts);
    used.add(`region:${g.id}`);
    return g;
  };

  const kinds: (readonly [string, number])[] = [
    ['hunt', 3], ['explore', 2], ['clear', dungeons.length ? 2 : 0], ['rescue', dungeons.length > 1 ? 1 : 0],
    ['escort', sights.length ? 1 : 0], ['deliver', towns.length ? 2 : 0],
    ...(town.port ? [['bounty', 3], ['salvage', 2], ['voyage', 1]] as const : []),
  ];
  const offers: Quest[] = [];
  const want = town.port ? 5 : 4;
  const usedTypes = new Map<string, number>();
  for (let k = 0, guard = 0; offers.length < want && guard < 40; guard++) {
    const open = kinds.filter(([t, w]) => w > 0 && (usedTypes.get(t) ?? 0) < (t === 'hunt' ? 2 : 1));
    if (!open.length) break;
    const kind = r.weighted(open);
    const q = makeOffer(kind, `b:${town.townId}:${day}:${k}`, r, { world, town, level, tier, roster, take, neighbour, dungeons, sights, towns, wrecks });
    if (!q) continue;
    usedTypes.set(kind, (usedTypes.get(kind) ?? 0) + 1);
    offers.push(q);
    k++;
  }
  return offers;
}

interface OfferCtx {
  world: BoardWorld; town: BoardTown; level: number; tier: number; roster: string[];
  take: (l: Poi[]) => Poi | null; neighbour: () => BoardWorld['regions'][number] | null;
  dungeons: Poi[]; sights: Poi[]; towns: Poi[]; wrecks: Poi[];
}

function makeOffer(kind: string, id: string, r: Rng, c: OfferCtx): Quest | null {
  const { town, tier } = c;
  const home = c.world.regions[town.regionId];
  // A sight the party has neither found nor heard of stays unnamed (Todd 2026-12-24).
  const sight = (s: Poi) => c.world.nameKnown?.(s.id) ? s.name : unknownPhrase(s.kind);
  switch (kind) {
    case 'hunt': {
      const t = r.pick(c.roster);
      const n = Math.min(20, 5 + r.int(0, 5) + Math.floor(tier / 2));
      const shown = t === 'Wolf' ? 'Shadow Wolf' : t;   // t403u: wolves show as Shadow Wolves (the type stays 'Wolf')
      const T = plural(2, shown);
      return quest(id, 'board', 'hunt', fill(r.pick(HUNT_TITLES), { T }), fill(r.pick(HUNT_BLURBS), { N: n, T }), tier,
        [{ kind: 'kill', count: n, monsterType: t, label: `Defeat ${n} ${plural(n, shown)}`, p: home?.p }], R.hunt(n), town);
    }
    case 'explore': {
      const s = c.take(c.sights);
      if (s) {
        return quest(id, 'board', 'explore', `Visit ${sight(s)}`, fill(r.pick(EXPLORE_BLURBS), { P: sight(s) }), tier,
          [{ kind: 'landmark', count: 1, targetId: s.id, label: `Reach ${sight(s)}`, p: s.p }], R.explore(), town);
      }
      const g = c.neighbour();
      if (!g) return null;
      return quest(id, 'board', 'explore', `News from ${g.name}`, fill(r.pick(EXPLORE_BLURBS), { P: g.name }), tier,
        [{ kind: 'region', count: 1, regionId: g.id, label: `Enter ${g.name}`, p: g.p }], R.explore(), town);
    }
    case 'clear':
    case 'rescue': {
      const d = c.take(c.dungeons);
      if (!d) return null;
      const rescue = kind === 'rescue';
      return quest(id, 'board', kind, rescue ? `Lost in ${d.name.replace(/^The /, 'the ')}` : fill(r.pick(CLEAR_TITLES), { P: d.name }),
        rescue ? fill(r.pick(RESCUE_BLURBS), { P: d.name }) : `Something has moved into ${d.name}. Delve it and clear out the treasure room.`, tier,
        [{ kind: 'dungeon', count: 1, targetId: d.id, label: `Clear ${d.name}`, p: d.p }], R.clear(), town);
    }
    case 'escort': {
      const s = c.take(c.sights);
      if (!s) return null;
      const n = 4 + r.int(0, 3);
      return quest(id, 'board', 'escort', `See the Pilgrim to ${sight(s).replace(/^The /, 'the ')}`,
        `A pilgrim with a very large hat wants to see ${sight(s)} before they die. They are thirty-one. Keep them safe there and on the road after.`, tier,
        [{ kind: 'landmark', count: 1, targetId: s.id, label: `Escort the pilgrim to ${sight(s)}`, p: s.p },
          { kind: 'kill', count: n, label: `Defeat ${n} foes on the road` }], R.escort(), town);
    }
    case 'deliver': {
      const t = c.take(c.towns);
      if (!t) return null;
      return quest(id, 'board', 'deliver', `Letters for ${t.name}`, fill(r.pick(DELIVER_BLURBS), { P: t.name }), tier,
        [{ kind: 'town', count: 1, targetId: t.id, label: `Arrive at ${t.name}`, p: t.p }], R.deliver(dist(town.p, t.p)), town);
    }
    case 'bounty': {
      const big = r.next() < 0.3;
      if (big) {
        const kraken = r.next() < 0.5;
        const name = kraken ? 'Kraken' : 'Ghost Whale';
        return quest(id, 'board', 'bounty', `Bounty: the ${name}`, kraken
          ? 'The harbourmaster is tired of losing rowing boats to tentacles. Defeat a Kraken at sea.'
          : 'A whale as pale as the moon has been seen off the coast, and it goes straight through the nets. Defeat a Ghost Whale.', tier,
          [{ kind: 'sea_kill', count: 1, monsterType: kraken ? 'kraken' : 'ghost', label: `Defeat a ${name}` }], R.bounty(true), town);
      }
      const n = 4 + r.int(0, 4);
      return quest(id, 'board', 'bounty', 'Clear the Shipping Lane', `The fishing fleet stays in port until someone deals with ${n} sea monsters. Bring a towel.`, tier,
        [{ kind: 'sea_kill', count: n, label: `Defeat ${n} sea monsters` }], R.bounty(false), town);
    }
    case 'salvage': {
      const w = c.take(c.wrecks);
      return quest(id, 'board', 'salvage', w ? `Salvage the ${w.name.replace(/^Wreck of the /, '')}` : 'Salvage Rights',
        w ? `The ${w.name.replace(/^Wreck of the /, '')} went down with a strongbox. The owners would like it back, and will pay.`
          : 'Any wreck, any reef. The salvage guild pays for whatever you haul up.', tier,
        [w ? { kind: 'wreck', count: 1, targetId: w.id, label: `Open the ${w.name}`, p: w.p } : { kind: 'wreck', count: 1, label: 'Open a wreck\'s chest' }], R.salvage(), town);
    }
    case 'voyage': {
      const d = 120 + r.int(0, 4) * 20;
      return quest(id, 'board', 'voyage', 'Carry the Mail Across', `A mail sack for any port across the water. "Across" means at least ${d} tiles of open sea.`, tier,
        [{ kind: 'ocean', count: 1, minDistance: d, label: `Cross ${d}+ tiles of ocean` },
          { kind: 'town', count: 1, port: true, notId: town.townId, label: 'Arrive at another port' }], R.voyage(), town);
    }
  }
  return null;
}

// ---- dailies and weeklies -----------------------------------------------------------------
interface Template { type: string; active: boolean; make: (r: Rng) => { title: string; blurb: string; step: Objective } }

const DAILY: Template[] = [
  { type: 'slayer', active: false, make: r => { const n = 20 + r.int(0, 4) * 5; return { title: 'Daily: Busy Blades', blurb: 'Keep the roads safe.', step: { kind: 'kill', count: n, label: `Defeat ${n} foes` } }; } },
  { type: 'wanderer', active: false, make: r => { const n = 300 + r.int(0, 3) * 100; return { title: 'Daily: Long Walk', blurb: 'Stretch those legs.', step: { kind: 'travel', count: n, label: `Travel ${n} tiles` } }; } },
  { type: 'discoverer', active: false, make: r => { const n = 2 + r.int(0, 2); return { title: 'Daily: New Horizons', blurb: 'Find places you have never been.', step: { kind: 'discover', count: n, label: `Discover ${n} new places` } }; } },
  { type: 'townsfolk', active: false, make: r => { const n = 2 + r.int(0, 1); return { title: 'Daily: Pass the Gossip', blurb: 'Fast travel counts. Gossip is gossip.', step: { kind: 'town', count: n, distinct: true, label: `Visit ${n} different towns or ports` } }; } },
  { type: 'delver', active: true, make: () => ({ title: 'Daily: Down and Back', blurb: 'Any dungeon or wreck will do.', step: { kind: 'clear', count: 1, label: 'Clear a dungeon or a wreck' } }) },
  { type: 'sailor', active: true, make: r => { const n = 3 + r.int(0, 2); return { title: 'Daily: Sea Legs', blurb: 'Out on the water, things bite.', step: { kind: 'sea_kill', count: n, label: `Defeat ${n} sea monsters` } }; } },
];
const WEEKLY: Template[] = [
  { type: 'slayer', active: false, make: r => { const n = 250 + r.int(0, 4) * 50; return { title: 'Weekly: The Long Hunt', blurb: 'A week of honest work.', step: { kind: 'kill', count: n, label: `Defeat ${n} foes` } }; } },
  { type: 'wanderer', active: false, make: r => { const n = 2500 + r.int(0, 5) * 250; return { title: 'Weekly: Around the Bend', blurb: 'Then the next bend.', step: { kind: 'travel', count: n, label: `Travel ${n} tiles` } }; } },
  { type: 'discoverer', active: false, make: r => { const n = 10 + r.int(0, 4); return { title: 'Weekly: Fill the Map', blurb: 'Pell will be delighted.', step: { kind: 'discover', count: n, label: `Discover ${n} new places` } }; } },
  { type: 'guardian', active: true, make: () => ({ title: 'Weekly: Giant Slayer', blurb: 'Every region has one. Pick a fair fight.', step: { kind: 'boss', count: 1, label: 'Defeat a guardian' } }) },
  { type: 'voyager', active: true, make: r => { const d = 150 + r.int(0, 3) * 50; return { title: 'Weekly: Over the Horizon', blurb: 'Leave the coast behind.', step: { kind: 'ocean', count: 1, minDistance: d, label: `Cross ${d}+ tiles of ocean` } }; } },
  { type: 'delver', active: true, make: () => ({ title: 'Weekly: Treasure Rooms', blurb: 'Dungeons or wrecks, three of them.', step: { kind: 'clear', count: 3, label: 'Clear 3 dungeons or wrecks' } }) },
];

function pickTemplates(r: Rng, pool: Template[], n: number, maxActive: number) {
  const left = [...pool];
  const out: Template[] = [];
  let active = 0;
  while (out.length < n && left.length) {
    const t = left.splice(Math.floor(r.next() * left.length), 1)[0];
    if (t.active && active >= maxActive) continue;
    if (t.active) active++;
    out.push(t);
  }
  return out;
}

export function generateDailies(seed: number, day: number): Quest[] {
  const r = rng(periodSeed(seed, 'daily', day));
  return pickTemplates(r, DAILY, 3, 1).map((t, k) => {
    const m = t.make(r);
    return quest(`d:${day}:${k}`, 'daily', t.type, m.title, m.blurb, 0, [m.step], { xpMin: 4, goldMin: 4 });
  });
}

export function generateWeeklies(seed: number, week: number): Quest[] {
  const r = rng(periodSeed(seed, 'weekly', week));
  return pickTemplates(r, WEEKLY, 2, 1).map((t, k) => {
    const m = t.make(r);
    return quest(`w:${week}:${k}`, 'weekly', t.type, m.title, m.blurb, 0, [m.step], { xpMin: 15, goldMin: 15, gearTier: 0 });
  });
}

export { quest as makeQuest };
