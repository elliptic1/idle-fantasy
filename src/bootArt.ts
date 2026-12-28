// The still title picture (index.html #boot-art, made by tools/boot-art.mjs) that is on screen while
// the game itself loads. The live title (src/intro.ts) takes over from it without a gap.

/** When the picture went up (performance.now()), or null: not shown, or already replaced. */
let shownAt: number | null = null;
let dropped = false;
const el = () => document.getElementById('boot-art');

/** Put the picture up; resolves once it has been painted (or after 300 ms: never holds the game up). */
export async function showBootArt(): Promise<void> {
  const art = el() as HTMLImageElement | null;
  if (!art) return;
  const painted = (async () => {
    await art.decode();
    if (dropped) return;   // decoded only after the live title was up
    art.hidden = false;
    shownAt = performance.now();
    await new Promise<void>(r => requestAnimationFrame(() => setTimeout(r)));
  })().catch(() => { /* no picture: the page stays night blue, as the launch screen */ });
  await Promise.race([painted, new Promise(r => setTimeout(r, 300))]);
}

export const bootArtShownAt = () => shownAt;

/** The live title has drawn its first full frame, or was tapped away before it could. */
export function dropBootArt(): void {
  dropped = true;
  shownAt = null;
  el()?.remove();
}
