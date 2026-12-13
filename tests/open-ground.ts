// Huge landmarks (2026-12-13): a new game starts beside the home town, now a walled town ~42 tiles across
// whose walls stand ~8 tiles off the start. Tests of open-ground behaviour (turning, fleeing, holding a
// heading) start the party 60 tiles out the other way instead, where nothing built is in the way.
import type * as E from '../src/economy';
import { BLOCKED, planet, terrain, WATER } from '../src/bigworld/gen';
import { homeOf } from '../src/bigworld/places';
import { freshWorld } from '../src/bigworld/migrate';
import { tangent, turn, walk, type V3 } from '../src/bigworld/sphere';

/** Put a new game's party on open ground away from the home town (before the World is made). */
export function openGround(g: E.Game, tiles = 60) {
  const spawn = planet(g.seed).spawn, home = homeOf(g.seed).p;
  const away = tangent(spawn, [spawn[0] - home[0], spawn[1] - home[1], spawn[2] - home[2]]);
  const open = (p: V3) => {
    for (let a = 0; a < 12; a++) for (const r of [0, 3, 6, 9]) {
      const t = terrain(g.seed, walk(p, turn(p, away, a * Math.PI / 6), r).p);
      if (BLOCKED[t] || WATER[t]) return false;
    }
    return true;
  };
  for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const s = walk(spawn, turn(spawn, away, a), tiles);
    if (!open(s.p)) continue;
    g.world ??= freshWorld(g.seed);
    g.world.p = s.p; g.world.f = s.f;
    return s.p;
  }
  throw new Error(`no open ground ${tiles} tiles from seed ${g.seed}'s start`);
}
