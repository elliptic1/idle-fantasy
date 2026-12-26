// The talk log (Todd 2026-12-13: "The speech text isn't on screen long enough to read"; since 2026-12-15
// each logged bubble stays up 2 s more (world.ts TALK_LINGER), then flies into the talk button): every conversation, out on the road or in a town, is kept here so the World
// screen's talk button can list them, newest first: who, where, when and what was said.
// Todd 2026-12-15: it is the party's journal now: what was found, and each "while you were away" trip,
// sit in the same list as notes (lines with no speaker, `who: ''`).
// The last TALK_LOG_MAX are kept, in the save (module 'talkLog'). Pure: no DOM.
import { moduleState, type Game } from '../economy';

/** One line of a conversation: who said it (a name, or 'party'; '' for a journal note) and what. */
export interface TalkLine { who: string; text: string }
export interface TalkEntry {
  /** The person's name, and what they are (Farmer, innkeeper...). */
  name: string; kind: string;
  /** Where (the region out on the road, the town or castle inside one) and when (ms since epoch). */
  where: string; at: number;
  lines: TalkLine[];
}

export const TALK_LOG_MAX = 100;
/** Lines from the same person, same place, this close together (ms) join one entry (an exchange). */
export const TALK_JOIN_MS = 90_000;
const LINES_MAX = 8, NOTE_LINES_MAX = 40;

const state = (g: Game) => moduleState<{ list: TalkEntry[] }>(g, 'talkLog', 1, { list: [] });

/** Conversations, newest first. */
export const talkLog = (g: Game): readonly TalkEntry[] => state(g).list;

/** Record what someone said (a repeat of the newest entry's person and place within TALK_JOIN_MS adds to it). */
export function logTalk(g: Game, e: { name: string; kind: string; where: string; lines: TalkLine[] }, now = Date.now()) {
  const lines = e.lines.map(l => ({ who: l.who, text: l.text.replace(/\s+/g, ' ').trim() })).filter(l => l.text);
  if (!lines.length) return;
  const list = state(g).list, top = list[0];
  if (top && top.name === e.name && top.where === e.where && now - top.at < TALK_JOIN_MS) {
    for (const l of lines) if (!top.lines.some(o => o.who === l.who && o.text === l.text)) top.lines.push(l);
    if (top.lines.length > LINES_MAX) top.lines.splice(0, top.lines.length - LINES_MAX);
    top.at = now;
    return;
  }
  list.unshift({ name: e.name, kind: e.kind, where: e.where, at: now, lines: lines.slice(-LINES_MAX) });
  if (list.length > TALK_LOG_MAX) list.length = TALK_LOG_MAX;
}

/** A journal note (a find, a trip while away): its own entry, never joined to a conversation. */
export function logNote(g: Game, e: { name: string; kind: string; where: string; lines: string[] }, now = Date.now()) {
  const lines = e.lines.map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, NOTE_LINES_MAX).map(text => ({ who: '', text }));
  const list = state(g).list;
  list.unshift({ name: e.name, kind: e.kind, where: e.where, at: now, lines });
  if (list.length > TALK_LOG_MAX) list.length = TALK_LOG_MAX;
}

/** Notes and rumours saved before 2026-12-26 give distances in "tiles"; players read "paces" now. Speech is left alone. */
export function notesInPaces(g: Game) {
  const fix = (list: unknown, ours: (l: any) => boolean = () => true) => {
    if (Array.isArray(list)) for (const l of list) if (typeof l?.text === 'string' && ours(l)) l.text = l.text.replace(/(\d) tile(s?)\b/g, '$1 pace$2');
  };
  fix(g.world?.rumours);
  fix(g.pending?.journal);
  const log = (g.modules?.talkLog as { list?: unknown } | undefined)?.list;
  if (Array.isArray(log)) for (const e of log) fix(e?.lines, l => l.who === '');
}

/** "just now", "5 min ago", "2 h ago", "3 days ago". */
export function talkAgo(at: number, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
