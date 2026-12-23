# Prediction model performance (prediction-model-ma)

Meta-analysis of the validation studies of one prediction model: the c-statistic
(discrimination) and the total observed:expected ratio (calibration-in-the-large as O:E). The page
implements the frequentist two-stage analysis of `metamisc::valmeta` (R), with its helper
functions `ccalc` and `oecalc` (Debray et al., BMJ 2017;356:i6460; Stat Methods Med Res
2019;28:2768-86).

- Engine: `shared/prediction-model.js` (`AlmPredictionModel`); between-study variance from
  `shared/ma-core.js`, normal and t quantiles from `shared/rate-glmm.js`.
- Input: one validation study per line with a header row. Columns (all optional except `study`):
  `cstat, cstat_se, cstat_lower, cstat_upper, cstat_level, sd_lp, oe, oe_se, oe_lower, oe_upper,
  oe_level, eo, eo_se, n, events, expected, po, po_se, pe`. The R argument names of metamisc are
  read too. An empty cell or `NA` means not reported.
- c-statistic: standard error from the reported SE, else the reported interval, else n and events
  by Newcombe's method 4 or the Hanley-McNeil formula; c from the SD of the linear predictor when
  no c is reported. Pooled on the logit scale (default) or untransformed.
- O:E ratio: twelve routes in metamisc's order of preference (O:E with SE, O:E with interval,
  O, E and n or the proportions that give them, E:O with SE, O and E, Po and Pe with SE of Po).
  Pooled on the log scale (default) or untransformed.
- Pooling as `metafor::rma`: REML, ML, DL, PM, EB, HE, HS, SJ or common effect; Hartung-Knapp
  (the valmeta default) or z; approximate prediction interval with t on k − 2 degrees of freedom.
- Output: summary with confidence and prediction interval, heterogeneity, forest plot, a table of
  study values that names where each estimate and standard error came from; CSV, R script
  (metamisc) and JSON downloads. Studies that cannot be pooled are listed with the reason.

## Checked against R

`validate/valmeta-reference.R` runs the code of metamisc 0.4.0 (CRAN source, sourced file by
file because the package is not built for webR) with metafor 4.8-0 in R 4.5.1 on 33 data sets:
EuroSCORE II and Framingham as shipped with metamisc (c-statistic and O:E), and 29 seeded test
sets that cover every route, mixed confidence levels, two and three studies, no heterogeneity,
high discrimination, no expected events, and tables that mix every reporting pattern. Results are
saved in `validate/valmeta-reference.json`.

- `hub/shared/tests/unit/prediction-model-valmeta.test.mjs`
  - 192 tables of study values (`ccalc`, `oecalc`; two scales, two confidence levels, both
    standard-error formulas): largest scaled difference 7e-15.
  - 1,452 pooled analyses through `valmeta` (nine estimators, Hartung-Knapp and z, two scales,
    two levels), R with a tight stopping rule passed to metafor: closed-form estimators 3e-15,
    iterative estimators 3e-11. For the two sets with an E:O column, which `valmeta` cannot
    take, the R script writes out the same steps with `oecalc` and `rma`.
  - 248 analyses with metafor's default stopping rule: R's REML, ML, Paule-Mandel and empirical
    Bayes estimates stop up to 1e-3 away from the page (largest for Paule-Mandel on the
    untransformed c scale, where τ² is 1.7% off).
  - The corrected logit-scale analysis for c-statistics derived from the SD of the linear
    predictor (see below): 8 study tables and 36 pooled analyses against R code that applies the
    formula to c.
  - Scaled difference: `abs(page - R) / max(1, abs(R))`.
- `hub/shared/tests/prediction-model-ma.spec.mjs`: the same numbers in the browser, both
  measures, refusals with the line named, decimal commas and NA, unused studies listed, stale
  results, downloads, phone width.
- `hub/shared/tests/prediction-model-ma-a11y.spec.mjs`: axe-core WCAG 2.1 AA scan.

## Differences from metamisc 0.4.0

1. **c from the SD of the linear predictor, logit scale.** `restore.c.var.hanley2()` passes
   logit(c) to the Hanley-McNeil/Newcombe variance formula, which needs c. The standard errors
   are then wrong (for example 1.19 where the formula with c gives 0.249) or missing (the
   formula turns negative; 2 of 9 studies in the test set, which the package then drops without
   a message). The page uses c and shows a note naming the studies. On the untransformed scale
   the package is right and the page agrees with it.
2. The package derives c from the SD of the linear predictor with `integrate()` at its default
   tolerance (error 2e-10); the page integrates to 1e-15.
3. Studies without an estimate or a standard error are left out by `rma` with a warning; the
   page lists them with the reason. Duplicate study labels are refused (R renames them).
4. For a common-effect analysis valmeta reports no prediction interval; neither does the page.
   With two studies R returns NaN for the prediction interval; the page says it is not available.

## Not covered

The Bayesian models of valmeta (JAGS); its one-stage Poisson model for O:E (`model.oe =
"poisson/log"`; the Poisson-normal model itself is on the rate GLMM page with events = O and
person-time = E); calibration slope; calibration-in-the-large as an input (listed as an argument
of `oecalc` but not implemented in metamisc 0.4.0); `metapred`, `fat` and the other functions
of the package.

metamisc is licensed GPL-3. The engine is written from the published formulas; the reference
file holds numbers produced by the package and the two data sets shipped with it.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** c-statistic and total O:E ratio across validation studies (metamisc valmeta).

## Reproducibility

- The R script and the saved R results this page is checked against are in `validate/`; the tests that compare the page with them are listed above.
- **Download R script** writes a metamisc `valmeta` call (or `oecalc` with `rma` when an E:O column is used) for the entered data and options, with a tight stopping rule for metafor. For c-statistics derived from the SD of the linear predictor on the logit scale the R output differs from the page (difference 1 above); the script says so. CSV and JSON contain the page results.
- This section was edited by hand: the page has no "Cite as" or "Verify in R" button.

<!-- ALM-AUTO-README-END -->
