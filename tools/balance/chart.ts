import type { Daily, Metric, Report } from './engine';

export const metrics: Record<Metric, [string, string]> = {
  level: ['Hero level', 'Shading spans the 10th to 90th percentiles of average hero level across parties.'],
  dps: ['Party DPS', 'Expected damage per second, including attack speed and learned spells.'],
  power: ['Party power', 'Encounter strength where the party beats a normal enemy in about four seconds.'],
  renown: ['Renown', 'Highest encounter rank beaten during active play. Renown raises gear caps.'],
  gear: ['Gear level', 'Average upgrade level across the twelve equipped items.'],
  tier: ['Gear tier', 'Average item tier across the twelve equipped items.'],
  xp: ['XP earned', 'Cumulative experience shared across all four heroes.'],
  gold: ['Gold earned', 'Cumulative gold from active play, away rewards and salvage.'],
  spent: ['Gold spent', 'Cumulative gold used for tier purchases and upgrades.'],
  distance: ['World distance', 'Average share of the distance from home to the opposite side of the planet.'],
  wall: ['Travel blocked', 'Share of parties that reached their power limit at least once that day.'],
  plateau: ['XP plateau', 'Share of parties earning below 5% of normal XP due to the level gap at day’s end.'],
};

export const percentage = (m: Metric) => ['distance', 'wall', 'plateau'].includes(m);
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const fmt = (n: number) => Math.abs(n) >= 10000 ? compact.format(n) : decimal.format(n);
export const signed = (n: number) => Math.abs(n) < 0.005 ? '0' : (n > 0 ? '+' : '−') + fmt(Math.abs(n));
export const show = (n: number, m: Metric) => fmt(n) + (percentage(m) ? '%' : '');

const el = (id: string) => document.getElementById(id)!;
const holder = el('chart');
const scrub = el('scrub') as HTMLInputElement;
const metric = el('metric') as HTMLSelectElement;
for (const [key, [name]] of Object.entries(metrics)) metric.add(new Option(name, key));
let report: Report | undefined;
const left = 52, right = 16;
let width = 0;

export function draw(data: Report) {
  report = data;
  scrub.max = String(data.config.days);
  scrub.value = scrub.max;
  scrub.disabled = data.config.days === 1;
  plot();
}

function plot() {
  if (!report) return;
  const m = metric.value as Metric;
  const a = report.control.days, b = report.variant.days, n = a.length;
  width = Math.max(120, holder.clientWidth - left - right);
  const height = holder.clientHeight - 42;
  const day = scrub.valueAsNumber - 1;
  const x = (i: number) => left + (n === 1 ? 0.5 : i / (n - 1)) * width;
  const peak = Math.max(1, ...[...a, ...b].map(d => m === 'level' ? Math.max(d.level, d.p90) : d[m]));
  const unit = 10 ** Math.floor(Math.log10(peak / 10));
  const ceiling = percentage(m) ? 100 : 4 * unit * Math.ceil(peak / (4 * unit));
  const y = (value: number) => 12 + height * (1 - value / ceiling);
  const parts: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const v = i * ceiling / 4;
    parts.push(`<path d="M${left} ${y(v)}h${width}" stroke="#2d4053"/><text x="${left - 10}" y="${y(v)+4}" text-anchor="end">${compact.format(v)}${percentage(m) ? '%' : ''}</text>`);
  }
  const ticks = Math.min(n, Math.max(2, Math.floor(width / 55)), 9);
  for (let i = 0; i < ticks; i++) {
    const k = Math.round(i * (n - 1) / Math.max(1, ticks - 1));
    parts.push(`<text x="${x(k)}" y="${height + 34}" text-anchor="middle">${k + 1}</text>`);
  }
  function line(rows: Daily[], color: string, dashed: boolean) {
    const points = (key: keyof Daily) => rows.map((d, i) => x(i) + ',' + y(d[key]));
    if (m === 'level') {
      parts.push(`<polygon points="${[...points('p90'), ...points('p10').reverse()].join(' ')}" fill="${color}" opacity=".11"/>`);
    }
    parts.push(`<polyline points="${points(m).join(' ')}" fill="none" stroke="${color}" stroke-width="${dashed ? 3 : 2.5}" stroke-dasharray="${dashed ? '6 5' : 'none'}" stroke-linejoin="round"/>`);
  }
  line(b, 'var(--amber)', false);
  line(a, 'var(--mint)', true);
  parts.push(`<path d="M${x(day)} 10v${height+2}" stroke="#b0c2d5" stroke-dasharray="3 3"/>`);
  const va = a[day][m], vb = b[day][m];
  for (const [value, color, r] of [[va, 'var(--mint)', 6], [vb, 'var(--amber)', 4]] as const) {
    parts.push(`<circle cx="${x(day)}" cy="${y(value)}" r="${r}" fill="${color}" stroke="var(--panel)" stroke-width="1.5"/>`);
  }
  holder.innerHTML = '<svg>' + parts.join('') + '</svg>';
  el('cursor').textContent = 'Day ' + (day + 1);
  el('before').textContent = 'Baseline ' + show(va, m);
  el('after').textContent = 'Variant ' + show(vb, m);
  el('diff').textContent = signed(vb - va) + (percentage(m) ? ' pp' : '');
  el('description').textContent = metrics[m][1];
  holder.setAttribute('aria-label', metrics[m][0] + '. ' + el('cursor').parentElement!.innerText);
}
function inspect(e: PointerEvent) {
  if (!report || width <= 0) return;
  const p = (e.clientX - holder.getBoundingClientRect().left - left) / width;
  const day = 1 + Math.round(Math.min(1, Math.max(0, p)) * (report.config.days - 1));
  if (scrub.valueAsNumber !== day) { scrub.valueAsNumber = day; plot(); }
}
holder.onpointermove = inspect;
holder.onpointerdown = inspect;
scrub.oninput = plot;
metric.onchange = plot;
new ResizeObserver(plot).observe(holder);
