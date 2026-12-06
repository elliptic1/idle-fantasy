#!/usr/bin/env python3
"""Economy sim for the idle overworld JRPG (working title). Standard library only.

Models: 4 party members x 3 gear slots (12 buyable rows), recruit costs,
milestone multipliers every 25 levels, gear tiers found in chests (gated by
region), offline earnings (rate + cap), and one prestige layer ("Legacy").
Strategy: greedy "best value" = lowest cost / CpS-gained, bought whenever affordable.

Run:  python3 econ_sim.py   (prints a no-ads and a 1-ad/day scenario; asserts guardrails)
"""
import random

# ---------------- tunables (everything the doc refers to) ----------------
COST_GROWTH = 1.12          # cost x per level (a leading idle runner ~1.15; LOWER here = FASTER numbers, see doc)
MILESTONE_EVERY = 25        # levels per milestone
MILESTONE_MULT = 1.5        # output x per milestone
SLOTS = {                   # slot: (base cost, base CpS per level)
    "weapon":  (10.0, 0.02),
    "armor":   (40.0, 0.05),
    "trinket": (160.0, 0.12),
}
RECRUIT_COST = [0, 300, 15_000, 400_000]   # hero 1 is free
MEMBER_COST_MULT = [1, 3, 9, 27]           # later members' rows start pricier...
MEMBER_OUT_MULT = [1, 2, 4, 8]             # ...and output more
TIER_MULT = 2.0             # each found gear tier: output x2 + new sprite
REGION_LIFETIME = [0] + [1e4 * 40 ** i for i in range(7)]  # all-time coins to reach region i+2
CHEST_EVERY_S = 120         # active play: a chest you steer into every ~2 min
CHEST_GEAR_CHANCE = 0.25    # else it's a coin chest worth 90 s of income
BOUNTY_PER_S = 1.0          # monsters drop coins: flat coins/s while the app is OPEN...
BOUNTY_REGION_MULT = 4.0    # ...x4 per region (tougher monsters, bigger drops)
OFFLINE_RATE = 0.5          # offline earns 50% of CpS...
OFFLINE_CAP_START_H = 2     # ...for up to 2 h at first,
OFFLINE_CAP_PER_REGION_H = 1  # +1 h per region reached (campfires),
OFFLINE_CAP_H = 8           # max 8 h
LEGACY_DIV = 1e6            # legacy points = floor((run_lifetime / LEGACY_DIV) ** LEGACY_EXP)
LEGACY_EXP = 1 / 3
LEGACY_BONUS = 0.10         # +10% CpS per legacy point (additive)

DT = 5                      # seconds per active tick
SESSIONS_DAY1 = [(9 * 60, 25), (13 * 60, 10), (19 * 60, 10), (22 * 60, 5)]  # (start min, length min)
SESSIONS = [(8 * 60, 6), (12 * 60 + 30, 6), (18 * 60, 8), (22 * 60, 5)]


class Game:
    def __init__(self, ads_per_day):
        self.rng = random.Random(42)
        self.ads_per_day = ads_per_day
        self.coins = 0.0
        self.lifetime = 0.0       # all-time (drives regions -> keeps map progress across legacy)
        self.run_lifetime = 0.0   # since last legacy
        self.legacy = 0
        self.legacy_count = 0
        self.peak = 0.0
        self.tier = {(m, s): 1 for m in range(4) for s in SLOTS}  # found gear survives Legacy
        self.reset_run()

    def reset_run(self):
        self.members = 1
        self.lv = {(m, s): 0 for m in range(4) for s in SLOTS}
        self.lv[(0, "weapon")] = 1
        self.coins = 0.0
        self.run_lifetime = 0.0

    # ---- formulas ----
    def region(self):
        return sum(1 for t in REGION_LIFETIME if self.lifetime >= t)

    def row_cps(self, m, s, lv=None):
        lv = self.lv[(m, s)] if lv is None else lv
        if lv == 0:
            return 0.0
        return (SLOTS[s][1] * MEMBER_OUT_MULT[m] * lv
                * MILESTONE_MULT ** (lv // MILESTONE_EVERY)
                * TIER_MULT ** (self.tier[(m, s)] - 1))

    def row_cost(self, m, s):
        return SLOTS[s][0] * MEMBER_COST_MULT[m] * COST_GROWTH ** self.lv[(m, s)]

    def bounty(self):
        return BOUNTY_PER_S * BOUNTY_REGION_MULT ** (self.region() - 1)

    def cps(self):
        base = sum(self.row_cps(m, s) for m in range(self.members) for s in SLOTS)
        return base * (1 + LEGACY_BONUS * self.legacy)

    def earn(self, x, legacy_eligible=True):
        self.coins += x
        self.peak = max(self.peak, self.cps())
        self.lifetime += x
        if legacy_eligible:  # ad bonus coins don't feed Legacy (stops ads compounding)
            self.run_lifetime += x

    # ---- strategy ----
    def buy_greedy(self):
        mult = 1 + LEGACY_BONUS * self.legacy
        while True:
            best = None  # (cost/gain, cost, action)
            for m in range(self.members):
                for s in SLOTS:
                    c = self.row_cost(m, s)
                    gain = (self.row_cps(m, s, self.lv[(m, s)] + 1) - self.row_cps(m, s)) * mult
                    if best is None or c / gain < best[0]:
                        best = (c / gain, c, ("lv", m, s))
            if self.members < 4:
                c = RECRUIT_COST[self.members]
                m = self.members
                gain = SLOTS["weapon"][1] * MEMBER_OUT_MULT[m] * mult  # arrives with Lv1 weapon
                # recruits also open 3 new rows; value them at 4x their first-level gain
                if c / (gain * 4) < best[0]:
                    best = (c / (gain * 4), c, ("recruit",))
            if best[1] > self.coins:
                return
            self.coins -= best[1]
            if best[2][0] == "recruit":
                self.lv[(self.members, "weapon")] = 1
                self.members += 1
            else:
                self.lv[(best[2][1], best[2][2])] += 1

    def maybe_legacy(self):
        pts = int((self.run_lifetime / LEGACY_DIV) ** LEGACY_EXP)
        if pts >= max(5, self.legacy):  # roughly "at least double your bonus"
            self.legacy += pts
            self.legacy_count += 1
            self.reset_run()

    def open_chest(self):
        if self.rng.random() < CHEST_GEAR_CHANCE:
            m = self.rng.randrange(self.members)
            s = self.rng.choice(list(SLOTS))
            self.tier[(m, s)] = max(self.tier[(m, s)], self.region())
        else:
            self.earn(90 * (self.cps() + self.bounty()))

    # ---- time ----
    def active(self, minutes):
        self.buy_greedy()
        t = 0
        next_chest = CHEST_EVERY_S
        while t < minutes * 60:
            self.earn((self.cps() + self.bounty()) * DT)
            t += DT
            if t >= next_chest:
                self.open_chest()
                next_chest += CHEST_EVERY_S
            self.buy_greedy()
        self.maybe_legacy()
        self.buy_greedy()

    def offline(self, minutes, watch_ad):
        cap_h = min(OFFLINE_CAP_H, OFFLINE_CAP_START_H + OFFLINE_CAP_PER_REGION_H * (self.region() - 1))
        secs = min(minutes * 60, cap_h * 3600)
        gain = self.cps() * OFFLINE_RATE * secs
        self.earn(gain)
        if watch_ad:
            self.earn(gain, legacy_eligible=False)


def fmt(x):
    for div, suf in ((1e12, "T"), (1e9, "B"), (1e6, "M")):
        if x >= div:
            return f"{x / div:.2f}{suf}"
    return f"{x:,.0f}"


def run(ads_per_day, label):
    g = Game(ads_per_day)
    report = {1, 3, 7, 14, 30}
    print(f"\n== {label} ==")
    print(f"{'day':>4} {'CpS':>10} {'peak CpS':>10} {'bank':>10} {'lifetime':>10} {'region':>6} {'party':>5} {'legacy pts':>10} {'resets':>6}")
    clock = 0  # minutes since install
    for day in range(1, 31):
        sessions = SESSIONS_DAY1 if day == 1 else SESSIONS
        ads_left = ads_per_day
        for start, length in sessions:
            abs_start = (day - 1) * 1440 + start
            if clock > 0:
                watch = ads_left > 0
                ads_left -= watch
                g.offline(abs_start - clock, watch)
            g.active(length)
            clock = abs_start + length
        if day in report:
            print(f"{day:>4} {fmt(g.cps()):>10} {fmt(g.peak):>10} {fmt(g.coins):>10} {fmt(g.lifetime):>10} "
                  f"{g.region():>6} {g.members:>5} {g.legacy:>10} {g.legacy_count:>6}")
    return g


if __name__ == "__main__":
    a = run(0, "No ads (~25 min/day active, 4 check-ins)")
    b = run(1, "Watches 1 welcome-back ad/day (2x that offline payout)")
    print(f"\nAd watcher lifetime coins at day 30 = {b.lifetime / a.lifetime:.2f}x the no-ads player")
    # guardrails: re-run after any tuning change
    assert a.peak < 1e9, "CpS hit billions within 30 days: growth too hot"
    assert b.lifetime / a.lifetime < 2.5, "ads give too big an edge"
    print("guardrails OK")
