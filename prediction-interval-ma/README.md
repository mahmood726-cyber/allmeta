# Prediction intervals (prediction-interval-ma)

Prediction and confidence intervals for random-effects meta-analysis, as the R package **pimeta** 1.1.4
(Nagashima, Noma, Furukawa; CRAN). Engine: `shared/pima.js` (`AlmPima`), a port of pimeta's R code
and compiled bootstrap sampler, with normalized PL/BC and tight REML calculations and explicit zero-variance likelihood comparisons for ML and profiles. Quantiles come from `shared/rate-glmm.js`.

- `pima` methods: `HTS` (Higgins-Thompson-Spiegelhalter 2009), `HK`, `SJ`, `KR`, `APX` (Partlett and Riley 2017,
  REML tau^2), `boot` (Nagashima et al. 2019: tau^2 drawn from its confidence distribution, exact Farebrother
  distribution of Q, 400-node monotone cubic table or exact inversion).
- `cima` confidence intervals: the same methods, plus `PL` (profile likelihood) and `BC` (Bartlett-corrected).
- The bootstrap reproduces R's random number stream (`set.seed` Mersenne-Twister, inversion `rnorm`, `rt` through
  `rgamma`): successful evaluations match the saved R bootstrap references for the same seed.
  Any failed Farebrother probability evaluation stops the bootstrap with an explicit error; no interval
  is returned from unreliable probabilities, including when the series does not converge.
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
| PL and BC limits (39 sets where the boundary correction does not change the fit; saved package uses early stopping) | 3.6e-5 |
| bootstrap limits (13 runs + 3 examples at B = 25000) | 2.7e-15 |
| bootstrap tau^2 draws | 8.2e-13 |
| Farebrother routine against CompQuadForm::farebrother | 1.6e-15 |
| R random numbers (set.seed, runif, rnorm, rt; 40 seed/df pairs) | 4.0e-15 |
| symmetric eigenvalues against `eigen()` | 3.0e-15 |

The remaining saved set (index 1, three studies) has a better zero-variance ML fit than pimeta's interior
fixed point. Its corrected PL/BC limits are checked against independent base-R likelihood optimization:
within 1e-6 in both default and tight modes. The raw package fixture is preserved.

## Faults and limits of pimeta found

1. REML, ML and profile tau^2 stop when the change is below 1e-5 (relative to 1 + tau^2): pimeta's REML differs from the
   true REML (metafor, threshold 1e-12) by up to 2.5e-5 in the 40 sets. PL and BC call `uniroot` with its default
   tolerance (1.2e-4) over those noisy values; absolute tolerances can collapse intervals for small-scale outcomes. The page now centers PL/BC inputs and divides effects and SEs by the largest SE before fitting, then restores the original units. Default variance and root tolerances are 1e-10 in normalized coordinates; "Iterate to convergence" uses 1e-13 for variance and 1e-12 for roots. REML retains the package default unless that option is selected. Tight REML also centers the effects and divides effects and SEs by the largest SE before applying its 1e-13 tolerance, then restores the variance units. Regression tests check tight REML and its intervals across measurement scales; the default REML mode retains the package's unit-dependent stopping rule.
   ML and fixed-mean profiles additionally compare the zero-variance likelihood in both modes: fixed-point
   convergence alone can miss a better boundary fit. PL/BC can therefore differ from pimeta. Neither the
   iteration nor the boundary comparison guarantees finding every interior likelihood mode.
2. Kenward-Roger prediction interval uses nu - 1 degrees of freedom, which is <= 0 with few studies or no
   heterogeneity (10 studies without heterogeneity: nu - 1 = -0.997): `qt` is NaN, so R returns no prediction limits
   (and Inf for tiny positive df). The page does the same and says why.
3. `pima` accepts a standard error of 0 (weight infinite); the page refuses it.
4. The CRAN data sets of pimeta (GPL-3) are not shipped here; the examples are simulated.

## Not covered

Parallel threads, user-supplied tau^2 draws (`rnd`), pimeta's effect-size converters (see the effect size converter
page) and its ggplot forest plot.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** HTS, Partlett-Riley and bootstrap prediction intervals (pimeta).

## Cite as

This page has no "Cite as" button. Cite pimeta (Nagashima, Noma and Furukawa 2019; Partlett and Riley 2017 for the HK, SJ, KR and APX intervals) for the methods and the allmeta repository for the page.

## Reproducibility

- CSV effects and interval limits use the displayed scale, including exp(effect) when selected; `effect_scale`
  identifies it. Tau-squared stays on the squared analysis scale, labelled by `tau2_scale`.
- JSON retains analysis-scale results and the display options; it has no `producedBy` field.
- The R script runs pimeta on the analysis-scale input. Its ML/profile fits can differ because the page compares
  the zero-variance boundary and normalizes PL/BC fits with tighter numerical tolerances.
- `prediction-interval-ma/validate/` holds the R scripts and references used to check the page against pimeta .
- The R-reference unit test is `hub/shared/tests/unit/pima-pimeta.test.mjs`.

<!-- ALM-AUTO-README-END -->
