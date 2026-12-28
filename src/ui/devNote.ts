// Note to the developer (Todd 2026-12-28): internal testing builds only, a button under ⋯. Type (or dictate) a note and
// send it; his computer opens a coding-agent thread with it (tools/dev-notes). main.ts loads this only when the build
// has VITE_DEV_NOTES_URL, so a store build has none of it. No env access here: tests import it under tsx.
import { CapacitorHttp } from '@capacitor/core';
import type { PixelModal } from './pixel';   // type only: pixel.ts pulls in CSS, which tests cannot load

export interface NoteContext { version: string; platform: string; place: string; level: number }
export interface NoteDeps {
  /** Is the computer there? Nothing has been sent if this fails. */
  ping(o: { url: string; connectTimeout: number; readTimeout: number }): Promise<unknown>;
  post(o: { url: string; headers: Record<string, string>; data: unknown; connectTimeout: number; readTimeout: number }): Promise<{ status: number; data: unknown }>;
  storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  notify(n: { title: string; detail: string; tone?: 'boss' }): void;
  context(): NoteContext;
}
export type NoteResult = { ok: true } | { ok: false; error: string };

export const DRAFT_KEY = 'idle-fantasy-dev-note';
const UNREACHABLE = 'Couldn\u2019t reach your computer. Is Tailscale on?';

const NO_ANSWER = 'No answer yet, but the note may have gone through. Check T3 before sending it again.';
/** Longer than tools/dev-notes/server.py can take (tailscale 10 s, git fetch 20 s, t3 90 s). */
const PING_MS = 10000, SEND_MS = 130000;

const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const field = (data: unknown, key: string) => {
  try { return (typeof data === 'string' ? JSON.parse(data) : data)?.[key] as unknown; } catch { return undefined; }
};

/** The draft and its sending. The draft is kept until it is sent; `id` stays with its text, so a retry is not doubled. */
export function createDevNote(url: string, deps: NoteDeps) {
  let text = '', id = '', idFor = '';
  try {
    const kept = JSON.parse(deps.storage().getItem(DRAFT_KEY) ?? '{}');
    text = String(kept.text ?? ''); id = String(kept.id ?? ''); idFor = String(kept.idFor ?? '');
  } catch { /* no storage: the draft lasts as long as the app */ }
  const keep = () => {
    try { if (text) deps.storage().setItem(DRAFT_KEY, JSON.stringify({ text, id, idFor })); else deps.storage().removeItem(DRAFT_KEY); } catch { /* as above */ }
  };
  const watchers = new Set<(r: NoteResult) => void>();
  let sending = false;

  async function post(sent: string): Promise<NoteResult> {
    const base = url.replace(/\/+$/, '');
    try { await deps.ping({ url: `${base}/health`, connectTimeout: PING_MS, readTimeout: PING_MS }); } catch { return { ok: false, error: UNREACHABLE }; }
    try {
      const r = await deps.post({
        url: `${base}/note`,
        headers: { 'Content-Type': 'application/json', 'X-Idle-Fantasy-Note': '1' },
        data: { id, text: sent, context: deps.context() },
        connectTimeout: SEND_MS, readTimeout: SEND_MS,   // iOS has one timeout and takes connectTimeout for it
      });
      if (r.status === 200 && field(r.data, 'ok') === true) return { ok: true };
      // 504: it may have started. Sending again after that warning is meant, so it counts as a new note.
      if (r.status === 504) id = '';
      const error = r.status === 200 ? undefined : field(r.data, 'error');
      return { ok: false, error: typeof error === 'string' ? error : `Your computer refused the note (${r.status}).` };
    } catch { return { ok: false, error: NO_ANSWER }; }
  }

  return {
    get text() { return text; },
    get sending() { return sending; },
    setText(next: string) { text = next; keep(); },
    /** The open window hears how a send ends; with none open, a notice says it. Returns unwatch. */
    watch(fn: (r: NoteResult) => void) { watchers.add(fn); return () => { watchers.delete(fn); }; },
    /** null: nothing to send, or one is already on its way. */
    async send(): Promise<NoteResult | null> {
      const sent = text;
      if (sending || !sent.trim()) return null;
      sending = true;
      if (idFor !== sent || !id) { id = newId(); idFor = sent; }
      keep();
      const result = await post(sent);
      sending = false;
      if (!result.ok) keep();
      // Words typed while it was on its way stay.
      if (result.ok && text === sent) { text = id = idFor = ''; keep(); }
      const open = [...watchers];
      for (const fn of open) fn(result);
      if (result.ok) deps.notify({ title: 'Note sent', detail: 'A new thread is working on it.' });
      else if (!open.length) deps.notify({ title: 'Note not sent', detail: result.error, tone: 'boss' });
      return result;
    },
  };
}

const ICON = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" fill-rule="evenodd" d="M3 2h14v1h1v11h-1v1H9v2H7v2H5v-3H3v-1H2V3h1zM4 4v9h12V4zM6 6h8v2H6zM6 10h5v2H6z"/></svg>';

type AppDeps = Pick<NoteDeps, 'notify' | 'context'> & { modal: typeof PixelModal; onTap?(): void };

/** The button, straight after `toggle`, and its window. */
export function initDevNote(url: string, toggle: HTMLElement, deps: AppDeps) {
  const note = createDevNote(url, { ...deps, ping: o => CapacitorHttp.get(o), post: o => CapacitorHttp.post(o), storage: () => localStorage });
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
  send.addEventListener('click', () => {
    note.setText(input.value);
    void note.send();
    refresh();
  });
  const refresh = () => {
    send.disabled = note.sending || !input.value.trim();
    input.readOnly = note.sending;   // or words added now would go out again with the first ones
    if (note.sending) status.textContent = 'Sending\u2026';
  };
  unwatch = note.watch(r => {
    if (r.ok) { m.close(); return; }
    status.textContent = r.error;
    refresh();
  });
  input.addEventListener('input', () => { note.setText(input.value); refresh(); });
  // The game's key listeners take A, D and the arrows for steering. Escape is caught before this (capture).
  for (const name of ['keydown', 'keyup'] as const) input.addEventListener(name, e => e.stopPropagation());
  m.body.append(input, status, send);
  refresh();
  // Focus inside the tap brings the keyboard up; again after PixelModal has focused its X.
  input.focus();
  queueMicrotask(() => input.focus());
}
