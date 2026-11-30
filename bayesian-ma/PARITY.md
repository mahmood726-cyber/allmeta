# Optional conditional tools

Open **Optional conditional tools** below the existing app. Set its independent
prior and fixed **tau** (not tau squared), then click **Run optional tools**.
It reads the study input above. Existing cards, exports, and density plot retain
their existing behavior; these additions do not change the main analysis.

The panel provides an exact flat effect prior, a selectable central interval
level, posterior SD, a quantile calculator, exponentiated median and interval,
a study-only normal 95% forest plot, and pooled and individual unit information
SDs. Exponentiation is meaningful for log effects; exp(posterior mean) is the
ratio median, not the posterior ratio mean. The study forest always uses the
input effect scale and has no pooled or shrinkage rows.

Sample sizes are optional, in study-row order, with one common information unit.
UISD assumes SE = unit SD / sqrt(n); fractional effective sample sizes are allowed.
Malformed or invalid inputs clear the optional result and name the offending
row/value. Manual edits invalidate its displayed results until the next run.

All pooled posterior calculations here are conditional on fixed heterogeneity.
Integrated posterior inference, heterogeneity posterior summaries, predictive
and shrinkage distributions, Bayes factors, and Bayesian meta-regression remain
outside this panel. This is not full bayesmeta feature parity.

## Offline verification

From this directory, run `node --test tests/*.test.cjs`. The committed synthetic
oracle fixtures are in `tests/fixtures/parity-oracle.json`; they are numerical
test inputs, not clinical findings. `tests/parity-oracle.R`, run from the
repository root with bayesmeta 3.5 and metafor 5.2-1, regenerates them.
`node tests/parity-differences.cjs` reports maximum relative differences.
The tolerance is 1e-6; no stochastic estimator is used.

The audit's scalar `mu.prior=NA` shorthand is refused by bayesmeta 3.5; the oracle
uses `mu.prior=c(NA, NA)`. Its `post.interval(mu.level)` computes marginal
intervals, so conditional interval checks use `cond.moment(tau)` plus `qnorm`.
`forestplot.escalc` supplies study intervals. `forestplot.bayesmeta` confirms
the exponential display transformation on study rows; it is not used to claim
agreement between this conditional pooled result and its integrated result.

The UI contract uses a lightweight DOM double, not a browser. Visual, keyboard,
and screenshot review must be performed separately. The default-output test
removes only the added loader from the current source and compares the existing
rendered cards and SVG, with a frozen source hash to detect accidental edits.
