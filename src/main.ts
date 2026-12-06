import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { avatar, camp, item } from './art';
import {
  biomes, buy, collect, cost, format, gearLevel, gearType, heroes,
  income, jobs, MAX_LEVEL, output, rate, readSave, regionProgress,
  SAVE_KEY, settleAbsence, slots, type Row,
} from './economy';
import { generate } from './sprite-forge.js';
import { World } from './world';
import './style.css';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = byId<HTMLCanvasElement>('world');
const sheet = byId<HTMLDialogElement>('sheet');
const content = byId('sheet-content');
const close = byId<HTMLButtonElement>('close-sheet');
const notice = byId('notice');
const encounter = byId('encounter');
const game = readSave(readStored(), Date.now());
const native = Capacitor.isNativePlatform();
const keys = new Set<string>();
let panel = '';
let active = !document.hidden;
let androidActive = true;
let noticeTime = 0;
let hudTime = 0;
let lastSave = 0;
let audio: AudioContext | undefined;
let dragging: { id: number; x: number } | undefined;
let steer = 0;
let storageError = false;

function readStored() {
  try { return localStorage.getItem(SAVE_KEY); } catch { return null; }
}

function save() {
  game.stamp = Math.max(game.stamp, Date.now());
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    lastSave = performance.now();
  } catch {
    if (!storageError) {
      storageError = true;
      showNotice({ title: 'Progress could not be saved', detail: 'Allow browser storage to keep this expedition.' });
    }
  }
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function gearName(i: number, row: Row = game.gear[i]) {
  return generate(`${game.seed}:${i}`, gearType(game, i), gearLevel(row)).name;
}

function gearPicture(i: number, row?: Row) {
  const preview = node('canvas', 'gear');
  preview.width = preview.height = 24;
  preview.getContext('2d')!.drawImage(item(game, i, row), 0, 0);
  return preview;
}

function portrait(job: number) {
  const px = node('canvas', 'portrait');
  px.width = px.height = 30;
  const ctx = px.getContext('2d')!;
  ctx.translate(15, 28);
  avatar(ctx, job, 0);
  return px;
}

function showNotice({ title, detail, gear }: { title: string; detail: string; gear?: number }) {
  const copy = node('div');
  copy.append(node('strong', '', title));
  if (gear !== undefined) copy.append(node('small', '', `${heroes[Math.floor(gear / 3)]} · ${gearName(gear)}`));
  copy.append(node('small', '', detail));
  notice.replaceChildren(...(gear === undefined ? [] : [gearPicture(gear)]), copy);
  notice.classList.toggle('loot', gear !== undefined);
  notice.hidden = false;
  noticeTime = performance.now() + (gear === undefined ? 2200 : 5200);
}

function playSound(type: 'hit' | 'magic' | 'coin' | 'forge') {
  if (!audio || game.muted || audio.state !== 'running') return;
  const when = audio.currentTime;
  const notes = { hit: [106, 76], magic: [350, 466, 698], coin: [659, 880, 1175], forge: [262, 392, 523] }[type];
  notes.forEach((frequency, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    const start = when + i * 0.064;
    osc.type = type === 'hit' ? 'triangle' : 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.028, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
    osc.connect(gain).connect(audio!.destination);
    osc.start(start);
    osc.stop(start + 0.09);
  });
}

function unlockAudio() {
  if (game.muted) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch { /* Sound is optional on devices without Web Audio. */ }
}

const world = new World(canvas, game, { toast: showNotice, sound: playSound, save });

function refreshHud() {
  byId('coins').textContent = format(game.coins);
  byId('rate').textContent = `${rate(income(game))}/s`;
  byId('biome').textContent = biomes[world.area];
  byId('distance').textContent = `${format(game.distance)} m`;
  byId<HTMLProgressElement>('journey').value = regionProgress(game);
  const status = world.status;
  encounter.hidden = !status.label;
  encounter.textContent = status.label;
  encounter.classList.toggle('battle', status.battle);
  const affordable = game.gear.map((row, i) => row.level < MAX_LEVEL && game.coins >= cost(i, row.level));
  byId('ready').hidden = !affordable.some(Boolean);
  if (panel === 'forge') {
    byId('forge-coins').textContent = `${format(game.coins)} coins`;
    byId('forge-rate').textContent = `${rate(income(game))}/s gear income`;
    let best = -1;
    let bestValue = -1;
    game.gear.forEach((row, i) => {
      byId<HTMLButtonElement>(`buy-${i}`).disabled = !affordable[i];
      const gain = output(i, { ...row, level: row.level + 1 }) - output(i, row);
      const value = gain / cost(i, row.level);
      if (affordable[i] && value > bestValue) {
        bestValue = value;
        best = i;
      }
    });
    game.gear.forEach((_, i) => byId(`row-${i}`).classList.toggle('best', i === best));
  }
}

function showSheet(name: string, title: string) {
  panel = name;
  byId('sheet-title').textContent = title;
  close.hidden = name === 'offline';
  content.replaceChildren();
  content.scrollTop = 0;
  if (!sheet.open) sheet.showModal();
}

function renderRow(i: number) {
  const row = game.gear[i];
  const holder = node('div', 'forge-row');
  holder.id = `row-${i}`;
  const description = node('div', 'row-info');
  const gear = row.level ? gearName(i) : slots[i % 3];
  description.append(
    node('strong', '', gear),
    node('small', '', row.level ? `${slots[i % 3]} · Lv ${row.level} · ${rate(output(i, row))}/s` : `Unforged · +${rate(output(i, { ...row, level: 1 }))}/s`),
  );
  const button = node('button', 'buy', row.level >= MAX_LEVEL ? 'Max' : format(cost(i, row.level)));
  button.id = `buy-${i}`;
  button.setAttribute('aria-label', `Upgrade ${heroes[Math.floor(i / 3)]}’s ${slots[i % 3].toLowerCase()}`);
  button.addEventListener('click', () => {
    if (!buy(game, i)) return;
    playSound('forge');
    save();
    const replacement = renderRow(i);
    replacement.classList.add('just-forged');
    holder.replaceWith(replacement);
    refreshHud();
    if (button.matches(':focus-visible')) replacement.querySelector('button')?.focus({ preventScroll: true });
  });
  holder.append(gearPicture(i), description, button);
  return holder;
}

function showForge() {
  showSheet('forge', 'The Forge');
  const summary = node('div', 'forge-summary');
  const purse = node('strong');
  purse.id = 'forge-coins';
  const production = node('span', 'panel-meta');
  production.id = 'forge-rate';
  summary.append(purse, production);
  const looks = node('section', 'looks');
  looks.append(node('strong', '', `${heroes[0]}’s ${gearType(game, 0)} progression`));
  const grid = node('div', 'look-grid');
  for (const level of [1, 5, 25, 100]) {
    const swatch = node('div');
    swatch.append(gearPicture(0, { level, tier: 1 }), node('small', '', `Lv ${level}`));
    grid.append(swatch);
  }
  looks.append(grid);
  content.append(summary, looks);
  heroes.forEach((hero, h) => {
    const label = node('h2', 'hero-label', hero);
    label.append(node('span', '', jobs[game.jobs[h]].name));
    content.append(label);
    for (let slot = 0; slot < 3; slot++) content.append(renderRow(h * 3 + slot));
  });
  refreshHud();
  close.focus();
}

function showParty() {
  showSheet('party', 'Your Party');
  heroes.forEach((hero, i) => {
    const row = node('div', 'party-row');
    const copy = node('div', 'row-info');
    const perkLabel = node('small', '', jobs[game.jobs[i]].perk);
    copy.append(node('strong', '', hero), perkLabel);
    const pic = portrait(game.jobs[i]);
    const select = node('select');
    select.setAttribute('aria-label', `${hero}’s job`);
    jobs.forEach((job, j) => {
      const option = node('option', '', job.name);
      option.value = String(j);
      select.append(option);
    });
    select.value = String(game.jobs[i]);
    select.addEventListener('change', () => {
      game.jobs[i] = Number(select.value);
      row.querySelector('canvas')?.replaceWith(portrait(game.jobs[i]));
      perkLabel.textContent = jobs[game.jobs[i]].perk;
      playSound('forge');
      save();
    });
    row.append(pic, copy, select);
    content.append(row);
  });
  close.focus();
}

function showSettings() {
  showSheet('settings', 'Settings');
  const body = node('div', 'settings-body');
  const mute = node('button', 'nav-action', game.muted ? 'Sound off' : 'Sound on');
  mute.setAttribute('aria-pressed', String(game.muted));
  mute.addEventListener('click', () => {
    game.muted = !game.muted;
    mute.textContent = game.muted ? 'Sound off' : 'Sound on';
    mute.setAttribute('aria-pressed', String(game.muted));
    unlockAudio();
    playSound('coin');
    save();
  });
  const privacy = node('a', '', 'Privacy policy ↗');
  privacy.href = 'https://elliptic1.github.io/idle-fantasy/privacy.html';
  privacy.target = '_blank';
  privacy.rel = 'noopener noreferrer';
  body.append(mute, node('p', 'panel-meta', 'Steer with a horizontal drag, ← / →, or A / D.'), privacy);
  content.append(body);
  close.focus();
}

function showOffline() {
  if (!game.pending) return;
  showSheet('offline', 'Welcome Back');
  const body = node('div', 'offline');
  const scene = node('canvas');
  scene.width = 80;
  scene.height = 37;
  const ctx = scene.getContext('2d')!;
  ctx.save();
  ctx.translate(16, 6);
  camp(ctx);
  ctx.restore();
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(i < 2 ? 9 + i * 13 : 58 + (i - 2) * 13, i % 2 ? 31 : 28);
    avatar(ctx, game.jobs[i], 0);
    ctx.restore();
  }
  const minutes = Math.floor(game.pending.seconds / 60);
  const time = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  const button = node('button', 'gold-button', 'Collect');
  button.addEventListener('click', () => {
    if (collect(game)) {
      save();
      playSound('coin');
    }
    sheet.close();
    refreshHud();
  });
  body.append(scene, node('p', 'panel-meta', `Your party earned gear income for ${time} at camp.`),
    node('p', 'reward', `+${format(game.pending.coins)} coins`), button);
  content.append(body);
  button.focus();
}

byId('forge').addEventListener('click', showForge);
byId('party').addEventListener('click', showParty);
byId('settings').addEventListener('click', showSettings);
close.addEventListener('click', () => sheet.close());
sheet.addEventListener('cancel', event => { if (panel === 'offline') event.preventDefault(); });
sheet.addEventListener('close', () => { if (!sheet.open) panel = ''; });
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);

canvas.addEventListener('pointerdown', e => {
  if (dragging || !e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  dragging = { id: e.pointerId, x: e.clientX };
});
canvas.addEventListener('pointermove', e => {
  if (dragging?.id === e.pointerId) steer = Math.max(-1, Math.min(1, (e.clientX - dragging.x) / 45));
});
function release(e: PointerEvent) {
  if (e.pointerId !== dragging?.id) return;
  dragging = undefined;
  steer = 0;
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(name, release);
const steering = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'];
window.addEventListener('keydown', e => {
  if (!sheet.open && steering.includes(e.code)) {
    e.preventDefault();
    keys.add(e.code);
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); steer = 0; dragging = undefined; });

let previous = performance.now();
function updateActivity() {
  const open = androidActive && !document.hidden;
  if (open === active) return;
  active = open;
  if (open) {
    settleAbsence(game, Date.now());
    previous = performance.now();
    if (game.pending) showOffline();
  } else {
    keys.clear();
    steer = 0;
    dragging = undefined;
    if (audio?.state === 'running') void audio.suspend().catch(() => {});
  }
  save();
}
document.addEventListener('visibilitychange', updateActivity);
window.addEventListener('pagehide', () => { if (active) save(); });
if (native) {
  void App.addListener('appStateChange', state => {
    androidActive = state.isActive;
    updateActivity();
  });
  void App.addListener('backButton', () => {
    if (sheet.open) {
      if (panel !== 'offline') sheet.close();
    } else {
      save();
      void App.minimizeApp();
    }
  });
}

if (matchMedia('(pointer: coarse)').matches) byId('control-label').textContent = 'Slide to steer';
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - previous) / 1000));
  previous = now;
  if (active && panel !== 'offline') {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    world.update(dt, sheet.open ? 0 : steer || Number(right) - Number(left));
    world.draw();
  }
  if (active && now >= hudTime) {
    refreshHud();
    if (noticeTime <= now) notice.hidden = true;
    if (now - lastSave > 5_000) save();
    hudTime = now + 140;
  }
}
world.draw();
if (game.pending) showOffline();
save();
refreshHud();
requestAnimationFrame(frame);
