# p-uniform* panel (`puniform::puni_star`, maximum likelihood)

The panel "p-uniform*" on the p-curve page (`#alm-pstar`) estimates the average effect and the between-study variance
from all studies, significant or not, when significant results were more likely to be published (van Aert & van Assen).
It has its own data box (effect and standard error or variance per study) and does not touch the p-curve analysis.

Files: `../puni-star.js` (engine, `AlmPuniStar`), `../puni-star-ui.js` (panel), `puni-star-reference.R` (R script),
`puni-star-reference-build.mjs` (makes `puni-star-reference.json` from the R output),
`hub/shared/tests/unit/p-curve-puni-star-r.test.mjs`, `hub/shared/tests/p-curve-puni-star.spec.mjs`.

## What is computed

With side "right" (effects are mirrored first for "left"), critical value `ycv = qnorm(1 - alpha/2) * sqrt(vi)` and
total variance `vi + tau2`, a significant study (`yi > ycv`) contributes the normal density truncated to values above
`ycv`, and any other study the density truncated to values up to `ycv`. The panel reports the maximum of that
likelihood over the effect and `tau2 >= 0`, profile-likelihood intervals at the chosen level, the likelihood-ratio test
of effect = 0 (chi-square, 1 df) and of `tau2 = 0` (half the chi-square p-value), as `puni_star(method = "ML")`.

## How it was checked against R

`puni-star-reference.R` runs 39 data sets (12 from metafor, the `?puni_star` example, edge cases, 16 simulated sets up
to 300 studies) with side right and left and alpha 0.05 and 0.10: 156 analyses, each by

1. `puni_star()` of puniform 0.2.8 as shipped (sourced from the CRAN source), and
2. an independent maximisation of the same log-likelihood in R (`nlminb` from 8 starts, Newton steps on Richardson
   derivatives, profile limits by `uniroot` at tolerance 1e-13 on brackets that grow), with limits at 95% and 80%.

Results (unit test): the page equals the independent maximisation in all 154 analyses that have a maximum:
log-likelihood within 2e-13, estimates within 5e-8 (relative), both test statistics within 2e-12, all 1,196 finite
limits within 1e-10 (relative), and the same 36 limits are unbounded. On standardised scales (143 analyses)
`puni_star` agrees with the page to its own stopping tolerance (estimates within 1e-4, limits within 5e-4).

## Where `puni_star` 0.2.8 is weak, and what the page does

- **Fixed search ranges.** `puni_star` looks for the effect in (-2, 2), for tau in (0, 2), and for the limits within 3 of
  the estimate (tau: 1 above). For effects on another scale the results are wrong without a warning: for
  `dat.normand1999` (mean difference in days) the likelihood-ratio statistic of no effect is 177.0, the exact value is
  1.71. Of the 46 limits it returns as `NA`, 29 are finite. The page's searches grow with the data.
- **Unit dependence of the optimiser.** With the BCG data divided by 1,000, L-BFGS-B does not move from its start: the
  same estimate is returned for all four analyses, up to 1.09 log-likelihood units below the maximum (it warns
  "Convergence code is non-zero"). The page gives the same answer in any unit.
- **Every study significant (or none).** The likelihood then has a ridge: effect to minus infinity with tau2 growing in
  proportion, where it tends to `k log(k / sum(yi - ycv)) - k`. If the maximum is less than half the chi-square
  critical value above that, the confidence set has no lower limit for the effect and no upper limit for tau2; the
  page says so. `puni_star` prints a finite upper limit for tau2 in 5 such analyses (an artefact of its (-2, 2) range).
- **No maximum.** When the likelihood keeps rising along that ridge there is no estimate. `puni_star` returns where
  its optimiser stops (effect -8,393, tau2 2,826, convergence code 0, no warning, in the test set `no.maximum`); the
  page refuses with the reason.
- **Tolerance.** `optimize()` and `uniroot()` run at R's default tolerance (about 1e-4), and intervals are always 95%.
  The page offers any level.

Not on the page: the estimators `method = "P"` and `"LNP"`. The hybrid method for replications (`hybrid()`) has its own
panel; see `README-hybrid.md`.

## Re-running

The page-local stationarity regression checks the 16 simulated reference sets on
both sides and at both significance levels. It always checks the effect score;
at `tau2 = 0` it requires the variance score to be nonpositive within tolerance,
and in the interior it checks its absolute value. Scores are scaled by the
standard-error unit (effect) and its square (variance), with tolerance `5e-6`.
Negative controls ensure that a nonstationary boundary fit cannot silently pass.
This supersedes the boundary score check in the older shared R comparison test.

    node --test p-curve/tests/puni-star-stationarity.test.cjs

    PUNIFORM_SRC=/path/to/puniform/R Rscript puni-star-reference.R > out.txt   # or with puniform installed
    node puni-star-reference-build.mjs out.txt
    node --test hub/shared/tests/unit/p-curve-puni-star-r.test.mjs

`ALMPS_ONLY=set1,set2` limits the run to some data sets (the builder accepts several output files).
