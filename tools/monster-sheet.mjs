// Monster variety contact sheet: every species with a body plan of its own (monsters/bodies.ts), in
// its idle, walk and attack poses, with its name, home and spawn rule.
//   [ONLY=id,id] PLAYWRIGHT=/path/to/node_modules/playwright node tools/monster-sheet.mjs [outdir]
// Writes monster-sheet-N.png (sheets of ROWS species) and monster-sizes.png (each at its game size, side by side).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/monsters`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.goto(url + 'tools/monster-sheet.html', { waitUntil: 'load' });
  const rows = Number(process.env.ROWS ?? 13);
  // ONLY=hay-haunt,logjaw draws just those.
  const ids = await page.evaluate(async only => (await import('/src/monsters/species.ts')).SPECIES.filter(s => s.body && (!only.length || only.includes(s.id))).map(s => s.id), (process.env.ONLY ?? '').split(',').filter(Boolean));
  const n = ids.length;
  if (!n) throw new Error('no body-plan monster matches ONLY');
  for (let sheet = 0; sheet * rows < n; sheet++) {
    await page.evaluate(async ([from, rows, ids]) => {
      const A = await import('/src/art.ts');
      const S = await import('/src/monsters/species.ts');
      const P = await import('/src/monsters/spawn.ts');
      const B = await import('/src/monsters/bodies.ts');
      const list = S.SPECIES.filter(s => ids.includes(s.id)).slice(from, from + rows);
      const CELL = 150, NAME = 210, poses = [['idle', 0, 0], ['idle', 0, 2], ['walk', 1, 1], ['walk', 1, 3], ['wind-up', 2, 0], ['strike', 3, 0]];
      const c = document.getElementById('c');
      c.width = NAME + CELL * poses.length; c.height = 26 + CELL * list.length;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#1d2030'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#ccd';
      poses.forEach(([p, , f], i) => ctx.fillText(`${p} f${f}`, NAME + i * CELL + 8, 18));
      const rule = r => !r ? '' : [r.time && r.time !== 'any' ? `${r.time} only` : '', r.near ? `near ${r.near}` : '', r.water ? `water:${r.water}` : '', r.minAlt ? `alt>=${r.minAlt}` : '', r.solo ? 'solo giant' : ''].filter(Boolean).join(', ');
      list.forEach((s, row) => {
        const y0 = 26 + row * CELL;
        ctx.fillStyle = row % 2 ? '#262a3c' : '#2c3146'; ctx.fillRect(0, y0, c.width, CELL);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.fillText(s.name, 8, y0 + 24);
        ctx.font = '12px sans-serif'; ctx.fillStyle = '#aab';
        ctx.fillText(`${S.HOMES[s.home].name}`, 8, y0 + 44);
        ctx.fillText(`body ${s.body}${s.trait ? ` + ${s.trait}` : ''}`, 8, y0 + 62);
        ctx.fillText(rule(s.rule) || 'any time', 8, y0 + 80);
        ctx.fillText(`attack: ${s.attack}`, 8, y0 + 98);
        const look = P.lookOf(s, 3, 1);
        const body = B.BODIES[s.body];
        poses.forEach(([, act, f], i) => {
          ctx.fillStyle = '#3a4a3a'; ctx.fillRect(NAME + i * CELL + 4, y0 + 4, CELL - 8, CELL - 8);
          const k = look.size === 2 ? 2.2 : 3;
          ctx.setTransform(k, 0, 0, k, NAME + i * CELL + CELL / 2, y0 + CELL - 14);
          const fast = (body.fast ?? 5) * (act === 0 ? 0.6 : 1);
          const phase = act >= 2 ? 0.001 : (f + 0.01) / fast;
          A.monster(ctx, look, phase, false, act);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        });
      });
    }, [sheet * rows, rows, ids]);
    const file = `${out}/monster-sheet-${sheet + 1}.png`;
    await page.locator('#c').screenshot({ path: file });
    console.log(file);
  }
  // Every new species at its game scale (1x map sprite, then the 3x battle sprite) on a grass strip.
  await page.evaluate(async ids => {
    const A = await import('/src/art.ts');
    const S = await import('/src/monsters/species.ts');
    const P = await import('/src/monsters/spawn.ts');
    const list = S.SPECIES.filter(s => ids.includes(s.id));
    const c = document.getElementById('c'), per = 10, CW = 110, CH = 120;
    c.width = per * CW; c.height = Math.ceil(list.length / per) * CH;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#4c7a3c'; ctx.fillRect(0, 0, c.width, c.height);
    list.forEach((s, i) => {
      const x = (i % per) * CW + CW / 2, y = Math.floor(i / per) * CH + CH - 24;
      ctx.setTransform(2, 0, 0, 2, x, y);
      A.monster(ctx, P.lookOf(s, 5, 1), 0.3, false, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#fff'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(s.name, x, y + 16);
    });
  }, ids);
  await page.locator('#c').screenshot({ path: `${out}/monster-sizes.png` });
  console.log(`${out}/monster-sizes.png`);
} finally {
  await browser.close();
  await server.close();
}
