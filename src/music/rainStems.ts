// Where RainSound gets its stems in the game: a Web Worker renders them (a stem takes a few hundred
// ms of maths, which must not land on a frame). Falls back to rendering in small idle slices of the
// main thread if workers are unavailable.
import { renderStem, STEM_RATE, type Stem, type StemId } from './rainLoops';

export type StemProvider = (id: StemId) => Stem | Promise<Stem>;

/** Render on the calling thread (offline renders and tests). */
export const syncStems: StemProvider = id => renderStem(id);

export function workerStems(): StemProvider {
  let w: Worker | null = null;
  const waiting = new Map<StemId, Array<(s: Stem) => void>>();
  try {
    w = new Worker(new URL('./rainWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Stem>) => { const q = waiting.get(e.data.id) ?? []; waiting.delete(e.data.id); q.forEach(f => f(e.data)); };
    w.onerror = () => { w = null; for (const id of [...waiting.keys()]) later(id); };
  } catch { w = null; }
  const later = (id: StemId) => setTimeout(() => {
    const s = renderStem(id, STEM_RATE);
    const q = waiting.get(id) ?? []; waiting.delete(id); q.forEach(f => f(s));
  }, 0);
  return id => new Promise<Stem>(res => {
    const q = waiting.get(id);
    if (q) { q.push(res); return; }
    waiting.set(id, [res]);
    if (w) w.postMessage({ id, sampleRate: STEM_RATE });
    else later(id);
  });
}
