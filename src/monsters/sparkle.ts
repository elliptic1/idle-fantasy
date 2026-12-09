// The rare-spawn tell (t416u): little four-point stars that wink on and off around a rare monster,
// on the map and in battle. Drawn in the monster's own sprite space (origin at its feet), after it.
const SIZE_K = { 1: 1, 2: 1.4, 3: 2 } as const;
const SPOTS = [[-11, -20], [10, -26], [-6, -31], [13, -12], [-14, -8], [4, -18]] as const;

export function sparkle(ctx: CanvasRenderingContext2D, size: 1 | 2 | 3, clock: number, seed: number) {
  const k = SIZE_K[size] ?? 1;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  SPOTS.forEach(([x, y], i) => {
    // Each star winks on a staggered 1.4 s cycle: grows, flashes white, fades.
    const t = ((clock / 1.4 + i * 0.37 + (seed & 7) * 0.11) % 1);
    if (t > 0.45) return;
    const a = Math.sin(t / 0.45 * Math.PI), arm = a > 0.6 ? 2 : 1;
    const px = Math.round(x * k), py = Math.round(y * k);
    ctx.globalAlpha = Math.min(1, a * 1.3);
    ctx.fillStyle = '#fff6b0';
    ctx.fillRect(px - arm, py, arm * 2 + 1, 1);
    ctx.fillRect(px, py - arm, 1, arm * 2 + 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px, py, 1, 1);
  });
  ctx.restore();
}
