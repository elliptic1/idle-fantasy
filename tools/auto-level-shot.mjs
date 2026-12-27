// XP levels heroes by itself (Todd 2026-12-27): an older save's pool is shared out, a level-up shows on
// the heroes (never a message), a won fight's XP moves the open Heroes screen's bar and levels a hero, and
// Heroes and Gear are one screen: pick a hero, upgrade their gear.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/auto-level-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/auto-level`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/auto-level-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what); };
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
  await page.goto(server.resolvedUrls.local[0] + '?qa&hour=12&weather=clear', { timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => {
    const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.peacefulView = true;
    g.heroes.forEach(h => { h.level = 4; delete h.xp; }); g.xp = 1000; g.xpTotal = 3000;   // an older save: 1,000 XP unspent
    window.__idle.save();
  });
  await page.reload(); await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => { window.__idle.world.nextEnemy = 1e9; });
  await page.waitForTimeout(2500); await page.mouse.click(180, 250);
  const shown = () => page.waitForFunction(() => window.__idle.world.levelUps.length && window.__idle.world.levelAge > 0.3, null, { timeout: 30000, polling: 30 });
  const toasted = () => page.evaluate(() => /Level up/.test(document.getElementById('notice').textContent));
  await shown();
  await page.screenshot({ path: `${out}/1-old-pool.png` });
  check(!await toasted(), 'level-ups show on the heroes, no message');
  const state = () => page.evaluate(() => ({ pool: window.__idle.game.xp, heroes: window.__idle.game.heroes.map(h => [h.level, Math.round(h.xp ?? 0)]), text: document.querySelector('#sheet-content')?.textContent ?? '' }));
  let s = await state();
  check(s.pool === 0 && s.heroes.every(([l, x]) => l === 5 && x === 60), `the old pool is shared: ${JSON.stringify(s.heroes)}`);
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; });
  await page.click('#heroes'); await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/2-heroes.png` });
  check(!await page.locator('#level-all, [id^="level-"]').count(), 'no level-up buttons');
  check(!await page.locator('#gear').count() && await page.locator('.hero-card').count() === 1 && await page.locator('.doll-slot').count() === 3, 'one screen: the hero picked, with their gear');
  // Pick the next hero and upgrade their weapon.
  await page.evaluate(() => { window.__idle.game.gold = 5000; });
  await page.locator('.doll-tab').nth(1).click(); await page.waitForTimeout(300);
  const lv = await page.evaluate(() => window.__idle.game.gear[3].level);
  await page.click('#buy-3'); await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__idle.game.gear[3].level) === lv + 1 && await page.locator('#hero-1').count() === 1, "the second hero's weapon upgraded, still on that hero");
  await page.screenshot({ path: `${out}/2b-second-hero.png` });
  await page.locator('.doll-tab').nth(0).click(); await page.waitForTimeout(300);
  // A fight won with Alden down: XP goes to the other three.
  await page.evaluate(async () => { const E = await import('/src/economy.ts'), V = await import('/src/vitals.ts'), g = window.__idle.game; V.vitalsOf(g).ko[1] = true; V.vitalsOf(g).hp[1] = 0; E.earnXp(g, 300, 'battle', V.livingOf(g)); });
  await page.waitForTimeout(700); s = await state();
  check(JSON.stringify(s.heroes.map(h => h[1])) === '[160,60,160,160]' && s.text.includes('160 / '), `standing heroes share a fight, bars follow: ${JSON.stringify(s.heroes)}`);
  await page.evaluate(async () => { const E = await import('/src/economy.ts'), g = window.__idle.game; E.earnXp(g, 100, 'battle', [0]); });
  await page.waitForTimeout(700); s = await state();
  check(s.heroes[0][0] === 6 && s.text.includes('Lv 6'), `Mira levels by herself, the open screen follows: ${JSON.stringify(s.heroes)}`);
  await page.screenshot({ path: `${out}/3-heroes-after.png` });
  await page.click('#hero-0'); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/4-hero.png` });
  // A real fight won, with everyone a hair from the next level.
  await page.reload(); await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.waitForTimeout(1500); await page.mouse.click(180, 250); await page.waitForTimeout(1000);
  await page.evaluate(async () => {
    const E = await import('/src/economy.ts'), V = await import('/src/vitals.ts'), { game: g, world: w } = window.__idle;
    const v = V.vitalsOf(g); v.ko.fill(false); v.hp.fill(1); g.hp = 1; g.peacefulView = false;
    g.heroes.forEach((h, i) => { h.xp = i === 3 ? 0 : E.levelCost(h.level) - 1; });
    w.enemy = null; w.battle = null; w.lookout = null;
    w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 3, hue: 200, size: 2, seed: 9 }, name: 'Wolf', boss: false, level: 5 });
  });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const w = window.__idle.world, b = w.battle; b.hp = 0; for (const f of b.foes) f.hp = 0; w.won(b); });
  await page.addStyleTag({ content: '.notice-dock, #hint, #town-door { visibility: hidden !important; }' });   // the picture shows the heroes
  await shown();
  const dance = await page.evaluate(() => ({ dance: window.__idle.world.victoryT, who: window.__idle.world.levelUps.map(u => u.who) }));
  await page.screenshot({ path: `${out}/5-after-fight.png` });
  check(dance.dance > 0.5 && dance.who.length >= 3 && !await toasted(), `after a fight it shows during the dance: ${JSON.stringify(dance)}`);
  await page.waitForTimeout(2500);
  check(await page.evaluate(() => !window.__idle.world.levelUps.length), 'and goes away by itself');
} finally { await browser.close(); await server.close(); }
process.exitCode = bad ? 1 : 0;
