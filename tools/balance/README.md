# Idle Fantasy Balance Lab

Build with `node tools/balance/build.mjs` from the repository root after `npm ci`. Open `dist-dev/balance.html` directly in a browser. The file embeds the engine, fonts and a completed 50-pair example. Rebuild after changing game formulas. It runs locally without a server, player saves, telemetry or an API key.

## Try a change

1. Keep the example's 14 days and two 30-minute sessions. Set **Enemy HP** to 200% and click **Run comparison**. The chart, tables and downloads always refer to the last completed run.
2. Compare level, party DPS, gold, timeouts and wipes. Move over the chart or drag the day slider. Use **Match baseline** as a control experiment. **Reset** restores the last run's settings.
3. Under **Party jobs**, change one job at a time. All jobs are available from the start for testing. **Final boss** can match each baseline party's power or use a fixed world level for every pair.
4. **Export JSON** saves settings and results. **Load run** reads just the settings for a new run. **Daily CSV** under **Full results** exports the time series. Percentages use 0–100, and pp denotes percentage points.

The duration can be 1–365 days with 1–1,000 pairs. Runtime grows with visits × days × pairs. Start with a small sample for long horizons. Stop cancels a run and keeps the previous report.

## Command line

```sh
node --import tsx tools/balance/cli.ts > example.json
node --import tsx tools/balance/cli.ts example.json > replay.json
```

The CLI accepts a report or its `config` object. The same engine runs in the browser worker. Seeds are consecutive unsigned 32-bit integers, starting at the selected seed and wrapping at 2³². All comparisons use a fresh game on each side. See [config.ts](config.ts) for schedules and bounds and [the job table](../../src/jobs/data.ts) for job IDs.

## Find outliers

```sh
node --import tsx tools/balance/sweep.ts > sweep.json          # 24 fights a point from seed 7, about a minute
```

[sweep.ts](sweep.ts) puts every job (in each slot of the starting party, and four of a kind), every monster family, every
stretch of the road and every gear slot through the same seeded fights at four stages. `ladder` is the share of bosses beaten
from 0.4 levels under the starting party's power to 0.8 over it, `packHp` the HP left after three ordinary foes.
[tests/balance-sweep.test.ts](../../tests/balance-sweep.test.ts) keeps the outliers found on 2026-12-27 fixed.

## Interpretation

- The baseline uses the game's starting lineup and 100% modifiers. Each pair shares its seed, route draws, schedule and boss strength. Both parties equip better finds, buy tiers and spend on the best upgrades with the same policy as [the map progression tool](../progress.ts). The simulator breaks upgrade scores tied within 1e-13 by slot index to avoid runtime-specific rounding differences.
- **Progression is an estimate.** Each five-minute play step uses the game's experience rate and live multiplier, the measured play-gold factor, the land reward falloff and one watched victory for renown. One item drops per ten minutes. Away intervals use the game's reward taper, cap, idle loot and chest budget. Salvage is independent of the gold slider. Enemy HP changes the fighting component of XP throughput and boss HP. It leaves walking, time-based loot and chest clocks alone.
- **Travel is approximate.** A seeded speed mix between 0.85 and the sea speed replaces terrain generation. The party moves outward through the actual danger rings with level-gap acceleration. The power limit clamps distance and applies the game's farming rate to blocked away periods. A blocked day can still include movement. Reaching the far side does not count as a wall. The model omits road routing, map obstacles, travel deaths, story rewards, purchases and class changes. For map-specific checks use `node --import tsx tools/progress.ts 7 30`, which has its own live gold assumption.
- **Boss challenge** runs an isolated full-health fight against a single Beast using the game's job AI, turns, boss moves, damage bounds and round limit. No reward feeds back into progression. Matched strength uses the final baseline party power for both opponents. Fixed strength uses the chosen ring's danger. Boss damage only affects this challenge.
- **Reports** contain per-day means, nearest-rank level percentiles, cumulative gold earned and spent, travel and XP plateau rates and counts by fight outcome. Milestone medians exclude parties that never reached the target. The first visit starts immediately. Every day ends at its last visit. A long run therefore ends before the last overnight interval.

These are predictions under the selected assumptions. Check large tuning decisions with the map tool and playtesting.
