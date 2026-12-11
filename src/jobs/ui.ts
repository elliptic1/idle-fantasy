// Jobs on the Heroes screen (docs/jobs-design.md §9): the strip above the hero cards, the "?"
// dialog, the class-change dialog and the job picker. DOM only; all rules live in progression.ts.
// main.ts passes its small DOM helpers so styles stay consistent.
//
// Job milestones (2026-12-10, Todd: "Just keep level up and the job happens at certain levels"):
// there are no job levels. Each job teaches its abilities at set hero levels; the picker lists
// what a job gives this hero at once and what comes next ("Lv 20: Twin Cleave").
import { levelCapInfo } from '../levelcap';
import { milestoneFoeLevel } from '../bigworld/gen';
import { heroNames, levelCap, type Game } from '../economy';
import { CLASS_CHANGE, JOBS, withArticle } from './data';
import { isPromoted } from './state';
import {
  attuneJob, changeJob, jobChangeAllowed, jobUnlockStatus, learnedAbilities, milestoneText, upcomingAbilities,
  classChangeChip, classChangeStatus, jobTitle, shardsAvailable, type Where,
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

/**
 * The Heroes "?" (Todd, 2026-12-10: "I don't know what the arrow or star options are"): levels and
 * job abilities in a few short lines, then the job rules.
 */
function infoDialog(ui: JobsUi) {
  const { game: g, node } = ui;
  const m = PixelModal('Levels and jobs');
  const shards = shardsAvailable(g);
  m.body.append(
    node('p', '', `↑ Level up: spends XP on the hero's level. More HP, attack and defense. ${levelCapInfo(g).hint}`),
    node('p', '', '★ Each job teaches its abilities at set levels (Lv 1, 5, 10, 20, 30; grown-up forms at 25, 35, 45). Heroes use them on their own in battle.'),
    node('p', 'panel-meta', `Change jobs in any town: the new job's abilities up to the hero's level come at once, and nothing learned is lost. Rare jobs are attuned with Star Shards found around the world (you have ${shards}).`),
  );
}

function classChangeDialog(ui: JobsUi) {
  const { game: g, node } = ui;
  const cc = classChangeStatus(g);
  const m = PixelModal('Class change');
  m.body.append(node('p', '', 'Grown-up heroes gain new abilities, +25% attack, +30% HP and 12 more gear levels. The whole party grows up together.'));
  const list = node('ul');
  const need = [`beat a Lv ${milestoneFoeLevel(CLASS_CHANGE.renown)} foe`, `every hero Lv ${CLASS_CHANGE.heroLevel}`, `the trial “${CLASS_CHANGE.questTitle}”, or beat a Lv ${milestoneFoeLevel(CLASS_CHANGE.questOrRenown)} foe`];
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
  m.body.append(node('p', 'panel-meta', at.ok ? `Now ${withArticle(jobTitle(g, i))}, Lv ${h.level}. A new job's abilities up to Lv ${h.level} come at once.` : at.reason));
  for (const [j, def] of JOBS.entries()) {
    if (j === h.job) continue;
    const s = jobUnlockStatus(g, def.id);
    const r = node('div', `job-row${s.unlocked ? '' : ' locked'}`);
    const label = node('span');
    const name = adult ? def.adv.name : def.name;
    label.append(node('strong', '', name), node('small', '', s.unlocked ? def.role : s.ready ? `Attune with ${s.shards} Star Shard${s.shards === 1 ? '' : 's'}` : `Needs ${s.missing.join(', ')}`));
    // Job milestones: what this job gives the hero at once, and the next two by level.
    const now = learnedAbilities(g, i, j), soon = upcomingAbilities(g, i, j).slice(0, 2);
    const ladder = node('ul', 'jp-ladder');
    if (now.length) ladder.append(node('li', 'have', `Now: ${now.map(a => a.name).join(', ')}`));
    for (const a of soon) ladder.append(node('li', '', milestoneText(a)));
    label.append(ladder);
    r.append(ui.portrait(j, adult), label);
    if (s.unlocked) {
      const b = button('Become', 'chip', () => {
        const res = changeJob(g, i, def.id, ui.where());
        m.close();
        const known = learnedAbilities(g, i).map(a => a.name);
        ui.changed('select', res.ok ? { title: `${heroNames[i]} is now ${withArticle(name)}`, detail: known.length ? `Abilities: ${known.join(', ')}` : def.role } : { title: 'Can’t change jobs here', detail: res.reason });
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
 * where jobs can change, Star Shards, the class-change chip and a "?" for the long text.
 */
export function jobsStrip(ui: JobsUi): HTMLElement {
  const { game: g, node, button } = ui;
  const at = jobChangeAllowed(g, ui.where());
  const strip = node('div', 'jobs-strip');
  strip.append(
    // (No icon: the sparkle read as a "+" next to the number.)
    node('span', 'stat-chip icon-chip', `${shardsAvailable(g)} Star Shard${shardsAvailable(g) === 1 ? '' : 's'}`),
  );
  if (at.ok) strip.append(node('span', 'stat-chip on', `Jobs · ${at.town[0].toUpperCase()}${at.town.slice(1)}`));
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
