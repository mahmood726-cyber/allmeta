# Forest Plot Viewer

Interactive forest plot for pairwise meta-analysis. Paste study-level effect sizes and standard errors; the app pools via fixed effect and Paule-Mandel random effects (modified Hartung-Knapp CI with variance floor 1, = metafor `test="adhoc"`) and renders a publication-quality forest plot with heterogeneity statistics (I², τ², Q).

An opt-in **Pooling options** panel (`pooling-options.js`) gives the pooled rows of R meta `print(metagen(...))` under any τ² estimator (REML, DL, PM, ML, HE, SJ, HS, EB), classic or Hartung-Knapp intervals (with meta's `adhoc.hakn.ci` = `se`, `ci`, `IQWiG6`) and prediction intervals (`V`, `HTS`, `HK`, `HK` ad hoc `se`), with I²/H CIs, the Q test, study weights, the R call, a CSV and an optional separately drawn forest plot; the main plot and its pooled rows are unchanged. Checked against meta 8.3 on the limit-ma corpus (`hub/shared/tests/unit/b1-forest-pooling-options.test.mjs`).

## Tests

```
cd forest-plot
pytest tests/ -q
```

R-parity test (`tests/test_against_metafor.py`) validates pooled estimates against metafor.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Visualise individual study effects + pooled diamond.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
