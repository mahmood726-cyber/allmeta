# Forest Plot Viewer

Interactive forest plot for pairwise meta-analysis. Paste study-level effect sizes and standard errors; the app pools via fixed effect and Paule-Mandel random effects (modified Hartung-Knapp CI with variance floor 1, = metafor `test="adhoc"`) and renders a publication-quality forest plot with heterogeneity statistics (I², τ², Q).

An opt-in **Pooling options** panel (`pooling-options.js`) gives the pooled rows of R meta `print(metagen(...))` under any τ² estimator (REML, DL, PM, ML, HE, SJ, HS, EB), classic or Hartung-Knapp intervals (with meta's `adhoc.hakn.ci` = `se`, `ci`, `IQWiG6`) and prediction intervals (`V`, `HTS`, `HK`, `HK` ad hoc `se`), with I²/H CIs, the Q test, study weights, the R call, a CSV and an optional separately drawn forest plot; the main plot and its pooled rows are unchanged. Checked against meta 8.3 on the limit-ma corpus (`hub/shared/tests/unit/b1-forest-pooling-options.test.mjs`).

An opt-in **Drapery plot** panel (`drapery.js`) draws the p-value functions of the studies, the common effect model and the random effects model, with the range of prediction, as R meta `drapery(metagen(...))` (types `zvalue`, `pvalue`, `surprisal`), and tabulates the 90%, 95%, 99% (and 99.9%) intervals the plot shows. Checked against meta 8.3 on 14 datasets x 5 pooling settings (`validate/drapery-reference.R`, `hub/shared/tests/unit/b1-forest-drapery-r.test.mjs`): the curves are those `drapery()` itself computes (largest difference 4e-11) and the intervals at every level are those of `metagen()`. Two deliberate differences from R: (1) `drapery()` draws every curve from the normal distribution, so under Hartung-Knapp its random effects curve misses the reported t interval at every level and its prediction range matches the prediction interval at 95% only; the option "t curves" draws those two from the t distribution so that every level equals the reported interval (default: exactly as R). (2) Far in the tail (|z| > 37) R computes the z-value through a subnormal p-value and is off in the 6th digit; the page computes it directly.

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
