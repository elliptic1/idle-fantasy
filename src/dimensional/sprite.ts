import { lighting } from './mode';
import { setBase, BASE, logical } from '../projection';
import { jobOf } from '../jobs/data';
import type { Light } from '../bigworld/shadows';

// Precompute a small normal map in local sprite coordinates. Two lobes separate
// the chibi head from the torso. Use discrete bands to keep palette edges sharp.
const maps = new Map<number, HTMLCanvasElement>();
let layer: CanvasRenderingContext2D | undefined;
function mask(horizontal: number, vertical: number, metal: boolean, warm: boolean) {
  const key = (horizontal + 4) * 100 + (vertical + 4) * 4 + Number(metal) * 2 + Number(warm);
  let canvas = maps.get(key);
  if (canvas) return canvas;
  canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 44 });
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < 44; y++)
    for (let x = 0; x < 40; x++) {
      const head = y < 25,
        nx = (x - 19.5) / (head ? 11 : 9),
        ny = ((head ? 15 : 32) - y) / 10;
      const d = (nx * horizontal + ny * vertical) / Math.max(4, 4 * Math.hypot(nx, ny));
      ctx.fillStyle =
        d < -0.38
          ? '#14133849'
          : d < -0.04
            ? '#261e501e'
            : d > 0.79 && metal
              ? '#fff9c467'
              : d > 0.36
                ? warm
                  ? '#ffb04e4a'
                  : '#ffeaae30'
                : '#0000';
      ctx.fillRect(x, y, 1, 1);
    }
  maps.set(key, canvas);
  return canvas;
}

// Keep the original transform: the animation code records screen-space weapon,
// spell and lantern anchors during its draw. Only composite the covered pixels.
export function litSprite(
  ctx: CanvasRenderingContext2D,
  light: Light,
  job: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  if (!layer) {
    layer = Object.assign(document.createElement('canvas'), { width: 180 * BASE, height: 320 * BASE }).getContext(
      '2d',
    )!;
    setBase(layer, BASE);
  }
  const c = layer,
    m = logical(ctx),
    warm = light.kind === 'lamp';
  c.resetTransform();
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(ctx.getTransform());
  c.imageSmoothingEnabled = false;
  c.save();
  draw(c);
  c.restore();
  c.globalCompositeOperation = 'source-atop';
  const x = warm ? Math.sign(90 - m.e) * 3 : Math.round(-light.ul * 4);
  const y = warm ? -2 : Math.round(4 / Math.hypot(1, light.len));
  c.drawImage(mask(x, y, job >= 0 && jobOf(job).armorClass === 'heavy', warm), -20, -44);
  const shade = lighting()?.spriteLight;
  if (shade) {
    c.resetTransform();
    c.globalAlpha = 0.74;
    c.drawImage(shade, 0, 0, c.canvas.width, c.canvas.height);
    c.globalAlpha = 1;
  }
  c.globalCompositeOperation = 'source-over';
  // Restrict the copy to the sprite when the transform is upright. Attacks
  // can rotate or mirror, so keep the entire canvas in that case.
  ctx.save();
  ctx.resetTransform();
  if (m.a > 0 && m.d > 0 && !m.b && !m.c) {
    const x = Math.floor((m.e - 66 * m.a) * BASE),
      y = Math.floor((m.f - 100 * m.d) * BASE);
    const w = Math.ceil(132 * m.a * BASE) + 2,
      h = Math.ceil(135 * m.d * BASE) + 2;
    ctx.drawImage(c.canvas, x, y, w, h, x, y, w, h);
  } else ctx.drawImage(c.canvas, 0, 0);
  ctx.restore();
}
