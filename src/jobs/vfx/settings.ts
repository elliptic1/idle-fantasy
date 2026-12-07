// Reduced-effects setting for spell VFX (docs §14). A per-device preference (localStorage), defaulting
// to the OS "reduce motion" setting. Safe in node (tests): no storage means full effects.
const KEY = 'idle-fantasy:reduced-fx';
let cached: boolean | null = null;

export function vfxReduced(): boolean {
  if (cached !== null) return cached;
  let v = false;
  try {
    const s = globalThis.localStorage?.getItem(KEY);
    if (s === '1' || s === '0') v = s === '1';
    else v = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch { v = false; }
  cached = v;
  return v;
}

export function setVfxReduced(on: boolean) {
  cached = on;
  try { globalThis.localStorage?.setItem(KEY, on ? '1' : '0'); } catch { /* private mode: keep it for this session */ }
}
