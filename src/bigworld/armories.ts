// Armories as real town shops (t381u). Todd: "You start out the game knowing about the first armory
// where you can get level one weapons. Once you visit the first armory, then you'll know about the
// second armory ... You would actually have to go there and buy them."
//
// Armory N is a town (not a hamlet: hamlets have no armory building) in the lands where Tier N gear
// comes into reach (tierCap(danger) === N), close to the main story's road round the globe, so
// the party passes it on its journey. Armory 1 is home (or the nearest proper town to it). The pick
// is a pure function of the world seed (cached), so saves keep only the known / visited tiers.
import { buyAt, MAX_TIER, tierCap, tierCost, uneff, type Game } from '../economy';
import { homeOf, placeDanger, placesOf, storyPath, type Place } from './places';
import { planet } from './gen';
import { roadStops, storyRoute } from './story-route';
import { angle, type V3 } from './sphere';

export interface Armory { tier: number; place: Place }

const cache = new Map<number, Armory[]>();

/** Danger where Tier N first comes into reach (tierCap = 1 + floor(eff * 0.8)). */
export const bandStart = (tier: number) => uneff((tier - 1) / 0.8);

// Any town or port (an armory hamlet gets its armory building: town-gen plan.armory).
const shops = (q: Place) => q.kind === 'town' || q.kind === 'port';

/** The armory towns of a world, Tier 1..8. */
export function armoriesOf(seed: number): Armory[] {
  const hit = cache.get(seed);
  if (hit) return hit;
  const all = placesOf(seed).filter(shops), home = homeOf(seed), spawn = planet(seed).spawn;
  // How far off the story's road a town lies (radians, at its own distance from home): none for one of the
  // road's own stops, past the last tier's (the road comes to the tiers in order).
  const stops = new Map(storyRoute(seed).flatMap(roadStops).map((q, i) => [q.id, i]));
  let reached = -1;
  const off = (q: Place) => (stops.get(q.id) ?? -1) > reached ? 0 : 0.4 + 2 * angle(q.p, storyPath(seed, angle(q.p, spawn) / Math.PI));
  const used = new Set<string>();
  const out: Armory[] = [];
  for (let tier = 1; tier <= MAX_TIER; tier++) {
    let best: Place | null = null, bs = Infinity;
    if (tier === 1) {
      best = shops(home) ? home : all.reduce<Place | null>((b, q) => !b || angle(q.p, home.p) < angle(b.p, home.p) ? q : b, null);
    } else {
      const lo = bandStart(tier), hi = bandStart(tier + 1);
      for (const q of all) {
        if (used.has(q.id) || q.story) continue;
        const d = placeDanger(seed, q);
        // The far lands top out at ring Lv 60 (danger ~9.05) and few towns stand beyond Lv 55: the last tier takes the
        // hardest town there is (Tier 7's reach), nearest the band's start.
        if (tierCap(d) < Math.min(tier, 7)) continue;
        // In the band (just inside it is best), by the story's road; past the band only as a fallback.
        const s = Math.abs(d - (lo + 0.25 * (hi - lo))) + (d >= hi ? 3 + (d - hi) : 0) + off(q);
        if (s < bs) { bs = s; best = q; }
      }
    }
    if (!best) break;
    used.add(best.id);
    reached = Math.max(reached, stops.get(best.id) ?? -1);
    out.push({ tier, place: best });
  }
  cache.set(seed, out);
  return out;
}

export const armoryAt = (seed: number, id: string) => armoriesOf(seed).find(a => a.place.id === id) ?? null;
export const armoryOf = (seed: number, tier: number) => armoriesOf(seed).find(a => a.tier === tier) ?? null;

/** Shopkeeper greeting for armory N (FF-style). */
export function keeperLine(tier: number, first: boolean) {
  const lines = [
    'Welcome! Simple steel, but honest. Every hero starts somewhere.',
    'Fresh from the forge! Better than what you carry, I promise.',
    'Mountain iron, hammered cold. Take a look!',
    'Dwarven work. They don’t make many of these.',
    'Elven-light blades and mail. Mind the edges!',
    'Starsteel, from the far kingdoms. Few walk this far.',
    'Relics of the old wars, restored. Choose well.',
    'Forged at the edge of the world. Nothing finer exists.',
  ];
  return (first ? 'New stock! ' : '') + lines[Math.max(0, Math.min(lines.length - 1, tier - 1))];
}

/** What armory N sells this party: every row below Tier N, priced for every tier step (the level is kept). */
export function armoryStock(g: Game, tier: number, discount = 0) {
  return g.gear.map((row, slot) => ({ slot, tier, price: discounted(tierCost(slot, row, tier), discount) })).filter(x => g.gear[x.slot].tier < tier);
}
/** A price less a town's reputation discount (town-life.ts repDiscount, at most 12 %). */
export const discounted = (price: number, discount = 0) => Math.max(1, Math.ceil(price * (1 - Math.max(0, Math.min(0.12, discount)))));

/** Auto-buy (optional idle setting): the affordable stock, cheapest first. Returns the rows bought. */
export function autoBuy(g: Game, tier: number, discount = 0) {
  const bought: number[] = [];
  for (;;) {
    const best = armoryStock(g, tier, discount).filter(x => x.price <= g.gold).sort((a, b) => a.price - b.price)[0];
    if (!best || !buyAt(g, best.slot, tier, discount)) return bought;
    bought.push(best.slot);
  }
}

// ---- Armories on the main quest (Todd, 2026-12-11) ----------------------------------------------
// "While you're doing the quest, your next quest objective will be to visit the next level armory
// ... so people don't go through the game and totally miss one of the armories." Each main quest
// owns the armories in its own stops, and any off the road no farther out than its farthest stop; the last quest takes whatever is left, so the chain walks into every armory,
// Tier 1 to 8, in order. The quest engine inserts 'armory' steps for these (quests/engine.ts).

/** Fraction of the way round to the antipode (0 home … 1 antipode); story-route.ts wayRound. */
const wayOf = (seed: number, p: V3) => angle(planet(seed).spawn, p) / Math.PI;
const owners = new Map<number, number[][]>();

/**
 * The armory tiers each main quest leads past: `stops[k]` are the places of quest k+1 in
 * walking order (story-route.ts legStops). Tiers are handed out in order, so the concatenation is always 1..8.
 */
export function storyArmories(seed: number, stops: V3[][]): number[][] {
  const key = seed * 31 + stops.length;
  const hit = owners.get(key);
  if (hit) return hit;
  const arms = armoriesOf(seed), out: number[][] = stops.map(() => []);
  const legOf = (p: V3) => stops.findIndex(ps => ps.some(q => angle(p, q) < 1e-9));
  let t = 0;
  stops.forEach((ps, k) => {
    const far = Math.max(0, ...ps.map(p => wayOf(seed, p)));
    const last = k === stops.length - 1;
    for (; t < arms.length; t++) {
      const p = arms[t].place.p, leg = legOf(p);
      if (!last && (leg >= 0 ? leg > k : wayOf(seed, p) > far + 0.002)) break;
      out[k].push(arms[t].tier);
    }
  });
  owners.set(key, out);
  return out;
}

/** The objective line for an armory step. */
export const armoryStepLabel = (tier: number, town: string) => `Visit the Tier ${tier} armory in ${town}`;

/** "2 days' walk", "5 hours' walk", "under an hour's walk". */
export function walkText(seconds: number) {
  const h = seconds / 3600;
  if (h < 1) return 'under an hour’s walk';
  if (h < 36) { const n = Math.round(h); return n === 1 ? '1 hour’s walk' : `${n} hours’ walk`; }
  const d = Math.round(h / 24);
  return d === 1 ? '1 day’s walk' : `${d} days’ walk`;
}

/** The Heroes screen's pointer to the next armory: "Tier 3 armory: Duskport, 2 days' walk". */
export function armoryHintText(next: Armory | null, walkSeconds: number) {
  if (!next) return { title: 'Every armory visited', detail: 'Tier 8 is the finest steel there is. Keep upgrading levels here.' };
  return {
    title: `Tier ${next.tier} armory: ${next.place.name}, ${walkText(walkSeconds)}`,
    detail: `Better gear is sold there, not here. The main quest leads you past it: step inside to shop (your levels are kept).`,
  };
}
