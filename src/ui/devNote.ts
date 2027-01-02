// Note to the developer (Todd 2026-12-28): internal testing builds only, a button under ⋯. Type (or dictate) a note and
// send it: the window closes at once, the note goes in the background and a notice says how it ended (Todd 2026-12-28).
// His computer opens a coding-agent thread with it (tools/dev-notes). main.ts loads this only when the build has
// VITE_DEV_NOTES_URL, so a store build has none of it. No env access here: tests import it under tsx.
import { CapacitorHttp } from '@capacitor/core';
import type { PixelModal } from './pixel';   // type only: pixel.ts pulls in CSS, which tests cannot load

export interface NoteContext { version: string; platform: string; place: string; level: number }
export interface NoteNotice { title: string; detail: string; tone?: 'boss'; always?: boolean }
export interface NoteDeps {
  /** Is the computer there? Nothing has been sent if this fails. */
  ping(o: { url: string; connectTimeout: number; readTimeout: number }): Promise<{ status: number }>;
  post(o: { url: string; headers: Record<string, string>; data: unknown; connectTimeout: number; readTimeout: number }): Promise<{ status: number; data: unknown }>;
  storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  notify(n: NoteNotice): void;
  /** Resolves when somebody can see the game: a notice shown behind another app would run out unseen. */
  visible(): Promise<void>;
  context(): NoteContext;
  offline?(): boolean;
}
export type NoteResult = { ok: true } | { ok: false; error: string };

export const DRAFT_KEY = 'idle-fantasy-dev-note';
/** The computer's address when he changed it in the note window: {url, built}. */
export const ADDRESS_KEY = 'idle-fantasy-dev-note-computer';

const origin = (url: string) => url.replace(/\/+$/, '');
/** The computer's short name: t3os for https://t3os.example.ts.net:8444 */
const nameOf = (url: string) => { try { return new URL(url).hostname.split('.')[0]; } catch { return url; } };
/** What he typed as an address: a Tailscale name (`t3os`), a full host or a URL; what is missing comes from `built`.
 *  null: not one. Only https on *.ts.net: the note service refuses any other host name. */
export function parseAddress(typed: string, built: string): string | null {
  try {
    const home = new URL(built), u = new URL(/^[a-z]+:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`);
    if (!u.hostname.includes('.')) u.hostname += home.hostname.slice(home.hostname.indexOf('.'));
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.ts.net') || u.username || u.password) return null;
    return `https://${u.hostname}:${u.port || home.port || 443}`;
  } catch { return null; }
}

/** Why the computer could not be reached. Its *.ts.net name only resolves through Tailscale, which keeps resolving it
 *  while the computer is off: so an unknown name means Tailscale is off here (or the name is wrong), a silence means
 *  the computer. Android rejects with the exception's class as `code`; iOS only with its message. */
function unreachable(name: string, e: unknown, offline: boolean): string {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  const kept = ' Your note is kept: open it to send again.';
  if (offline) return `This phone is offline.${kept}`;
  if (code === 'UnknownHostException' || /hostname could not be found|unable to resolve host/i.test(message ?? ''))
    return `Can\u2019t find ${name}. Tailscale is off on this phone, or the computer\u2019s name changed.${kept}`;
  return `Your computer (${name}) isn\u2019t answering. It may be off or asleep.${kept}`;
}

const NO_ANSWER = 'No answer yet, but the note may have gone through. Check T3 before sending it again.';
/** Longer than tools/dev-notes/server.py can take (tailscale 10 s, git fetch 20 s, t3 90 s). */
const PING_MS = 10000, SEND_MS = 130000;

const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const field = (data: unknown, key: string) => {
  try { return (typeof data === 'string' ? JSON.parse(data) : data)?.[key] as unknown; } catch { return undefined; }
};

/** A note on its way: what the computer gets. `posted`: it may have it already, under this id. */
type Outgoing = { id: string; text: string; context: NoteContext; posted?: boolean };

/**
 * The draft and the notes on their way. Send moves the draft to the outbox (Todd 2026-12-28: nothing waits for the
 * computer); both are kept, so a note cut off by the app closing goes again (`resume`). A failed note's words come back
 * to the draft. `id` stays with its text, so a retry is not doubled. `unseen` is a failure he has not been told of yet.
 */
export function createDevNote(built: string, deps: NoteDeps) {
  built = origin(built);
  let url = built;
  try {   // an address he set lasts until a build comes with a new one
    const kept = JSON.parse(deps.storage().getItem(ADDRESS_KEY) ?? '{}');
    if (kept.built === built) url = parseAddress(String(kept.url), built) ?? built;
  } catch { /* the build's */ }
  let text = '', id = '', idFor = '', posted = false, out: Outgoing[] = [], unseen: NoteNotice | null = null;
  try {
    const kept = JSON.parse(deps.storage().getItem(DRAFT_KEY) ?? '{}');
    text = String(kept.text ?? ''); id = String(kept.id ?? ''); idFor = String(kept.idFor ?? ''); posted = kept.posted === true;
    if (typeof kept.unseen?.title === 'string' && typeof kept.unseen.detail === 'string') unseen = kept.unseen;
    if (Array.isArray(kept.out)) out = kept.out.filter((o: Partial<Outgoing> | null) => typeof o?.id === 'string' && typeof o.text === 'string' && !!o.context);
  } catch { /* no storage: the draft lasts as long as the app */ }
  const left = [...out];   // from an earlier run
  const keep = () => {
    try {
      if (text || out.length || unseen) deps.storage().setItem(DRAFT_KEY, JSON.stringify({ text, id, idFor, posted, out, unseen }));
      else deps.storage().removeItem(DRAFT_KEY);
    } catch { /* as above */ }
  };
  const watchers = new Set<(r: NoteResult) => void>();

  /** `maybe`: it may have started all the same. `again`: sending the same words after this is a new note. */
  async function post(note: Outgoing): Promise<NoteResult & { maybe?: boolean; again?: boolean }> {
    const before = !!note.posted, unsure = { ok: false, error: NO_ANSWER, maybe: true } as const;
    const base = url;
    // Tailscale answers 502 itself when the note service is down.
    const why = await deps.ping({ url: `${base}/health`, connectTimeout: PING_MS, readTimeout: PING_MS }).then(
      r => r.status === 200 ? null : `Your computer (${nameOf(base)}) is on, but its note service isn\u2019t running (${r.status}). Your note is kept: open it to send again.`,
      e => unreachable(nameOf(base), e, !!deps.offline?.()));
    if (why) return before ? unsure : { ok: false, error: why };
    note.posted = true; keep();
    try {
      const r = await deps.post({
        url: `${base}/note`,
        headers: { 'Content-Type': 'application/json', 'X-Idle-Fantasy-Note': '1' },
        data: { id: note.id, text: note.text, context: note.context },
        connectTimeout: SEND_MS, readTimeout: SEND_MS,   // iOS has one timeout and takes connectTimeout for it
      });
      if (r.status === 200 && field(r.data, 'ok') === true) return { ok: true };
      // Refused at the door (403), before the computer looked the id up: that says nothing about the first time.
      if (before && r.status === 403) return unsure;
      const error = r.status === 200 ? undefined : field(r.data, 'error');
      // Not the note service's own words (Tailscale's 502): the service may have died with the note started.
      if (typeof error !== 'string' && (before || r.status >= 500)) return unsure;
      // 504: it may have started. Sending again after that warning is meant.
      return { ok: false, error: typeof error === 'string' ? error : `Your computer refused the note (${r.status}).`, maybe: r.status === 504, again: r.status === 504 };
    } catch { return unsure; }
  }

  async function deliver(note: Outgoing): Promise<NoteResult> {
    const { maybe, again, ...result } = { maybe: false, again: false, ...await post(note) };
    out = out.filter(o => o !== note);
    if (!result.ok) {
      // Words written meanwhile stay, with the failed ones after them.
      if (text.trim()) { text = `${text}\n\n${note.text}`; id = idFor = ''; posted = false; }
      else { text = idFor = note.text; id = again ? '' : note.id; posted = maybe && !again; }
    }
    const open = [...watchers];
    if (!result.ok && !open.length) unseen = { title: maybe ? 'Was the note sent?' : 'Note not sent', detail: result.error, tone: 'boss', always: true };
    keep();
    for (const fn of open) fn(result);
    if (result.ok) await tell({ title: 'Note sent', detail: 'A new thread is working on it.', always: true });
    else if (unseen && !open.length) await tell(unseen);
    return result;
  }

  async function tell(n: NoteNotice) {
    await deps.visible();
    deps.notify(n);
    if (unseen === n) { unseen = null; keep(); }
  }

  return {
    get text() { return text; },
    setText(next: string) { text = next; keep(); },
    get computer() { return nameOf(url); },
    get address() { return url; },
    /** Another computer to send to; empty goes back to the build's. false: not a Tailscale address, nothing changed. */
    setAddress(typed: string): boolean {
      const next = typed.trim() ? parseAddress(typed, built) : built;
      if (!next) return false;
      url = next;
      try {
        if (url === built) deps.storage().removeItem(ADDRESS_KEY);
        else deps.storage().setItem(ADDRESS_KEY, JSON.stringify({ url, built }));
      } catch { /* lasts as long as the app */ }
      return true;
    },
    /** The open window hears how a send ends; with none open, a notice says a failure. Returns unwatch. */
    watch(fn: (r: NoteResult) => void) { watchers.add(fn); return () => { watchers.delete(fn); }; },
    /** The draft is in the outbox when this returns its promise. null: nothing to send. */
    async send(): Promise<NoteResult | null> {
      if (!text.trim()) return null;
      const same = idFor === text && !!id;
      const note: Outgoing = { id: same ? id : newId(), text, context: deps.context(), posted: same && posted };
      out.push(note);
      text = id = idFor = ''; posted = false;
      keep();
      return deliver(note);
    },
    /** After a restart: a failure he never saw is told, and notes cut off before an answer go again under their ids (the
     *  computer does not start one twice). */
    async resume() { await Promise.all([unseen && tell(unseen), ...left.splice(0).map(deliver)]); },
  };
}

const ICON = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" fill-rule="evenodd" d="M3 2h14v1h1v11h-1v1H9v2H7v2H5v-3H3v-1H2V3h1zM4 4v9h12V4zM6 6h8v2H6zM6 10h5v2H6z"/></svg>';

type AppDeps = Pick<NoteDeps, 'notify' | 'context'> & { modal: typeof PixelModal; onTap?(): void };

const visible = () => new Promise<void>(res => {
  const look = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', look); res(); };
  document.addEventListener('visibilitychange', look);
  look();
});

/** The button, straight after `toggle`, and its window. */
export function initDevNote(url: string, toggle: HTMLElement, deps: AppDeps) {
  const note = createDevNote(url, { ...deps, ping: o => CapacitorHttp.get(o), post: o => CapacitorHttp.post(o), storage: () => localStorage, visible, offline: () => !navigator.onLine });
  void note.resume();
  const button = document.createElement('button');
  button.id = 'dev-note';
  button.type = 'button';
  button.className = 'tools-toggle';
  button.setAttribute('aria-label', 'Send a note to the developer');
  button.innerHTML = ICON;
  button.addEventListener('click', () => { deps.onTap?.(); openNote(note, deps.modal); });
  toggle.after(button);
}

function openNote(note: ReturnType<typeof createDevNote>, modal: typeof PixelModal) {
  let unwatch = () => {};
  const m = modal('Note to the developer', { className: 'dev-note', onClose: () => unwatch() });
  const input = document.createElement('textarea');
  input.rows = 5;
  input.maxLength = 8000;
  input.autocapitalize = 'sentences';
  input.setAttribute('aria-label', 'Your note');
  input.placeholder = 'Type, or use the keyboard\u2019s microphone';
  input.value = note.text;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const send = document.createElement('button');
  send.type = 'button';
  send.className = 'px-btn px-btn--gold';
  send.textContent = 'Send';
  const refresh = () => { send.disabled = !input.value.trim(); };
  send.addEventListener('click', () => {
    note.setText(input.value);
    void note.send();
    m.close();   // in the same tap (Todd 2026-12-28); closing unwatches, so a failure shows as a notice
  });
  // Only an earlier note can end while this window is open. A failed one's words are now at the end of the draft.
  unwatch = note.watch(r => {
    if (r.ok) return;
    status.textContent = r.error;
    const { selectionStart, selectionEnd } = input;
    input.value = note.text;
    input.setSelectionRange(selectionStart, selectionEnd);
    refresh();
  });
  input.addEventListener('input', () => { note.setText(input.value); refresh(); });
  // The game's key listeners take A, D and the arrows for steering. Escape is caught before this (capture).
  const place = document.createElement('details'), summary = document.createElement('summary'), address = document.createElement('input');
  address.type = 'url';
  address.autocapitalize = 'off';
  address.spellcheck = false;
  address.setAttribute('aria-label', 'The computer\u2019s Tailscale name');
  const showPlace = () => { summary.textContent = `Sends to: ${note.computer}`; address.value = note.address; };
  showPlace();
  address.addEventListener('change', () => {
    status.textContent = note.setAddress(address.value) ? '' : 'That isn\u2019t a Tailscale name. Try just the computer\u2019s name, like t3os.';
    showPlace();
  });
  place.append(summary, address);
  for (const field of [input, address]) for (const name of ['keydown', 'keyup'] as const) field.addEventListener(name, e => e.stopPropagation());
  m.body.append(input, status, send, place);
  refresh();
  // Focus inside the tap brings the keyboard up; again after PixelModal has focused its X.
  input.focus();
  queueMicrotask(() => input.focus());
}
