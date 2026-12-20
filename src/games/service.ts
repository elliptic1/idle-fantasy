import { App } from '@capacitor/app';
import { readSave, SAVE_KEY } from '../economy';
import { CLOUD_AUTOSAVE_MS } from './gamesConfig';
import { decodeEnvelope, encodeEnvelope, hash, planSync, type SaveStats } from './cloud';
import { evaluate, flush, hasQueued, loadState, markPlayed, type GamesState } from './evaluator';
import { gamesAvailable, PlayGames, serviceName, type PlayerInfo, type SignInResult } from './plugin';
import { buildSnapshot, detectTransitions, progressMetric } from './snapshot';

// gamesServices: Google Play Games (achievements, leaderboards, Saved Games) for Idle Fantasy.
//
// Driven by a periodic snapshot of the live save object (every few seconds), so the game needs almost
// no hooks. Never blocks the game: everything is async, failures are quiet, and it works the same
// offline, signed out, on the web build (all no-ops) and when Play Games is not configured.
//
// Its own device-local state (unlocked/queued achievements, counters, sync times) lives in
// localStorage `idle-fantasy.games`, outside the game save, so the save schema is unchanged.

export interface GamesToast { title: string; detail: string; tone?: 'loot' | 'level' | 'region' | 'boss' }
export interface GamesHost {
  /** The live save object (read-only for this module, except when the player loads a cloud save). */
  game: object;
  /** Persist the live save (main.ts save()). */
  save: () => boolean;
  toast: (n: GamesToast) => void;
}

/**
 * A cloud save that differs from this device's. `ambiguous`: each save is ahead on something, so the player
 * chooses (cloud.ts resolveSaves); otherwise the cloud save is further along and loads by itself.
 */
export interface CloudOffer {
  save: string; progress: number; modified: number; device: string;
  ambiguous: boolean; local: SaveStats; cloud: SaveStats;
}
export interface GamesStatus {
  available: boolean;
  signedIn: boolean;
  accountChanged: boolean;
  /** Why Play Games is unavailable or signed out (e.g. 'web', 'unconfigured', 'canceled'). */
  reason: string;
  player?: PlayerInfo;
  busy: boolean;
  cloud: { state: 'idle' | 'syncing' | 'error'; lastSyncAt: number; offer?: CloudOffer; message?: string };
}

const STATE_KEY = 'idle-fantasy.games';
const BACKUP_KEY = `${SAVE_KEY}.cloud-backup`;
/** The cloud save a player chose to replace with this device's (kept so nothing is ever thrown away). */
const REPLACED_KEY = `${SAVE_KEY}.cloud-replaced`;
/** Set just before the reload that applies a cloud save, so the next boot can say so. */
const LOADED_KEY = `${STATE_KEY}.loaded`;
const TICK_MS = 5_000;
const RESUME_SYNC_MS = 60_000;

function storageGet(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function storageSet(key: string, value: string) { try { localStorage.setItem(key, value); return true; } catch { return false; } }

const OWNER_KEY = STATE_KEY + '.owner';
function stateKeyFor(id: string | null) {
  return id ? STATE_KEY + '.player.' + id : STATE_KEY;
}

export class GamesServices {
  private host?: GamesHost;
  private owner = storageGet(OWNER_KEY);
  private stateKey = stateKeyFor(this.owner);
  private state: GamesState = loadState(storageGet(this.stateKey));
  private prev: unknown = null;
  private flushing = false;
  private authRequest = 0;
  private cloudRevision = 0;
  private syncPending = false;
  private uploading = false;
  private cloudChecked = false;
  private lastCloudCheck = 0;
  private applying = false;
  private offerToasted = '';
  private listeners = new Set<() => void>();
  private ask?: (offer: CloudOffer) => void;
  readonly status: GamesStatus = {
    available: gamesAvailable, signedIn: false, accountChanged: false, reason: gamesAvailable ? 'checking' : 'web', busy: false,
    cloud: { state: 'idle', lastSyncAt: this.state.cloud.lastSyncAt },
  };

  /** Start once at boot. Safe to call on the web build (achievements still tracked locally). */
  start(host: GamesHost) {
    if (this.host) return;
    this.host = host;
    this.prev = this.copy(host.game);
    setInterval(() => this.tick(), TICK_MS);
    setTimeout(() => this.tick(), 1500);
    const loaded = storageGet(LOADED_KEY);
    if (loaded) {
      try { localStorage.removeItem(LOADED_KEY); } catch { /* ignore */ }
      host.toast({ title: 'Cloud save loaded', detail: `Picked up your journey from ${loaded}.`, tone: 'region' });
    }
    if (!gamesAvailable) return;
    void PlayGames.onCloudChanged(() => {
      this.cloudRevision++;
      this.cloudChecked = false;
      if (this.status.cloud.state === 'syncing' || this.uploading) {
        this.syncPending = true;
        return;
      }
      void this.syncCloud(true);
    });
    void PlayGames.onSignInChanged(e => void this.onAuth(e));
    void PlayGames.isSignedIn().then(r => this.onAuth(r));
    void App.addListener('appStateChange', s => {
      if (s.isActive) void PlayGames.isSignedIn().then(r => this.onAuth(r, 'resume'));
      else void this.upload('background');
    });
  }

  /** The UI that asks the player which save to keep (settingsRow.ts registers a modal window). */
  onAsk(fn: (offer: CloudOffer) => void) { this.ask = fn; }

  /** Subscribe to status changes (settings row). Returns an unsubscribe function. */
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  /**
   * Feed a game event that the save alone cannot show (Big World event bus names; see docs/play-games.md).
   * Never throws.
   */
  onGameEvent(type: string, e: Record<string, any> = {}) {
    if (this.status.accountChanged) return;
    try {
      const c = this.state.counters;
      const inc = (k: keyof typeof c, n = 1) => { c[k] = (c[k] ?? 0) + n; };
      const kraken = (s: unknown) => typeof s === 'string' && /kraken/i.test(s);
      switch (type) {
        case 'sea_monster_killed': inc('seaMonsterKills'); if (kraken(e.monsterType)) inc('krakenKills'); break;
        case 'kill': if (kraken(e.monsterType)) inc('krakenKills'); break;
        case 'region_entered':
          if (Number.isInteger(e.biome) && !this.state.biomes.includes(e.biome)) this.state.biomes.push(e.biome);
          if (typeof e.level === 'number') c.farthest = Math.max(c.farthest ?? 0, Math.floor(e.level));
          break;
        case 'town_arrived': case 'port_arrived': if (e.first !== false) inc('towns'); break;
        case 'boss_defeated': inc('bossesDefeated'); if (e.sea && kraken(e.name)) inc('krakenKills'); break;
        case 'ocean_crossed': inc('oceanCrossings'); break;
        case 'shard_found': c.shards = Math.max((c.shards ?? 0) + (e.counted === false ? 0 : 1), Number(e.total) || 0); break;
        case 'retreat': case 'wipe': inc('retreats'); break;
        case 'offline_collected': inc('offlineCollects'); break;
        default: return;
      }
      this.evaluateNow();
    } catch (err) {
      console.warn('gamesServices.onGameEvent failed', err);
    }
  }

  // ---- player actions (settings row) ----------------------------------------------------------
  async signIn() {
    if (!gamesAvailable || this.status.busy) return;
    this.setBusy(true);
    const r = await PlayGames.signIn();
    this.setBusy(false);
    await this.onAuth(r, 'manual');
    if (!r.signedIn && r.reason === 'unconfigured') this.host?.toast({ title: serviceName, detail: 'Not set up in this build yet.' });
  }
  private async openPanel(request: Promise<{ ok: boolean }>) {
    if (!(await request).ok) this.host?.toast({ title: serviceName, detail: 'Could not open this screen. Check your connection and try again.' });
  }
  showFriends() { void this.openPanel(PlayGames.showFriends()); }
  showDashboard() { void this.openPanel(PlayGames.showDashboard()); }
  showAchievements() { void this.openPanel(PlayGames.showAchievements()); }
  showLeaderboards(key?: string) {
    void this.openPanel(key ? PlayGames.showLeaderboard(key) : PlayGames.showLeaderboards());
  }

  /** Settings "Sync now": read the cloud slot, then upload if local is ahead. */
  async syncNow() {
    await this.syncCloud(true);
  }

  /**
   * Replace local progress with the offered cloud save (player confirmed in settings). The current local
   * save is kept in localStorage `idle-fantasy.v2.cloud-backup` first, then the page reloads so every
   * system starts cleanly from the loaded save.
   */
  applyCloudOffer() {
    const offer = this.status.cloud.offer;
    if (!offer || !this.host || this.applying || !this.cloudChecked) return false;
    try {
      const parsed = JSON.parse(offer.save);
      const loaded = readSave(offer.save, Date.now()) as unknown as Record<string, unknown>;
      // readSave falls back to a brand-new game when it cannot read a save (e.g. one written by a newer version).
      if (!parsed || loaded.seed !== parsed.seed) {
        this.host.toast({ title: 'Cloud save', detail: 'That save is from a newer version. Update the game to load it.' });
        return false;
      }
      const current = storageGet(SAVE_KEY);
      if (current && !storageSet(BACKUP_KEY, JSON.stringify({ at: Date.now(), save: current }))) {
        this.host.toast({ title: 'Cloud save', detail: 'Could not back up this device’s save, so nothing was changed.' });
        return false;
      }
      this.applying = true;
      const live = this.host.game as Record<string, unknown>;
      const previous = { ...live };
      for (const k of Object.keys(live)) delete live[k];
      Object.assign(live, loaded);
      this.state.cloud.lastUploadHash = '';
      this.persist();
      if (!this.host.save()) {
        for (const k of Object.keys(live)) delete live[k];
        Object.assign(live, previous);
        this.applying = false;
        return false;
      }
      this.status.cloud.offer = undefined;
      storageSet(LOADED_KEY, offer.device);
      setTimeout(() => location.reload(), 50);
      return true;
    } catch {
      this.host.toast({ title: 'Cloud save', detail: 'That save could not be read.' });
      return false;
    }
  }

  /**
   * The player chose this device's save over an ambiguous cloud save: keep the cloud copy in localStorage
   * `idle-fantasy.v2.cloud-replaced`, then upload this device's save over it.
   */
  async keepLocal() {
    const offer = this.status.cloud.offer;
    if (!offer || !this.host || !this.cloudChecked) return;
    if (!storageSet(REPLACED_KEY, JSON.stringify({ at: Date.now(), device: offer.device, save: offer.save }))) {
      this.host.toast({ title: 'Cloud save', detail: 'Could not back up the cloud journey. Nothing was changed.' });
      return;
    }
    this.status.cloud.offer = undefined;
    this.state.cloud.cloudProgress = -1;
    this.persist();
    this.emit();
    await this.upload('keep-local', true);
  }

  // ---- internals ------------------------------------------------------------------------------
  private emit() { for (const fn of this.listeners) { try { fn(); } catch { /* ui gone */ } } }
  private setBusy(b: boolean) { this.status.busy = b; this.emit(); }
  private persist() { storageSet(this.stateKey, JSON.stringify(this.state)); }

  /** The few save fields detectTransitions() compares. */
  private copy(g: unknown) {
    const s = g as Record<string, any>;
    return { seed: s.seed, region: s.region, unlocked: s.unlocked, kills: Array.isArray(s.kills) ? [...s.kills] : [], pending: !!s.pending };
  }

  private async onAuth(r: SignInResult, why: 'event' | 'resume' | 'manual' = 'event') {
    const request = ++this.authRequest;
    if (r.signedIn && !r.player) {
      r = await PlayGames.getPlayer();
      if (request !== this.authRequest) return;
    }
    const was = this.status.signedIn && (!r.player || this.status.player?.id === r.player.id);
    if (!r.signedIn || (r.player && this.status.player?.id !== r.player.id)) {
      this.cloudChecked = false;
      this.cloudRevision++;
      this.syncPending = false;
      this.offerToasted = '';
      this.lastCloudCheck = 0;
      this.status.cloud = { state: 'idle', lastSyncAt: 0 };
    }
    const owner = this.owner;
    const id = r.player?.id;
    this.status.accountChanged = !!(r.signedIn && id && owner && owner !== id);
    if (id && r.signedIn && !owner) {
      // Adopt existing device-only progress on first sign-in.
      this.owner = id;
      this.stateKey = stateKeyFor(id);
      if (storageSet(this.stateKey, JSON.stringify(this.state))) storageSet(OWNER_KEY, id);
    }
    this.status.signedIn = r.signedIn;
    this.status.reason = r.signedIn ? '' : r.reason ?? (r.available ? 'signed-out' : 'unavailable');
    if (r.player) this.status.player = r.player;
    if (!r.signedIn) this.status.player = undefined;
    this.emit();
    if (!r.signedIn || this.status.accountChanged) return;
    void this.flushQueue();
    if (!was || why === 'manual' || why === 'resume') void this.syncCloud(why === 'manual');
  }

  /** An OS account change must never silently copy the previous player's journey or queue. */
  confirmAccount(id: string) {
    if (!this.status.accountChanged || !this.status.signedIn || this.status.player?.id !== id) return;
    if (!storageSet(OWNER_KEY, id)) {
      this.host?.toast({ title: serviceName, detail: 'Cannot save the account change. Sync is still paused.' });
      return;
    }
    this.owner = id;
    this.stateKey = stateKeyFor(id);
    this.state = loadState(storageGet(this.stateKey));
    this.status.accountChanged = false;
    this.emit();
    void this.syncCloud(true);
  }

  private evaluateNow() {
    if (!this.host || this.applying || this.status.accountChanged) return;
    const { unlocked, silent } = evaluate(this.state, buildSnapshot(this.host.game, this.state));
    this.persist();
    // Signed-in players get Play's own unlock popup; otherwise show a small in-game toast.
    if (!silent && unlocked.length && !this.status.signedIn) {
      const more = unlocked.length > 1 ? ` (+${unlocked.length - 1} more)` : '';
      this.host.toast({ title: `Achievement: ${unlocked[0].name}`, detail: unlocked[0].description + more, tone: 'level' });
    }
    if (this.status.signedIn) void this.flushQueue();
  }

  private tick() {
    if (!this.host || this.applying || this.status.accountChanged || (typeof document !== 'undefined' && document.hidden)) return;
    const now = Date.now();
    markPlayed(this.state, now);
    const cur = this.copy(this.host.game);
    const t = detectTransitions(this.prev, cur);
    if (t.retreat) this.state.counters.retreats = (this.state.counters.retreats ?? 0) + 1;
    // collectAway reports offline rewards directly, even when collected between ticks.
    this.prev = cur;
    this.evaluateNow();
    if (this.status.signedIn && this.status.cloud.state === 'error') {
      if (now - this.lastCloudCheck >= CLOUD_AUTOSAVE_MS) void this.syncCloud(false);
      return;
    }
    if (this.status.signedIn && now - this.state.cloud.lastUploadAt >= CLOUD_AUTOSAVE_MS) void this.upload('autosave');
  }

  private async flushQueue() {
    if (this.status.accountChanged || this.flushing || !this.status.signedIn || !hasQueued(this.state, Date.now())) return;
    this.flushing = true;
    const player = this.status.player?.id;
    const active = () => !!player && this.status.player?.id === player && this.status.signedIn;
    try {
      const n = await flush(this.state, {
        unlock: async k => active() && (await PlayGames.unlockAchievement(k)).ok,
        setSteps: async (k, s) => active() && (await PlayGames.setAchievementSteps(k, s)).ok,
        submitScore: async (k, s) => active() && (await PlayGames.submitScore(k, s)).ok,
      }, Date.now());
      if (n) this.persist();
    } finally {
      this.flushing = false;
    }
  }

  private setCloud(patch: Partial<GamesStatus['cloud']>) { Object.assign(this.status.cloud, patch); this.emit(); }

  private async syncCloud(manual: boolean) {
    if (this.status.accountChanged || this.applying) return;
    if (this.uploading) { this.syncPending = true; return; }
    if (this.status.cloud.state === 'syncing') return;
    try { await this.readCloud(manual); }
    finally { this.runPendingSync(); }
  }

  private runPendingSync() {
    if (!this.syncPending || this.uploading || this.applying) return;
    this.syncPending = false;
    this.setCloud({ state: 'idle' });
    void this.syncCloud(true);
  }

  private async readCloud(manual: boolean) {
    if (!this.host || !this.status.signedIn || !this.status.player) return;
    const now = Date.now();
    if (!manual && now - this.lastCloudCheck < RESUME_SYNC_MS) return;
    this.lastCloudCheck = now;
    this.setCloud({ state: 'syncing', message: undefined });
    this.cloudChecked = false;
    const player = this.status.player?.id;
    const revision = this.cloudRevision;
    const r = await PlayGames.loadGame();
    if (revision !== this.cloudRevision || !this.status.signedIn || player !== this.status.player?.id) return;
    if (!r.ok) { this.setCloud({ state: 'error', message: r.reason === 'icloud' ? 'Check iCloud sign-in and available storage.' : 'Cloud save unavailable right now.' }); return; }
    const env = r.found && r.data ? await decodeEnvelope(r.data) : null;
    if (revision !== this.cloudRevision || !this.status.signedIn || player !== this.status.player?.id) return;
    this.cloudChecked = true;
    const plan = planSync(this.host.game, storageGet(SAVE_KEY), !!r.found, env);
    if (plan.verdict === 'refuse') {
      // A cloud save this version cannot read (e.g. written by a newer version): never overwrite it.
      this.cloudChecked = false;
      this.setCloud({ state: 'error', message: plan.reason === 'newer-version' ? 'The cloud save is from a newer version. Update the game to use it.' : 'The cloud save could not be read.' });
      return;
    }
    this.state.cloud.cloudProgress = env ? Math.max(env.progress, r.progressValue ?? 0) : -1;
    this.state.cloud.cloudModified = env ? env.savedAt || r.modified || 0 : 0;
    this.persist();
    const { verdict, local, cloud } = plan;
    if ((verdict === 'load-cloud' || verdict === 'ask') && env && cloud) {
      const offer: CloudOffer = {
        save: env.save, progress: this.state.cloud.cloudProgress, modified: cloud.modified, device: r.device || 'another device',
        ambiguous: verdict === 'ask', local, cloud,
      };
      this.setCloud({ state: 'idle', offer });
      // Clearly further along: load it (this device's save is backed up first) and restart from it.
      if (verdict === 'load-cloud') { this.applyCloudOffer(); return; }
      const id = `${offer.progress}:${offer.modified}`;
      if (this.offerToasted !== id) {
        this.offerToasted = id;
        if (this.ask) this.ask(offer);
        else this.host.toast({ title: 'Two saves found', detail: 'Choose which journey to keep in Settings › ' + serviceName + '.', tone: 'region' });
      }
      return;
    }
    if (verdict === 'upload') {
      this.state.cloud.cloudProgress = -1;
      this.status.cloud.offer = undefined;
      await this.upload('sync', true);
      if (revision === this.cloudRevision && this.status.cloud.state === 'syncing') {
        this.setCloud({ state: 'error', message: 'Could not save this journey. Will retry.' });
      }
      return;
    }
    this.state.cloud.lastSyncAt = now;
    this.persist();
    this.setCloud({ state: 'idle', offer: undefined, lastSyncAt: now });
  }

  private async upload(why: string, force = false) {
    if (!this.host || this.status.accountChanged || !this.status.signedIn || !this.cloudChecked || this.uploading || this.applying) return;
    // While the player still has to choose between two saves (or a cloud save is loading), upload nothing.
    if (this.status.cloud.offer) return;
    if (why !== 'background' && !this.host.save()) return;
    const raw = storageGet(SAVE_KEY);
    if (!raw) return;
    const progress = progressMetric(this.host.game);
    // Never overwrite a cloud save that is further along (the player may still choose to load it).
    if (progress < this.state.cloud.cloudProgress) return;
    const h = hash(raw);
    if (!force && h === this.state.cloud.lastUploadHash) return;
    this.uploading = true;
    const revision = this.cloudRevision;
    try {
      const now = Date.now();
      const snap = buildSnapshot(this.host.game, this.state);
      const payload = await encodeEnvelope(raw, progress, now);
      if (revision !== this.cloudRevision || !this.cloudChecked || !this.status.signedIn || this.status.cloud.offer) return;
      const r = await PlayGames.saveGame(payload, `Region ${snap.farthest} · Party Lv ${snap.partyLevel}`, progress);
      if (revision !== this.cloudRevision) return;
      this.state.cloud.lastUploadAt = now;
      if (r.reason === 'cloud-changed') {
        this.cloudRevision++;
        this.cloudChecked = false;
        this.syncPending = true;
        return;
      }
      if (r.ok) {
        Object.assign(this.state.cloud, { lastUploadHash: h, lastUploadProgress: progress, cloudProgress: progress, cloudModified: now, lastSyncAt: now });
        this.setCloud({ state: 'idle', lastSyncAt: now, message: undefined });
      } else {
        this.setCloud({ state: 'error', message: 'Cloud save failed. Will retry.' });
      }
      this.persist();
    } catch {
      if (revision === this.cloudRevision) this.setCloud({ state: 'error', message: 'Could not prepare your save. Will retry.' });
    } finally {
      this.uploading = false;
      this.runPendingSync();
    }
  }
}

export const gamesServices = new GamesServices();
