# Weights of your own choosing (IVhet, sample size, quality): check against R

Panel `#alm-userw` on the multiplicative-ma page. Engine `../user-weights.js` (`AlmUserWeights`), panel `../user-weights-ui.js`.

## What is computed

For non-negative weights a_i the estimate is Σa_i y_i / Σa_i. Its variance is Σa_i²(v_i + τ²) / (Σa_i)², the variance this
weighted mean has under the random-effects model. This is `metafor::rma(yi, vi, weights = a, method = , test = )`.

| Choice on the page | R |
|---|---|
| Inverse variance (IVhet) with DL and z | `rma(yi, vi, weights = 1/vi, method = "DL")`: the inverse variance heterogeneity model of Doi, Barendregt, Khan, Thalib and Williams (2015) |
| Sample size | `weights = ni` |
| Equal weights | `weights = 1` |
| The weight column | `weights = a` |
| τ² estimator DL, REML, ML, PM, EB, HE, HS, SJ, GENQ, FE | `method = ` (GENQ uses the chosen weights; the others do not look at them) |
| Interval z, t, Knapp-Hartung, Knapp-Hartung floored | `test = "z"`, `"t"`, `"knha"`, `"adhoc"` |
| Prediction interval | `predict()` |
| Weight of each study | `weights()` |
| Sandwich SE row | `robust(res, cluster = seq_len(nrow(dat)))` (one cluster per row) |

## The check

`user-weights-reference.R` (metafor 4.8-0, R 4.5.1) runs 24 data sets (14 from metadat, 10 constructed with seed 20261216:
effects on the 1e-4 and 1e4 scale, weights of 0, one study with nearly all the weight, 2 and 3 studies, no heterogeneity,
identical effects) with every weighting, estimator and interval, and three confidence levels for DL.
`user-weights-reference-build.mjs` turns its output into `user-weights-reference.json` and writes the three examples of the panel
into the engine. R was run with `control = list(tol = 1e-13, threshold = 1e-12, maxiter = 10000)`.

| Quantity | Calls | Largest relative difference |
|---|---|---|
| Fits with DL, HE, HS, GENQ, FE: estimate, SE, statistic, p, interval, prediction interval, Knapp-Hartung factor, τ², I², H², Q | 2,232 | 6e-11 (one set, see below); 8e-14 otherwise |
| Fits with REML, ML, PM, EB, SJ | 1,860 | 2e-10, except on the 1e-4 scale (see below) |
| `weights()` | 93 | 5e-15 |
| `robust()` SE, t, p, interval | 89 | 3e-10 |
| Fixed τ² | 186 | 4e-14 |

R gave no error in the 4,092 fits. The unit test is `hub/shared/tests/unit/user-weights-r.test.mjs` (13 tests), the browser test
`hub/shared/tests/multiplicative-ma-user-weights.spec.mjs` (10 tests).

## Where the page and R differ

1. **Effects on a small scale.** With the effects of the BCG trials multiplied by 1e-4, metafor's ML, REML and PM estimates of τ²
   are 4e-6, 2e-7 and 7e-7 (relative) away from the rescaled estimates of the original data, even with the tight control
   settings, because its iterations stop on an absolute step (the unit test allows 5e-6 for τ² there). SE, interval and p-value move with it
   (p by up to 3e-5 relative; the unit test allows 1e-4). Everywhere else the differences are the ones in the table above.
   The page gives the same answer on every scale (checked to 1e-11).
2. **One study with nearly all the weight** (weights 1e6 and 1). The generalised Q estimate from metafor's matrix formula is
   6e-11 away from the exact value (rational arithmetic, in the unit test); the page is within 1e-13 of it.
3. **All effects identical.** `robust()` returns NA for SE, t and p. The page shows SE 0 and no test.

## Things to know (same in R and on the page)

- The Knapp-Hartung factor is taken from the usual random-effects fit (weights 1 / (v + τ²)), also when other weights give
  the estimate. The page says so under the table.
- A study with weight 0 does not move the estimate but still counts in τ², Q and the degrees of freedom.
- metafor's prediction interval uses the normal quantile with `test = "z"`. The page shows that value and, beside it, the
  interval with t on k − 1 degrees of freedom, which is the repo standard.

## Not covered

- The quality-effects model of Doi and Thalib (2008; Doi et al. 2015). No R package computes it, and its weight
  redistribution rule could not be checked against a second implementation here. A quality score can be used directly as the
  weight; the panel says that this is a different, simpler analysis.
- Moderators with user weights (`rma(..., mods = , weights = )`).
- GENQM (median-unbiased generalised Q).

## IVhet variance (checked against the source)

The page's variance for any weights a_i is sum(a_i² (v_i + τ²)) / (sum a_i)². For IVhet (a_i = 1/v_i, DerSimonian-Laird τ²) this is
the variance Doi et al. (Contemp Clin Trials 2015) publish for the IVhet estimator: the weights stay the fixed-effect weights and
the heterogeneity enters the variance of the weighted mean through v_i + τ², so it is *not* sum(a_i² v_i) / (sum a_i)² (which the page
shows as the "naive" SE). It is also what metafor's `rma(yi, vi, weights = 1/vi, method = "DL")` reports, and the reference
comparison above agrees to 8e-14. Nothing was changed for the Codex remark.
