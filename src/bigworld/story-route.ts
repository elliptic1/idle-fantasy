// The main story's route (design §12): for each main quest in pacing.ts LEGS, the place it ends at
// (a tutorial town / castle / cave, a dungeon about s of the way to the antipode, or the
// Starforge) and the town that gives it. Deterministic per seed and cached: the same seed always
// walks the same road. Long legs follow the story bearing (places.ts storyBearing), each one
// meaningfully closer to the antipode than the last.
import { planet } from './gen';
import { LEGS, type LegSpec } from './pacing';
import { homeOf, placesOf, STARFORGE_ID, storyBearing, type Place, type PlaceKind } from './places';
import { angle, RADIUS, type V3 } from './sphere';

export interface RouteLeg { spec: LegSpec; site: Place; giver: Place }

const SITE_KINDS = new Set<PlaceKind>(['dungeon', 'cave', 'tower', 'volcano', 'ruins']);
const TOWN_KINDS = new Set<PlaceKind>(['town', 'port', 'castle']);
const routes = new Map<number, RouteLeg[]>();

/** Point `tiles` along the great circle from p toward the unit tangent f. */
function along(p: V3, f: V3, tiles: number): V3 {
  const t = tiles / RADIUS, c = Math.cos(t), s = Math.sin(t);
  const q: V3 = [p[0] * c + f[0] * s, p[1] * c + f[1] * s, p[2] * c + f[2] * s];
  const l = Math.hypot(...q);
  return [q[0] / l, q[1] / l, q[2] / l];
}

export function storyRoute(seed: number): RouteLeg[] {
  const hit = routes.get(seed);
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
    out.push({ spec, site, giver });
    prevS = Math.max(prevS, ss);
  }
  routes.set(seed, out);
  return out;
}

/** Fraction of the way to the antipode (0 home … 1 antipode) of a point. */
export const wayRound = (seed: number, p: V3) => angle(planet(seed).spawn, p) / Math.PI;
