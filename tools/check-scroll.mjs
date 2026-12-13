// Scroll-position regression check for the Heroes / Gear / Shop panels (browser, manual run).
//
//   npx vite --port 5199 &            # dev server
//   PLAYWRIGHT=/path/to/playwright-core/index.mjs CHROME=/usr/bin/google-chrome node tools/check-scroll.mjs
//
// Seeds a rich save, scrolls each panel to the bottom, then: picks a hero job, levels a hero,
// upgrades an item, taps Upgrade best, re-renders Shop. Every line should say KEPT, and
// switching panels should start at top=0. (Before the fix, job pick and Upgrade best RESET.)
// Manual check on a phone: Heroes -> scroll to Jobs -> change a job: the list stays put.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } });
const page = await ctx.newPage();
await page.goto('http://localhost:5199/');
const json = await page.evaluate(async () => {
  const E = await import('/src/economy.ts');
  const g = E.newGame(Date.now(), 99); g.introSeen = true; g.gold = 1e9; g.xp = 1e9; g.goldTotal = 1e9; g.xpTotal = 1e9;
  return JSON.stringify(g);
});
await ctx.addInitScript(([json]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('idle-fantasy.v2', json); localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true })); } }, [json]);
const p = await ctx.newPage();
p.on('pageerror', e => console.error('PAGEERROR', e.message));
await p.goto('http://localhost:5199/'); await p.waitForTimeout(700); await p.click('.intro-hit').catch(() => {}); await p.waitForTimeout(900);
const st = () => p.evaluate(() => document.querySelector('#sheet-content')?.scrollTop ?? -1);
const toBottom = () => p.evaluate(() => { const c = document.querySelector('#sheet-content'); c.scrollTop = c.scrollHeight; return c.scrollTop; });
const results = [];
async function check(label, act) { await p.waitForTimeout(150); const before = await toBottom(); await act(); await p.waitForTimeout(250); const after = await st(); results.push(`${label}: before=${before} after=${after} ${before > 0 && Math.abs(after - before) <= 2 ? 'KEPT' : 'RESET'}`); }
// Heroes: pick a job for the last hero.
await p.click('#heroes');
await check('Heroes job pick', async () => { const sel = p.locator('#sheet-content select').last(); const opts = await sel.locator('option').allTextContents(); const cur = await sel.inputValue(); const other = (await sel.locator('option').evaluateAll(os => os.map(o => o.value))).find(v => v !== cur); await sel.selectOption(other); });
await check('Heroes level button', async () => { await p.locator('[id^="level-"]:not([disabled]):not(#level-all)').last().click(); });
await p.click('#gear');
await check('Gear item upgrade', async () => { await p.locator('[id^="row-"] button:not([disabled])').last().click(); });
await check('Gear Upgrade best', async () => { await p.click('#upgrade-best'); });
await p.click('#shop');
await check('Shop re-render', async () => { await p.click('#shop'); });
// Switching panels still starts at the top.
await toBottom(); await p.click('#heroes'); await p.waitForTimeout(200); results.push(`Switch Shop->Heroes: top=${await st()}`);
console.log(results.join('\n'));
if (results.some(r => r.includes('RESET'))) process.exitCode = 1;
await browser.close();
