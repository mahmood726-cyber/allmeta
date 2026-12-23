# Influence of single studies (multilevel case diagnostics): check against R

The panel `#alm-mldiag` on the multilevel page (`che-engine.js` `diagnostics()`, `diag-panel.js`) leaves each study
out in turn with all its effect sizes, fits the model again (variances included) and reports

| Quantity | Definition | R |
| --- | --- | --- |
| Estimate without the study, with its interval | refit | `rma.mv(..., subset = study != i)` |
| Cook's distance | (estimate − estimate without)² / variance of the estimate | `cooks.distance(res, cluster = study)` |
| DFBETAS | (estimate − estimate without) / SE from all data at the variances found without the study | `dfbetas(res, cluster = study)` |
| Outlier test X² (df = effect sizes of the study) | deleted residuals of the study against their covariance | `rstudent(res, cluster = study)$cluster` |
| Internal X² (in the CSV) | residuals of the study from the full fit | `rstandard(res, cluster = study)$cluster` |
| Share of the weight | hat values summed over the study | `hatvalues(res)` |

The model is the three-level model of the page (assumed correlation 0) or the correlated and hierarchical effects
working model of the panel above (correlation above 0), by REML or ML.

## What is compared

`diag-reference.R` (R 4.5.1, metafor 4.8-0) runs 26 data sets (six from metadat, six rescaled or cut-down versions,
fourteen simulated) in five settings each: 130 fits, 2,275 leave-one-study-out cases. For each it stores what the
shipped metafor functions return with default settings, and the same quantities computed from their definitions with
full matrices in base R, where every fit (all data and each fit without a study) is maximised with the analytic
gradient to a score of about 1e-12. `diag-reference-build.mjs` writes `diag-reference.json`.
`hub/shared/tests/unit/multilevel-study-influence-r.test.mjs` compares the page with all of it;
`hub/shared/tests/multilevel-ma-study-influence.spec.mjs` checks what a user sees.

## Result

| Comparison | Cases | Largest difference |
| --- | --- | --- |
| Estimate without the study, page vs exact R | 2,234 | 5.5e-14 |
| Cook's distance, DFBETAS, outlier X², page vs exact R | 2,234 | 3.2e-12 |
| Weight share and internal X², page vs exact R | 2,250 | 1.7e-13 |
| Page vs shipped metafor, fits with no variance at 0 (82 fits) | 1,494 | 4.7e-4 (Cook's distance, relative) |

The last row is the distance at which `rma.mv` stops with its default optimiser in each refit. Twenty-five cases with a
badly conditioned covariance matrix (dat.berkey1998) are compared separately at 1e-5.

## Where R goes wrong and the page does not

- **A variance of the full model estimated at 0.** `cooks.distance`, `dfbetas` and `rstudent` start every refit at
  the full-data estimates (`control$sigma2.init`). A start at 0 does not move, so the variance stays 0 even where the
  fit without the study has a positive maximum. Example, dat.knapp2017 with correlation 0.6: without study 2 a fresh
  `rma.mv` gives a between-study variance of 0.0054 (log-likelihood −30.3619); the refit inside `cooks.distance` keeps
  5.6e-9 (−30.3725) and reports Cook's distance 0.0048 where the value is 0.0212. In the reference 28 fits have a
  variance at 0; metafor's Cook's distance is wrong in 35 leave-one-out cases of 8 of them (by a factor of up to 305),
  with DFBETAS of the wrong sign in 2. The page fits every model from several starts and agrees with the exact values
  in all 570 such cases.
- **Data in small units.** `rstandard` tests positive definiteness against an absolute tolerance on the squared
  matrix, so with sampling variances near 1e-8 the study-level X² is missing: 101 of 170 cases with dat.assink2016
  divided by 1,000 or 10,000. The page gives the same diagnostics in any units.
- **Studies that cannot be left out.** With two studies, leaving one out leaves one study, from which no
  between-study variance can be estimated; R still prints Cook's distances and DFBETAS (10 cases). The page says the
  model cannot be fitted without that study.
- **One effect size per study after deletion.** The two variances then enter only through their sum. The estimate
  and Cook's distance do not depend on the split (the page gives them, and they equal metafor's to 8.5e-7 in the 6
  such cases); DFBETAS and the outlier test do depend on it, so R's values there are an accident of where its
  optimiser stops, and the page does not give them.

## Flags

Cook's distance above 0.455 (the median of chi-square with 1 df; metafor's rule for `rma.uni` influence), DFBETAS
beyond ±1, or an outlier test with p below 0.05 divided by the number of studies tested (a study left out of the outlier test, because without it every study has one effect size, is not counted). That limit is a convention of this page, not a rule of metafor (`influence()` has no such rule). These are conventions for where to
look, not tests of whether a study is wrong.

## Not covered

Diagnostics for single effect sizes (cluster = effect size), models with moderators, and plots.

## Re-running

```
Rscript multilevel-ma/validate/diag-reference.R > out.txt
node multilevel-ma/validate/diag-reference-build.mjs out.txt
node --test hub/shared/tests/unit/multilevel-study-influence-r.test.mjs
```

About 50 minutes in webR; `ALMDIAG_PART=i/26` runs one data set at a time.
