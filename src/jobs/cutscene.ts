// Class change celebration (docs/jobs-design.md §12): the four heroes stand in a row as kids; one by
// one they step into the spotlight and grow up as a banner names the new class.
// DOM + canvas only; the rules live in progression.ts. Tap to skip ahead / continue.
import { heroDress, heroKit, POSE, walker } from '../art';
import { heroNames, type Game } from '../economy';
import { isPromoted } from './state';
import { jobOf, withArticle } from './data';
import { PixelPanel } from '../ui/pixel';

export type FanfareCue = 'start' | 'hero' | 'finale';
type Fanfare = (cue: FanfareCue, hero?: number) => boolean | void;

let fanfare: Fanfare | null = null;
/**
 * Return false to fall back to the built-in sound effect for this cue. The hook is
 * called with 'start' (scene begins), 'hero' (each hero grows up) and 'finale' (all done).
 */
export function setClassChangeFanfare(fn: Fanfare | null) { fanfare = fn; }

const W = 480, H = 360;
const PER = 2;        // seconds per hero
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
      if (fanfare) { try { if (fanfare(c, hero) !== false) return; } catch (err) { console.error('class change fanfare failed', err); } }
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

    const party = g.heroes.map(({ job }, i) => ({
      job, dress: heroDress(g, i), kit: heroKit(g, i), at: grownAt(i),
    }));
    const ease = (v: number) => {
      const u = Math.max(0, Math.min(1, v));
      return u * u * (3 - 2 * u);
    };

    const draw = (time: number) => {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#090b29');
      sky.addColorStop(0.78, '#534586');
      sky.addColorStop(1, '#181638');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      for (let s = 0; s < 90; s++) {
        const x = (s * 137) % W, y = (s * 53 + s * s * 13) % 277;
        ctx.fillStyle = Math.sin(time * 3 + s) > 0.8 ? '#fff6d0' : '#888ccd';
        ctx.fillRect(x, y, 2, 2);
      }

      const active = order[Math.floor((time - LEAD) / PER)];
      const finale = ease((time - LEAD - order.length * PER) / 0.5);
      if (finale) {
        ctx.fillStyle = '#ffdb78';
        for (let s = 0; s < 32; s++) {
          const x = (s * 101) % W, y = (s * 61 + time * 38) % H;
          const size = Math.round(finale * (3 + 2 * Math.sin(time * 5 + s)));
          ctx.fillRect(x - size, Math.round(y), size * 2, 2);
          ctx.fillRect(x - 1, Math.round(y) - size, 2, size * 2);
        }
      }
      const drawHero = (i: number) => {
        const { job, dress, kit, at } = party[i];
        const age = time - at;
        const adult = at < 0 ? isPromoted(g, i) : age >= 0;
        // Lift one hero out of the lineup, then settle back before the next cue.
        const focus = active === i ? ease((age + PER * 0.55) / 0.55) * ease((PER * 0.45 - age) / 0.45) : 0;
        const x0 = 80 + 112 * i;
        const x = Math.round(x0 + (W / 2 - x0) * focus);
        const y = Math.round(334 - 108 * focus - 76 * finale);
        ctx.fillStyle = '#110f3099';
        ctx.beginPath();
        ctx.ellipse(x0, 334 - 76 * finale, adult ? 48 : 32, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        if (focus) {
          ctx.save();
          ctx.globalAlpha = focus;
          ctx.translate(x, y - 78);
          const halo = ctx.createRadialGradient(0, 0, 10, 0, 0, 152);
          halo.addColorStop(0, '#fff5c4');
          halo.addColorStop(0.5, '#ffb76688');
          halo.addColorStop(1, '#ffc57400');
          ctx.fillStyle = halo;
          ctx.fillRect(-152, -152, 304, 304);
          ctx.rotate(time * 0.4);
          for (let r = 0; r < 16; r++) {
            ctx.rotate(Math.PI / 8);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(144, -10);
            ctx.lineTo(144, 10);
            ctx.fill();
          }
          ctx.restore();
        }
        const burst = focus * ease((age + 0.24) / 0.34);
        const scale = (adult ? 4.2 : 3) + focus * 1.2 + burst * (1 + 0.2 * (1 - ease((age - 0.1) / 0.2)));
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        const cheering = finale > 0 && time < total + 0.7;
        // The upright harp covers the eyes, as does a bow held overhead.
        walker(ctx, job, 'down', null, {
          ...kit, light: undefined, dress, adult, clock: time + i,
          prop: cheering || kit.prop === 'harp' ? undefined : kit.prop,
          pose: cheering ? POSE.VICTORY : undefined,
        });
        ctx.restore();
      };
      party.forEach((_, i) => { if (i !== active) drawHero(i); });
      if (active !== undefined) drawHero(active);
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
