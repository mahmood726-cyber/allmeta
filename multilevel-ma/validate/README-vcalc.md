# Covariance matrix from the structure of the estimates: check against R

The panel `#alm-vcalc` on the multilevel page (`vcalc.js`, `vcalc-panel.js`) builds the covariance matrix of the
sampling errors of dependent estimates from how they are related, and fits the multilevel model with it
(`che-engine.js`, which now also accepts a full matrix).

| Part | What it is | R |
| --- | --- | --- |
| Covariance matrix | correlation from shared groups (`grp1`, `grp2`, sizes `w1`, `w2`), time (`time1`, `time2`, `phi`), outcomes (`type`) and repeated estimates (`obs`), single correlations or tables; independent `subgroup`s | `metafor::vcalc()` |
| Alternative rule | constant correlation, autoregressive correlation or both, mean variance per study, subgroups | `clubSandwich::impute_covariance_matrix()` |
| Validity check | smallest eigenvalue of every study's correlation matrix | `vcalc(checkpd = TRUE)` |
| Repair | nearest valid correlation matrix | `vcalc(nearpd = TRUE)`, i.e. `Matrix::nearPD(corr = TRUE)` |
| Model | study and effect-size variances (or study only), REML or ML, model-based and CR2 standard errors | `rma.mv(yi, V, random = ~ 1 | study/esid)`, `clubSandwich::coef_test(vcov = "CR2")` |

Not covered: `rvars` (correlation matrices stored in columns of the data) and sparse output.

## What is compared

`vcalc-reference.R` (R 4.5.1, metafor 4.8-0, Matrix 1.7-5, clubSandwich 0.7.1) runs 37 `vcalc` calls: the five examples
of the help page (dat.assink2016, dat.ishak2007, dat.kalaian1996, dat.berkey1998, dat.knapp2017 with its 8 by 8
correlation table) with variations, three-arm trials with a shared control, two arms followed over time, change from
baseline, subgroups, all arguments at once, correlation tables that are not valid, with and without repair. It also
runs `nearPD` on 7 matrices of size 3 to 10, `impute_covariance_matrix` 9 times, and 76 model fits (19 cases, two
random-effects structures, REML and ML), each as shipped and with the likelihood maximised exactly in base R, with
clubSandwich run at those exact variances. `vcalc-reference-build.mjs` writes `vcalc-reference.json`.
`hub/shared/tests/unit/multilevel-vcalc-r.test.mjs` (11 tests) compares the page with all of it;
`hub/shared/tests/multilevel-ma-vcalc.spec.mjs` (7 tests) checks what a user sees.

## Result

| Comparison | Cases | Largest difference |
| --- | --- | --- |
| Covariance matrix, page vs `vcalc`, no repair | 31 calls | 0 (every entry identical) |
| Covariance matrix after repair, page vs `vcalc(nearpd = TRUE)` | 4 calls | 1.2e-13 |
| `nearPD` on its own: matrix; number of iterations | 7 | 7.2e-15; equal |
| `impute_covariance_matrix` | 9 calls | 4.4e-16 |
| Log-likelihood, page vs exact R maximum | 72 fits | 4.0e-11 |
| Estimate, variances, model-based SE (scaled) | 72 fits | 3.4e-13 |
| CR2 standard error, Satterthwaite df, p, interval vs clubSandwich | 72 fits | 5.5e-12 |
| `rma.mv` with default settings vs page: estimate | 72 fits | 4.7e-7 |

## Where R is weak and what the page does

- **The warning for a matrix that is not valid depends on the order of the rows.** `vcalc` warns when an eigenvalue of a
  study's correlation matrix is at or below 2.2e-16. For a singular matrix the smallest eigenvalue is rounding noise.
  A trial entered with all three pairwise contrasts (B−A, C−A, C−B) is singular in any order; R warns for two orders of
  those rows and stays silent for the third (eigenvalue 2.6e-16). The page calls the block singular in every order
  (smallest eigenvalue below size × 2.2e-16 × the largest) and does not fit a model with it.
- **A contrast of a group with itself** (`grp1` = `grp2` at the same time) gets a correlation and no message; with equal
  sizes the whole block is NaN without a message. The page refuses and names the row.
- **A negative `phi` with time differences that are not whole numbers** gives NaN in V without a message (22 entries in
  the reference case). The page refuses.
- **A singular V is still fitted by `rma.mv`** with a warning ("'V' appears to be not positive definite") when an
  effect-size variance is in the model, and stops with an error when it is not (dat.knapp2017 with shared groups but
  no correlation between tasks: 4 fits). The page does not fit in either case and says which study is the cause.
- **`rma.mv` with default settings** stops up to 4.7e-7 (in standard-deviation units) from the estimate at the maximum;
  the page is at the maximum (score 1e-12).

## Reading the output

After repair the assumed correlations are no longer the ones entered (for the table 0.9, 0.9, −0.9 they become
0.5, 0.5, −0.5), and the repaired matrix is nearly singular by construction (smallest eigenvalue 1e-8 of the largest).
The panel shows the repaired matrix and says so. Changing the assumed correlations is usually the better answer.

With `subgroup`, the sampling errors of different subgroups of a study are independent, but the random effects and the
cluster-robust standard error remain by study.
