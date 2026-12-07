// The frontier simulation (design §4.5, §6): offline time and time skips run the same rules as live
// play. The party walks in encounter cycles (walk -> fight at the local encounter level -> regen,
// resting when low), crossing water by boat and bending around mountains. Fights hurt; a wipe sends
// the party back to a camp, and repeated wipes without new power switch on farm mode. Without
// spending, party power never rises, so idling stalls at the frontier.
import { baseTerrain, BLOCKED, danger, nearestLand, planet, terrain, WATER } from './gen';
import { placeById, placesOf } from './places';
import { IDLE_PACE, paceAt } from './travel';
import { Explorer, type WorldSave } from './explore';
import { Chart } from './stream';
import { angle, bearingTo, cross, dot, norm, RADIUS, tangent, turn, walk, type V3 } from './sphere';
import {
  BIG_CHANCE, encounterLevel, fightDamage, fightSeconds, partyPower, REGEN, REST_AT, REST_RATE, REST_UNTIL,
  RESPAWN_HP, retreatLevel, TRAVEL, type Game,
} from '../economy';

/** Tiles walked tile by tile (fights, mountains, the autopilot's steering) before the coarse walk takes over. */
export const OFFLINE_MAX_TILES = 600;
/** Coarse walk (world rev 7, design §11.6): sim-time per step, and how far ahead it looks for danger. */
const COARSE_DT = 1800;
const LOOK = 3000;
/** Trail points (drawn on the Map) every this many tiles, at most TRAIL_CAP kept. */
export const TRAIL_EVERY = 2000;
export const TRAIL_CAP = 400;
const FIGHT_LIMIT = 30;
const PASSIVE = new Set(['town', 'port', 'landmark', 'island', 'marvel']);
export const FARM_WINDOW = 45 * 60_000;
export const FARM_RADIUS = 300;

// ---- wipes, camps and farm mode (shared with live play) ----------------------------------

/** Record a wipe at party power `power`; a second wipe within 45 min switches on farm mode. */
export function recordWipe(w: WorldSave, power: number, now: number) {
  const last = w.wipes?.at(-1);
  if (last !== undefined && now - last < FARM_WINDOW && now >= last) w.farm = true;
  w.wipes = [...(w.wipes ?? []), now].slice(-6);
  w.farmPower = power;
}

/** After this long without a wipe, farm mode lapses and the party tries the frontier again. */
export const FARM_RETRY = 3 * 3600_000;

/**
 * Farm mode lasts until spending lifts party power more than 0.1 above its level at the last wipe,
 * or until FARM_RETRY has passed since that wipe (so a capped party is never stuck farming forever).
 */
export function farming(w: WorldSave, power: number, now = Date.now()) {
  const last = w.wipes?.at(-1) ?? 0;
  if (w.farm && (power > (w.farmPower ?? 0) + 0.1 || now - last > FARM_RETRY)) w.farm = false;
  return !!w.farm;
}

/** Autopilot danger limit: push to the frontier normally, stay well inside it when farming. */
export const dangerLimit = (power: number, farm: boolean) => farm ? power - 0.2 : power + 0.6;

/**
 * Where a wiped party regroups (design-research 01: fall back about two zones): the nearest
 * discovered town or port no more dangerous than economy.retreatLevel(power, level), else the
 * first walkable campfire spot back toward the start that is. `level` is the encounter level the
 * party fell at (defaults to its power).
 */
export function respawnPoint(seed: number, w: WorldSave, power: number, from: V3, level = power): { p: V3; f: V3; name: string } {
  const safe = retreatLevel(power, level);
  const pl = planet(seed);
  let best: { p: V3; name: string } | null = null, bd = 6000 / RADIUS;
  for (const e of w.journal ?? []) {
    if (e.kind !== 'town' && e.kind !== 'port' && e.kind !== 'castle') continue;
    const a = angle(from, e.p);
    if (a < bd && danger(seed, e.p, pl.spawn) <= safe) { bd = a; best = { p: e.p, name: e.name }; }
  }
  const face = (p: V3) => angle(p, from) * RADIUS > 1 ? bearingTo(p, from) : tangent(p, w.f);
  if (best) return { p: best.p, f: face(best.p), name: best.name };
  const home = angle(from, pl.spawn) * RADIUS > 1 ? bearingTo(from, pl.spawn) : tangent(from, w.f);
  let q = from, f = home;
  // Rev 7: zones are wide (the danger ramp spans ~1.6M tiles), so the walk back scales with the distance home.
  const stride = Math.max(120, angle(from, pl.spawn) * RADIUS / 60);
  for (let k = 0; k < 80; k++) {
    const n = walk(q, f, Math.min(stride, Math.max(1, angle(q, pl.spawn) * RADIUS - 60))); q = n.p; f = n.f;
    if (angle(q, pl.spawn) * RADIUS < 120) break;
    // Long strides: test the land without rivers (no drainage block to build for every stride).
    const t = stride > 600 ? baseTerrain(seed, q) : terrain(seed, q);
    if (!BLOCKED[t] && !WATER[t] && danger(seed, q, pl.spawn) <= safe) return { p: q, f: face(q), name: 'a quiet camp' };
  }
  const p = angle(q, pl.spawn) * RADIUS < 120 ? pl.spawn : q;
  return { p, f: face(p), name: 'the starting meadow' };
}

// ---- the simulation -------------------------------------------------------------------------

export interface WalkResult {
  walked: number; found: string[]; cells: number;
  /** Party wipes during the run, and the encounter level the party ended up fighting at. */
  wipes: number; level: number; farm: boolean;
  /** "Walk there": the destination reached during the run, or why the party stopped short of it. */
  arrived?: string; halted?: string;
}

/** Add p to the save's trail if it is far enough from the last point. */
export function addTrail(w: WorldSave, p: V3) {
  const tr = w.trail ??= [];
  const last = tr.at(-1);
  if (last && angle(last, p) * RADIUS < TRAIL_EVERY) return;
  tr.push(p);
  if (tr.length > TRAIL_CAP) tr.splice(0, tr.length - TRAIL_CAP);
}

/**
 * Simulate `seconds` of unattended play for `g` (mutates g.world, g.hp and g.level).
 * The first OFFLINE_MAX_TILES tiles are walked tile by tile; after that a coarse walk covers the
 * rest at the real idle pace (travel.ts), toward the "Walk there" destination if one is set. The
 * whole walk stops at `maxTiles`; after that the party keeps fighting where it stands.
 */
export function offlineWalk(g: Game, seconds: number, now: number, maxTiles = Infinity, opts: { seek?: boolean; coarse?: boolean } = {}): WalkResult {
  const w = g.world!;
  const out: WalkResult = { walked: 0, found: [], cells: 0, wipes: 0, level: g.level, farm: false };
  if (!w || seconds <= 0) return out;
  // Inside a castle or dungeon the party camps there: no walking offline (design §2.10).
  if (w.inside) { g.hp = 1; return out; }
  const seed = g.seed;
  const pl = planet(seed);
  const chart = new Chart(seed);
  const ex = new Explorer(seed, w);
  const src = { tileAt: (q: V3) => chart.globalTile(q).tile, paletteAt: (q: V3) => chart.globalTile(q).palette };
  const power = partyPower(g);
  let p = norm(w.p), f = tangent(p, w.f);
  let hp = Math.max(0, Math.min(1, g.hp ?? 1));
  // Simulated wall-clock time of the current cycle (the run ends at `now`).
  const at = () => now - Math.max(0, seconds - t) * 1000;
  let farm = farming(w, power, now - seconds * 1000);
  let t = 0, cycle = 0, sinceWipe = 0, stuck = false, boxed = 0, parked = false;
  const bigEvery = Math.round(1 / BIG_CHANCE);
  // Tiles walked per encounter cycle (TRAVEL seconds at walking speed). Computed here, not at module
  // load, because economy.ts and this module import each other.
  const CYCLE_TILES = Math.round(TRAVEL * 2.25);
  const limit = () => dangerLimit(power, farm);
  // opts.coarse (tools and long sims): skip the tile-by-tile walk.
  const fine = opts.coarse ? 0 : Math.min(maxTiles, OFFLINE_MAX_TILES);
  const dest = () => w.dest && Array.isArray(w.dest.p) ? norm(w.dest.p) : null;
  const arrive = (q: V3) => {
    const d = w.dest!;
    out.arrived = d.name;
    const place = placeById(seed, d.id);
    if (place) { if (ex.record({ id: place.id, kind: place.kind, name: place.name, region: place.region, p: place.p, at: now })) out.found.push(place.name); }
    w.dest = undefined;
    // Arrived: the party stays and fights around the place for the rest of the absence (you come
    // back to where you sent it), facing on outward for when the autopilot takes over again.
    parked = true;
    p = q; f = angle(q, pl.spawn) * RADIUS > 1 ? tangent(q, [q[0] - pl.spawn[0], q[1] - pl.spawn[1], q[2] - pl.spawn[2]]) : f;
  };

  while (t < seconds && cycle < 20000 && out.walked < fine) {
    cycle++; sinceWipe++;
    // Walk (until the tile cap), steering like the live autopilot.
    if (!stuck && !parked && out.walked < fine) {
      for (let s = 0; s < CYCLE_TILES && out.walked < fine && !parked; s++) {
        if ((out.walked + s) % 10 === 0) {
          const camp = w.camp;
          if ((out.walked + s) % 200 === 0) farm = farming(w, power, at());
          const to = dest();
          if (farm && camp && angle(p, camp) * RADIUS > FARM_RADIUS) f = bearingTo(p, camp);
          else if (to && !farm) {
            if (angle(p, to) * RADIUS < 3) { arrive(p); continue; }
            const ahead = tangent(p, [to[0] - p[0], to[1] - p[1], to[2] - p[2]]);
            if (danger(seed, walk(p, ahead, 30).p, pl.spawn) <= limit()) f = ahead;
            else if (!out.halted) out.halted = `the way to ${w.dest!.name} is too dangerous for now`;
          } else if (opts.seek && !farm && hp > 0.6 && (out.walked + s) % 60 === 0) {
            // A player steering for the frontier (opt-in `seek`; no caller since tools/progress.ts replaced tools/balance.ts): the hardest way still under P + 0.2.
            const want = power + 0.2;
            const cand = [0, 0.5, -0.5, 1, -1, 1.6, -1.6].map(a => ({ a, d: danger(seed, walk(p, turn(p, f, a), 60).p, pl.spawn) }))
              .filter(o => o.d <= want);
            if (cand.length) f = turn(p, f, cand.reduce((m, o) => o.d > m.d ? o : m, cand[0]).a);
          } else if (danger(seed, walk(p, f, 30).p, pl.spawn) > limit()) {
            const opts = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map(a => ({ a, d: danger(seed, walk(p, turn(p, f, a), 30).p, pl.spawn) }));
            // Take the least dangerous way, even if it is still too hard (fights then decide).
            const best = opts.reduce((m, o) => o.d < m.d ? o : m, opts[0]);
            f = turn(p, f, best.a);
          }
        }
        let next = walk(p, f, 1);
        if (BLOCKED[chart.globalTile(next.p).tile]) {
          let ok = false;
          for (const a of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2]) {
            const n2 = walk(p, turn(p, f, a), 1);
            if (!BLOCKED[chart.globalTile(n2.p).tile]) { next = n2; ok = true; break; }
          }
          // Boxed in by mountains: turn around (live play has A* for this) and try again.
          if (!ok) { f = turn(p, f, Math.PI * 0.75 + (out.walked % 3) * 0.3); stuck = ++boxed > 40; if (stuck) break; continue; }
        }
        p = next.p; f = next.f;
        boxed = 0;
        out.walked++;
        if (out.walked % 6 === 0) {
          out.cells += ex.reveal(p, src);
          for (const q of chart.globalTile(p).chunk.pois) {
            if (!PASSIVE.has(q.kind) || angle(p, q.p) * RADIUS > 4) continue;
            if (ex.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now })) out.found.push(q.name);
          }
        }
      }
    }
    t += TRAVEL;
    hp = Math.min(1, hp + REGEN * TRAVEL);
    // Fight at the local encounter level.
    const L = encounterLevel(danger(seed, p, pl.spawn), power);
    out.level = L;
    const size = cycle % bigEvery === 0 ? 2 : 1;
    const secs = Math.min(FIGHT_LIMIT, fightSeconds(g, L, size));
    hp -= fightDamage(g, L, size) * secs / Math.max(1e-9, fightSeconds(g, L, size));
    t += secs + 0.6;
    if (hp <= 0) {
      // Wipe: regroup at a camp; repeated wipes switch on farm mode.
      const camp = respawnPoint(seed, w, power, p, L);
      p = camp.p; f = camp.f; w.camp = camp.p;
      hp = RESPAWN_HP;
      recordWipe(w, power, at());
      farm = farming(w, power, at());
      out.wipes++; sinceWipe = 0; stuck = false;
      continue;
    }
    if (hp < REST_AT) { t += (REST_UNTIL - hp) / REST_RATE; hp = REST_UNTIL; }
    // Settled: no more walking, and no wipe for a long while -> the rest of the time looks the same.
    if ((stuck || parked || out.walked >= maxTiles) && sinceWipe > 300) break;
  }

  // ---- the coarse walk: long absences cover real distance (design §11.6) ----
  // Each step is COARSE_DT of sim time at IDLE_PACE x the terrain's speed (fights and rests are in
  // the pace). The party heads for its destination, or keeps on outward, but never into country more
  // dangerous than the autopilot allows; a fight it cannot win from full health is a wipe.
  let lastTrail = 0;
  while (t < seconds && out.walked < maxTiles && !stuck && !parked) {
    const dt = Math.min(COARSE_DT, seconds - t);
    t += dt;
    const L = encounterLevel(danger(seed, p, pl.spawn), power);
    out.level = L;
    const hit = fightDamage(g, L, 1);
    if (hit >= 1) {
      const camp = respawnPoint(seed, w, power, p, L);
      p = camp.p; f = camp.f; w.camp = camp.p;
      hp = RESPAWN_HP;
      recordWipe(w, power, at());
      farm = farming(w, power, at());
      out.wipes++;
      continue;
    }
    hp = Math.max(REST_UNTIL, Math.min(1, 1 - hit));
    farm = farming(w, power, at());
    const camp = w.camp, to = dest();
    if (farm && camp) {
      // Farming: stay around the camp until power grows or the retry time passes.
      if (angle(p, camp) * RADIUS > FARM_RADIUS) { p = camp; f = tangent(p, f); }
      continue;
    }
    const dist = Math.min(maxTiles - out.walked, IDLE_PACE * paceAt(seed, p) * dt);
    const safe = (dir: V3) => danger(seed, walk(p, dir, Math.min(LOOK, dist)).p, pl.spawn) <= limit();
    let dir: V3 | null = null;
    if (to) {
      const ahead = tangent(p, [to[0] - p[0], to[1] - p[1], to[2] - p[2]]);
      if (safe(ahead)) dir = ahead;
      else {
        // Bend around a dangerous patch (up to 60 degrees off course), else wait for more power.
        for (const a of [0.5, -0.5, 1, -1]) { const d = turn(p, ahead, a); if (safe(d)) { dir = d; break; } }
        if (!dir) { out.halted = `the way to ${w.dest!.name} is too dangerous for now`; continue; }
      }
      const left = angle(p, to) * RADIUS;
      if (left <= dist && dir === ahead) {
        out.walked += Math.round(left);
        arrive(nearestLand(seed, to, 60, true));
        addTrail(w, p);
        continue;
      }
    } else {
      // No destination: keep pushing outward (away from home), bending along the frontier where the
      // way ahead is too hard, but never turning back toward home (that is what a wipe does).
      const away = angle(p, pl.spawn) * RADIUS > 1 ? tangent(p, [p[0] - pl.spawn[0], p[1] - pl.spawn[1], p[2] - pl.spawn[2]]) : f;
      const base = dot(f, away) > 0.2 ? f : away;
      for (const a of [0, 0.5, -0.5, 1, -1, 1.45, -1.45]) { const d = turn(p, base, a); if (dot(d, away) > -0.1 && safe(d)) { dir = d; break; } }
      if (!dir) continue;   // the frontier all round: fight where it stands
    }
    const from = p;
    const n = walk(p, dir, dist);
    p = n.p; f = n.f;
    if (BLOCKED[baseTerrain(seed, p)]) { p = nearestLand(seed, p, 80, true); f = tangent(p, f); }
    out.walked += Math.round(dist);
    // Towns, ports and castles passed close by are found on the way.
    for (const q of placesOf(seed)) {
      if (q.kind !== 'town' && q.kind !== 'port' && q.kind !== 'castle') continue;
      if (angle(q.p, p) > dist / RADIUS + 0.002 || angle(q.p, from) > dist / RADIUS + 0.002) continue;
      const off = Math.abs(dot(q.p, norm(cross(from, p)))) * RADIUS;
      if (off < 40 && ex.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now })) out.found.push(q.name);
    }
    // (No fog reveal here: the coarse walk does not generate chunks; the Map draws the trail instead.)
    if (out.walked - lastTrail >= TRAIL_EVERY) { addTrail(w, p); lastTrail = out.walked; }
  }
  if (out.walked) addTrail(w, p);
  w.p = p; w.f = f;
  w.pole = norm(cross(p, f));
  g.hp = hp;
  g.level = out.level;
  out.farm = farming(w, power, now);
  return out;
}
