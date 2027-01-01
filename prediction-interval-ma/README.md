# Prediction intervals (prediction-interval-ma)

Prediction and confidence intervals for random-effects meta-analysis, as the R package **pimeta** 1.1.4
(Nagashima, Noma, Furukawa; CRAN). Engine: `shared/pima.js` (`AlmPima`), by default a line-by-line port of pimeta's R code
and of its compiled bootstrap sampler. Quantiles come from `shared/rate-glmm.js`, with log-space inversion
of the extreme Student-t tail in `shared/pima.js` to preserve finite KR limits beyond the squared-t overflow boundary.

- `pima` methods: `HTS` (Higgins-Thompson-Spiegelhalter 2009), `HK`, `SJ`, `KR`, `APX` (Partlett and Riley 2017,
  REML tau^2), `boot` (Nagashima et al. 2019: tau^2 drawn from its confidence distribution, exact Farebrother
  distribution of Q, 400-node monotone cubic table or exact inversion).
- `cima` confidence intervals: the same methods, plus `PL` (profile likelihood) and `BC` (Bartlett-corrected).
- The bootstrap reproduces R's random number stream (`set.seed` Mersenne-Twister, inversion `rnorm`, `rt` through
  `rgamma`): the same seed gives the same interval as `pimeta::pima(..., method = "boot", seed = s)`.
- Input: header row, columns `study`, `y`, and `se` or `v`; commas, semicolons or tabs, decimal commas allowed.
- Output: all methods side by side, forest plot, CSV, R script (pimeta calls) and JSON downloads.

## Checked against R

`validate/pimeta-reference.R` runs the real R files of pimeta 1.1.4 (CRAN source, `cran/pimeta`) in webR (R 4.5.1,
metafor 4.8-0, CompQuadForm) on 40 data sets (K = 3 to 40; no, some and large heterogeneity; equal and unequal SE;
tiny and huge scale; a large offset): HTS, HK, SJ, KR, APX at 95% and 90%, PL and BC. The compiled sampler of the
bootstrap (Rcpp) cannot run in webR, so `validate/bootport.R` is a line-by-line R port of `src/*.cpp` driven by R's own
random numbers, run for 13 data sets at B = 1500 plus the three built-in examples at B = 25000. The unit test
`hub/shared/tests/unit/pima-pimeta.test.mjs` and the browser spec `hub/shared/tests/prediction-interval-ma.spec.mjs`
compare with `validate/pimeta-reference.json`. Scaled differences abs(page - R)/max(1, abs(R)):

| quantity | worst difference |
|---|---|
| HTS, HK, SJ, KR, APX (limits, tau^2, variance, df, I^2; 40 sets x 2 levels) | 1.4e-13 |
| PL and BC limits (page is the converged root; pimeta's uniroot stops at about 1.2e-4; compared at 1e-4) | at most 1e-4 |
| bootstrap limits (13 runs + 3 examples at B = 25000) | 2.7e-15 |
| bootstrap tau^2 draws | 8.2e-13 |
| Farebrother routine against CompQuadForm::farebrother | 1.6e-15 |
| R random numbers (set.seed, runif, rnorm, rt; 40 seed/df pairs) | 4.0e-15 |
| symmetric eigenvalues against `eigen()` | 3.0e-15 |

## Faults and limits of pimeta found

1. REML, ML and profile tau^2 stop when the change is below 1e-5 (relative to 1 + tau^2): pimeta's REML differs from the
   true REML (metafor, threshold 1e-12) by up to 2.5e-5 in the 40 sets. PL and BC call `uniroot` with its default
   tolerance (1.2e-4) over those noisy values; limits differ from the converged root by up to 3.0e-5 (1.5e-4 of the interval width) in the 40 sets. The page
   matches pimeta by default for the REML and ML based intervals; PL and BC are solved in centred, unit-free coordinates
   (tolerance 1e-10, or 1e-13/1e-12 when ticked) so that the answer does not depend on the unit of the outcome, and therefore
   agree with pimeta only to about 1e-4. "Iterate to convergence" uses damped, nonnegative iterations from DL and sample-variance
   starting values, compares their converged likelihoods with the zero boundary, and uses a relative-change tolerance
   of 1e-13 (PL/BC root tolerance 1e-12). This also addresses premature zero estimates: for the synthetic input
   y = [0, 0, 3.2], se = [0.1, 0.1, 1], local metafor gives REML tau^2 = 2.319850958772251, while the default
   pimeta-compatible iteration returns zero. Differences can therefore be substantial. Stopping tolerances do not
   guarantee a global maximum or a fixed number of accurate digits.
2. Kenward-Roger prediction interval uses nu - 1 degrees of freedom, which is <= 0 with few studies or no
   heterogeneity (10 studies without heterogeneity: nu - 1 = -0.997): `qt` is NaN, so R returns no prediction limits
   (and Inf for tiny positive df). The page does the same and says why.
3. `pima` accepts a standard error of 0 (weight infinite); the page refuses it.
4. The CRAN data sets of pimeta (GPL-3) are not shipped here; the examples are simulated.

## Not covered

Parallel threads, user-supplied tau^2 draws (`rnd`), pimeta's effect-size converters (see the effect size converter
page) and its ggplot forest plot.

**Share of true effects beyond a threshold.** Enter a threshold to get the share of true effects above or below it, with an interval (`shared/proportion-beyond.js`). It assumes normal true effects and is unreliable when they are skewed or grouped; the page warns about this. Comparison with MetaUtility: `validation/proportion-interval/RESULTS.md`.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** HTS, Partlett-Riley and bootstrap prediction intervals (pimeta).

## Cite as

This page has no "Cite as" button. Cite pimeta (Nagashima, Noma and Furukawa 2019; Partlett and Riley 2017 for the HK, SJ, KR and APX intervals) for the methods and the Ahmadmeta repository for the page.

## Reproducibility

- CSV effects and interval limits use the displayed scale at full precision, with `effect_scale` metadata.
  Tau-squared remains on the squared analysis scale, identified by `tau2_scale`.
- JSON results and the R script's results use the analysis scale. JSON records the display options and has no `producedBy` field.
- `Download R script` calls pimeta on the entered data and records page results in comments; it notes when
  "Iterate to convergence" was enabled, since those page results differ from pimeta's stopping rules.
- `prediction-interval-ma/validate/` holds the R scripts and references used to check the page against pimeta .
- The R-reference unit test is `hub/shared/tests/unit/pima-pimeta.test.mjs`.

<!-- ALM-AUTO-README-END -->
