// Plot camera yaw vs party heading over time from tools/cam-trace.ts output (before and after).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/cam-trace-plot.mjs <before.json> <after.json> <out.png>
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const [beforeP, afterP, out] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const sets = [beforeP, afterP].filter(Boolean).map(p => JSON.parse(readFileSync(p, 'utf8')));
const W = 560, H = 300, M = { l: 52, r: 14, t: 34, b: 36 };
const COL = { target: '#9aa3ad', heading: '#2f6fd6', body: '#e08a1e', camera: '#c2185b' };

function panel(run, label) {
  const rows = run.rows, tMax = rows[rows.length - 1].t;
  const vals = rows.flatMap(r => [r.target, r.heading, r.camera, r.body].filter(v => v !== null));
  const lo = Math.floor(Math.min(...vals, 0) / 45) * 45, hi = Math.ceil(Math.max(...vals, 0) / 45) * 45;
  const x = t => M.l + (t / tMax) * (W - M.l - M.r), y = v => M.t + (1 - (v - lo) / (hi - lo || 1)) * (H - M.t - M.b);
  const line = (k, c, wdt, dash = '') => `<polyline fill="none" stroke="${c}" stroke-width="${wdt}" ${dash ? `stroke-dasharray="${dash}"` : ''} points="${rows.filter(r => r[k] !== null).map(r => `${x(r.t).toFixed(1)},${y(r[k]).toFixed(1)}`).join(' ')}"/>`;
  let grid = '';
  for (let v = lo; v <= hi; v += 45) grid += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}" stroke="#e6e8eb"/><text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}°</text>`;
  for (let t = 0; t <= tMax + 1e-6; t += 2) grid += `<text x="${x(t)}" y="${H - M.b + 16}" text-anchor="middle">${t}s</text>`;
  const s = run.stats;
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" font-size="11" fill="#444">
    <text x="${M.l}" y="16" font-size="13" font-weight="600" fill="#222">${label}: ${run.name}</text>
    <text x="${W - M.r}" y="16" text-anchor="end">camera peak ${s.peakCamSpeed}°/s · moved ${s.camSpan}°</text>
    ${grid}
    ${line('target', COL.target, 1.5, '4 3')}${line('heading', COL.heading, 1.5)}${line('body', COL.body, 1.5)}${line('camera', COL.camera, 2.5)}
  </svg>`;
}
const legend = Object.entries({ target: 'scripted heading', heading: 'party walking heading', body: 'party body facing (new)', camera: 'camera yaw' })
  .map(([k, t]) => `<span style="margin-right:16px"><span style="display:inline-block;width:18px;height:3px;background:${COL[k]};vertical-align:middle;margin-right:5px"></span>${t}</span>`).join('');
const cols = sets.map(s => `<div>${s.runs.map(r => panel(r, s.label)).join('')}</div>`).join('');
const html = `<html><body style="margin:0;padding:14px;background:#fff;font:12px system-ui,sans-serif;color:#333">
  <div style="font-size:15px;font-weight:600;margin-bottom:4px">Overworld camera yaw vs party heading (bearings relative to the start heading)</div>
  <div style="margin-bottom:8px">${legend}</div><div style="display:flex;gap:10px">${cols}</div></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 20 + sets.length * (W + 10), height: 2 * H + 80 }, deviceScaleFactor: 2 });
await page.setContent(html);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(out);
