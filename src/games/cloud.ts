// Cloud save (Play Games Saved Games) payload and conflict rules. Pure apart from Compression Streams.
//
// Payload: a small JSON envelope around the game's own save string (localStorage `idle-fantasy.v2`,
// unchanged format and versioning), gzip-compressed and base64-encoded when CompressionStream exists
// (Android WebView / Chrome 80+, Node 18+), raw otherwise. Saves are a few KB; Play's limit is 3 MB.

import { saveStats } from './snapshot';

export interface Envelope { v: 1; progress: number; savedAt: number; enc: 'gzip' | 'raw'; data: string }
export interface SaveMeta { progress: number; modified: number }

/** Saved Games' per-snapshot limit is 3 MB (SnapshotsClient.getMaxDataSize()); stay far below it. */
export const MAX_PAYLOAD = 2_000_000;

/**
 * Which save wins: higher progress, ties go to the newer modification time. Used for local-vs-cloud
 * (here) and mirrored natively for Saved Games conflicts (PlayGamesPlugin.java pickSnapshot).
 */
export function compareSaves(a: SaveMeta, b: SaveMeta): number {
  if (a.progress !== b.progress) return a.progress > b.progress ? 1 : -1;
  if (a.modified !== b.modified) return a.modified > b.modified ? 1 : -1;
  return 0;
}

/** What a save has achieved, for deciding which of two saves is further along. */
export interface SaveStats { farthest: number; partyLevel: number; earned: number; modified: number }
export type Verdict = 'upload' | 'load-cloud' | 'in-sync' | 'ask';

/**
 * Decide what to do after reading the cloud slot (Todd 2026-12-15: keep the furthest-along save, ask the
 * player when that is ambiguous).
 * - No cloud save: upload (first sign-in moves the local save up).
 * - One save is at least as far on every count (region reached, total party level, lifetime XP + gold) and
 *   ahead on one: that save wins without asking (upload, or load the cloud save).
 * - Equal on every count: the newer save wins; identical saves are in sync.
 * - Each ahead on something (e.g. one reached a later region, the other has higher levels): ask.
 */
export function resolveSaves(local: SaveStats, cloud: SaveStats | null): Verdict {
  if (!cloud) return 'upload';
  const keys = ['farthest', 'partyLevel', 'earned'] as const;
  const ahead = keys.filter(k => local[k] > cloud[k]).length;
  const behind = keys.filter(k => local[k] < cloud[k]).length;
  if (ahead && behind) return 'ask';
  if (ahead) return 'upload';
  if (behind) return 'load-cloud';
  return local.modified > cloud.modified ? 'upload' : local.modified < cloud.modified ? 'load-cloud' : 'in-sync';
}

export interface SyncPlan {
  verdict: Verdict | 'refuse';
  local: SaveStats;
  cloud: SaveStats | null;
  /** Why the cloud slot cannot be used (verdict 'refuse'): it must not be overwritten either. */
  reason?: 'newer-version' | 'unreadable';
}

/**
 * The whole decision after reading the cloud slot, from this device's live save object and raw save string
 * plus what loadGame returned (`found`, and the decoded envelope or null). Pure, so tests cover it.
 * The cloud carries the entire save string, so every save field (including ones added later) travels with it.
 */
export function planSync(localGame: unknown, localRaw: string | null, found: boolean,
  env: { save: string } | null): SyncPlan {
  const local = saveStats(localGame);
  if (found && !env) return { verdict: 'refuse', local, cloud: null, reason: 'newer-version' };
  if (!env) return { verdict: 'upload', local, cloud: null };
  let cloudGame: unknown = null;
  try { cloudGame = JSON.parse(env.save); } catch { /* below */ }
  if (!cloudGame || typeof cloudGame !== 'object') return { verdict: 'refuse', local, cloud: null, reason: 'unreadable' };
  const cloud = saveStats(cloudGame);
  if (env.save === localRaw) return { verdict: 'in-sync', local, cloud };
  return { verdict: resolveSaves(local, cloud), local, cloud };
}

function toBase64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeEnvelope(save: string, progress: number, savedAt: number): Promise<string> {
  let env: Envelope = { v: 1, progress, savedAt, enc: 'raw', data: save };
  if (typeof CompressionStream === 'function') {
    try {
      env = { ...env, enc: 'gzip', data: toBase64(await pipe(new TextEncoder().encode(save), new CompressionStream('gzip'))) };
    } catch { /* keep raw */ }
  }
  const text = JSON.stringify(env);
  if (text.length > MAX_PAYLOAD) throw new Error('cloud payload too large');
  return text;
}

export async function decodeEnvelope(text: string): Promise<{ save: string; progress: number; savedAt: number } | null> {
  try {
    const env = JSON.parse(text) as Envelope;
    if (!env || env.v !== 1 || typeof env.data !== 'string') return null;
    const save = env.enc === 'gzip'
      ? new TextDecoder().decode(await pipe(fromBase64(env.data), new DecompressionStream('gzip')))
      : env.data;
    return { save, progress: Number(env.progress) || 0, savedAt: Number(env.savedAt) || 0 };
  } catch {
    return null;
  }
}

/** Cheap change detector for autosave (FNV-1a). */
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + ':' + s.length;
}
