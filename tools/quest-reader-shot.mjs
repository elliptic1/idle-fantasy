// Quest story reader (Todd 2026-12-13: "make the whole presentation bigger, more ornate, and more fun to
// look at and read"): boots the real game at phone size (460x1024, 2x), queues two story scenes (the
// forge-iron scene from Todd's screenshot, then the opening scene) and saves screenshots of
//   1-forge-mid       page 1 while the text types
//   2-forge-full      page 1 fully shown (one tap)
//   3-forge-last      page 2, the scene's last page (Done)
//   4-intro-p1        the next scene, page 1 (narrator)
//   5-intro-p2        page 2 (a speaker with a portrait)
//   6-intro-last      the last page
//   7-after           the Quests sheet once every scene is read
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/quest-reader-shot.mjs [outdir] [prefix] [root] [--check]
// --check also asserts the flow in the real DOM (tests/quest-reader-live.test.ts): a tap finishes the
// typing, the next tap turns the page, Done reads the scene and opens the next, Skip reads only the open
// scene, Back reads nothing; exit 1 on any failure. With --check, screenshots only when SHOTS=1.
// `root` (default: this checkout) lets the same script shoot another checkout (a "before").
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const out = args[0] ?? `${homedir()}/if-screenshots/quest-reader`;
const prefix = args[1] ?? 'after';
const root = args[2] ?? new URL('..', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root, cacheDir: `${tmpdir()}/qr-shot-vite-${prefix}`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const W = 460, H = 1024;
const check = process.argv.includes('--check');
let failed = false;
const expect = (ok, what, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) { console.log('   ', JSON.stringify(got)); failed = true; } };
const shot = async (page, name) => { if (check && !process.env.SHOTS) return; const f = `${out}/${prefix}-${name}.png`; await page.screenshot({ path: f, timeout: 180000 }); console.log(f); };
// The text box (old: .q-dialogue; new: the scroll's page) and the forward button.
// Tap the text only while it is still typing (a tap on finished text turns the page).
const tapText = page => page.evaluate(() => document.querySelector('.qs-page:not(.is-done), .q-dialogue:not(.is-done)')?.click());
const forward = page => page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find(x => x.offsetParent && /^(Next|Done|Close)/.test(x.textContent.trim()));
  if (!b) throw new Error('no Next/Done button');
  b.click();
});
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); failed = true; });
  await page.goto(url + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => {
    const g = window.__idle.game;
    g.introSeen = true; g.hometown = true;
    const q = g.modules?.quests;
    if (q) { q.pendingBeats = ['m4:s2', 'm1:intro']; q.story.beats = q.story.beats.filter(b => b !== 'm4:s2' && b !== 'm1:intro'); }
    window.__idle.save();
  });
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.nextChest = 1e9; });
  await page.waitForTimeout(2500);
  await page.mouse.click(W / 2, 300);   // dismiss the title tap
  await page.waitForTimeout(1500);
  if (process.env.DEBUG_SHOT) await shot(page, '0-debug');
  // The "while you were away" report may open after the title tap: collect it.
  await page.evaluate(() => [...document.querySelectorAll('#sheet button')].find(b => /Collect/.test(b.textContent))?.click());
  await page.waitForTimeout(600);
  await page.waitForSelector('#quests-tab', { timeout: 180000 });
  await page.evaluate(() => document.getElementById('quests-tab').click());
  await page.waitForTimeout(600);
  await page.waitForFunction(() => [...document.querySelectorAll('#sheet button')].some(b => b.textContent.trim() === 'Read'), null, { timeout: 30000 });
  // Page 1 mid-reveal: a heavily loaded machine can take longer to screenshot than the line takes to type,
  // so the frame clock the typewriter reads runs at a fifth of real time until that shot is taken.
  await page.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window), t0 = performance.now();
    window.__qsRaf = raf;
    window.requestAnimationFrame = cb => raf(t => cb(t0 + (t - t0) * 0.2));
  });
  await page.evaluate(() => [...document.querySelectorAll('#sheet button')].find(b => b.textContent.trim() === 'Read').click());
  await page.waitForTimeout(Number(process.env.MID_MS ?? 1500));
  const st = () => page.evaluate(() => {
    // The live scroll (one rolling up after Close is only a picture on its way out).
    const live = document.querySelector('.qs-back:not(.qs-rollup)') ?? document;
    const q = window.__idle.game.modules.quests, pg = live.querySelector('.qs-page');
    return {
      open: live !== document, typing: !!pg && !pg.classList.contains('is-done'),
      gem: [...live.querySelectorAll('.qs-gem')].findIndex(g => g.classList.contains('is-now')),
      title: live.querySelector('.qs-title')?.textContent ?? '', next: live.querySelector('.qs-next')?.textContent ?? '',
      text: live.querySelector('.qs-page .sr-only')?.textContent ?? '',
      pending: [...q.pendingBeats], read: q.story.beats.filter(b => b === 'm4:s2' || b === 'm1:intro'),
    };
  });
  let s = await st();
  if (check) {
    expect(s.open && s.title === 'The First Long Road' && /forge-iron/.test(s.text) && s.gem === 0, 'the scroll opens on page 1', s);
    expect(s.typing, 'page 1 is still typing after a moment', s);
  }
  await shot(page, '1-forge-mid');
  await page.evaluate(() => { window.requestAnimationFrame = window.__qsRaf; });
  await tapText(page); await page.waitForTimeout(500);
  s = await st();
  if (check) expect(!s.typing && s.gem === 0 && s.next === 'Next', 'the first tap shows the whole page and stays on it', s);
  await shot(page, '2-forge-full');
  // The second tap, on the page itself, turns it.
  await page.evaluate(() => document.querySelector('.qs-page, .q-dialogue')?.click()); await page.waitForTimeout(400);
  s = await st();
  if (check) expect(s.gem === 1 && s.next === 'Done' && /roots/.test(s.text) && s.pending[0] === 'm4:s2', 'the next tap turns to page 2 (the last: Done)', s);
  await tapText(page); await page.waitForTimeout(700);
  await shot(page, '3-forge-last');
  await forward(page); await page.waitForTimeout(1200);
  s = await st();
  if (check) expect(s.open && s.title === 'Word from Brookmere' && s.gem === 0 && s.read.includes('m4:s2') && s.pending.join() === 'm1:intro', 'Done reads the scene and opens the next one', s);
  await tapText(page); await page.waitForTimeout(700);
  await shot(page, '4-intro-p1');
  await forward(page); await page.waitForTimeout(400);
  await tapText(page); await page.waitForTimeout(700);
  await shot(page, '5-intro-p2');
  for (let i = 0; i < 2; i++) { await forward(page); await page.waitForTimeout(400); await tapText(page); await page.waitForTimeout(500); }
  await page.waitForTimeout(300);
  await shot(page, '6-intro-last');
  await forward(page); await page.waitForTimeout(1000);
  s = await st();
  console.log('after reading', JSON.stringify({ pending: s.pending, read: s.read }));
  if (check) expect(!s.open && s.pending.length === 0 && s.read.length === 2, 'Done on the last page closes the scroll; both scenes read', s);
  await shot(page, '7-after');
  if (check) {
    // Skip: marks only the open scene read and closes. Back: closes and reads nothing.
    const requeue = () => page.evaluate(() => {
      const q = window.__idle.game.modules.quests;
      q.pendingBeats.push('m4:s2', 'm1:intro'); q.story.beats = q.story.beats.filter(b => b !== 'm4:s2' && b !== 'm1:intro');
      document.getElementById('close-sheet').click();
    });
    const read = async () => {
      await page.waitForTimeout(400);
      await page.evaluate(() => document.getElementById('quests-tab').click());
      await page.waitForFunction(() => [...document.querySelectorAll('#sheet button')].some(b => b.textContent.trim() === 'Read'), null, { timeout: 30000 });
      await page.evaluate(() => [...document.querySelectorAll('#sheet button')].find(b => b.textContent.trim() === 'Read').click());
      await page.waitForTimeout(300);
    };
    await requeue(); await read();
    await page.evaluate(() => document.querySelector('.qs-skip').click()); await page.waitForTimeout(800);
    s = await st();
    expect(!s.open && s.read.includes('m4:s2') && !s.read.includes('m1:intro') && s.pending.join() === 'm1:intro', 'Skip reads only the open scene and closes', s);
    await read();
    s = await st();
    expect(s.open && s.title === 'Word from Brookmere', 'the waiting scene opens next', s);
    await page.keyboard.press('Escape'); await page.waitForTimeout(800);
    s = await st();
    expect(!s.open && s.pending.join() === 'm1:intro' && !s.read.includes('m1:intro'), 'Back closes the scroll and reads nothing', s);
    const sheetOpen = await page.evaluate(() => document.getElementById('sheet').open);
    expect(sheetOpen, 'Back from the scroll leaves the Quests panel open', sheetOpen);
    console.log(failed ? 'CHECK FAILED' : 'CHECK OK');
  }
  await ctx.close();
} catch (e) { console.error(e); failed = true; }
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
