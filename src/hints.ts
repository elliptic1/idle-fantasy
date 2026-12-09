// Small on-screen hints that retire for good (t392u). Pure: no DOM.
import type { Game } from './economy';

/** The "drag to turn, the party walks on its own" bar shows until the player first drags. */
export const showDragHint = (g: Pick<Game, 'dragged'>) => g.dragged !== true;
