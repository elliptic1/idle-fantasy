// Armories as real town shops (t381u). Todd: "You start out the game knowing about the first armory
// where you can get level one weapons. Once you visit the first armory, then you'll know about the
// second armory ... You would actually have to go there and buy them."
//
// Armory N is a town (not a hamlet: hamlets have no armory building) in the lands where Tier N gear
// comes into reach (tierCap(danger) === N), leaning toward the main story's way out from home, so
// the party passes it on its journey. Armory 1 is home (or the nearest proper town to it). The pick
// is a pure function of the world seed (cached), so saves keep only the known / visited tiers.
import { buyAt, MAX_TIER, tierCap, tierCost, uneff, type Game } from '../economy';
import { homeOf, placeDanger, placesOf, storyBearing, type Place } from './places';
import { planet } from './gen';
import { angle, dot, norm, type V3 } from './sphere';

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
  const way = storyBearing(seed);
  // How much a place lies along the story's way out (1 = straight ahead from home).
  const along = (p: V3) => { const t = norm([p[0] - spawn[0] * dot(p, spawn), p[1] - spawn[1] * dot(p, spawn), p[2] - spawn[2] * dot(p, spawn)] as V3); return dot(t, way); };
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
        if (tierCap(d) < tier) continue;
        // In the band (just inside it is best), along the way out; past the band only as a fallback.
        const s = Math.abs(d - (lo + 0.25 * (hi - lo))) + (d >= hi ? 3 + (d - hi) : 0) + (1 - along(q.p)) * 0.6;
        if (s < bs) { bs = s; best = q; }
      }
    }
    if (!best) break;
    used.add(best.id);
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
export function armoryStock(g: Game, tier: number) {
  return g.gear.map((row, slot) => ({ slot, tier, price: tierCost(slot, row, tier) })).filter(x => g.gear[x.slot].tier < tier);
}

/** Auto-buy (optional idle setting): the affordable stock, cheapest first. Returns the rows bought. */
export function autoBuy(g: Game, tier: number) {
  const bought: number[] = [];
  for (;;) {
    const best = armoryStock(g, tier).filter(x => x.price <= g.gold).sort((a, b) => a.price - b.price)[0];
    if (!best || !buyAt(g, best.slot, tier)) return bought;
    bought.push(best.slot);
  }
}
