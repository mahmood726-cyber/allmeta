# Plan, written before the full run

Question: does a 95% interval for the trial-level R2 (squared correlation of the TRUE effects) contain the truth 95% of
the time when there are few trials?

Methods
- Calibrated (this page): restricted likelihood-ratio test of each correlation, compared with its own simulated
  distribution instead of chi-square(1). Coverage run: B = 99 simulated datasets per test.
- Profile: chi-square(1) cut-off, 3.841. This is `metafor::confint(rma.mv(...), rho = 1)` and the page's present interval.
- Surrogate: `Surrogate::TrialLevelMA`, weights = events, the interval it prints for R2 (Wald, sd = sqrt(4 R2 (1-R2)^2 / (k-3))).

Data: bivariate normal true effects, SD 0.22 and 0.15 with true R2 0, 0.3, 0.6, 0.9; k = 5, 8, 12, 20;
median events 350 or 120; 32 scenarios, 1,000 repetitions each, seeded. All methods see the same data and the true standard
errors and within-trial correlation (0.5).

Primary: coverage. For Calibrated and Profile a hit is "the true correlation is accepted" (the R2 interval then contains the
true R2, so this can only understate their R2 coverage). For Surrogate a hit is "the printed R2 interval contains the true R2".
Verdict rule, for each comparator: "beats" only if Calibrated has coverage >= 0.93 in more scenarios AND the mean over
scenarios of |coverage - 0.95| is smaller by more than 2 MCSE; "not better" otherwise. The lowest coverage of each method is
reported. MCSE of one coverage of 0.95 is 0.007.
Secondary: median R2-interval width for k = 8 and 20, R2 0.3 and 0.9, 350 events, 100 repetitions, B = 99, correlation grid of
step 0.05. A wider interval is the price of coverage and is reported as such.
