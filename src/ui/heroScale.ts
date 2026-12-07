// Integer scale for the Hero status screen's big sprite (pure; tests check 360x800 and up).
/** Device pixels per sprite pixel and the CSS size of a `box`-px sprite canvas in a W x H area. */
export function heroScale(availW: number, availH: number, dpr = 1, box = 64, heightShare = 0.55) {
  const target = Math.min(availH * heightShare, availW * 0.92);
  const k = Math.max(1, Math.floor(target * dpr / box));
  return { k, css: box * k / dpr };
}
