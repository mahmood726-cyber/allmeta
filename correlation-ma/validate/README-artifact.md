# Range restriction and measurement error (Hunter–Schmidt corrections): check against R

The panel "Range restriction and measurement error" on the correlation page (`correlation-ma/artifact-core.js`,
`artifact-ui.js`) is the page's version of two functions of the R package **psychmeta** 2.7.0 (Dahlke and Wiernik
2019):

- `ma_r_ic()`: psychometric meta-analysis with individual corrections. Every study's correlation is corrected for
  measurement error in X and Y and for range restriction, and the corrected correlations are pooled. The output is
  the bare-bones table (observed correlations), the true-score table (both variables free of measurement error) and
  the two validity-generalisation tables (X, or Y, as it is measured).
- `correct_r()`: the eight correlations of one study (observed, corrected for one or both reliabilities, in the
  restricted and in the unrestricted group) with confidence limits and effective sample sizes.

Seven corrections, chosen from the columns given and two menus: measurement error only; direct range restriction in
X or in Y (Thorndike Case II); indirect range restriction in X or in Y (Case IV); direct in both variables; indirect
in both (Case V, with the signs of the relations to the selection variable). Further settings as in the package:
whether each reliability was measured in the restricted or the unrestricted group, whether the u ratios are of
observed or of true scores, the kind of reliability (internal consistency, or retest and parallel forms), the eleven
weights (sample size, two inverse-variance forms, eight random-effects estimators of metafor), error variance from
the mean or from each study's correlation, the small-sample bias correction, levels and kind (t or normal) of the
confidence and credibility intervals, biased or unbiased variance, and the Hunter and Schmidt (2004) conventions
(`hs_override`). The panel has its own data box and changes nothing in the Fisher-z analysis of the page.

The bare-bones analysis and the correction for measurement error alone are also in the Hunter–Schmidt panel of
pull request #996. This panel adds range restriction, the validity-generalisation tables, the other weights and
settings, and the single-study corrections.

## What was compared

`artifact-reference.R` loads psychmeta 2.7.0 from its CRAN source (R 4.5.1; metafor 4.8-0 for the random-effects
weights) and calls

- `ma_r_ic()` 2,725 times on 20 data sets: eight shipped with the package (`data_r_meas`, `data_r_uvdrr`,
  `data_r_uvirr`, `data_r_bvdrr`, `data_r_bvirr`, Gonzalez-Mulé et al. 2014, Roth et al. 2015, McDaniel et al. 1994;
  complete rows), five subsets of them down to one study, and seven constructed sets (u ratios above 1, u ratios on
  both sides of 1 with both signs of r, samples of 4 to 12, negative correlations, corrected values beyond 1,
  sample sizes from 20 to 5,000, a correlation of exactly 0 with u ratios of exactly 1). Parts: every correction the
  columns of each set allow, with and without each reliability and with columns left out (`sets`); all 63
  combinations of where the reliabilities and u ratios were measured and of the kind of reliability (`flags`);
  eleven weights by two error variances by bias correction on or off (`weights`); interval settings,
  `hs_override`, signs and numbers of items (`intervals`);
- `correct_r()` 567 times on a table of ten studies (r from −0.7 to 0.9 with one exact 0, n from 3 to 1,200,
  u ratios from 0.45 to 1.5, reliabilities up to 1), for the seven corrections by where reliabilities and u ratios
  were measured, with and without n, with and without bias correction.

Stored per meta-analysis: the four tables (14 + 3 × 12 numbers) and, per study, corrected correlation, sampling
variance, weight, compound attenuation factor A, refinement factor a, effective n and the two estimated
unrestricted reliabilities (all studies in the part `sets` for sets up to 16 studies, otherwise the first two and
the last). Each part was run twice: with the package as shipped, and with nine lines of its source corrected
(`ARTIFACT_FIX=1`, the lines are in the script and under "Slips" below). `artifact-reference-build.mjs` writes
`artifact-reference.json` and stores the second run only where it differs (field `fix`). The run takes about
210 minutes of computing in webR, in 22 parts (`ARTIFACT_PART`, `ARTIFACT_SET`); one `ma_r_ic()` call takes about two seconds.

`AlmArtifact.ma()` and `AlmArtifact.correctR()` have a switch `asR`. With `asR = true` they repeat the package
line by line, slips included; that is what is compared with the shipped package. By default they compute what the
package's own formulas say; that is compared with the corrected source.

| | calls | page against R |
|---|---|---|
| `ma_r_ic()` as shipped, all tables and study values (`asR = true`) | 2,322 | 2.2e-13 (2.8e-12 in the set with 4 to 12 people per study, where variances nearly cancel) |
| the same with random-effects weights from metafor's iterative estimators (REML, ML, PM, EB) | 240 | 1.6e-3 as shipped (slip 10); 1.8e-10 with the iterations carried to convergence |
| `ma_r_ic()` with the nine lines corrected (page default) | 2,322, of which 2,303 change | the same |
| `correct_r()` as shipped (`asR = true`), all correlations, limits, effective n, artifacts | 432 calls, 1,872 studies | 1.7e-13 |
| `correct_r()` with the lines corrected (page default) | same, 237 calls change | 1.7e-13 |
| R stops with an error, the page refuses | 32 of the `ma_r_ic()` calls | same cases |
| R returns numbers, the page refuses (reasons below) | 131 | |

The R code the panel shows (`ma_r_ic(...)`, `correct_r(...)`) was run for the default example and returns the
numbers on the page; `ma_r(ma_method = "ic")`, the usual entry point, gives the same table as `ma_r_ic()`.

Tests: `hub/shared/tests/unit/corr-artifact-r.test.mjs` (18) and
`hub/shared/tests/correlation-ma-artifact.spec.mjs` (11 browser tests).

## Slips in psychmeta 2.7.0, and what the page does

Each was found by comparing a line-by-line port with the package and is shown by a test. `asR = true` (menu
"Numbers: exactly as psychmeta 2.7.0 prints them") repeats them.

1. **Case V (indirect restriction in both variables): the sampling variances of all studies but the first are not
   corrected.** `ma_r_ic()` computes `var_error_r(r = mean_rxyi, n = n[do_bvirr])` with the default
   `correct_bias = TRUE`. `correct_r_bias()` then indexes the single mean with a vector as long as the studies and
   returns a number for the first study and `NA` for the rest; the `NA` pseudo-attenuation factors are then "set to
   unity". So study 1 gets its corrected variance and weight n·A², every other study keeps its uncorrected
   variance and weight n. For the first twelve studies of `data_r_bvirr` the package reports ρ = 0.3507, sampling
   error 12% of the variance, SD of ρ 0.174, credibility interval 0.113 to 0.588; with the variance of every
   study corrected: ρ = 0.3472, 40%, SD 0.133, 0.166 to 0.529. The package's result also depends on which study is
   listed first. The page corrects every study (error variance at the bias-corrected mean r, as in the bare-bones
   table) and says in a note what the package prints.
2. **Case V: the variance of the reliability of Y is converted with the u ratio of X** (`var_error_r_bvirr()`,
   `ux = ux[qy_restricted]` in the line for `var_e_qya`). The page uses the u ratio of Y.
3. **The reliability of Y in the unrestricted group is converted with the kind of reliability given for X**
   (`ma_r_ic()`, `rxxi_type = rxx_type[subset_vec]` in the line for `ryya_vec`). With internal consistency for X and
   retest reliability for Y and direct restriction in Y, the package uses the wrong formula for Y. The page uses the
   kind given for Y.
4. **Study variances in the two validity-generalisation tables are multiplied by the square root of the mean
   reliability instead of the mean reliability** (`var_e_xp_vec <- var_e_tp_vec * sqrt(mean_rxxa)`, and the same for
   Y). The pooled tables are right (they are scaled from the true-score table); the per-study `vi` and `n_adj` of
   `escalc` are not, and no longer average to the table's error variance. The page multiplies by the mean
   reliability.
5. **`correct_r()` for direct restriction returns `rxpi` under the name `rtyi`** (`rtyi <- rxyi / sqrt(ryy)` in
   `correct_r_uvdrr()`; the correlation with X free of measurement error divides by the reliability of X). The page
   divides by the restricted reliability of X.
6. **After a correction in Y, `correct_r()` exchanges the names only when n is not given.** The Y corrections call
   the X routine with the roles exchanged and then rename the results. With n the renaming loop assigns every
   element to itself, so `rxpi` holds the value that belongs to `rtyi` and `rxpa` the one of `rtya`, and the same
   call with and without n returns different numbers under the same name. The page names them correctly in both
   cases.
7. **One undefined value stops the whole vectorised `correct_r()` call** with "missing value where TRUE/FALSE
   needed" (the check for corrected values beyond 1 meets an `NA`). 134 of the 567 of the calls here stop that way.
   The page works study by study and shows an undefined value as a dash.
8. **A reliability that converts to zero or less is carried on as a missing value.** When a u ratio above 1 and a
   low reliability do not fit together, the estimated reliability in the unrestricted group is negative and its
   square root is `NaN`. `ma_r_ic()` gives no warning and pools the remaining values with the weights of all
   (for the constructed set with u ratios above 1 it prints a mean ρ of −0.80 with a variance of 2.3). The page
   refuses and names the study (127 of the calls).
9. **Missing reliabilities or u ratios are filled with random draws** from the other studies (bootstrap imputation,
   the default, seed 42), so the pooled value depends on the seed: with one reliability of `data_r_uvirr` removed,
   ρ = 0.3062 at seed 42 and 0.3069 at seed 1. This is a documented choice of the package, not a slip. The page
   does not impute: it asks for the value or for the column to be left out.

10. **Random-effects weights from metafor are taken before the iterations have converged.** For `wt_type` "ML",
   "REML", "EB" and "PM" the package calls `metafor::rma(..., control = list(maxiter = 1000, stepadj = .5))`. Halving
   every step makes the iterations converge slowly, and metafor's default stopping rule (a step below 1e-5; for
   Paule-Mandel a root search at tolerance 1e-4) then ends them early. The pooled values of the 240 calls here are up to 1.6e-3 (relative) away
   from those at the estimate. `asR = true` cannot repeat an
   unfinished iteration, so the page always uses the converged weights; with `threshold = 1e-12, tol = 1e-13` added
   to the package's call, R and the page agree to 1.8e-10.

Also different from the package, on purpose: when the true-score u ratio needed for an indirect correction is not
defined, the package corrects that study as if restriction were direct and warns; the page refuses and names the
study. In the calls here that never decided a case by itself: the 52 calls where R gave that warning are among the
127 of slip 8. With no correction possible the page refuses instead of printing a "corrected" table (4 calls).
