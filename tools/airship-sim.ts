// Airship sanity sim (Todd 2026-12-11, airship.ts): a party with the airship travels the second half of
// the main story (from the airship's quest on) for a few seeds, planning each trip as the idle AI does,
// and reports how much of the way is walked (the walk back to the parked airship and the walk in from
// the landing) against flown.
//
//   npx tsx tools/airship-sim.ts [seed ...]      (default seeds 7 1337 4242)
//
// Two measures per seed: the planner's legs (chained: the party starts each trip where the last one
// ended, the airship parked where it last landed), and a coarse offline run of the same stops
// (offline.ts, fights and all) for the flights and walking it really did.
import * as E from '../src/economy';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { homeOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, type V3 } from '../src/bigworld/sphere';
import { storyRoute } from '../src/bigworld/story-route';
import { parkNear, planTrip } from '../src/bigworld/airship';
import { AIR_SPEED, type Vehicles } from '../src/bigworld/water';
import { AIRSHIP_LEG } from '../src/bigworld/vehicle-quests';

const seeds = process.argv.slice(2).map(Number).filter(Number.isFinite);
const ALL: Vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
const pct = (a: number, b: number) => b > 0 ? `${(100 * a / b).toFixed(1)}%` : '-';
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

let gWalk = 0, gFly = 0, gWalkT = 0, gFlyT = 0, gTrips = 0, gFlown = 0;
for (const seed of seeds.length ? seeds : [7, 1337, 4242]) {
  const route = storyRoute(seed);
  const stops = route.slice(AIRSHIP_LEG - 1).flatMap(l => [l.giver, l.site]).filter((q, i, a) => i === 0 || a[i - 1].id !== q.id);
  let pos = stops[0].p, parked: V3 = parkNear(seed, pos, ALL) ?? pos;
  console.log(`\n== seed ${seed}: ${stops.length} stops from main quest ${AIRSHIP_LEG} (${stops[0].name}) ==`);
  let walkT = 0, flyT = 0, walkBack = 0, walkIn = 0, flights = 0;
  for (const q of stops.slice(1)) {
    const t = planTrip(seed, pos, q.p, parked, ALL);
    const legs = t.legs.map(l => `${l.mode} ${Math.round(l.tiles)}`).join(' + ');
    console.log(`${q.kind.padEnd(8)} ${q.name.padEnd(26)} ${t.fly ? 'FLY ' : 'WALK'} ${legs}${t.why ? `  (${t.why})` : ''}`);
    for (const [i, l] of t.legs.entries()) {
      if (l.mode === 'fly') flyT += l.tiles;
      else { walkT += l.tiles; if (t.fly && i === 0 && t.legs.length > 1 && t.legs[1].mode === 'fly') walkBack += l.tiles; else if (t.fly) walkIn += l.tiles; }
    }
    if (t.fly) { flights++; parked = t.land!; }
    pos = q.p;
  }
  const total = walkT + flyT;
  // Time: walking ~1x pace (plus the fights on the way), flying AIR_SPEED x.
  const walkTime = walkT, flyTime = flyT / AIR_SPEED;
  console.log(`planner: ${flights} flights; walked ${Math.round(walkT)} tiles (back to the airship ${Math.round(walkBack)}, in from landings ${Math.round(walkIn)}), flew ${Math.round(flyT)}`);
  console.log(`walking-leg share: ${pct(walkT, total)} of the distance, ${pct(walkTime, walkTime + flyTime)} of the travel time`);
  gWalk += walkT; gFly += flyT; gWalkT += walkTime; gFlyT += flyTime; gTrips += stops.length - 1;

  // The same stops through the offline walk (coarse), one absence per stop.
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  g.heroes.forEach(h => h.level = 999);   // strong enough for the far side: this sim is about travel, not fights
  g.gear.forEach(r => { r.tier = 8; });
  g.world.vehicles = { ...ALL };
  g.world.p = stops[0].p; g.world.f = tangent(stops[0].p, stops[1].p);
  g.world.airship = { p: parkNear(seed, stops[0].p, ALL) ?? stops[0].p };
  let oWalk = 0, oFly = 0, oFlights = 0, arrived = 0;
  for (const q of stops.slice(1)) {
    g.world.dest = { id: q.id, name: q.name, p: q.p };
    const r = offlineWalk(g, 14 * 86400, 1e12, Infinity, { coarse: true });
    oFly += r.flown ?? 0; oWalk += r.walked - (r.flown ?? 0); oFlights += r.flights ?? 0;
    const ok = r.arrived === q.name || tiles(g.world.p, q.p) < 80;
    if (ok) arrived++;
    console.log(`  offline -> ${q.name}: ${ok ? 'arrived' : `short by ${Math.round(tiles(g.world.p, q.p))} tiles${r.halted ? ` (${r.halted})` : ''}${r.stuck ? ` stuck near ${r.stuck}` : ''}${r.wipes ? `, ${r.wipes} wipes` : ''}`}; flights ${r.flights ?? 0}, flew ${Math.round(r.flown ?? 0)}, walked ${Math.round(r.walked - (r.flown ?? 0))}`);
    g.world.p = q.p; g.world.dest = undefined; g.world.flight = undefined;
  }
  gFlown += oFly;
  console.log(`offline: reached ${arrived}/${stops.length - 1}; ${oFlights} flights; walked ${Math.round(oWalk)} tiles, flew ${Math.round(oFly)}; walking share ${pct(oWalk, oWalk + oFly)} of the distance`);
}
console.log(`\nALL: ${gTrips} trips; walking-leg share ${pct(gWalk, gWalk + gFly)} of the distance, ${pct(gWalkT, gWalkT + gFlyT)} of the travel time`);
void homeOf; void gFlown;
