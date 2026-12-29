// Note to the developer (Todd 2026-12-28): the button under ⋯ and its window in the real game, with a fake computer.
// Saves shots; exit 1 on any failure.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/dev-note-shot.mjs [outdir] [--check]   (--check: no shots)
//   GL=gl-egl uses the real GPU (much faster)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2), check = args.includes('--check');
const out = args.find(a => !a.startsWith('--')) ?? `${homedir()}/if-screenshots/dev-note`;
if (!check) mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const FAKE = 'https://dev-notes.invalid';
process.env.VITE_DEV_NOTES_URL = FAKE;
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/dev-note-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: process.env.GL ? [`--use-angle=${process.env.GL}`, '--ignore-gpu-blocklist'] : [] });
let bad = 0;
const TOOLS = ['talk-log', 'zoom-tool', 'look-around', 'peaceful-view', 'share-x', 'audio-mix'];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };

async function run([width, height]) {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.setDefaultTimeout(15000);
  const ok = (pass, what) => { if (!pass) bad++; console.log(`${width}x${height}`, pass ? 'ok  ' : 'FAIL', what); };
  page.on('pageerror', e => ok(false, 'page error: ' + e.message));
  let up = false, held = null;   // held: the computer answers the note when this resolves
  const posts = [];
  await page.route(FAKE + '/**', async route => {
    const req = route.request();
    if (req.url().endsWith('/health')) return up ? route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: '{"ok":true}' }) : route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    posts.push({ url: req.url(), headers: req.headers(), body: req.postDataJSON() });
    await held;
    return up ? route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: '{"ok":true}' }) : route.abort();
  });
  await page.goto(server.resolvedUrls.local[0] + '?qa&hour=11&weather=clear', { timeout: 60000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = g.hometown = true; window.__idle.save(); });
  await page.reload({ timeout: 60000 }); await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  await page.waitForTimeout(2600); await page.mouse.click(width / 2, height / 2); await page.waitForTimeout(1500);
  await page.locator('#dev-note').waitFor();
  const shot = async name => { if (!check) await page.screenshot({ path: `${out}/${name}-${width}x${height}.png` }); };
  const box = sel => page.locator(sel).boundingBox();
  const tappable = ids => page.evaluate(ids => ids.every(id => { const e = document.getElementById(id), b = e.getBoundingClientRect(); return b.height >= 40 && [0.15, 0.5, 0.85].every(k => e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height * k))); }), ids);

  const t = await box('#tools-toggle'), n = await box('#dev-note');
  ok(Math.abs(n.y - (t.y + t.height)) <= 1 && n.x === t.x && n.width === t.width && n.height === 40, `just under ⋯ ${JSON.stringify(n)}`);
  ok(n.x >= 0 && n.x + n.width <= width && n.y + n.height <= height, 'on the screen');
  ok(await tappable(['tools-toggle', 'dev-note']), 'both can be tapped');
  await shot('1-button');
  await page.click('#tools-toggle'); await page.waitForTimeout(200);
  const list = await box('#tools-list');
  ok(Math.abs(list.y - (t.y + t.height) - 2 * 2) < 12 && list.y < n.y + n.height / 2 && list.x + list.width >= n.x + n.width, `the list still drops from ⋯, over the note button ${JSON.stringify(list)}`);
  ok(await tappable(TOOLS), 'every tool can be tapped');
  await shot('2-menu-open');
  await page.click('#audio-mix'); ok(await page.evaluate(() => { const n = document.getElementById('dev-note').getBoundingClientRect(); return !!document.elementFromPoint(n.left + n.width / 2, n.top + n.height / 2).closest('#audio-mixer'); }), 'the volume sliders cover the note button');
  await page.mouse.click(40, height / 2); await page.waitForTimeout(200);
  if (await page.locator('#audio-mixer').isVisible()) { await page.click('#tools-toggle'); await page.click('#tools-toggle'); }

  await page.click('#tools-toggle'); await page.click('#zoom-tool'); await page.waitForTimeout(500);
  const z = await box('#zoom-slider'), bar = await box('#tool-bar');
  ok(z.y >= n.y + n.height && z.y + z.height <= bar.y + 1, `the zoom slider starts below it ${JSON.stringify(z)}`);
  await shot('3-zoom');
  await page.click('#tool-done');

  await page.tap('#dev-note');
  const input = page.locator('.dev-note textarea'), send = page.locator('.dev-note .px-btn--gold');
  await input.waitFor();
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), 'the tap opens the window with the text field focused');
  ok(await send.isDisabled(), 'Send waits for words');
  ok(await input.evaluate(e => parseFloat(getComputedStyle(e).fontSize) >= 16), 'the text is 16px or more');
  await page.keyboard.type('a wasd dad');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight');
  ok(await input.inputValue() === 'a wasd dad', `typed text lands intact: "${await input.inputValue()}"`);
  const s = await send.boundingBox();
  if (height > 800) ok(s.y + s.height <= height * 0.55, `Send ends at ${((s.y + s.height) / height * 100).toFixed(0)}% of the screen`);
  else console.log(`${width}x${height}      Send ends at ${((s.y + s.height) / height * 100).toFixed(0)}% of the screen`);
  const x = await box('.dev-note .px-modal-x');
  ok(x.width < 70, `the close button keeps its size (${x.width}px)`);
  await shot('4-window');

  await send.click();
  ok(!await input.count(), 'Send closes the window at once');
  await page.waitForFunction(() => document.getElementById('notice').textContent.includes('Note not sent'));
  await shot('5-failed');
  await page.tap('#dev-note');
  ok(await input.inputValue() === 'a wasd dad' && await send.isEnabled(), 'a failure says so and gives the words back');
  await page.keyboard.press('Escape');
  ok(!await input.count(), 'Escape closes it');
  await page.reload({ timeout: 60000 }); await page.locator('#dev-note').waitFor({ state: 'attached', timeout: 60000 });
  await page.waitForTimeout(2600); await page.mouse.click(width / 2, height / 2); await page.waitForTimeout(1500);
  await page.tap('#dev-note');
  ok(await input.inputValue() === 'a wasd dad', 'the draft survives a restart');

  up = true;
  let answer;
  held = new Promise(res => { answer = res; });
  await send.click();
  ok(!await input.count(), 'and closes while the computer has not answered');
  for (let i = 0; i < 100 && !posts.length; i++) await page.waitForTimeout(50);
  ok(posts.length === 1 && !(await page.locator('#notice').textContent()).includes('Note sent'), 'the note is still on its way');
  answer();
  await page.waitForFunction(() => document.getElementById('notice').textContent.includes('Note sent'));
  ok(true, 'success says so');
  await page.waitForTimeout(600); await shot('6-sent');
  const [first, last] = [posts[0], posts.at(-1)], b = last.body;
  ok(posts.length === 1 && last.url === FAKE + '/note' && last.headers['x-idle-fantasy-note'] === '1' && last.headers['content-type'].startsWith('application/json'), 'the request');
  ok(b.text === 'a wasd dad' && b.id && b.id === first.body.id && b.context.platform === 'web' && b.context.version && b.context.place && b.context.level >= 0, `its body ${JSON.stringify(b)}`);
  await page.tap('#dev-note'); ok(await input.inputValue() === '', 'and the draft is gone');

  // An earlier note fails while the next one is being typed: both are kept and the caret stays.
  held = new Promise(res => { answer = res; });
  await page.keyboard.type('one'); await send.click();
  await page.tap('#dev-note'); await page.keyboard.type('two');
  for (let i = 0; i < 100 && posts.length < 2; i++) await page.waitForTimeout(50);
  up = false; answer();
  await page.waitForFunction(() => document.querySelector('.dev-note [role=status]')?.textContent.includes('may have gone through'));
  await page.keyboard.type('!');
  ok(await input.inputValue() === 'two!\n\none', `a failure while typing keeps both: ${JSON.stringify(await input.inputValue())}`);
  await page.keyboard.press('Escape'); await page.tap('#dev-note');
  ok(await input.inputValue() === 'two!\n\none', 'and they are the draft');
  await page.close();
}
try {
  // One page first: Vite's first run bundles the packages, which would reload every page under way.
  const warm = await browser.newPage();
  for (let i = 0; i < 3; i++) { await warm.goto(server.resolvedUrls.local[0] + '?qa'); if (await warm.waitForFunction(() => window.__idle && document.getElementById('dev-note'), null, { timeout: 30000 }).catch(() => null)) break; }
  await warm.close();
  for (const size of [[412, 915], [360, 640]]) await run(size).catch(e => { bad++; console.error(size[0], 'stopped:', e.message.slice(0, 1500)); });
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
