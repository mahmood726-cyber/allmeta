# Hybrid method panel (`puniform::hybrid`)

The panel "Hybrid method: conventional studies with replications" on the p-curve page (`#alm-hybrid`) analyses
original (conventional) studies, published because they were significant, together with replications that were
published whatever they found (van Aert & van Assen 2018). It has its own data box (effect, standard error or variance
and `c` or `r` per study) and does not touch the p-curve or p-uniform* panels.

Files: `../puni-star.js` (engine `AlmPuniStar`: `fit(..., {conventional})` and `hybrid()`), `../hybrid-ui.js` (panel),
`hybrid-reference.R` (R script), `hybrid-reference-build.mjs` (makes `hybrid-reference.json` from the R output),
`hub/shared/tests/unit/p-curve-hybrid-r.test.mjs`, `hub/shared/tests/p-curve-hybrid.spec.mjs`.

## What is computed

Two analyses, as in puniform 0.2.8.

1. **Maximum likelihood** (`hybrid()` default). A conventional study contributes the normal density with variance
   `vi + tau2` truncated at its critical value `ycv = qnorm(1 - alpha/2) * sqrt(vi)` (above it when the study is
   significant); a replication contributes the plain normal density. The panel reports the maximum over the effect and
   `tau2 >= 0`, the Wald standard errors, interval and test from the matrix of second derivatives (the page
   differentiates exactly; R uses numerical differences), and the profile-likelihood interval and likelihood-ratio
   tests of `control = list(type = "profile")`.
2. **Hybrid, hybrid⁰, hybridᴿ** (`control = list(implementation = "two")`). The hybrid estimate is the effect at which
   the conditional probabilities `q_i` (conventional: `P(Y >= y_i | Y >= ycv_i)`; replication: `P(Y >= y_i)`) sum to
   `k/2`; the 95% limits are the effects at which the sum equals the 2.5% and 97.5% points of the sum of `k` uniforms
   (puniform's table, to `k = 100`, the normal approximation beyond). Hybrid⁰ is 0 when the average `q_i` at effect 0
   is above 0.5. Hybridᴿ uses the replications only unless the fixed-effect estimate of the conventional studies has
   two-sided p below `alpha/2`. The fixed-effect estimates of all studies and of the replications are shown beside
   them. The hybrid estimators need every conventional study to be significant; when one is not, they are withheld
   with the reason and the maximum-likelihood table is still shown.

## How it was checked against R

`hybrid-reference.R` runs 28 data sets (pairs of one original and one replication, including extreme ones, sets with
several of each, BCG mirrored, 12 simulated sets up to 60 studies), each as given with side "right" and mirrored with
side "left": 56 analyses, each by

1. `hybrid()` of puniform 0.2.8 as shipped (sourced from the CRAN source): default, `type = "profile"`, and
   `implementation = "two"`, and
2. an independent solution in R of the same likelihood (`nlminb` from several starts, Newton steps, standard errors
   from the jacobian of a written-out gradient, profile limits by `uniroot` at 1e-13 on brackets that grow) and of the
   estimating equations (`uniroot` at 1e-13), with the exact distribution of the sum of uniforms for the p-value.

Results (unit test):

- Maximum likelihood, 56 analyses: log-likelihood within 1e-13, estimates within 5e-8 (relative; the page's gradient
  at its estimate is the smaller one), test statistics and p-values within 1e-12, all 224 profile limits within 1e-12.
- Standard errors: within 1e-6 in the 20 analyses with `tau2 > 0`. In the 36 with `tau2 = 0` the R reference has to
  differentiate one-sidedly and is good to about three digits (largest difference 1.6e-3); the page's second
  derivatives are checked there against differences of its own exact gradient (1e-6).
- Hybrid estimators, 54 analyses (one set has a conventional study that is not significant): estimates, limits, sums of
  `q_i`, fixed-effect results within 1e-12; exact p-values within 1e-10 for `k <= 25`.
- `hybrid()` as shipped agrees with the page to its own stopping tolerances (estimates 2e-3, limits 1e-3) wherever the
  data are on a standardised scale.

## Where `hybrid()` 0.2.8 falls short (pinned in the unit test)

- `control = list(implementation = "two")` with `side = "left"` stops with "replacement has 0 rows, data has 1" for
  every data set (28 of 28). The R code offered by the page mirrors the effects instead.
- The upper profile limit of `tau2` is `NA` in 14 analyses (the search stops at `tau2 + 0.5`); the profile limits of the
  effect are `NA` in 6. The page gives all of them.
- Effects far from the standardised scale (an original with z = 17.5, effects in days or in thousandths): fixed search
  intervals and absolute tolerances give a wrong hybrid estimate (0.875 where the root is 1.508), an interval that
  includes 0 where the exact one does not, `NA` limits and no standard error.
- For more than two studies the p-value printed for the hybrid test is a normal approximation; it is more than 5% off
  the exact p-value in 11 analyses (seven studies: 0.0012 printed, 0.00047 exact). The page prints R's value and the
  exact one beside it.
- `implementation = "two"` runs without complaint when a conventional study is not significant, although its
  conditional probability is then not defined as in the method. The page withholds the three estimators.
- No standard error where the numerical Hessian fails (2 analyses) although the exact second derivatives give one.

## Reading the result

The method assumes that every conventional study was published only because it was significant in the stated
direction and that replications are free of selection. With few studies `tau2` is poorly determined: prefer the
profile-likelihood interval to the Wald interval. Hybrid, hybrid⁰ and hybridᴿ assume one common effect.

puniform is licensed GPL (>= 2); the engine is a new implementation checked against it, and the table of critical
values of the sum of uniforms was taken from its source.

## Correction, 24 December 2026: the sum of q without cancellation

For `pair.huge.original` (an original at z = 17.5 with a replication near zero) the stored root of the hybrid
equation was 1.3897. In double precision `sum(q)` is exactly k/2 from 1.27 to 1.86 for these data (q of the original
is about 1e-16 where q of the replication is 1 − 1e-16), and both `uniroot()` in the reference script and the page's
root finder stopped at the same point of that stretch. The equation has one root, 1.5083261119704: for two studies
q(original) = 1 − q(replication), and both sides are small numbers known to full relative accuracy. The page
(`hybrid()` in `puni-star.js`) and `solve.q()` in `hybrid-reference.R` now enter every q above 1/2 as its complement
and add the whole numbers apart. Re-solving all 27 stored equations (side right) this way in R 4.5.1 changes only
this one (every other stored estimate and limit is reproduced to 4e-15); its two stored values (right, left) were replaced. The package's own answer
for this pair, 0.875, is unchanged. Test: `hub/shared/tests/unit/p-curve-hybrid-cancellation.test.mjs`.
