# Meta-Regression

Interactive meta-regression app for exploring covariate-adjusted treatment effects. Paste study-level effect sizes, standard errors, and a continuous moderator; the app fits a weighted mixed-effects model and plots the regression line with confidence band.

## Tests

```
cd meta-regression
pytest tests/ -q
```

R-parity test (`tests/test_against_metafor.py`) validates slope and τ² against metafor `rma(mods=~x)`.

## Multimodel inference

A **Multimodel inference** panel (`multimodel.js`, `multimodel-panel.js`) fits a meta-regression for every subset of up to 10 numeric moderators (ML, or REML with a warning), ranks the models by AICc, AIC or BIC and reports Akaike weights, the sum of weights of each moderator, and model-averaged coefficients (full and conditional average, revised or Buckland standard error) with R code and a CSV of all models. It reproduces `MuMIn::dredge()`, `sw()` and `model.avg()` on a metafor `rma()` fit and glmulti's `coef()`. The R check is described in `validate/README-multimodel.md`; `hub/shared/tests/unit/metareg-multimodel-r.test.mjs` and `hub/shared/tests/meta-regression-multimodel.spec.mjs` run it.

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
