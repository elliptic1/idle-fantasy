import { JOBS, JOB_INDEX, type JobId } from '../../src/jobs/data';
import { baseline, schedules, validate, type Experiment, type Schedule, type Tuning } from './config';
import type { Metric, Report, Summary } from './engine';
import { draw, fmt, metrics, percentage, show, signed } from './chart';

const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const select = (id: string) => el(id) as HTMLSelectElement;
const status = (message: string) => { el('status').textContent = message; };
const form = el('controls') as HTMLFormElement;
const knobs = { hp: 'Enemy HP', bossDamage: 'Boss damage', xp: 'XP rewards', gold: 'Gold payouts' };
const keys = Object.keys(knobs) as (keyof typeof knobs)[];
let report: Report = JSON.parse(el('example').textContent!);
let worker: Worker | undefined;

for (const [id, s] of Object.entries(schedules)) select('schedule').add(new Option(`${s.label} · ${s.sessions} × ${s.minutes} min`, id));
for (let i = 1; i <= 60; i++) select('bossLevel').add(new Option('Level ' + i, String(i)));
for (const key of keys) {
  const min = key === 'hp' ? 10 : 0;
  el('knobs').insertAdjacentHTML('beforeend', `<div><label for="${key}"><span class="line"><span>${knobs[key]}</span>
    <span><input type="number" id="${key}" min="${min}" max="300" required aria-label="${knobs[key]} percent"> %</span></span></label>
    <input type="range" min="${min}" max="300" id="${key}Range" aria-label="${knobs[key]} slider"></div>`);
  input(key + 'Range').oninput = () => { input(key).value = input(key + 'Range').value; };
  input(key).oninput = () => { input(key + 'Range').value = input(key).value; };
}
const slots = baseline.jobs.map((_, i) => {
  const label = document.createElement('label');
  label.textContent = 'Hero ' + (i + 1);
  const slot = document.createElement('select');
  for (const job of JOBS) slot.add(new Option(job.name, job.id));
  label.appendChild(slot);
  el('jobs').appendChild(label);
  return slot;
});

function setVariant(v: Tuning) {
  for (const k of keys) input(k).value = input(k + 'Range').value = String(v[k]);
  slots.forEach((s, i) => { s.value = v.jobs[i]; });
  changes();
}
function setConfig(c: Experiment) {
  for (const k of ['days', 'parties', 'seed', 'schedule', 'bossLevel'] as const) input(k).value = String(c[k]);
  setVariant(c.variant);
}
function read(): Experiment {
  return {
    seed: input('seed').valueAsNumber, parties: input('parties').valueAsNumber, days: input('days').valueAsNumber,
    schedule: select('schedule').value as Schedule, bossLevel: Number(select('bossLevel').value),
    variant: {
      hp: input('hp').valueAsNumber, bossDamage: input('bossDamage').valueAsNumber,
      xp: input('xp').valueAsNumber, gold: input('gold').valueAsNumber,
      jobs: slots.map(s => s.value as JobId),
    },
  };
}
function changes() {
  const c = read();
  el('changed').textContent = c.variant.jobs.some((id, i) => baseline.jobs[i] !== id) ? 'Custom' : 'Starter';
  const last = report.config;
  const same = c.seed === last.seed && c.days === last.days && c.parties === last.parties
    && c.schedule === last.schedule && c.bossLevel === last.bossLevel
    && keys.every(k => c.variant[k] === last.variant[k]) && c.variant.jobs.every((id, i) => id === last.variant.jobs[i]);
  status(same ? 'Showing this run' : 'Settings changed · Run to update');
}
form.oninput = changes;
el('reset').onclick = () => setConfig(report.config);
el('match').onclick = () => setVariant(baseline);
el('model').onclick = () => (el('help') as HTMLDialogElement).showModal();

function rows(id: string, data: (string | number)[][]) {
  el(id).innerHTML = data.map(row => '<tr>' + row.map(s => '<td>' + s + '</td>').join('') + '</tr>').join('');
}
function render() {
  const { config: c, control: a, variant: b } = report;
  const u = a.days.at(-1)!, v = b.days.at(-1)!;
  const rate = (n: number) => n * 100 / c.parties;
  const winA = rate(a.boss.win), winB = rate(b.boss.win);
  const jobs = (t: Tuning) => t.jobs.map(id => JOBS[JOB_INDEX[id]].name).join(', ');
  const custom = jobs(c.variant) !== jobs(baseline);
  const edits = keys.filter(k => c.variant[k] !== 100).map(k => knobs[k] + ' ' + c.variant[k] + '%');
  if (custom) edits.push('Custom party');
  const schedule = schedules[c.schedule];
  el('title').textContent = 'Day ' + c.days + ' comparison';
  el('context').textContent = `${c.parties} matched pair${c.parties === 1 ? '' : 's'} · ${schedule.sessions} × ${schedule.minutes} min/day · Seed ${c.seed} · ${edits.join(' · ') || 'Identical settings'}`;
  el('scenario').textContent = 'Baseline and variant start with ' + jobs(baseline) + '.';
  if (custom) el('scenario').textContent = 'Baseline uses ' + jobs(baseline) + '. Variant uses ' + jobs(c.variant) + '.';
  function card(name: string, start: number, end: number, pct = false) {
    const delta = pct ? signed(end - start) + ' pp' : start ? signed((end / start - 1) * 100) + '%' : signed(end - start);
    return `<div class="card"><span>${name}</span><strong>${fmt(end)}${pct ? '%' : ''}</strong><div class="compare"><b>${fmt(start)}${pct ? '%' : ''}</b><span>${delta}</span></div></div>`;
  }
  el('cards').innerHTML = card('Hero level', u.level, v.level) + card('Party DPS', u.dps, v.dps)
    + card('Gold earned', u.gold, v.gold) + card('Boss win rate', winA, winB, true);
  draw(report);
  const notes: string[] = [];
  if (!edits.length) notes.push('The variant matches the baseline. Move a slider or change a job to test a difference.');
  else if (winA !== winB) {
    notes.push(`${Math.abs(a.boss.win - b.boss.win)} ${winB < winA ? 'fewer' : 'more'} ${Math.abs(a.boss.win - b.boss.win) === 1 ? 'party' : 'parties'} beat the same boss.`);
    if (b.boss.timeout > a.boss.timeout) notes.push(`Timeouts rose from ${a.boss.timeout} to ${b.boss.timeout}. Check party DPS against the ten-round limit.`);
    if (b.boss.wipe > a.boss.wipe) notes.push(`Wipes rose from ${a.boss.wipe} to ${b.boss.wipe}. Check healing and incoming damage.`);
  } else notes.push('The boss win rate stayed at ' + fmt(winB) + '%.');
  const wall = b.days.find(d => d.wall >= 50);
  const previous = a.days.find(d => d.wall >= 50);
  if (wall) notes.push(`At least half the variant parties hit a travel limit on day ${wall.day}${previous ? ' (baseline day ' + previous.day + ')' : ' (baseline stayed below half)'}.`);
  else if (edits.length) notes.push('The final average hero level changed by ' + signed(v.level - u.level) + '.');
  el('findings').innerHTML = '<strong>What stands out</strong> &nbsp;' + notes.join(' ');
  const milestone = (m: Summary['milestones'][number]) => m.medianDay === null ? '— <span>0%</span>' : `Day ${m.medianDay} <span>· ${fmt(rate(m.reached))}%</span>`;
  rows('milestones', a.milestones.map((m, i) => ['Level ' + m.level, milestone(m), milestone(b.milestones[i])]));
  el('bossInfo').textContent = (c.bossLevel ? 'Level ' + c.bossLevel : 'Matched to baseline power') + ' · 10 rounds · Full health';
  const fight = (s: Summary) => [s.boss.win, s.boss.timeout, s.boss.wipe, s.boss.fled, fmt(s.boss.rounds), fmt(s.boss.hp) + '%'];
  const first = fight(a), second = fight(b);
  rows('boss', ['Wins', 'Timeouts', 'Wipes', 'Fled', 'Mean rounds', 'Party HP left'].map((name, i) => [name, first[i], second[i]]));
  rows('all', (Object.keys(metrics) as Metric[]).map(k => [metrics[k][0], show(u[k], k), show(v[k], k), signed(v[k] - u[k]) + (percentage(k) ? ' pp' : '')]));
}

function stop() {
  worker?.terminate();
  worker = undefined;
  (el('fields') as HTMLFieldSetElement).disabled = false;
  (el('load') as HTMLButtonElement).disabled = false;
  el('progress').hidden = true;
  el('run').textContent = 'Run comparison';
  el('run').classList.remove('busy');
}
form.onsubmit = e => {
  e.preventDefault();
  if (worker) { stop(); status('Stopped · Previous results kept'); return; }
  const c = read();
  try {
    validate(c);
    const url = URL.createObjectURL(new Blob([el('worker').textContent!], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    (el('fields') as HTMLFieldSetElement).disabled = true;
    (el('load') as HTMLButtonElement).disabled = true;
    const progress = el('progress') as HTMLProgressElement;
    progress.max = c.parties;
    progress.value = 0;
    progress.hidden = false;
    el('run').textContent = 'Stop simulation';
    el('run').classList.add('busy');
    status('Starting · Previous results shown');
    worker.onerror = err => { stop(); status(err.message || 'Simulation worker could not start'); };
    worker.onmessage = ({ data }) => {
      if (data.error) { stop(); status(data.error); }
      else if (data.result) { stop(); report = data.result; render(); changes(); }
      else { progress.value = data.done; status(`${data.done} of ${c.parties} pairs · Previous results shown`); }
    };
    worker.postMessage(c);
  } catch (error) { stop(); status(String(error)); }
};

function download(name: string, data: string, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = 'balance-' + report.config.seed + '-day-' + report.config.days + '.' + name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
el('save').onclick = () => download('json', JSON.stringify(report, null, 2), 'application/json');
el('csv').onclick = () => {
  const data = ['scenario,' + Object.keys(report.control.days[0]).join(',')];
  for (const side of ['control', 'variant'] as const) {
    for (const day of report[side].days) data.push([side, ...Object.values(day)].join(','));
  }
  download('csv', data.join('\n'), 'text/csv');
};
el('load').onclick = () => input('upload').click();
input('upload').onchange = async () => {
  const file = input('upload').files?.[0];
  if (!file) return;
  input('upload').value = '';
  try {
    const loaded = JSON.parse(await file.text());
    const c = loaded.config ?? loaded;
    validate(c);
    setConfig(c);
    status('Settings loaded · Run to compare');
  } catch { status('Choose a valid Balance Lab JSON file'); }
};

setConfig(report.config);
render();
