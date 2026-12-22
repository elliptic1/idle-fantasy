// The encounter label (#encounter) hangs under the HUD, clear of the fight and of every HUD control.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/encounter-shot.mjs [outdir]
// Saves a group fight and a boss wind-up at two phone sizes; exit 1 on an overlap or a label over the fight.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/encounter`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/encounter-shot-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let bad = 0;
try {
  await Promise.all([[412, 915], [320, 640]].map(async ([width, height]) => { for (const boss of [false, true]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
    await page.goto(server.resolvedUrls.local[0] + '?qa&hour=13&weather=clear', { timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; window.__idle.save(); });
    await page.reload(); await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(2500); await page.mouse.click(width / 2, height / 3); await page.waitForTimeout(500);
    await page.addStyleTag({ content: '#game { --sa-top: 40px; }' });
    await page.evaluate(boss => {
      const w = window.__idle.world; w.enemy = null; w.battle = null;
      w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 3, hue: 200, size: 2, seed: 9 }, name: boss ? 'Great Brine Seahorse' : 'Kite Imp ×6', boss, level: 1 });
      document.getElementById('fps').hidden = false;
      if (boss) w.battle.bossLast = 'windup';
    }, boss);
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const box = e => e.getBoundingClientRect(), e = document.getElementById('encounter'), b = box(e);
      const hits = [...document.querySelectorAll('.stat, .icon-button, .dest-pin, .hurry-pin, .hud-tool, .fps-meter, #biome')]
        .filter(x => { const q = box(x); return q.width && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top; }).map(x => x.id || x.className);
      return { text: e.textContent, hidden: e.hidden, bottom: b.bottom / innerHeight, cut: e.scrollWidth > e.clientWidth, hits };
    });
    const f = `${out}/${boss ? 'boss' : 'group'}-${width}.png`;
    await page.screenshot({ path: f });
    if (r.hidden || r.cut || r.hits.length || r.bottom > 0.35) bad++;
    console.log(f, JSON.stringify(r));
    await page.close();
  } }));
} finally { await browser.close(); await server.close(); }
process.exitCode = bad ? 1 : 0;
