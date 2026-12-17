// Exercise the real GPU pass, including readback of the shadow footprint.
// PLAYWRIGHT=/path/to/playwright node tools/dimensional-check.mjs
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + '?qa');
  const result = await page.evaluate(async () => {
    const { Lighting } = await import('/src/dimensional/lighting.ts');
    const renderer = new Lighting();
    const ctx = Object.assign(document.createElement('canvas'), { width: 180, height: 320 }).getContext('2d', {
      willReadFrequently: true,
    });
    const actor = { x: 90, y: 160, k: 1, rig: { body: 'hero', height: 36, job: 1 } };
    const rows = [];
    for (let a = 0; a < 360; a += 45) {
      const frame = {
        quality: 1,
        clock: 0,
        light: {
          kind: 'sun',
          a: 0.5,
          ul: Math.cos((a * Math.PI) / 180),
          ud: Math.sin((a * Math.PI) / 180),
          len: 1.2,
        },
      };
      const render = (actors) => {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 180, 320);
        renderer.draw(ctx, { ...frame, actors });
        return ctx.getImageData(0, 0, 180, 320).data;
      };
      const base = render([]),
        body = render([actor]);
      let count = 0,
        dx = 0,
        dy = 0;
      for (let i = 0; i < base.length; i += 4)
        if (base[i] - body[i] > 35) {
          count++;
          dx += ((i / 4) % 180) - 90;
          dy += Math.floor(i / 720) - 160;
        }
      rows.push({ a, count, dx: dx / count, dy: dy / count });
    }
    // An upper-stage boss must not paint its silhouette into the sky.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 180, 320);
    renderer.draw(ctx, {
      quality: 1, clock: 0, battle: true,
      light: { kind: 'sun', a: .5, ul: 0, ud: 1, len: 2.6 },
      actors: [{ ...actor, y: 153, k: 2 }]
    });
    if (ctx.getImageData(0, 0, 180, 120).data.some(c => c !== 255)) throw Error('shadow above stage');
    const lamp = { kind: 'lamp', a: 0.7, ul: 0, ud: 0, len: 0 };
    const night = (actors) => {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 180, 320);
      renderer.draw(ctx, { quality: 0, clock: 1, actors, light: lamp, lamp: { x: 48, y: 160 } });
      return ctx.getImageData(0, 0, 180, 320).data;
    };
    const clear = night([]),
      cast = night([actor]);
    let pixels = 0;
    for (let i = 0; i < cast.length; i += 4)
      if (clear[i] - cast[i] > 35) {
        if (Math.hypot(((i / 4) % 180) - 48, Math.floor(i / 720) - 160) > 127)
          throw Error('lamp shadow outside light');
        pixels++;
      }
    if (pixels < 50) throw Error('missing lamp shadow');
    renderer.dispose();
    const mode = await import('/src/dimensional/mode.ts');
    if (mode.lighting()) throw Error('Classic must start without WebGL');
    mode.cycleGraphics();
    for (let i = 0; !mode.lighting() && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 20));
    const gpu = mode.lighting();
    if (!gpu) throw Error('Enhanced did not start');
    gpu.renderer.forceContextLoss();
    try {
      gpu.draw(ctx, { quality: 1, clock: 0, actors: [], light: lamp });
    } catch (err) {
      mode.fallback(err);
    }
    if (mode.lighting() || !mode.graphicsLabel().includes('Classic')) throw Error('Context loss fallback failed');
    mode.cycleGraphics();
    mode.cycleGraphics();
    if (!mode.batterySaver()) throw Error('Battery saver selection failed');
    mode.cycleGraphics();
    if (mode.graphicsLabel() !== 'Graphics: Classic') throw Error('Classic selection failed');
    return rows;
  });
  console.log(result);
  for (const row of result) {
    assert(row.count > 100, 'shadow disappeared at ' + row.a);
    const t = (row.a * Math.PI) / 180;
    assert(row.dx * Math.cos(t) - row.dy * Math.sin(t) > 5, 'shadow direction at ' + row.a);
  }
} finally {
  await browser.close();
  await server.close();
}
