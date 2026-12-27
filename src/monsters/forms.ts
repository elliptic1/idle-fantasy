// Monster forms (Todd 2026-12-27: "increase the variety of monsters by 1000%"). Every local monster also
// comes in a dozen or so forms: a Horned Shadow Wolf, a Frosted Thorn Beetle, a Mossy Sand Lynx. A form is
// a second trait overlay (monsters/traits.ts) in its own colour on top of the species' own look, sometimes
// with the hide recoloured (Frosted, Blazing), and a word in front of the name. It is still its species for
// everything else: the bestiary, kill quests, weaknesses, stats and spawn rules are untouched.
//
// Rares, bosses and the hand-drawn sea monsters have no forms (crown, crystal and stars stay their tells).
// Pure: no DOM.
import { HOME } from './homes';
import { SPECIES, type Species, type Trait } from './species';

export interface Form {
  id: string;
  /** Goes in front of the species name. */
  prefix: string;
  trait: Trait;
  /** The overlay's colour (default: 40 round from the species' hide). */
  hue2?: number;
  /** Recolours the hide. */
  hue?: number;
  /** Lands it is found in (default all), or never in. */
  only?: readonly number[];
  not?: readonly number[];
  /** Families it would say nothing new on (wings on a bat). */
  notFamily?: readonly number[];
}

const WET = [HOME.Moonfen, HOME.Shoals, HOME.Riverbanks, HOME.Sea, HOME.Isle];
const HOT = [HOME.Dunes, HOME.Ember], COLD = [HOME.Rimecrest];

export const FORMS: readonly Form[] = [
  { id: 'horned', prefix: 'Horned', trait: 'horns' },
  { id: 'thorny', prefix: 'Thorny', trait: 'spikes' },
  { id: 'mossy', prefix: 'Mossy', trait: 'moss', not: HOT },
  { id: 'blazing', prefix: 'Blazing', trait: 'flame', hue2: 25, hue: 10, not: [...COLD, ...WET] },
  { id: 'frosted', prefix: 'Frosted', trait: 'frost', hue: 200, not: HOT },
  { id: 'winged', prefix: 'Winged', trait: 'wings', notFamily: [5, 12, 15] },
  { id: 'masked', prefix: 'Masked', trait: 'mask' },
  { id: 'spotted', prefix: 'Spotted', trait: 'spots' },
  { id: 'watchful', prefix: 'Watchful', trait: 'eyes' },
  { id: 'shellback', prefix: 'Shellback', trait: 'shell' },
  { id: 'glowing', prefix: 'Glowing', trait: 'glow', hue2: 60 },
  { id: 'stony', prefix: 'Stony', trait: 'rocks' },
  { id: 'blossom', prefix: 'Blossom', trait: 'petals', hue2: 330, not: [HOME.Ember] },
  { id: 'sprouting', prefix: 'Sprouting', trait: 'leaf', not: HOT },
  { id: 'finned', prefix: 'Finned', trait: 'fins', hue2: 190, only: WET },
  { id: 'coral', prefix: 'Coral', trait: 'coral', hue2: 350, only: WET },
  { id: 'bubbling', prefix: 'Bubbling', trait: 'bubbles', hue2: 190, only: WET },
];

/** The forms a species comes in (none for rares, bosses and hand-drawn sea monsters). */
export const formsOf = (s: Species): readonly Form[] => BY_SPECIES.get(s.id) ?? [];
const fits = (s: Species, f: Form) => s.rank === 'local' && !s.special && f.trait !== s.trait && !s.name.startsWith(f.prefix)
  && (!f.only || f.only.includes(s.home)) && !f.not?.includes(s.home) && !f.notFamily?.includes(s.family)
  // A body with wings of its own (birds, the dragonfly) gets no second pair.
  && !(f.trait === 'wings' && /owl|heron|eagle|penguin|harpy|griffon|dragonfly|fairy|swarm/.test(s.body ?? ''));
const BY_SPECIES = new Map(SPECIES.map(s => [s.id, FORMS.filter(f => fits(s, f))]));

/** Share of monsters that come in a form rather than plain. */
export const FORM_CHANCE = 0.5;
/** A form for a spawn from a roll in 0..1, or undefined for the plain monster. */
export function pickForm(s: Species, r: number): Form | undefined {
  const fs = formsOf(s);
  return fs.length && r < FORM_CHANCE ? fs[Math.min(fs.length - 1, Math.floor(r / FORM_CHANCE * fs.length))] : undefined;
}

export const formName = (s: Species, f?: Form) => f ? `${f.prefix} ${s.name}` : s.name;
/** The second overlay for art.ts (MonsterLook.trait2): the trait and its colour. */
export const formTrait = (s: Species, f: Form) => `${f.trait}:${(f.hue2 ?? (f.hue ?? s.hue) + 40) % 360}`;

/** How many different monsters there are to meet: every species, and every form of each. */
export const monsterCount = () => SPECIES.reduce((n, s) => n + 1 + formsOf(s).length, 0);
