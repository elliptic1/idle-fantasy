// Jobs section of the Heroes screen (docs/jobs-design.md §9). DOM only; all rules live in
// progression.ts. main.ts passes its small DOM helpers so styles stay consistent.
import { format, heroNames, type Game } from '../economy';
import { JOBS, jobOf, withArticle } from './data';
import { isPromoted, jobLevel } from './state';
import {
  attuneJob, canJobLevel, changeJob, jobChangeAllowed, jobLevelCap, jobLevelCost, jobLevelUp, jobUnlockStatus,
  classChangeStatus, jobTitle, learnedAbilities, nextAbility, shardsAvailable, type Where,
} from './progression';

export interface JobsUi {
  game: Game;
  node: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => HTMLElementTagNameMap[K];
  button: (label: string, className: string, onClick: () => void) => HTMLButtonElement;
  portrait: (job: number, adult?: boolean) => HTMLCanvasElement;
  where: () => Where;
  /** Something changed: save, play a sound, show a notice and re-render the Heroes screen. */
  changed: (sound: 'levelup' | 'select' | 'loot', notice?: { title: string; detail: string }) => void;
}

export function jobsSection(ui: JobsUi): HTMLElement {
  const { game: g, node, button } = ui;
  const wrap = node('section', 'jobs');
  const at = jobChangeAllowed(g, ui.where());
  wrap.append(node('h2', 'hero-label', 'Jobs'));
  wrap.append(node('p', 'panel-meta', `${at.ok ? `Change jobs here (${at.town}).` : at.reason} Job levels cost XP and teach abilities your heroes use on their own. Job level cap ${jobLevelCap(g)} rises with Renown. Star Shards to attune: ${shardsAvailable(g)} ✦`));
  // [class change] where the party stands on growing up (docs §12)
  const cc = classChangeStatus(g);
  if (!cc.done) wrap.append(node('p', 'panel-meta cc-status', `Class change: ${cc.eligible ? 'ready!' : `needs ${cc.missing.join(' · ')}`}. Grown-up heroes gain new abilities, +25% attack, +30% HP and 12 more gear levels.`));
  g.heroes.forEach((h, i) => {
    const job = jobOf(h.job);
    const jl = jobLevel(g, i);
    const adult = isPromoted(g, i);
    const title = jobTitle(g, i);
    const row = node('div', 'party-row job-card');
    const info = node('div', 'row-info');
    const learned = learnedAbilities(g, i);
    const next = nextAbility(g, i);
    info.append(
      node('strong', '', `${heroNames[i]} · ${title} · JL ${jl}`),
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
    row.append(ui.portrait(h.job, adult), info, lv);
    wrap.append(row);

    // Job picker (collapsed): every job with its state for this hero.
    const pick = node('details', 'job-pick');
    pick.append(node('summary', '', `Change ${heroNames[i]}’s job`));
    for (const [j, def] of JOBS.entries()) {
      if (j === h.job) continue;
      const s = jobUnlockStatus(g, def.id);
      const r = node('div', `job-row${s.unlocked ? '' : ' locked'}`);
      const label = node('span');
      const name = adult ? def.adv.name : def.name;
      label.append(node('strong', '', name), node('small', '', s.unlocked ? ` · JL ${jobLevel(g, i, j)} · ${def.role}` : ` · ${s.ready ? `Attune ${s.shards} ✦` : `Needs ${s.missing.join(' · ')}`}`));
      r.append(ui.portrait(j, adult), label);
      if (s.unlocked) {
        const b = button('Become', 'chip', () => {
          const res = changeJob(g, i, def.id, ui.where());
          ui.changed('select', res.ok ? { title: `${heroNames[i]} is now ${withArticle(name)}`, detail: `JL ${jobLevel(g, i)} · ${def.role}` } : { title: 'Can’t change jobs here', detail: res.reason });
        });
        b.disabled = !at.ok;
        r.append(b);
      } else if (s.ready && s.shards > 0) {
        const b = button(`Attune ${s.shards} ✦`, 'chip on', () => {
          if (attuneJob(g, def.id)) ui.changed('loot', { title: `${def.name} unlocked!`, detail: 'Any hero can now take this job at a town.' });
        });
        b.disabled = !s.canAttune;
        r.append(b);
      }
      pick.append(r);
    }
    wrap.append(pick);
  });
  return wrap;
}
