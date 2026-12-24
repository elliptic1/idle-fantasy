// Contact sheets of the Hero screen's tap moves (src/ui/heroMoves.ts), drawn by the real screen on a
// stepped clock: one row per move, time running left to right.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/hero-moves-shot.mjs [outdir]   # default ~/if-screenshots
// hero-moves-shared.png: one hero, every shared move; hero-moves-jobs.png: each attack style's signature.
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const page0 = '/__hero-moves';
const server = await createServer({
  root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  plugins: [{ name: 'page', configureServer(s) { s.middlewares.use(page0, (_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><link rel="stylesheet" href="/src/style.css"><div id="game" style="position:fixed;inset:0"></div>'); }); } }],
});
await server.listen();
const url = server.resolvedUrls.local[0].replace(/\/$/, '') + page0;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let failed = false;
try {
  await Promise.all(['shared', 'jobs'].map(async sheet => {
    const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
    page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
    await page.goto(url);
    const { png, rows } = await page.evaluate(async sheet => {
      const [{ openHeroView }, { newGame }, { JOBS }, M] = await Promise.all(['/src/ui/heroView.ts', '/src/economy.ts', '/src/jobs/data.ts', '/src/ui/heroMoves.ts'].map(m => import(m)));
      let cb = null, now = performance.now() + 1000;
      window.requestAnimationFrame = f => { cb = f; return 1; };
      Math.random = () => 0.9999;   // the shuffle keeps MOVE_IDS order
      const node = (t, c = '', x = '') => { const e = document.createElement(t); e.className = c; e.textContent = x; return e; };
      const step = ms => { now += ms; const f = cb; f(now); };
      const N = 12, rows = [], shots = [];
      const film = (job, picks) => {
        const g = newGame(Date.now(), 7);
        g.heroes[0].job = job;
        const v = openHeroView({ game: g, node, button: (l, c) => node('button', c, l), gearName: () => 'Gear', gearPicture: () => node('canvas'), levelLabel: () => 'Level up', canLevel: () => false, levelUp() {}, changeJob() {}, sound() {}, onClose() {} }, 0);
        const stage = document.querySelector('.hv-stage'), cv = document.querySelector('.hv-scene');
        step(16);
        for (const id of picks) {
          for (const type of ['pointerdown', 'pointerup']) stage.dispatchEvent(new PointerEvent(type, { clientX: 200, clientY: 200, bubbles: true }));
          const ms = M.moveTime(id) * 1000 / N, line = [];
          for (let k = 0; k < N; k++) {
            for (let s = 0; s < 4; s++) step(ms / 4 * (k || s ? 1 : 0.1));
            const c = node('canvas'); c.width = 150; c.height = 150;
            const side = Math.min(cv.width, cv.height);
            const x = c.getContext('2d'); x.drawImage(cv, (cv.width - side) / 2, cv.height - side, side, side, 0, 0, 150, 150);
            line.push(c);
          }
          step(100); step(100);
          rows.push(`${id} (${JOBS[job].name})`); shots.push(line);
        }
        v.close();
      };
      if (sheet === 'jobs') for (const anim of new Set(JOBS.map(j => j.anim))) film(JOBS.findIndex(j => j.anim === anim), [`job:${anim}`]);
      else film(0, ['job:slash', ...M.movesFor('slash', false).filter(m => !m.startsWith('job:'))]);
      const all = node('canvas'); all.width = N * 150; all.height = rows.length * 150;
      const a = all.getContext('2d');
      shots.forEach((line, y) => { line.forEach((c, x) => a.drawImage(c, x * 150, y * 150)); a.fillStyle = '#fff'; a.font = '14px sans-serif'; a.fillText(rows[y], 4, y * 150 + 14); });
      return { png: all.toDataURL('image/png').split(',')[1], rows };
    }, sheet);
    const file = `${out}/hero-moves-${sheet}.png`;
    writeFileSync(file, Buffer.from(png, 'base64'));
    console.log(file, rows.length, 'moves');
  }));
} finally {
  await browser.close();
  await server.close();
}
if (failed) process.exit(1);
