// Jobs on the Heroes screen (docs/jobs-design.md §9): the strip above the hero cards, the "?"
// dialog with its "All jobs" list, the class-change dialog and the job picker. DOM only; all rules live in progression.ts.
// main.ts passes its small DOM helpers so styles stay consistent.
//
// Job milestones (2026-12-10, Todd: "Just keep level up and the job happens at certain levels"):
// there are no job levels. Each job teaches its abilities at set hero levels; the picker lists
// what a job gives this hero at once and what comes next ("Lv 20: Twin Cleave").
import { JOB_OUTFIT_GIRL, GIRLS, type Dress } from '../art';
import { NO_CAP_HINT } from '../xphint';
import { heroNames, levelCap, type Game } from '../economy';
import { JOBS, withArticle } from './data';
import { isPromoted } from './state';
import {
  changeJob, jobCatalog, jobChangeAllowed, jobUnlockStatus, shardText, learnedAbilities, milestoneText, upcomingAbilities,
  classChangeChip, classChangeNeeds, classChangeStatus, jobTitle, shardsAvailable, type Where,
} from './progression';
import { PixelIcon, PixelModal } from '../ui/pixel';
import type { IconName } from '../ui/icons';

export { classChangeChip };

export interface JobsUi {
  game: Game;
  node: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => HTMLElementTagNameMap[K];
  button: (label: string, className: string, onClick: () => void) => HTMLButtonElement;
  portrait: (job: number, adult?: boolean, dress?: Dress) => HTMLCanvasElement;
  where: () => Where;
  /** Something changed: save, play a sound, show a notice and re-render the Heroes screen. */
  changed: (sound: 'levelup' | 'select' | 'loot', notice?: { title: string; detail: string }) => void;
  /** Open the Hero status screen for hero i. */
  openHero?: (i: number) => void;
}

/**
 * The Heroes "?" (Todd, 2026-12-10: "I don't know what the arrow or star options are"): levels and
 * job abilities in a few short lines, then the job rules.
 */
function infoDialog(ui: JobsUi) {
  const { game: g, node, button } = ui;
  const m = PixelModal('Levels and jobs');
  const shards = shardsAvailable(g);
  m.body.append(
    node('p', '', `↑ Levels: everyone still standing at the end of a fight shares its XP, and heroes level up on their own. More HP, attack and defense. ${NO_CAP_HINT}`),
    node('p', '', '★ Each job teaches its abilities at set levels (Lv 1, 5, 10, 20, 30; grown-up forms at 25, 35, 45). Heroes use them on their own in battle.'),
    node('p', 'panel-meta', `Change jobs in any town: the new job's abilities up to the hero's level come at once, and nothing learned is lost. Rare jobs unlock on their own: when a job's needs are met, the party spends Star Shards found around the world (you have ${shards}).`),
    button('All jobs', 'chip', () => { m.close(); allJobsDialog(ui); }),
  );
}

let redraw: (() => void) | null = null;
/** A job unlocked: redraw an open All jobs or job picker window in place. */
export const refreshJobsWindow = () => redraw?.();

/** A pixel window whose body `fill` can draw again, keeping the scroll. */
function liveModal(title: string, className: string, fill: (body: HTMLElement, close: () => void) => void) {
  const m = PixelModal(title, { className, onClose: () => { if (redraw === draw) redraw = null; } });
  const draw = () => {
    const top = m.body.scrollTop;
    m.body.replaceChildren();
    fill(m.body, m.close);
    m.body.scrollTop = top;
  };
  redraw = draw;
  draw();
}

/** Every job with its unlock needs, abilities and spells, grown-up form included. Not hero specific. */
function allJobsDialog(ui: JobsUi) {
  liveModal('All jobs', 'job-picker all-jobs', body => fillAllJobs(ui, body));
}

function fillAllJobs(ui: JobsUi, body: HTMLElement) {
  const { game: g, node } = ui;
  body.append(node('p', 'panel-meta', `Levels are hero levels. You have ${shardText(shardsAvailable(g))}. To grow up: ${Object.values(classChangeNeeds()).join('; ')}.`));
  for (const [j, job] of jobCatalog(g).entries()) {
    const r = node('div', `job-row${job.unlocked ? '' : ' locked'}`);
    const label = node('span');
    label.append(node('strong', '', job.name), node('small', '', job.role), node('small', 'job-status', job.status), node('small', '', job.requires));
    const ladder = node('ul', 'jp-ladder');
    for (const a of job.abilities) ladder.append(node('li', '', milestoneText(a)));
    ladder.append(node('li', 'jp-adv', 'Spells'));
    for (const s of job.spells) ladder.append(node('li', '', `Lv ${s.level}: ${s.name}`));
    ladder.append(node('li', 'jp-adv', `Grown up: ${job.adv.name}`));
    for (const a of job.adv.abilities) ladder.append(node('li', '', milestoneText(a)));
    label.append(ladder);
    r.append(ui.portrait(j), label);
    body.append(r);
  }
}

function classChangeDialog(ui: JobsUi) {
  const { game: g, node } = ui;
  const cc = classChangeStatus(g);
  const m = PixelModal('Class change');
  m.body.append(node('p', '', 'Grown-up heroes gain new abilities, +25% attack, +30% HP and 12 more gear levels. The whole party grows up together.'));
  const list = node('ul');
  for (const n of Object.values(classChangeNeeds())) list.append(node('li', '', n));
  m.body.append(node('p', '', 'Needs:'), list,
    node('p', '', cc.eligible ? 'Ready! The party grows up as soon as you close this.' : `Still missing: ${cc.missing.join('; ')}.`));
}

/** The job picker for hero i, in a pixel window: every other job with its state for this hero. */
export function openJobPicker(ui: JobsUi, i: number) {
  liveModal(`${heroNames[i]}’s job`, 'job-picker', (body, close) => fillJobPicker(ui, i, body, close));
}

function fillJobPicker(ui: JobsUi, i: number, body: HTMLElement, close: () => void) {
  const { game: g, node, button } = ui;
  const h = g.heroes[i];
  const adult = isPromoted(g, i);
  const at = jobChangeAllowed(g, ui.where());
  body.append(node('p', 'panel-meta', at.ok ? `Now ${withArticle(jobTitle(g, i))}, Lv ${h.level}. A new job's abilities up to Lv ${h.level} come at once.` : at.reason));
  for (const [j, def] of JOBS.entries()) {
    if (j === h.job) continue;
    const s = jobUnlockStatus(g, def.id);
    const r = node('div', `job-row${s.unlocked ? '' : ' locked'}`);
    const label = node('span');
    const short = s.shards - shardsAvailable(g);
    const needs = s.ready && short > 0 ? `${short} more Star Shard${short === 1 ? '' : 's'}` : [...s.missing, ...(s.shards ? [shardText(s.shards)] : [])].join(', ');
    const name = adult ? def.adv.name : def.name;
    label.append(node('strong', '', name), node('small', '', s.unlocked ? def.role : s.ready && short > 0 ? `Needs ${needs}` : `To unlock: ${needs}`));
    // Job milestones: what this job gives the hero at once, and the next two by level.
    const now = learnedAbilities(g, i, j), soon = upcomingAbilities(g, i, j).slice(0, 2);
    const ladder = node('ul', 'jp-ladder');
    if (now.length) ladder.append(node('li', 'have', `Now: ${now.map(a => a.name).join(', ')}`));
    for (const a of soon) ladder.append(node('li', '', milestoneText(a)));
    label.append(ladder);
    r.append(ui.portrait(j, adult, GIRLS[i] ? JOB_OUTFIT_GIRL : undefined), label);
    if (s.unlocked) {
      const b = button('Become', 'chip', () => {
        const res = changeJob(g, i, def.id, ui.where());
        close();
        const known = learnedAbilities(g, i).map(a => a.name);
        ui.changed('select', res.ok ? { title: `${heroNames[i]} is now ${withArticle(name)}`, detail: known.length ? `Abilities: ${known.join(', ')}` : def.role } : { title: 'Can’t change jobs here', detail: res.reason });
      });
      b.disabled = !at.ok;
      r.append(b);
    }
    body.append(r);
  }
}

/**
 * t387u: the compact strip above the Heroes cards (the per-hero job info moved into each card):
 * where jobs can change, Star Shards, the class-change chip and a "?" for the long text.
 */
export function jobsStrip(ui: JobsUi): HTMLElement {
  const { game: g, node, button } = ui;
  const at = jobChangeAllowed(g, ui.where());
  const strip = node('div', 'jobs-strip');
  strip.append(
    // (No icon: the sparkle read as a "+" next to the number.)
    node('span', 'stat-chip icon-chip', shardText(shardsAvailable(g))),
  );
  if (at.ok) strip.append(node('span', 'stat-chip jobs-here on', `Jobs · ${at.town[0].toUpperCase()}${at.town.slice(1)}`));
  const help = button('?', 'chip', () => infoDialog(ui));
  help.classList.add('jobs-help');
  help.setAttribute('aria-label', 'What are levels and jobs?');
  strip.append(help);
  const cc = classChangeChip(g);
  if (cc) {
    const c = button(cc, 'chip', () => classChangeDialog(ui));
    c.classList.add('stat-chip', 'cc-chip');
    if (classChangeStatus(g).eligible) c.classList.add('on');
    strip.append(c);
  }
  return strip;
}

/** A small chip: pixel icon + number, with the words in its tooltip / label. */
export function iconChip(ui: Pick<JobsUi, 'node'>, icon: IconName, text: string, label: string) {
  const c = ui.node('span', 'stat-chip icon-chip');
  c.append(PixelIcon(icon), ui.node('b', '', text));
  c.title = label;
  c.setAttribute('aria-label', `${label}: ${text}`);
  return c;
}
