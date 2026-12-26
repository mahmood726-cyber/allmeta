# Prediction interval for a new study at a moderator value: protocol

Written before the confirmatory run. Two pilots (150 and 300 data sets per cell, other seeds) chose the method and the rule.

**Question.** A meta-regression predicts the true effect of a new study at moderator value x₀. The usual interval puts one
estimate of τ² in and treats it as known. Does carrying the uncertainty in τ² bring coverage to 95% when studies are few?

**Method on the page** (`shared/metareg-prediction.js`). τ² has its confidence distribution from the residual Q statistic;
given τ² the new effect is normal; the interval is the middle 95% of the mixture, computed without random numbers.

**Competitors.** `metafor::predict` after `rma(yi, vi, mods = ~ x)` (REML):
- *knha*: `test = "knha"`, t with k − 2 degrees of freedom (the usual advice);
- *riley*: the same with `predtype = "riley"`, t with k − 3;
- *default*: normal quantiles.
Also the interval this page had before (Paule-Mandel τ², Knapp-Hartung factor of at least 1, t with k − 2).
`check.R` requires the formulas in `simulate.cjs` to equal metafor.

**Data.** v_i from 0.25 χ²₁ truncated to (0.009, 0.6); standard normal moderator; effect 0.3 + 0.3x.
- Primary, 24 cells of 2000 sets: normal effects; k = 5, 8, 12, 20; τ² = 0.02, 0.1, 0.4; x₀ = 0 and 1.5.
- Secondary, 1000 sets per cell: τ² = 0 (the same k and x₀, 8 cells); skewed (shifted exponential) and two-group (± τ)
  effects with k = 8, 20, τ² = 0.1, 0.4, x₀ = 0 (8 cells).

**Measures.** Per set, 20 new true effects are drawn. Coverage; mean width; interval score (width plus 40 times the mean
distance by which the interval misses; lower is better, and it charges for needless width).

**Rule for "better than R" (primary cells).**
1. the page's lowest cell coverage is at least 93%, allowing 2 Monte Carlo standard errors;
2. its mean shortfall below 95% is smaller than that of the best of the three metafor intervals by more than 3 standard errors;
3. its interval score is not materially worse: the geometric mean over cells of (page score / metafor score) is at most 1.02
   against knha and against riley.
The pilots suggest a clear gain in coverage and about equal scores, so the claim, if the rule is met, is about coverage. The
intervals are wider, most of all when τ² is close to 0.
