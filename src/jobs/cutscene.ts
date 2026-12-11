// Class change celebration (docs/jobs-design.md §12): the four heroes stand in a row as kids; one by
// one a pillar of light comes down, the hero grows up inside it and a banner names the new class.
// DOM + canvas only; the rules live in progression.ts. Tap to skip ahead / continue.
import { avatar, heroDress } from '../art';
import { heroNames, type Game } from '../economy';
import { jobOf, withArticle } from './data';
import { PixelPanel } from '../ui/pixel';

export type FanfareCue = 'start' | 'hero' | 'finale';
type Fanfare = (cue: FanfareCue, hero?: number) => void;

let fanfare: Fanfare | null = null;
/**
 * Hook for the music-themes branch: replace the built-in sfx cues with a real fanfare. The hook is
 * called with 'start' (pillars begin), 'hero' (each hero grows up) and 'finale' (all done).
 */
export function setClassChangeFanfare(fn: Fanfare | null) { fanfare = fn; }

const W = 160, H = 120;
const PER = 1.6;        // seconds per hero
const LEAD = 0.8;       // intro before the first pillar

/**
 * Play the cutscene for the promoted heroes `who` (indices). Resolves when the player dismisses it.
 * `sound` plays the built-in sfx when no fanfare hook is set.
 */
export function playClassChange(g: Game, who: number[], sound: (name: 'levelup' | 'victory' | 'spell') => void): Promise<void> {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'class-change';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Class change');
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const banner = document.createElement('div');
    banner.className = 'cc-banner px-panel';
    banner.setAttribute('aria-live', 'polite');
    const hint = document.createElement('small');
    hint.className = 'cc-hint';
    hint.textContent = 'Tap to continue';
    const frameBox = PixelPanel('cc-frame');
    frameBox.append(cv);
    wrap.append(frameBox, banner, hint);
    document.body.append(wrap);
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const cue = (c: FanfareCue, hero?: number) => {
      if (fanfare) { try { fanfare(c, hero); return; } catch (err) { console.error('class change fanfare failed', err); } }
      sound(c === 'start' ? 'spell' : c === 'hero' ? 'levelup' : 'victory');
    };
    const order = who.length ? who : [0, 1, 2, 3];
    const total = LEAD + order.length * PER + 0.6;
    let t = 0, last = performance.now(), fired = -1, done = false, raf = 0;
    cue('start');
    banner.textContent = 'The Proof of Courage is accepted…';

    const grownAt = (i: number) => { const k = order.indexOf(i); return k < 0 ? -1 : LEAD + k * PER + PER * 0.55; };

    const frame = (now: number) => {
      t += Math.min(0.1, (now - last) / 1000);
      last = now;
      // cues + banner
      const k = Math.floor((t - LEAD) / PER);
      if (k >= 0 && k < order.length && k > fired && t - LEAD - k * PER >= PER * 0.55) {
        fired = k;
        const i = order[k];
        cue('hero', i);
        banner.textContent = `${heroNames[i]} became ${withArticle(jobOf(g.heroes[i].job).adv.name)}!`;
      }
      if (t >= total && fired === order.length - 1 && !done) {
        done = true;
        cue('finale');
        banner.textContent = 'The heroes have grown up!';
        hint.textContent = 'Tap to continue';
      }
      draw(t);
      if (!(done && t > total + 30)) raf = requestAnimationFrame(frame);
    };

    const draw = (time: number) => {
      // night sky
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#0a0c24'); sky.addColorStop(1, '#2a2048');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      for (let s = 0; s < 40; s++) {
        const x = (s * 37) % W, y = (s * 53) % 70;
        ctx.fillStyle = (Math.floor(time * 3 + s) % 7) ? '#8088c0' : '#ffffff';
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.fillStyle = '#1c2a1c'; ctx.fillRect(0, 92, W, H - 92);
      ctx.fillStyle = '#2c3e26'; ctx.fillRect(0, 92, W, 2);
      for (let i = 0; i < 4; i++) {
        const x = 26 + i * 36, y = 100;
        const at = grownAt(i);
        const start = at - PER * 0.55;
        const local = at < 0 ? -1 : time - start;
        // pillar of light: grows down, glows, fades
        if (local >= 0 && local < PER * 1.1) {
          const grow = Math.min(1, local / 0.35);
          const fade = local > PER * 0.75 ? Math.max(0, 1 - (local - PER * 0.75) / (PER * 0.35)) : 1;
          const w = 10 + Math.sin(time * 18) * 1.5;
          ctx.globalAlpha = 0.75 * fade;
          const pg = ctx.createLinearGradient(x - w, 0, x + w, 0);
          pg.addColorStop(0, 'rgba(255,240,180,0)'); pg.addColorStop(0.5, '#fff6d0'); pg.addColorStop(1, 'rgba(255,240,180,0)');
          ctx.fillStyle = pg;
          ctx.fillRect(x - w, 0, w * 2, y * grow + 2);
          ctx.globalAlpha = fade;
          for (let s = 0; s < 6; s++) {   // rising sparkles
            const sy = y - ((local * 40 + s * 17) % 60);
            ctx.fillStyle = s % 2 ? '#ffe9a0' : '#ffffff';
            ctx.fillRect(Math.round(x - 6 + ((s * 5) % 12)), Math.round(sy), 1, 1);
          }
          ctx.globalAlpha = 1;
        }
        const adult = at >= 0 && time >= at;
        const growing = local >= PER * 0.4 && local < PER * 0.55;
        ctx.save();
        ctx.translate(x, y);
        if (growing) { const s = 1 + (local - PER * 0.4) / (PER * 0.15) * 0.12; ctx.scale(1, s); }
        if (growing && Math.floor(time * 24) % 2) ctx.globalAlpha = 0.5;
        avatar(ctx, g.heroes[i].job, adult ? time * 0.5 : 0, undefined, 0, local >= 0 && local < PER * 0.55 ? 1 : 0, adult, heroDress(g, i));
        ctx.restore();
      }
    };

    const finish = () => {
      cancelAnimationFrame(raf);
      wrap.remove();
      resolve();
    };
    wrap.addEventListener('click', () => {
      if (done) finish();
      else { t = total; fired = order.length - 1; }   // skip ahead: everyone grown, straight to the finale
    });
    raf = requestAnimationFrame(frame);
  });
}
