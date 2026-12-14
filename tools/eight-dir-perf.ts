// Cost of the eight-direction hero sprites (2026-12-14): build time per view and raster, sprite
// memory, and how many cached sprites a party needs walking all eight ways (art.ts HD_CAP).
//   npx tsx tools/eight-dir-perf.ts
(globalThis as any).document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { c.img = img; } }) }; return c; } };
const { buildHeroHD, POSE } = await import('../src/hero-hd');
const { heroDress, viewOf } = await import('../src/art');
const { newGame } = await import('../src/economy');
const { JOBS } = await import('../src/jobs/data');
const { FACINGS } = await import('../src/walk-facing');

const poses = [...Array.from({ length: 8 }, (_, i) => POSE.WALK + i), ...Array.from({ length: 4 }, (_, i) => POSE.IDLE + i)];
for (const res of [2, 3]) {
  const by: Record<string, { ms: number; n: number; bytes: number }> = {};
  for (let job = 0; job < JOBS.length; job++) {
    const g = newGame(); g.heroes[0].job = job; g.gear[1].tier = 6; g.gear[2].tier = 6;
    const dress = heroDress(g, 0);
    for (const v of ['back', 'front', 'side', 'front3', 'back3'] as const) {
      const t0 = performance.now();
      let bytes = 0;
      for (const p of poses) { const s = buildHeroHD(job, p, dress, false, res, v); bytes += s.c.width * s.c.height * 4; }
      const e = (by[v] ??= { ms: 0, n: 0, bytes: 0 });
      e.ms += performance.now() - t0; e.n += poses.length; e.bytes += bytes;
    }
  }
  for (const [v, e] of Object.entries(by)) console.log(`res ${res} ${v.padEnd(6)} ${(e.ms / e.n).toFixed(2)} ms/sprite  ${(e.bytes / e.n / 1024).toFixed(1)} KiB/sprite`);
}
// working set: four heroes walking and idling in every direction (views shared by mirrored facings)
const views = new Set(FACINGS.map(f => viewOf(f).view));
console.log(`views for 8 facings: ${[...views].join(', ')} (${views.size}; 4 facings used 3)`);
console.log(`cached sprites for a 4-hero party seen from all sides: ${4 * poses.length * views.size} (was ${4 * poses.length * 3}; art.ts HD_CAP)`);
