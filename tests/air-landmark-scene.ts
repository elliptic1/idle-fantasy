// Player report, 2026-12-26: from the airship "I see this unexplored landmark and I want to be able to tap on it
// and have them land and then go over there and explore it, but ... they just land somewhere nearby and walk around".
// Near landmarks had no tap box in flight, their labels had none at all, and a hit dropped the trip's destination.
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, CHUNK, landmarkOfChunk, structsOfChunk, structureStep, terrain, WATER, type Poi } from '../src/bigworld/gen';
import { canLand, flightPath } from '../src/bigworld/airship';
import { hallFor } from '../src/bigworld/landmark-interior';
import { homeOf, placesOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { peekStructure } from '../src/bigworld/structures';
import { colAt, rowAt } from '../src/bigworld/view3d';

const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
// Chart and layout budgets run by performance.now(): a slow fake clock makes them fixed work (steer-hold.test.ts).
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');

export const SEED = 7, DT = 1 / 30, CSS = 2;
export const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
type Place = Pick<Poi, 'id' | 'name' | 'p'> & { kind: string; tier?: string; n?: number };
type Mark = { lm: { id?: string; name: string }; d: number; box: { x: number; y: number; w: number; h: number } };

const home = homeOf(SEED).p, at = tileOf(home);
const landmarks: Place[] = [];
for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
  const q = landmarkOfChunk(SEED, at.face, Math.floor(at.i / CHUNK) + dx, Math.floor(at.j / CHUNK) + dy);
  if (q) landmarks.push(q);
}

/** A spot `d` tiles off q with clear ground all the way to its foot (`clear` tiles off its middle). */
function spotOff(q: Place, d: number, clear: number): V3 {
  for (let a = 0; a < 16; a++) {
    const f = turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), a * Math.PI / 8);
    // Nor a waterfall or cave rising between the camera (behind the party) and the landmark.
    const back = walk(q.p, f, d + 16).p, bt = tileOf(back);
    let ok = !structsOfChunk(SEED, bt.face, Math.floor(bt.i / CHUNK), Math.floor(bt.j / CHUNK)).some(x => x.id.startsWith('form:') && tiles(x.p, back) < 16);
    for (let e = clear; e <= d + 4 && ok; e++) { const t = terrain(SEED, walk(q.p, f, e).p); ok = !BLOCKED[t] && !WATER[t]; }
    if (ok) return walk(q.p, f, d).p;
  }
  throw new Error(`no open way to ${q.name}`);
}

export const far = placesOf(SEED).filter(x => x.kind === 'town').sort((a, b) => tiles(b.p, home) - tiles(a.p, home))[0];

/** Landmarks with clear ground close by (not in a lair's or dungeon's walk-only approach), nearest home first. */
export const open: Place[] = [];
/** Of those, the ones that stand in the open (claimed at their foot, not gone into: landmark-interior.ts). */
export const openAir: Place[] = [];
for (const q of landmarks.sort((a, b) => tiles(a.p, home) - tiles(b.p, home))) {
  if (open.length === 4 && openAir.length >= 3) break;
  const f = tangent(q.p, [0.3, 0.2, 0.9]);
  if (![...Array(8).keys()].some(k => canLand(SEED, walk(q.p, turn(q.p, f, k * Math.PI / 4), 20).p))) continue;
  try { spotOff(q, 45, 14); if (open.length < 4) open.push(q); if (!hallFor(SEED, q)) openAir.push(q); } catch { /* no open way to it */ }
}
assert.equal(open.length, 4);

/** In the airship over open ground, `d` tiles short of q, on the way to a far town; the hilltop view, as in flight. */
export function aloft(q: Place, d: number, aside = 0) {
  structureStep(SEED, q, 1e9);
  const g = E.newGame(0, SEED), toasts: string[] = [];
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : () => {} }) as never);
  const W = w as unknown as Record<string, any>, gw = g.world!;
  const quiet = () => { W.battle = null; W.enemy = null; W.treasure = null; W.nextEnemy = W.nextChest = 1e9; };
  gw.vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
  const p = spotOff(q, d, 14);
  w.jump(p, turn(p, tangent(p, [q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]]), aside));
  gw.airship = undefined;
  gw.dest = { id: far.id, name: far.name, p: far.p };
  const route = flightPath(SEED, p, far.p);
  gw.flight = { to: far.p, name: far.name, land: far.p, route };
  W.flight = { to: far.p, name: far.name, phase: 1, alt: 1, land: far.p, route: route.slice(), viewReady: true };
  W.scout.set('hill', true);
  quiet();
  for (let i = 0; i < 3; i++) w.draw();
  const tap = (x: number, y: number) => w.tap(x, y - Math.round(W.lift), CSS);
  const box = (list: Mark[]) => list.find(m => m.lm.id === q.id)?.box;
  const seen = () => {
    const c = W.chart.toChart(q.p), k = W.g3.toCam(c.x, c.y), rel = W.g3.altAt(W.chart, c.x, c.y) - W.h0;
    return { x: colAt(W.camera, k.d, k.lat) as number, mid: rowAt(W.camera, k.d, rel + peekStructure(SEED, q.id)!.top / 2) as number };
  };
  return { g, gw, w, W, tap, quiet, toasts, seen, mark: () => box(W.marks), label: () => box(W.labelMarks) };
}
export function stopsAt(s: ReturnType<typeof aloft>, q: Place, what: string) {
  assert.equal(s.gw.dest?.id, q.id, `${what}: the stop is ${q.name}`);
  assert.ok(s.gw.dest!.stop!.walk! > 0, 'to be walked to');
  assert.equal(s.gw.dest!.stop!.onward.id, far.id, 'and the trip is kept');
  const off = tiles(s.W.flight.land, q.p);
  assert.ok(off > peekStructure(SEED, q.id)!.R && off < 60, `lands by it, not on it: ${off.toFixed(0)} tiles`);
}

