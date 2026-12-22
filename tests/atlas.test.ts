// t384u/t385u: cities on the globe (markers, clusters, info card facts) and walk anywhere (any spot,
// snapped to walkable land; the distance wall still holds, live and offline; one stuck notice per stall).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, planet, terrain, Tile, WATER, displayLevel } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { homeOf, placesOf } from '../src/bigworld/places';
import { armoriesOf } from '../src/bigworld/armories';
import { angle, RADIUS, tangent, tileCenter, walk, type V3 } from '../src/bigworld/sphere';
import { clusterMarkers, glyphScale, projectGlobe, unprojectGlobe, type GlobeMarker, type GlobeView } from '../src/bigworld/mapview';
import { BIOME_LABEL, etaDH, placeLore, placeMark, placeServices, routeDanger, spotAt, spotId, visitedText, whyGo } from '../src/bigworld/atlas';
import { notifyState, planFor, stallKey } from '../src/notify';

const seed = 7;
const view = (c: V3, zoom: number): GlobeView => ({ c, u: tangent(c, [0, 0, 1]), zoom });

test('tap anywhere: a screen point maps back to the globe point drawn there', () => {
  const home = homeOf(seed).p, v = view(home, 40);
  for (const d of [0, 2000, 9000]) {
    const q = walk(home, tangent(home, [1, 0.3, 0]), d).p;
    const sp = projectGlobe(v, q)!;
    const back = unprojectGlobe(v, sp.x, sp.y)!;
    assert.ok(angle(q, back) * RADIUS < 1, `round trip at ${d} tiles`);
  }
  assert.equal(unprojectGlobe(view(home, 1), 0, 0), null, 'off the disc');
});

test('globe markers: crowded places merge with a count when zoomed out and split apart close up; the selected one leads', () => {
  const places = placesOf(seed).filter(q => q.kind === 'town' || q.kind === 'port').slice(0, 40);
  const ms: GlobeMarker[] = places.map((q, i) => ({ id: q.id, p: q.p, glyph: 'town', rank: i === 5 ? 9 : 1 }));
  const v = view(places[0].p, 1);
  const out = clusterMarkers(v, ms);
  const drawn = out.reduce((n, o) => n + o.n, 0);
  assert.ok(out.length < drawn, `${drawn} places drawn as ${out.length} markers`);
  assert.ok(out.some(o => o.n > 1 && o.ids.length === o.n));
  const sel = places[3].id;
  assert.ok(clusterMarkers(v, ms, sel).some(o => o.m.id === sel), 'the selected place is never hidden in a group');
  const close = clusterMarkers(view(places[0].p, 4096), ms);
  assert.ok(close.filter(o => o.m.id === places[0].id).every(o => o.n === 1), 'close up it stands alone');
  assert.equal(glyphScale(1), 1); assert.equal(glyphScale(200), 2); assert.equal(glyphScale(4096), 3);
});

/** Search outward from home for a tile matching `want`. */
function findTile(want: (t: number, p: V3) => boolean): V3 {
  const home = homeOf(seed).p;
  for (let r = 3000; r < 400_000; r += 1700) for (let a = 0; a < 24; a++) {
    const p = walk(home, tangent(home, [Math.cos(a), Math.sin(a), 0.2]), r).p;
    if (want(terrain(seed, p), p)) return p;
  }
  throw new Error('no such tile');
}

test('walk anywhere: hills stay as tapped while sea and high peaks snap to walkable ground', () => {
  const home = homeOf(seed).p;
  const land = findTile(t => !WATER[t] && !BLOCKED[t]);
  const s = spotAt(seed, land, home)!;
  assert.equal(s.snapped, false);
  assert.equal(s.p, land);
  assert.ok(BIOME_LABEL.includes(s.biome));
  const sea = findTile(t => t === 3);
  const w = spotAt(seed, sea, home)!;
  assert.ok(w.water && w.snapped && w.ground === 'Open water');
  const t = terrain(seed, w.p);
  assert.ok(!WATER[t] && !BLOCKED[t], 'a walkable shore');
  assert.ok(w.sails, 'the way crosses water');
  const cliff = findTile(t => t === Tile.Cliff);
  assert.equal(spotAt(seed, cliff, home)!.p, cliff, 'a rock slope is a valid destination');
  const peak = tileCenter(1, 141148, 442675);
  assert.equal(terrain(seed, peak), Tile.Mountain);
  const m = spotAt(seed, peak, home)!;
  assert.ok(m.blocked && m.snapped && m.ground === 'Mountains');
  assert.ok(!BLOCKED[terrain(seed, m.p)]);
  assert.ok(angle(m.p, peak) * RADIUS < 400, 'right by the peak');
  assert.match(spotId(m.p), /^pt:/);
});

test('info card facts: seeded lore, services with the armory tier, ETA in days and hours, a danger warning past the party', () => {
  const t2 = armoriesOf(seed)[1].place;
  assert.equal(placeLore(seed, t2), placeLore(seed, t2));
  assert.ok(placeLore(seed, t2).includes(t2.name));
  assert.ok(placeServices(seed, t2).includes('Armory (Tier 2)'));
  assert.ok(placeServices(seed, t2).includes('Inn') && placeServices(seed, t2).includes('Quest board'));
  const hamlet = placesOf(seed).find(q => q.tier === 'hamlet' && !armoriesOf(seed).some(a => a.place.id === q.id))!;
  assert.ok(!placeServices(seed, hamlet).includes('Library'));
  assert.equal(etaDH(30), 'under a minute');
  assert.equal(etaDH(45 * 60), '45 min');
  assert.equal(etaDH(5 * 3600 + 20 * 60), '5 h 20 min');
  assert.equal(etaDH(3 * 86400 + 4 * 3600), '3 d 4 h');
  const home = homeOf(seed).p, far = walk(home, tangent(home, [0, 1, 0]), 600_000).p, near = walk(home, tangent(home, [0, 1, 0]), 3000).p;
  const top = routeDanger(seed, home, far);
  assert.ok(top > routeDanger(seed, home, near) + 2,  'threat rises with distance from home');
  const g = E.newGame(0, seed), power = E.partyPower(g);
  assert.ok(displayLevel(routeDanger(seed, home, near)) <= 2, 'a flag near home is Lv 1-2');
  assert.ok(displayLevel(top) >= 20, 'the far side is high level');
  assert.ok(power > 0);
});

test('the wall by distance: a new party sent across the world is beaten back and stalls, even after days away', () => {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const home = homeOf(seed).p, far = walk(home, tangent(home, [0, 1, 0]), 900_000).p;
  const s = spotAt(seed, far, home)!;
  g.world.dest = { id: spotId(s.p), name: 'the far side', p: s.p };
  // Idle away time pays only a day or so at full rate (MAX_EFFECTIVE_HOURS), so the party reaches the wall of a Lv 3-4 ring, then waits there.
  const r = offlineWalk(g, 30 * 86400, 1e12, Infinity, { coarse: true });
  assert.equal(r.arrived, undefined, 'never gets there');
  assert.ok((r.stalled ?? 0) > 2 * 86400, `stalled ${Math.round((r.stalled ?? 0) / 3600)} h`);
  assert.ok(angle(g.world.p, home) * RADIUS < 200_000, 'stopped well short');
  assert.ok(g.world.dest, 'the goal is kept for when the party is stronger');
});

test('walk anywhere: an easy spot is reached offline, the same as a town', () => {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const home = homeOf(seed).p;
  const s = spotAt(seed, walk(home, tangent(home, [1, 0, 0]), 2500).p, home)!;
  g.world.dest = { id: spotId(s.p), name: 'the meadow', p: s.p };
  const r = offlineWalk(g, 86400, 1e12, Infinity, { coarse: true });
  assert.equal(r.arrived, 'the meadow');
});

test('stuck notification: one per stall; a stronger party stuck again gets a new one', () => {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const home = homeOf(seed).p, far = walk(home, tangent(home, [1, 1, 0]), 900_000).p;
  g.world.dest = { id: 'pt:far', name: 'the far side', p: spotAt(seed, far, home)!.p };
  const now = 1e12;
  const first = planFor(g, now).find(p => p.kind === 'stuck');
  assert.ok(first, 'stuck is planned');
  assert.match(first.body, /Monsters too strong/);
  const st = notifyState(g);
  assert.equal(st.stuckKey, stallKey(g, st.stuckKey.split('|')[0]));
  // Before it fires, a re-plan keeps it (same id, replaced).
  assert.ok(planFor(g, now + 60_000).some(p => p.kind === 'stuck'));
  // After it has gone out, the same stall is not announced again.
  const later = st.stuckAt + 60_000;
  assert.ok(!planFor(g, later).some(p => p.kind === 'stuck'));
  // Stronger, and stuck again further on: a new stall.
  g.heroes.forEach(h => h.level += 10);
  g.gear.forEach(r => { r.tier = Math.min(8, r.tier + 2); });
  assert.notEqual(stallKey(g, 'x'), `x|${st.stuckKey.split('|')[1]}`);
});

void planet; void E.MAX_TIER;

test('map place states: a reason to go beats everything; heard-of is ?; been there is the dimmed icon', () => {
  const [a, b, c] = placesOf(seed).filter(q => q.kind === 'town').slice(1, 4);
  const none = whyGo(a.id, a.p, {});
  assert.deepEqual(none, []);
  assert.equal(placeMark({ visited: false, rumoured: true }, none), 'rumour');
  assert.equal(placeMark({ visited: true, rumoured: false }, none), 'visited');
  // The next armory, an active quest (by id or by position) and the Walk there goal are reasons.
  const r = { armory: { id: a.id, tier: 3 }, quests: [{ title: 'Wolves at the gate', id: b.id }, { title: 'Lost letter', p: c.p }], dest: { id: c.id } };
  assert.deepEqual(whyGo(a.id, a.p, r).map(w => w.kind), ['armory']);
  assert.match(whyGo(a.id, a.p, r)[0].text, /Tier 3/);
  assert.deepEqual(whyGo(b.id, b.p, r).map(w => w.text), ['Quest: Wolves at the gate']);
  assert.deepEqual(whyGo(c.id, c.p, r).map(w => w.kind), ['dest', 'quest']);
  for (const q of [a, b, c]) {
    assert.equal(placeMark({ visited: false, rumoured: true }, whyGo(q.id, q.p, r)), 'goal');
    assert.equal(placeMark({ visited: true, rumoured: false }, whyGo(q.id, q.p, r)), 'goal');
  }
  // Visited times.
  const now = 1e12;
  assert.equal(visitedText(undefined, now), 'Not yet explored');
  assert.equal(visitedText(now - 30_000, now), 'Visited just now');
  assert.equal(visitedText(now - 20 * 60_000, now), 'Visited 20 min ago');
  assert.equal(visitedText(now - 5 * 3600_000, now), 'Visited 5 h ago');
  assert.equal(visitedText(now - 86400_000, now), 'Visited 1 day ago');
  assert.equal(visitedText(now - 3 * 86400_000, now), 'Visited 3 days ago');
});

test('the map key is remembered in the save', () => {
  const g = E.newGame(0, seed);
  const ui = E.moduleState<{ legend: boolean }>(g, 'mapui', 1, { legend: false });
  assert.equal(ui.legend, false);
  ui.legend = true;
  const back = E.readSave(JSON.stringify(g), g.stamp);
  assert.equal(E.moduleState<{ legend: boolean }>(back, 'mapui', 1, { legend: false }).legend, true);
});
