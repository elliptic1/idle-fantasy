// What a hero looks like, from what they are wearing (GB-134). Todd: "I want them to look like
// normal kids with normal clothes, and then they pick up the fancy clothes ... Make them look kind
// of like what they're supposed to eventually become, but not all the way in the beginning", and
// then: "Normal clothes but kinda looking like their job, you know".
//
// One function, heroLook(job, dress), turns the job's finished look (jobs/data.ts JobLook) and the
// equipped armour (art.ts heroDress: the Armor row's tier, the trinket cloak) into the outfit every
// renderer draws: the world / battle sprites (hero-hd.ts, art.ts 1x) and the camera-facing
// portraits (hero-front.ts: Hero screen, Heroes list, gear doll, dialogue). So the big picture
// always matches the walking hero, for every job and every tier.
//
// Stages, by the Armor row's tier (a new game starts every row at Tier 1):
//   0  Tier 1, the starting gear: everyday clothes (tunic, trousers, boots; no robe, armour, helm,
//      hat or cloak) in the job's colours, with one signature touch: a sash for fighters (a leather
//      vest with a red sash for the Warrior), a headband for monks and berserkers, a bandana for the
//      Thief (in its green), a scarf for casters and the other light jobs (the White Mage: a white
//      shirt with red trim and a red sash).
//   1  Tier 2: the job's own colours, and a second touch: shoulder guards for fighters, a stole
//      (scarf and sash) for casters, the job's own scarf / sash for the light jobs.
//   2  Tier 3: dressing the part: robes for casters (an apprentice hood or circlet, no hat yet),
//      mail and a headband for fighters (the Warrior: its cape), the gi for monks, the job's own
//      headgear for light jobs.
//   3  Tier 4: the job's full outfit (helm, hat, hood, pauldrons; the generated trinket cloak).
//   4  Tier 5+: full regalia: the job's cape, and casters add a cloak to the robe and hat.
// Nothing is saved: it is recomputed from the gear rows each time, so old saves just show the look
// their gear earns.
import { jobOf, type HeadKind, type JobLook } from './jobs/data';
import type { Dress } from './hero-hd';

export type OutfitStage = 0 | 1 | 2 | 3 | 4;
export const OUTFIT_STAGES = 5;

export interface HeroLook {
  /** What to draw: colours, body and head kinds, cape / scarf / pauldrons / sash. */
  look: JobLook;
  stage: OutfitStage;
  /**
   * The job index for the renderers' job-specific touches (the 1.0 Warrior's swept cape and
   * pauldrons, the Knight's gold stripe, the Thief's leather jerkin and baldric...), or -1 while
   * the hero is not dressed as the job yet.
   */
  idJob: number;
  /** The trinket cloak to draw (Warrior and Thief), or null. */
  cloak: Dress['cloak'];
  /** A caster's top-tier cloak: drawn in a deep shade of the robe, not the accent colour. */
  robeCape: boolean;
}

/** Homespun brown: what everyday clothes are softened toward (fighters' leather vests the most). */
const HOMESPUN = '#8a6446';

/** Armor row tier (1..8) -> outfit stage: Tier 1 0, Tier 2 1, Tier 3 2, Tier 4 3, Tier 5+ 4. */
export const outfitStage = (tier: number): OutfitStage => Math.max(0, Math.min(4, Math.floor(tier - 1) || 0)) as OutfitStage;

/** Mix two #rrggbb colours (t = 0: a, 1: b). */
export function mixHex(a: string, b: string, t: number) {
  const p = (h: string) => { const n = parseInt(h.replace('#', '').slice(0, 6).padEnd(6, '0'), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const x = p(a), y = p(b);
  return '#' + x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** The everyday tunic of stage 0: the job colour, softened (a fighter's: a leather vest). */
export const everydayMain = (full: JobLook) => mixHex(full.main, HOMESPUN, full.body === 'heavy' ? 0.55 : 0.2);

/** Headgear at stage 2, before the job's own (helms and hats come at stage 3). */
function apprenticeHead(L: JobLook): HeadKind {
  if (L.head === 'hair') return 'hair';
  if (L.body === 'heavy') return 'bandana';
  if (L.body === 'robe') return L.head === 'crown' ? 'circlet' : L.head === 'hood' ? 'hair' : 'hood';
  if (L.body === 'gi') return 'bandana';
  return L.head === 'hat' || L.head === 'wide' ? 'hair' : L.head;
}

/** The one signature touch of stage 0 (and the colour it is in). */
function signature(jobId: string, L: JobLook): Partial<JobLook> {
  if (jobId === 'thief') return { head: 'bandana', accent: L.main };     // a green bandana
  if (jobId === 'whitemage' || jobId === 'geomancer') return { sash: true };
  if (L.body === 'heavy') return { sash: true };
  if (L.body === 'gi') return { head: 'bandana' };
  return { scarf: true };
}

const cache = new Map<string, HeroLook>();

/**
 * The outfit of a hero of `job` wearing `dress`. No dress, or dress.full (NPCs, the title splash):
 * the job's finished look, exactly as the job data describes it.
 */
export function heroLook(job: number, dress?: Dress | null): HeroLook {
  const J = jobOf(job), full = J.look;
  // Christmas Day: a Santa hat in place of whatever is on the head, the rest of the outfit as earned
  if (dress?.santa) { const o = heroLook(job, { ...dress, santa: false }); return { ...o, look: { ...o.look, head: 'santa' } }; }
  if (!dress || dress.full) return { look: full, stage: 4, idJob: job, cloak: dress?.cloak ?? null, robeCape: false };
  const stage = outfitStage(dress.tier ?? dress.rank + 1);
  const key = `${job}|${stage}`;
  let v = cache.get(key);
  if (!v) {
    const sig = signature(J.id, full);
    const kid: JobLook = { hair: full.hair, prop: full.prop, main: everydayMain(full), accent: full.accent, trim: full.trim, body: 'light', head: 'hair', ...sig };
    const own = { main: full.main, accent: full.accent };
    let look: JobLook;
    switch (stage) {
      case 0: look = kid; break;
      case 1:
        look = full.body === 'heavy' ? { ...kid, ...own, pauldrons: true }
          : full.body === 'robe' ? { ...kid, ...own, scarf: true, sash: true }
          : { ...kid, ...own, scarf: kid.scarf || full.scarf, sash: kid.sash || full.sash };
        break;
      case 2:
        look = full.body === 'heavy'
          ? job === 0 ? { ...kid, ...own, pauldrons: true, cape: true }   // the Warrior's cape before its armour
            : { ...kid, ...own, body: 'heavy', head: apprenticeHead(full), pauldrons: true }
          : full.body === 'robe' ? { ...kid, ...own, body: 'robe', head: apprenticeHead(full), scarf: true, sash: true }
          : { ...kid, ...own, body: full.body, head: apprenticeHead(full), scarf: full.scarf, sash: full.sash, pauldrons: full.pauldrons };
        break;
      case 3: look = { ...full, cape: false }; break;
      default: look = { ...full, cape: full.cape || full.body === 'robe' };
    }
    v = { look, stage, idJob: stage >= 3 ? job : -1, cloak: null, robeCape: stage >= 4 && full.body === 'robe' && !full.cape };
    cache.set(key, v);
  }
  return { ...v, cloak: stage >= 3 ? dress.cloak : null };
}

/**
 * How dressed-as-the-job an outfit is (tests, proof sheet): each job feature drawn counts, and the
 * colours count by how close they are to the job's own.
 */
export function classness(job: number, h: HeroLook): number {
  const full = jobOf(job).look, L = h.look;
  let n = L.main === full.main ? 2 : 1;
  if (L.accent === full.accent) n += 1;
  if (L.trim === full.trim) n += 1;
  if (L.body === full.body) n += 2;
  if (full.head !== 'hair') { if (L.head === full.head) n += 2; else if (L.head !== 'hair') n += 1; }
  if (L.cape) n += 1;
  if (L.scarf || L.sash) n += 1;
  if (L.pauldrons) n += 1;
  if (h.idJob >= 0) n += 1;
  return n;
}
