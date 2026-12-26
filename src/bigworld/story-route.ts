// The main story's route (design §12): for each main quest in pacing.ts LEGS, the place it ends at
// (a tutorial town / castle / cave, a dungeon about s of the way to the antipode, or the
// Starforge), the town that gives it and the stops on the way. Deterministic per seed and cached: the
// same seed always walks the same road. The long legs wind round the whole globe (places.ts storyPath),
// each one meaningfully closer to the antipode than the last.
import { planet } from './gen';
import { LEGS, type LegSpec } from './pacing';
import { homeOf, placesOf, STARFORGE_ID, storyBearing, storyPath, type Place, type PlaceKind } from './places';
import { angle, RADIUS, type V3 } from './sphere';

export interface RouteLeg {
  spec: LegSpec;
  /** Places the road leads through on the way to the giver and the site (the leg's first stops). */
  via: Place[];
  /** The last leg only: the big towns round the Starforge (forgeTowns), walked after via and before the giver. */
  ring?: Place[];
  site: Place; giver: Place;
}

const SITE_KINDS = new Set<PlaceKind>(['dungeon', 'cave', 'tower', 'volcano', 'ruins']);
const TOWN_KINDS = new Set<PlaceKind>(['town', 'port', 'castle']);
const VIA_KINDS = new Set<PlaceKind>(['town', 'port', 'castle', 'shrine', 'tower', 'ruins']);
const routes = new Map<number, RouteLeg[]>(), straight = new Map<number, RouteLeg[]>();

/** Point `tiles` along the great circle from p toward the unit tangent f. */
function along(p: V3, f: V3, tiles: number): V3 {
  const t = tiles / RADIUS, c = Math.cos(t), s = Math.sin(t);
  const q: V3 = [p[0] * c + f[0] * s, p[1] * c + f[1] * s, p[2] * c + f[2] * s];
  const l = Math.hypot(...q);
  return [q[0] / l, q[1] / l, q[2] / l];
}

/**
 * The road of before 2026-12-22, straight to the antipode. Only the ring camps still stand along it
 * (camps.ts): a save keeps its camps by their order in that list, so they must not move.
 */
export function straightRoute(seed: number): RouteLeg[] {
  const hit = straight.get(seed);
  if (hit) return hit;
  const all = placesOf(seed), home = homeOf(seed), spawn = planet(seed).spawn, f = storyBearing(seed);
  const sOf = (q: Place) => angle(spawn, q.p) / Math.PI;
  const tutorial = all.filter(q => q.story === 'tutorial');
  const used = new Set<string>([home.id]);
  const out: RouteLeg[] = [];
  let prevS = 0;
  for (const spec of LEGS) {
    let site: Place | undefined;
    if (spec.site === 'final') site = all.find(q => q.id === STARFORGE_ID);
    else if (spec.tiles !== undefined) {
      const kind: PlaceKind = spec.site === 'town' ? 'town' : spec.site === 'castle' ? 'castle' : 'cave';
      site = tutorial.find(q => q.kind === kind);
    } else {
      // The dungeon nearest the leg's point on the story road, farther out than the last leg (the
      // band widens until one fits; a near-home leg may also take a tower, cave or ruin).
      const target = along(spawn, f, spec.s! * Math.PI * RADIUS);
      for (let widen = 1; !site && widen < 64; widen *= 2) {
        const lo = Math.max(prevS + 0.002, spec.s! - 0.25 * spec.s! * widen), hi = spec.s! + (0.25 * spec.s! + 0.004) * widen;
        let bd = Infinity;
        for (const q of all) {
          if (!SITE_KINDS.has(q.kind) || q.story || used.has(q.id)) continue;
          const s = sOf(q);
          if (s < lo || s > hi) continue;
          const d = angle(target, q.p);
          if (d < bd) { bd = d; site = q; }
        }
      }
    }
    site ??= all.find(q => q.id === STARFORGE_ID)!;
    used.add(site.id);
    const ss = sOf(site);
    // The giver: home for the tutorial. Else a town, port or castle on the way from the last leg
    // (small detour); on a report-back leg, the town nearest the site, ahead of it if need be (the
    // party clears the dungeon first, then carries the news there).
    let giver = home;
    if (spec.tiles === undefined) {
      const from = out.length ? (out[out.length - 1].spec.ret ? out[out.length - 1].giver.p : out[out.length - 1].site.p) : home.p;
      const direct = angle(from, site.p);
      let bd = Infinity;
      for (const q of all) {
        if (!TOWN_KINDS.has(q.kind) || q.story || q.home || used.has(q.id)) continue;
        if (sOf(q) > ss + (spec.ret ? 0.08 : 0.01)) continue;
        const near = angle(q.p, site.p), detour = angle(from, q.p) + near - direct;
        const d = spec.ret ? near : detour * 2 + near * 0.5;
        if (d < bd) { bd = d; giver = q; }
      }
      used.add(giver.id);
    }
    out.push({ spec, via: [], site, giver });
    prevS = Math.max(prevS, ss);
  }
  straight.set(seed, out);
  return out;
}

/** The road's stops are at most about this far apart (radians): the walk between two is straight, so they keep it to the spiral. */
const STOP_GAP = 35 * Math.PI / 180;

/** Length of the spiral from s = a to b (radians). */
function pathLength(seed: number, a: number, b: number) {
  let l = 0, p = storyPath(seed, a);
  for (let k = 1; k <= 24; k++) { const q = storyPath(seed, a + (b - a) * k / 24); l += angle(p, q); p = q; }
  return l;
}

/** Big towns this near the Starforge (radians) are all visited before it, and never fewer than FORGE_TOWNS_MIN of the nearest. */
export const FORGE_TOWNS_R = 30 * Math.PI / 180, FORGE_TOWNS_MIN = 3;

/** The big towns round the Starforge (Todd 2026-12-26): towns, cities and ports, not hamlets, nearest first. */
export function forgeTowns(seed: number): Place[] {
  const all = placesOf(seed), forge = all.find(q => q.id === STARFORGE_ID)!;
  return all.filter(q => (q.kind === 'town' || q.kind === 'port') && q.tier !== 'hamlet' && !q.home && !q.story)
    .map(q => ({ q, d: angle(q.p, forge.p) }))
    .sort((a, b) => a.d - b.d)
    .filter((x, i) => i < FORGE_TOWNS_MIN || x.d <= FORGE_TOWNS_R)
    .map(x => x.q);
}

/** The towns in a short walking order from `from` to `to`: nearest first, then untangled (2-opt). */
function tour(towns: Place[], from: V3, to: V3): Place[] {
  const left = [...towns], out: Place[] = [];
  for (let at = from; left.length;) {
    let k = 0;
    for (let j = 1; j < left.length; j++) if (angle(at, left[j].p) < angle(at, left[k].p)) k = j;
    out.push(...left.splice(k, 1));
    at = out[out.length - 1].p;
  }
  for (let better = true; better;) {
    better = false;
    for (let i = 0; i < out.length - 1; i++) for (let j = i + 1; j < out.length; j++) {
      const a = i ? out[i - 1].p : from, b = j < out.length - 1 ? out[j + 1].p : to;
      if (angle(a, out[j].p) + angle(out[i].p, b) < angle(a, out[i].p) + angle(out[j].p, b) - 1e-9) {
        out.splice(i, j - i + 1, ...out.slice(i, j + 1).reverse());
        better = true;
      }
    }
  }
  return out;
}

/** The story's stops for a world, along the spiral from home to the Starforge (places.ts storyPath). */
export function storyRoute(seed: number): RouteLeg[] {
  const hit = routes.get(seed);
  if (hit) return hit;
  const all = placesOf(seed), home = homeOf(seed), spawn = planet(seed).spawn;
  const forge = all.find(q => q.id === STARFORGE_ID)!;
  const sOf = (q: Place) => angle(spawn, q.p) / Math.PI;
  const used = new Set<string>([home.id]);
  /** The unused place of these kinds nearest p, farther out than lo and (if any is) nearer in than hi. A stop on the way is a town for choice: it may have an armory (armories.ts). */
  const nearest = (kinds: Set<PlaceKind>, p: V3, lo: number, hi: number): Place | undefined => {
    let best: Place | undefined, bd = Infinity;
    for (const q of all) {
      if (!kinds.has(q.kind) || q.story || used.has(q.id)) continue;
      const s = sOf(q), d = angle(p, q.p) + (s <= lo || s >= hi ? 10 : 0) + (kinds === VIA_KINDS && !TOWN_KINDS.has(q.kind) ? 0.12 : 0);
      if (d < bd) { bd = d; best = q; }
    }
    if (best) used.add(best.id);
    return best;
  };
  const out: RouteLeg[] = [];
  let prevS = 0;
  for (const spec of LEGS) {
    if (spec.tiles !== undefined) {
      const kind: PlaceKind = spec.site === 'town' ? 'town' : spec.site === 'castle' ? 'castle' : 'cave';
      const site = all.find(q => q.story === 'tutorial' && q.kind === kind) ?? forge;
      used.add(site.id);
      out.push({ spec, via: [], site, giver: home });
      prevS = Math.max(prevS, sOf(site));
      continue;
    }
    const to = spec.s!, slack = Math.min(0.06, to * 0.25);
    const site = spec.site === 'final' ? forge : nearest(SITE_KINDS, storyPath(seed, to), Math.max(prevS, to - slack), to + slack) ?? forge;
    const end = sOf(site), n = Math.max(2, Math.ceil(pathLength(seed, prevS, end) / STOP_GAP)), via: Place[] = [];
    // The stops between: any sight on the road, the last a town that gives the quest. On a report-back
    // leg the giver is the town nearest the site instead (the party clears it first, then carries the news there).
    let giver: Place | undefined, lo = prevS;
    for (let k = 1; k < n; k++) {
      const last = k === n - 1 && !spec.ret;
      const q = nearest(last ? TOWN_KINDS : VIA_KINDS, storyPath(seed, prevS + (end - prevS) * k / n), lo, end);
      if (!q) continue;
      if (last) giver = q; else via.push(q);
      lo = Math.max(lo, sOf(q));
    }
    giver ??= nearest(TOWN_KINDS, site.p, Math.max(prevS, end - 0.05), end + 0.08) ?? home;
    const leg: RouteLeg = { spec, via, site, giver };
    if (spec.site === 'final') {
      // Any big town an earlier leg stops at has been visited by now.
      const prev = out[out.length - 1], from = via[via.length - 1] ?? (prev?.spec.ret ? prev.giver : prev?.site) ?? home;
      leg.ring = tour(forgeTowns(seed).filter(q => !used.has(q.id)), from.p, giver.p);
    }
    out.push(leg);
    prevS = Math.max(prevS, end);
  }
  routes.set(seed, out);
  return out;
}

/** Where a leg's road goes, in walking order: the stops on the way, its giver and its site (the giver last on a report-back leg). */
export const legStops = (l: RouteLeg): Place[] => l.spec.ret ? [...l.via, l.site, l.giver] : [...l.via, ...(l.ring ?? []), l.giver, l.site];
/** The same without the round of towns by the Starforge: what the armories are picked by (armories.ts), so theirs stay where saves know them. */
export const roadStops = (l: RouteLeg): Place[] => legStops({ ...l, ring: undefined });

/** Fraction of the way to the antipode (0 home … 1 antipode) of a point. */
export const wayRound = (seed: number, p: V3) => angle(planet(seed).spawn, p) / Math.PI;
