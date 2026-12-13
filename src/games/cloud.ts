// Cloud save (Play Games Saved Games) payload and conflict rules. Pure apart from Compression Streams.
//
// Payload: a small JSON envelope around the game's own save string (localStorage `idle-fantasy.v2`,
// unchanged format and versioning), gzip-compressed and base64-encoded when CompressionStream exists
// (Android WebView / Chrome 80+, Node 18+), raw otherwise. Saves are a few KB; Play's limit is 3 MB.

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

/** Decide what to do after reading the cloud slot. Never picks the cloud when local is ahead or equal. */
export function decideSync(local: SaveMeta, cloud: SaveMeta | null): 'upload' | 'offer-cloud' | 'in-sync' {
  if (!cloud) return 'upload';
  const c = compareSaves(local, cloud);
  return c > 0 ? 'upload' : c < 0 ? 'offer-cloud' : 'in-sync';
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
