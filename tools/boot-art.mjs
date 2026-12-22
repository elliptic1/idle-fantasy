// Makes public/title/boot.png: the title screen's first frame, without the version and the prompt.
// Run it again whenever the title art changes.  PLAYWRIGHT=<playwright pkg> node tools/boot-art.mjs
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 360, height: 640 } });
// In the layered title the art comes from images; only the version and the prompt are canvases.
await page.addInitScript(() => {
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
    if (this.canvas.className === 'intro-canvas' && src instanceof HTMLCanvasElement) return;
    draw.call(this, src, ...a);
  };
});
await page.goto(server.resolvedUrls.local[0]);
await page.waitForSelector('.intro-title', { timeout: 60000 });
await page.waitForTimeout(2000);
const url = await page.evaluate(() => {
  const out = document.createElement('canvas');
  out.width = 180; out.height = 320;
  const c = out.getContext('2d');
  for (const layer of document.querySelectorAll('.intro-title canvas')) c.drawImage(layer, 0, 0);
  return out.toDataURL('image/png');
});
writeFileSync(`${root}public/title/boot.png`, Buffer.from(url.split(',')[1], 'base64'));
await browser.close();
await server.close();
