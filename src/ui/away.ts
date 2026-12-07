// "While you were away" helpers (pure, so tests can check them without a DOM).

/** The Found line: the first `max` place names, then "+N more" (the rest open on tap). */
export function foundSummary(names: readonly string[], max = 3): { shown: string; more: number; rest: string[] } {
  const shown = names.slice(0, max).join(', ');
  const rest = names.slice(max);
  return { shown, more: rest.length, rest };
}
