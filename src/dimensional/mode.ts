import type { Lighting } from './lighting';

// Enhanced 3D is the only renderer (Todd 2026-12-18). The classic canvas still draws underneath, and it is
// all that draws while the Three chunk loads, or for the rest of the session if WebGL fails.
let engine: Lighting | undefined,
  loading = false,
  failed = false;
export function fallback(error: unknown) {
  failed = true;
  console.warn('Enhanced graphics unavailable', error);
  const old = engine;
  engine = undefined;
  old?.dispose();
}
// Keep Three out of the initial game bundle. Classic draws while the chunk loads.
export function lighting() {
  if (failed) return;
  if (!engine && !loading) {
    loading = true;
    import('./lighting')
      .then(({ Lighting }) => {
        if (!failed) engine = new Lighting();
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
  if (angle < 0) return null;
  const t = (angle * Math.PI) / 180;
  return { kind: 'sun' as const, a: 0.44, ul: Math.cos(t), ud: Math.sin(t), len: 1.4 };
}
