// The ground alone of the lava fields from the airship at a few altitudes, no browser (P6 image, quick look):
//   npx tsx tools/lava-air-ground.ts out.ppm [seed:region[:dx:dy]] [altitudes 0..1, comma separated] [turn in degrees]
import { writeFileSync } from 'node:fs';
const g0 = globalThis as Record<string, any>;
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { Ground3D } = await import('../src/bigworld/ground3d');
const { Chart } = await import('../src/bigworld/stream');
const { nearestLand, offset, planet } = await import('../src/bigworld/gen');
const { Heightfield } = await import('../src/bigworld/skyline');
const { scoutCamera, scoutReach } = await import('../src/bigworld/scoutcam');
const { camAt, VH, VW } = await import('../src/bigworld/view3d');
const { cross, norm, tangent } = await import('../src/bigworld/sphere');
const [out, spot = '4242:1169', at = '0,0.5,1', deg = '0'] = process.argv.slice(2);
const [seed, region, dx = 0, dy = 0] = spot.split(':').map(Number), alts = at.split(',').map(Number);
const p = nearestLand(seed, offset(planet(seed).regions[region].p, dx, dy), 400), chart = new Chart(seed);
chart.rebuild(p);
const a = Number(deg) * Math.PI / 180, n = norm(tangent(p, [0, 0, 1])), e = norm(cross(n, p));
const fwd = norm([0, 1, 2].map(k => n[k] * Math.cos(a) + e[k] * Math.sin(a)) as [number, number, number]), right = norm(cross(fwd, p));
const rgb = Buffer.alloc(VW * alts.length * VH * 3);
alts.forEach((alt, col) => {
  const lv = 1 + alt * 3, reach = scoutReach(alt * 3, 2000, 260), cam = scoutCamera(camAt(0), Math.min(4, lv - 1));
  const g3 = new Ground3D(new ImageData(new Uint8ClampedArray(VW * VH * 4), VW, VH)), hf = new Heightfield(seed), pc = chart.toChart(p)!, h0 = g3.altAt(chart, pc.x, pc.y);
  const draw = () => { const t0 = performance.now(); g3.render({ cam, chart, hf, p, fwd, right, h0, sky: [[20, 18, 40], [30, 28, 60], [60, 58, 96]], haze: [70, 66, 92], fog: reach.fog, clock: 5, step: 1, far: Math.min(2600, reach.far), farStep: reach.farStep }); return performance.now() - t0; };
  const first = draw(); for (let k = 0; k < 90; k++) draw();
  const ms = Math.min(...Array.from({ length: 25 }, draw));
  console.log(`altitude ${alt} level ${(lv - 1).toFixed(1)} f ${cam.f.toFixed(0)} h ${cam.h.toFixed(0)} dp ${cam.dp.toFixed(0)} hy ${cam.hy.toFixed(0)}: near ends ${g3.nearMax.toFixed(0)} first ${first.toFixed(0)} ms, then at best ${ms.toFixed(1)} ms`);
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    const v = g3.px[y * VW + x], m = g3.emit[y * VW + x] / 255, dark = 0.6 + 0.4 * m;   // about the night tint
    const o = (y * VW * alts.length + col * VW + x) * 3;
    rgb[o] = (v & 255) * dark; rgb[o + 1] = (v >>> 8 & 255) * dark; rgb[o + 2] = (v >>> 16 & 255) * dark;
  }
});
writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${VW * alts.length} ${VH} 255\n`), rgb]));
