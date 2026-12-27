// Every monster design seen from all round (monsters/turned.ts), as the fight camera shows it: from the
// party's side (0), then swung round. F/P: drawn from the front / in profile. Prints the cost of a new side.
//   PLAYWRIGHT=/path/to/node_modules/playwright [ONLY=cat,3] node tools/monster-turn-sheet.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/monster-turns`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('pageerror', e => { console.error('page error:', e.message); process.exitCode = 1; });
  await page.goto(server.resolvedUrls.local[0] + 'tools/monster-sheet.html');
  const n = await page.evaluate(async only => {
    const A = await import('/src/art.ts'), S = await import('/src/monsters/species.ts'), P = await import('/src/monsters/spawn.ts');
    const looks = A.ARCHETYPES.map((name, archetype) => ({ name: `${archetype} ${name}`, id: String(archetype), look: { archetype, hue: 110 + archetype * 40, size: 1, seed: 3 } }));
    const seen = new Set();
    for (const s of S.SPECIES) if (s.body && !seen.has(s.body)) { seen.add(s.body); looks.push({ name: s.body, id: s.body, look: { ...P.lookOf(s, 3, 1), size: 1 } }); }
    return (window.L = looks.filter(l => !only.length || only.includes(l.id))).length;
  }, (process.env.ONLY ?? '').split(',').filter(Boolean));
  const rows = 12;
  for (let sheet = 0; sheet * rows < n; sheet++) {
    const ms = await page.evaluate(async ([from, rows]) => {
      const A = await import('/src/art.ts'), list = window.L.slice(from, from + rows), views = [0, 30, 60, 90, 135, 180, -135, -90, -45], CW = 128, CH = 120;
      const c = document.getElementById('c'); c.width = CW * views.length; c.height = CH * rows;
      const ctx = c.getContext('2d'); let t = 0, k = 0;
      ctx.fillStyle = '#4c7a3c'; ctx.fillRect(0, 0, c.width, c.height);
      list.forEach((l, r) => views.forEach((v, i) => {
        const t0 = performance.now();
        ctx.setTransform(3, 0, 0, 3, i * CW + CW / 2, r * CH + CH - 10);
        A.monster(ctx, l.look, 0.05, false, 0, v * Math.PI / 180);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (v) { t += performance.now() - t0; k++; }
        ctx.fillStyle = '#fff'; ctx.font = '11px sans-serif';
        ctx.fillText(i ? `${v}` : `${l.name} ${A.monsterFrontal(l.look.archetype, l.look.body) ? 'F' : 'P'}`, i * CW + 4, r * CH + 12);
      }));
      return t / k;
    }, [sheet * rows, rows]);
    await page.locator('#c').screenshot({ path: `${out}/turn-${sheet + 1}.png` });
    console.log(`${out}/turn-${sheet + 1}.png  ${ms.toFixed(1)} ms a side`);
  }
} finally { await browser.close(); await server.close(); }
