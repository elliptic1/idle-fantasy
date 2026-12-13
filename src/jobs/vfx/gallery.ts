// Dev-only spell gallery (docs §14): preview every spell at every level, recast with new seeds, and
// compare levels side by side. Opened from Settings in dev builds or with ?vfx in the URL.
import { avatar } from '../../art';
import { JOBS, JOB_INDEX, isSpell, type Ability } from '../data';
import { vfxForAbility, vfxPlan, tierName, VFX_FAMILIES, VFX_LEVEL_MAX, abilityLevel, familyOf, type SpellPlan, type VfxFamily } from './gen';
import { drawOver, drawUnder, lastOps, zoomOf, type CastScene } from './render';
import { setVfxReduced, vfxReduced } from './settings';

interface Entry { label: string; job: number; plan: (level: number, seed: number, reduced: boolean) => SpellPlan; base: number }

function entries(): Entry[] {
  const out: Entry[] = [];
  for (const [j, job] of JOBS.entries()) {
    for (const ab of [...job.abilities, ...job.adv.abilities] as Ability[]) {
      if (!isSpell(ab)) continue;
      const f = familyOf(ab);
      out.push({
        label: `${job.name}: ${ab.name} (${f.family})`, job: j, base: abilityLevel(ab, 1, false),
        plan: (level, seed, reduced) => vfxPlan({ ...f, id: ab.id, level, seed, reduced, target: vfxForAbility(ab, { rank: 1, promoted: false, seed })!.target }),
      });
    }
  }
  for (const fam of VFX_FAMILIES) out.push({ label: `Family demo: ${fam}`, job: JOB_INDEX.blackmage, base: 1, plan: (level, seed, reduced) => vfxPlan({ id: `demo_${fam}`, family: fam as VfxFamily, sub: fam === 'summon' ? 'fire' : undefined, level, seed, reduced }) });
  return out;
}

export function openSpellGallery() {
  const list = entries();
  const wrap = document.createElement('div');
  wrap.className = 'vfx-gallery';
  wrap.innerHTML = `<header><strong>Spell gallery</strong> <small>dev</small><button class="px-btn px-btn--chip" data-x>Close</button></header>`;
  const sel = document.createElement('select');
  list.forEach((e, k) => sel.append(new Option(e.label, String(k))));
  const levels = document.createElement('div');
  levels.className = 'vfx-levels';
  let level = 1, grid = false, seed = 1, auto = true;
  const lvBtns: HTMLButtonElement[] = [];
  for (let l = 1; l <= VFX_LEVEL_MAX; l++) {
    const b = document.createElement('button');
    b.className = 'px-btn px-btn--chip'; b.textContent = `L${l}`;
    b.onclick = () => { level = l; grid = false; sync(); restart(); };
    lvBtns.push(b); levels.append(b);
  }
  const mk = (label: string, on: () => void) => { const b = document.createElement('button'); b.className = 'px-btn px-btn--chip'; b.textContent = label; b.onclick = on; return b; };
  const gridBtn = mk('Compare L1–L6', () => { grid = !grid; sync(); restart(); });
  const recast = mk('Recast (new seed)', () => { seed++; restart(); });
  const autoBtn = mk('', () => { auto = !auto; sync(); });
  const redBtn = mk('', () => { setVfxReduced(!vfxReduced()); sync(); restart(); });
  const info = document.createElement('small');
  info.className = 'vfx-info';
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  const bar = document.createElement('div');
  bar.className = 'vfx-bar';
  bar.append(sel, levels, gridBtn, recast, autoBtn, redBtn);
  wrap.append(bar, cv, info);
  document.body.append(wrap);
  const sync = () => {
    lvBtns.forEach((b, k) => b.classList.toggle('on', !grid && k + 1 === level));
    gridBtn.classList.toggle('on', grid);
    autoBtn.textContent = auto ? 'Auto-recast: on' : 'Auto-recast: off';
    redBtn.textContent = vfxReduced() ? 'Effects: reduced' : 'Effects: full';
    const [w, h] = grid ? [270, 220] : [180, 220];
    if (cv.width !== w) { cv.width = w; cv.height = h; }
  };
  sel.onchange = () => { level = list[+sel.value].base; restart(); sync(); };
  let start = performance.now(), raf = 0;
  const DUR = 1.4, GAP = 0.5;
  const restart = () => { start = performance.now(); };
  cv.onclick = () => { seed++; restart(); };

  const scene = (plan: SpellPlan, t: number, W: number, H: number, job: number) => {
    ctx.fillStyle = '#28324a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3c5a3a'; ctx.fillRect(0, H * 0.62, W, H * 0.38);
    const caster = { x: Math.round(W * 0.28), y: Math.round(H * 0.84) };
    const ground = { x: Math.round(W * 0.68), y: Math.round(H * 0.7) };
    const target = { x: ground.x, y: ground.y - 11 };
    const allies = [0, 1, 2, 3].map(i => ({ x: Math.round(W * (0.1 + i * 0.12)), y: Math.round(H * (0.88 + (i % 2) * 0.04)) }));
    allies[1] = caster;
    const s: CastScene = { plan, t, caster, target, ground, allies, W, H };
    drawUnder(ctx, s);
    // foe: a simple slime
    ctx.fillStyle = '#1a1220'; ctx.fillRect(ground.x - 9, ground.y - 14, 18, 14);
    ctx.fillStyle = '#7ad07a'; ctx.fillRect(ground.x - 8, ground.y - 13, 16, 12);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(ground.x - 4, ground.y - 9, 2, 2); ctx.fillRect(ground.x + 2, ground.y - 9, 2, 2);
    for (const [k, a] of allies.entries()) {
      ctx.save(); ctx.translate(a.x, a.y);
      avatar(ctx, k === 1 ? job : [0, 1, 2, 4][k], 0, undefined, 0, k === 1 && t > 0.08 && t < 0.62 ? 1 : 0);
      ctx.restore();
    }
    drawOver(ctx, s);
    const z = zoomOf(plan, t);
    return z;
  };

  let frozen: number | null = null;
  // QA hook: freeze the cast at a turn progress, pick a spell / level / grid view.
  (window as any).__vfx = {
    pick: (q: string) => { const k = list.findIndex(e => e.label.toLowerCase().includes(q.toLowerCase())); if (k >= 0) { sel.value = String(k); level = list[k].base; sync(); } return k; },
    level: (l: number) => { level = l; grid = false; sync(); },
    grid: (on: boolean) => { grid = on; sync(); },
    seed: (n: number) => { seed = n; },
    freeze: (t: number | null) => { frozen = t; },
  };
  const frame = (now: number) => {
    let el = (now - start) / 1000;
    if (el > DUR + GAP && auto && frozen === null) { seed++; start = now; el = 0; }
    const t = frozen ?? Math.min(1, el / DUR);
    const e = list[+sel.value];
    const red = vfxReduced();
    ctx.imageSmoothingEnabled = false;
    if (grid) {
      for (let k = 0; k < 6; k++) {
        const W = 90, H = 110;
        ctx.save(); ctx.translate((k % 3) * W, Math.floor(k / 3) * H);
        ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
        scene(e.plan(k + 1, seed, red), t, W, H, e.job);
        ctx.fillStyle = '#ffffff'; ctx.font = '8px monospace'; ctx.fillText(`L${k + 1}`, 3, 9);
        ctx.restore();
      }
      info.textContent = `${e.label} · levels 1–6 · seed ${seed}`;
    } else {
      const plan = e.plan(level, seed, red);
      const z = scene(plan, t, cv.width, cv.height, e.job);
      info.textContent = `${e.label}${tierName(level)} · L${level} · seed ${seed} · ${plan.emitters.length} layers · ${plan.particles} particles · ${lastOps()} ops · shafts ${plan.shafts} · scorch ${plan.scorch} · zoom ${z.toFixed(3)}${plan.sweep ? ' · sweep' : ''}`;
    }
    raf = requestAnimationFrame(frame);
  };
  wrap.querySelector<HTMLButtonElement>('[data-x]')!.onclick = () => { cancelAnimationFrame(raf); wrap.remove(); };
  level = list[0].base;
  sync();
  raf = requestAnimationFrame(frame);
}
