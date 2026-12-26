# Plan, written before any simulation

Question: does a 95% interval for the RMST difference of two small arms contain the truth 95% of the time?

Methods, on the same data
- survRM2: the unadjusted difference interval of `survRM2::rmst2` (difference +- 1.96 SE).
- Small-sample (page default): arm intervals on the complementary log-log scale of RMST / tau, combined by MOVER.
- Secondary: the same with the arcsine square root scale. It cannot become the default whatever its result.
The scale was chosen from Chen et al. 2025 (doi:10.1186/s12874-025-02563-9), who found that only complementary log-log kept the type I error at
early horizons; they did not study an interval for the difference.

Data: horizon tau = 1, equal arms of n = 15, 25, 50, 100. Control arm exponential with 20%, 50% or 80% events by tau. Treated
arm: (a) same, (b) hazard ratio 0.6, (c) delayed effect: same hazard until 0.4, then hazard ratio 0.4 (non-proportional). Censoring: none before
tau, or exponential with 30% censored by tau. Followed to time 1.5, then censored. 72 scenarios, 10,000 repetitions, seeded.
A repetition is left out for every method, and counted, when an arm's last observed time is before tau (survRM2 stops) or an
arm has no usable event (the page refuses; survRM2 prints an interval that treats that arm as known exactly).

Truth: the exact RMST difference. Primary: coverage. MCSE of one coverage 0.0022.
Verdict rule: "beats survRM2" only if the mean over scenarios of |coverage - 0.95| is smaller by more than 2 MCSE AND
coverage is at least 0.94 in more scenarios. Otherwise "not better". Also reported: coverage by n, lowest coverage, median width ratio,
type I error in (a), power in (b) and (c), and survRM2's coverage in the left-out "no event" repetitions.
