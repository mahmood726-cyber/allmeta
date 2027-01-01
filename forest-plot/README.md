# Forest Plot Viewer

Interactive forest plot for pairwise meta-analysis. Paste study-level effect sizes and standard errors; the app pools via fixed effect and Paule-Mandel random effects (modified Hartung-Knapp CI with variance floor 1, = metafor `test="adhoc"`) and renders a publication-quality forest plot with heterogeneity statistics (I², τ², Q).

A **Plot options** panel (`plot-options.js`, 162 settings in seven groups) controls how the main plot is drawn, in the manner of the arguments of R `meta::forest()`: axis limits, tick positions and decimals, left and right axis labels, reversed axis, arrows for intervals past the limits, gridlines and the reference line; study order, marker shape, size and colour, interval caps, row shading; estimate, weight and standard-error columns with their headers and formats; which pooled rows show and their labels and colours; the heterogeneity line; title, subtitle, footnote, fonts and margins; and presets (RevMan 5, JAMA, BMJ, black and white, caterpillar, compact). Axis values are entered as shown on the axis (ratios on the exponentiated scale). With every setting at its default the plot is unchanged. Settings are kept in the shared link and undo snapshot, and the SVG and PNG downloads show them. Tests: `hub/shared/tests/forest-plot-plot-options.spec.mjs`.

**Subgroups and extra columns.** A header line `label, est, se, subgroup, note` (any names after `se`; the column called `subgroup` or `group` sets the subgroups, the others are shown as extra columns) draws a heading, the studies and a pooled subgroup row for each subgroup, and a test for subgroup differences under the plot. The subgroup rows are `meta::metagen(subgroup = ...)` results (any tau-squared estimator, separate or common tau-squared, modified Hartung-Knapp as in the overall row (`adhoc.hakn.ci = "se"`, the default), plain Hartung-Knapp or Wald), computed by `cumulative-subgroup/subgroup-tests.js`, which was written against meta 8.3 and metafor 4.8 (`hub/shared/tests/fixtures/subgroup-tests-reference.json`, 39 metadat datasets). A fresh run of meta 8.5.0 agrees with the page for DL, HE, HS and SJ in every case, and for PM, ML, REML and EB in all 624 cases when R is run to convergence (threshold and tol 1e-12; largest difference 1.1e-11); under meta's default stopping rule 291 of those iterative cases differ (largest 2.0e-4 in a subgroup estimate or limit). `forest-plot-subgroups.spec.mjs` checks that this page shows the same estimates, limits, Q and p as the stored reference for the Paule-Mandel, separate tau-squared, plain Hartung-Knapp case. Plain Hartung-Knapp (`HK`) has no floor: two studies with nearly the same effect then give a subtotal far narrower than either study and a test with a huge Q. With a header that has extra columns the label cannot contain commas, unless the columns are separated by tabs. Without a subgroup column the plot is unchanged.

An opt-in **Pooling options** panel (`pooling-options.js`) gives the pooled rows of R meta `print(metagen(...))` under any τ² estimator (REML, DL, PM, ML, HE, SJ, HS, EB), classic or Hartung-Knapp intervals (with meta's `adhoc.hakn.ci` = `se`, `ci`, `IQWiG6`) and prediction intervals (`V`, `HTS`, `HK`, `HK` ad hoc `se`), with I²/H CIs, the Q test, study weights, the R call, a CSV and an optional separately drawn forest plot; the main plot and its pooled rows are unchanged. Checked against meta 8.3 on the limit-ma corpus (`hub/shared/tests/unit/b1-forest-pooling-options.test.mjs`).

An opt-in **Drapery plot** panel (`drapery.js`) draws the p-value functions of the studies, the common effect model and the random effects model, with the range of prediction, as R meta `drapery(metagen(...))` (types `zvalue`, `pvalue`, `surprisal`), and tabulates the 90%, 95%, 99% (and 99.9%) intervals. The default normal curves are checked against meta 8.3 on 14 datasets x 5 pooling settings (`validate/drapery-reference.R`, `hub/shared/tests/unit/b1-forest-drapery-r.test.mjs`). These curves do not generally reproduce reported Hartung-Knapp intervals; normal prediction curves match the reported prediction interval at 95% only. The "reported intervals" option uses t distributions where appropriate and recomputes the ad hoc HK choice at each confidence level. HK-ci uses the wider of the normal and HK intervals. IQWiG6 intervals can be non-nested, so this option shows red endpoints at the tabulated levels instead of a random-effects p-value curve; its p-value is left unavailable. Both level-dependent ad hoc options have additional numerical regression tests against R 4.6.0 / meta 8.5.0 (`hub/shared/tests/unit/b1-forest-drapery-regressions.test.mjs`).

The page computes normal z-values directly to avoid tail rounding, includes all pooled curves when choosing the hidden-study z-value plot's effect range, and retains zero-width prediction intervals. A zero-SE Hartung-Knapp test at its estimate remains undefined (`n/a` in the table, `NaN` in the CSV). R exports disable prediction in `drapery()` when the interval is unavailable or zero-width, and omit the random-effects curve when its standard error is zero, since R cannot draw those degenerate curves reliably; the fitted result in `m` is unchanged. The exported R plot uses normal curves even when the page is set to reported intervals.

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

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
