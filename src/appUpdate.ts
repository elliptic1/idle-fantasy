// In-game "Update" pill backed by Google Play in-app updates (Todd, 2026-12-12: "While I'm watching
// the screen inside the game, there'll be an update button that appears, and I can just press it,
// and it'll download the update from the Play Store and relaunch the app").
//
// Native side: InAppUpdatePlugin.java ("IdleAppUpdate"), com.google.android.play:app-update.
// Flow: check Play on launch, whenever the game comes back to the front, and every 10 min while it
// is in front. When the Play track the install came from (Todd's internal testing) has a newer
// versionCode, a small gold pill "Update" shows under the HUD on the left. A tap starts a FLEXIBLE
// update (Play asks once, then downloads in the background while he keeps playing; the pill shows
// the %). When it is downloaded the game is saved and completeUpdate() installs and relaunches it.
// If flexible is not allowed, IMMEDIATE (Play's full-screen flow) is used instead.
// In the side-by-side .debug build (not installed from Play), on the web, or in an older APK
// without the plugin, the check finds nothing and no pill ever shows.

export interface UpdateCheck {
  ok: boolean;
  reason?: string;
  availability?: 'available' | 'in_progress' | 'none' | 'unknown';
  installStatus?: string;
  flexibleAllowed?: boolean;
  immediateAllowed?: boolean;
  versionCode?: number;
}

export interface InstallState { status: string; bytes?: number; total?: number }
export interface FlowResult { result: 'ok' | 'canceled' | 'failed'; type?: string }
export interface StartResult { ok: boolean; started?: boolean; downloaded?: boolean; reason?: string; flexibleAllowed?: boolean; immediateAllowed?: boolean }

export interface UpdateBridge {
  check(): Promise<UpdateCheck>;
  startFlexible(): Promise<StartResult>;
  startImmediate(): Promise<StartResult>;
  openStore?(): Promise<{ ok: boolean }>;
  complete(): Promise<{ ok: boolean; reason?: string }>;
  addListener(event: 'state', cb: (s: InstallState) => void): Promise<unknown> | unknown;
  addListener(event: 'flowResult', cb: (r: FlowResult) => void): Promise<unknown> | unknown;
  /**
   * The resume-after-update flag kept natively (SharedPreferences, commit(): on disk when this
   * resolves, unlike localStorage). Older APKs lack these: the calls reject and are ignored.
   */
  setResume?(o: { at: number }): Promise<{ ok: boolean }>;
  clearResume?(): Promise<unknown>;
  /** Read and remove the native flag; also this app's versionCode. */
  takeResume?(): Promise<{ ok: boolean; at?: number; versionCode?: number }>;
}

export type UpdatePhase = 'hidden' | 'available' | 'starting' | 'downloading' | 'downloaded' | 'installing' | 'store';

export interface UpdateView { phase: UpdatePhase; label: string; progress: number | null; tappable: boolean }

/** How often the game asks Play while it is in front. */
export const CHECK_EVERY_MS = 10 * 60 * 1000;
/** A Play check that has not answered by then counts as failed (logged, nothing shown). */
export const CHECK_TIMEOUT_MS = 15 * 1000;
/** Resume checks are cheap but not free: at most one every 30 s from resume signals. */
export const RESUME_MIN_GAP_MS = 30 * 1000;
/** A canceled Play dialog hides the pill this long before it offers the update again. */
export const CANCEL_SNOOZE_MS = 30 * 60 * 1000;
/** Play has not restarted the app this long after completeUpdate(): offer the Play listing. */
export const RESTART_OFFER_MS = 20_000;
/** The longest the durable resume flag write may hold up the install. */
export const MARK_TIMEOUT_MS = 1500;
/** After a failed start/download, wait before offering again. */
export const FAIL_SNOOZE_MS = 10 * 60 * 1000;

/** What the pill shows for a phase. Pure. */
export function viewFor(phase: UpdatePhase, progress: number | null): UpdateView {
  switch (phase) {
    case 'available': return { phase, label: 'Update', progress: null, tappable: true };
    case 'starting': return { phase, label: 'Update…', progress: null, tappable: false };
    case 'downloading': return { phase, label: progress === null ? 'Downloading…' : 'Downloading ' + Math.floor(progress * 100) + '%', progress, tappable: false };
    case 'downloaded': return { phase, label: 'Installing…', progress: 1, tappable: false };
    case 'installing': return { phase, label: 'Installing…', progress: 1, tappable: false };
    case 'store': return { phase, label: 'Open Play Store', progress: 1, tappable: true };
    default: return { phase: 'hidden', label: '', progress: null, tappable: false };
  }
}

export type CheckDecision = 'installing' | 'available' | 'downloaded' | 'downloading' | 'none';

/** Interpret a Play check. Pure. */
export function decideFromCheck(c: UpdateCheck | null | undefined): CheckDecision {
  if (!c || !c.ok) return 'none';
  if (c.installStatus === 'installing') return 'installing';
  if (c.installStatus === 'downloaded') return 'downloaded';
  if (c.availability === 'in_progress') {
    return 'downloading';
  }
  if (c.availability === 'available' && (c.flexibleAllowed || c.immediateAllowed)) return 'available';
  return 'none';
}

export interface UpdateDeps {
  bridge: UpdateBridge | null;
  /** Save the game now (synchronously). Called right before the app restarts to install. */
  save(): unknown;
  /**
   * The app is about to relaunch into the update: skip the splash on the next boot (resumeAfterUpdate.ts).
   * May return a promise (the native write): it is awaited, up to MARK_TIMEOUT_MS, before Play restarts the app.
   */
  markResume?(): void | Promise<unknown>;
  /** That relaunch is off (cancelled, failed, or Play never restarted): the next launch is normal. */
  clearResume?(): void;
  notice?(detail: string): void;
  /** Draw the pill. */
  render(v: UpdateView): void;
  log?(outcome: string, source?: string): void;
  /** One diagnostic line per check (goes to logcat through the WebView console). */
  trace?(line: string): void;
  now?(): number;
}

export class UpdateController {
  phase: UpdatePhase = 'hidden';
  progress: number | null = null;
  private snoozeUntil = 0;
  private lastCheck = -Infinity;
  private shownLogged = false;
  private installTimer?: ReturnType<typeof setTimeout>;
  private completing = false;
  private flowType: 'flexible' | 'immediate' | null = null;
  private readonly now: () => number;
  /** The last Play check, for the Settings readout and logcat. */
  last: { at: number; why: string; check: UpdateCheck | null; error?: string; decision: CheckDecision } | null = null;
  checks = 0;

  constructor(private readonly d: UpdateDeps) { this.now = d.now ?? (() => Date.now()); }

  /** Attach the native bridge once it is known (it loads asynchronously). */
  setBridge(b: UpdateBridge | null) { this.d.bridge = b; }

  get view() { return viewFor(this.phase, this.progress); }

  private set(phase: UpdatePhase, progress: number | null = null) {
    this.phase = phase;
    this.progress = progress;
    try { this.d.render(this.view); } catch { /* drawing must never break the game */ }
  }

  private log(outcome: string, source?: string) { try { this.d.log?.(outcome, source); } catch { /* ignore */ } }
  private async markResume() {
    try { await withTimeout(Promise.resolve(this.d.markResume?.()), MARK_TIMEOUT_MS); } catch { /* the splash shows; harmless */ }
  }
  private clearResume() { try { this.d.clearResume?.(); } catch { /* ignore */ } }

  async init() {
    const b = this.d.bridge;
    if (!b) return;
    // Never let listener registration hold up the first check (a bridge that never answers addListener
    // used to mean no check at all, silently).
    try {
      void Promise.resolve(b.addListener('state', s => this.onInstallState(s))).catch(() => { /* older bridge */ });
      void Promise.resolve(b.addListener('flowResult', r => this.onFlowResult(r))).catch(() => { /* older bridge */ });
    } catch { /* older bridge */ }
    await this.check('launch');
  }

  /** Ask Play. why: launch | resume | timer. */
  async check(why: string) {
    const b = this.d.bridge;
    if (!b) return;
    if (this.phase === 'starting' || this.phase === 'downloaded' || this.phase === 'installing') return;
    const t = this.now();
    if (why === 'resume' && t - this.lastCheck < RESUME_MIN_GAP_MS) return;
    this.lastCheck = t;
    let c: UpdateCheck | null = null;
    let error: string | undefined;
    try { c = await withTimeout(b.check(), CHECK_TIMEOUT_MS); } catch (e) { c = null; error = errText(e); }
    if (c && !c.ok) error = c.reason ?? 'not ok';
    const d = decideFromCheck(c);
    this.checks++;
    this.last = { at: t, why, check: c, error, decision: d };
    this.trace(why, c, error, d);
    if (error) this.log('check_failed', error.slice(0, 80));
    else if (this.checks === 1 || d !== 'none') this.log('check_' + d, why);
    if (this.phase === 'store') {
      if (c?.ok && (c.installStatus === 'installed' || (c.availability === 'none' && d === 'none'))) this.set('hidden');
      else if (d === 'available') this.set('available');
      return;
    }
    if (this.completing || this.installTimer !== undefined) return;
    if (d === 'installing') { this.onInstallState({ status: 'installing' }); return; }
    if (d === 'downloaded') {
      // A flexible download finished earlier (e.g. the app was closed before it restarted).
      this.log('downloaded', 'check');
      await this.install();
      return;
    }
    if (d === 'downloading') {
      if (this.phase !== 'downloading') { this.log('downloading', 'resumed'); this.set('downloading', this.progress); }
      return;
    }
    if (this.phase === 'downloading') return;   // a check racing the download: leave it alone
    if (d === 'available') {
      if (t < this.snoozeUntil) return;
      if (this.phase !== 'available') {
        this.set('available');
        if (!this.shownLogged) { this.shownLogged = true; this.log('available', why); }
      }
      return;
    }
    if (this.phase !== 'hidden') this.set('hidden');
  }

  private trace(why: string, c: UpdateCheck | null, error: string | undefined, d: CheckDecision) {
    const line = 'IdleUpdate check(' + why + '): ' + (error ? 'ERROR ' + error : 'availability=' + (c?.availability ?? '?')
      + ' availableVersionCode=' + (c?.versionCode ?? '?') + ' installStatus=' + (c?.installStatus ?? '?')
      + ' flexible=' + c?.flexibleAllowed + ' immediate=' + c?.immediateAllowed) + ' -> ' + d + ' (pill ' + this.phase + ')';
    try { this.d.trace?.(line); } catch { /* ignore */ }
  }

  /** One-line summary of the latest Play check for the Settings screen. */
  debugLines(): string[] {
    if (!this.d.bridge) return ['Play update check: not available here (not the Play-installed Android app)'];
    const l = this.last;
    if (!l) return ['Play update check: waiting for the first answer…'];
    const ago = Math.max(0, Math.round((this.now() - l.at) / 1000));
    const when = ago < 90 ? ago + ' s ago' : Math.round(ago / 60) + ' min ago';
    if (l.error) return ['Play update check (' + when + '): failed, ' + l.error];
    const c = l.check;
    const avail = c?.availability === 'available' ? 'newer build ' + (c.versionCode ?? '?') + ' is available'
      : c?.availability === 'in_progress' ? 'update in progress (' + (c.installStatus ?? '?') + ')'
      : c?.availability === 'none' ? 'Play says you have the newest build' : 'Play answered "' + (c?.availability ?? '?') + '"';
    return ['Play update check (' + when + '): ' + avail, 'Pill: ' + this.phase + ' · checks this session: ' + this.checks];
  }

  /** The pill was tapped. */
  async tap() {
    if (this.phase === 'store') {
      this.log('store_tapped');
      try { this.d.save(); } catch { /* periodic save */ }
      this.lastCheck = -Infinity;
      try {
        if (this.d.bridge?.openStore && (await withTimeout(this.d.bridge.openStore(), CHECK_TIMEOUT_MS)).ok) return;
      } catch { /* show manual instructions below */ }
      this.d.notice?.('Open Google Play and search for Idle Fantasy to check the update.');
      return;
    }
    if (this.phase !== 'available') return;
    const b = this.d.bridge;
    if (!b) return;
    this.log('tapped');
    this.set('starting');
    let r: StartResult;
    this.flowType = 'flexible';
    try { r = await b.startFlexible(); } catch { r = { ok: false, reason: 'error' }; }
    if (r.downloaded) { await this.install(); return; }
    if (r.ok && r.started) return;   // wait for flowResult / install states
    if (r.reason === 'type_not_allowed' || r.immediateAllowed) {
      await this.startImmediate();
      return;
    }
    this.log('start_failed', r.reason);
    this.snoozeUntil = this.now() + FAIL_SNOOZE_MS;
    this.set('hidden');
  }

  private async startImmediate() {
    const b = this.d.bridge!;
    this.flowType = 'immediate';
    this.log('immediate_fallback');
    await this.markResume();
    try { this.d.save(); } catch { /* still try the update */ }
    let r: StartResult;
    try { r = await b.startImmediate(); } catch { r = { ok: false }; }
    if (!(r.ok && r.started)) {
      this.clearResume();
      this.log('start_failed', r.reason ?? 'immediate');
      this.snoozeUntil = this.now() + FAIL_SNOOZE_MS;
      this.set('hidden');
    }
  }

  onFlowResult(r: FlowResult) {
    if (this.flowType === 'immediate') {
      // Immediate: OK means Play installs and restarts by itself.
      if (r.result !== 'ok') { this.clearResume(); this.snoozeUntil = this.now() + CANCEL_SNOOZE_MS; this.set('available'); }
      return;
    }
    if (this.phase !== 'starting' && this.phase !== 'downloading') return;
    if (r.result === 'ok') {
      this.log('accepted');
      if (this.phase === 'starting') this.set('downloading', this.progress);
    } else if (r.result === 'canceled') {
      this.clearResume();
      this.log('canceled');
      this.snoozeUntil = this.now() + CANCEL_SNOOZE_MS;
      this.set('hidden');
    } else {
      this.clearResume();
      this.log('failed', 'flow');
      this.snoozeUntil = this.now() + FAIL_SNOOZE_MS;
      this.set('hidden');
    }
  }

  onInstallState(s: InstallState) {
    switch (s.status) {
      case 'pending':
        if (this.phase === 'starting' || this.phase === 'available') this.set('downloading', null);
        break;
      case 'downloading': {
        const p = s.total && s.total > 0 ? Math.max(0, Math.min(1, (s.bytes ?? 0) / s.total)) : null;
        this.set('downloading', p);
        break;
      }
      case 'downloaded':
        this.log('downloaded', 'flexible');
        void this.install();
        break;
      case 'installing':
        if (this.phase !== 'store') {
          this.set('installing');
          this.watchInstall();
        }
        break;
      case 'installed':
        this.stopInstall();
        this.set('hidden');
        break;
      case 'failed':
      case 'canceled':
        this.stopInstall();
        this.clearResume();
        this.log(s.status, 'download');
        this.snoozeUntil = this.now() + FAIL_SNOOZE_MS;
        if (s.status === 'failed') this.offerStore();
        else this.set('hidden');
        break;
    }
  }

  private stopInstall() {
    clearTimeout(this.installTimer);
    this.installTimer = undefined;
    this.completing = false;
  }

  private offerStore() {
    this.stopInstall();
    this.set('store');
    this.d.notice?.('Check Google Play to finish the update.');
  }

  /** Save, then ask Play to install the downloaded update and relaunch. */
  async install() {
    const b = this.d.bridge;
    if (!b || this.completing || this.installTimer !== undefined || this.phase === 'store') return;
    this.completing = true;
    this.set('downloaded');
    // Flag first (on disk: awaited), then save: the relaunch goes straight back into the game from this save.
    await this.markResume();
    try { this.d.save(); } catch { /* the periodic save still ran; continue */ }
    if (!this.completing) return;
    this.watchInstall();
    const timer = this.installTimer;
    let r: { ok: boolean; reason?: string };
    try { r = await b.complete(); } catch { r = { ok: false, reason: 'error' }; }
    if (timer !== this.installTimer) return;
    if (!r.ok) {
      this.clearResume();
      this.log('install_failed', r.reason);
      this.offerStore();
    } else this.log('installing');
  }

  // Start before complete() settles. Play may never answer or may relaunch late, so keep the resume flag.
  private watchInstall() {
    this.installTimer ??= setTimeout(() => this.offerStore(), RESTART_OFFER_MS);
  }
}

function errText(e: unknown): string {
  if (e instanceof Error) return e.message || e.name;
  if (typeof e === 'string') return e;
  try { return JSON.stringify(e) ?? 'error'; } catch { return 'error'; }
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('timed out after ' + Math.round(ms / 1000) + ' s')), ms);
    Promise.resolve(p).then(v => { clearTimeout(id); resolve(v); }, e => { clearTimeout(id); reject(e); });
  });
}

/** Wire the controller to a pill element. Creates the pill inside the HUD if it is missing. */
export function mountUpdatePill(game: HTMLElement, onTap: () => void): (v: UpdateView) => void {
  let pill = game.querySelector<HTMLButtonElement>('#app-update');
  if (!pill) {
    pill = document.createElement('button');
    pill.id = 'app-update';
    pill.type = 'button';
    pill.className = 'app-update px-btn px-btn--gold';
    pill.hidden = true;
    const fill = document.createElement('i');
    fill.className = 'app-update-fill';
    fill.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'app-update-label';
    pill.append(fill, label);
    (game.querySelector('.hud') ?? game).append(pill);
  }
  const el = pill;
  const act = () => { if (!el.disabled) onTap(); };
  // The canvas takes pointer capture on pointerdown elsewhere; act on pointerdown like the other HUD pills.
  el.addEventListener('pointerdown', e => { if (!e.isPrimary) return; e.preventDefault(); e.stopPropagation(); act(); });
  el.addEventListener('click', e => { if (e.detail === 0) act(); });
  return v => {
    el.hidden = v.phase === 'hidden';
    el.disabled = !v.tappable;
    el.dataset.phase = v.phase;
    el.querySelector('.app-update-label')!.textContent = v.label;
    el.style.setProperty('--update-progress', v.progress === null ? '0' : String(v.progress));
    el.setAttribute('aria-label', v.phase === 'available' ? 'Update: download the new version and restart the game'
      : v.phase === 'store' ? 'Open Google Play to check the update' : v.label);
  };
}

/**
 * Wrap a Capacitor plugin proxy in a plain object. A Capacitor plugin is a Proxy that answers EVERY
 * property, 'then' included, with a native-method wrapper. Returning it from an async function (or
 * resolving a promise with it) makes the promise machinery call proxy.then(resolve, reject): that asks
 * native for a method called "then", never calls resolve or reject, and the promise never settles.
 * That is why 0.0.11 to 0.0.15 never checked Play at all and never showed the pill (Todd 2026-12-12:
 * the Play Store offered the update, the game did not). A plain object has no 'then'.
 */
export function wrapPlugin(p: UpdateBridge): UpdateBridge {
  return {
    check: () => p.check(),
    startFlexible: () => p.startFlexible(),
    startImmediate: () => p.startImmediate(),
    openStore: () => p.openStore!(),
    complete: () => p.complete(),
    addListener: ((event: string, cb: (x: never) => void) => p.addListener(event as 'state', cb as (s: InstallState) => void)) as UpdateBridge['addListener'],
    setResume: o => p.setResume!(o),
    clearResume: () => p.clearResume!(),
    takeResume: () => p.takeResume!(),
  };
}

/** The native bridge, or null off Android. */
export async function updateBridge(): Promise<UpdateBridge | null> {
  try {
    const core = await import('@capacitor/core');
    if (!core.Capacitor.isNativePlatform() || core.Capacitor.getPlatform() !== 'android') return null;
    return wrapPlugin(core.registerPlugin<UpdateBridge>('IdleAppUpdate'));
  } catch { return null; }
}
