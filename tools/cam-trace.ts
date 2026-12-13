// Camera-follow trace (Todd 2026-12-12: "maybe the camera can follow the characters a little more
// loosely ... when they're turning around really fast ... it's a little disorienting"). Runs the real
// headless World, scripts the party's heading frame by frame, and records the camera's yaw (screen-up),
// the party's walking heading and (when the build has one) the party's body facing, as compass bearings.
//   npx tsx tools/cam-trace.ts <out-prefix> [label]     # writes <out-prefix>.json and <out-prefix>.csv
// Scenarios: 'rapid' (glances back and forth every ~0.5 s) and 'sustained' (a 90° turn held, then a
// 180° about-face held). Run it on an old checkout too for a before/after comparison (tools/cam-trace-plot.mjs).
import { writeFileSync } from 'node:fs';
import * as E from '../src/economy';
import { cross, dot, norm, tangent, turn, type V3 } from '../src/bigworld/sphere';

const noop = () => {};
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
const { World } = await import('../src/world');

const DT = 1 / 30, DEG = Math.PI / 180;
/** Scripted heading (deg, + = right of the start heading) at time t (s). */
type Script = (t: number) => number;
const steps = (list: [number, number][]): Script => t => { let at = 0; for (const [dur, a] of list) { at += dur; if (t < at) return a; } return list[list.length - 1][1]; };
export const SCENARIOS: Record<string, { secs: number; script: Script; note: string }> = {
  rapid: { secs: 12, note: 'glances: +90, -80, +150, -45, +70, -120, +40, -90 for ~0.5 s each, then straight on',
    script: steps([[2, 0], [0.5, 90], [0.5, -80], [0.4, 150], [0.5, -45], [0.5, 70], [0.4, -120], [0.5, 40], [0.5, -90], [6.3, 0]]) },
  sustained: { secs: 16, note: 'straight on, then a 90° turn held 6 s, then a 180° about-face held 6 s',
    script: steps([[2, 0], [6, 90], [8, 270]]) },
};
/** How fast the scripted heading may turn (deg/s): about the autopilot's sharpest seek turn. */
const SCRIPT_RATE = 2.4 * 2.5 / DEG;

function bearing(p: V3, v: V3) {
  const n = tangent(p, [0, 0, 1]), e = norm(cross(n, p));
  return Math.atan2(dot(v, e), dot(v, n)) / DEG;
}
const unwrap = (prev: number | null, a: number) => prev === null ? a : prev + ((((a - prev) % 360) + 540) % 360 - 180);

function run(name: string, seed = 4242) {
  const sc = SCENARIOS[name];
  const g = E.newGame(0, seed);
  g.heroes.forEach(h => { h.level = 40; });
  g.totalKills = 50;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  const calm = () => { W.battle = null; W.enemy = null; W.nextEnemy = 1e12; W.treasure = null; W.nextChest = 1e12; W.wander = null; };
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock?.set?.(q.id, 1e12);
  for (let f = 0; f < 30 * 3; f++) { w.update(DT, 0); calm(); }
  const wd = g.world!;
  // Start with the camera settled behind the party.
  w.jump(wd.p, wd.f);
  for (let f = 0; f < 30; f++) { w.update(DT, 0); calm(); }
  const base = bearing(wd.p, wd.f);
  let script = 0;
  const rows: { t: number; target: number; heading: number; body: number | null; camera: number; moving: boolean }[] = [];
  let uh: number | null = null, ub: number | null = null, uc: number | null = null, ut: number | null = null;
  for (let f = 0; f <= sc.secs * 30; f++) {
    const t = f * DT;
    const want = sc.script(t);
    script += Math.sign(want - script) * Math.min(Math.abs(want - script), SCRIPT_RATE * DT);
    // Point the party (and its intended great circle) along the scripted heading.
    const p = wd.p, nf = tangent(p, [0, 0, 1]), ef = norm(cross(nf, p));
    const a = (base + script) * DEG;
    const f0 = norm([nf[0] * Math.cos(a) + ef[0] * Math.sin(a), nf[1] * Math.cos(a) + ef[1] * Math.sin(a), nf[2] * Math.cos(a) + ef[2] * Math.sin(a)] as V3);
    wd.f = f0; W.pole = norm(cross(p, f0)); wd.pole = W.pole;
    w.update(DT, 0);
    W.cameraUp();   // what draw() does every frame (the headless World draws nothing)
    calm();
    const cam = W.camUp as V3, body = W.bodyUp as V3 | undefined;
    uh = unwrap(uh, bearing(wd.p, wd.f) - base);
    uc = unwrap(uc, bearing(wd.p, cam) - base);
    ub = body ? unwrap(ub, bearing(wd.p, body) - base) : null;
    ut = unwrap(ut, script);
    rows.push({ t: +t.toFixed(4), target: +ut.toFixed(2), heading: +uh.toFixed(2), body: ub === null ? null : +ub.toFixed(2), camera: +uc.toFixed(2), moving: !!W.moving });
  }
  // Peak camera speed and acceleration (deg/s, deg/s²), over the whole run.
  let vmax = 0, amax = 0, vprev = 0;
  for (let i = 1; i < rows.length; i++) {
    const v = (rows[i].camera - rows[i - 1].camera) / DT;
    vmax = Math.max(vmax, Math.abs(v));
    if (i > 1) amax = Math.max(amax, Math.abs(v - vprev) / DT);
    vprev = v;
  }
  const span = Math.max(...rows.map(r => r.camera)) - Math.min(...rows.map(r => r.camera));
  return { name, note: sc.note, rows, stats: { peakCamSpeed: +vmax.toFixed(1), peakCamAccel: +amax.toFixed(0), camSpan: +span.toFixed(1), finalCam: rows[rows.length - 1].camera, finalHeading: rows[rows.length - 1].heading } };
}

const out = process.argv[2] ?? 'cam-trace';
const label = process.argv[3] ?? 'after';
const runs = Object.keys(SCENARIOS).map(n => run(n));
writeFileSync(`${out}.json`, JSON.stringify({ label, runs }, null, 0));
writeFileSync(`${out}.csv`, ['scenario,t,target_deg,heading_deg,body_deg,camera_deg,moving',
  ...runs.flatMap(r => r.rows.map(x => [r.name, x.t, x.target, x.heading, x.body ?? '', x.camera, x.moving ? 1 : 0].join(',')))].join('\n') + '\n');
for (const r of runs) console.log(label, r.name, JSON.stringify(r.stats));
process.exit(0);
