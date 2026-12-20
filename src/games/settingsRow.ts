import { serviceName } from './plugin';
import { gamesServices, type CloudOffer } from './service';
import type { SaveStats } from './cloud';
import { PixelModal, pixelButtonFor } from '../ui/pixel';
import './games.css';

// Self-contained "Google Play Games" block for the Settings sheet. Mount with one line:
//   body.append(playGamesRow());
// It re-renders itself on status changes while attached and unsubscribes once removed from the DOM.

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}
function btn(label: string, className: string, onClick: () => void, disabled = false) {
  const b = pixelButtonFor(label, `nav-action ${className}`);
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function ago(ms: number) {
  if (!ms) return 'never';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}

/** One line per save for the "which journey?" choice. */
export function describeSave(s: SaveStats) {
  return `Region ${s.farthest} · Party Lv ${s.partyLevel} · ${Math.floor(s.earned).toLocaleString()} XP+gold earned · played ${ago(s.modified)}`;
}

/** Two saves, each ahead on something: let the player pick (a modal window, queued behind any other). */
function askCloudChoice(offer: CloudOffer) {
  const m = PixelModal('Two saves found');
  const pick = (label: string, detail: string, onClick: () => void) => {
    const wrap = el('div', 'pg-choice');
    wrap.append(el('small', '', detail), btn(label, 'primary', () => { m.close(); onClick(); }));
    return wrap;
  };
  m.body.append(
    el('p', '', 'Your cloud save differs from this device. Which journey do you want to keep? The other is kept as a backup on this device.'),
    pick('Keep this device’s journey', describeSave(offer.local), () => void gamesServices.keepLocal()),
    pick('Load the cloud journey', `${describeSave(offer.cloud)} (from ${offer.device})`, () => gamesServices.applyCloudOffer()),
  );
}
gamesServices.onAsk(askCloudChoice);

export function playGamesRow(): HTMLElement {
  const box = el('section', 'pg-row px-panel px-panel--dark');
  box.setAttribute('aria-label', serviceName);
  let confirmLoad = false;

  const render = () => {
    const s = gamesServices.status;
    const head = el('div', 'pg-head');
    const badge = el('span', 'pg-badge');
    if (s.player?.avatar) {
      const img = el('img', 'pg-avatar');
      img.src = s.player.avatar;
      img.alt = '';
      badge.append(img);
    } else badge.textContent = '▶';
    const who = el('div', 'pg-who');
    who.append(el('strong', '', serviceName));
    const line = !s.available ? 'Game services unavailable'
      : s.signedIn ? `Signed in as ${s.player?.name ?? 'player'}`
      : s.reason === 'checking' ? 'Checking…'
      : s.reason === 'game-center-settings' ? 'Sign in to Game Center in your device Settings, then return here.'
      : s.reason === 'unconfigured' ? 'Not set up in this build yet'
      : 'Not signed in. Achievements are kept on this device until you sign in.';
    who.append(el('small', '', line));
    head.append(badge, who);
    const parts: HTMLElement[] = [head];

    if (s.available && !s.signedIn && s.reason !== 'unconfigured' && s.reason !== 'game-center-settings') {
      parts.push(btn(s.busy ? 'Signing in…' : 'Sign in to ' + serviceName, 'primary pg-signin', () => void gamesServices.signIn(), s.busy || s.reason === 'checking'));
    }
    if (s.available) {
      const grid = el('div', 'pg-buttons');
      grid.append(
        btn('Achievements', '', () => gamesServices.showAchievements(), !s.signedIn),
        btn('Leaderboards', '', () => gamesServices.showLeaderboards(), !s.signedIn),
      );
      parts.push(grid);
      const cloud = el('div', 'pg-cloud');
      const c = s.cloud;
      const status = !s.signedIn ? 'Cloud save: sign in to back up your journey'
        : c.state === 'syncing' ? 'Cloud save: syncing…'
        : c.message ? `Cloud save: ${c.message}`
        : `Cloud save: last synced ${ago(c.lastSyncAt)}`;
      cloud.append(el('small', '', status));
      if (s.signedIn) cloud.append(btn('Sync now', 'small pg-sync', () => void gamesServices.syncNow(), c.state === 'syncing'));
      parts.push(cloud);
      if (s.signedIn && c.offer) {
        const offer = el('div', 'pg-offer');
        offer.append(el('small', '', c.offer.ambiguous
          ? `Two journeys: this device (${describeSave(c.offer.local)}) and the cloud (${describeSave(c.offer.cloud)}, from ${c.offer.device}). Choose one to keep; the other is backed up on this device.`
          : `A further-along save from ${c.offer.device} (${ago(c.offer.modified)}) is in the cloud. Loading it replaces this device’s progress; a backup of this device’s save is kept.`));
        if (c.offer.ambiguous) offer.append(btn('Keep this device’s journey', '', () => void gamesServices.keepLocal()));
        offer.append(btn(confirmLoad ? 'Tap again to load the cloud save' : 'Load cloud save', confirmLoad ? 'primary' : '', () => {
          if (!confirmLoad) { confirmLoad = true; render(); return; }
          gamesServices.applyCloudOffer();
        }));
        parts.push(offer);
      }
    }
    box.replaceChildren(...parts);
  };

  render();
  // Status events are async, so by then the row has been mounted; once the sheet replaces it, stop.
  const off = gamesServices.subscribe(() => { if (!box.isConnected) { off(); return; } render(); });
  return box;
}
