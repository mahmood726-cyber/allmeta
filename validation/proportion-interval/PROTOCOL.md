# Interval for the share of true effects beyond a threshold: protocol

Written before the confirmatory run. A pilot (200 data sets per cell, other seeds) chose the method and suggested the rule.

**Question.** In a random-effects meta-analysis, what share of true effects lies above a clinically important threshold c,
and how well do the reported 95% intervals cover the true share?

**Method on the page** (`shared/proportion-beyond.js`). τ² is given its confidence distribution from the generalised Q
statistic, μ | τ² is normal, and the interval is the 2.5% and 97.5% points of Φ((μ − c)/τ). Computed without random numbers.

**Competitors.**
1. `MetaUtility::prop_stronger` 2.1.2 with its defaults (calibrated estimates, BCa bootstrap, R = 2000). This is the main one.
   It is run through a fast equivalent, `metautility.R`, which must return the same limits as the package with the same seed.
2. The same function's parametric (delta-method) interval with REML from metafor. It is defined only when τ̂² > 0; for
   estimates below 0.15 or above 0.85 the package refuses it and asks for a bootstrap, so those count as "no interval".
3. Not a ready-made function: the posterior interval from a Bayesian fit with a flat prior on τ, which an R user could code
   from `bayesmeta`. Reported for honesty; it does not enter the rule.
`meta::cidprop` gives the share but no interval.

**Data.** y_i ~ N(θ_i, v_i), v_i from 0.25 χ²₁ truncated to (0.009, 0.6), true mean 0.3.
- Primary, 18 cells of 1000 sets: normal θ; k = 10, 20, 40 (MetaUtility's authors advise at least 10 studies);
  τ² = 0.01, 0.05, 0.2; c = 0, 0.2.
- Secondary, 500 sets per cell: k = 5 (6 cells); τ² = 0 with k = 5, 10, 20, 40 (8 cells); non-normal θ with the same mean and
  variance, k = 10, 20, 40, τ² = 0.05, 0.2, c = 0, 0.2: a skewed one (shifted exponential) and a two-group one
  (θ = 0.3 ± τ, half each) (24 cells). The page's method assumes normal θ, MetaUtility's does not, so these can go against the page.

**Measures.** Coverage of the true share among sets with an interval; percent without an interval; mean width.
MetaUtility rounds its limits to two decimals, so its limits are given a tolerance of 0.005. In the two-group case the share is
50% whenever c lies between the groups and 100% when both lie above it.

**Rule for "better than R" (primary cells).** All three must hold against competitor 1:
1. the page's lowest coverage is at least 93%;
2. the mean shortfall below 95% is smaller, by more than 3 Monte Carlo standard errors;
3. the mean width is smaller, on the data sets where both give an interval.

If non-normal coverage falls below 90% in any cell, the page must say so beside the result.
