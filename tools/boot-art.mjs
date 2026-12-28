// Makes public/title/boot.png: the title screen's first frame (src/intro.ts showTitle), without the
// version and the prompt, on the heroes' 360x640 grid. Run it again whenever the title art changes.
//   PLAYWRIGHT=<playwright pkg> node tools/boot-art.mjs [out.png]
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 360, height: 640 } });
// The title alone, not the whole game: a bare page that mounts it.
const url = server.resolvedUrls.local[0] + 'boot-art.html';
await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
await page.goto(url);
let missing = '';
page.on('requestfailed', r => { missing ||= r.url(); });
page.on('response', r => { if (!r.ok()) missing ||= r.url(); });
const png = await page.evaluate(async () => {
  // The art comes from images; only the version and the prompt are drawn from canvases.
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
    if (!(src instanceof HTMLCanvasElement)) draw.call(this, src, ...a);
  };
  const { showTitle } = await import('/src/intro.ts');
  showTitle(document.body, { continuing: false, onStart() {} });
  const [scene, heroes] = document.querySelectorAll('.intro-title canvas');
  const drawn = () => heroes.getContext('2d').getImageData(0, 0, heroes.width, heroes.height).data.some(Boolean);
  for (let k = 0; !drawn(); k++) {
    if (k > 100) throw new Error('the title never drew its heroes');
    await new Promise(r => setTimeout(r, 100));
  }
  const out = document.createElement('canvas');
  out.width = heroes.width; out.height = heroes.height;
  const c = out.getContext('2d');
  c.imageSmoothingEnabled = false;
  for (const layer of [scene, heroes]) draw.call(c, layer, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
});
if (missing) throw new Error('did not load: ' + missing);
writeFileSync(process.argv[2] ?? `${root}public/title/boot.png`, Buffer.from(png.split(',')[1], 'base64'));
await browser.close();
await server.close();
