# Meta-Regression

Interactive meta-regression app for exploring covariate-adjusted treatment effects. Paste study-level effect sizes, standard errors, and a continuous moderator; the app fits a weighted mixed-effects model and plots the regression line with confidence band.

A **Categorical moderators, coefficient tests and permutation test** panel (`factor-panel.js`) fits `rma(yi, vi, mods = ~ ...)` with any mix of categorical and continuous moderators (treatment coding with explicit levels; `name[ref=level]` sets the reference), gives the omnibus test of each categorical moderator (`anova(res, btt = )`), every pairwise difference between its levels and user-written linear hypotheses with a right-hand side (`anova(res, X = , rhs = )`), level means only for a single categorical moderator without covariates, and the permutation test of the coefficients and of the omnibus test (`permutest()`: exact when the number of distinct permutations allows, otherwise seeded random permutations). Checked against metafor 4.8 (`validate/factors-reference.R`, `hub/shared/tests/unit/metareg-factors-r.test.mjs`): 1,056 fits (33 models on 15 metadat datasets x 8 estimators x 4 tests), 66,432 values, largest difference 9.7e-11; 24 exact permutation tests (76,426 refits): the same number of permutations and the same p-value counts as R.

Level ordering is deterministic: numeric category codes by value, text by lowercase then original UTF-16 character order (for example, A before a). R's default `factor()` ordering depends on its locale; the exported script uses explicit levels to reproduce the displayed model. Means adjusted for additional moderators are not provided.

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
