// The one "Level up!" toast (job milestones, 2026-12-10, Todd: "it says level up and job level up
// with the same experience. Just keep level up and the job happens at certain levels"). Its detail
// says who reached which level, then one "New ability: X" line per job milestone reached (and a
// "New spell: Y" line for a hero-level spell). Lines are separated by "\n"; main.ts draws each one.
// Pure (no DOM) so tests can check the words.

export interface LevelUpLine {
  who: string;
  level: number;
  /** Job abilities this level taught (job milestones). */
  abilities: string[];
  /** Hero-level spell(s) this level taught, if any. */
  spell?: string;
  /** Spells that grew a rank at this level, by their new names ('Ember II'). */
  grown?: string[];
}

export function levelUpDetail(ups: readonly LevelUpLine[]): string {
  if (!ups.length) return 'Your party grows stronger.';
  const one = ups.length === 1;
  const lines = [one ? `${ups[0].who} is now Lv ${ups[0].level}.` : ups.map(u => `${u.who} Lv ${u.level}`).join(' · ')];
  for (const u of ups) {
    const tag = one ? '' : ` (${u.who})`;
    for (const a of u.abilities) lines.push(`New ability: ${a}${tag}`);
    if (u.spell) lines.push(`New spell: ${u.spell}${tag}`);
    for (const s of u.grown ?? []) lines.push(`Spell grew: ${s}${tag}`);
  }
  return lines.join('\n');
}
