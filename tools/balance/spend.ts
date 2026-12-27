import * as E from '../../src/economy';

// Same spending policy as tools/progress.ts. Host math libraries can disagree in
// the last digits of upgradeValue's logarithms. Break near-ties by slot so Chrome
// and Node don't send an otherwise identical party down different upgrade paths.
export function spendAll(g: E.Game) {
  for (const slot of E.stashed(g)) E.equipFound(g, slot);
  const shop = E.armoryState(g);
  shop.visited = Math.max(shop.visited, E.tierCap(g.level));
  E.buyTiers(g);
  for (;;) {
    let best = -1, score = -1;
    for (let i = 0; i < g.gear.length; i++) {
      if (!E.canUpgrade(g, i)) continue;
      const value = E.upgradeValue(g, i);
      if (value > score + 1e-13) { best = i; score = value; }
    }
    if (best < 0 || !E.upgrade(g, best)) return;
  }
}
