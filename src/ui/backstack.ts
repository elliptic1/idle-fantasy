// The system Back stack (Todd, t296u: "the back button doesn't work"). Every overlay that covers
// the game registers here when it opens: the Heroes / Gear / Map / Quests / Shop / Settings sheet,
// the Hero status screen, and PixelModal windows (job picker, "About jobs", class change). The
// Android Back gesture or button and the Escape key close the TOPMOST one only, so the Hero view
// goes back to the Heroes list (scroll kept) and the job picker goes back to the Hero view. Only
// when nothing is open does Back do the platform default (main.ts: save and minimise).
// Pure DOM-free state, so it is unit tested (tests/backstack.test.ts).

export interface BackEntry {
  /** Close this overlay (it should call its own release() as part of closing). */
  close: () => void;
  /** True while Back must be swallowed without closing (the "while you were away" report). */
  blocking?: () => boolean;
  /** For debugging and tests. */
  name?: string;
}

const stack: BackEntry[] = [];

/** Register an overlay as the new top. Returns release(): call it whenever the overlay closes. */
export function pushBack(entry: BackEntry): () => void {
  stack.push(entry);
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i >= 0) stack.splice(i, 1);
  };
}

/**
 * Handle one Back press. Closes the topmost overlay and returns true, or returns false when the
 * stack is empty (the caller does the default: minimise the app on Android).
 */
export function handleBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  if (top.blocking?.()) return true;
  const before = stack.length;
  top.close();
  // An overlay that forgot to release itself must not trap Back forever.
  if (stack.length === before && stack[stack.length - 1] === top) stack.pop();
  return true;
}

/** Names of the open overlays, bottom to top. */
export const backStack = () => stack.map(e => e.name ?? '?');
export const backDepth = () => stack.length;
/** Tests only. */
export function resetBack() { stack.length = 0; }
