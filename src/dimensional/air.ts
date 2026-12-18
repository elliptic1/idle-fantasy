import type { Light, Caster } from '../bigworld/shadows';

// A sparse shaft below a gap in the canopy. Work in whole pixels to avoid
// smearing the low-resolution crowns. The motes share the direction of the sun.
export function canopyLight(
  ctx: CanvasRenderingContext2D,
  trees: Caster[],
  sun: Light,
  dp: number,
  clock: number,
  cloud: number,
) {
  if (sun.kind !== 'sun' || cloud > 0.72 || sun.a < 0.14) return;
  let count = 0;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#ffdb91';
  for (const tree of trees) {
    if (tree.rig?.body !== 'tree' || tree.d < dp + 1 || tree.d > dp + 12 || tree.x < 6 || tree.x > 174) continue;
    const height = Math.floor(tree.k * tree.rig.height);
    if (height < 32) continue;
    const a = sun.a * (1 - cloud) * 0.16;
    for (let j = 0; j < height; j += 2) {
      const x = Math.round(tree.x + sun.ul * sun.len * j * 0.46);
      const y = Math.round(tree.y - height + j);
      ctx.globalAlpha = a * (1 - j / height);
      ctx.fillRect(x, y, 3 + Math.floor(j / 9), 2);
      if ((j + count * 2) % 14 === 0) {
        ctx.globalAlpha = a * 5;
        ctx.fillRect(
          x + Math.round(3 + Math.sin(clock + j) * 3),
          y + Math.round(2 * Math.cos(clock * 0.6 + j)),
          1,
          1,
        );
      }
    }
    if (++count === 4) break;
  }
  ctx.restore();
}
