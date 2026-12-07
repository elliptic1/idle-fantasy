// Hero status screen (Todd: "a status screen like the FF menus"): a nearly full-screen pixel window
// with the hero drawn large through party.ts drawHeroPortrait, the same renderer as the overworld
// and battles (so the equipped procedural weapon / shield / helmet / armor / cape / ring glow show,
// and higher-detail sprites land here automatically), then stats, gear, abilities and actions.
// Idle breathing; tap the hero for an attack or victory pose; swipe or use the arrows to switch.
import { attack, format, heroHp, heroNames, slots, type Game } from '../economy';
import { drawHeroPortrait, PORTRAIT_BOX, type PortraitPose } from '../party';
import { jobOf } from '../jobs/data';
import { jobLevel, isPromoted } from '../jobs/state';
import { jobTitle, learnedAbilities, nextAbility } from '../jobs/progression';
import { rarityOf } from '../treasure';
import { heroScale } from './heroScale';
import { BASE, setBase } from '../projection';
import { PixelButton, PixelIcon, PixelPanel } from './pixel';

export interface HeroViewDeps {
  game: Game;
  node: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => HTMLElementTagNameMap[K];
  button: (label: string, className: string, onClick: () => void) => HTMLButtonElement;
  gearName: (row: number) => string;
  gearPicture: (row: number) => HTMLCanvasElement;
  /** Hero level-up: label for the button, whether it is affordable, and the action. */
  levelLabel: (i: number) => string;
  canLevel: (i: number) => boolean;
  levelUp: (i: number) => void;
  /** Open the job picker for hero i. */
  changeJob: (i: number) => void;
  sound: (s: 'select' | 'hit' | 'victory') => void;
  onClose: () => void;
}

const POSE_TIME = 0.9;

export function openHeroView(d: HeroViewDeps, start: number, host: HTMLElement = document.getElementById('game')!) {
  const g = d.game;
  let i = start, raf = 0, pose: PortraitPose = 'idle', poseT = 0, taps = 0, last = performance.now();
  const root = PixelPanel('hero-view');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const head = d.node('div', 'hero-view-head');
  const prev = PixelButton('', 'stone', () => go(-1), 'icon-button hv-prev');
  prev.textContent = '◀'; prev.setAttribute('aria-label', 'Previous hero');
  const next = PixelButton('', 'stone', () => go(1), 'icon-button hv-next');
  next.textContent = '▶'; next.setAttribute('aria-label', 'Next hero');
  const title = d.node('h2', 'hv-title');
  const x = PixelButton('', 'stone', () => close(), 'icon-button hv-close');
  x.append(PixelIcon('close')); x.setAttribute('aria-label', 'Close');
  head.append(prev, title, next, x);
  const scroll = d.node('div', 'hero-view-body');
  const stage = d.node('div', 'hv-stage');
  const canvas = d.node('canvas', 'hv-sprite');
  canvas.setAttribute('aria-label', 'Tap the hero to pose');
  const art = document.createElement('canvas');
  // Drawn at the world's backing resolution (projection BASE), so the hi-res hero sprites show.
  art.width = PORTRAIT_BOX.w * BASE; art.height = PORTRAIT_BOX.h * BASE;
  const dots = d.node('div', 'hv-dots');
  stage.append(canvas, dots);
  const info = d.node('div', 'hv-info');
  scroll.append(stage, info);
  root.append(head, scroll);
  host.append(root);

  const fit = () => {
    const r = root.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const s = heroScale(r.width - 24, r.height, dpr);
    // A multiple of BASE keeps every backing pixel the same size on screen.
    const k = s.k >= BASE ? s.k - (s.k % BASE) : s.k;
    canvas.width = PORTRAIT_BOX.w * k; canvas.height = PORTRAIT_BOX.h * k;
    canvas.style.width = canvas.style.height = `${s.css}px`;
  };

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (pose !== 'idle') { poseT += dt / POSE_TIME; if (poseT >= 1) { pose = 'idle'; poseT = 0; } }
    const a = art.getContext('2d')!;
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.clearRect(0, 0, art.width, art.height);
    a.setTransform(BASE, 0, 0, BASE, 0, 0);
    setBase(a, BASE);
    a.imageSmoothingEnabled = false;
    a.translate(PORTRAIT_BOX.footX, PORTRAIT_BOX.footY);
    drawHeroPortrait(a, g, i, now / 1000, pose, poseT);
    const c = canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(art, 0, 0, canvas.width, canvas.height);
  };

  function render() {
    const h = g.heroes[i], job = jobOf(h.job), jl = jobLevel(g, i);
    title.textContent = heroNames[i];
    dots.replaceChildren(...g.heroes.map((_, k) => d.node('span', k === i ? 'on' : '')));
    const stats = d.node('div', 'hv-stats');
    stats.append(
      d.node('strong', 'hv-job', `${jobTitle(g, i)} · JL ${jl}`),
      d.node('span', 'stat-chip', `Lv ${h.level}`),
      d.node('span', 'stat-chip', `HP ${format(Math.round(heroHp(g, i)))}`),
      d.node('span', 'stat-chip', `ATK ${format(attack(g, i))}`),
    );
    const role = d.node('p', 'panel-meta', `${job.role}${isPromoted(g, i) ? ' · grown up' : ''} · ${job.perk}`);
    const gear = d.node('div', 'hv-gear');
    gear.append(d.node('h3', 'hv-h', 'Equipment'));
    for (let k = 0; k < 3; k++) {
      const row = g.gear[i * 3 + k], rar = rarityOf(row.tier);
      const line = d.node('div', 'hv-gear-row');
      const txt = d.node('div', 'row-info');
      const name = d.node('strong', '', d.gearName(i * 3 + k));
      name.style.color = rar.color;
      txt.append(name, d.node('small', '', `${slots[k]} · Tier ${row.tier} · Lv ${row.level} · `));
      const r = d.node('span', 'hv-rarity', rar.name);
      r.style.color = rar.color;
      txt.lastElementChild!.append(r);
      line.append(d.gearPicture(i * 3 + k), txt);
      gear.append(line);
    }
    const abil = d.node('div', 'hv-abilities');
    const learned = learnedAbilities(g, i), nx = nextAbility(g, i);
    abil.append(d.node('h3', 'hv-h', 'Abilities'));
    const list = d.node('div', 'hv-ability-list');
    for (const a of learned) list.append(d.node('span', 'stat-chip', a.name));
    if (!learned.length) list.append(d.node('small', 'panel-meta', 'None yet'));
    abil.append(list);
    if (nx) abil.append(d.node('small', 'next', `Next: ${nx.name} at JL ${nx.jl}. ${nx.desc}`));
    const acts = d.node('div', 'hv-actions');
    const job2 = d.button('Change job', 'chip', () => d.changeJob(i));
    const lv = d.button(d.levelLabel(i), 'buy xp-buy', () => { d.levelUp(i); render(); });
    lv.disabled = !d.canLevel(i);
    acts.append(job2, lv);
    info.replaceChildren(stats, role, gear, abil, acts);
  }

  function go(step: number) {
    i = (i + step + g.heroes.length) % g.heroes.length;
    pose = 'idle'; poseT = 0;
    d.sound('select');
    render();
  }
  function close() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', fit);
    document.removeEventListener('keydown', key, true);
    root.remove();
    d.onClose();
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };

  // Swipe to switch heroes; a tap on the hero plays an attack, then a victory pose.
  let downX = 0, downY = 0, down = false;
  stage.addEventListener('pointerdown', e => { down = true; downX = e.clientX; downY = e.clientY; });
  stage.addEventListener('pointerup', e => {
    if (!down) return;
    down = false;
    const dx = e.clientX - downX, dy = e.clientY - downY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && e.target === canvas) {
      pose = taps++ % 2 ? 'victory' : 'attack'; poseT = 0;
      d.sound(pose === 'attack' ? 'hit' : 'victory');
    }
  });
  stage.addEventListener('pointercancel', () => { down = false; });
  addEventListener('resize', fit);
  document.addEventListener('keydown', key, true);
  fit();
  render();
  raf = requestAnimationFrame(draw);
  queueMicrotask(() => x.focus());
  return { close, refresh: render, get hero() { return i; } };
}
