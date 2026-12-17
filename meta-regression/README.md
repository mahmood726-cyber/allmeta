# Meta-Regression

Interactive meta-regression app for exploring covariate-adjusted treatment effects. Paste study-level effect sizes, standard errors, and a continuous moderator; the app fits a weighted mixed-effects model and plots the regression line with confidence band.

A **Categorical moderators, coefficient tests and permutation test** panel (`factor-panel.js`) fits `rma(yi, vi, mods = ~ ...)` with any mix of categorical and continuous moderators (treatment coding as R `factor()`; `name[ref=level]` sets the reference), gives the omnibus test of each categorical moderator (`anova(res, btt = )`), every pairwise difference between its levels and user-written linear hypotheses with a right-hand side (`anova(res, X = , rhs = )`), adjusted level means, and the permutation test of the coefficients and of the omnibus test (`permutest()`: exact when the number of distinct permutations allows, otherwise seeded random permutations). Checked against metafor 4.8 (`validate/factors-reference.R`, `hub/shared/tests/unit/metareg-factors-r.test.mjs`): 1,056 fits (33 models on 15 metadat datasets x 8 estimators x 4 tests), 66,432 values, largest difference 9.7e-11; 24 exact permutation tests (76,426 refits): the same number of permutations and the same p-value counts as R.

The same panel fits **smooth curves and reports collinearity**. A header `rcs(dose, 3)` fits a restricted cubic spline of a numeric moderator (the `rcs()` of R's rms package, as recommended for meta-regression with metafor): knots at the places `Hmisc::rcspline.eval` chooses, or given as `rcs(dose, c(1, 5, 9))`. It reports the test of any association, the test of departure from a straight line, and the fitted curve as differences from the moderator's median with confidence limits (table, plot and CSV). With two or more moderators it reports the variance inflation factor of each (metafor `vif()`; the generalised factor for a moderator with several coefficients) and says when one overlaps strongly with the others. Checked against R in `hub/shared/tests/unit/metareg-splines-r.test.mjs` (fixture `validate/splines-reference.json` from `validate/splines-reference.R`): knots equal `rcspline.eval` in 140 cases and are refused in the 25 where R stops; 15,192 basis values agree to 1.3e-13; 144 fits (24 models, 6 estimator and test pairs) agree with `rma`, `anova` and `vif` to 4.4e-9, including 162 generalised factors; in R the same models written with `splines::ns()` give the same fitted values. Where R is less helpful: when tied values leave fewer distinct knots than asked for, `rcspline.eval` uses fewer without a warning (16 of the cases); the panel says how many knots were used. The rms package is not available in the browser R used for the check, so `rcs()` itself was not called; its basis function was.

## Tests

```
cd meta-regression
pytest tests/ -q
```

R-parity test (`tests/test_against_metafor.py`) validates slope and τ² against metafor `rma(mods=~x)`.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Test a continuous study-level moderator.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
