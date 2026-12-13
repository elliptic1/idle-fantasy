// Economy tap: every change to the XP / gold / gem pools reports here with a source (earn) or sink
// (spend) tag and the balance after it, so analytics can reconstruct the economy by source and sink.
// Zero imports on purpose: economy.ts and gems.ts call it and must stay light. It only forwards to a
// sink that the analytics layer installs (src/analytics/telemetry.ts aggregates; it never logs per tick).
// No sink = no-op (tests, and builds with analytics off).

export type LedgerCurrency = 'xp' | 'gold' | 'gems';
/** delta > 0: earned from `tag` (source); delta < 0: spent on `tag` (sink). */
export type LedgerSink = (currency: LedgerCurrency, delta: number, tag: string, balanceAfter: number) => void;

let sink: LedgerSink | null = null;

export function setLedgerSink(fn: LedgerSink | null) { sink = fn; }

export function ledger(currency: LedgerCurrency, delta: number, tag: string, balanceAfter: number) {
  if (!sink || !delta || !Number.isFinite(delta)) return;
  try { sink(currency, delta, tag, balanceAfter); } catch { /* analytics never breaks the economy */ }
}
