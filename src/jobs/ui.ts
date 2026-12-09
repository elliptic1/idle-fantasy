// Jobs section of the Heroes screen (docs/jobs-design.md §9). DOM only; all rules live in
// progression.ts. main.ts passes its small DOM helpers so styles stay consistent.
//
// Layout (Todd, 705174a): a compact header ("Jobs · Thistlestead", a few stat chips, a "?" that
// opens the long explanations), then one card per hero with the portrait, a "Job" button right
// under it (opens the job picker), the job info, and the JL-up button on the right. Tapping the
// portrait or the name opens the Hero status screen.
import { format, heroNames, type Game } from '../economy';
import { CLASS_CHANGE, JOBS, jobOf, withArticle } from './data';
import { isPromoted, jobLevel } from './state';
import {
  attuneJob, canJobLevel, changeJob, jobChangeAllowed, jobLevelCap, jobLevelCost, jobLevelUp, jobUnlockStatus,
  classChangeChip, classChangeStatus, jobTitle, learnedAbilities, nextAbility, shardsAvailable, type Where,
} from './progression';
import { PixelIcon, PixelModal } from '../ui/pixel';
import type { IconName } from '../ui/icons';

export { classChangeChip };

export interface JobsUi {
  game: Game;
  node: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => HTMLElementTagNameMap[K];
  button: (label: string, className: string, onClick: () => void) => HTMLButtonElement;
  portrait: (job: number, adult?: boolean) => HTMLCanvasElement;
  where: () => Where;
  /** Something changed: save, play a sound, show a notice and re-render the Heroes screen. */
  changed: (sound: 'levelup' | 'select' | 'loot', notice?: { title: string; detail: string }) => void;
  /** Open the Hero status screen for hero i. */
  openHero?: (i: number) => void;
}

function infoDialog(ui: JobsUi) {
  const { game: g, node } = ui;
  const m = PixelModal('About jobs');
  m.body.append(
    node('p', '', 'Every hero has a job. Job levels (JL) cost XP and teach abilities your heroes use on their own in battle.'),
    node('p', '', `The job level cap is JL ${jobLevelCap(g)} now and rises with your Renown (up to JL 8).`),
    node('p', '', 'Change jobs at any town (or at camp before your first fight). Each job keeps its own JL, so switching back loses nothing.'),
    node('p', '', `Some jobs unlock from other jobs’ levels and Renown; the rarest are attuned with Star Shards found around the world (you have ${shardsAvailable(g)}).`),
  );
}

function classChangeDialog(ui: JobsUi) {
  const { game: g, node } = ui;
  const cc = classChangeStatus(g);
  const m = PixelModal('Class change');
  m.body.append(node('p', '', 'Grown-up heroes gain new abilities, +25% attack, +30% HP and 12 more gear levels. The whole party grows up together.'));
  const list = node('ul');
  const need = [`Renown ${CLASS_CHANGE.renown}`, `every hero Lv ${CLASS_CHANGE.heroLevel}`, `the trial “${CLASS_CHANGE.questTitle}”, or Renown ${CLASS_CHANGE.questOrRenown}`];
  for (const n of need) list.append(node('li', '', n));
  m.body.append(node('p', '', 'Needs:'), list,
    node('p', '', cc.eligible ? 'Ready! The party grows up as soon as you close this.' : `Still missing: ${cc.missing.join('; ')}.`));
}

/** The job picker for hero i, in a pixel window: every other job with its state for this hero. */
export function openJobPicker(ui: JobsUi, i: number) {
  const { game: g, node, button } = ui;
  const h = g.heroes[i];
  const adult = isPromoted(g, i);
  const at = jobChangeAllowed(g, ui.where());
  const m = PixelModal(`${heroNames[i]}’s job`, { className: 'job-picker' });
  m.body.append(node('p', 'panel-meta', at.ok ? `Now ${withArticle(jobTitle(g, i))}. Each job keeps its own JL.` : at.reason));
  for (const [j, def] of JOBS.entries()) {
    if (j === h.job) continue;
    const s = jobUnlockStatus(g, def.id);
    const r = node('div', `job-row${s.unlocked ? '' : ' locked'}`);
    const label = node('span');
    const name = adult ? def.adv.name : def.name;
    label.append(node('strong', '', name), node('small', '', s.unlocked ? `JL ${jobLevel(g, i, j)} · ${def.role}` : s.ready ? `Attune with ${s.shards} Star Shard${s.shards === 1 ? '' : 's'}` : `Needs ${s.missing.join(', ')}`));
    r.append(ui.portrait(j, adult), label);
    if (s.unlocked) {
      const b = button('Become', 'chip', () => {
        const res = changeJob(g, i, def.id, ui.where());
        m.close();
        ui.changed('select', res.ok ? { title: `${heroNames[i]} is now ${withArticle(name)}`, detail: `JL ${jobLevel(g, i)} · ${def.role}` } : { title: 'Can’t change jobs here', detail: res.reason });
      });
      b.disabled = !at.ok;
      r.append(b);
    } else if (s.ready && s.shards > 0) {
      const b = button(`Attune · ${s.shards}`, 'chip on', () => {
        if (attuneJob(g, def.id)) { m.close(); ui.changed('loot', { title: `${def.name} unlocked!`, detail: 'Any hero can now take this job at a town.' }); }
      });
      b.disabled = !s.canAttune;
      r.append(b);
    }
    m.body.append(r);
  }
}

/**
 * t387u: the compact strip above the Heroes cards (the per-hero job info moved into each card):
 * where jobs can change, job cap, Star Shards, the class-change chip and a "?" for the long text.
 */
export function jobsStrip(ui: JobsUi): HTMLElement {
  const { game: g, node, button } = ui;
  const at = jobChangeAllowed(g, ui.where());
  const strip = node('div', 'jobs-strip');
  strip.append(
    iconChip(ui, 'star', `max ${jobLevelCap(g)}`, 'Job level cap (rises with Renown)'),
    iconChip(ui, 'sparkle', String(shardsAvailable(g)), 'Star Shards'),
  );
  if (at.ok) strip.append(node('span', 'stat-chip on', `Jobs · ${at.town[0].toUpperCase()}${at.town.slice(1)}`));
  const help = button('?', 'chip', () => infoDialog(ui));
  help.classList.add('jobs-help');
  help.setAttribute('aria-label', 'About jobs');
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

/** One job level for hero i, with its sound and notice (the Heroes cards and the Hero sheet). */
export function raiseJob(ui: JobsUi, i: number) {
  const g = ui.game;
  const jl = jobLevel(g, i), title = jobTitle(g, i);
  const got = jobLevelUp(g, i);
  if (!got) return false;
  ui.changed('levelup', got.length ? { title: `${heroNames[i]} learned ${got.map(a => a.name).join(', ')}!`, detail: `${title} JL ${jl + 1}. Used automatically in battle.` } : undefined);
  return true;
}

export function jobsSection(ui: JobsUi): HTMLElement {
  const { game: g, node, button } = ui;
  const wrap = node('section', 'jobs');
  const at = jobChangeAllowed(g, ui.where());

  // Header: title, chips, "?".
  const head = node('div', 'jobs-head');
  head.append(node('h2', 'hero-label', at.ok ? `Jobs · ${at.town[0].toUpperCase()}${at.town.slice(1)}` : 'Jobs'));
  const help = button('?', 'chip', () => infoDialog(ui));
  help.classList.add('jobs-help');
  help.setAttribute('aria-label', 'About jobs');
  head.append(help);
  wrap.append(head);
  if (!at.ok) wrap.append(node('p', 'panel-meta', at.reason));
  const chips = node('div', 'jobs-chips');
  chips.append(node('span', 'stat-chip', `Job cap JL ${jobLevelCap(g)} (rises with Renown)`), node('span', 'stat-chip', `Star Shards ${shardsAvailable(g)}`));
  const cc = classChangeChip(g);
  if (cc) {
    const c = button(cc, 'chip', () => classChangeDialog(ui));
    c.classList.add('stat-chip', 'cc-chip');
    if (classChangeStatus(g).eligible) c.classList.add('on');
    chips.append(c);
  }
  wrap.append(chips);

  g.heroes.forEach((h, i) => {
    const job = jobOf(h.job);
    const jl = jobLevel(g, i);
    const adult = isPromoted(g, i);
    const title = jobTitle(g, i);
    const card = node('div', 'party-row job-card');
    card.id = `job-card-${i}`;
    // Left column: the portrait (opens the Hero screen) with this hero's Job button under it.
    const side = node('div', 'job-side');
    const face = ui.portrait(h.job, adult);
    face.classList.add('tappable');
    face.setAttribute('role', 'button');
    face.setAttribute('aria-label', `${heroNames[i]}: open hero status`);
    face.tabIndex = 0;
    const open = () => ui.openHero?.(i);
    face.addEventListener('click', open);
    face.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    const jobBtn = button('Job', 'chip', () => openJobPicker(ui, i));
    jobBtn.classList.add('job-btn');
    jobBtn.setAttribute('aria-label', `Change ${heroNames[i]}’s job`);
    side.append(face, jobBtn);

    const info = node('div', 'row-info');
    const learned = learnedAbilities(g, i);
    const next = nextAbility(g, i);
    const name = node('strong', 'tappable', `${heroNames[i]} · ${title} · JL ${jl}`);
    name.addEventListener('click', open);
    info.append(
      name,
      node('small', '', `${job.role} · ${job.perk}`),
      node('small', 'spells', learned.length ? `Abilities: ${learned.map(a => a.name).join(', ')}` : 'No abilities yet'),
    );
    if (next) info.append(node('small', 'next', `Learns ${next.name} at JL ${next.jl}: ${next.desc}`));
    const capped = jl >= jobLevelCap(g);
    const lv = button(capped ? (jl >= 8 ? 'Mastered' : 'JL max') : `JL ${jl + 1}: ${format(jobLevelCost(h.level, jl))} XP`, 'buy xp-buy', () => {
      const got = jobLevelUp(g, i);
      if (!got) return;
      ui.changed('levelup', got.length ? { title: `${heroNames[i]} learned ${got.map(a => a.name).join(', ')}!`, detail: `${title} JL ${jl + 1}. Used automatically in battle.` } : undefined);
    });
    lv.disabled = !canJobLevel(g, i);
    lv.setAttribute('aria-label', `Raise ${heroNames[i]}’s ${title} job level`);
    card.append(side, info, lv);
    wrap.append(card);
  });
  return wrap;
}
