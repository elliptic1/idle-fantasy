// The HUD's top-right corner (Todd 2026-12-22): Shop, gear, Hurry, quest bar and the tool strip share one right
// edge, and nothing overlaps. Saves a shot at three phone widths; exit 1 when an edge is off.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/hud-corner-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/hud-corner`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/hud-corner-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let bad = 0;
try {
  await Promise.all([[502, 1118], [412, 915], [320, 640]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
    await page.goto(server.resolvedUrls.local[0] + '?qa&hour=22&weather=clear', { timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.peacefulView = true; window.__idle.save(); });
    await page.reload(); await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(2500); await page.mouse.click(width / 2, height / 3); await page.waitForTimeout(1500);
    // The game hides Hurry again on its next frame (there is no real journey): pin it for the shot.
    await page.addStyleTag({ content: '#hurry { display: inline-flex !important; }' });
    const r = await page.evaluate(() => {
      window.__idle.world.nextEnemy = 1e9;
      // The look of a long journey, without walking one.
      const show = (id, text) => { const e = document.getElementById(id); e.hidden = false; if (text) { e.querySelector('span').textContent = text[0]; e.querySelector('.dest-eta').textContent = text[1]; } };
      show('dest', ['→ Hearthstead armory', ' · 1 h 37 min']); show('hurry');
      const t = document.getElementById('quest-tracker'); if (t) { t.hidden = false; t.textContent ||= '✦ Visit the Tier 8 armory in Hearthstead'; }
      const els = ['settings', 'shop', 'gems', 'dest', 'hurry', 'quest-tracker', 'talk-log', 'zoom-thumb', 'look-around', 'peaceful-view', 'audio-mix'].map(id => document.getElementById(id));
      els.push(document.querySelector('.hud-tools'));
      const box = Object.fromEntries(els.filter(Boolean).map(e => { const b = e.getBoundingClientRect(); return [e.id || 'tools', [b.left, b.top, b.right, b.bottom].map(v => Math.round(v * 10) / 10)]; }));
      return { box, iconFits: ['talk-log', 'zoom-thumb', 'look-around', 'peaceful-view', 'audio-mix'].every(id => { const p = document.getElementById(id), i = p.firstElementChild.getBoundingClientRect(), b = p.getBoundingClientRect(); return i.left >= b.left && i.right <= b.right && i.top >= b.top && i.bottom <= b.bottom; }) };
    });
    await page.screenshot({ path: `${out}/${width}.png`, clip: { x: 0, y: 0, width, height: 330 } });
    // The tightest line: a danger warning, the goal, its travel time and Hurry together.
    const tight = await page.evaluate(() => {
      const g = document.getElementById('gate'); g.hidden = false; g.dataset.danger = 'high'; g.textContent = 'Dangerous';
      document.getElementById('no-xp').hidden = false;
      const d = document.getElementById('dest'); d.hidden = false;
      const x = e => e.getBoundingClientRect();
      return { name: Math.round(x(d.querySelector('span')).width), spill: Math.round(x(d.querySelector('.dest-eta')).right - x(d).right), overlap: x(g).right > x(d).left || x(d).right > x(document.getElementById('hurry')).left };
    });
    await page.screenshot({ path: `${out}/${width}-danger.png`, clip: { x: 0, y: 0, width, height: 330 } });
    const right = r.box.settings[2], b = r.box;
    const off = ['hurry', 'quest-tracker', 'tools'].filter(k => b[k] && Math.abs(b[k][2] - right) > 1);
    if (Math.abs(b.tools[0] - b.settings[0]) > 1) off.push('strip width');
    if (b.dest[2] > b.hurry[0] || b.gems[2] > b.shop[0]) off.push('overlap');
    if (!r.iconFits) off.push('icon outside its button');
    if (tight.spill > 0 || tight.overlap) off.push('danger line');
    if (off.length) bad++;
    console.log(width, off.length ? 'OFF: ' + off : 'ok', JSON.stringify(tight), JSON.stringify(b));
    await page.close();
  }));
} finally { await browser.close(); await server.close(); }
process.exitCode = bad ? 1 : 0;
