# Several cutoffs per study (diagmeta): check against R

Panel "Several cutoffs per study (diagmeta)" on the diagnostic accuracy page. Engine `dta-sroc/cutoffs.js`
(`AlmCutoffs`), interface `dta-sroc/cutoffs-panel.js`. It covers `diagmeta::diagmeta()` (all eight models, logistic
and normal distribution, equal or unequal spread, log cutoff, the three weightings, λ, level, increment),
`diagmeta::diagstats()` and the curves of `plot.diagmeta()` (proportion negative by cutoff, summary ROC, weighted
Youden index with `ciYouden`). Not covered: `ipd2diag()` (turning individual values into the table), the density and
regression plots, confidence ellipses.

## How it was checked

`cutoffs-reference.R` (16 parts, about 25 minutes in three parallel runs) reads diagmeta 0.5-1 from its CRAN source
and runs it with lme4 2.0.1 and meta 8.3.0 in R 4.5.1. For each of 768 settings on 13 data sets (the package's
Schneider 2017 example with and without log cutoff, nine simulated sets, two copies of one set with the cutoff in
other units, one with a single cutoff) it stores:

- **shipped**: `diagmeta()` as it comes;
- **polish**: the minimum of lme4's own REML criterion (the function `lmer(devFunOnly = TRUE)` returns), found by
  `nlminb` from eleven starts, with the coefficients and their covariance there;
- **converged**: `diagmeta()` restarted at that minimum, so that all of diagmeta's own formulas are applied to the
  converged fit;
- **exact**: the maximiser of the weighted Youden index (grid, then `uniroot` on the derivative), its delta-method
  variance from numerical derivatives of that maximiser, and the area under the fitted ROC curve by `integrate()`,
  none of them using diagmeta's formulas;
- **stats**: `diagstats()` in five forms and `ciYouden()`.

`cutoffs-reference-build.mjs` writes `cutoffs-reference.json` and the panel's three example data sets (into
`cutoffs.js`, so the examples are the data R was run on).

## Results

| What | Cases | Largest difference |
|---|---|---|
| REML criterion at the page's fit against lme4's minimum | 764 fits (all that R could fit) | 1.7e-9; the page is never higher |
| Coefficients, in units of their standard error; their covariance | 764 | 6.9e-6; 1.5e-6 |
| AIC, BIC; residual SD; covariance of the study effects (relative to the residual variance) | 725 | 1.7e-9; 1.9e-7; 1e-5 |
| Everything diagmeta computes after the fit, from R's coefficients (distributions, R's optimal cutoff and interval, sensitivity and specificity there, six AUC values) | 726 | 1.1e-14 |
| Optimal cutoff against R's direct maximisation, in SDs of the marker | 707 | 6e-13 |
| Its variance against R's numerical derivative; against R's closed form (normal, unequal spread) | 707; 176 | 8.5e-6 (the numerical derivative); 1e-9 |
| Exact AUC against `integrate()` | 707 | 1.3e-14 |
| `diagstats()` (14 columns, 5 forms) and `ciYouden()` | 268 fits | 6e-14; 5e-13 |
| No finite optimal cutoff (λ = 0.9) | 19 | R prints NA, R's direct search finds none, the page says so |
| R stops (slope not positive, distributions in the wrong order, zero cells without increment, one cutoff) | 42 | the page refuses each with a reason, and refuses nothing R can do |

Tests: `hub/shared/tests/unit/dta-cutoffs-r.test.mjs` (13, about two minutes) and
`hub/shared/tests/dta-sroc-cutoffs.spec.mjs` (4 browser tests).

## Where the page differs from R, and why

1. **The mixed model is fitted to convergence.** diagmeta passes the model to `lmer` with default settings and one
   start. Of 662 fits in ordinary units, 248 end more than 1e-6 above the minimum of lme4's own criterion, 60 more
   than 0.01 and 8 more than 1 (largest 7.8); in 151 the criterion has more than one local minimum; lme4 itself
   warns of non-convergence in 69. The optimal cutoff then moves by more than 1% in 20 fits (largest: 29.6 as
   shipped against 24.9 at the minimum, AUC 0.82 against 0.90; simB, model DIDS, five studies). The package's own
   example (Schneider 2017, model CICS) is not affected: 28.1789 either way. The page rescales the cutoff
   internally, starts from 7 to 15 points, uses the exact gradient and Newton steps, and reports when it finds more
   than one local minimum.
2. **The unit of the cutoff.** Multiplying every cutoff by 1000 or 0.0001 gives the same model. The page returns
   it (1e-6). `lmer` at default settings does not: all 64 such fits carry a warning (scales, non-convergence) and
   the coefficients differ by up to 56% from the fit in the original unit.
   A constant added to every cutoff also leaves the model unchanged when every random slope has its random
   intercept (all models but CS, DS, CIDS). Cutoffs whose mean is more than 20 standard deviations from 0 are
   centred internally for those models; before that, simA + 100000 with model CICS ended at a REML criterion of
   132.97 instead of 125.58. None of the 13 reference data sets is centred, so their numbers are unchanged
   (`hub/shared/tests/unit/dtapkg-diagmeta-cutoff-offset.test.mjs`).
3. **Standard error of the optimal cutoff, normal distribution, equal spread.** diagmeta's closed form for this
   case does not equal the derivative of the optimal cutoff: in 176 of 180 fits it is more than 1% off, with the
   ratio of standard errors between 0.41 and 40 in ordinary units (median 1.22). Example: Schneider 2017, model
   CICS, normal, equal spread: R prints 22.26 (18.71 to 26.49), the interval from the derivative is 19.40 to 25.55.
   With unequal spread R's formula is right (the page agrees to 1e-9). The unit test checks the plainest case by
   hand: with λ = 0.5 the optimal cutoff is the midpoint of the two means.
4. **Optimal cutoff, logistic distribution.** diagmeta gives no confidence interval (NA). The page gives the
   delta-method interval, checked against R's numerical derivative. diagmeta finds the cutoff by a fixed-point
   iteration that stops when a step is below 1e-8 in the unit of the cutoff: fine in ordinary units (below 1e-6 SD),
   1.6e-5 SD off when cutoffs are of the order 0.003. The page maximises the index directly.
5. **AUC.** diagmeta's AUC is a trapezoidal rule on 999 points between the 1e-6 and 0.999999 quantiles, divided by
   the range covered; it is within 2.1e-4 of the exact area. The page shows both.
6. **`diagstats()` has its own `level` argument** (default 0.95) and does not take the level of the fit, so
   `diagmeta(level = 0.8)` followed by `diagstats(fit)` prints 95% intervals. The page uses the chosen level and the
   R code it writes passes `level` on.

7. **What the intervals are (kept as R, stated on the page).** The intervals of sensitivity, specificity and the
   curve are R's: standard error of the fitted mean line plus a within-study term, the number of studies divided by
   the summed weights of all study-cutoff rows (`diagmeta.R`, `var.nondiseased <- k / sum(w0.iv)`). They contain no
   between-study variance. The two numbers R prints beside the AUC are the areas under the pointwise bands. The
   increment is added to every count of every row. The panel says each of these under the results, gives the
   within-study term with the number of rows in place of the number of studies, the interval for a new study at the
   optimal cutoff, and a delta-method interval for the exact AUC (Schneider 2017, CICS: band areas 0.667 to 0.794,
   interval 0.711 to 0.756). Test: `hub/shared/tests/unit/dtapkg-diagmeta-interval-notes.test.mjs`.

diagmeta is GPL (>= 2); the page code is written from the published model and the documented behaviour, and the R
script only records numbers.
