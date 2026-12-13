// Side-quest rewards (Todd 2026-12-12/13: "+ Title" meant nothing; side quests now pay XP, gold, gems
// and gear): boots the real game at phone size with four side chains on offer and The Lost Picnic
// ready to claim, opens Quests, screenshots the Side quests section, claims the picnic and
// screenshots the reward popup. Prints each row's rewards; exits 1 if a row's rewards clip or run
// under its Start button, if any title text shows, or if the popup lacks the gems.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/sidequest-shot.mjs [out.png]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/sidequest-rewards/side-quests.png`;
mkdirSync(dirname(out), { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let code = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: Number(process.env.W ?? 360), height: 800 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);   // a loaded build machine can take minutes
  page.on('pageerror', e => { console.error('page error:', e.message); code = 1; });
  await page.goto(url + '?qa', { timeout: 180000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idle, null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__idle.game; g.introSeen = true; g.hometown = true;
    const q = g.modules?.quests;
    if (q) for (const k of ['1', '6', '7', 'job:trial_of_the_spire']) q.side[k] = 'offered';
    // The Lost Picnic, finished and waiting to be claimed (as the engine would issue it).
    if (q) {
      q.side['0'] = 'active';
      q.quests = (q.quests ?? []).filter(x => x.id !== 'side:0');
      q.quests.push({ id: 'side:0', source: 'side', type: 'side', title: 'The Lost Picnic', blurb: '', tier: 1, step: 2, have: 1, state: 'ready', acceptedAt: Date.now(),
        steps: [{ kind: 'kill', count: 8, label: 'Defeat 8 Slimes' }, { kind: 'landmark', count: 1, label: 'Search a landmark' }, { kind: 'town', count: 1, label: 'Return the basket' }],
        reward: { xpMin: 12, goldMin: 12, gearTier: 0, title: 'Picnic Paladin' } });   // an old-save reward: the new one is paid
    }
    window.__idle.save();
  });
  await page.reload({ timeout: 180000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idle, null, { timeout: 180000 });
  await page.waitForTimeout(2600);
  await page.mouse.click(180, 400);
  await page.waitForTimeout(1000);
  await page.click('#quests-tab', { force: true });
  await page.waitForTimeout(600);
  const side = page.locator('section.q-side');
  await side.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const rows = await page.evaluate(() => [...document.querySelectorAll('section.q-side .q-card')].map(r => {
    const rw = r.querySelector('.q-rewards'), act = r.querySelector('.q-actions');
    const a = rw.getBoundingClientRect(), b = act.getBoundingClientRect();
    const clipped = [...rw.querySelectorAll('.q-chip')].some(c => c.scrollWidth > c.clientWidth + 1 || c.getBoundingClientRect().right > a.right + 1);
    return { title: r.querySelector('.q-title').textContent, rewards: [...rw.querySelectorAll('.q-chip')].map(c => c.textContent || c.title), underButton: a.right > b.left + 1, clipped };
  }));
  for (const r of rows) {
    console.log(`${r.title} | ${r.rewards.join(' · ')}${r.underButton ? '  [UNDER START BUTTON]' : ''}${r.clipped ? '  [CLIPPED]' : ''}`);
    if (r.underButton || r.clipped) code = 1;
  }
  if (rows.length < 4) { console.log(`only ${rows.length} side rows`); code = 1; }
  await side.screenshot({ path: out });
  const sheetText = await page.evaluate(() => document.getElementById('sheet').textContent);
  if (/title/i.test(sheetText.replace(/Lost Picnic/g, ''))) { console.log('title text still in the Quests sheet'); code = 1; }
  // Claim the picnic: the reward popup (a toast placed by the overlay host).
  const gems0 = await page.evaluate(() => window.__idle.game.gems?.n ?? 0);
  await page.locator('.q-card[data-qid="side:0"] button', { hasText: 'Claim' }).click();
  await page.waitForTimeout(700);
  const toast = await page.evaluate(() => document.getElementById('notice').textContent);
  const gems1 = await page.evaluate(() => window.__idle.game.gems?.n ?? 0);
  console.log(`claim popup: ${toast} | gems ${gems0} -> ${gems1}`);
  if (!/Purple Gem/.test(toast) || gems1 !== gems0 + 1) code = 1;
  // Wait until the popup is really on screen (placed by the overlay host), then shoot.
  const seen = await page.waitForFunction(() => {
    const n = document.getElementById('notice'), dock = document.querySelector('.notice-dock');
    const b = n.getBoundingClientRect();
    return !n.hidden && dock.dataset.held !== '1' && b.height > 4 && b.bottom <= innerHeight && /claimed/.test(n.textContent);
  }, null, { timeout: 60000 }).then(() => true, () => false);
  if (!seen) {
    console.log('the claim popup never showed on screen', await page.evaluate(() => {
      const n = document.getElementById('notice'), dock = document.querySelector('.notice-dock');
      return JSON.stringify({ hidden: n.hidden, held: dock.dataset.held, dockStyle: dock.getAttribute('style'), rect: n.getBoundingClientRect(), cls: n.className, dockCls: dock.className, sheet: document.getElementById('sheet').open, modals: document.querySelectorAll('.px-modal-back').length });
    }));
    code = 1;
  }
  await page.waitForTimeout(450);
  await page.screenshot({ path: out.replace(/\.png$/, '-claim.png') });
  console.log('screenshots:', out, out.replace(/\.png$/, '-claim.png'));
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
