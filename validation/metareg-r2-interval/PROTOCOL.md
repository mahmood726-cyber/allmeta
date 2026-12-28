# Interval for the share of heterogeneity a moderator explains (R²): protocol

Written before the confirmatory run. A pilot (100 to 300 data sets per cell, other seeds) chose the method and the rule.

**Question.** metafor prints R² for a meta-regression without an interval. How good is an interval that needs no resampling,
compared with the bootstrap that metafor's site recommends (metafor-project.org, "Confidence Intervals for R² in
Meta-Regression Models")?

**Target.** R² = β²s²/(β²s² + τ²), s² the sample variance of the moderator, one moderator. In the simulation the moderator is
rescaled to variance 1 in every data set, so the share among these studies and the share in the population are the same number.

**Method on the page** (`shared/r2-interval.js`). τ² has its confidence distribution from the residual Q statistic; given τ²,
β̂²/V is noncentral χ²₁, which gives β² a confidence distribution with mass at 0. The two are combined exactly.

**Competitors** (the recipe on that page, REML, resampling studies; 1000 resamples here, 10 000 there):
percentile interval and BCa interval (`boot::boot.ci`). `bootstrap.cjs` is a fast copy; `check.R` feeds it the resamples that
`boot::boot` drew and requires the same intervals as metafor + boot.

**Data.** v_i from 0.25 χ²₁ truncated to (0.009, 0.6), intercept 0.3, total between-study variance T = β² + τ².
- Primary, 24 cells of 600 sets: normal moderator, normal effects; k = 10, 20, 40; T = 0.05, 0.2; R² = 0, 0.3, 0.6, 0.9.
- Secondary, 300 sets per cell, k = 20, T = 0.2, R² = 0, 0.3, 0.6, 0.9: a two-group (half and half) moderator; skewed
  (shifted exponential) leftover effects.

**Measures.** Coverage of the true R² among sets with an interval, percent without an interval, mean width.

**Rule for "better than R" (primary cells).**
1. the page's lowest coverage is at least 92.5% (95% less about 2.8 Monte Carlo standard errors);
2. the page's mean shortfall below 95% is at most 0.5 points larger than that of the percentile interval;
3. the page's mean width is at least 10% smaller than that of the percentile interval, and smaller than that of BCa on the
   sets where BCa exists.

**Addition, written after the run above and before any comparison with this competitor.** `orchaRd::r2_ml(model, boot = n)`
(CRAN) also gives an interval for this R² when the one-moderator model is fitted with `rma.mv` and a study-level random effect:
simulate from the fitted model, refit, take the 2.5% and 97.5% quantiles of var(fitted) / (var(fitted) + τ²). `parametric.cjs`
repeats that calculation (500 resamples) on the same data sets; `check-parametric.R` compares it with metafor. The package itself is
not run. Its interval cannot contain R² = 0 exactly, so results are given with and without the cells where the true R² is 0.
Rule: the page is better than this competitor if, over the 18 primary cells with R² above 0, its lowest coverage is at least 92.5%
and its mean shortfall is smaller; width is reported and, if the page is wider, that is said.
