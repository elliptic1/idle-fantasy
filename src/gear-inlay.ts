import { hexRgb } from './pix';

// Wide hue steps keep consecutive upgrades readable at map scale. Use the purchased level:
// loot tier floors can give several consecutive purchases the same forge design.
const COLORS = ['#f1b45c', '#65dcec', '#f18cb5', '#b7de76', '#b9a5ff', '#ff966c'];

export function gearInlay(level: number): string {
  return COLORS[level % COLORS.length];
}

/** Set a small enamel inlay into solid gear pixels, keeping the silhouette and glow. */
export function paintGearInlay(pixels: Uint8ClampedArray, kind: Uint8Array, size: number, weapon: boolean, color: string) {
  const tx = size * (weapon ? 0.65 : 0.5), ty = size * (weapon ? 0.35 : 0.5);
  let center = -1, nearest = Infinity;
  for (let i = 0; i < kind.length; i++) {
    if (kind[i] !== 1) continue;
    const dx = i % size - tx, dy = Math.floor(i / size) - ty;
    const distance = dx * dx + dy * dy;
    if (distance >= nearest) continue;
    nearest = distance;
    center = i;
  }
  if (center < 0) return;

  const light = hexRgb(color), dark = hexRgb('#262035');
  const cx = center % size, cy = Math.floor(center / size);
  const radius = Math.max(1, Math.round(size / 16));
  for (let y = Math.max(0, cy - radius); y < Math.min(size, cy + radius + 1); y++) {
    for (let x = Math.max(0, cx - radius); x < Math.min(size, cx + radius + 1); x++) {
      const i = y * size + x, distance = Math.abs(x - cx) + Math.abs(y - cy);
      if (kind[i] !== 1 || distance > radius) continue;
      pixels.set(distance < radius ? light : dark, i * 4);
    }
  }
}
