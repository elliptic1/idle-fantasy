import type { Lighting } from './lighting';

const key = 'idle-fantasy.graphics';
let mode = 'classic';
try {
  mode = localStorage.getItem(key) ?? mode;
} catch {
  /* no persistent storage */
}
let engine: Lighting | undefined,
  loading = false,
  failed = false;
export function graphicsLabel() {
  if (failed) return 'Graphics: Classic (retry 3D)';
  return mode === 'enhanced'
    ? 'Graphics: Enhanced 3D'
    : mode === 'eco'
      ? 'Graphics: Battery saver'
      : 'Graphics: Classic';
}
export function cycleGraphics() {
  mode = failed || mode === 'classic' ? 'enhanced' : mode === 'enhanced' ? 'eco' : 'classic';
  failed = false;
  if (mode !== 'enhanced' && engine) {
    engine.dispose();
    engine = undefined;
  }
  try {
    localStorage.setItem(key, mode);
  } catch {
    /* session only */
  }
}
export function batterySaver() {
  return mode === 'eco';
}
export function fallback(error: unknown) {
  failed = true;
  console.warn('Enhanced graphics unavailable', error);
  const old = engine;
  engine = undefined;
  old?.dispose();
}
// Keep Three out of the initial game bundle. Classic draws while the chunk loads.
export function lighting() {
  if (mode !== 'enhanced' || failed) return;
  if (!engine && !loading) {
    loading = true;
    import('./lighting')
      .then(({ Lighting }) => {
        if (mode === 'enhanced') engine = new Lighting();
      })
      .catch(fallback)
      .finally(() => {
        loading = false;
      });
  }
  return engine;
}

// Debug settings only. Rotate the sun in camera space to inspect edge-on
// lighting without changing the world clock or the party's direction.
let angle = -1;
export function cycleLight() {
  angle = angle === 315 ? -1 : angle < 0 ? 0 : angle + 45;
  return angle < 0 ? 'Sun: automatic' : 'Sun: ' + angle + '°';
}
export function debugLight() {
  if (angle < 0 || mode !== 'enhanced') return null;
  const t = (angle * Math.PI) / 180;
  return { kind: 'sun' as const, a: 0.44, ul: Math.cos(t), ud: Math.sin(t), len: 1.4 };
}
