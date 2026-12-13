// Tree variety contact sheet (2026-12-13): every tree species (tree-species.ts) at each size class and
// tint, drawn at the prop scale on a grass strip, by day, at dusk and at night (the scene's multiply
// tints, as world.ts applies them over the overworld), to check the sprites read in every light.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/tree-sheet.mjs [out.png]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-tree-shots/species-sheet.png`;
mkdirSync(dirname(out), { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(server.resolvedUrls.local[0] + 'tools/tree-sheet.html', { timeout: 240000 });
  const size = await page.evaluate(async () => {
    const T = await import('/src/bigworld/trees.ts');
    const S = await import('/src/bigworld/tree-species.ts');
    const K = 1.69, list = S.SPECIES_LIST, light = [['day', null], ['dusk', [255, 176, 140]], ['night', [92, 104, 150]]];
    const colW = 150, rowH = 250, c = document.createElement('canvas');
    c.width = colW * list.length / 2 + 20; c.height = rowH * 2 * light.length + 20;
    document.body.style.margin = '0'; document.body.appendChild(c);
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    light.forEach(([name, tint], li) => {
      const y0 = li * rowH * 2;
      x.fillStyle = '#68ac54'; x.fillRect(0, y0, c.width, rowH * 2);
      list.forEach((sp, n) => {
        const col = n % (list.length / 2 | 0 || 1), row = Math.floor(n / Math.ceil(list.length / 2));
        const cx = 20 + (n % Math.ceil(list.length / 2)) * colW, base = y0 + row * rowH + rowH - 20;
        [[1, 0], [2, 4], [3, 9]].forEach(([size, look], k) => {
          const t = T.bigTree(sp, size, look);
          const w = t.c.width * K * (sp === 'ancient' ? 0.7 : 0.55), hh = t.c.height * K * (sp === 'ancient' ? 0.7 : 0.55);
          x.drawImage(t.c, cx + k * 42 - t.ox * K * 0.55 + 10, base - t.oy * (hh / t.c.height), w, hh);
        });
        x.fillStyle = '#fff'; x.font = '12px monospace'; x.fillText(sp, cx, base + 14);
      });
      if (tint) { x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${tint.join(',')})`; x.fillRect(0, y0, c.width, rowH * 2); x.globalCompositeOperation = 'source-over'; }
      x.fillStyle = '#fff'; x.font = 'bold 16px monospace'; x.fillText(name, 4, y0 + 18);
    });
    return { w: c.width, h: c.height };
  });
  await page.setViewportSize({ width: size.w, height: size.h });
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: size.w, height: size.h } });
  console.log(out, size);
} finally {
  await browser.close();
  await server.close();
}
