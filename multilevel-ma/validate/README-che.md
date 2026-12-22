# Correlated and hierarchical effects panel: check against R

The panel `#alm-che` on the multilevel page (`che-engine.js`, `che-panel.js`) fits the working model of
Pustejovsky and Tipton (2022) and reports cluster-robust (CR2) inference. In R the same analysis is

```r
V   <- metafor::vcalc(vi, cluster = study, obs = esid, data = dat, rho = 0.6)
res <- metafor::rma.mv(yi, V, random = ~ 1 | study/esid, data = dat)        # CHE; ~ 1 | study is CE
clubSandwich::coef_test(res, vcov = "CR2", cluster = dat$study)              # Satterthwaite df
clubSandwich::conf_int(res, vcov = "CR2", cluster = dat$study)
metafor::robust(res, cluster = study)                                        # metafor's own sandwich, df = studies - 1
```

## What is compared

`che-reference.R` (R 4.5.1, metafor 4.8-0, clubSandwich 0.7.1, numDeriv) runs 27 data sets (seven from metadat,
six rescaled or cut-down versions of them, fourteen simulated) at assumed correlations 0, 0.3, 0.6, 0.8 and 0.95, with
the CHE and CE models and REML and ML: 524 fits. For each fit it stores

1. what the shipped functions return with default settings, and
2. an independent exact answer: the log-likelihood written with full matrices in base R and maximised with its
   analytic gradient to a score of about 1e-12; the CR2 standard error and Satterthwaite degrees of freedom from the
   general full-matrix formulas; and clubSandwich run on `rma.mv` with the variances fixed at the exact values.

`che-reference-build.mjs` turns the R output into `che-reference.json`.
`hub/shared/tests/unit/multilevel-che-r.test.mjs` compares the page engine with all of it, and
`hub/shared/tests/multilevel-ma-che.spec.mjs` checks the numbers a user sees in the browser.

## Result

| Comparison | Fits | Largest difference |
| --- | --- | --- |
| Log-likelihood, page vs exact R maximum | 520 | 1.4e-10 |
| Variances, page vs exact R maximum (in units of the mean sampling variance) | 520 | 2.6e-11 |
| CR2 standard error and Satterthwaite df, page vs full-matrix formulas in R (relative) | 520 | 7.2e-13 |
| CR2 standard error, df, p and limits, page vs clubSandwich on the exact variances | 480 | 2.8e-12 |
| Page vs shipped metafor + clubSandwich with default settings (ordinary data; relative) | 484 | 3.7e-5 |

The last row is the distance at which `rma.mv` stops with its default optimiser; in this reference corpus the page never has a lower
log-likelihood than R (largest gain 2.9e-7).

Four fits (dat.berkey1998 at correlation 0.95) are compared separately. The covariance matrix is close to singular
there (log-likelihood near -1556), so the log-likelihood itself is only computable to about 2e-9 by any program; page
and R agree to that (variance to 1.4e-4 relative, CR2 standard error to 1.9e-9).

## Where R goes wrong and the page does not

The same data in smaller units must give the same answer on the new scale. With dat.assink2016 divided by 1,000 and
by 10,000 (40 fits) the page does exactly that (estimates scale to 1e-9, df and p unchanged). R does not:

- **clubSandwich 0.7.1** drops eigenvalues below the absolute value 1e-12 when it takes the inverse square root of
  the adjustment matrices. Those eigenvalues are of the order of the squared variances, so the cut-off bites when the
  sampling variances are around 1e-6 or smaller (standard errors near 0.001). Divided by 1,000: the CR2 standard
  error is too small in all 20 fits (down to 63% of the true value) and the degrees of freedom fall to 2.6 to 10
  where the true values are 13.6 to 15.8. Divided by 10,000: the standard error is exactly 0 in all 20 fits. No
  warning is given. The page uses a cut-off relative to the largest eigenvalue.
- **metafor 4.8-0 `rma.mv`** with default settings stops short of the maximum in 7 of these 40 fits (by 0.9 to 101
  log-likelihood units): in two it leaves the between-study variance at 0.001, about 450,000 times too large, and in five
  it reports 0 (or 1e-13) for a between-study variance whose maximum is not 0.

For ordinary-scale data in this reference corpus, both packages agree with the page within the reported tolerances.

## What the page adds

- A table of the result over assumed correlations 0, 0.2, 0.4, 0.6, 0.8 and 0.9 (plus the chosen one), because
  the correlation is a guess.
- A note when the Satterthwaite degrees of freedom are below 4, when a variance is on its boundary, and when the
  search finds more than one local maximum (the highest found is reported). Multiple starts do not guarantee a global maximum.
- CHE is refused when every study has one effect size (the two variances cannot be separated); CE then equals the
  ordinary random-effects model.

## Unequal-precision regression

An additional synthetic regression from PR #1129 uses highly unequal sampling variances with CE, ML and correlation 0.
The original grid missed an interior maximum and falsely flagged an imprecise study. The grid now extends down to
the smallest sampling-variance scale for both the full fit and deletion refits. Independent base-R 4.6.0 profile
likelihood optimisation gives between-study variance 0.0387338234, pooled estimate 0.5507005807 and log-likelihood
-11.0557483960; study 4 has Cook's distance 0.00000437416 and DFBETAS +0.00209217, with neither flag.
`multilevel-che-precision-range.test.mjs` records the input, reference calculation and checks, including rescaled units;
the influence browser spec checks the displayed diagnostics. This regression does not establish global optimality for arbitrary inputs.

## Not covered

Moderators (meta-regression with CR2), correlations that differ between studies or outcome pairs, the
subgroup-correlated-effects (SCE) model, and CR0/CR3 sandwiches.

## Re-running

```
Rscript multilevel-ma/validate/che-reference.R > out.txt      # CLUBSANDWICH_SRC=<R dir of the source> when not installed
node multilevel-ma/validate/che-reference-build.mjs out.txt
node --test hub/shared/tests/unit/multilevel-che-r.test.mjs
```

The run takes about 25 minutes in webR; `ALMCHE_PART=i/27` runs one data set at a time.

## References

- Pustejovsky JE, Tipton E. Meta-analysis with robust variance estimation: expanding the range of working models.
  Prevention Science 2022;23:425-438.
- Pustejovsky JE, Tipton E. Small-sample methods for cluster-robust variance estimation and hypothesis testing in
  fixed effects models. Journal of Business and Economic Statistics 2018;36:672-683.
- Tipton E. Small sample adjustments for robust variance estimation with meta-regression. Psychological Methods
  2015;20:375-393.
